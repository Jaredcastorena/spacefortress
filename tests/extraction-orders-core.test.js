import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, order, cancelJob } from '../src/simulation.js';
import { configureExtractionOrder, setExtractionOrderEnabled, removeExtractionOrder, extractionOrderAt, extractionOrderStatus, updateExtractionOrders, extractionJobValid, completeExtractionOrder } from '../src/extraction-orders.js';
import { extractTile, extractionStatus, depositImpactOre } from '../src/extraction.js';
import { spill, totalResources, syncResources } from '../src/inventory.js';
import { packagedIceHeat } from '../src/packaged-water.js';
import { positionOf } from '../src/spatial.js';
import { setPileHold } from '../src/storage.js';
import { availableInventory } from '../src/inventory-reservations.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Finite synthetic source/callback boundaries. No crew or simulation ticks are
// advanced; ordinary work duration and autonomous completion are separate gates.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ops = { order, cancelJob };
function fixture(amount = 12, kind = 'ore') {
  const s = createGame(1061), site = s.sites.surface, tile = at(site, 10, 11);
  tile.building = null; tile.deposit = { resource: kind, remaining: amount }; tile.drop = null;
  return { s, site, tile };
}
function configure(f, mode = 'count', count = mode === 'count' ? 2 : undefined, priority) {
  const result = configureExtractionOrder(f.s, 'surface', f.tile.x, f.tile.y, mode, count, priority, f.tile.z);
  assert.equal(result.ok, true, result.message); return extractionOrderAt(f.s, 'surface', f.tile.x, f.tile.y, f.tile.z);
}
function schedule(f) { updateExtractionOrders(f.s, ops); const record = extractionOrderAt(f.s, 'surface', f.tile.x, f.tile.y, f.tile.z); return f.s.jobs.find(job => job.id === record?.jobId); }
function finish(f, job) {
  assert.equal(extractionJobValid(f.s, job), true); const result = extractTile(f.tile, f.site); assert.ok(result); spill(f.tile, result.output);
  completeExtractionOrder(f.s, job, result); f.s.stats.mined++; f.s.jobs = f.s.jobs.filter(value => value !== job); syncResources(f.s); return result;
}
function rejectUnchanged(s, fn) { const before = digest(s), result = fn(); assert.equal(result.ok, false); assert.equal(digest(s), before); }
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);

test('extraction order configuration is atomic and detached views do not initialize a registry', () => {
  const f = fixture(), initial = digest(f.s); assert.equal(extractionOrderAt(f.s, 'surface', 10, 11), null); assert.equal(f.s.extractionOrders, undefined); assert.equal(digest(f.s), initial);
  for (const [mode, count, priority, z] of [['bad', 2, 3, 0], ['count', 0, 3, 0], ['count', 1001, 3, 0], ['count', 2.5, 3, 0], ['count', 2, 2, 0], ['exhaust', 1, 3, 0], ['count', 2, 3, 9]]) rejectUnchanged(f.s, () => configureExtractionOrder(f.s, 'surface', 10, 11, mode, count, priority, z));
  const next = f.s.nextId, record = configure(f); assert.equal(record.id, `extraction-order-${next}`); assert.equal(f.s.nextId, next + 1); assert.equal(record.priority, 3); assert.equal(record.requested, 2);
  const before = digest(f.s), status = extractionOrderStatus(f.s, record); status.remaining = 0; status.id = 'changed'; assert.equal(digest(f.s), before);
  rejectUnchanged(f.s, () => configureExtractionOrder(f.s, 'absent', 10, 11, 'count', 2));
});

