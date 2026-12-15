import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { setDepotItemFilter } from '../src/storage.js';
import { validateDepotItemFilters } from '../src/depot-filter-persistence.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/depot-item-filters-schema95.${suffix}`, import.meta.url));
const raw95 = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const toolRule = () => ({ kinds: null, materials: null, minQuality: 1, maxQuality: 4, minCondition: 0, maxCondition: 100 });
const keepsakeRule = () => ({ styles: null, minQuality: 1, maxQuality: 4 });
const depot = s => s.sites.surface.tiles.find(t => t.building === 'stockpile');
const rules = s => depot(s).storage.itemFilters;
const configured = () => {
  const s = createGame(74219, { regionSchema: 2 }), t = depot(s);
  assert.equal(setDepotItemFilter(s, 'surface', t.x, t.y, 'tools', toolRule(), t.z).ok, true);
  assert.equal(setDepotItemFilter(s, 'surface', t.x, t.y, 'keepsakes', keepsakeRule(), t.z).ok, true);
  return s;
};
const roundTrip = s => { const before = serialize(s), restored = deserialize(before); assert.equal(hash(serialize(restored)), hash(before)); return restored; };
const rejectDirect = (base, mutate) => { const s = structuredClone(base); mutate(s); assert.throws(() => validateDepotItemFilters(s), /depot item filters/i); };
const reject = (base, mutate) => {
  const s = structuredClone(base); mutate(s); const before = serialize(s);
  assert.throws(() => deserialize(before), /depot item filters/i); assert.equal(serialize(s), before);
};

test('genuine schema95 traffic and area assignments migrate unchanged and continue exactly two ticks', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw95), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '78a9b76b33daa866afb7e1eb62dab7de493969ececdf10c0431a2ac1e4c2b7f9');
  assert.equal(provenance.sourceFingerprintFormat, 'SHA-256 of concatenated sorted src/*.js records: relative path, LF, raw file bytes.');
  assert.deepEqual(provenance.commands.map(command => command.id), ['area.create', 'area.room', 'area.traffic', 'crew.areas', 'crew.areas', 'crew.shelter']);
  const old = JSON.parse(raw95), s = deserialize(raw95), area = old.crewAreas.areas[0];
  assert.equal(old.version, 95); assert.equal(old.tick, 0); assert.equal(area.cells.length, 35); assert.equal(area.traffic, 'prefer');
  assert.deepEqual(old.crew[0].areaPolicy, { workArea: area.id, shelterArea: area.id, sheltering: true, phase: 'requested', reason: null });
  assert.equal(old.crew[1].areaPolicy.workArea, area.id); old.version = VERSION;
  assert.equal(hash(serialize(old)), hash(serialize(projectPreHydration(s)))); roundTrip(s);
  assert.ok(Object.values(s.sites).every(site => site.tiles.every(t => !t.storage || !Object.hasOwn(t.storage, 'itemFilters'))));
  step(s, 2); assert.equal(s.tick, provenance.continuation.tick); assert.equal(provenance.continuation.ticks, 2);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 95;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('optional empty, full-range, empty-list and selected filters retain exact saved values', () => {
  const absent = createGame(74219, { regionSchema: 2 }); roundTrip(absent); assert.equal(Object.hasOwn(depot(absent).storage, 'itemFilters'), false);
  for (const value of [{}, { tools: toolRule() }, { keepsakes: keepsakeRule() }, { tools: { ...toolRule(), kinds: [], materials: [] }, keepsakes: { ...keepsakeRule(), styles: [] } },
    { tools: { ...toolRule(), kinds: ['engineering_tool', 'mining_tool'], materials: ['composite', 'alloy'], minQuality: 2, maxQuality: 3, minCondition: 12.5, maxCondition: 99.5 }, keepsakes: { ...keepsakeRule(), styles: ['quiet', 'art'], minQuality: 2, maxQuality: 2 } }]) {
    const s = configured(); depot(s).storage.itemFilters = value;
    const before = serialize(s); validateDepotItemFilters(s); assert.equal(serialize(s), before); roundTrip(s);
  }
});

