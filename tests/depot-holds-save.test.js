import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { validateDepotWithdrawalHolds } from '../src/depot-hold-persistence.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/depot-holds-schema97.${suffix}`, import.meta.url));
const raw97 = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const holdList = () => ['food', 'air'];
const depot = s => s.sites.surface.tiles.find(t => t.building === 'stockpile');
const rule = s => depot(s).storage.withdrawalHolds;
const configured = () => {
  const s = createGame(74219, { regionSchema: 2 });
  assert.equal(s.version, VERSION); depot(s).storage.withdrawalHolds = holdList();
  return s;
};
const roundTrip = s => { const before = serialize(s), restored = deserialize(before); assert.equal(hash(serialize(restored)), hash(before)); return restored; };
const rejectDirect = (base, mutate) => { const s = structuredClone(base); mutate(s); assert.throws(() => validateDepotWithdrawalHolds(s), /depot withdrawal holds/i); };
const reject = (base, mutate) => {
  const s = structuredClone(base); mutate(s); const before = serialize(s);
  assert.throws(() => deserialize(before), /depot withdrawal holds/i); assert.equal(serialize(s), before);
};

test('genuine schema97 food and item rules migrate version-only and continue exactly two ticks', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw97), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '859b1910ecd1325f96c7a894cc844c65db5e7042d91f25aaffab8b5006b0b719');
  assert.deepEqual(provenance.commands.map(c => c.id), ['depot.food_filter', 'depot.item_filter']);
  const old = JSON.parse(raw97), s = deserialize(raw97);
  assert.equal(old.version, 97); assert.equal(old.tick, 0); assert.equal(old.crew.length, 7);
  assert.equal(depot(old).storage.foodFilter.preparation, 'raw');
  assert.deepEqual(depot(old).storage.foodFilter.kinds, ['ration', 'fungalcap']);
  assert.equal(depot(old).storage.foodFilter.minFreshness, 25);
  assert.deepEqual(depot(old).storage.itemFilters.tools.kinds, ['mining_tool']);
  assert.ok(VERSION >= 98); old.version = VERSION;
  assert.equal(hash(serialize(old)), hash(serialize(projectPreHydration(s)))); roundTrip(s);
  assert.ok(Object.values(s.sites).every(site => site.tiles.every(t => !t.storage || !Object.hasOwn(t.storage, 'withdrawalHolds'))));
  step(s, 2); assert.equal(s.tick, provenance.continuation.tick); assert.equal(provenance.continuation.ticks, 2);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 97;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('optional empty and selected resource holds preserve exact saved values', () => {
  const absent = createGame(74219, { regionSchema: 2 }); roundTrip(absent);
  assert.equal(Object.hasOwn(depot(absent).storage, 'withdrawalHolds'), false);
  for (const value of [[], ['food'], ['tools', 'air', 'food'], ['ore', 'ice', 'keepsakes', 'water']]) {
    const s = configured(); depot(s).storage.withdrawalHolds = value;
    const before = serialize(s); validateDepotWithdrawalHolds(s); assert.equal(serialize(s), before); roundTrip(s);
  }
});

test('all pre98 schemas reject withdrawal policy fields before migration while missing remains absent', () => {
  const old = JSON.parse(raw97); validateDepotWithdrawalHolds(old);
  for (let version = 40; version < 98; version++) {
    const s = structuredClone(old); s.version = version; validateDepotWithdrawalHolds(s);
    for (const value of [holdList(), null, {}]) rejectDirect(s, v => { depot(v).storage.withdrawalHolds = value; });
  }
  reject(old, s => { depot(s).storage.withdrawalHolds = holdList(); });
  for (const version of [undefined, null, 97.5, '98', NaN, Infinity]) rejectDirect(configured(), s => { s.version = version; });
});

test('only the exact withdrawalHolds field on actual physical stockpile storage can own a rule', () => {
  const s = configured();
  for (const mutate of [v => { v.withdrawalHolds = holdList(); }, v => { v.sites.surface.withdrawalHolds = holdList(); },
    v => { depot(v).withdrawalHolds = holdList(); }, v => { depot(v).stock.withdrawalHolds = holdList(); },
    v => { v.crew[0].withdrawalHolds = holdList(); }, v => { v.fake = { storage: { withdrawalHolds: holdList() } }; },
    v => { depot(v).building = 'workshop'; }, v => { depot(v).x += 1; }, v => { depot(v).z = 3; },
    v => { v.sites.surface.id = 'elsewhere'; }, v => { v.sites.surface.tiles.push(depot(v)); },
  ]) reject(s, mutate);
  for (const key of ['withdrawal_holds', 'WithdrawalHolds', 'withdrawalHoldsCopy', 'depotWithdrawalHolds', 'depot_withdrawal_holds', 'withdrawalHoldsBackup']) {
    reject(s, v => { v[key] = holdList(); }); reject(s, v => { depot(v).storage[key] = holdList(); });
  }
});

