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

const file = suffix => readFileSync(new URL(`./fixtures/construction-extraction-schema126.${suffix}`, import.meta.url));
const raw126 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const current = () => deserialize(raw126), policy = s => s.extractionOrders.orders[0];
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
const ok = result => assert.equal(result.ok, true, result.message);
const target = { site: 'surface', x: 0, y: 0, z: 0 };
function configured(active = false) {
  const s = current();
  if (active) { updateExtractionOrders(s, { order, cancelJob }); assert.ok(policy(s).jobId); }
  ok(executeAction(s, 'extraction.configure', { ...target, mode: 'construction', priority: 3 }, 'test'));
  return s;
}
function minimal(source = 'deposit', kind = 'ore') {
  const p = { id: 'extraction-order-1', site: 'surface', x: 0, y: 0, z: 0, enabled: true, mode: 'construction', requested: 1, remaining: 1, completed: 0, source, kind, priority: 3, jobId: null, stopReason: null };
  return { version: VERSION, nextId: 2, sites: { surface: { id: 'surface', size: 1, levels: [{ z: 0 }], tiles: [{ x: 0, y: 0, z: 0, terrain: 'ground', building: null }] } }, jobs: [], extractionOrders: { schema: 1, orders: [p] } };
}
function rejected(change) { const s = minimal(); change(s); assert.throws(() => validateExtractionOrders(s), /extraction orders/i); }

