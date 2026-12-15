import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { CULTIVATION, FLORA } from '../src/flora-data.js';
import { deserialize, serialize, step, order, cancelJob, at } from '../src/simulation.js';
import { add, extract, resourceEntries, syncResources } from '../src/inventory.js';
import { completeWatering } from '../src/flora.js';
import { configureCultivationOrder, setCultivationOrderEnabled, removeCultivationOrder, updateCultivationOrders, completeCultivationOrder } from '../src/cultivation-orders.js';
import { gateOriginalCultivationOrders, validateCultivationOrders } from '../src/cultivation-orders-persistence.js';

const file = suffix => readFileSync(new URL(`./fixtures/cultivation-orders-schema117.${suffix}`, import.meta.url));
const raw117 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const target = { site: 'surface', x: 10, y: 13, z: 0 }, ops = { order, cancelJob };
const record = s => s.cultivationOrders.orders[0];
const roundTrip = s => { const bytes = serialize(s), restored = deserialize(bytes); assert.equal(serialize(restored), bytes); return restored; };
function current() {
  const s = deserialize(raw117), result = configureCultivationOrder(s, target.site, target.x, target.y, 'fungalcap', true, true, 3, target.z);
  assert.equal(result.ok, true, result.message); return s;
}
function active() { const s = current(); updateCultivationOrders(s, ops); assert.ok(record(s).jobId); assert.equal(s.jobs.find(j => j.id === record(s).jobId).kind, 'waterPlant'); return s; }
function reject(change) { const s = raw(); change(s); const before = JSON.stringify(s); assert.throws(() => validateCultivationOrders(s), /cultivation orders/i); assert.equal(JSON.stringify(s), before); }
function raw(kind = 'waterPlant') {
  const tile = { x: 1, y: 1, z: 0, flora: { fungalcap: { origin: 'cultivated', generation: 'job-1', biomass: kind === 'gather' ? 100 : 20, moisture: 0, harvests: 0 } } };
  const site = { id: 'surface', size: 2, levels: [{ z: 0 }], tiles: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, tile] };
  const job = { id: 'job-3', site: 'surface', x: 1, y: 1, z: 0, kind, building: null, cost: kind === 'gather' ? {} : { water: CULTIVATION.waterDose }, sources: [], materials: {}, work: kind === 'gather' ? FLORA.fungalcap.work : CULTIVATION.waterWork, remaining: kind === 'gather' ? FLORA.fungalcap.work : CULTIVATION.waterWork, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0, plantSpecies: 'fungalcap', plantGeneration: 'job-1', ...(kind === 'gather' ? { plantHarvests: 0 } : {}) };
  return { version: 118, nextId: 4, sites: { surface: site }, jobs: [job], crew: [], cultivationOrders: { schema: 1, orders: [{ id: 'cultivation-order-2', site: 'surface', x: 1, y: 1, z: 0, species: 'fungalcap', generation: 'job-1', enabled: true, water: true, harvest: true, priority: 3, jobId: 'job-3', stopReason: null }] } };
}