test('extraction count owns one ordinary job at a time and counts only successful physical batches', () => {
  const f = fixture(), before = totalResources(f.s); startRecording(f.s); const record = configure(f), first = schedule(f);
  assert.equal(first.kind, 'mine'); assert.deepEqual(first.cost, {}); assert.equal(record.remaining, 2); updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs.length, 1);
  finish(f, first); assert.equal(record.completed, 1); assert.equal(record.remaining, 1); assert.equal(record.jobId, null); assert.equal(f.tile.deposit.remaining, 9);
  const second = schedule(f); assert.notEqual(second.id, first.id); finish(f, second); assert.equal(record.completed, 2); assert.equal(record.remaining, 0); assert.equal(record.stopReason, 'completed'); assert.equal(record.enabled, false);
  updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs.length, 0); assert.equal(f.tile.drop.ore, 6); assert.equal(totalResources(f.s).ore, before.ore + 6); assert.equal(record.requested, record.completed + record.remaining);
  completeExtractionOrder(f.s, second, { source: 'deposit', kind: 'ore', output: { ore: 3 } }); assert.equal(record.completed, 2);
  for (const id of ['configured', 'scheduled', 'completed', 'stopped']) { const event = events(f.s).find(value => value.id === `extraction.order.${id}`); assert.ok(event); assert.equal(event.order, record.id); assert.equal(event.site, 'site:surface'); assert.ok(event.target); assert.ok(event.after); }
});

test('extraction exhaust snapshots a finite ceiling and never follows impact ore into underlying rock', () => {
  const f = fixture(6), record = configure(f, 'exhaust', undefined); assert.equal(record.remaining, 2); finish(f, schedule(f));
  assert.equal(depositImpactOre(f.tile).retained, 3); finish(f, schedule(f)); assert.equal(f.tile.deposit.remaining, 3); assert.equal(record.stopReason, 'completed'); assert.equal(record.completed, 2);
  rejectUnchanged(f.s, () => setExtractionOrderEnabled(f.s, record.id, true));
  const g = fixture(3); g.tile.terrain = 'rock'; const locked = configure(g, 'count', 5); finish(g, schedule(g));
  assert.equal(extractionStatus(g.tile).source, 'terrain'); assert.equal(locked.stopReason, 'depleted'); assert.equal(locked.completed, 1); assert.equal(locked.remaining, 4); updateExtractionOrders(g.s, ops); assert.equal(g.s.jobs.length, 0);
  const renewed = configure(g, 'count', 1); assert.equal(renewed.id, locked.id); assert.equal(renewed.source, 'terrain'); assert.equal(renewed.kind, 'rock'); assert.equal(renewed.requested, 2);
});

test('extraction edits pause and removal preserve active work and apply priority only to future batches', () => {
  const f = fixture(), record = configure(f, 'count', 3, 1), first = schedule(f), work = digest(first);
  configure(f, 'count', 2, 5); assert.equal(digest(first), work); assert.equal(record.priority, 5); assert.equal(record.remaining, 2);
  assert.equal(setExtractionOrderEnabled(f.s, record.id, false).ok, true); updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs[0], first); assert.equal(extractionOrderStatus(f.s, record).state, 'active');
  finish(f, first); assert.equal(record.completed, 1); assert.equal(record.remaining, 1); assert.equal(record.stopReason, 'paused'); updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs.length, 0);
  assert.equal(setExtractionOrderEnabled(f.s, record.id, true).ok, true); const second = schedule(f); assert.equal(second.priority, 5);
  assert.equal(removeExtractionOrder(f.s, record.id).ok, true); assert.equal(f.s.jobs[0], second); assert.equal(extractionJobValid(f.s, second), true); finish(f, second); assert.equal(f.tile.drop.ore, 6); assert.equal(f.s.extractionOrders.orders.length, 0);
});

test('extraction manual cancellation pauses while automatic cancellation retries without spending counts', () => {
  const f = fixture(), record = configure(f), first = schedule(f); cancelJob(f.s, first.id);
  assert.equal(record.jobId, null); assert.equal(record.stopReason, 'job_cancelled'); assert.equal(record.remaining, 2); updateExtractionOrders(f.s, ops); assert.equal(f.s.jobs.length, 0);
  setExtractionOrderEnabled(f.s, record.id, true); const second = schedule(f); cancelJob(f.s, second.id, true); assert.equal(record.enabled, true); assert.equal(record.remaining, 2); assert.equal(record.completed, 0);
  const third = schedule(f); assert.notEqual(third.id, second.id); f.s.jobs = []; updateExtractionOrders(f.s, ops); assert.equal(record.enabled, false); assert.equal(record.stopReason, 'job_cancelled'); assert.equal(record.completed, 0);
  const g = fixture(), changed = configure(g), changedJob = schedule(g); changedJob.kind = 'repair'; updateExtractionOrders(g.s, ops); assert.equal(g.s.jobs[0], changedJob); assert.equal(changed.jobId, null); assert.equal(changed.completed, 0);
});

