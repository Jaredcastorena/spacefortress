import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { deserialize, serialize, step, order, cancelJob } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { tileAt } from '../src/spatial.js';
import { configureExtractionOrder, extractionOrderStatus, setExtractionOrderEnabled, removeExtractionOrder, updateExtractionOrders } from '../src/extraction-orders.js';
import { validateExtractionOrders } from '../src/extraction-orders-persistence.js';

const file = suffix => readFileSync(new URL(`./fixtures/extraction-stock-schema127.${suffix}`, import.meta.url));
const raw127 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const current = () => deserialize(raw127), policy = s => s.extractionOrders.orders[0];
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
const ok = result => assert.equal(result.ok, true, result.message);
const target = { site: 'surface', x: 0, y: 0, z: 0 };
function configured(active = false) {
  const s = current();
  if (active) {
    ok(configureExtractionOrder(s, 'surface', 0, 0, 'count', 2));
    updateExtractionOrders(s, { order, cancelJob }); assert.ok(policy(s).jobId);
  }
  ok(executeAction(s, 'extraction.configure', { ...target, mode: 'stock', priority: 3, stock: { resource: 'ore', target: 1000 } }, 'test'));
  return s;
}
function minimal(source = 'deposit', kind = 'ore', resource = 'ore') {
  const p = { id: 'extraction-order-1', site: 'surface', x: 0, y: 0, z: 0, enabled: true, mode: 'stock', requested: 1, remaining: 1, completed: 0, source, kind, priority: 3, jobId: null, stopReason: null, stock: { resource, target: 5 } };
  return { version: VERSION, nextId: 2, sites: { surface: { id: 'surface', size: 1, levels: [{ z: 0 }], tiles: [{ x: 0, y: 0, z: 0, terrain: 'ground', building: null }] } }, jobs: [], extractionOrders: { schema: 1, orders: [p] } };
}
function rejected(change) { const s = minimal(); change(s); assert.throws(() => validateExtractionOrders(s), /extraction orders/i); }

