import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { validateDepotFoodAndOreFilters } from '../src/depot-food-filter-persistence.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/depot-food-filters-schema96.${suffix}`, import.meta.url));
const raw96 = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const foodRule = () => ({ preparation: 'any', kinds: null, recipes: null, minQuality: 1, maxQuality: 4, minFreshness: 0 });
const depot = s => s.sites.surface.tiles.find(t => t.building === 'stockpile');
const rule = s => depot(s).storage.foodFilter;
const configured = () => {
  const s = createGame(74219, { regionSchema: 2 });
  assert.equal(s.version, VERSION); depot(s).storage.foodFilter = foodRule();
  return s;
};
const roundTrip = s => { const before = serialize(s), restored = deserialize(before); assert.equal(hash(serialize(restored)), hash(before)); return restored; };
const rejectDirect = (base, mutate) => { const s = structuredClone(base); mutate(s); assert.throws(() => validateDepotFoodAndOreFilters(s), /depot food filters/i); };
const reject = (base, mutate) => {
  const s = structuredClone(base); mutate(s); const before = serialize(s);
  assert.throws(() => deserialize(before), /depot food filters/i); assert.equal(serialize(s), before);
};

test('genuine schema96 item policies migrate with only version changed and continue exactly two ticks', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw96), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '1a14ecc07210dbd232c0eee931437a393a18eca89b64d6a4d3635b33083f1f56');
  assert.equal(provenance.sourceFingerprintFormat, 'SHA-256 of concatenated sorted src/*.js records: relative path, LF, raw file bytes.');
  assert.deepEqual(provenance.commands.map(command => command.id), ['depot.item_filter', 'depot.item_filter']);
  const old = JSON.parse(raw96), s = deserialize(raw96);
  assert.equal(old.version, 96); assert.equal(old.tick, 0); assert.equal(old.crew.length, 7);
  assert.deepEqual(depot(old).storage.itemFilters, {
    tools: { kinds: ['mining_tool'], materials: ['alloy'], minQuality: 1, maxQuality: 4, minCondition: 25, maxCondition: 100 },
    keepsakes: { styles: ['art', 'quiet'], minQuality: 2, maxQuality: 4 },
  });
  assert.ok(VERSION >= 97); old.version = VERSION;
  assert.equal(hash(serialize(old)), hash(serialize(projectPreHydration(s)))); roundTrip(s);
  assert.ok(Object.values(s.sites).every(site => site.tiles.every(t => !t.storage || !Object.hasOwn(t.storage, 'foodFilter'))));
  step(s, 2); assert.equal(s.tick, provenance.continuation.tick); assert.equal(provenance.continuation.ticks, 2);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 96;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('optional neutral, empty-list and selective food rules preserve exact saved values', () => {
  const absent = createGame(74219, { regionSchema: 2 }); roundTrip(absent);
  assert.equal(Object.hasOwn(depot(absent).storage, 'foodFilter'), false);
  for (const value of [foodRule(), { ...foodRule(), kinds: [], recipes: [] },
    { preparation: 'raw', kinds: ['sunberry', 'fungalcap'], recipes: null, minQuality: 2, maxQuality: 3, minFreshness: 12.5 },
    { preparation: 'prepared', kinds: null, recipes: ['curd_bake', 'basic_ration'], minQuality: 4, maxQuality: 4, minFreshness: 100 }]) {
    const s = configured(); depot(s).storage.foodFilter = value;
    const before = serialize(s); validateDepotFoodAndOreFilters(s); assert.equal(serialize(s), before); roundTrip(s);
  }
});

test('all pre97 schemas reject food policy fields before migration while missing remains absent', () => {
  const old = JSON.parse(raw96); validateDepotFoodAndOreFilters(old);
  for (let version = 40; version < 97; version++) {
    const s = structuredClone(old); s.version = version; validateDepotFoodAndOreFilters(s);
    for (const value of [foodRule(), null, {}]) rejectDirect(s, v => { depot(v).storage.foodFilter = value; });
  }
  reject(old, s => { depot(s).storage.foodFilter = foodRule(); });
  for (const version of [undefined, null, 96.5, '97', NaN, Infinity]) rejectDirect(configured(), s => { s.version = version; });
});

test('only the exact foodFilter field on actual physical stockpile storage can own a rule', () => {
  const s = configured();
  for (const mutate of [v => { v.foodFilter = foodRule(); }, v => { v.sites.surface.foodFilter = foodRule(); },
    v => { depot(v).foodFilter = foodRule(); }, v => { depot(v).stock.foodFilter = foodRule(); },
    v => { v.crew[0].foodFilter = foodRule(); }, v => { v.fake = { storage: { foodFilter: foodRule() } }; },
    v => { depot(v).building = 'workshop'; }, v => { depot(v).x += 1; }, v => { depot(v).z = 3; },
    v => { v.sites.surface.id = 'elsewhere'; }, v => { v.sites.surface.tiles.push(depot(v)); },
  ]) reject(s, mutate);
  for (const key of ['food_filter', 'FoodFilter', 'foodFilters', 'depotFoodFilter', 'depot_food_filters', 'foodFilterBackup']) {
    reject(s, v => { v[key] = foodRule(); }); reject(s, v => { depot(v).storage[key] = foodRule(); });
  }
});

