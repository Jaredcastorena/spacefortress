import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { deserialize, serialize, step, order } from '../src/simulation.js';
import { setProductionPowerReserve, clearProductionPowerReserve, productionPowerReserveStatus } from '../src/production-power-reserve.js';
import { validateOriginalProductionPowerReserve, validateProductionPowerReserves } from '../src/production-power-reserve-persistence.js';
import { setProductionOrder, setProductionRecipe, operateMachine } from '../src/production.js';
import { setMachineEnabled, haul } from '../src/industry.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { pathTo } from '../src/navigation.js';
import { tileAt } from '../src/spatial.js';

const file = suffix => readFileSync(new URL(`./fixtures/production-power-reserve-schema121.${suffix}`, import.meta.url));
const raw121 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const current = () => deserialize(raw121);
const refinery = s => s.sites.surface.tiles.find(t => t.building === 'refinery');
const farm = s => s.sites.surface.tiles.find(t => t.building === 'farm');
const policy = (pauseAt = 20, resumeAt = 60, holding = false) => ({ schema: 1, pauseAt, resumeAt, holding });
const savedPolicy = s => refinery(s).machine.productionPowerReserve;
const ok = result => assert.equal(result.ok, true, result.message);
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
function configure(s, pauseAt = 20, resumeAt = 60, tile = refinery(s)) {
  ok(setProductionPowerReserve(s, 'surface', tile.x, tile.y, pauseAt, resumeAt, tile.z)); return s;
}
function validBase() { const s = configure(current()); validateProductionPowerReserves(s); roundTrip(s); return s; }
function rejectJSON(base, change, loaderError = /production power reserve/i) {
  const s = structuredClone(base); change(s); const bytes = JSON.stringify(s);
  assert.throws(() => validateProductionPowerReserves(s), /production power reserve/i);
  assert.throws(() => deserialize(bytes), loaderError);
  assert.equal(JSON.stringify(s), bytes);
}

