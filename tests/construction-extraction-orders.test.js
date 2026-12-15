import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, order, cancelJob } from '../src/simulation.js';
import { configureExtractionOrder, extractionOrderAt, extractionOrderStatus, updateExtractionOrders, extractionJobValid, completeExtractionOrder, setExtractionOrderEnabled, removeExtractionOrder } from '../src/extraction-orders.js';
import { previewExtractionArea, configureExtractionArea } from '../src/extraction-area.js';
import { constructionExtractionDemand } from '../src/construction-extraction.js';
import { createConstructionPlan, removeConstructionPlan } from '../src/construction-plans.js';
import { initializeProduction, setProductionOrder } from '../src/production.js';
import { initializeStorage, spill, syncResources, totalResources } from '../src/inventory.js';
import { extractionStatus, extractTile, depositImpactOre } from '../src/extraction.js';
import { tileAt } from '../src/spatial.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic source/admission/completion boundaries only. These cases advance
// no simulation ticks; the ordinary crew-to-construction chain has its own gate.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ops = { order, cancelJob };
const point = (x, y) => ({ x, y });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
function clear(tile) {
  Object.assign(tile, { terrain: 'ground', building: null, drop: null });
  for (const key of ['fire', 'deposit', 'verticalLink', 'cable', 'pipe', 'waterPipe', 'machine']) delete tile[key];
}
function fixture(amount = 6) {
  const s = createGame(1311), site = s.sites.surface;
  for (const current of Object.values(s.sites)) for (const tile of current.tiles) {
    if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; tile.drop = null;
    if (tile.machine) Object.assign(tile.machine, { input: {}, output: {}, batch: {}, enabled: false, progress: 0 });
  }
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 17; x++) clear(tileAt(site, { x, y, z: 0 }));
  for (const crew of s.crew) crew.carry = crew.delivery = crew.intent = crew.job = null;
  const tile = tileAt(site, { x: 10, y: 11, z: 0 }); tile.deposit = { resource: 'ore', remaining: amount };
  const refinery = tileAt(site, { x: 14, y: 13, z: 0 }); Object.assign(refinery, { terrain: 'floor', building: 'refinery', hp: 100, powered: true });
  initializeStorage(refinery); initializeProduction(s);
  assert.equal(setProductionOrder(s, site.id, refinery.x, refinery.y, 'construction', 0, refinery.z).ok, true);
  syncResources(s); return { s, site, tile, refinery };
}
function plan(f, x = 12, y = 13) {
  const result = createConstructionPlan(f.s, f.site.id, x, y, 'floor'); assert.equal(result.ok, true, result.message); return result.plan.id;
}
function configure(f, tile = f.tile, mode = 'construction', count = undefined, priority = 3) {
  const result = configureExtractionOrder(f.s, f.site.id, tile.x, tile.y, mode, count, priority, tile.z);
  assert.equal(result.ok, true, result.message); return extractionOrderAt(f.s, f.site.id, tile.x, tile.y, tile.z);
}
function schedule(f, record) { updateExtractionOrders(f.s, ops); return f.s.jobs.find(job => job.id === record.jobId); }
function finish(f, job, tile = f.tile) {
  assert.equal(extractionJobValid(f.s, job), true); const result = extractTile(tile, f.site); assert.ok(result); spill(tile, result.output);
  completeExtractionOrder(f.s, job, result); f.s.jobs = f.s.jobs.filter(value => value !== job); syncResources(f.s); return result;
}
function unchanged(s, fn, code) { const before = digest(s), result = fn(); assert.equal(result.ok, false); if (code) assert.equal(result.code, code); assert.equal(digest(s), before); }

