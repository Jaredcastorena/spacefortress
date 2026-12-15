import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { actionCatalog, controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { totalResources } from '../src/inventory.js';
import { tileEntityId } from '../src/spatial.js';
import { VERSION } from '../src/data.js';

const args = { site: 'surface', x: 12, y: 13, building: 'floor', z: 0, material: 'alloy', priority: 5 };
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

test('construction plans share player and agent admission, reject invalid requests atomically and keep observations detached', () => {
  const player = createGame(1091), agent = deserialize(serialize(player)), beforeStock = totalResources(player);
  startRecording(player); startRecording(agent);
  const binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.ok(actionCatalog(player).some(a => a.id === 'construction.plan'));
  const a = binding.createConstructionPlan(player, args.site, args.x, args.y, args.building, args.z, args.material, args.priority);
  const b = api.act('construction.plan', args);
  assert.equal(a.ok, true, a.message); assert.equal(b.ok, true, b.message); assert.equal(digest(player), digest(agent));
  assert.deepEqual(totalResources(player), beforeStock); assert.equal(player.jobs.length, 0);
  const id = a.plan.id, view = observe(player), frozen = digest(player);
  assert.equal(view.schemaVersion, TELEMETRY_VERSION); assert.equal(player.version, VERSION);
  assert.equal(view.entities[id].type, 'construction_plan'); assert.equal(view.entities[id].derived.state, 'ready');
  assert.equal(view.entities[tileEntityId('surface', 12, 13, 0)].derived.constructionPlan, id);
  view.entities[id].building = 'battery'; view.entities[id].derived.cost.alloy = 999;
  assert.equal(digest(player), frozen);
  for (const bad of [{ ...args, priority: 2 }, { ...args, building: 'unknown' }, { ...args, z: 99 }, { ...args, x: 1.5 }, { ...args, extra: true }, { ...args, x: 13, building: 'solar', material: 'alloy' }]) {
    assert.equal(executeAction(player, 'construction.plan', bad).ok, false); assert.equal(digest(player), frozen);
  }
  for (const [action, payload] of [['construction.plan.enable', { plan: id, enabled: false }], ['construction.plan.remove', { plan: id }]]) {
    assert.equal(executeAction(player, action, payload, 'player').ok, true); assert.equal(api.act(action, payload).ok, true); assert.equal(digest(player), digest(agent));
  }
  assert.equal(rows(player).find(r => r.action).action.source, 'player'); assert.equal(rows(agent).find(r => r.action).action.source, 'agent');
  assert.ok(rows(player).some(r => r.result?.ok === false)); assert.deepEqual(totalResources(player), beforeStock);
});

test('construction plan handoff records actual native ownership and replay without respawning cancelled work', () => {
  const s = createGame(1091), initial = serialize(s), plain = deserialize(initial), trace = [];
  startRecording(s, { maxRecords: 4000, maxBytes: 32_000_000 });
  const act = (id, input) => {
    trace.push([id, input]); const result = executeAction(s, id, input, 'agent');
    assert.equal(result.ok, true, result.message); assert.equal(executeAction(plain, id, input, 'agent').ok, true); assert.equal(digest(s), digest(plain)); return result;
  };
  const plan = act('construction.plan', args).plan;
  act('construction.plan.enable', { plan: plan.id, enabled: false });
  act('simulation.step', { ticks: 1 }); assert.equal(s.constructionPlans.plans.length, 1); assert.equal(s.jobs.some(j => j.kind === 'build'), false);
  act('construction.plan.enable', { plan: plan.id, enabled: true });
  act('simulation.step', { ticks: 1 });
  const job = s.jobs.find(j => j.kind === 'build' && j.x === args.x && j.y === args.y && j.z === args.z);
  assert.ok(job); assert.deepEqual(job.cost, { alloy: 1 }); assert.equal(job.priority, 5); assert.equal(s.constructionPlans.plans.length, 0);
  act('job.cancel', { job: job.id }); act('simulation.step', { ticks: 1 });
  assert.equal(s.jobs.some(j => j.kind === 'build' && j.x === args.x && j.y === args.y && j.z === args.z), false);
  const data = rows(s), events = data.flatMap(r => r.event ? [r.event] : []), handoffs = events.filter(e => e.id === 'construction.plan.started');
  assert.equal(data.at(-1).reason, null); assert.equal(handoffs.length, 1); assert.equal(handoffs[0].job, job.id);
  assert.equal(handoffs[0].target, tileEntityId('surface', args.x, args.y, args.z));
  assert.ok(events.some(e => e.id === 'construction.plan.created')); assert.ok(events.some(e => e.id === 'construction.plan.enabled'));
  assert.ok(data.flatMap(r => r.changes || []).some(c => c.system === 'construction_plans'));
  const reconstructed = structuredClone(data[0].observation), replay = deserialize(initial);
  for (const row of data.slice(1, -1)) for (const change of row.changes || []) patch(reconstructed, change);
  for (const [id, input] of trace) assert.equal(executeAction(replay, id, input, 'agent').ok, true);
  assert.ok(isDeepStrictEqual(reconstructed.entities, observe(s).entities)); assert.equal(digest(replay), digest(s));
});
