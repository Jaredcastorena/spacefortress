import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION, RESOURCES, DEPOT_CAPACITY } from '../src/data.js';
import { deserialize, serialize, step, order } from '../src/simulation.js';
import { setDepotReserve, setDepotHold, setDepotLimit, setDepotAccepted } from '../src/storage.js';
import { depotReserveStatus, depotWithdrawalBudget } from '../src/depot-reserves.js';
import { validateOriginalDepotReserves, validateDepotReserves } from '../src/depot-reserve-persistence.js';
import { setProductionOrder, operateMachine } from '../src/production.js';
import { haul } from '../src/industry.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { pathTo } from '../src/navigation.js';

const file = suffix => readFileSync(new URL(`./fixtures/depot-reserves-schema122.${suffix}`, import.meta.url));
const raw122 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const current = () => deserialize(raw122);
const depot = s => s.sites.surface.tiles.find(t => t.building === 'stockpile');
const farm = s => s.sites.surface.tiles.find(t => t.building === 'farm');
const minimums = s => depot(s).storage.withdrawalReserves;
const ok = result => assert.equal(result.ok, true, result.message);
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
function configure(s, resource = 'water', minimum = 20) {
  const t = depot(s); ok(setDepotReserve(s, 'surface', t.x, t.y, resource, minimum, t.z)); return s;
}
function validBase() { const s = configure(current()); validateDepotReserves(s); roundTrip(s); return s; }
function rejectJSON(base, change, loaderError = /depot withdrawal reserves/i) {
  const s = structuredClone(base); change(s); const bytes = JSON.stringify(s);
  assert.throws(() => validateDepotReserves(s), /depot withdrawal reserves/i);
  assert.throws(() => deserialize(bytes), loaderError); assert.equal(JSON.stringify(s), bytes);
}

