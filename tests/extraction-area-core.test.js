import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { VERSION } from '../src/data.js';
import { createGame, order, cancelJob, serialize, deserialize } from '../src/simulation.js';
import { previewExtractionArea, configureExtractionArea } from '../src/extraction-area.js';
import { configureExtractionOrder, extractionOrderAt, extractionOrderStatus, setExtractionOrderEnabled, updateExtractionOrders } from '../src/extraction-orders.js';
import { tileAt } from '../src/spatial.js';
import { totalResources } from '../src/inventory.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Finite synthetic selection fixtures. No simulation ticks, crew relocation,
// work completion or native106 acceptance are repeated by this file.
const hash = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
const point = (x, y) => ({ x, y });
function blankSite(id = 'surface', size = 4, levels = [0]) {
  return { id, size, rooms: [], levels: levels.map(z => ({ z, name: `Deck ${z}` })), tiles: levels.flatMap(z => Array.from({ length: size * size }, (_, i) => ({ x: i % size, y: Math.floor(i / size), z, terrain: 'ground', building: null, deposit: null, drop: null }))) };
}
function fixture() {
  const s = createGame(1071), site = blankSite(); s.sites.surface = site;
  Object.assign(tileAt(site, { x: 0, y: 0, z: 0 }), { deposit: { resource: 'ice', remaining: 12 } });
  Object.assign(tileAt(site, { x: 1, y: 0, z: 0 }), { deposit: { resource: 'ore', remaining: 7 } });
  Object.assign(tileAt(site, { x: 2, y: 0, z: 0 }), { terrain: 'rock' });
  Object.assign(tileAt(site, { x: 0, y: 1, z: 0 }), { terrain: 'ore' });
  Object.assign(tileAt(site, { x: 1, y: 1, z: 0 }), { building: 'salvage' });
  Object.assign(tileAt(site, { x: 2, y: 1, z: 0 }), { building: 'volatile' });
  return s;
}
const preview = (s, ...options) => previewExtractionArea(s, 'surface', point(0, 0), point(3, 2), ...options);
const configure = (s, ...options) => configureExtractionArea(s, 'surface', point(0, 0), point(3, 2), ...options);
function rejected(s, fn, code) { const before = hash(s), result = fn(); assert.equal(result.ok, false); if (code) assert.equal(result.code, code); assert.equal(hash(s), before); }
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);

test('extraction area preview normalizes both directions in canonical order and remains detached and pure', () => {
  const s = fixture(), before = hash(s), forward = preview(s), reverse = previewExtractionArea(s, 'surface', point(3, 2), point(0, 0));
  assert.equal(forward.ok, true); assert.equal(hash(forward), hash(reverse)); assert.equal(hash(s), before); assert.equal(s.extractionOrders, undefined);
  assert.deepEqual(forward.targets.map(t => [t.x, t.y, t.kind, t.batches]), [[0, 0, 'ice', 2], [1, 0, 'ore', 3], [2, 0, 'rock', 1], [0, 1, 'ore', 1], [1, 1, 'salvage', 1], [2, 1, 'volatile', 1]]);
  assert.equal(forward.createCount, 6); assert.equal(forward.keepCount, 0); assert.equal(forward.totalBatches, 9); assert.equal(forward.ignored, 6);
  forward.from.x = 999; forward.to.y = 999; forward.settings.kind = 'ice'; forward.targets[0].kind = 'ore'; assert.equal(hash(s), before);
  const one = previewExtractionArea(s, 'surface', point(1, 0), point(1, 0), 'count', 1000, 5); assert.equal(one.targets.length, 1); assert.equal(one.totalBatches, 1000); assert.equal(one.ignored, 0);
});

test('extraction area filters current native source kinds and snapshots each exhaust ceiling', () => {
  const s = fixture();
  for (const [kind, count, batches] of [['ice', 1, 2], ['ore', 2, 4], ['rock', 1, 1], ['salvage', 1, 1], ['volatile', 1, 1]]) {
    const p = preview(s, 'exhaust', undefined, 1, 0, kind); assert.equal(p.ok, true); assert.equal(p.createCount, count); assert.equal(p.totalBatches, batches); assert.equal(p.ignored, 12 - count); assert.ok(p.targets.every(t => t.kind === kind));
  }
  const result = configure(s); assert.equal(result.ok, true); assert.deepEqual(s.extractionOrders.orders.map(r => r.remaining), [2, 3, 1, 1, 1, 1]); assert.equal(s.jobs.length, 0);
});

