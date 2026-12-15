import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';
import { tileEntityId } from '../src/spatial.js';
import { totalResources } from '../src/inventory.js';

const order = { site: 'surface', x: 13, y: 10, z: 0, mode: 'construction', limit: 0 };
const plan = { site: 'surface', x: 12, y: 13, z: 0, building: 'battery', foundation: 'alloy' };
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);

function patch(view, change) {
  if (!change.path.length) {
    if (change.op === 'remove') delete view.entities[change.entity];
    else view.entities[change.entity] = structuredClone(change.value);
    return;
  }
  let owner = view.entities[change.entity];
  for (const key of change.path.slice(0, -1)) owner = owner[key];
  const key = change.path.at(-1);
  if (change.op === 'remove') delete owner[key];
  else owner[key] = structuredClone(change.value);
}

test('construction production shares player and agent rules with detached site budgets', () => {
  const player = createGame(1111), agent = deserialize(serialize(player));
  for (const state of [player, agent]) assert.equal(executeAction(state, 'construction.plan', plan).ok, true);
  const before = totalResources(player), binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  const a = binding.setProductionOrder(player, order.site, order.x, order.y, order.mode, order.limit, order.z);
  const b = api.act('production.order', order);
  assert.equal(a.ok, true, a.message); assert.equal(b.ok, true, b.message);
  assert.equal(digest(player), digest(agent)); assert.deepEqual(totalResources(player), before);
  const saved = digest(player), id = tileEntityId('surface', 13, 10, 0);
  const demand = observe(player).entities[id].derived.production.constructionDemand;
  assert.deepEqual(demand.demand, { alloy: 5, components: 1 });
  assert.equal(demand.plans.length, 2); assert.deepEqual(demand.missing, { alloy: 0, components: 0 });
  demand.demand.alloy = 999; demand.plans.length = 0;
  assert.equal(observe(player).entities[id].derived.production.constructionDemand.demand.alloy, 5);
  assert.equal(digest(player), saved);
  const other = player.sites.surface.tiles.find(t => t.machine && !['refinery', 'fabricator'].includes(t.building));
  assert.ok(other);
  const refused = executeAction(player, 'production.order', { ...order, x: other.x, y: other.y, z: other.z ?? 0 });
  assert.equal(refused.ok, false); assert.equal(digest(player), saved);
});

test('construction production records mode transitions and reconstructs changing plan demand', () => {
  const s = createGame(1111), initial = serialize(s), plain = deserialize(initial), trace = [];
  startRecording(s, { maxRecords: 5000, maxBytes: 40_000_000 });
  const act = (id, args, accepted = true) => {
    trace.push([id, args]);
    const result = executeAction(s, id, args, 'agent');
    assert.equal(result.ok, accepted, result.message);
    assert.equal(executeAction(plain, id, args, 'agent').ok, accepted);
    assert.equal(digest(s), digest(plain));
    return result;
  };
  act('production.order', order);
  const planned = act('construction.plan', plan);
  act('construction.plan.enable', { plan: planned.plan.id, enabled: false });
  act('simulation.step', { ticks: 1 });
  const id = tileEntityId('surface', 13, 10, 0);
  assert.deepEqual(observe(s).entities[id].derived.production.constructionDemand.demand, { alloy: 0, components: 0 });
  act('production.order', { ...order, mode: 'continuous' });
  act('production.order', { ...order, mode: 'unknown' }, false);
  const data = rows(s), events = data.flatMap(row => row.event ? [row.event] : []);
  const configured = events.filter(event => event.id === 'production.order.configured');
  assert.equal(configured.length, 2);
  assert.equal(configured[0].before.mode, 'continuous'); assert.equal(configured[0].after.mode, 'construction');
  assert.equal(configured[1].before.mode, 'construction'); assert.equal(configured[1].after.mode, 'continuous');
  assert.ok(data.some(row => row.kind === 'action.result' && row.result?.ok === false));
  assert.equal(data.at(-1).reason, null);
  const rebuilt = structuredClone(data[0].observation), replay = deserialize(initial);
  for (const row of data.slice(1, -1)) for (const change of row.changes || []) patch(rebuilt, change);
  for (const [id, args] of trace) executeAction(replay, id, args, 'agent');
  assert.ok(isDeepStrictEqual(rebuilt.entities, observe(s).entities));
  assert.equal(digest(replay), digest(s));
});
