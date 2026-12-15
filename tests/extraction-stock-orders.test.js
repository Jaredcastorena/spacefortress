import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, order, cancelJob } from '../src/simulation.js';
import { configureExtractionOrder, preflightExtractionOrder, extractionOrderAt, extractionOrderStatus, updateExtractionOrders, extractionJobValid, completeExtractionOrder, setExtractionOrderEnabled, removeExtractionOrder } from '../src/extraction-orders.js';
import { previewExtractionArea, configureExtractionArea } from '../src/extraction-area.js';
import { extractionStockDemand } from '../src/extraction-stock.js';
import { spill, syncResources, totalResources } from '../src/inventory.js';
import { extractTile, depositImpactOre } from '../src/extraction.js';
import { tileAt } from '../src/spatial.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic admission, custody and completion boundaries only. No simulation
// ticks, worker travel or ordinary colony integration are advanced here.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ops = { order, cancelJob };
const point = (x, y) => ({ x, y });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
function clear(tile) {
  Object.assign(tile, { terrain: 'ground', building: null, drop: null });
  for (const key of ['fire', 'deposit', 'verticalLink', 'cable', 'pipe', 'waterPipe', 'machine']) delete tile[key];
}
function fixture(amount = 6, resource = 'ore') {
  const s = createGame(1321), site = s.sites.surface;
  for (const current of Object.values(s.sites)) for (const tile of current.tiles) {
    if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; tile.drop = null;
    if (tile.machine) Object.assign(tile.machine, { input: {}, output: {}, batch: {}, enabled: false, progress: 0 });
  }
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 17; x++) clear(tileAt(site, { x, y, z: 0 }));
  for (const crew of s.crew) crew.carry = crew.delivery = crew.intent = crew.job = null;
  const tile = tileAt(site, { x: 10, y: 11, z: 0 }); tile.deposit = { resource, remaining: amount };
  syncResources(s); return { s, site, tile };
}
function configure(f, stock = { resource: 'ore', target: 3 }, tile = f.tile) {
  const result = configureExtractionOrder(f.s, f.site.id, tile.x, tile.y, 'stock', undefined, 3, tile.z, stock);
  assert.equal(result.ok, true, result.message); return extractionOrderAt(f.s, f.site.id, tile.x, tile.y, tile.z);
}
function schedule(f, record) { updateExtractionOrders(f.s, ops); return f.s.jobs.find(job => job.id === record.jobId); }
function finish(f, job, tile = f.tile) {
  assert.equal(extractionJobValid(f.s, job), true); const result = extractTile(tile, f.site); assert.ok(result); spill(tile, result.output);
  completeExtractionOrder(f.s, job, result); f.s.jobs = f.s.jobs.filter(value => value !== job); syncResources(f.s); return result;
}
function unchanged(s, fn, code) { const before = digest(s), result = fn(); assert.equal(result.ok, false); if (code) assert.equal(result.code, code); assert.equal(digest(s), before); }
function areaFixture() {
  const f = fixture(7);
  tileAt(f.site, { x: 11, y: 11, z: 0 }).terrain = 'rock'; tileAt(f.site, { x: 12, y: 11, z: 0 }).terrain = 'ore';
  tileAt(f.site, { x: 10, y: 12, z: 0 }).deposit = { resource: 'ice', remaining: 7 };
  tileAt(f.site, { x: 11, y: 12, z: 0 }).building = 'salvage'; tileAt(f.site, { x: 12, y: 12, z: 0 }).building = 'volatile';
  return f;
}
const area = (f, stock, kind = 'all') => previewExtractionArea(f.s, 'surface', point(10, 11), point(12, 12), 'stock', undefined, 3, 0, kind, stock);