test('all pre96 schemas reject item policy fields before migration while missing remains absent', () => {
  const old = JSON.parse(raw95); validateDepotItemFilters(old);
  for (const version of [40, 71, 91, 92, 93, 94, 95]) {
    const s = structuredClone(old); s.version = version; validateDepotItemFilters(s);
    for (const value of [{}, { tools: toolRule() }]) rejectDirect(s, v => { depot(v).storage.itemFilters = value; });
  }
  reject(old, s => { depot(s).storage.itemFilters = {}; });
  for (const version of [undefined, null, 95.5, '96', NaN, Infinity]) rejectDirect(configured(), s => { s.version = version; });
});

test('only exact reserved field name on actual stockpile storage owns item policies', () => {
  const s = configured();
  for (const mutate of [v => { v.itemFilters = {}; }, v => { v.sites.surface.itemFilters = {}; }, v => { depot(v).itemFilters = {}; },
    v => { depot(v).stock.itemFilters = {}; }, v => { v.crew[0].itemFilters = {}; }, v => { v.fake = { storage: { itemFilters: {} } }; },
    v => { depot(v).building = 'workshop'; }, v => { depot(v).x += 1; }, v => { depot(v).z = 3; },
    v => { v.sites.surface.id = 'elsewhere'; }, v => { v.sites.surface.tiles.push({ ...depot(v), storage: { itemFilters: {} } }); }]) reject(s, mutate);
  for (const name of ['ItemFilters', 'item_filters', 'item-filters-shadow', 'depotItemFilters', 'depot_item_filters_extra']) {
    reject(s, v => { depot(v).storage[name] = {}; }); reject(s, v => { v[name] = {}; });
  }
  assert.throws(() => deserialize(serialize(s).replace('"itemFilters"', '"item\\u0046iltersShadow"')), /depot item filters/i);
});

test('policy fields and rule lists reject executable, inherited, symbolic and hidden properties without executing getters', () => {
  const s = configured(), getter = () => { assert.fail('policy getter must never execute'); };
  for (const mutate of [
    v => { Object.defineProperty(depot(v).storage, 'itemFilters', { get: getter }); },
    v => { Object.defineProperty(depot(v).storage, 'itemFilters', { enumerable: false }); },
    v => { delete depot(v).storage.itemFilters; Object.setPrototypeOf(depot(v).storage, { itemFilters: {} }); },
    v => { Object.setPrototypeOf(rules(v), { extra: true }); },
    v => { Object.setPrototypeOf(rules(v).tools, { extra: true }); },
    v => { Object.defineProperty(rules(v), 'tools', { get: getter }); },
    v => { Object.defineProperty(rules(v), 'tools', { enumerable: false }); },
    v => { Object.defineProperty(rules(v).tools, 'minQuality', { get: getter }); },
    v => { Object.defineProperty(rules(v).tools, 'minQuality', { enumerable: false }); },
    v => { v[Symbol('item_filters')] = {}; }, v => { rules(v)[Symbol('tools')] = toolRule(); },
    v => { rules(v).tools[Symbol('extra')] = 1; }, v => { Object.defineProperty(v, 'depotItemFilters', { get: getter }); },
    v => { rules(v).tools.kinds = ['mining_tool']; Object.defineProperty(rules(v).tools.kinds, 0, { get: getter }); },
    v => { rules(v).tools.kinds = ['mining_tool']; Object.defineProperty(rules(v).tools.kinds, 0, { enumerable: false }); },
    v => { rules(v).tools.kinds = ['mining_tool']; rules(v).tools.kinds.extra = 'mining_tool'; },
    v => { rules(v).tools.kinds = Array(1); }, v => { rules(v).tools.kinds = () => []; },
  ]) rejectDirect(s, mutate);
});

