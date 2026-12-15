import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { createCrewArea, paintCrewArea, assignCrewAreas, setCrewShelter, setCrewAreaTraffic } from '../src/crew-areas.js';
import { validateCrewAreas } from '../src/crew-areas-persistence.js';
import { crewTrafficMap } from '../src/crew-traffic.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/crew-traffic-schema94.${suffix}`, import.meta.url));
const raw94 = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const pos = (x, y, z = 0) => ({ x, y, z });
const ok = result => { assert.equal(result.ok, true, result.message); return result; };
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'all saved state survives exactly');
const roundTrip = s => { const restored = deserialize(serialize(s)); same(restored, s); return restored; };
const first = s => s.crewAreas.areas[0];
const configured = (traffic = null) => {
  const s = createGame(74219, { regionSchema: 2 }), { areaId } = ok(createCrewArea(s, 'surface', 'Habitat traffic'));
  ok(paintCrewArea(s, areaId, [pos(8, 10), pos(9, 10)], true));
  ok(assignCrewAreas(s, s.crew[0].id, areaId, areaId));
  if (traffic !== null) ok(setCrewAreaTraffic(s, areaId, traffic));
  return s;
};
const reject = (base, mutate) => {
  const s = structuredClone(base); mutate(s); const bytes = JSON.stringify(s);
  assert.throws(() => deserialize(bytes), /crew areas/i); assert.equal(JSON.stringify(s), bytes);
};
const rejectDirect = (base, mutate) => { const s = structuredClone(base); mutate(s); assert.throws(() => validateCrewAreas(s), /crew areas/i); };

test('genuine configured schema94 work and shelter policies migrate and continue exactly for two ticks', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw94), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'd058425e2fca08d7b3bea95e8ffdaaa8528952474b6bdafbbf2c0221d3257183');
  assert.equal(provenance.sourceFingerprintFormat, 'SHA-256 of concatenated sorted src/*.js records: relative path, LF, raw file bytes.');
  assert.deepEqual(provenance.commands.map(command => command.id), ['area.create', 'area.room', 'crew.areas', 'crew.areas', 'crew.shelter']);
  const old = JSON.parse(raw94), s = deserialize(raw94), area = first(old);
  assert.equal(old.version, 94); assert.equal(old.tick, 0); assert.equal(area.cells.length, 35);
  assert.deepEqual(old.crew[0].areaPolicy, { workArea: area.id, shelterArea: area.id, sheltering: true, phase: 'requested', reason: null });
  assert.deepEqual(old.crew[1].areaPolicy, { workArea: area.id, shelterArea: null, sheltering: false, phase: 'inactive', reason: null });
  assert.equal(Object.hasOwn(area, 'traffic'), false); old.version = VERSION; same(old, projectPreHydration(s)); roundTrip(s);
  step(s, provenance.continuation.ticks);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 94;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256); roundTrip(s);
  assert.ok(s.crewAreas.areas.every(value => !Object.hasOwn(value, 'traffic')));
});

test('absent, explicit normal, preferred and avoided modes round-trip without injecting defaults', () => {
  const absent = configured(), normal = configured(), prefer = configured('prefer'), avoid = configured('avoid');
  first(normal).traffic = 'normal';
  for (const s of [absent, normal, prefer, avoid]) {
    const before = serialize(s); validateCrewAreas(s); assert.equal(serialize(s), before); roundTrip(s);
  }
  assert.equal(Object.hasOwn(first(roundTrip(absent)), 'traffic'), false); assert.equal(first(roundTrip(normal)).traffic, 'normal');
  assert.deepEqual([...crewTrafficMap(roundTrip(prefer), 'surface')], [['8,10,0', .5], ['9,10,0', .5]]);
  assert.deepEqual([...crewTrafficMap(roundTrip(avoid), 'surface')], [['8,10,0', 4], ['9,10,0', 4]]);
});