test('production power reserve genuine121 changes only version and preserves exact native two-tick continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw121), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '4cf2e691e80b562b3d49495f14c984d3bc247a7302c5a399ec46fb79a5be1faf');
  assert.equal(provenance.sourceFileCount, 219); assert.equal(provenance.tickCap, 2); assert.deepEqual(provenance.commands, []);
  const original = JSON.parse(raw121), s = deserialize(raw121);
  assert.equal(original.version, 121); assert.equal(original.tick, 0); assert.equal(s.version, VERSION);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  assert.ok(Object.values(s.sites).every(site => site.tiles.every(t => !t.machine || !Object.hasOwn(t.machine, 'productionPowerReserve'))));
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  const future = JSON.parse(serialize(s)); future.version = 121;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('production power reserve absent running held and removed policies preserve exact saves and next ticks', () => {
  const removed = configure(current()), t = refinery(removed); ok(clearProductionPowerReserve(removed, 'surface', t.x, t.y, t.z));
  const cases = [current(), configure(current()), configure(current(), 85, 90), removed];
  assert.deepEqual(cases.map(s => savedPolicy(s)?.holding), [undefined, false, true, undefined]);
  for (const s of cases) {
    const before = serialize(s); validateOriginalProductionPowerReserve(s); validateProductionPowerReserves(s); assert.equal(serialize(s), before);
    const copy = roundTrip(s); step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  }
});

test('production power reserve preserves held latch and cached allocation after native charging crosses resume threshold', () => {
  const s = configure(current(), 85, 86), t = refinery(s);
  assert.equal(savedPolicy(s).holding, true); step(s);
  const status = productionPowerReserveStatus(s, 'surface', t.x, t.y, t.z);
  assert.ok(status.percentage >= 86); assert.equal(status.nextHolding, false); assert.equal(savedPolicy(s).holding, true);
  const before = serialize(s); validateProductionPowerReserves(s); assert.equal(serialize(s), before);
  const copy = roundTrip(s); assert.equal(savedPolicy(copy).holding, true);
  assert.deepEqual(copy.sites.surface.power, s.sites.surface.power); assert.deepEqual(refinery(copy).power, refinery(s).power);
  step(s); step(copy); assert.equal(savedPolicy(s).holding, false); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
});

test('production power reserve boundary thresholds and independent eligible machines roundtrip', () => {
  for (const [pauseAt, resumeAt] of [[0, 1], [0, 100], [99, 100], [20, 60]]) {
    const s = configure(current(), pauseAt, resumeAt); configure(s, 30, 70, farm(s)); roundTrip(s);
    assert.notEqual(savedPolicy(s), farm(s).machine.productionPowerReserve);
  }
});

test('production power reserve manual pause recipe and finite order survive configure clear and reload', () => {
  const s = current(), t = farm(s);
  ok(setProductionRecipe(s, 'surface', t.x, t.y, 'siltgrain', t.z));
  ok(setProductionOrder(s, 'surface', t.x, t.y, 'batches', 2, t.z));
  ok(setMachineEnabled(s, 'surface', t.x, t.y, false, t.z)); roundTrip(s);
  const expected = { enabled: false, recipeId: t.machine.recipeId, order: structuredClone(t.machine.order) };
  configure(s, 85, 90, t); roundTrip(s);
  ok(clearProductionPowerReserve(s, 'surface', t.x, t.y, t.z)); const copy = roundTrip(s), machine = farm(copy).machine;
  assert.deepEqual({ enabled: machine.enabled, recipeId: machine.recipeId, order: machine.order }, expected);
  assert.equal(Object.hasOwn(machine, 'productionPowerReserve'), false);
});

// Save-format preparation transfers existing cargo through native inventory and
// machine routines. It is not a colony acquisition or sustained work claim.
test('production power reserve preserves a valid committed farm batch progress and paid cargo', () => {
  const s = current(), site = s.sites.surface, t = farm(s), c = s.crew[0], depot = tileAt(site, { x: 8, y: 10, z: 0 });
  const parcel = extract(depot.stock, { water: 1, fertilizer: .25 }); assert.ok(parcel); add(t.machine.input, parcel); syncResources(s);
  ok(setProductionOrder(s, site.id, t.x, t.y, 'batches', 2, t.z));
  const result = order(s, site.id, t.x, t.y, 'operate', t.building, t.z); ok(result); c.job = result.job.id; result.job.worker = c.id;
  operateMachine(s, c, result.job, site, pathTo); syncResources(s);
  assert.equal(t.machine.batch.water, 1); assert.ok(t.machine.progress > 0); roundTrip(s);
  const expected = structuredClone({ batch: t.machine.batch, progress: t.machine.progress, order: t.machine.order, recipeId: t.machine.recipeId, batchRecipeId: t.machine.batchRecipeId });
  configure(s, 85, 90, t); const copy = roundTrip(s), m = farm(copy).machine;
  assert.equal(m.productionPowerReserve.holding, true);
  assert.deepEqual({ batch: m.batch, progress: m.progress, order: m.order, recipeId: m.recipeId, batchRecipeId: m.batchRecipeId }, expected);
  assert.deepEqual(totalResources(copy), totalResources(s));
});

test('production power reserve carried supply remains valid and delivers while held after reload', () => {
  const s = current(), c = s.crew[0], t = farm(s), target = { x: t.x, y: t.y, z: t.z };
  c.intent = { type: 'haul', target: { x: 8, y: 10, z: 0 }, source: 'stock', items: { water: 1 }, destination: { kind: 'input', target } };
  for (let i = 0; i < 4 && !c.carry; i++) haul(s, c, s.sites.surface, pathTo);
  assert.equal(c.carry?.water, 1); syncResources(s); roundTrip(s); configure(s, 85, 90, t);
  const before = totalResources(s), copy = roundTrip(s);
  for (const state of [s, copy]) {
    const crew = state.crew[0];
    for (let i = 0; i < 8 && crew.carry; i++) haul(state, crew, state.sites.surface, pathTo);
    assert.equal(crew.carry, null); assert.equal(farm(state).machine.input.water, 1); assert.equal(farm(state).machine.productionPowerReserve.holding, true);
    syncResources(state); assert.deepEqual(totalResources(state), before); roundTrip(state);
  }
  assert.equal(serialize(copy), serialize(s));
});

test('production power reserve original121 rejects canonical aliased hidden and nested fields before migration', () => {
  const base = JSON.parse(raw121); assert.equal(serialize(deserialize(raw121)), serialize({ ...base, version: VERSION }));
  for (const change of [
    s => { refinery(s).machine.productionPowerReserve = policy(); }, s => { s.production_power_reserve = policy(); },
    s => { s.extra = { ProductionPowerReserveShadow: policy() }; }, s => { s.sites.surface.productionPowerReserves = []; },
  ]) {
    const s = structuredClone(base); change(s); const before = JSON.stringify(s);
    assert.throws(() => validateOriginalProductionPowerReserve(s), /production power reserve/i);
    assert.throws(() => deserialize(before), /production power reserve/i); assert.equal(JSON.stringify(s), before);
  }
  for (const originalVersion of [40, 92, 120, 121]) {
    validateOriginalProductionPowerReserve(base, originalVersion);
    const s = structuredClone(base); s.version = VERSION; refinery(s).machine.productionPowerReserve = policy();
    assert.throws(() => validateOriginalProductionPowerReserve(s, originalVersion), /production power reserve/i);
  }
});

test('production power reserve malformed records exact fields thresholds and booleans reject from admitted bases', () => {
  const base = validBase();
  for (const value of [null, false, [], 'reserve', {}, { ...policy(), extra: true }, { ...policy(), schema: 2 }, { ...policy(), holding: 0 },
    policy(-1, 60), policy(60, 60), policy(61, 60), policy(0, 101), policy(.5, 60), policy(20, 60.5), policy('20', 60), policy(20, null)]) {
    rejectJSON(base, s => { refinery(s).machine.productionPowerReserve = value; });
  }
  for (const key of ['schema', 'pauseAt', 'resumeAt', 'holding']) rejectJSON(base, s => { delete savedPolicy(s)[key]; });
  for (const value of [NaN, Infinity, -Infinity, undefined]) {
    const s = structuredClone(base); savedPolicy(s).pauseAt = value; assert.throws(() => validateProductionPowerReserves(s), /production power reserve/i);
  }
});

test('production power reserve foreign life-support shadow and duplicate machine owners reject', () => {
  const base = validBase();
  for (const change of [
    s => { s.productionPowerReserve = policy(); }, s => { refinery(s).productionPowerReserve = policy(); },
    s => { s.crew[0].productionPowerReserve = policy(); }, s => { s.sites.surface.productionPowerReserve = policy(); },
    s => { s.sites.surface.tiles.find(t => t.building === 'scrubber').machine.productionPowerReserve = policy(); },
    s => { refinery(s).machine.production_power_reserve = policy(); }, s => { refinery(s).machine.productionPowerReserveShadow = policy(); },
  ]) rejectJSON(base, change);
  // A copied foreign site also duplicates its existing thermal ledger ownership.
  rejectJSON(base, s => { s.extra = { sites: structuredClone(s.sites) }; }, /Invalid thermal packaging ledger owner/);
  // Inventory admission rejects a foreign record before the later reserve validator.
  rejectJSON(base, s => { refinery(s).machine.input.productionPowerReserve = policy(); }, /Invalid machine state/);
  for (const change of [
    s => { s.extra = savedPolicy(s); }, s => { s.extra = refinery(s).machine; }, s => { s.extra = refinery(s); },
    s => { s.extra = s.sites.surface; }, s => { s.extra = s.sites; }, s => { s.extra = s.sites.surface.tiles; },
    s => { s.extra = s.sites.surface.levels; }, s => { farm(s).machine = refinery(s).machine; },
    s => { farm(s).machine.productionPowerReserve = savedPolicy(s); },
  ]) {
    const s = structuredClone(base); change(s); assert.throws(() => validateProductionPowerReserves(s), /production power reserve/i);
  }
});

test('production power reserve undeclared mismatched or nonphysical owners reject without accepting unrelated invalid state', () => {
  const base = validBase();
  for (const change of [
    s => { refinery(s).z = 99; }, s => { refinery(s).x = -1; }, s => { refinery(s).site = 'wreck'; },
    s => { s.sites.surface.id = 'elsewhere'; },
    s => { const tiles = s.sites.surface.tiles, t = refinery(s), i = tiles.indexOf(t); [tiles[i], tiles[i - 1]] = [tiles[i - 1], tiles[i]]; },
  ]) {
    const s = structuredClone(base); change(s); assert.throws(() => validateProductionPowerReserves(s), /production power reserve/i);
  }
});

test('production power reserve descriptors prototypes symbols and hidden aliases reject without invoking getters', () => {
  const base = validBase(); let reads = 0;
  const get = () => { reads++; throw new Error('must not invoke getter'); };
  for (const change of [
    s => { Object.defineProperty(refinery(s).machine, 'productionPowerReserve', { enumerable: false }); },
    s => { Object.defineProperty(refinery(s).machine, 'productionPowerReserve', { enumerable: true, get }); },
    s => { Object.defineProperty(savedPolicy(s), 'pauseAt', { enumerable: false }); },
    s => { Object.defineProperty(savedPolicy(s), 'resumeAt', { enumerable: true, get }); },
    s => { savedPolicy(s)[Symbol('extra')] = true; }, s => { refinery(s).machine[Symbol('productionPowerReserve')] = policy(); },
    s => { Object.defineProperty(s, 'extra', { value: savedPolicy(s), enumerable: false }); },
    s => { Object.setPrototypeOf(savedPolicy(s), { extra: true }); },
    s => { Object.setPrototypeOf(refinery(s).machine, { productionPowerReserveShadow: policy() }); },
    s => { Object.defineProperty(refinery(s), 'building', { enumerable: true, get }); },
    s => { Object.defineProperty(s, 'version', { enumerable: true, get }); },
  ]) {
    const s = structuredClone(base); change(s); assert.throws(() => validateProductionPowerReserves(s), /production power reserve/i); assert.equal(reads, 0);
  }
  for (const change of [
    s => { Object.defineProperty(s, 'productionPowerReserve', { get }); },
    s => { Object.setPrototypeOf(s, { productionPowerReserve: policy() }); },
    s => { s[Symbol('production_power_reserve')] = policy(); },
    s => { Object.defineProperty(s, 'version', { get }); },
  ]) {
    const s = JSON.parse(raw121); change(s); assert.throws(() => validateOriginalProductionPowerReserve(s), /production power reserve/i); assert.equal(reads, 0);
  }
});
