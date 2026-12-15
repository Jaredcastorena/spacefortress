import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { executeAction } from '../src/controls.js';
import { validateDepotFoodAndOreFilters } from '../src/depot-food-filter-persistence.js';
import { syncResources } from '../src/inventory.js';
import { at, deserialize, serialize } from '../src/simulation.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = suffix => readFileSync(new URL('./fixtures/depot-ore-schema134.' + suffix, import.meta.url));
const compressed = fixture('json.gz'), raw = gunzipSync(compressed).toString();
const depot = s => at(s.sites.surface, 8, 10);
const escapeFilter = s => serialize(s).replace('"oreFilter"', '"ore\\u0046ilter"');

test('native 134 depot keeps food selection, ore cap and reserve with no inferred ore rule', () => {
  const evidence = JSON.parse(fixture('provenance.json'));
  assert.equal(hash(compressed), evidence.gzipSHA256);
  assert.equal(hash(raw), evidence.jsonSHA256);
  assert.equal(hash(JSON.stringify(evidence.actions)), evidence.actionsSHA256);
  const old = JSON.parse(raw), s = deserialize(raw);
  assert.equal(old.version, 134);
  assert.equal(s.version, VERSION);
  const { storage } = depot(s);
  assert.equal(storage.limits.ore, 7);
  assert.equal(storage.withdrawalReserves.ore, 1.5);
  assert.deepEqual(storage.foodFilter.kinds, ['fungalcap', 'sunberry']);
  assert.ok(!Object.hasOwn(storage, 'oreFilter'));
  old.version = VERSION;
  assert.equal(hash(serialize(s)), hash(serialize(old)));
});

test('selective and cleared depot rules save exactly without changing off-grade stock', () => {
  let s = deserialize(raw);
  Object.assign(depot(s).stock, { ore: 2, _ore: { starfall: 2 } });
  syncResources(s);
  const original = structuredClone(depot(s));
  for (const filter of ['mixed', null]) {
    const result = executeAction(s, 'depot.ore_filter', { site: 'surface', x: 8, y: 10, z: 0, filter });
    assert.ok(result.ok, result.message);
    const saved = serialize(s);
    s = deserialize(saved);
    assert.equal(hash(serialize(s)), hash(saved));
    const expected = structuredClone(original);
    if (filter !== null) expected.storage.oreFilter = filter;
    assert.deepEqual(depot(s), expected);
  }
});

// Two declared floors allow cheap, descriptor-sensitive checks on the same
// traversal as deserialize, including aliases that JSON cannot represent.
function sample(oreFilter, version = VERSION) {
  const tile = { building: 'stockpile', x: 0, y: 0, z: 3, storage: { oreFilter } };
  const site = { id: 'surface', size: 1, levels: [{ z: 0 }, { z: 3 }], tiles: [{ x: 0, y: 0, z: 0 }, tile] };
  return { version, sites: { surface: site } };
}
const reject = s => assert.throws(() => validateDepotFoodAndOreFilters(s), /depot ore filters/i);

test('all earlier schemas reject ore selection before migration, including escaped JSON keys', () => {
  for (let version = 40; version < 135; version++) reject(sample('mixed', version));
  for (const version of [null, 134.5, '135', NaN, Infinity]) reject(sample('pooled', version));
  const old = JSON.parse(raw);
  depot(old).storage.oreFilter = 'mixed';
  assert.throws(() => deserialize(escapeFilter(old)), /depot ore filters legacy schema/i);
});

test('only exact grade strings can be stored, clearing requires an absent key', () => {
  for (const filter of ['miststone', 'emberite', 'duskshale', 'starfall', 'pooled', 'mixed']) {
    validateDepotFoodAndOreFilters(sample(filter));
  }
  for (const filter of [undefined, null, '', 'any', 'Mixed', 'mixed ', '__proto__', false, 1, ['pooled'], { grade: 'starfall' }]) {
    reject(sample(filter));
  }
  const s = deserialize(raw);
  depot(s).storage.oreFilter = null;
  assert.throws(() => deserialize(serialize(s)), /depot ore filters rule/i);
  delete depot(s).storage.oreFilter;
  s.stats.extra = { storage: { oreFilter: 'mixed' } };
  assert.throws(() => deserialize(escapeFilter(s)), /depot ore filters owner/i);
});

test('ore rules require a unique physical owner and reject inherited, hidden and disguised keys', () => {
  const getter = () => assert.fail('policy getter must never run');
  for (const mutate of [
    (s, t) => { t.building = 'refinery'; }, (s, t) => { t.z = 1; },
    (s, t) => { t.site = 'elsewhere'; }, (s, t) => { t.x = 1; },
    s => { s.alias = s.sites; }, s => { s.alias = s.sites.surface; },
    s => { s.alias = s.sites.surface.tiles; }, (s, t) => { s.alias = t; },
    (s, t) => { s.alias = t.storage; },
    (s, t) => { Object.defineProperty(t, 'storage', { get: getter }); },
    (s, t) => { Object.defineProperty(t.storage, 'oreFilter', { get: getter }); },
    (s, t) => { Object.defineProperty(t.storage, 'oreFilter', { enumerable: false }); },
    s => { s.extra = Object.create({ oreFilter: 'pooled' }); },
  ]) {
    const s = sample('mixed');
    mutate(s, s.sites.surface.tiles[1]);
    reject(s);
  }
  for (const key of ['ore_filter', 'OreFilter', 'oreFilters', 'depotOreFilter', 'depot_ore_filters', 'oreFilterBackup', Symbol('ore_filter')]) {
    const s = sample('mixed');
    s.sites.surface.tiles[1].storage[key] = 'pooled';
    reject(s);
  }
});