test('stock extraction strictly validates settings atomically without invoking accessors', () => {
  const f = fixture(); let reads = 0;
  const getter = { resource: 'ore', get target() { reads++; return 3; } };
  const hidden = Object.defineProperty({ resource: 'ore' }, 'target', { value: 3, enumerable: false });
  const symbol = { resource: 'ore', target: 3, [Symbol('extra')]: 1 };
  const malformed = [undefined, null, [], 'ore', {}, { resource: 'ore' }, { resource: 'alloy', target: 3 }, ...[0, -1, 1.5, 1001, NaN, Infinity, '3'].map(target => ({ resource: 'ore', target })), { resource: 'ore', target: 3, extra: true }, Object.assign(Object.create({ inherited: true }), { resource: 'ore', target: 3 }), getter, hidden, symbol];
  for (const stock of malformed) unchanged(f.s, () => configureExtractionOrder(f.s, 'surface', 10, 11, 'stock', undefined, 3, 0, stock), 'invalid_extraction_order');
  assert.equal(reads, 0); assert.equal(f.s.extractionOrders, undefined);
  unchanged(f.s, () => configureExtractionOrder(f.s, 'surface', 10, 11, 'stock', 1, 3, 0, { resource: 'ore', target: 3 }), 'invalid_extraction_order');
  for (const mode of ['count', 'exhaust', 'construction']) unchanged(f.s, () => configureExtractionOrder(f.s, 'surface', 10, 11, mode, mode === 'count' ? 2 : undefined, 3, 0, { resource: 'ore', target: 3 }), 'invalid_extraction_order');
});

test('stock policies capture finite ore and ice sources and own detached settings', () => {
  const f = fixture(7), stock = Object.assign(Object.create(null), { resource: 'ore', target: 1000 }), before = digest(f.s);
  const preflight = preflightExtractionOrder(f.s, 'surface', 10, 11, 'stock', undefined, 3, 0, stock); assert.equal(preflight.ok, true); assert.equal(preflight.remaining, 3); assert.equal(digest(f.s), before);
  const resources = totalResources(f.s), record = configure(f, stock); stock.target = 1;
  assert.equal(record.stock.target, 1000); assert.equal(record.requested, 3); assert.equal(record.remaining, 3); assert.equal(record.completed, 0);
  assert.deepEqual(totalResources(f.s), resources); assert.equal(f.s.jobs.length, 0);
  for (const [x, terrain] of [[11, 'rock'], [12, 'ore']]) {
    const tile = tileAt(f.site, { x, y: 11, z: 0 }); tile.terrain = terrain;
    assert.equal(configure(f, { resource: 'ore', target: 1 }, tile).remaining, 1);
  }
  const ice = tileAt(f.site, { x: 13, y: 11, z: 0 }); ice.deposit = { resource: 'ice', remaining: 7 };
  const frozen = configure(f, { resource: 'ice', target: 1 }, ice); assert.equal(frozen.remaining, 2); assert.equal(frozen.kind, 'ice');
  unchanged(f.s, () => configureExtractionOrder(f.s, 'surface', 13, 11, 'stock', undefined, 3, 0, { resource: 'ore', target: 3 }), 'extraction_stock_source');
  for (const building of ['salvage', 'volatile']) {
    const tile = tileAt(f.site, { x: 14, y: 11, z: 0 }); clear(tile); tile.building = building;
    for (const resource of ['ore', 'ice']) unchanged(f.s, () => configureExtractionOrder(f.s, 'surface', 14, 11, 'stock', undefined, 3, 0, { resource, target: 3 }), 'extraction_stock_source');
  }
});

test('stock scheduler shares same-pass mining promises across selected ore and ice cells', () => {
  for (const [resource, batch] of [['ore', 3], ['ice', 6]]) {
    const f = fixture(batch * 2, resource), second = tileAt(f.site, { x: 11, y: 11, z: 0 }); second.deposit = { resource, remaining: batch * 2 };
    const first = configure(f, { resource, target: batch }), other = configure(f, { resource, target: batch }, second);
    updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs.filter(job => job.kind === 'mine').length, 1);
    const active = [first, other].find(record => record.jobId), waiting = [first, other].find(record => !record.jobId);
    assert.equal(extractionOrderStatus(f.s, active).state, 'active'); assert.equal(extractionOrderStatus(f.s, waiting).state, 'waiting_stock');
    assert.equal(waiting.enabled, true); assert.equal(waiting.remaining, 2); assert.equal(extractionStockDemand(f.s, 'surface', waiting.stock).coverage.mining, batch);
  }
});