test('extraction stock genuine127 changes only version and preserves exact construction-order two-tick continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw127), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '79b39e79d5d5b0e81c4a05a1cc33d6b9c6886342343b9ba6388396c62db177fb');
  assert.equal(provenance.sourceFileCount, 234); assert.equal(provenance.tickCap, 2);
  assert.deepEqual(provenance.commands, [{ id: 'extraction.configure', args: { ...target, mode: 'construction', priority: 3 } }]);
  assert.equal(hash(JSON.stringify(provenance.commands)), provenance.actionTraceSHA256);
  const original = JSON.parse(raw127), s = current();
  assert.equal(original.version, 127); assert.equal(original.tick, 0); assert.equal(s.version, VERSION);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  assert.deepEqual(s.extractionOrders, provenance.start.extractionOrders); assert.equal(policy(s).mode, 'construction');
  assert.equal(Object.hasOwn(policy(s), 'stock'), false);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  assert.deepEqual(s.extractionOrders, provenance.continuation.extractionOrders);
  const future = JSON.parse(serialize(s)); future.version = 127;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('extraction stock native queued active paused removed and changed-source saves roundtrip with only the conditional policy', () => {
  for (const phase of ['queued', 'active', 'paused', 'removed', 'source_changed']) {
    const s = configured(phase !== 'queued'), p = policy(s), jobId = p.jobId;
    if (phase === 'paused') ok(setExtractionOrderEnabled(s, p.id, false));
    if (phase === 'removed') ok(removeExtractionOrder(s, p.id));
    if (phase === 'source_changed') tileAt(s.sites.surface, target).terrain = 'ground';
    const before = serialize(s); validateExtractionOrders(s);
    if (phase !== 'removed') {
      extractionOrderStatus(s, p); assert.equal(serialize(s), before);
      assert.deepEqual(Object.keys(p).sort(), [...Object.keys(provenance.start.extractionOrders.orders[0]), 'stock'].sort());
      assert.equal(p.mode, 'stock'); assert.equal(p.remaining, 1); assert.deepEqual(p.stock, { resource: 'ore', target: 1000 });
    }
    const copy = roundTrip(s);
    if (phase === 'removed') { assert.equal(copy.extractionOrders.orders.length, 0); assert.ok(copy.jobs.some(job => job.id === jobId)); }
    else assert.deepEqual(policy(copy), p);
  }
});

test('extraction stock current queued and active next-tick saves continue exactly', () => {
  for (const active of [false, true]) {
    const s = configured(active), copy = roundTrip(s);
    step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  }
});

test('extraction stock absent registries stay absent and changing to an older mode removes the policy before saving', () => {
  const absent = JSON.parse(raw127); delete absent.extractionOrders;
  const s = deserialize(JSON.stringify(absent)); absent.version = VERSION;
  assert.equal(serialize(s), serialize(absent)); assert.equal(Object.hasOwn(s, 'extractionOrders'), false);
  for (const mode of ['count', 'exhaust', 'construction']) {
    const existing = configured(true), job = policy(existing).jobId;
    ok(configureExtractionOrder(existing, 'surface', 0, 0, mode, mode === 'count' ? 2 : undefined));
    assert.equal(Object.hasOwn(policy(existing), 'stock'), false);
    const copy = roundTrip(existing); assert.equal(policy(copy).mode, mode); assert.equal(policy(copy).jobId, job);
    assert.equal(Object.hasOwn(policy(copy), 'stock'), false);
  }
});

test('extraction stock original127 mode or policy rejection occurs before migration without mutating input', () => {
  for (const mode of ['stock', 'construction']) {
    const original = JSON.parse(raw127); policy(original).mode = mode; policy(original).stock = { resource: 'ore', target: 5 };
    const before = JSON.stringify(original);
    assert.throws(() => deserialize(before), /Invalid extraction orders: stock policy in legacy save/); assert.equal(JSON.stringify(original), before);
  }
  for (let version = 106; version <= 127; version++) {
    for (const mode of ['stock', 'count']) {
      const s = minimal(); s.version = version; policy(s).mode = mode; const bytes = JSON.stringify(s);
      assert.throws(() => validateExtractionOrders(s), /stock policy in legacy save/); assert.equal(JSON.stringify(s), bytes);
    }
    const s = minimal(); s.version = version; delete policy(s).stock;
    assert.throws(() => validateExtractionOrders(s), /stock policy in legacy save/);
  }
});

test('extraction stock current captured ore and ice sources accept exact whole targets at both bounds', () => {
  for (const [source, kind, resource] of [['deposit', 'ore', 'ore'], ['deposit', 'ice', 'ice'], ['terrain', 'ore', 'ore'], ['terrain', 'rock', 'ore']]) {
    for (const target of [1, 1000]) {
      const s = minimal(source, kind, resource); policy(s).stock.target = target;
      const bytes = JSON.stringify(s); validateExtractionOrders(s); assert.equal(JSON.stringify(s), bytes);
    }
  }
  const nullPrototype = minimal(); policy(nullPrototype).stock = Object.assign(Object.create(null), policy(nullPrototype).stock);
  validateExtractionOrders(nullPrototype);
});

test('extraction stock rejects unsupported and mismatched captured yields or out-of-range target data', () => {
  for (const [source, kind, resource] of [['deposit', 'ice', 'ore'], ['deposit', 'ore', 'ice'], ['terrain', 'rock', 'ice'], ['terrain', 'ore', 'ice'], ['building', 'salvage', 'ore'], ['building', 'volatile', 'ice'], ['terrain', 'ice', 'ice'], ['deposit', 'ore', 'alloy']]) {
    const s = minimal(source, kind, resource); assert.throws(() => validateExtractionOrders(s), /extraction orders/);
  }
  for (const target of [0, -1, 1001, 1.5, Infinity, NaN, '5', true, null]) rejected(s => { policy(s).stock.target = target; });
});

test('extraction stock policy is required only in stock mode and retains an exact two-field shape', () => {
  rejected(s => { delete policy(s).stock; });
  for (const mode of ['count', 'exhaust', 'construction']) rejected(s => { policy(s).mode = mode; });
  for (const stock of [null, [], 'ore', 5, { resource: 'ore' }, { target: 5 }, { resource: 'ore', target: 5, schema: 1 }, { resource: 'ore', target: 5, available: 0 }]) rejected(s => { policy(s).stock = stock; });
  rejected(s => { policy(s).stock[Symbol('target')] = 5; });
  rejected(s => { policy(s).stockDemand = {}; });
  rejected(s => { policy(s).count = 1; });
});

test('extraction stock descriptors prototypes and aliases cannot hide policy ownership or invoke accessors', () => {
  for (const change of [
    s => { s.extra = policy(s).stock; }, s => { s.jobs.push(policy(s).stock); },
    s => { s.extra = policy(s); }, s => { Object.setPrototypeOf(policy(s).stock, { target: 5 }); },
    s => { Object.setPrototypeOf(policy(s), { stock: policy(s).stock }); },
    s => { Object.defineProperty(policy(s), 'stock', { enumerable: false, value: policy(s).stock }); },
    s => { Object.defineProperty(policy(s).stock, 'target', { enumerable: false, value: 5 }); },
  ]) rejected(change);
  let reads = 0;
  for (const key of ['resource', 'target']) {
    const s = minimal(); Object.defineProperty(policy(s).stock, key, { enumerable: true, get() { reads++; return 5; } });
    assert.throws(() => validateExtractionOrders(s), /extraction orders/);
  }
  for (const version of [127, VERSION]) {
    const s = minimal(); s.version = version;
    Object.defineProperty(policy(s), 'stock', { enumerable: true, get() { reads++; return { resource: 'ore', target: 5 }; } });
    assert.throws(() => validateExtractionOrders(s), /extraction orders/);
  }
  assert.equal(reads, 0);
});

test('extraction stock finite source ceilings remain independent of target and lifetime completed batches', () => {
  for (const [source, kind, resource, ceiling] of [['deposit', 'ore', 'ore', 4], ['deposit', 'ice', 'ice', 2], ['terrain', 'ore', 'ore', 1], ['terrain', 'rock', 'ore', 1]]) {
    const s = minimal(source, kind, resource), p = policy(s); p.stock.target = 1000; p.completed = 100; p.remaining = ceiling; p.requested = 100 + ceiling;
    validateExtractionOrders(s); p.remaining++; p.requested++; assert.throws(() => validateExtractionOrders(s), /counters/);
  }
  for (const change of [
    p => { p.requested = 0; }, p => { p.remaining = -1; }, p => { p.completed = -1; },
    p => { p.remaining = p.requested = Infinity; }, p => { p.remaining = p.requested = 0.5; },
    p => { p.requested = 2; }, p => { p.completed = Number.MAX_SAFE_INTEGER; p.requested = Number.MAX_SAFE_INTEGER; },
    p => { p.priority = 2; }, p => { p.enabled = 1; }, p => { p.mode = 'Stock'; },
  ]) rejected(s => change(policy(s)));
});

test('extraction stock stopped or temporarily replaced captured sources retain counters until native reconciliation', () => {
  for (const reason of ['paused', 'completed', 'depleted', 'source_changed', 'job_cancelled']) {
    const s = minimal(), p = policy(s); p.enabled = false; p.stopReason = reason;
    if (reason === 'completed') { p.remaining = 0; p.completed = 1; }
    const bytes = JSON.stringify(s); validateExtractionOrders(s); assert.equal(JSON.stringify(s), bytes);
  }
  for (const change of [
    p => { p.enabled = false; }, p => { p.stopReason = 'paused'; },
    p => { p.enabled = false; p.stopReason = 'completed'; }, p => { p.remaining = 0; p.completed = 1; },
    p => { p.enabled = false; p.stopReason = 'waiting_stock'; },
  ]) rejected(s => change(policy(s)));
});

test('extraction stock installed upper and remote sources retain exact native mine job custody', () => {
  for (const [siteId, z, kind] of [['surface', 1, 'ore'], ['outcrop-pd', 0, 'ice']]) {
    const s = minimal('deposit', kind, kind), p = policy(s), site = s.sites.surface;
    delete s.sites.surface; s.sites[siteId] = site; site.id = p.site = siteId;
    p.z = site.tiles[0].z = site.levels[0].z = z; s.nextId = 3; p.jobId = 'job-2';
    const job = { id: 'job-2', site: siteId, x: 0, y: 0, z, kind: 'mine', building: null, cost: {}, sources: [], materials: {}, work: 7, remaining: 3, worker: null, priority: 1, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
    s.jobs.push(job); const bytes = JSON.stringify(s); validateExtractionOrders(s); assert.equal(JSON.stringify(s), bytes);
    for (const mutate of [j => { j.site = 'absent'; }, j => { j.z++; }, j => { j.work = 12; }, j => { j.materials.ore = 1; }]) {
      const bad = structuredClone(s); mutate(bad.jobs[0]); assert.throws(() => validateExtractionOrders(bad), /extraction orders/);
    }
  }
});