test('construction extraction genuine126 changes only version and preserves exact count-order two-tick continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw126), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '0db6d8cb6e9c7f2201dfb1368e7dda67bc69a1a5f28da7591bbd8e06a5589db9');
  assert.equal(provenance.sourceFileCount, 233); assert.equal(provenance.tickCap, 2);
  assert.deepEqual(provenance.commands, [{ id: 'extraction.configure', args: { ...target, mode: 'count', count: 2, priority: 3 } }]);
  assert.equal(hash(JSON.stringify(provenance.commands)), provenance.actionTraceSHA256);
  const original = JSON.parse(raw126), s = current();
  assert.equal(original.version, 126); assert.equal(original.tick, 0); assert.equal(s.version, VERSION);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  assert.deepEqual(s.extractionOrders, provenance.start.extractionOrders); assert.equal(policy(s).mode, 'count');
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  assert.deepEqual(s.extractionOrders, provenance.continuation.extractionOrders);
  const future = JSON.parse(serialize(s)); future.version = 126;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('construction extraction native queued active paused removed and changed-source saves roundtrip without saved demand fields', () => {
  for (const phase of ['queued', 'active', 'paused', 'removed', 'source_changed']) {
    const s = configured(phase !== 'queued'), p = policy(s), jobId = p.jobId;
    if (phase === 'paused') ok(setExtractionOrderEnabled(s, p.id, false));
    if (phase === 'removed') ok(removeExtractionOrder(s, p.id));
    if (phase === 'source_changed') tileAt(s.sites.surface, target).terrain = 'ground';
    const before = serialize(s); validateExtractionOrders(s);
    if (phase !== 'removed') {
      extractionOrderStatus(s, p); assert.equal(serialize(s), before);
      assert.deepEqual(Object.keys(p), Object.keys(provenance.start.extractionOrders.orders[0]));
      assert.equal(p.mode, 'construction'); assert.equal(p.remaining, 1);
    }
    const copy = roundTrip(s);
    if (phase === 'removed') { assert.equal(copy.extractionOrders.orders.length, 0); assert.ok(copy.jobs.some(job => job.id === jobId)); }
    else assert.deepEqual(policy(copy), p);
  }
});

test('construction extraction current queued and active next-tick saves continue exactly', () => {
  for (const active of [false, true]) {
    const s = configured(active), copy = roundTrip(s);
    step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  }
});

test('construction extraction migration leaves absent registries and existing count or exhaust fields untouched', () => {
  const absent = JSON.parse(raw126); delete absent.extractionOrders;
  const s = deserialize(JSON.stringify(absent)); absent.version = VERSION;
  assert.equal(serialize(s), serialize(absent)); assert.equal(Object.hasOwn(s, 'extractionOrders'), false);
  for (const mode of ['count', 'exhaust']) {
    const existing = current(); ok(configureExtractionOrder(existing, 'surface', 0, 0, mode, mode === 'count' ? 2 : undefined));
    assert.equal(policy(roundTrip(existing)).mode, mode);
  }
});

test('construction extraction original126 rejection occurs before migration and original106 through126 cannot carry the future mode', () => {
  const original = JSON.parse(raw126); Object.assign(policy(original), { mode: 'construction', requested: 1, remaining: 1 });
  const before = JSON.stringify(original);
  assert.throws(() => deserialize(before), /Invalid extraction orders: construction mode/); assert.equal(JSON.stringify(original), before);
  for (let version = 106; version <= 126; version++) {
    const s = minimal(); s.version = version; const bytes = JSON.stringify(s);
    assert.throws(() => validateExtractionOrders(s), /construction mode/); assert.equal(JSON.stringify(s), bytes);
  }
});

test('construction extraction accepts only captured ore deposit or ore and rock terrain identities', () => {
  for (const [source, kind] of [['deposit', 'ore'], ['terrain', 'ore'], ['terrain', 'rock']]) {
    const s = minimal(source, kind), bytes = JSON.stringify(s); validateExtractionOrders(s); assert.equal(JSON.stringify(s), bytes);
  }
  for (const [source, kind] of [['deposit', 'ice'], ['building', 'salvage'], ['building', 'volatile'], ['terrain', 'ice'], ['deposit', 'rock'], ['unknown', 'ore']]) {
    rejected(s => { policy(s).source = source; policy(s).kind = kind; });
  }
});

test('construction extraction uses finite exhaust ceilings while retaining completed lifetime batches', () => {
  for (const [source, kind, ceiling] of [['deposit', 'ore', 4], ['terrain', 'ore', 1], ['terrain', 'rock', 1]]) {
    const s = minimal(source, kind), p = policy(s); p.completed = 100; p.remaining = ceiling; p.requested = 100 + ceiling;
    validateExtractionOrders(s); p.remaining++; p.requested++; assert.throws(() => validateExtractionOrders(s), /counters/);
  }
  for (const change of [
    p => { p.requested = 0; }, p => { p.remaining = -1; }, p => { p.completed = -1; },
    p => { p.remaining = p.requested = Infinity; }, p => { p.remaining = p.requested = 0.5; },
    p => { p.requested = 2; }, p => { p.completed = Number.MAX_SAFE_INTEGER; p.requested = Number.MAX_SAFE_INTEGER; },
    p => { p.priority = 2; }, p => { p.enabled = 1; }, p => { p.mode = 'Construction'; },
  ]) rejected(s => change(policy(s)));
});

test('construction extraction stopped and temporarily replaced sources preserve their counters until native reconciliation', () => {
  for (const reason of ['paused', 'completed', 'depleted', 'source_changed', 'job_cancelled']) {
    const s = minimal(), p = policy(s); p.enabled = false; p.stopReason = reason;
    if (reason === 'completed') { p.remaining = 0; p.completed = 1; }
    const bytes = JSON.stringify(s); validateExtractionOrders(s); assert.equal(JSON.stringify(s), bytes);
  }
  for (const change of [
    p => { p.enabled = false; }, p => { p.stopReason = 'paused'; },
    p => { p.enabled = false; p.stopReason = 'completed'; }, p => { p.remaining = 0; p.completed = 1; },
    p => { p.enabled = false; p.stopReason = 'waiting_construction'; },
  ]) rejected(s => change(policy(s)));
});

test('construction extraction retains exact descriptor prototype alias and counter field boundaries without accessor execution', () => {
  for (const change of [
    s => { policy(s).constructionDemand = {}; }, s => { policy(s).count = 1; },
    s => { policy(s).oreMissing = 0; }, s => { policy(s)[Symbol('mode')] = 'construction'; },
    s => { s.extra = policy(s); }, s => { s.extra = s.extractionOrders; },
    s => { s.extra = s.sites.surface.tiles[0]; }, s => { s.extra = structuredClone(policy(s)); },
    s => { Object.setPrototypeOf(policy(s), { mode: 'construction' }); },
    s => { Object.defineProperty(policy(s), 'mode', { enumerable: false, value: 'construction' }); },
  ]) rejected(change);
  let reads = 0;
  for (const key of ['mode', 'source', 'kind', 'remaining']) {
    const s = minimal(); Object.defineProperty(policy(s), key, { enumerable: true, get() { reads++; return 'construction'; } });
    assert.throws(() => validateExtractionOrders(s), /extraction orders/);
  }
  assert.equal(reads, 0);
});

test('construction extraction current installed upper and remote identities retain exact mine job ownership', () => {
  for (const [siteId, z] of [['surface', 1], ['outcrop-pd', 0]]) {
    const s = minimal(), p = policy(s), site = s.sites.surface;
    delete s.sites.surface; s.sites[siteId] = site; site.id = p.site = siteId;
    p.z = site.tiles[0].z = site.levels[0].z = z; s.nextId = 3; p.jobId = 'job-2';
    const job = { id: 'job-2', site: siteId, x: 0, y: 0, z, kind: 'mine', building: null, cost: {}, sources: [], materials: {}, work: 7, remaining: 3, worker: null, priority: 1, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
    s.jobs.push(job); const bytes = JSON.stringify(s); validateExtractionOrders(s); assert.equal(JSON.stringify(s), bytes);
    for (const mutate of [j => { j.site = 'absent'; }, j => { j.z++; }, j => { j.work = 12; }, j => { j.materials.ore = 1; }]) {
      const bad = structuredClone(s); mutate(bad.jobs[0]); assert.throws(() => validateExtractionOrders(bad), /extraction orders/);
    }
  }
});