test('resource rule schemas reject extra or missing fields, null saved rules and invalid enums or ranges', () => {
  const s = configured();
  for (const value of [null, [], true, 1, 'tools']) reject(s, v => { depot(v).storage.itemFilters = value; });
  for (const resource of ['alloy', 'meals', 'constructor', '__proto__']) reject(s, v => { Object.defineProperty(rules(v), resource, { value: {}, enumerable: true }); });
  for (const resource of ['tools', 'keepsakes']) {
    for (const value of [null, {}, [], true, 1, 'all']) reject(s, v => { rules(v)[resource] = value; });
    for (const key of Object.keys(rules(s)[resource])) reject(s, v => { delete rules(v)[resource][key]; });
    reject(s, v => { rules(v)[resource].extra = true; });
    for (const key of ['minQuality', 'maxQuality']) for (const value of [0, 5, 1.5, '2', null, false, Number.MAX_SAFE_INTEGER + 1]) reject(s, v => { rules(v)[resource][key] = value; });
    reject(s, v => { rules(v)[resource].minQuality = 4; rules(v)[resource].maxQuality = 1; });
  }
  for (const key of ['minCondition', 'maxCondition']) for (const value of [-1, 101, '50', null, false, NaN, Infinity, undefined]) rejectDirect(s, v => { rules(v).tools[key] = value; });
  reject(s, v => { rules(v).tools.minCondition = 90; rules(v).tools.maxCondition = 10; });
  for (const [resource, key, valid] of [['tools', 'kinds', 'mining_tool'], ['tools', 'materials', 'alloy'], ['keepsakes', 'styles', 'art']]) {
    for (const value of ['all', {}, true, [valid, valid], ['invalid'], ['constructor'], ['__proto__'], [null]]) reject(s, v => { rules(v)[resource][key] = value; });
  }
});

test('policy objects and list identities cannot be shared with any second saved owner', () => {
  const s = configured();
  for (const mutate of [v => { v.alias = depot(v).storage; }, v => { v.alias = rules(v); }, v => { v.alias = rules(v).tools; },
    v => { rules(v).tools.kinds = ['mining_tool']; v.alias = rules(v).tools.kinds; },
    v => { const original = depot(v), other = v.sites.surface.tiles.find(t => t !== original); other.building = 'stockpile'; other.storage = original.storage; },
    v => { const original = depot(v), other = v.sites.surface.tiles.find(t => t !== original); other.building = 'stockpile'; other.storage = { ...original.storage }; },
    v => { v.alias = depot(v); }, v => { v.alias = v.sites.surface; },
  ]) rejectDirect(s, mutate);
});

test('physical floor ownership, descriptor-only lookup and null-prototype policy records are supported', () => {
  const s = { version: 96, sites: { surface: { id: 'surface', size: 1, levels: [{ z: 0 }, { z: 3 }], tiles: [
    { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 3, building: 'stockpile', storage: { itemFilters: { tools: toolRule() } } },
  ] } } };
  validateDepotItemFilters(s);
  for (const mutate of [v => { v.sites.surface.tiles[1].z = 1; }, v => { v.sites.surface.levels[1].z = 1; }, v => { v.sites.surface.tiles[1].site = 'elsewhere'; },
    v => { Object.defineProperty(v.sites.surface.tiles[1], 'storage', { get() { assert.fail('owner getter must never execute'); } }); },
    v => { Object.defineProperty(v.sites.surface, 'size', { get() { assert.fail('size getter must never execute'); } }); },
    v => { Object.defineProperty(v.sites.surface, 'levels', { get() { assert.fail('levels getter must never execute'); } }); },
    v => { Object.defineProperty(v.sites.surface.tiles[1], 'site', { get() { assert.fail('site getter must never execute'); } }); },
  ]) {
    const v = structuredClone(s); mutate(v);
    assert.throws(() => validateDepotItemFilters(v), /depot item filters/i);
  }
  const t = s.sites.surface.tiles[1]; Object.setPrototypeOf(t.storage, null); Object.setPrototypeOf(t.storage.itemFilters, null); Object.setPrototypeOf(t.storage.itemFilters.tools, null);
  Object.freeze(t.storage.itemFilters.tools); Object.freeze(t.storage.itemFilters); validateDepotItemFilters(s);
});