test('hold descriptors reject getters, hidden and symbolic properties without execution', () => {
  const s = configured(), getter = () => { assert.fail('hold getter must never execute'); };
  for (const mutate of [
    v => { Object.defineProperty(depot(v).storage, 'withdrawalHolds', { get: getter }); },
    v => { Object.defineProperty(depot(v).storage, 'withdrawalHolds', { enumerable: false }); },
    v => { delete depot(v).storage.withdrawalHolds; Object.setPrototypeOf(depot(v).storage, { withdrawalHolds: holdList() }); },
    v => { Object.defineProperty(rule(v), 0, { get: getter }); },
    v => { Object.defineProperty(rule(v), 0, { enumerable: false }); },
    v => { v[Symbol('withdrawal_holds')] = holdList(); }, v => { rule(v)[Symbol('extra')] = 'food'; },
    v => { Object.defineProperty(v, 'depotWithdrawalHolds', { get: getter }); },
    v => { rule(v).extra = 'food'; }, v => { Object.setPrototypeOf(rule(v), null); },
    v => { Object.setPrototypeOf(rule(v), Object.create(Array.prototype)); },
  ]) rejectDirect(s, mutate);
});

test('hold lists reject wrong shapes, unknown or duplicate resources and sparse arrays', () => {
  const s = configured();
  for (const value of [null, {}, true, 1, 'food', ['food', 'food'], ['invalid'], ['constructor'], ['__proto__'], [null], [1], [['food']]]) reject(s, v => { depot(v).storage.withdrawalHolds = value; });
  for (const value of [Array(1), undefined, () => []]) rejectDirect(s, v => { depot(v).storage.withdrawalHolds = value; });
});

test('hold lists and physical owner paths cannot have a second saved reference', () => {
  const s = configured();
  for (const mutate of [v => { v.alias = depot(v).storage; }, v => { v.alias = rule(v); },
    v => { const original = depot(v), other = v.sites.surface.tiles.find(t => t !== original); other.building = 'stockpile'; other.storage = original.storage; },
    v => { const original = depot(v), other = v.sites.surface.tiles.find(t => t !== original); other.building = 'stockpile'; other.storage = { ...original.storage }; },
    v => { v.alias = depot(v); }, v => { v.alias = v.sites.surface.tiles; },
    v => { v.alias = v.sites.surface; }, v => { v.alias = v.sites; },
  ]) rejectDirect(s, mutate);
});

test('declared floor ownership, descriptor-only lookup and null-prototype storage and frozen hold lists are supported', () => {
  const s = { version: 98, sites: { surface: { id: 'surface', size: 1, levels: [{ z: 0 }, { z: 3 }], tiles: [
    { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 3, building: 'stockpile', storage: { withdrawalHolds: holdList() } },
  ] } } };
  validateDepotWithdrawalHolds(s);
  for (const mutate of [v => { v.sites.surface.tiles[1].z = 1; }, v => { v.sites.surface.levels[1].z = 1; },
    v => { v.sites.surface.tiles[1].site = 'elsewhere'; }, v => { v.sites.surface.size = 2; },
    v => { Object.defineProperty(v.sites.surface.tiles[1], 'storage', { get() { assert.fail('owner getter must never execute'); } }); },
    v => { Object.defineProperty(v.sites.surface, 'size', { get() { assert.fail('size getter must never execute'); } }); },
    v => { Object.defineProperty(v.sites.surface, 'levels', { get() { assert.fail('levels getter must never execute'); } }); },
    v => { Object.defineProperty(v.sites.surface.tiles[1], 'site', { get() { assert.fail('site getter must never execute'); } }); },
  ]) rejectDirect(s, mutate);
  const t = s.sites.surface.tiles[1]; Object.setPrototypeOf(t.storage, null);
  Object.freeze(t.storage.withdrawalHolds); Object.freeze(t.storage); validateDepotWithdrawalHolds(s);
});