test('traffic-bearing area saves retain active and dead historical shelter policies', () => {
  const s = configured('avoid'); ok(setCrewShelter(s, [s.crew[0].id], true));
  s.crew[0].areaPolicy.phase = 'holding'; s.crew[0].health = 0; first(s).cells = [];
  roundTrip(s); s.crew[0].site = 'transit'; validateCrewAreas(s);
});

test('traffic remains optional across older schemas and fails any attempted schema94 backport', () => {
  const old = JSON.parse(raw94); validateCrewAreas(old);
  for (const mutate of [s => { first(s).traffic = 'normal'; }, s => { first(s).traffic = 'prefer'; }, s => { first(s).traffic = 'avoid'; },
    s => { first(s).traffic_shadow = 'avoid'; }, s => { s.crewTraffic = {}; }, s => { s.crew[0].areaTraffic = 'prefer'; }]) reject(old, mutate);
  const future = configured('prefer'); future.version = 96; validateCrewAreas(future);
});

test('traffic fields require exact enum values and reject unsupported saved metadata', () => {
  const s = configured('prefer');
  for (const value of [null, false, true, 0, 1, {}, [], '', 'preferred', 'Normal', 'forbidden', 'constructor', '__proto__']) reject(s, valueState => { first(valueState).traffic = value; });
  for (const value of [undefined, NaN, Infinity]) rejectDirect(s, valueState => { first(valueState).traffic = value; });
  reject(s, v => { first(v).trafficCost = .5; }); reject(s, v => { first(v).trafficAreas = []; });
});

test('wrong-owner, disguised, escaped and symbolic traffic shadows reject original state', () => {
  const s = configured('prefer');
  for (const mutate of [v => { v.traffic = 'prefer'; }, v => { v.crewAreas.traffic = 'prefer'; }, v => { v.crew[0].traffic = 'prefer'; },
    v => { v.sites.surface.traffic = 'prefer'; }, v => { first(v).cells[0].traffic = 'prefer'; },
    v => { v.crew[0].areaPolicy.traffic = 'prefer'; }, v => { v.fake = { traffic: 'prefer' }; },
    v => { v.crew_traffic = {}; }, v => { v.areaTrafficShadow = {}; }, v => { first(v).Traffic = 'prefer'; },
    v => { first(v).traffic_policy = 'prefer'; }]) reject(s, mutate);
  assert.throws(() => deserialize(serialize(s).replace('"traffic"', '"traf\\u0066icShadow"')), /crew areas/i);
  rejectDirect(s, v => { v[Symbol('traffic')] = 'prefer'; });
  rejectDirect(s, v => { first(v)[Symbol('traffic')] = 'prefer'; });
});

test('traffic field descriptors must be enumerable data without invoking accessors', () => {
  const s = configured('prefer');
  for (const mutate of [
    v => { Object.defineProperty(first(v), 'traffic', { enumerable: false }); },
    v => { Object.defineProperty(first(v), 'traffic', { get() { throw Error('getter must not run'); } }); },
    v => { delete first(v).traffic; Object.setPrototypeOf(first(v), { traffic: 'prefer' }); },
    v => { Object.defineProperty(v, 'traffic', { get() { throw Error('getter must not run'); } }); },
  ]) rejectDirect(s, mutate);
});

test('explicit traffic keeps full physical-floor cell ownership and area shape validation', () => {
  const s = { version: 95, nextId: 2, crew: [], crewAreas: { schema: 1, areas: [{ id: 'area-1', name: 'Upper', site: 'surface', cells: [pos(0, 0, 3)], traffic: 'prefer' }] },
    sites: { surface: { id: 'surface', size: 1, levels: [{ z: 0 }, { z: 3 }], tiles: [pos(0, 0), pos(0, 0, 3)] } } };
  validateCrewAreas(s); assert.deepEqual([...crewTrafficMap(s, 'surface')], [['0,0,3', .5]]);
  rejectDirect(s, v => { first(v).cells[0].z = 1; }); rejectDirect(s, v => { first(v).site = 'missing'; });
  rejectDirect(s, v => { v.sites.surface.tiles[1].z = 1; }); rejectDirect(s, v => { first(v).cells.push(pos(0, 0, 3)); });
});
