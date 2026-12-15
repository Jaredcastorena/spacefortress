import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { createCrewArea, paintCrewArea, assignCrewAreas, setCrewShelter, setCrewShelterPhase, removeCrewArea } from '../src/crew-areas.js';
import { validateCrewAreas } from '../src/crew-areas-persistence.js';
import { tileAt } from '../src/spatial.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/crew-areas-schema93.${suffix}`, import.meta.url));
const raw93 = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const pos = (x, y, z = 0) => ({ x, y, z });
const colony = () => createGame(74219, { regionSchema: 2 });
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'all saved state survives exactly');
const roundTrip = s => { const restored = deserialize(serialize(s)); same(restored, s); return restored; };
const ok = result => { assert.equal(result.ok, true, result.message); return result; };
const configured = () => {
  const s = colony(), { areaId } = ok(createCrewArea(s, 'surface', 'Habitat'));
  ok(paintCrewArea(s, areaId, [pos(8, 10), pos(9, 10)], true));
  ok(assignCrewAreas(s, s.crew[0].id, areaId, areaId));
  return s;
};
const first = s => s.crewAreas.areas[0];
const policy = s => s.crew[0].areaPolicy;
const reject = (base, mutate) => {
  const changed = structuredClone(base); mutate(changed); const bytes = JSON.stringify(changed);
  assert.throws(() => deserialize(bytes), /crew areas/i); assert.equal(JSON.stringify(changed), bytes);
};
const rejectDirect = (base, mutate) => {
  const changed = structuredClone(base); mutate(changed);
  assert.throws(() => validateCrewAreas(changed), /crew areas/i);
};
const compact = (size = 2, levels = [0, 3]) => ({
  version: 94, nextId: 2, crew: [{ id: 'crew-0' }],
  crewAreas: { schema: 1, areas: [{ id: 'area-1', name: 'Decks', site: 'surface', cells: [] }] },
  sites: { surface: { id: 'surface', size, levels: levels.map(z => ({ z })), tiles: levels.flatMap(z =>
    Array.from({ length: size * size }, (_, i) => ({ ...pos(i % size, Math.floor(i / size), z), terrain: 'rock' }))) } },
});

test('genuine schema93 routes and conditions migrate only version and continue exactly', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw93), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '3ea71f70e48d3a182c245e80d98406be5202cb34d73cd695ec6528616dac09cc');
  assert.equal(provenance.sourceFingerprintFormat, 'SHA-256 of concatenated sorted src/*.js records: relative path, LF, raw file bytes.');
  const old = JSON.parse(raw93), s = deserialize(raw93), machine = tileAt(old.sites.surface, pos(13, 10)).machine;
  assert.equal(old.version, 93); assert.equal(old.tick, 0);
  assert.deepEqual(machine.supplyLinks, { inputs: [{ ...pos(8, 10), kind: 'stock' }], outputs: [pos(8, 10)] });
  assert.deepEqual(machine.productionConditions, provenance.commands[1].args.conditions);
  old.version = VERSION; same(old, projectPreHydration(s)); roundTrip(s);
  assert.equal(Object.hasOwn(s, 'crewAreas'), false); assert.ok(s.crew.every(c => !Object.hasOwn(c, 'areaPolicy')));
  step(s, provenance.continuation.ticks);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 93;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256); roundTrip(s);
  assert.equal(Object.hasOwn(s, 'crewAreas'), false); assert.ok(s.crew.every(c => !Object.hasOwn(c, 'areaPolicy')));
});

