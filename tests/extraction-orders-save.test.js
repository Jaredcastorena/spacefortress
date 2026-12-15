import { projectPreHydration } from './helpers/legacy-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, at, order, cancelJob, serialize, deserialize, step } from '../src/simulation.js';
import { configureExtractionOrder, extractionOrderAt, setExtractionOrderEnabled, removeExtractionOrder, updateExtractionOrders, completeExtractionOrder } from '../src/extraction-orders.js';
import { validateExtractionOrders } from '../src/extraction-orders-persistence.js';
import { extractTile } from '../src/extraction.js';
import { spill, syncResources } from '../src/inventory.js';

const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const ops = { order, cancelJob };
function raw() {
  const target = { x: 1, y: 1, z: 0 }, mine = { id: 'job-2', site: 'surface', ...target, kind: 'mine', building: null, cost: {}, sources: [], materials: {}, work: 7, remaining: 7, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  const record = { id: 'extraction-order-1', site: 'surface', ...target, enabled: true, mode: 'count', requested: 2, remaining: 2, completed: 0, source: 'deposit', kind: 'ore', priority: 3, jobId: mine.id, stopReason: null };
  const site = { id: 'surface', size: 2, levels: [{ z: 0, name: 'Landing' }], tiles: Array.from({ length: 4 }, (_, i) => ({ x: i % 2, y: Math.floor(i / 2), z: 0, terrain: 'ground', building: null, drop: null })) };
  site.tiles[3].deposit = { resource: 'ore', remaining: 12 };
  return { version: 106, nextId: 3, sites: { surface: site }, jobs: [mine], crew: [], extractionOrders: { schema: 1, orders: [record] } };
}
const policy = s => s.extractionOrders.orders[0], mine = s => s.jobs[0];
function rejected(change) { const s = raw(); change(s); assert.throws(() => validateExtractionOrders(s), /extraction orders/i); }
function current() {
  const s = createGame(1061), tile = at(s.sites.surface, 10, 11); tile.building = null; tile.deposit = { resource: 'ore', remaining: 12 };
  assert.equal(configureExtractionOrder(s, 'surface', 10, 11, 'count', 2).ok, true);
  return { s, tile, record: extractionOrderAt(s, 'surface', 10, 11) };
}
function roundtrip(s) { const text = serialize(s), restored = deserialize(text); assert.equal(hash(serialize(restored)), hash(text)); return restored; }

test('extraction save genuine105 mining fixture migrates without policy synthesis and preserves two-tick continuation', () => {
  const bytes = readFileSync(new URL('./fixtures/extraction-orders-schema105.json.gz', import.meta.url)), text = gunzipSync(bytes).toString();
  const provenance = JSON.parse(readFileSync(new URL('./fixtures/extraction-orders-schema105.provenance.json', import.meta.url), 'utf8')), original = JSON.parse(text);
  assert.equal(original.version, 105); assert.equal(hash(bytes), provenance.gzipSHA256); assert.equal(hash(text), provenance.jsonSHA256); assert.equal(original.extractionOrders, undefined); assert.ok(original.jobs.some(job => job.kind === 'mine'));
  const loaded = deserialize(text); assert.equal(loaded.version, VERSION); assert.equal(loaded.extractionOrders, undefined);
  const comparison = projectPreHydration(JSON.parse(serialize(loaded))); comparison.version = 105; assert.equal(hash(comparison), provenance.jsonSHA256);
  for (let i = 0; i < provenance.continuation.ticks; i++) step(loaded);
  const after = projectPreHydration(JSON.parse(serialize(loaded))); after.version = 105; assert.equal(loaded.tick, provenance.continuation.tick); assert.equal(hash(after), provenance.continuation.jsonSHA256); assert.equal(loaded.extractionOrders, undefined);
});

test('extraction save current queued active paused completed depleted and detached native jobs roundtrip exactly', () => {
  for (const phase of ['queued', 'active', 'paused', 'completed', 'depleted', 'removed']) {
    const f = current();
    if (phase !== 'queued') updateExtractionOrders(f.s, ops);
    const job = f.s.jobs.find(job => job.id === f.record.jobId);
    if (phase === 'paused') setExtractionOrderEnabled(f.s, f.record.id, false);
    if (phase === 'completed') {
      assert.equal(configureExtractionOrder(f.s, 'surface', 10, 11, 'count', 1).ok, true);
      const result = extractTile(f.tile, f.s.sites.surface); spill(f.tile, result.output); completeExtractionOrder(f.s, job, result); f.s.stats.mined++; f.s.jobs = f.s.jobs.filter(value => value !== job); syncResources(f.s);
    }
    if (phase === 'depleted') { f.tile.deposit.remaining = 0; updateExtractionOrders(f.s, ops); }
    if (phase === 'removed') { removeExtractionOrder(f.s, f.record.id); assert.equal(job.kind, 'mine'); assert.equal(f.s.jobs.includes(job), true); }
    const loaded = roundtrip(f.s); assert.equal(loaded.extractionOrders.orders.length, phase === 'removed' ? 0 : 1);
  }
});

test('extraction save raw validator accepts installed upper jobs and temporarily changed sources without inventing completion', () => {
  const s = raw(), site = s.sites.surface; site.levels.push({ z: 1, name: 'Upper' });
  site.tiles.push(...site.tiles.map(tile => ({ ...structuredClone(tile), z: 1 }))); policy(s).z = mine(s).z = 1;
  policy(s).priority = 5; mine(s).priority = 1; policy(s).enabled = false; policy(s).stopReason = 'paused'; mine(s).remaining = 3;
  site.tiles[7].deposit.remaining = 0; const before = hash(s); validateExtractionOrders(s); assert.equal(hash(s), before); assert.equal(policy(s).completed, 0);
  const legacyManual = raw(); delete legacyManual.extractionOrders; legacyManual.version = 105; validateExtractionOrders(legacyManual);
});

test('extraction save rejects legacy registry shadows getters symbols misplaced records and aliases without invoking accessors', () => {
  for (const version of [40, 90, 105]) { const s = raw(); s.version = version; assert.throws(() => validateExtractionOrders(s), /extraction orders/i); }
  for (const change of [
    s => { s.extra = { extractionOrders: s.extractionOrders }; delete s.extractionOrders; },
    s => { s.extractionorders = s.extractionOrders; },
    s => { s[Symbol('extractionOrders')] = {}; },
    s => { Object.setPrototypeOf(s, { extractionOrders: s.extractionOrders }); },
    s => { s.extra = s.extractionOrders; },
    s => { s.extra = policy(s); },
    s => { s.extra = structuredClone(policy(s)); },
    s => { s.extra = s.sites.surface.tiles[3]; },
    s => { mine(s).materials = mine(s).cost; },
    s => { s.extractionOrders.orders.length = 2; },
    s => { s.extractionOrders.orders.extra = true; },
    s => { Object.defineProperty(policy(s), 'enabled', { value: true, enumerable: false }); },
    s => { policy(s)[Symbol('extra')] = true; },
    s => { s.extractionOrders.extra = true; },
    s => { policy(s).unknown = true; },
  ]) rejected(change);
  let reads = 0; const accessor = raw(); Object.defineProperty(policy(accessor), 'remaining', { enumerable: true, get() { reads++; return 2; } }); assert.throws(() => validateExtractionOrders(accessor), /extraction orders/i); assert.equal(reads, 0);
  const rootAccessor = raw(); Object.defineProperty(rootAccessor, 'extractionOrders', { enumerable: true, get() { reads++; return {}; } }); assert.throws(() => validateExtractionOrders(rootAccessor), /extraction orders/i); assert.equal(reads, 0);
});

test('extraction save rejects malformed identities counters sources targets stopped states and registry bounds', () => {
  for (const change of [
    s => { policy(s).id = 'extraction-order-0'; }, s => { policy(s).id = 'extraction-order-3'; },
    s => { policy(s).requested = 0; }, s => { policy(s).requested = 3; }, s => { policy(s).completed = -1; }, s => { policy(s).remaining = Infinity; },
    s => { policy(s).remaining = policy(s).requested = 1001; }, s => { policy(s).remaining = policy(s).requested = 1.5; },
    s => { policy(s).mode = 'forever'; }, s => { policy(s).mode = 'exhaust'; policy(s).remaining = policy(s).requested = 5; },
    s => { policy(s).source = 'terrain'; policy(s).kind = 'ice'; }, s => { policy(s).priority = 2; },
    s => { policy(s).site = 'absent'; }, s => { policy(s).x = 2; }, s => { policy(s).z = 1; },
    s => { s.sites.surface.tiles.pop(); }, s => { s.sites.surface.tiles.push(structuredClone(s.sites.surface.tiles[3])); },
    s => { policy(s).enabled = false; }, s => { policy(s).stopReason = 'paused'; },
    s => { policy(s).enabled = false; policy(s).stopReason = 'completed'; },
    s => { policy(s).remaining = 0; policy(s).completed = 2; },
    s => { policy(s).enabled = false; policy(s).stopReason = 'job_cancelled'; },
    s => { s.extractionOrders.orders = Array.from({ length: 257 }, () => structuredClone(policy(s))); },
  ]) rejected(change);
  const lifetime = raw(); policy(lifetime).completed = 100; policy(lifetime).requested = 102; validateExtractionOrders(lifetime);
});

test('extraction save rejects foreign reused or cargo-owning job references while future priority remains independent', () => {
  for (const change of [
    s => { policy(s).jobId = 'job-99'; }, s => { policy(s).jobId = 'job-1'; }, s => { s.jobs = []; },
    s => { mine(s).kind = 'build'; }, s => { mine(s).site = 'wreck'; }, s => { mine(s).x = 0; }, s => { mine(s).z = 1; },
    s => { mine(s).building = 'floor'; }, s => { mine(s).work = 12; }, s => { mine(s).remaining = 8; },
    s => { mine(s).cost = { alloy: 1 }; }, s => { mine(s).materials = { ore: 1 }; }, s => { mine(s).sources = [{ x: 0, y: 0, z: 0, kind: 'drop', items: { ore: 1 } }]; },
    s => { mine(s).missingFood = 1; }, s => { mine(s).extra = true; }, s => { s.jobs.push(structuredClone(mine(s))); },
    s => { const duplicate = structuredClone(policy(s)); duplicate.id = 'extraction-order-3'; duplicate.x = 0; s.nextId = 4; s.extractionOrders.orders.push(duplicate); },
  ]) rejected(change);
  const s = raw(); policy(s).priority = 5; mine(s).priority = 1; validateExtractionOrders(s);
  const salvage = raw(); policy(salvage).source = 'building'; policy(salvage).kind = 'salvage'; mine(salvage).work = mine(salvage).remaining = 12; validateExtractionOrders(salvage);
});