test('construction extraction admits only ore yielding sources and snapshots their finite batches', () => {
  const f = fixture(7), before = totalResources(f.s), record = configure(f);
  assert.equal(record.mode, 'construction'); assert.equal(record.requested, 3); assert.equal(record.remaining, 3);
  assert.equal(record.completed, 0); assert.deepEqual(totalResources(f.s), before); assert.equal(f.s.jobs.length, 0);
  for (const terrain of ['rock', 'ore']) {
    const tile = tileAt(f.site, { x: terrain === 'rock' ? 11 : 12, y: 11, z: 0 }); tile.terrain = terrain;
    const current = configure(f, tile); assert.equal(current.remaining, 1); assert.equal(current.source, 'terrain'); assert.equal(current.kind, terrain);
  }
  unchanged(f.s, () => configureExtractionOrder(f.s, 'surface', 10, 11, 'construction', 1), 'invalid_extraction_order');
  const other = tileAt(f.site, { x: 13, y: 11, z: 0 });
  for (const setup of [{ deposit: { resource: 'ice', remaining: 6 } }, { building: 'salvage' }, { building: 'volatile' }]) {
    clear(other); Object.assign(other, setup);
    unchanged(f.s, () => configureExtractionOrder(f.s, 'surface', 13, 11, 'construction'), 'extraction_construction_source');
  }
});

test('construction extraction waits for demand and an enabled construction refinery without losing its policy', () => {
  const f = fixture(), record = configure(f), snapshot = structuredClone(record);
  assert.equal(extractionOrderStatus(f.s, record).state, 'waiting_construction'); updateExtractionOrders(f.s, ops);
  assert.deepEqual(record, snapshot); assert.equal(f.s.jobs.length, 0);
  plan(f); f.refinery.machine.enabled = false;
  const blocked = extractionOrderStatus(f.s, record); assert.equal(blocked.state, 'blocked'); assert.equal(blocked.blockedReason, 'Enable a refinery in construction mode');
  assert.equal(blocked.constructionDemand.oreMissing, 1); updateExtractionOrders(f.s, ops); assert.equal(record.jobId, null);
  f.refinery.machine.enabled = true; assert.equal(extractionOrderStatus(f.s, record).state, 'queued'); assert.ok(schedule(f, record));
});

test('construction extraction status accepts one detached budget and preserves lifecycle precedence', () => {
  const f = fixture(), record = configure(f); plan(f);
  const budget = constructionExtractionDemand(f.s, 'surface'), before = digest(f.s), budgetBefore = digest(budget);
  const view = extractionOrderStatus(f.s, record, budget); assert.equal(view.state, 'queued'); assert.equal(view.constructionDemand.oreRequired, 1);
  view.constructionDemand.oreMissing = 999; view.remaining = 999; assert.equal(digest(f.s), before); assert.equal(digest(budget), budgetBefore);
  setExtractionOrderEnabled(f.s, record.id, false); f.refinery.machine.enabled = false;
  assert.equal(extractionOrderStatus(f.s, record).state, 'paused');
  record.stopReason = 'completed'; assert.equal(extractionOrderStatus(f.s, record).state, 'completed');
  assert.equal(extractionOrderStatus(f.s, { ...record }, budget), null);
});

test('construction extraction rechecks mining promises in one pass and leaves covered targets enabled', () => {
  const f = fixture(), second = tileAt(f.site, { x: 11, y: 11, z: 0 }); second.deposit = { resource: 'ore', remaining: 6 };
  plan(f); const firstRecord = configure(f), secondRecord = configure(f, second); startRecording(f.s);
  updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs.filter(job => job.kind === 'mine').length, 1);
  const active = [firstRecord, secondRecord].find(record => record.jobId), waiting = [firstRecord, secondRecord].find(record => !record.jobId);
  assert.equal(extractionOrderStatus(f.s, active).state, 'active'); assert.equal(extractionOrderStatus(f.s, waiting).state, 'waiting_construction');
  assert.equal(waiting.enabled, true); assert.equal(waiting.remaining, 2); assert.equal(constructionExtractionDemand(f.s, 'surface').coverage.mining, 3);
  const scheduled = events(f.s).filter(event => event.id === 'extraction.order.scheduled'); assert.equal(scheduled.length, 1);
  assert.deepEqual(scheduled[0].constructionDemand, { oreRequired: 1, oreAvailable: 0, oreMissing: 1, refineries: 1, plans: 1 });
});

