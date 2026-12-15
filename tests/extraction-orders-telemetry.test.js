import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { actionCatalog, controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { totalResources } from '../src/inventory.js';
import { tileEntityId } from '../src/spatial.js';

const target = { site: 'surface', x: 17, y: 14, z: 0 };
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const records = s => exportRecording(s).trim().split('\n').map(JSON.parse);
function apply(observation, change) {
  if (!change.path.length) {
    if (change.op === 'remove') delete observation.entities[change.entity];
    else observation.entities[change.entity] = structuredClone(change.value);
    return;
  }
  let owner = observation.entities[change.entity];
  for (const part of change.path.slice(0, -1)) owner = owner[part];
  const key = change.path.at(-1);
  if (change.op === 'remove') delete owner[key]; else owner[key] = structuredClone(change.value);
}

test('repeat extraction player and agent controls share strict arguments and allocate no stock', () => {
  const player = createGame(1063), agent = createGame(1063), stock = totalResources(player);
  const beforeView = digest(player); observe(player);
  assert.equal(digest(player), beforeView); assert.equal(Object.hasOwn(player, 'extractionOrders'), false);
  startRecording(player); startRecording(agent);
  const bindings = controlBindings(() => player), api = createAgentInterface(() => agent);
  for (const id of ['extraction.configure', 'extraction.enable', 'extraction.remove']) assert.ok(actionCatalog(player).some(a => a.id === id), id);
  const first = bindings.configureExtractionOrder(player, target.site, target.x, target.y, 'count', 2, 5, target.z);
  const second = api.act('extraction.configure', { ...target, mode: 'count', count: 2, priority: 5 });
  assert.equal(first.ok, true, first.message); assert.equal(second.ok, true, second.message);
  assert.equal(first.order, second.order); assert.equal(digest(player), digest(agent));
  assert.deepEqual(totalResources(player), stock); assert.equal(player.jobs.length, 0);
  const validState = digest(player);
  for (const args of [
    { ...target, mode: 'count', count: 0 }, { ...target, mode: 'count', count: 1.5 },
    { ...target, mode: 'count', count: 2, priority: 2 }, { ...target, mode: 'exhaust', count: 2 },
    { ...target, mode: 'exhaust', fake: true }, { ...target, mode: 'count', count: 2, z: .5 }
  ]) {
    assert.equal(executeAction(player, 'extraction.configure', args).ok, false);
    assert.equal(digest(player), validState);
  }
  assert.equal(bindings.setExtractionOrderEnabled(player, first.order, false).ok, true);
  assert.equal(api.act('extraction.enable', { order: second.order, enabled: false }).ok, true);
  assert.equal(bindings.removeExtractionOrder(player, first.order).ok, true);
  assert.equal(api.act('extraction.remove', { order: second.order }).ok, true);
  assert.equal(digest(player), digest(agent)); assert.deepEqual(totalResources(player), stock);
  assert.equal(records(player).find(r => r.action).action.source, 'player');
  assert.equal(records(agent).find(r => r.action).action.source, 'agent');
  assert.ok(records(player).some(r => r.result?.ok === false));
});

test('repeat extraction entities and native job links reconstruct and replay without recording effects', () => {
  const s = createGame(1063), initial = serialize(s), unrecorded = deserialize(initial);
  startRecording(s, { maxRecords: 2000, maxBytes: 32_000_000 });
  const actions = [];
  const act = (id, args) => {
    actions.push([id, args]); const result = executeAction(s, id, args, 'agent');
    assert.equal(result.ok, true, result.message); assert.equal(executeAction(unrecorded, id, args, 'agent').ok, true);
    assert.equal(digest(s), digest(unrecorded)); return result;
  };
  const result = act('extraction.configure', { ...target, mode: 'count', count: 2 });
  act('simulation.step', { ticks: 1 });
  const record = s.extractionOrders.orders[0], job = s.jobs.find(j => j.id === record.jobId), before = digest(s), view = observe(s);
  assert.ok(job); assert.equal(view.schemaVersion, TELEMETRY_VERSION); assert.ok(view.schemaVersion >= 41);
  assert.equal(view.entities[result.order].type, 'extraction_order');
  assert.deepEqual(view.entities.colony.extractionOrders.orderIds, [result.order]);
  assert.equal(Object.hasOwn(view.entities.colony.extractionOrders, 'orders'), false);
  assert.equal(view.entities[job.id].derived.extractionOrder, result.order);
  assert.equal(view.entities[tileEntityId(target.site, target.x, target.y, target.z)].derived.extractionOrder, result.order);
  view.entities[result.order].remaining = 999; view.entities.colony.extractionOrders.orderIds.length = 0;
  assert.equal(digest(s), before);
  act('job.cancel', { job: job.id }); assert.equal(record.enabled, false); assert.equal(record.remaining, 2);
  act('extraction.remove', { order: record.id });
  assert.equal(serialize(deserialize(serialize(s))), serialize(s));
  const rows = records(s), reconstructed = structuredClone(rows[0].observation), replay = deserialize(initial);
  assert.equal(rows.at(-1).reason, null);
  for (const row of rows.slice(1, -1)) for (const change of row.changes || []) apply(reconstructed, change);
  for (const [id, args] of actions) assert.equal(executeAction(replay, id, args, 'agent').ok, true);
  assert.ok(isDeepStrictEqual(reconstructed.entities, observe(s).entities)); assert.equal(digest(replay), digest(s));
  assert.ok(rows.flatMap(r => r.changes || []).some(c => c.system === 'extraction_orders'));
  const events = rows.flatMap(r => r.event ? [r.event] : []);
  for (const suffix of ['configured', 'scheduled', 'cancelled', 'removed']) {
    assert.ok(events.some(e => e.id === `extraction.order.${suffix}` && e.entity === record.id), suffix);
  }
});