test('cultivation orders genuine117 preserves a natively planted bed and its exact two-tick continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw117), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '94ea7c6dd2ba7a0ea33146ae41f1463beae91f908e1dabcdf6e65b7d55c47413');
  const old = JSON.parse(raw117), s = deserialize(raw117); assert.equal(old.version, 117); assert.equal(old.tick, 28); assert.equal(s.version, VERSION);
  assert.equal(Object.hasOwn(s, 'cultivationOrders'), false); assert.equal(at(s.sites.surface, 10, 13).flora.fungalcap.generation, 'job-3');
  old.version = VERSION; assert.equal(serialize(s), serialize(old)); roundTrip(s);
  step(s, provenance.continuation.ticks); assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  const future = JSON.parse(serialize(s)); future.version = 117; assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('cultivation orders absent and empty registries stay absent or empty without synthesizing intent', () => {
  const s = deserialize(raw117); gateOriginalCultivationOrders(s, 117); validateCultivationOrders(s); assert.equal(Object.hasOwn(s, 'cultivationOrders'), false);
  const configured = current(); removeCultivationOrder(configured, record(configured).id); roundTrip(configured); assert.deepEqual(configured.cultivationOrders.orders, []);
});

for (const state of ['queued', 'active', 'paused', 'removed', 'cancelled']) test(`cultivation orders ${state} preserves physical state and exact next-tick continuation`, () => {
  const s = state === 'queued' ? current() : active(), id = record(s).id, jobId = record(s).jobId;
  if (state === 'paused') assert.equal(setCultivationOrderEnabled(s, id, false).ok, true);
  if (state === 'removed') { assert.equal(removeCultivationOrder(s, id).ok, true); assert.ok(s.jobs.some(j => j.id === jobId)); }
  if (state === 'cancelled') { cancelJob(s, jobId); assert.equal(record(s).stopReason, 'job_cancelled'); }
  const before = serialize(s), copy = roundTrip(s); validateCultivationOrders(s); assert.equal(serialize(s), before);
  step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
});

test('cultivation orders actual paid watering completion drops only its job link and remains loadable', () => {
  const s = active(), policy = record(s), job = s.jobs.find(j => j.id === policy.jobId);
  // Save-format work staging: transfer only the real reserved native dose.
  for (const source of job.sources) { const parcel = extract(source.items, Object.fromEntries(resourceEntries(source.items))); assert.ok(parcel); add(job.materials, parcel); }
  assert.equal(completeWatering(s, s.crew[0], job).ok, true);
  completeCultivationOrder(s, job); s.jobs = s.jobs.filter(j => j !== job);
  for (const crew of s.crew) if (crew.job === job.id) crew.job = null;
  syncResources(s); assert.equal(policy.jobId, null); assert.equal(policy.enabled, true); roundTrip(s);
});

test('cultivation orders reconfiguration preserves admitted work despite changed toggles and priority', () => {
  const s = active(), job = structuredClone(s.jobs.find(j => j.id === record(s).jobId));
  const result = configureCultivationOrder(s, target.site, target.x, target.y, 'fungalcap', false, true, 5, target.z);
  assert.equal(result.ok, true, result.message); assert.equal(record(s).priority, 5); assert.equal(record(s).water, false);
  assert.deepEqual(s.jobs.find(j => j.id === record(s).jobId), job); roundTrip(s);
});

test('cultivation orders stale removed or same-species replaced identity is valid until reconciliation', () => {
  for (const replacement of [null, 'job-7']) {
    const s = raw(); record(s).jobId = null; s.jobs = []; s.nextId = 9;
    if (replacement) s.sites.surface.tiles[3].flora.fungalcap.generation = replacement;
    else delete s.sites.surface.tiles[3].flora.fungalcap;
    const before = JSON.stringify(s); validateCultivationOrders(s); assert.equal(JSON.stringify(s), before);
    record(s).enabled = false; record(s).stopReason = 'plant_changed'; validateCultivationOrders(s);
  }
  const s = raw(); record(s).jobId = null; s.jobs = []; s.nextId = 9; record(s).generation = 'job-7';
  s.sites.surface.tiles[3].flora.fungalcap.generation = 'job-7'; validateCultivationOrders(s);
});

test('cultivation orders each native work kind validates exact site floor species and planting generation', () => {
  for (const kind of ['waterPlant', 'gather']) {
    const s = raw(kind), before = JSON.stringify(s); validateCultivationOrders(s); assert.equal(JSON.stringify(s), before);
    const remote = structuredClone(s); remote.sites.wreck = remote.sites.surface; delete remote.sites.surface;
    remote.sites.wreck.id = 'wreck'; record(remote).site = 'wreck'; remote.jobs[0].site = 'wreck'; validateCultivationOrders(remote);
    const upper = structuredClone(s); upper.sites.surface.levels.push({ z: 1 });
    upper.sites.surface.tiles.push(...upper.sites.surface.tiles.map(t => ({ ...structuredClone(t), z: 1 })));
    record(upper).z = 1; upper.jobs[0].z = 1; validateCultivationOrders(upper);
  }
});

test('cultivation orders original117 and earlier reject registry record aliases escaped keys and foreign owners', () => {
  for (const version of [40, 116, 117]) for (const key of ['cultivationOrders', 'cultivation_orders', 'CultivationOrders', 'cultivationOrder']) {
    const s = JSON.parse(raw117); s.version = version; s.extra = { [key]: { schema: 1, orders: [] } }; const bytes = JSON.stringify(s);
    assert.throws(() => gateOriginalCultivationOrders(s, version), /cultivation orders/i);
    assert.throws(() => gateOriginalCultivationOrders(bytes.replace(`"${key}"`, `"\\u${key.charCodeAt(0).toString(16).padStart(4, '0')}${key.slice(1)}"`), version), /cultivation orders/i);
    assert.equal(JSON.stringify(s), bytes);
  }
  const old = JSON.parse(raw117); old.extra = { id: 'cultivation-order-1' };
  assert.throws(() => gateOriginalCultivationOrders(old, 117), /cultivation orders/i);
  assert.throws(() => deserialize(JSON.stringify(old)), /cultivation orders/i);
  const registry = JSON.parse(raw117); registry.cultivationOrders = { schema: 1, orders: [] };
  assert.throws(() => deserialize(JSON.stringify(registry)), /cultivation orders/i);
});

test('cultivation orders descriptors inherited fields symbols array shadows and shared owners reject without getter reads', () => {
  let reads = 0;
  for (const change of [
    s => Object.defineProperty(s, 'cultivationOrders', { enumerable: true, get() { reads++; return {}; } }),
    s => Object.defineProperty(record(s), 'generation', { enumerable: true, get() { reads++; return 'job-1'; } }),
    s => Object.defineProperty(s.cultivationOrders.orders, '0', { enumerable: true, get() { reads++; return {}; } }),
    s => Object.defineProperty(record(s), 'jobId', { enumerable: false, value: 'job-3' }),
    s => { s.extra = s.cultivationOrders; }, s => { s.extra = s.cultivationOrders.orders; }, s => { s.extra = record(s); },
    s => { s.extra = s.sites.surface.tiles[3]; }, s => { s.extra = s.jobs[0]; }, s => { s.self = s; },
    s => Object.setPrototypeOf(s.jobs, Object.assign(Object.create(Array.prototype), { cultivationOrders: {} })),
    s => { s.jobs.cultivationOrders = {}; }, s => { s.crew[Symbol('cultivationOrders')] = {}; },
    s => { s.extra = { id: 'cultivation-order-9' }; },
  ]) { const s = raw(); change(s); assert.throws(() => validateCultivationOrders(s), /cultivation orders/i); }
  const old = JSON.parse(raw117); Object.defineProperty(old, 'cultivationOrders', { get() { reads++; return {}; } });
  assert.throws(() => gateOriginalCultivationOrders(old, 117), /cultivation orders/i); assert.equal(reads, 0);
});

test('cultivation orders exact fields allocated identities finite counters and strict configuration are required', () => {
  for (const value of [null, [], {}, { schema: 1, orders: [], extra: true }, { schema: 2, orders: [] }]) reject(s => { s.cultivationOrders = value; });
  for (const change of [
    r => { r.id = 'cultivation-order-0'; }, r => { r.id = 'cultivation-order-02'; }, r => { r.id = 'cultivation-order-4'; }, r => { r.id = 'cultivation-order-3'; },
    r => { r.generation = 'native'; }, r => { r.generation = 'job-0'; }, r => { r.generation = 'job-2'; }, r => { r.generation = 'job-3'; }, r => { r.generation = 'job-4'; },
    r => { r.species = 'lichen'; }, r => { r.water = 1; }, r => { r.harvest = null; }, r => { r.water = false; r.harvest = false; }, r => { r.enabled = 'true'; },
    r => { r.priority = 2; }, r => { r.stopReason = 'paused'; }, r => { r.stopReason = 'plant_changed'; },
    r => { r.enabled = false; r.stopReason = 'job_cancelled'; }, r => { r.extra = {}; },
  ]) reject(s => change(record(s)));
  reject(s => { s.nextId = 3; }); reject(s => { s.nextId = 2.5; });
  reject(s => { s.cultivationOrders.orders.push(structuredClone(record(s))); });
  reject(s => { s.nextId = 999; s.cultivationOrders.orders = Array.from({ length: 257 }, () => structuredClone(record(s))); });
});

test('cultivation orders require installed unique site floor and tile targets', () => {
  for (const change of [
    r => { r.site = 'absent'; }, r => { r.x = -1; }, r => { r.x = 2; }, r => { r.y = .5; }, r => { r.z = 1; }, r => { r.z = null; },
  ]) reject(s => change(record(s)));
  reject(s => { s.sites.surface.levels.push({ z: 0 }); });
  reject(s => { s.sites.surface.tiles.push(structuredClone(s.sites.surface.tiles[3])); });
  reject(s => { s.sites.surface.tiles.pop(); });
  reject(s => { s.nextId = 9; s.cultivationOrders.orders.push({ ...record(s), id: 'cultivation-order-7', generation: 'job-6', jobId: null }); });
});

test('cultivation orders linked jobs cannot be missing unrelated shared mismatched or older than allocation', () => {
  for (const change of [
    s => { s.jobs = []; }, s => { s.jobs.push(structuredClone(s.jobs[0])); },
    s => { record(s).jobId = 'job-1'; }, s => { record(s).jobId = 'job-2'; }, s => { record(s).jobId = 'job-4'; },
    s => { s.jobs[0].kind = 'plant'; }, s => { s.jobs[0].site = 'wreck'; }, s => { s.jobs[0].z = 1; },
    s => { s.jobs[0].plantSpecies = 'sunberry'; }, s => { s.jobs[0].plantGeneration = 'job-9'; },
    s => { s.jobs[0].cost.water = 1; }, s => { s.jobs[0].work = 5; }, s => { s.jobs[0].remaining = 7; },
    s => { s.jobs[0].worker = 'crew-999'; }, s => { s.jobs[0].foodSpoiled = 1; }, s => { s.jobs[0].extra = {}; },
  ]) reject(change);
  const gather = raw('gather'); gather.jobs[0].materials = { food: 1 }; assert.throws(() => validateCultivationOrders(gather), /cultivation orders/i);
  const paused = raw(); record(paused).enabled = false; validateCultivationOrders(paused);
  record(paused).water = false; record(paused).priority = 5; validateCultivationOrders(paused);
});
