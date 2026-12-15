import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { VERSION } from '../src/data.js';
import { isDeepStrictEqual } from 'node:util';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { actionCatalog, controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { totalResources } from '../src/inventory.js';
import { tileEntityId } from '../src/spatial.js';

const area = { site: 'surface', from: { x: 17, y: 14 }, to: { x: 18, y: 15 }, mode: 'count', count: 2, priority: 5, z: 0, kind: 'ice' };
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
function patch(view, change) {
  if (!change.path.length) {
    if (change.op === 'remove') delete view.entities[change.entity]; else view.entities[change.entity] = structuredClone(change.value);
    return;
  }
  let owner = view.entities[change.entity];
  for (const part of change.path.slice(0, -1)) owner = owner[part];
  const key = change.path.at(-1);
  if (change.op === 'remove') delete owner[key]; else owner[key] = structuredClone(change.value);
}

test('area extraction player and agent commands equal single-target configuration and preserve existing orders', () => {
  const player = createGame(1063);
  const existing = executeAction(player, 'extraction.configure', { site: 'surface', x: 17, y: 14, mode: 'count', count: 1, priority: 1 });
  assert.equal(existing.ok, true); assert.equal(executeAction(player, 'extraction.enable', { order: existing.order, enabled: false }).ok, true);
  const original = serialize(player), agent = deserialize(original), manual = deserialize(original), stock = totalResources(player);
  startRecording(player); startRecording(agent);
  const binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.ok(actionCatalog(player).some(a => a.id === 'extraction.area'));
  const first = binding.configureExtractionArea(player, area.site, area.from, area.to, area.mode, area.count, area.priority, area.z, area.kind);
  const second = api.act('extraction.area', { ...area, from: area.to, to: area.from });
  assert.equal(first.ok, true, first.message); assert.equal(second.ok, true, second.message);
  assert.equal(first.created.length, 3); assert.deepEqual(first.kept, [existing.order]); assert.deepEqual(first.created, second.created);
  for (const [x, y] of [[18, 14], [17, 15], [18, 15]]) {
    assert.equal(executeAction(manual, 'extraction.configure', { site: 'surface', x, y, mode: 'count', count: 2, priority: 5, z: 0 }).ok, true);
  }
  assert.equal(digest(player), digest(agent)); assert.equal(digest(player), digest(manual)); assert.deepEqual(totalResources(player), stock);
  assert.equal(player.jobs.length, 0); assert.equal(player.extractionOrders.orders[0].enabled, false);
  const before = digest(player);
  for (const args of [
    { ...area, from: { ...area.from, z: 0 } }, { ...area, to: { x: 18 } },
    { ...area, priority: 2 }, { ...area, kind: 'fuel' }, { ...area, mode: 'exhaust' },
    { ...area, extra: true }, { ...area, from: { x: 17.5, y: 14 } }, { ...area, z: 99 }
  ]) {
    assert.equal(executeAction(player, 'extraction.area', args).ok, false);
    assert.equal(digest(player), before);
  }
  assert.equal(rows(player).find(r => r.action).action.source, 'player');
  assert.equal(rows(agent).find(r => r.action).action.source, 'agent');
  assert.ok(rows(player).some(r => r.result?.ok === false));
});

test('area extraction records one batch event and replays through native scheduling without recording effects', () => {
  const s = createGame(1063), initial = serialize(s), unrecorded = deserialize(initial), actions = [];
  startRecording(s, { maxRecords: 4000, maxBytes: 32_000_000 });
  const act = (id, args) => {
    actions.push([id, args]); const result = executeAction(s, id, args, 'agent');
    assert.equal(result.ok, true, result.message); assert.equal(executeAction(unrecorded, id, args, 'agent').ok, true);
    assert.equal(digest(s), digest(unrecorded)); return result;
  };
  const result = act('extraction.area', { site: area.site, from: area.from, to: area.to, kind: 'ice' });
  assert.equal(result.created.length, 4); assert.equal(result.totalBatches, 8);
  const iceBefore = totalResources(s).ice;
  act('simulation.step', { ticks: 1 });
  const view = observe(s); assert.equal(view.schemaVersion, TELEMETRY_VERSION); assert.equal(s.version, VERSION);
  assert.equal(s.extractionOrders.orders.length, 4); assert.equal(Object.hasOwn(s, 'extractionAreas'), false);
  for (const record of s.extractionOrders.orders) {
    const job = s.jobs.find(j => j.id === record.jobId); assert.ok(job); assert.equal(job.kind, 'mine');
    assert.equal(job.site, record.site); assert.equal(job.x, record.x); assert.equal(job.y, record.y); assert.equal(job.z, record.z);
    assert.deepEqual(job.cost, {}); assert.deepEqual(job.materials, {}); assert.deepEqual(job.sources, []);
    assert.equal(record.completed, 0); assert.equal(record.remaining, 2);
    assert.equal(view.entities[tileEntityId(record.site, record.x, record.y, record.z)].derived.extractionOrder, record.id);
  }
  assert.equal(totalResources(s).ice, iceBefore);
  assert.equal(serialize(deserialize(serialize(s))), serialize(s));
  const trace = rows(s), events = trace.flatMap(r => r.event ? [r.event] : []), batches = events.filter(e => e.id === 'extraction.area.configured');
  assert.equal(trace.at(-1).reason, null); assert.equal(batches.length, 1);
  assert.equal(batches[0].site, 'site:surface'); assert.deepEqual(batches[0].created, result.created);
  assert.equal(batches[0].totalBatches, 8); assert.deepEqual(batches[0].from, area.from); assert.deepEqual(batches[0].to, area.to);
  assert.equal(events.filter(e => e.id === 'extraction.order.configured').length, 4);
  assert.ok(trace.flatMap(r => r.changes || []).some(c => c.system === 'extraction_orders'));
  const rebuilt = structuredClone(trace[0].observation), replay = deserialize(initial);
  for (const row of trace.slice(1, -1)) for (const change of row.changes || []) patch(rebuilt, change);
  for (const [id, args] of actions) assert.equal(executeAction(replay, id, args, 'agent').ok, true);
  assert.ok(isDeepStrictEqual(rebuilt.entities, observe(s).entities)); assert.equal(digest(replay), digest(s));
});