test('depot reserves genuine122 changes only version and preserves exact existing-policy two-tick continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw122), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'f7fdb6126b7b52cba02947219e26e789eade52a66b3cc855ec15b366c95ba412');
  assert.equal(provenance.sourceFileCount, 222); assert.equal(provenance.tickCap, 2);
  assert.deepEqual(provenance.commands.map(action => action.id), ['production.power_reserve']);
  assert.equal(hash(JSON.stringify(provenance.commands)), provenance.actionTraceSHA256);
  const original = JSON.parse(raw122), s = current();
  assert.equal(original.version, 122); assert.equal(original.tick, 0); assert.equal(s.version, VERSION);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  assert.ok(Object.values(s.sites).every(site => site.tiles.every(t => !t.storage || !Object.hasOwn(t.storage, 'withdrawalReserves'))));
  const refinery = state => state.sites.surface.tiles.find(t => t.building === 'refinery');
  assert.deepEqual(refinery(s).machine.productionPowerReserve, provenance.start.productionPowerReserve);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  assert.deepEqual(refinery(s).machine.productionPowerReserve, provenance.continuation.productionPowerReserve);
  const future = JSON.parse(serialize(s)); future.version = 122;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('depot reserves absent partial above-stock and removed policies preserve exact saves and next ticks', () => {
  const removed = configure(current()); configure(removed, 'water', 0);
  const cases = [current(), configure(current()), configure(current(), 'water', DEPOT_CAPACITY), removed];
  assert.deepEqual(cases.map(s => minimums(s)?.water), [undefined, 20, DEPOT_CAPACITY, undefined]);
  for (const s of cases) {
    const before = serialize(s); validateOriginalDepotReserves(s); validateDepotReserves(s); depotReserveStatus(depot(s)); assert.equal(serialize(s), before);
    const copy = roundTrip(s); step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  }
});

test('depot reserves accept all canonical resources and fractional nonitem boundaries without creating material', () => {
  const s = current(), stock = structuredClone(depot(s).stock), totals = totalResources(s);
  for (const resource of RESOURCES) configure(s, resource, ['tools', 'keepsakes'].includes(resource) ? 1 : .125);
  roundTrip(s); assert.deepEqual(depot(s).stock, stock); assert.deepEqual(totalResources(s), totals);
  for (const resource of RESOURCES) configure(s, resource, DEPOT_CAPACITY);
  roundTrip(s); assert.deepEqual(depot(s).stock, stock); assert.deepEqual(totalResources(s), totals);
  assert.ok(RESOURCES.every(resource => depotWithdrawalBudget(depot(s), 'stock', resource) === 0));
  for (const resource of RESOURCES) configure(s, resource, 0);
  assert.equal(Object.hasOwn(depot(s).storage, 'withdrawalReserves'), false); roundTrip(s);
});

test('depot reserves coexist with absolute holds delivery limits and acceptance filters on reload', () => {
  const s = configure(current()), t = depot(s);
  ok(setDepotHold(s, 'surface', t.x, t.y, 'water', true, t.z));
  ok(setDepotLimit(s, 'surface', t.x, t.y, 'water', 10, t.z));
  ok(setDepotAccepted(s, 'surface', t.x, t.y, 'water', false, t.z));
  const copy = roundTrip(s), restored = depot(copy);
  assert.equal(depotWithdrawalBudget(restored, 'stock', 'water'), 0); assert.equal(restored.storage.limits.water, 10);
  assert.equal(restored.storage.accepted.includes('water'), false); assert.deepEqual(minimums(copy), { water: 20 });
  ok(setDepotHold(copy, 'surface', restored.x, restored.y, 'water', false, restored.z));
  assert.equal(depotWithdrawalBudget(restored, 'stock', 'water'), restored.stock.water - 20); roundTrip(copy);
});

test('depot reserves preserve native already-extracted construction payments under a raised minimum', () => {
  const s = current(), result = order(s, 'surface', 11, 10, 'build', 'battery', 0); ok(result); roundTrip(s);
  assert.equal(result.job.sources.reduce((n, source) => n + (source.items.alloy || 0), 0), 4);
  const job = structuredClone(result.job), stock = structuredClone(depot(s).stock), totals = totalResources(s);
  configure(s, 'alloy', DEPOT_CAPACITY); configure(s, 'components', DEPOT_CAPACITY);
  assert.deepEqual(s.jobs.find(j => j.id === job.id), job); assert.deepEqual(depot(s).stock, stock); assert.deepEqual(totalResources(s), totals);
  const copy = roundTrip(s); step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
});

// Save-format setup transfers only existing founder stock via native custody
// routines. These cases do not claim fresh acquisition or settlement endurance.
test('depot reserves preserve delivered inputs and a committed paid farm batch without clipping metadata', () => {
  const s = current(), site = s.sites.surface, t = farm(s), c = s.crew[0];
  const parcel = extract(depot(s).stock, { water: 1, fertilizer: .25 }); assert.ok(parcel); add(t.machine.input, parcel); syncResources(s); roundTrip(s);
  configure(s, 'water', DEPOT_CAPACITY); configure(s, 'fertilizer', DEPOT_CAPACITY);
  const delivered = roundTrip(s); assert.deepEqual(farm(delivered).machine.input, t.machine.input);
  ok(setProductionOrder(s, site.id, t.x, t.y, 'batches', 2, t.z));
  const result = order(s, site.id, t.x, t.y, 'operate', t.building, t.z); ok(result); c.job = result.job.id; result.job.worker = c.id;
  operateMachine(s, c, result.job, site, pathTo); syncResources(s);
  assert.equal(t.machine.batch.water, 1); assert.ok(t.machine.progress > 0);
  const copy = roundTrip(s), m = farm(copy).machine;
  assert.deepEqual(m.batch, t.machine.batch); assert.equal(m.progress, t.machine.progress); assert.deepEqual(m.order, t.machine.order);
  assert.deepEqual(totalResources(copy), totalResources(s)); assert.deepEqual(minimums(copy), minimums(s));
});

test('depot reserves preserve already-carried source cargo and exact native delivery after reload', () => {
  const s = current(), c = s.crew[0], t = farm(s), source = depot(s), target = { x: t.x, y: t.y, z: t.z };
  c.intent = { type: 'haul', target: { x: source.x, y: source.y, z: source.z }, source: 'stock', items: { water: 1 }, destination: { kind: 'input', target } };
  for (let i = 0; i < 4 && !c.carry; i++) haul(s, c, s.sites.surface, pathTo);
  assert.equal(c.carry?.water, 1); syncResources(s); roundTrip(s);
  const payload = structuredClone(c.carry); configure(s, 'water', DEPOT_CAPACITY); assert.deepEqual(c.carry, payload);
  const before = totalResources(s), copy = roundTrip(s);
  for (const state of [s, copy]) {
    const crew = state.crew[0];
    for (let i = 0; i < 8 && crew.carry; i++) haul(state, crew, state.sites.surface, pathTo);
    assert.equal(crew.carry, null); assert.equal(farm(state).machine.input.water, 1);
    syncResources(state); assert.deepEqual(totalResources(state), before); roundTrip(state);
  }
  assert.equal(serialize(copy), serialize(s));
});

test('depot reserves original122 rejects canonical shadow and nested future fields before migration', () => {
  const base = JSON.parse(raw122); assert.equal(serialize(deserialize(raw122)), serialize({ ...base, version: VERSION }));
  for (const change of [
    s => { depot(s).storage.withdrawalReserves = { water: 20 }; }, s => { s.withdrawal_reserves = { water: 20 }; },
    s => { s.extra = { depotWithdrawalReservesShadow: {} }; }, s => { s.sites.surface.depot_reserves = []; },
  ]) {
    const s = structuredClone(base); change(s); const before = JSON.stringify(s);
    assert.throws(() => validateOriginalDepotReserves(s), /depot withdrawal reserves/i);
    assert.throws(() => deserialize(before), /depot withdrawal reserves/i); assert.equal(JSON.stringify(s), before);
  }
  for (const originalVersion of [40, 97, 121, 122]) {
    validateOriginalDepotReserves(base, originalVersion);
    const s = structuredClone(base); s.version = VERSION; depot(s).storage.withdrawalReserves = { water: 20 };
    assert.throws(() => validateOriginalDepotReserves(s, originalVersion), /depot withdrawal reserves/i);
  }
});

test('depot reserves malformed maps noncanonical keys and illegal quantities reject from admitted bases', () => {
  const base = validBase();
  for (const value of [null, false, [], 'water', {}, { water: 0 }, { water: -1 }, { water: 320.01 }, { water: '20' }, { water: true },
    { water: null }, { credits: 1 }, { Water: 1 }, { food: { minimum: 2 } }, { tools: .5 }, { keepsakes: .5 }, { _food: 1 }, { _items: 1 }]) {
    rejectJSON(base, s => { depot(s).storage.withdrawalReserves = value; });
  }
  for (const value of [NaN, Infinity, -Infinity, undefined]) {
    const s = structuredClone(base); minimums(s).water = value; assert.throws(() => validateDepotReserves(s), /depot withdrawal reserves/i);
  }
  const nullPrototype = structuredClone(base); Object.setPrototypeOf(minimums(nullPrototype), null);
  validateDepotReserves(nullPrototype); roundTrip(nullPrototype);
});

test('depot reserves foreign shadow and aliased storage policies reject with native loader precedence', () => {
  const base = validBase();
  for (const change of [
    s => { s.withdrawalReserves = { water: 20 }; }, s => { depot(s).withdrawalReserves = { water: 20 }; },
    s => { s.crew[0].withdrawalReserves = { water: 20 }; }, s => { s.sites.surface.withdrawalReserves = { water: 20 }; },
    s => { s.extra = { storage: structuredClone(depot(s).storage) }; },
    s => { depot(s).storage.withdrawal_reserves = { water: 20 }; }, s => { depot(s).storage.depotReserves = { water: 20 }; },
  ]) rejectJSON(base, change);
  rejectJSON(base, s => { depot(s).stock.withdrawalReserves = { water: 20 }; }, /Invalid depot inventory/);
  for (const change of [
    s => { s.extra = minimums(s); }, s => { s.extra = depot(s).storage; }, s => { s.extra = depot(s); },
    s => { s.extra = s.sites.surface; }, s => { s.extra = s.sites; }, s => { s.extra = s.sites.surface.tiles; },
    s => { s.extra = s.sites.surface.levels; }, s => { farm(s).storage = depot(s).storage; },
  ]) {
    const s = structuredClone(base); change(s); assert.throws(() => validateDepotReserves(s), /depot withdrawal reserves/i);
  }
});

test('depot reserves undeclared misplaced and nonstockpile owners reject in the direct admission validator', () => {
  const base = validBase();
  for (const change of [
    s => { depot(s).z = 99; }, s => { depot(s).x = -1; }, s => { depot(s).site = 'wreck'; },
    s => { s.sites.surface.id = 'elsewhere'; }, s => { depot(s).building = null; }, s => { delete depot(s).stock; },
    s => { const tiles = s.sites.surface.tiles, t = depot(s), i = tiles.indexOf(t); [tiles[i], tiles[i - 1]] = [tiles[i - 1], tiles[i]]; },
  ]) {
    const s = structuredClone(base); change(s); assert.throws(() => validateDepotReserves(s), /depot withdrawal reserves/i);
  }
});

test('depot reserves descriptors prototypes symbols and hidden aliases reject without invoking getters', () => {
  const base = validBase(); let reads = 0;
  const get = () => { reads++; throw new Error('must not invoke getter'); };
  for (const change of [
    s => { Object.defineProperty(depot(s).storage, 'withdrawalReserves', { enumerable: false }); },
    s => { Object.defineProperty(depot(s).storage, 'withdrawalReserves', { enumerable: true, get }); },
    s => { Object.defineProperty(minimums(s), 'water', { enumerable: false }); },
    s => { Object.defineProperty(minimums(s), 'water', { enumerable: true, get }); },
    s => { minimums(s)[Symbol('water')] = 1; }, s => { depot(s).storage[Symbol('withdrawalReserves')] = { water: 20 }; },
    s => { Object.defineProperty(s, 'extra', { value: minimums(s), enumerable: false }); },
    s => { Object.setPrototypeOf(minimums(s), { ore: 1 }); },
    s => { Object.setPrototypeOf(depot(s).storage, { withdrawalReservesShadow: { water: 20 } }); },
    s => { Object.defineProperty(depot(s), 'stock', { enumerable: true, get }); },
    s => { Object.defineProperty(s, 'version', { enumerable: true, get }); },
  ]) {
    const s = structuredClone(base); change(s); assert.throws(() => validateDepotReserves(s), /depot withdrawal reserves/i); assert.equal(reads, 0);
  }
  for (const change of [
    s => { Object.defineProperty(s, 'withdrawalReserves', { get }); },
    s => { Object.setPrototypeOf(s, { depotReserves: { water: 20 } }); },
    s => { s[Symbol('withdrawal_reserves')] = { water: 20 }; },
    s => { Object.defineProperty(s, 'version', { get }); },
  ]) {
    const s = JSON.parse(raw122); change(s); assert.throws(() => validateOriginalDepotReserves(s), /depot withdrawal reserves/i); assert.equal(reads, 0);
  }
});