test('extraction source replacement invalidates associated work and unrelated manual work is never adopted', () => {
  const f = fixture(), record = configure(f), job = schedule(f); delete f.tile.deposit; f.tile.building = 'salvage';
  assert.equal(extractionJobValid(f.s, job), false); rejectUnchanged(f.s, () => configureExtractionOrder(f.s, 'surface', 10, 11, 'exhaust'));
  updateExtractionOrders(f.s, ops); assert.equal(record.jobId, null); assert.equal(record.stopReason, 'source_changed'); assert.equal(record.completed, 0); assert.equal(f.s.jobs.length, 0);
  const g = fixture(3), manual = order(g.s, 'surface', 10, 11, 'mine').job; assert.ok(manual); const pending = configure(g);
  updateExtractionOrders(g.s, ops); assert.equal(pending.jobId, null); assert.equal(g.s.jobs.length, 1); finish(g, manual); assert.equal(pending.completed, 0); assert.equal(pending.stopReason, 'depleted');
});

test('extraction dispatch rotates fairly with four attempts and guards job and registry limits', () => {
  const f = fixture(), targets = [];
  for (let x = 18; x < 24; x++) { const tile = at(f.site, x, 20); Object.assign(tile, { building: null, terrain: 'ground', deposit: { resource: 'ore', remaining: 3 } }); assert.equal(configureExtractionOrder(f.s, 'surface', x, 20, 'count', 1).ok, true); targets.push(x); }
  const selected = new Set(), rng = f.s.rng, next = f.s.nextId;
  for (let tick = 0; tick < 6; tick++) { f.s.tick = tick; let attempts = 0; updateExtractionOrders(f.s, { ...ops, order: (s, site, x) => { attempts++; selected.add(x); return { ok: false }; } }); assert.equal(attempts, 4); }
  assert.deepEqual([...selected].sort((a, b) => a - b), targets); assert.equal(f.s.rng, rng); assert.equal(f.s.nextId, next); assert.ok(f.s.extractionOrders.orders.every(record => record.remaining === 1 && record.completed === 0));
  f.s.jobs = Array.from({ length: 2000 }, (_, i) => ({ id: `job-limit-${i}` })); let attempts = 0; updateExtractionOrders(f.s, { ...ops, order: () => { attempts++; return { ok: false }; } }); assert.equal(attempts, 0);
  const g = fixture(); for (let n = 0; n < 256; n++) { const x = n % g.site.size, y = Math.floor(n / g.site.size), tile = at(g.site, x, y); Object.assign(tile, { terrain: 'ground', building: null, deposit: { resource: 'ore', remaining: 3 } }); assert.equal(configureExtractionOrder(g.s, 'surface', x, y, 'count', 1).ok, true); }
  rejectUnchanged(g.s, () => configureExtractionOrder(g.s, 'surface', 10, 11, 'count', 1));
});

test('extraction native ice parcels keep their heat and pile holds affect pickup rather than production', () => {
  const f = fixture(12, 'ice'), before = totalResources(f.s), record = configure(f, 'exhaust', undefined); setPileHold(f.s, 'surface', 10, 11, 'ice', true);
  const first = finish(f, schedule(f)), second = finish(f, schedule(f)); assert.equal(record.stopReason, 'depleted'); assert.equal(f.tile.deposit.remaining, 0); assert.equal(f.tile.drop.ice, 12);
  assert.ok(Math.abs(packagedIceHeat(f.tile.drop) - packagedIceHeat(first.output) - packagedIceHeat(second.output)) < 1e-7);
  assert.equal(totalResources(f.s).ice, before.ice + 12); assert.equal(availableInventory(f.s, 'surface', positionOf(f.tile), 'drop', 'ice'), 0);
});