test('stock extraction waits without changing counts and resumes when usable stock is consumed', () => {
  const f = fixture(), pile = tileAt(f.site, { x: 11, y: 12, z: 0 }); pile.drop = { ore: 3 };
  const record = configure(f), snapshot = structuredClone(record), status = extractionOrderStatus(f.s, record);
  assert.equal(status.state, 'waiting_stock'); assert.equal(status.blockedReason, 'Usable stock target is covered'); assert.equal(status.stockDemand.available, 3);
  updateExtractionOrders(f.s, ops); assert.deepEqual(record, snapshot); assert.equal(f.s.jobs.length, 0);
  // Explicit synthetic consumption boundary; no hidden clock or hauling work.
  pile.drop.ore = 0; syncResources(f.s); assert.equal(extractionOrderStatus(f.s, record).state, 'queued'); assert.ok(schedule(f, record));
  assert.equal(record.remaining, 2); assert.equal(record.completed, 0); assert.equal(record.requested, 2);
});

test('active stock mining retains work through covered supply changed target pause and policy removal', () => {
  for (const change of ['covered', 'target', 'paused', 'removed']) {
    const f = fixture(), record = configure(f), job = schedule(f, record); assert.ok(job);
    if (change === 'covered') tileAt(f.site, { x: 11, y: 12, z: 0 }).drop = { ore: 20 };
    if (change === 'target') { assert.equal(configure(f, { resource: 'ore', target: 1 }).id, record.id); assert.equal(record.jobId, job.id); }
    if (change === 'paused') assert.equal(setExtractionOrderEnabled(f.s, record.id, false).ok, true);
    if (change === 'removed') assert.equal(removeExtractionOrder(f.s, record.id).ok, true);
    const before = totalResources(f.s); assert.equal(extractionJobValid(f.s, job), true);
    if (change !== 'removed') assert.equal(extractionOrderStatus(f.s, record).state, 'active');
    updateExtractionOrders(f.s, ops); assert.ok(f.s.jobs.includes(job)); finish(f, job);
    assert.equal(totalResources(f.s).ore, before.ore + 3); assert.equal(f.tile.deposit.remaining, 3);
    if (change !== 'removed') { assert.equal(record.completed, 1); assert.equal(record.remaining, 1); assert.equal(record.requested, 2); }
  }
});

test('stock reconfiguration preserves lifetime completion and active identity while old modes remove stock', () => {
  const f = fixture(), record = configure(f, { resource: 'ore', target: 1000 }); finish(f, schedule(f, record));
  const job = schedule(f, record); assert.ok(job); assert.equal(record.completed, 1);
  configure(f, { resource: 'ore', target: 1 }); assert.equal(record.jobId, job.id); assert.equal(record.requested, 2); assert.equal(record.remaining, 1);
  for (const mode of ['count', 'exhaust', 'construction']) {
    const result = configureExtractionOrder(f.s, 'surface', 10, 11, mode, mode === 'count' ? 2 : undefined, 5);
    assert.equal(result.ok, true); assert.equal(result.order, record.id); assert.equal(Object.hasOwn(record, 'stock'), false);
    assert.equal(record.jobId, job.id); assert.equal(record.completed, 1); assert.equal(record.priority, 5); assert.equal(record.requested, record.completed + record.remaining);
    configure(f, { resource: 'ore', target: 1 }); assert.equal(record.remaining, 1); assert.equal(record.completed, 1); assert.equal(record.jobId, job.id);
  }
});

