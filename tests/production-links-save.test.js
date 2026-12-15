import { projectPreHydration } from './helpers/legacy-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { setProductionLinks, productionLinksStatus } from '../src/production-links.js';
import { validateProductionLinks } from '../src/production-links-persistence.js';
import { haul, spillStorage } from '../src/industry.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { pathTo } from '../src/navigation.js';
import { tileAt } from '../src/spatial.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/production-links-schema91.${suffix}`, import.meta.url));
const raw91 = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const pos = (x, y, z = 0) => ({ x, y, z });
const stock = (x = 8, y = 10, z = 0) => ({ x, y, z, kind: 'stock' });
const colony = () => createGame(74219, { regionSchema: 2 });
const owner = s => tileAt(s.sites.surface, pos(13, 10));
const depot = s => tileAt(s.sites.surface, pos(8, 10));
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'all saved state survives exactly');
const roundTrip = s => { const restored = deserialize(serialize(s)); same(restored, s); return restored; };
const configured = (inputs = [stock()], outputs = [pos(8, 10)]) => {
  const s = colony(), result = setProductionLinks(s, 'surface', 13, 10, inputs, outputs);
  assert.equal(result.ok, true, result.message); return s;
};
const reject = (base, mutate) => {
  const changed = structuredClone(base); mutate(changed); const bytes = JSON.stringify(changed);
  assert.throws(() => deserialize(bytes), /production supply links/i); assert.equal(JSON.stringify(changed), bytes);
};

test('genuine schema91 migrates only its version and preserves exact native continuation', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw91), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '9093179474d7fe5e1711fff8af03973d084d331d246f2b6a2f4635b05943227d');
  const old = JSON.parse(raw91), s = deserialize(raw91);
  assert.equal(old.version, 91); assert.equal(old.tick, 3); assert.equal(old.supplyPolicies.orders.length, 1);
  old.version = VERSION; same(old, projectPreHydration(s)); roundTrip(s);
  assert.ok(Object.values(s.sites).every(site => site.tiles.every(t => !t.machine || !Object.hasOwn(t.machine, 'supplyLinks'))));
  step(s, provenance.continuation.ticks);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 91;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('absent, unrestricted, held and selected routes reload exactly without validation mutation', () => {
  for (const s of [colony(), configured(null, null), configured([], null), configured(null, []), configured([], []), configured()]) {
    const before = serialize(s); validateProductionLinks(s); assert.equal(serialize(s), before);
    const restored = roundTrip(s); step(s); step(restored); same(s, restored); roundTrip(restored);
  }
});

test('automatic and life support machine links are valid persistent owners', () => {
  const s = colony();
  for (const t of s.sites.surface.tiles.filter(t => t.machine)) {
    assert.equal(setProductionLinks(s, 'surface', t.x, t.y, [stock()], [], t.z).ok, true);
  }
  roundTrip(s);
});

test('removed or replaced stores retain unavailable addresses across save and reload', () => {
  const s = configured(), store = depot(s), before = totalResources(s);
  spillStorage(store); store.building = null; syncResources(s);
  assert.deepEqual(totalResources(s), before);
  const copy = roundTrip(s), status = productionLinksStatus(copy, 'surface', 13, 10);
  assert.deepEqual(status.inputs, [stock()]); assert.deepEqual(status.outputs, [pos(8, 10)]);
  assert.equal(status.inputStores[0].available, false); assert.equal(status.outputStores[0].available, false);
  // A historical import address and a now-empty depot cell are both valid;
  // admission cannot infer what kind of store occupied an address in the past.
  owner(copy).machine.supplyLinks = { inputs: [{ ...pos(9, 10), kind: 'imports' }], outputs: [pos(10, 10)] };
  roundTrip(copy);
});