test('absent, empty and command-created area records retain exact optional state', () => {
  const absent = colony(), empty = colony(); empty.crewAreas = { schema: 1, areas: [] };
  const assigned = configured(), requested = configured(); ok(setCrewShelter(requested, [requested.crew[0].id], true));
  for (const s of [absent, empty, assigned, requested]) {
    const before = serialize(s); validateCrewAreas(s); assert.equal(serialize(s), before);
    const restored = roundTrip(s); step(s); step(restored); same(s, restored); roundTrip(restored);
  }
  assert.equal(Object.hasOwn(roundTrip(absent), 'crewAreas'), false);
  assert.ok(roundTrip(absent).crew.every(c => !Object.hasOwn(c, 'areaPolicy')));
  assert.deepEqual(policy(roundTrip(assigned)), { workArea: first(assigned).id, shelterArea: first(assigned).id, sheltering: false, phase: 'inactive', reason: null });
});

test('empty areas, foreign-site assignments and plain default policies are valid saved choices', () => {
  const s = configured(), { areaId } = ok(createCrewArea(s, 'wreck', 'Wreck work'));
  ok(assignCrewAreas(s, s.crew[0].id, areaId, areaId)); ok(setCrewShelter(s, [s.crew[0].id], true));
  roundTrip(s);
  delete s.crewAreas; s.crew[0].areaPolicy = { workArea: null, shelterArea: null, sheltering: false, phase: 'inactive', reason: null };
  roundTrip(s);
});

test('every valid active phase and reason persists without inferring present safety', () => {
  const phases = [['requested', null], ['moving', null], ['holding', null], ['blocked', 'no_safe_cells'], ['blocked', 'no_route'],
    ...['away', 'transit', 'dead', 'airlock', 'fire', 'rescue', 'care', 'recovery', 'hygiene', 'medical', 'boarding', 'service_job'].map(reason => ['deferred', reason])];
  const s = configured(); ok(setCrewShelter(s, [s.crew[0].id], true));
  for (const [phase, reason] of phases) {
    setCrewShelterPhase(s, s.crew[0], phase, reason);
    assert.deepEqual([policy(roundTrip(s)).phase, policy(s).reason], [phase, reason]);
  }
  first(s).cells = []; policy(s).phase = 'holding'; policy(s).reason = null;
  s.crew[0].health = 0; roundTrip(s);
  s.crew[0].site = 'transit'; validateCrewAreas(s);
  s.crew[0].site = 'wreck'; policy(s).phase = 'moving'; validateCrewAreas(s);
});

test('clearing and removing areas preserve historical crew policy shape and other saved state', () => {
  const s = configured(); ok(setCrewShelter(s, [s.crew[0].id], true));
  const unrelated = { jobs: structuredClone(s.jobs), resources: structuredClone(s.resources), sites: structuredClone(s.sites) };
  ok(removeCrewArea(s, first(s).id)); roundTrip(s);
  assert.deepEqual(policy(s), { workArea: null, shelterArea: null, sheltering: false, phase: 'inactive', reason: null });
  assert.deepEqual({ jobs: s.jobs, resources: s.resources, sites: s.sites }, unrelated);
});

test('original nonzero deck cells and impassable work tiles validate without mutation', () => {
  const s = compact(); first(s).cells = [pos(0, 0), pos(0, 0, 3), pos(1, 1, 3)];
  const before = JSON.stringify(s); validateCrewAreas(s); assert.equal(JSON.stringify(s), before);
  for (const mutate of [v => { first(v).cells[1].z = 1; }, v => { v.sites.surface.tiles[4].z = 1; },
    v => { v.sites.surface.tiles[4].site = 'wreck'; }, v => { v.sites.surface.id = 'wreck'; },
    v => { v.sites.surface.levels.push({ z: 3 }); }]) rejectDirect(s, mutate);
});

test('area and cell upper bounds accept exact maxima and reject overflow', () => {
  const s = compact(64, [0]); first(s).cells = s.sites.surface.tiles.map(({ x, y, z }) => ({ x, y, z }));
  assert.equal(first(s).cells.length, 4096); validateCrewAreas(s);
  rejectDirect(s, v => { first(v).cells.push(pos(0, 0)); });
  const many = compact(); many.crewAreas.areas = Array.from({ length: 32 }, (_, i) => ({ id: `area-${i + 1}`, name: 'a'.repeat(40), site: 'surface', cells: [] })); many.nextId = 33;
  validateCrewAreas(many); rejectDirect(many, v => { v.crewAreas.areas.push({ id: 'area-33', name: 'Overflow', site: 'surface', cells: [] }); v.nextId = 34; });
});