test('explicit cancellation pauses stock repeats and native enable retains their target and counts', () => {
  const f = fixture(), record = configure(f), snapshot = structuredClone(record.stock), job = schedule(f, record);
  cancelJob(f.s, job.id, false); assert.equal(record.jobId, null); assert.equal(record.enabled, false); assert.equal(record.stopReason, 'job_cancelled');
  assert.equal(extractionOrderStatus(f.s, record).state, 'paused'); updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs.length, 0);
  assert.equal(record.remaining, 2); assert.equal(record.completed, 0); assert.deepEqual(record.stock, snapshot);
  assert.equal(setExtractionOrderEnabled(f.s, record.id, true).ok, true); assert.ok(schedule(f, record)); assert.deepEqual(record.stock, snapshot);
});

test('stock sources reject replacements and later impacts cannot extend captured finite capacity', () => {
  const f = fixture(), record = configure(f), job = schedule(f, record); delete f.tile.deposit; f.tile.terrain = 'rock';
  assert.equal(extractionJobValid(f.s, job), false); updateExtractionOrders(f.s, ops); assert.equal(record.stopReason, 'source_changed'); assert.equal(record.jobId, null); assert.equal(f.s.jobs.length, 0);
  const g = fixture(3), bounded = configure(g, { resource: 'ore', target: 1000 }), boundedJob = schedule(g, bounded);
  assert.equal(depositImpactOre(g.tile).retained, 3); finish(g, boundedJob);
  assert.equal(g.tile.deposit.remaining, 3); assert.equal(bounded.completed, 1); assert.equal(bounded.remaining, 0); assert.equal(bounded.requested, 1); assert.equal(bounded.stopReason, 'completed');
  updateExtractionOrders(g.s, ops); assert.equal(g.s.jobs.length, 0); unchanged(g.s, () => setExtractionOrderEnabled(g.s, bounded.id, true), 'extraction_reconfigure');
});

test('stock areas filter by resource then kind and keep existing policies byte for byte', () => {
  const f = areaFixture(), kept = configureExtractionOrder(f.s, 'surface', 10, 11, 'count', 4, 5); assert.equal(kept.ok, true);
  const record = extractionOrderAt(f.s, 'surface', 10, 11); setExtractionOrderEnabled(f.s, record.id, false); const policyBefore = digest(record);
  const stock = { resource: 'ore', target: 9 }, before = digest(f.s), preview = area(f, stock); assert.equal(preview.ok, true); assert.equal(preview.ignored, 3);
  assert.equal(preview.keepCount, 1); assert.equal(preview.createCount, 2); assert.equal(preview.totalBatches, 2); assert.equal(digest(f.s), before);
  assert.deepEqual(area(f, stock, 'ore').targets.map(target => target.kind), ['ore', 'ore']); assert.deepEqual(area(f, stock, 'rock').targets.map(target => target.kind), ['rock']);
  const ice = area(f, { resource: 'ice', target: 7 }); assert.equal(ice.targets.length, 1); assert.equal(ice.targets[0].kind, 'ice'); assert.equal(ice.totalBatches, 2);
  preview.settings.stock.target = 999; assert.equal(stock.target, 9); assert.equal(digest(f.s), before);
  unchanged(f.s, () => area(f, stock, 'ice'), 'extraction_area_empty');
  const result = configureExtractionArea(f.s, 'surface', point(10, 11), point(12, 12), 'stock', undefined, 3, 0, 'all', stock);
  assert.equal(result.ok, true); assert.equal(result.created.length, 2); assert.deepEqual(result.kept, [record.id]); assert.equal(digest(record), policyBefore);
  stock.target = 1; const created = result.created.map(id => f.s.extractionOrders.orders.find(current => current.id === id)); assert.deepEqual(created.map(current => current.stock.target), [9, 9]);
  created[0].stock.target = 2; assert.equal(created[1].stock.target, 9); assert.equal(f.s.jobs.length, 0);
});