test('explicit declared floors validate distinctly and undeclared floors reject', () => {
  const tiles = [0, 3].flatMap(z => Array.from({ length: 4 }, (_, i) => ({ x: i % 2, y: Math.floor(i / 2), z, building: null })));
  const site = { id: 'surface', size: 2, levels: [{ z: 0 }, { z: 3 }], tiles };
  const t = tiles[0]; t.building = 'refinery'; t.machine = { supplyLinks: { inputs: [stock(1, 0, 0), stock(1, 0, 3)], outputs: [pos(0, 1, 3)] } };
  const s = { version: 92, sites: { surface: site } }, before = JSON.stringify(s);
  validateProductionLinks(s); assert.equal(JSON.stringify(s), before);
  t.machine.supplyLinks.outputs[0].z = 1;
  assert.throws(() => validateProductionLinks(s), /production supply links.*address/i);
});

test('legacy saves reject canonical or disguised links before migration', () => {
  for (const version of [40, 90, 91]) {
    const old = JSON.parse(raw91); old.version = version;
    if (version < 91) delete old.supplyPolicies;
    reject(old, s => { owner(s).machine.supplyLinks = { inputs: null, outputs: null }; });
    reject(old, s => { s.supply_links = { inputs: [], outputs: [] }; });
  }
});

test('the focused validator admits integer later schemas and rejects malformed schema identities', () => {
  const s = configured(); s.version = 93;
  validateProductionLinks(s);
  for (const version of [91, '92', 92.5, NaN, Infinity]) {
    s.version = version; assert.throws(() => validateProductionLinks(s), /production supply links.*schema/i);
  }
});

test('misplaced, unsupported and shadow link owners reject without normalization', () => {
  const s = configured();
  const mutations = [
    v => { v.supplyLinks = { inputs: null, outputs: null }; },
    v => { owner(v).supplyLinks = { inputs: null, outputs: null }; },
    v => { v.crew[0].supplyLinks = { inputs: null, outputs: null }; },
    v => { depot(v).machine = { supplyLinks: { inputs: null, outputs: null } }; },
    v => { owner(v).machine.input.supplyLinks = {}; },
    v => { owner(v).machine.SupplyLinks = {}; },
    v => { owner(v).machine.supplyLinksShadow = {}; },
    v => { owner(v).machine.supply_links = {}; },
    v => { v.sites.surface.supplyLinks = {}; },
    v => { owner(v).building = 'sanitary'; },
  ];
  for (const mutate of mutations) reject(s, mutate);
  const escaped = serialize(s).replace('"supplyLinks"', '"supply\\u004cinksShadow"');
  assert.throws(() => deserialize(escaped), /production supply links/i);
});

test('malformed records, list entries and unknown keys reject atomically', () => {
  const s = configured();
  for (const value of [null, [], false, {}, { inputs: null }, { inputs: null, outputs: null, enabled: true }, { inputs: {}, outputs: null }, { inputs: null, outputs: [null] }]) {
    reject(s, v => { owner(v).machine.supplyLinks = value; });
  }
  const invalid = [
    { x: 8, y: 10, kind: 'stock' }, { ...stock(), site: 'wreck' }, { ...stock(), kind: 'drop' },
    { ...stock(), x: 8.5 }, { ...stock(), y: -1 }, { ...stock(), z: 1 }, { ...stock(), x: Number.MAX_SAFE_INTEGER + 1 },
    { ...stock(), x: '8' }, { ...stock(), z: null }, { ...stock(), amount: 1 }, stock(13, 10),
  ];
  for (const value of invalid) reject(s, v => { owner(v).machine.supplyLinks.inputs = [value]; });
  for (const value of [{ ...pos(8, 10), kind: 'stock' }, { x: 8, y: 10 }, pos(13, 10), pos(32, 0), pos(8, 10, -1)]) {
    reject(s, v => { owner(v).machine.supplyLinks.outputs = [value]; });
  }
});