test('active construction mining keeps custody when demand vanishes or its extraction policy pauses or is removed', () => {
  for (const change of ['demand', 'paused', 'removed']) {
    const f = fixture(), pending = plan(f), record = configure(f), job = schedule(f, record), before = totalResources(f.s);
    assert.ok(job);
    if (change === 'demand') { assert.equal(removeConstructionPlan(f.s, pending).ok, true); f.refinery.machine.enabled = false; }
    if (change === 'paused') assert.equal(setExtractionOrderEnabled(f.s, record.id, false).ok, true);
    if (change === 'removed') assert.equal(removeExtractionOrder(f.s, record.id).ok, true);
    assert.equal(extractionJobValid(f.s, job), true);
    if (change !== 'removed') assert.equal(extractionOrderStatus(f.s, record).state, 'active');
    updateExtractionOrders(f.s, ops); assert.ok(f.s.jobs.includes(job)); finish(f, job);
    assert.equal(totalResources(f.s).ore, before.ore + 3); assert.equal(f.tile.deposit.remaining, 3);
    if (change !== 'removed') { assert.equal(record.completed, 1); assert.equal(record.remaining, 1); assert.equal(record.requested, 2); }
  }
});

test('explicit mining cancellation pauses construction repeats while reconfiguration keeps lifetime completion', () => {
  const f = fixture(), record = configure(f); plan(f); const job = schedule(f, record);
  cancelJob(f.s, job.id, false); assert.equal(record.enabled, false); assert.equal(record.stopReason, 'job_cancelled'); assert.equal(record.remaining, 2);
  assert.equal(extractionOrderStatus(f.s, record).state, 'paused'); assert.equal(setExtractionOrderEnabled(f.s, record.id, true).ok, true);
  finish(f, schedule(f, record)); const updated = configure(f, f.tile, 'construction', undefined, 5);
  assert.equal(updated.id, record.id); assert.equal(updated.completed, 1); assert.equal(updated.remaining, 1); assert.equal(updated.requested, 2); assert.equal(updated.priority, 5);
});

test('construction source replacement still invalidates jobs and a later impact never extends the captured cap', () => {
  const f = fixture(), record = configure(f); plan(f); const job = schedule(f, record);
  delete f.tile.deposit; f.tile.terrain = 'rock'; assert.equal(extractionJobValid(f.s, job), false);
  updateExtractionOrders(f.s, ops); assert.equal(record.stopReason, 'source_changed'); assert.equal(record.jobId, null); assert.equal(f.s.jobs.length, 0);
  const g = fixture(3), bounded = configure(g); plan(g); const boundedJob = schedule(g, bounded);
  assert.equal(depositImpactOre(g.tile).retained, 3); finish(g, boundedJob);
  assert.equal(g.tile.deposit.remaining, 3); assert.equal(bounded.requested, 1); assert.equal(bounded.completed, 1); assert.equal(bounded.remaining, 0); assert.equal(bounded.stopReason, 'completed');
  unchanged(g.s, () => setExtractionOrderEnabled(g.s, bounded.id, true), 'extraction_reconfigure');
});