test('extraction area keeps paused completed and active policies byte-for-byte and all-kept repeats are no-ops', () => {
  const s = fixture();
  for (let x = 0; x < 3; x++) assert.equal(configureExtractionOrder(s, 'surface', x, 0, 'count', x + 1, 1).ok, true);
  const [paused, completed, active] = s.extractionOrders.orders;
  setExtractionOrderEnabled(s, paused.id, false); Object.assign(completed, { enabled: false, remaining: 0, completed: 2, stopReason: 'completed' });
  // This case begins at an already-associated native-job boundary; admission
  // and routes are tested independently on complete installed sites.
  const job = { id: `job-${s.nextId++}`, site: 'surface', x: 2, y: 0, z: 0, kind: 'mine', building: null, cost: {}, sources: [], materials: {}, work: 7, remaining: 4, worker: null, priority: 1, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  s.jobs.push(job); active.jobId = job.id;
  const policies = hash(s.extractionOrders.orders), jobs = hash(s.jobs), beforeId = s.nextId;
  const p = preview(s, 'count', 7, 5); assert.equal(p.keepCount, 3); assert.equal(p.totalBatches, 21); assert.deepEqual(p.targets.slice(0, 3).map(t => t.batches), [1, 0, 3]);
  const result = configure(s, 'count', 7, 5); assert.equal(result.ok, true); assert.equal(result.created.length, 3); assert.equal(result.kept.length, 3); assert.equal(s.nextId, beforeId + 3);
  assert.equal(hash(s.extractionOrders.orders.slice(0, 3)), policies); assert.equal(hash(s.jobs), jobs);
  const before = hash(s), again = configure(s, 'count', 999, 3); assert.equal(again.ok, true); assert.equal(again.created.length, 0); assert.equal(again.kept.length, 6); assert.equal(again.totalBatches, 0); assert.equal(hash(s), before);
});

test('extraction area accepts installed floors and remote sources while native job admission remains deferred', () => {
  const s = fixture(), remote = blankSite('remote-test', 2, [0, 3]); s.sites[remote.id] = remote;
  tileAt(remote, { x: 1, y: 1, z: 3 }).deposit = { resource: 'ore', remaining: 6 };
  const result = configureExtractionArea(s, remote.id, point(1, 1), point(1, 1), 'exhaust', undefined, 5, 3, 'ore'); assert.equal(result.ok, true); assert.equal(s.jobs.length, 0);
  const record = extractionOrderAt(s, remote.id, 1, 1, 3); assert.equal(record.remaining, 2); assert.equal(extractionOrderStatus(s, record).state, 'blocked');
  updateExtractionOrders(s, { order, cancelJob }); assert.equal(s.jobs.length, 0); assert.equal(record.remaining, 2); assert.equal(record.jobId, null);
  rejected(s, () => previewExtractionArea(s, remote.id, point(1, 1), point(1, 1)), 'extraction_area_empty');
  rejected(s, () => configureExtractionArea(s, remote.id, point(1, 1), point(1, 1), 'exhaust', undefined, 3, 1), 'extraction_area_bounds');
});

test('extraction area rejects malformed options corners and empty matches without mutations or getter calls', () => {
  const s = fixture(); let invoked = 0; const getter = { get x() { invoked++; return 0; }, y: 0 };
  const badCorners = [null, [0, 0], { x: -1, y: 0 }, { x: 0.5, y: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, [Symbol('extra')]: 1 }, Object.create({ x: 0, y: 0 }), getter, Object.defineProperty({ y: 0 }, 'x', { value: 0 })];
  for (const from of badCorners) rejected(s, () => configureExtractionArea(s, 'surface', from, point(1, 1)), 'invalid_extraction_area');
  for (const options of [['repeat'], ['count'], ['count', 0], ['count', 1001], ['count', 1.5], ['exhaust', 1], ['exhaust', undefined, 2], ['exhaust', undefined, 3, 0.5], ['exhaust', undefined, 3, 0, 'fuel']]) rejected(s, () => configure(s, ...options), 'invalid_extraction_area');
  rejected(s, () => configureExtractionArea(s, 'missing', point(0, 0), point(1, 1)), 'extraction_area_bounds');
  rejected(s, () => configureExtractionArea(s, 'surface', point(0, 0), point(4, 1)), 'extraction_area_bounds');
  rejected(s, () => configureExtractionArea(s, 'surface', point(3, 3), point(3, 3)), 'extraction_area_empty');
  rejected(s, () => configureExtractionArea(s, 'surface', point(0, 0), point(0, 0), 'exhaust', undefined, 3, 0, 'ore'), 'extraction_area_empty');
  assert.equal(invoked, 0); assert.equal(s.extractionOrders, undefined);
});

test('extraction area enforces selected-cell order-capacity and identity bounds atomically', () => {
  const s = fixture(); s.sites.surface = blankSite('surface', 65); s.sites.surface.tiles[0].terrain = 'rock';
  rejected(s, () => configureExtractionArea(s, 'surface', point(0, 0), point(64, 64)), 'extraction_area_limit');
  assert.equal(previewExtractionArea(s, 'surface', point(0, 0), point(63, 63)).ok, true);
  const dense = fixture(); dense.sites.surface = blankSite('surface', 17); for (const t of dense.sites.surface.tiles) t.terrain = 'rock';
  rejected(dense, () => configureExtractionArea(dense, 'surface', point(0, 0), point(16, 16)), 'extraction_order_limit');
  const edge = configureExtractionArea(dense, 'surface', point(0, 0), point(15, 15)); assert.equal(edge.ok, true); assert.equal(edge.created.length, 256);
  rejected(dense, () => configureExtractionArea(dense, 'surface', point(16, 16), point(16, 16)), 'extraction_order_limit');
  const before = hash(dense); assert.equal(configureExtractionArea(dense, 'surface', point(15, 15), point(0, 0)).kept.length, 256); assert.equal(hash(dense), before);
  const ids = fixture(); ids.nextId = Number.MAX_SAFE_INTEGER - 1; rejected(ids, () => configure(ids), 'extraction_order_limit');
  const one = configureExtractionArea(ids, 'surface', point(0, 0), point(0, 0)); assert.equal(one.ok, true); assert.equal(ids.nextId, Number.MAX_SAFE_INTEGER);
  rejected(ids, () => configureExtractionArea(ids, 'surface', point(1, 0), point(1, 0)), 'extraction_order_limit');
});

test('extraction area matches canonical single-target configuration without moving stock or scheduling work', () => {
  const area = fixture(), single = structuredClone(area), beforeSites = hash(area.sites), beforeStock = hash(totalResources(area)), beforeRng = area.rng;
  const targets = preview(area, 'count', 4, 5).targets; const result = configure(area, 'count', 4, 5); assert.equal(result.ok, true);
  const expected = targets.map(t => configureExtractionOrder(single, 'surface', t.x, t.y, 'count', 4, 5, t.z).order);
  assert.deepEqual(result.created, expected); assert.equal(hash(area), hash(single)); assert.equal(hash(area.sites), beforeSites); assert.equal(hash(totalResources(area)), beforeStock); assert.equal(area.rng, beforeRng); assert.equal(area.jobs.length, 0);
});

test('extraction area emits one aggregate event and preserves current roundtrip with only existing order shape', () => {
  const s = createGame(1072), tile = tileAt(s.sites.surface, { x: 10, y: 11, z: 0 }); tile.building = null; tile.deposit = { resource: 'ore', remaining: 12 };
  startRecording(s); const before = hash(s), pre = previewExtractionArea(s, 'surface', point(10, 11), point(10, 11)); assert.equal(pre.ok, true); assert.equal(hash(s), before); assert.equal(events(s).filter(e => e.id.startsWith('extraction.')).length, 0);
  const result = configureExtractionArea(s, 'surface', point(10, 11), point(10, 11)); assert.equal(result.ok, true);
  const relevant = events(s).filter(e => e.id.startsWith('extraction.')); assert.deepEqual(relevant.map(e => e.id), ['extraction.order.configured', 'extraction.area.configured']);
  const event = relevant[1]; assert.equal(event.entity, 'colony'); assert.equal(event.site, 'site:surface'); assert.deepEqual(event.from, point(10, 11)); assert.deepEqual(event.to, point(10, 11)); assert.deepEqual(event.created, result.created); assert.deepEqual(event.kept, []); assert.equal(event.totalBatches, 4);
  const text = serialize(s), loaded = deserialize(text); assert.equal(loaded.version, VERSION); assert.equal(hash(serialize(loaded)), hash(text)); assert.equal(loaded.extractionOrders.orders.length, 1); assert.equal(loaded.extractionAreas, undefined);
});