test('duplicate cells and non-JSON array shadows are rejected', () => {
  const s = configured();
  reject(s, v => { owner(v).machine.supplyLinks.inputs = [stock(), stock()]; });
  reject(s, v => { owner(v).machine.supplyLinks.inputs = [stock(), { ...stock(), kind: 'imports' }]; });
  reject(s, v => { owner(v).machine.supplyLinks.outputs = [pos(8, 10), pos(8, 10)]; });
  for (const mutate of [
    links => { links.inputs = new Array(1); },
    links => { links.inputs.extra = 'shadow'; },
    links => { links.inputs[0][Symbol('extra')] = true; },
    links => { links[Symbol('extra')] = true; },
  ]) {
    const copy = structuredClone(s); mutate(owner(copy).machine.supplyLinks);
    assert.throws(() => validateProductionLinks(copy), /production supply links/i);
  }
});

// Staged format fixtures use actual custody transfers; they do not claim an
// ordinary colony journey. Policy changes must never erase a carried parcel.
function inputPickup() {
  const s = colony(), c = s.crew[0], target = pos(7, 9);
  c.intent = { type: 'haul', target: pos(8, 10), source: 'stock', items: { water: 1 }, destination: { kind: 'input', target } };
  for (let i = 0; i < 4 && !c.carry; i++) assert.equal(haul(s, c, s.sites.surface, pathTo), true);
  assert.equal(c.carry?.water, 1); syncResources(s);
  assert.equal(setProductionLinks(s, 'surface', target.x, target.y, [], null).ok, true);
  return { s, c, target };
}

test('already-carried inputs reload and deliver under a newly held input policy', () => {
  const { s, c, target } = inputPickup(), before = totalResources(s), restored = roundTrip(s);
  for (const state of [s, restored]) {
    const crew = state.crew.find(other => other.id === c.id);
    for (let i = 0; i < 8 && crew.carry; i++) haul(state, crew, state.sites.surface, pathTo);
    assert.equal(crew.carry, null); assert.equal(tileAt(state.sites.surface, target).machine.input.water, 1); syncResources(state);
    assert.deepEqual(totalResources(state), before); roundTrip(state);
  }
  same(s, restored);
});

test('already-carried outputs reload and deliver under a newly held output policy', () => {
  const s = configured(), c = s.crew[0], machine = owner(s);
  add(machine.machine.output, extract(depot(s).stock, { alloy: 1 })); Object.assign(c, pos(12, 10));
  c.intent = { type: 'haul', target: pos(13, 10), source: 'output', items: { alloy: 1 }, destination: { kind: 'stock', target: pos(8, 10) } };
  for (let i = 0; i < 4 && !c.carry; i++) haul(s, c, s.sites.surface, pathTo);
  assert.equal(c.carry?.alloy, 1); syncResources(s);
  assert.equal(setProductionLinks(s, 'surface', 13, 10, null, []).ok, true);
  const before = totalResources(s), restored = roundTrip(s);
  for (const state of [s, restored]) {
    const crew = state.crew.find(other => other.id === c.id);
    for (let i = 0; i < 12 && crew.carry; i++) haul(state, crew, state.sites.surface, pathTo);
    assert.equal(crew.carry, null); syncResources(state); assert.deepEqual(totalResources(state), before); roundTrip(state);
  }
  same(s, restored);
});

test('stale uncollected intents remain loadable and release before actual pickup', () => {
  const s = colony(), c = s.crew[0], target = pos(7, 9);
  c.intent = { type: 'haul', target: pos(8, 10), source: 'stock', items: { water: 1 }, destination: { kind: 'input', target } };
  tileAt(s.sites.surface, target).machine.supplyLinks = { inputs: [], outputs: null };
  const restored = roundTrip(s), before = totalResources(restored), crew = restored.crew[0];
  haul(restored, crew, restored.sites.surface, pathTo);
  assert.equal(crew.intent, null); assert.equal(crew.carry ?? null, null); assert.deepEqual(totalResources(restored), before); roundTrip(restored);
});