test('policy and list descriptors reject getters, inheritance, hidden and symbolic properties without execution', () => {
  const s = configured(), getter = () => { assert.fail('policy getter must never execute'); };
  for (const mutate of [
    v => { Object.defineProperty(depot(v).storage, 'foodFilter', { get: getter }); },
    v => { Object.defineProperty(depot(v).storage, 'foodFilter', { enumerable: false }); },
    v => { delete depot(v).storage.foodFilter; Object.setPrototypeOf(depot(v).storage, { foodFilter: foodRule() }); },
    v => { Object.setPrototypeOf(rule(v), { extra: true }); },
    v => { Object.defineProperty(rule(v), 'minQuality', { get: getter }); },
    v => { Object.defineProperty(rule(v), 'minQuality', { enumerable: false }); },
    v => { v[Symbol('food_filter')] = foodRule(); }, v => { rule(v)[Symbol('extra')] = 1; },
    v => { Object.defineProperty(v, 'depotFoodFilter', { get: getter }); },
    v => { rule(v).kinds = ['ration']; Object.defineProperty(rule(v).kinds, 0, { get: getter }); },
    v => { rule(v).kinds = ['ration']; Object.defineProperty(rule(v).kinds, 0, { enumerable: false }); },
    v => { rule(v).kinds = ['ration']; rule(v).kinds.extra = 'ration'; },
    v => { rule(v).kinds = ['ration']; rule(v).kinds[Symbol('extra')] = 'ration'; },
    v => { rule(v).kinds = ['ration']; Object.setPrototypeOf(rule(v).kinds, null); },
    v => { rule(v).kinds = Array(1); }, v => { rule(v).kinds = () => []; },
  ]) rejectDirect(s, mutate);
});

test('food rule schemas reject extra or missing fields, null saved rules and invalid enums or ranges', () => {
  const s = configured();
  for (const value of [null, {}, [], true, 1, 'any']) reject(s, v => { depot(v).storage.foodFilter = value; });
  for (const key of Object.keys(foodRule())) reject(s, v => { delete rule(v)[key]; });
  reject(s, v => { rule(v).extra = true; });
  for (const value of ['meal', '', null, true, 0, 'constructor', '__proto__']) reject(s, v => { rule(v).preparation = value; });
  for (const key of ['minQuality', 'maxQuality']) for (const value of [0, 5, 1.5, '2', null, false, Number.MAX_SAFE_INTEGER + 1]) reject(s, v => { rule(v)[key] = value; });
  reject(s, v => { rule(v).minQuality = 4; rule(v).maxQuality = 1; });
  for (const value of [-1, 101, '50', null, false, NaN, Infinity, undefined]) rejectDirect(s, v => { rule(v).minFreshness = value; });
  for (const [key, valid] of [['kinds', 'ration'], ['recipes', 'basic_ration']]) {
    for (const value of ['all', {}, true, [valid, valid], ['invalid'], ['constructor'], ['__proto__'], [null]]) reject(s, v => { rule(v)[key] = value; });
  }
});

test('food policy objects, lists and physical owner paths cannot have a second saved reference', () => {
  const s = configured();
  for (const mutate of [v => { v.alias = depot(v).storage; }, v => { v.alias = rule(v); },
    v => { rule(v).kinds = ['ration']; v.alias = rule(v).kinds; },
    v => { rule(v).recipes = ['basic_ration']; v.alias = rule(v).recipes; },
    v => { rule(v).kinds = []; rule(v).recipes = rule(v).kinds; },
    v => { const original = depot(v), other = v.sites.surface.tiles.find(t => t !== original); other.building = 'stockpile'; other.storage = original.storage; },
    v => { const original = depot(v), other = v.sites.surface.tiles.find(t => t !== original); other.building = 'stockpile'; other.storage = { ...original.storage }; },
    v => { v.alias = depot(v); }, v => { v.alias = v.sites.surface.tiles; },
    v => { v.alias = v.sites.surface; }, v => { v.alias = v.sites; },
  ]) rejectDirect(s, mutate);
});

test('declared floor ownership, descriptor-only lookup and null-prototype frozen policies are supported', () => {
  const s = { version: 97, sites: { surface: { id: 'surface', size: 1, levels: [{ z: 0 }, { z: 3 }], tiles: [
    { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 3, building: 'stockpile', storage: { foodFilter: foodRule() } },
  ] } } };
  validateDepotFoodAndOreFilters(s);
  for (const mutate of [v => { v.sites.surface.tiles[1].z = 1; }, v => { v.sites.surface.levels[1].z = 1; },
    v => { v.sites.surface.tiles[1].site = 'elsewhere'; }, v => { v.sites.surface.size = 2; },
    v => { Object.defineProperty(v.sites.surface.tiles[1], 'storage', { get() { assert.fail('owner getter must never execute'); } }); },
    v => { Object.defineProperty(v.sites.surface, 'size', { get() { assert.fail('size getter must never execute'); } }); },
    v => { Object.defineProperty(v.sites.surface, 'levels', { get() { assert.fail('levels getter must never execute'); } }); },
    v => { Object.defineProperty(v.sites.surface.tiles[1], 'site', { get() { assert.fail('site getter must never execute'); } }); },
  ]) rejectDirect(s, mutate);
  const t = s.sites.surface.tiles[1]; Object.setPrototypeOf(t.storage, null); Object.setPrototypeOf(t.storage.foodFilter, null);
  Object.freeze(t.storage.foodFilter); Object.freeze(t.storage); validateDepotFoodAndOreFilters(s);
});