test('schema93 rejects original and disguised area state before migration', () => {
  const old = JSON.parse(raw93), s = configured();
  for (const mutate of [v => { v.crewAreas = { schema: 1, areas: [] }; },
    v => { v.crew_areas_shadow = {}; }, v => { v.crew[0].areaPolicy = policy(s); },
    v => { v.crew[0].Area_Policy = {}; }]) reject(old, mutate);
  for (const version of [40, 92, 93, '94', 94.5, NaN, Infinity]) rejectDirect(s, v => { v.version = version; });
  s.version = 95; validateCrewAreas(s);
});

test('wrong-owner, nested, disguised and escaped fields reject original records', () => {
  const s = configured();
  for (const mutate of [v => { v.crew[0].crewAreas = v.crewAreas; }, v => { v.sites.surface.crewAreas = v.crewAreas; },
    v => { v.areaPolicy = policy(v); }, v => { v.sites.surface.areaPolicy = policy(v); },
    v => { v.fake = { crew: [structuredClone(v.crew[0])] }; }, v => { v.fake = { crewAreas: v.crewAreas }; },
    v => { v.crewAreasShadow = {}; }, v => { v.Crew_Areas = {}; }, v => { v.crew[0].area_policy_shadow = {}; },
    v => { first(v).areaPolicy = policy(v); }]) reject(s, mutate);
  const escaped = serialize(s).replace('"crewAreas"', '"crew\\u0041reasShadow"');
  assert.throws(() => deserialize(escaped), /crew areas/i);
  rejectDirect(s, v => { v[Symbol('crewAreas')] = {}; });
  rejectDirect(s, v => { v.crew[0][Symbol('areaPolicy')] = {}; });
  rejectDirect(s, v => { v.crew[1].areaPolicy = policy(v); });
  rejectDirect(s, v => { v.crew[1].id = v.crew[0].id; });
});

test('registry and area records require exact fields and supported schema', () => {
  const s = configured();
  for (const value of [null, false, [], 'area', {}, { schema: 2, areas: [] }, { schema: 1 }, { schema: 1, areas: [], extra: true }]) reject(s, v => { v.crewAreas = value; });
  for (const value of [null, false, {}, 'area', [null], [[]]]) reject(s, v => { v.crewAreas.areas = value; });
  for (const key of ['id', 'name', 'site', 'cells']) reject(s, v => { delete first(v)[key]; });
  reject(s, v => { first(v).extra = true; });
});

test('stable area identities, known sites and trimmed control-free names are required', () => {
  const s = configured();
  for (const id of [null, 1, '', 'area-0', 'area-01', 'area--1', 'area-1.5', 'area-9007199254740992', `area-${s.nextId}`]) reject(s, v => { first(v).id = id; });
  reject(s, v => { v.crewAreas.areas.push(structuredClone(first(v))); });
  for (const name of [null, 1, '', ' ', ' Area', 'Area ', 'a'.repeat(41), 'Area\n', 'a\u0000b', 'a\u007fb', 'a\u0085b']) reject(s, v => { first(v).name = name; });
  for (const site of [null, 1, '', 'missing', 'transit', 'toString']) reject(s, v => { first(v).site = site; });
  for (const nextId of [NaN, Infinity, 1.5, -1]) rejectDirect(s, v => { v.nextId = nextId; });
});