test('stock area admission rejects malformed settings source mismatch and overflow atomically', () => {
  const f = areaFixture(), from = point(10, 11), to = point(12, 12);
  unchanged(f.s, () => configureExtractionArea(f.s, 'surface', from, to, 'stock', 1, 3, 0, 'all', { resource: 'ore', target: 3 }), 'invalid_extraction_area');
  unchanged(f.s, () => configureExtractionArea(f.s, 'surface', from, to, 'stock', undefined, 3, 0, 'all', { resource: 'ore', target: 0 }), 'invalid_extraction_area');
  unchanged(f.s, () => configureExtractionArea(f.s, 'surface', from, to, 'exhaust', undefined, 3, 0, 'all', { resource: 'ore', target: 3 }), 'invalid_extraction_area');
  unchanged(f.s, () => configureExtractionArea(f.s, 'surface', point(11, 12), point(12, 12), 'stock', undefined, 3, 0, 'all', { resource: 'ice', target: 3 }), 'extraction_area_empty');
  f.s.extractionOrders = { schema: 1, orders: Array.from({ length: 254 }, (_, i) => ({ id: `reserved-${i}`, site: 'elsewhere', x: i, y: 0, z: 0 })) };
  unchanged(f.s, () => configureExtractionArea(f.s, 'surface', from, to, 'stock', undefined, 3, 0, 'all', { resource: 'ore', target: 3 }), 'extraction_order_limit');
});

test('stock scheduling retains the four attempt and two thousand job ceilings', () => {
  const f = fixture();
  for (let x = 10; x < 16; x++) { const tile = tileAt(f.site, { x, y: 11, z: 0 }); tile.deposit = { resource: 'ore', remaining: 6 }; configure(f, { resource: 'ore', target: 1000 }, tile); }
  updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs.length, 4); assert.equal(f.s.extractionOrders.orders.filter(record => record.jobId).length, 4);
  updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs.length, 6);
  const g = fixture(), record = configure(g); g.s.jobs = Array.from({ length: 2000 }, (_, i) => ({ id: `limit-${i}` })); let attempts = 0;
  updateExtractionOrders(g.s, { ...ops, order: () => { attempts++; return { ok: false }; } }); assert.equal(attempts, 0); assert.equal(record.jobId, null);
  assert.equal(extractionOrderStatus(g.s, record).blockedReason, 'The colony has too many active work orders');
});

test('stock status and scheduled event demands are detached while prior mode event shapes stay unchanged', () => {
  const f = fixture(), settings = { resource: 'ore', target: 3 }; startRecording(f.s); const record = configure(f, settings), before = digest(f.s);
  const status = extractionOrderStatus(f.s, record); status.stockDemand.coverage.loose = 100; status.stockDemand.target = 100; status.stock.target = 100;
  assert.equal(digest(f.s), before); assert.ok(schedule(f, record));
  const recorded = events(f.s), configured = recorded.find(event => event.id === 'extraction.order.configured'), scheduled = recorded.find(event => event.id === 'extraction.order.scheduled');
  assert.deepEqual(scheduled.stockDemand, { resource: 'ore', target: 3, coverage: { stock: 0, stockTransit: 0, output: 0, loose: 0, inbound: 0, mining: 0 }, available: 0, missing: 3 });
  settings.target = 1; record.stock.target = 2; assert.equal(configured.next.stock.target, 3); assert.equal(scheduled.stockDemand.target, 3);
  assert.equal(events(f.s).find(event => event.id === 'extraction.order.scheduled').stockDemand.target, 3);
  for (const mode of ['count', 'exhaust', 'construction']) {
    const g = fixture(); startRecording(g.s); const result = configureExtractionOrder(g.s, 'surface', 10, 11, mode, mode === 'count' ? 2 : undefined); assert.equal(result.ok, true);
    const old = extractionOrderAt(g.s, 'surface', 10, 11); assert.equal(Object.hasOwn(extractionOrderStatus(g.s, old), 'stockDemand'), false);
    assert.equal(Object.hasOwn(events(g.s).find(event => event.id === 'extraction.order.configured').next, 'stock'), false);
    if (mode !== 'construction') { assert.ok(schedule(g, old)); assert.equal(Object.hasOwn(events(g.s).find(event => event.id === 'extraction.order.scheduled'), 'stockDemand'), false); }
  }
});
