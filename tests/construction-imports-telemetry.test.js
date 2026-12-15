import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { constructionPlacement } from '../src/construction-placement.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';
import { totalResources } from '../src/inventory.js';

const request = { site: 'wreck', crewIds: ['crew-2', 'crew-4'], targets: {}, homeReserve: {}, interval: 1, enabled: false, includeConstruction: true };
const hash = state => createHash('sha256').update(serialize(state)).digest('hex');
const rows = state => exportRecording(state).trim().split('\n').map(JSON.parse);
function floorRequest(state) {
  const tile = state.sites.wreck.tiles.find(t => (t.z ?? 0) === 0 && constructionPlacement(state, 'wreck', t.x, t.y, 'floor', 0, 'alloy').ok);
  assert.ok(tile, 'original remote site has a legal pending floor target');
  return { site: 'wreck', x: tile.x, y: tile.y, z: 0, building: 'floor', material: 'alloy' };
}
function patch(view, change) {
  if (!change.path.length) {
    if (change.op === 'remove') delete view.entities[change.entity];
    else view.entities[change.entity] = structuredClone(change.value);
    return;
  }
  let owner = view.entities[change.entity];
  for (const part of change.path.slice(0, -1)) owner = owner[part];
  const key = change.path.at(-1);
  if (change.op === 'remove') delete owner[key];
  else owner[key] = structuredClone(change.value);
}

test('construction imports share empty-reserve player and agent controls with detached finite targets', () => {
  const player = createGame(1121);
  const planned = executeAction(player, 'construction.plan', floorRequest(player));
  assert.equal(planned.ok, true, planned.message);
  const agent = deserialize(serialize(player)), before = totalResources(player);
  const bindings = controlBindings(() => player), api = createAgentInterface(() => agent);
  const a = bindings.configureSupplyPolicy(player, request.site, request.crewIds, request.targets, request.homeReserve, request.interval, request.enabled, request.includeConstruction);
  const b = api.act('supply.policy.configure', request);
  assert.equal(a.ok, true, a.message); assert.equal(b.ok, true, b.message);
  assert.equal(hash(player), hash(agent)); assert.deepEqual(totalResources(player), before);
  assert.equal(player.supplyPolicies.orders[0].includeConstruction, true);
  const saved = hash(player), policy = observe(player).entities.colony.derived.supplyPolicies[0];
  assert.deepEqual(policy.targets, {}); assert.equal(policy.preview.targets.alloy, 1);
  assert.deepEqual(policy.preview.construction.demand, { alloy: 1, components: 0 });
  assert.deepEqual(policy.preview.construction.plans, [planned.plan.id]);
  policy.preview.targets.alloy = 100; policy.preview.construction.plans.length = 0;
  assert.equal(observe(player).entities.colony.derived.supplyPolicies[0].preview.targets.alloy, 1);
  assert.equal(hash(player), saved);
  const refused = executeAction(player, 'supply.policy.configure', { ...request, includeConstruction: false });
  assert.equal(refused.ok, false); assert.equal(hash(player), saved);
  assert.equal(executeAction(player, 'supply.policy.configure', { ...request, targets: { alloy: 2 }, includeConstruction: false }).ok, true);
  assert.equal(Object.hasOwn(player.supplyPolicies.orders[0], 'includeConstruction'), false);
});

test('construction import decisions remain labeled and replayable across plan and future-policy edits', () => {
  const state = createGame(1121), initial = serialize(state), plain = deserialize(initial), trace = [];
  startRecording(state, { maxRecords: 5000, maxBytes: 40_000_000 });
  const act = (id, args, accepted = true) => {
    trace.push([id, args]);
    const result = executeAction(state, id, args, 'agent');
    assert.equal(result.ok, accepted, result.message);
    assert.equal(executeAction(plain, id, args, 'agent').ok, accepted);
    assert.equal(hash(state), hash(plain));
    return result;
  };
  const planned = act('construction.plan', floorRequest(state));
  act('supply.policy.configure', { ...request, enabled: true });
  act('simulation.step', { ticks: 1 });
  act('construction.plan.enable', { plan: planned.plan.id, enabled: false });
  act('supply.policy.configure', { ...request, targets: { alloy: 4 }, includeConstruction: false });
  act('supply.policy.configure', { ...request, includeConstruction: false }, false);
  const data = rows(state), events = data.flatMap(row => row.event ? [row.event] : []);
  const checked = events.find(event => event.id === 'supply.policy.checked');
  assert.ok(checked); assert.equal(checked.targets.alloy, 1);
  assert.deepEqual(checked.construction.demand, { alloy: 1, components: 0 });
  assert.deepEqual(checked.construction.plans, [planned.plan.id]);
  const configured = events.filter(event => event.id === 'supply.policy.configured');
  assert.equal(configured.length, 2); assert.equal(configured[0].next.includeConstruction, true);
  assert.equal(Object.hasOwn(configured[1].next, 'includeConstruction'), false);
  assert.ok(data.some(row => row.kind === 'action.result' && row.result?.ok === false));
  assert.equal(data.at(-1).reason, null);
  const rebuilt = structuredClone(data[0].observation), replay = deserialize(initial);
  for (const row of data.slice(1, -1)) for (const change of row.changes || []) patch(rebuilt, change);
  for (const [id, args] of trace) executeAction(replay, id, args, 'agent');
  assert.ok(isDeepStrictEqual(rebuilt.entities, observe(state).entities));
  assert.equal(hash(replay), hash(state));
});