test('cells require unique exact explicit integer physical addresses', () => {
  const s = configured();
  for (const cells of [null, false, {}, 'cells', [null], [[]], [{}], [pos(-1, 0)], [pos(1000, 0)], [pos(0, 0, 1)],
    [pos(.5, 0)], [pos('8', 10)], [{ x: 8, y: 10 }], [{ ...pos(8, 10), site: 'surface' }], [pos(8, 10), pos(8, 10)]]) reject(s, v => { first(v).cells = cells; });
  for (const value of [NaN, Infinity, undefined]) rejectDirect(s, v => { first(v).cells[0].x = value; });
});

test('policies require exact fields, valid references and boolean shelter order', () => {
  const s = configured();
  for (const value of [null, false, [], 'policy', {}]) reject(s, v => { v.crew[0].areaPolicy = value; });
  for (const key of ['workArea', 'shelterArea', 'sheltering', 'phase', 'reason']) reject(s, v => { delete policy(v)[key]; });
  reject(s, v => { policy(v).extra = true; });
  for (const key of ['workArea', 'shelterArea']) for (const value of ['', false, 0, {}, [], 'area-0', 'area-999999']) reject(s, v => { policy(v)[key] = value; });
  for (const value of [null, 0, 1, 'true']) reject(s, v => { policy(v).sheltering = value; });
  reject(s, v => { delete v.crewAreas; });
});

test('inactive and active phase-reason combinations reject incompatible state', () => {
  const s = configured();
  for (const [phase, reason] of [['requested', null], ['inactive', 'away'], ['holding', null], [null, null], [false, null]]) reject(s, v => { Object.assign(policy(v), { phase, reason }); });
  ok(setCrewShelter(s, [s.crew[0].id], true));
  for (const [phase, reason] of [['inactive', null], ['requested', 'away'], ['moving', 'no_route'], ['holding', 'recovery'],
    ['blocked', null], ['blocked', 'fire'], ['deferred', null], ['deferred', 'no_safe_cells'], ['deferred', 'arbitrary'], ['unknown', null], [null, null]]) reject(s, v => { Object.assign(policy(v), { phase, reason }); });
  reject(s, v => { policy(v).shelterArea = null; });
});

test('sparse, symbolic, nonenumerable, accessor and foreign-prototype area shapes reject', () => {
  const s = configured();
  for (const mutate of [
    v => { v.crewAreas.areas = new Array(1); }, v => { first(v).cells = new Array(1); },
    v => { v.crewAreas.areas.extra = true; }, v => { first(v).cells.extra = true; },
    v => { v.crewAreas[Symbol('extra')] = true; }, v => { first(v)[Symbol('extra')] = true; },
    v => { first(v).cells[0][Symbol('extra')] = true; }, v => { policy(v)[Symbol('extra')] = true; },
    v => { Object.defineProperty(v, 'crewAreas', { enumerable: false }); },
    v => { Object.defineProperty(v.crew[0], 'areaPolicy', { enumerable: false }); },
    v => { Object.defineProperty(v.crewAreas.areas, '0', { enumerable: false }); },
    v => { Object.defineProperty(first(v).cells, '0', { enumerable: false }); },
    v => { Object.defineProperty(policy(v), 'reason', { enumerable: false }); },
    v => { Object.defineProperty(first(v), 'name', { get() { throw Error('getter must not run'); } }); },
    v => { Object.defineProperty(v, 'crewAreas', { get() { throw Error('getter must not run'); } }); },
    v => { Object.defineProperty(v.crew[0], 'areaPolicy', { get() { throw Error('getter must not run'); } }); },
    v => { Object.setPrototypeOf(v.crewAreas, {}); }, v => { Object.setPrototypeOf(v.crewAreas.areas, {}); },
    v => { Object.setPrototypeOf(first(v), {}); }, v => { Object.setPrototypeOf(first(v).cells, {}); },
    v => { Object.setPrototypeOf(first(v).cells[0], {}); }, v => { Object.setPrototypeOf(policy(v), {}); },
  ]) rejectDirect(s, mutate);
});