test('construction area skips non ore sources before kind filtering and keeps existing eligible orders exactly', () => {
  const f = fixture(7), kept = configure(f, f.tile, 'count', 4, 5); setExtractionOrderEnabled(f.s, kept.id, false);
  tileAt(f.site, { x: 11, y: 11, z: 0 }).terrain = 'rock'; tileAt(f.site, { x: 12, y: 11, z: 0 }).terrain = 'ore';
  tileAt(f.site, { x: 10, y: 12, z: 0 }).deposit = { resource: 'ice', remaining: 6 };
  tileAt(f.site, { x: 11, y: 12, z: 0 }).building = 'salvage'; tileAt(f.site, { x: 12, y: 12, z: 0 }).building = 'volatile';
  const before = digest(f.s), recordBefore = digest(kept), from = point(10, 11), to = point(12, 12);
  const preview = previewExtractionArea(f.s, 'surface', from, to, 'construction'); assert.equal(preview.ok, true); assert.equal(preview.ignored, 3);
  assert.equal(preview.createCount, 2); assert.equal(preview.keepCount, 1); assert.equal(preview.totalBatches, 2); assert.equal(digest(f.s), before);
  assert.deepEqual(previewExtractionArea(f.s, 'surface', from, to, 'construction', undefined, 3, 0, 'ore').targets.map(target => target.kind), ['ore', 'ore']);
  unchanged(f.s, () => previewExtractionArea(f.s, 'surface', from, to, 'construction', undefined, 3, 0, 'ice'), 'extraction_area_empty');
  const result = configureExtractionArea(f.s, 'surface', from, to, 'construction'); assert.equal(result.ok, true); assert.equal(result.created.length, 2); assert.deepEqual(result.kept, [kept.id]);
  assert.equal(digest(kept), recordBefore); assert.equal(f.s.jobs.length, 0);
  const allKept = digest(f.s); assert.equal(configureExtractionArea(f.s, 'surface', from, to, 'construction').created.length, 0); assert.equal(digest(f.s), allKept);
});

test('construction area rejects count and registry overflow atomically', () => {
  const f = fixture(), from = point(10, 11), to = point(11, 11); tileAt(f.site, { x: 11, y: 11, z: 0 }).terrain = 'rock';
  unchanged(f.s, () => configureExtractionArea(f.s, 'surface', from, to, 'construction', 1), 'invalid_extraction_area');
  f.s.extractionOrders = { schema: 1, orders: Array.from({ length: 255 }, (_, i) => ({ id: `reserved-${i}`, site: 'elsewhere', x: i, y: 0, z: 0 })) };
  unchanged(f.s, () => configureExtractionArea(f.s, 'surface', from, to, 'construction'), 'extraction_order_limit');
});

test('construction orders retain remote floor identity without granting field work', () => {
  const f = fixture(), remote = { id: 'remote-test', size: 1, rooms: [], levels: [{ z: 0 }, { z: 3 }], tiles: [0, 3].map(z => ({ x: 0, y: 0, z, terrain: 'ground', building: null })) };
  remote.tiles[1].deposit = { resource: 'ore', remaining: 6 }; f.s.sites[remote.id] = remote;
  const result = configureExtractionArea(f.s, remote.id, point(0, 0), point(0, 0), 'construction', undefined, 5, 3); assert.equal(result.ok, true);
  const record = extractionOrderAt(f.s, remote.id, 0, 0, 3); assert.equal(record.remaining, 2); assert.equal(record.priority, 5);
  assert.equal(extractionOrderStatus(f.s, record).blockedReason, 'Resume local field work before scheduling extraction');
  updateExtractionOrders(f.s, ops); assert.equal(record.jobId, null); assert.equal(f.s.jobs.length, 0);
});

test('count and exhaust scheduling keep their prior event shape without construction demand', () => {
  for (const mode of ['count', 'exhaust']) {
    const f = fixture(), record = configure(f, f.tile, mode, mode === 'count' ? 2 : undefined); startRecording(f.s);
    assert.ok(schedule(f, record)); assert.equal(Object.hasOwn(extractionOrderStatus(f.s, record), 'constructionDemand'), false);
    const scheduled = events(f.s).find(event => event.id === 'extraction.order.scheduled'); assert.ok(scheduled); assert.equal(Object.hasOwn(scheduled, 'constructionDemand'), false);
    assert.equal(record.remaining, 2); assert.equal(extractionStatus(f.tile).remaining, 6);
  }
});
