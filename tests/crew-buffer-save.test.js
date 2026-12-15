import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/data.js';
import { MAX_CREW } from '../src/crew-identity.js';
import { validateOriginalCrewBuffers, validateCrewBuffers } from '../src/crew-buffer-persistence.js';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const home = { site: 'surface', x: 8, y: 10, z: 0 };
const remote = { site: 'wreck', x: 4, y: 11, z: 0 };
const tile = (s, p) => at(s.sites[p.site], p.x, p.y, p.z);
function act(s, id, args) {
  const result = executeAction(s, id, args, 'test');
  assert.ok(result.ok, result.message);
}
function roundTrip(s) {
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(serialize(restored) === bytes, 'save survives reload byte for byte');
  return restored;
}

test('a depot and an empty remote dock retain separate buffers alongside existing withdrawal rules', () => {
  const s = fresh(), stock = structuredClone(tile(s, home).stock);
  for (const p of [home, remote]) assert.ok(!Object.hasOwn(tile(s, p), 'crewBuffer'));
  act(s, 'depot.reserve', { ...home, resource: 'water', minimum: 5 });
  act(s, 'depot.hold', { ...home, resource: 'air', enabled: true });
  const policy = structuredClone(tile(s, home).storage);
  act(s, 'supply.crew_buffer', { ...home, count: MAX_CREW });
  act(s, 'supply.crew_buffer', { ...remote, count: 1 });
  const restored = roundTrip(s);
  assert.equal(tile(restored, home).crewBuffer, MAX_CREW);
  assert.equal(tile(restored, remote).crewBuffer, 1);
  assert.deepEqual(tile(restored, home).storage, policy);
  assert.deepEqual(tile(restored, home).stock, stock);
  assert.deepEqual(tile(restored, remote).imports, {});
  act(restored, 'supply.crew_buffer', { ...home, count: 0 });
  const cleared = roundTrip(restored);
  assert.ok(!Object.hasOwn(tile(cleared, home), 'crewBuffer'));
  assert.equal(tile(cleared, remote).crewBuffer, 1);
});

test('schema 153 migrates without new fields and rejects injected names before migration', () => {
  const s = fresh();
  const legacy = () => serialize({ ...s, version: 153 });
  assert.ok(serialize(deserialize(legacy())) === serialize(s), 'only the version changes');
  for (const [owner, key] of [[tile(s, home), 'crewBuffer'], [tile(s, remote), 'crew_buffer'], [s, 'crewBufferBackup']]) {
    owner[key] = 2;
    assert.throws(() => deserialize(legacy()), /crew buffer/i);
    for (const version of [40, 122, 152, 153]) {
      assert.throws(() => validateOriginalCrewBuffers(s, version), /crew buffer/i);
    }
    delete owner[key];
  }
  tile(s, remote).crewBuffer = 0;
  assert.throws(() => deserialize(serialize(s)), /crew buffer/i);
});

// Only physical ownership is under test here. The save loader checks the
// inventory contents and storage policy separately.
function stacked() {
  const dock = { x: 0, y: 0, z: 0, building: 'dock', imports: {}, crewBuffer: 2 };
  const depot = { x: 0, y: 0, z: 3, building: 'stockpile', stock: {}, storage: {}, crewBuffer: 2 };
  const site = { id: 'wreck', size: 1, levels: [{ z: 0 }, { z: 3 }], tiles: [dock, depot] };
  const s = { version: VERSION, sites: { wreck: site } };
  return { s, site, dock, depot };
}
function reject(change) {
  const fixture = stacked();
  change(fixture);
  assert.throws(() => validateCrewBuffers(fixture.s), /crew buffer/i);
}

test('each physical owner accepts a positive bounded integer on its own declared deck', () => {
  const { s, dock, depot } = stacked();
  const before = JSON.stringify(s);
  validateOriginalCrewBuffers(s);
  validateCrewBuffers(s);
  assert.equal(JSON.stringify(s), before);
  assert.equal(dock.crewBuffer, depot.crewBuffer);
  for (const count of [undefined, null, false, true, 0, -1, 1.5, MAX_CREW + 1, Infinity, NaN, '2', [2], { count: 2 }]) {
    reject(({ depot }) => { depot.crewBuffer = count; });
  }
  for (const change of [
    ({ s }) => { s.version = 153; },
    ({ depot }) => { depot.z = 0; },
    ({ depot }) => { depot.site = 'surface'; },
    ({ depot }) => { depot.x = 1; },
    ({ site }) => { site.id = 'surface'; },
    ({ site }) => { site.levels[1].z = 4; },
    ({ site }) => site.tiles.reverse(),
    ({ depot }) => { depot.building = 'farm'; },
    ({ dock }) => { delete dock.imports; },
    ({ depot }) => { delete depot.stock; },
    ({ dock }) => { dock.stock = {}; },
    ({ depot }) => { depot.storage.crewBuffer = 1; },
    ({ dock }) => { dock.imports.crewBuffer = 1; },
    ({ s }) => { s.other = { building: 'dock', imports: {}, crewBuffer: 1 }; },
  ]) reject(change);
});

test('crew buffers reject repeated references along the complete source path', () => {
  for (const pick of [
    ({ s }) => s, ({ s }) => s.sites, ({ site }) => site, ({ site }) => site.tiles,
    ({ site }) => site.levels, ({ site }) => site.levels[1], ({ depot }) => depot,
    ({ depot }) => depot.stock, ({ depot }) => depot.storage, ({ dock }) => dock, ({ dock }) => dock.imports,
  ]) reject(f => Object.defineProperty(f.s, 'hidden', { value: pick(f) }));
  reject(({ dock, depot }) => { dock.imports = depot.stock; });
});

test('crew buffer admission rejects inherited, hidden and shadow fields without invoking getters', () => {
  let reads = 0;
  const getter = { enumerable: true, get() { reads++; return 2; } };
  for (const change of [
    ({ dock }) => { dock[Symbol('crewBuffer')] = 1; },
    ({ s }) => { s.extra = Object.create({ crewBuffer: 1 }); },
    ({ depot }) => { depot['CREW-BUFFER'] = 2; },
    ({ s }) => Object.defineProperty(s, 'hidden', { value: { crewSupplyBuffer: 2 } }),
    ({ dock }) => Object.defineProperty(dock, 'crewBuffer', getter),
    ({ depot }) => Object.defineProperty(depot, 'crewBuffer', { enumerable: false }),
  ]) {
    reject(change);
    const f = stacked();
    delete f.dock.crewBuffer;
    delete f.depot.crewBuffer;
    change(f);
    assert.throws(() => validateOriginalCrewBuffers(f.s, 153), /crew buffer/i);
  }
  for (const change of [
    ({ depot }) => Object.defineProperty(depot, 'building', getter),
    ({ dock }) => Object.defineProperty(dock, 'imports', getter),
    ({ s }) => Object.defineProperty(s, 'version', getter),
    ({ site }) => Object.defineProperty(site.tiles, 1, { enumerable: false }),
  ]) reject(change);
  assert.equal(reads, 0);
});
