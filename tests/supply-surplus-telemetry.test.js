import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize, at } from '../src/simulation.js';
import { executeAction, controlBindings, createAgentInterface, actionCatalog } from '../src/controls.js';
import { observe, startRecording, exportRecording, systemFor } from '../src/telemetry.js';
import { extract, add, syncResources, totalResources } from '../src/inventory.js';
import { dockAt } from '../src/expedition.js';

const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
function fixture() {
  const s = createGame(74219, { regionSchema: 2 }), home = at(s.sites.surface, 8, 10), before = totalResources(s);
  const parcel = extract(home.stock, { alloy: 5 }); assert.ok(parcel);
  // Supplied remote-stock boundary: move finite existing goods once, without
  // claiming that a preceding expedition delivered them.
  add(dockAt(s.sites.wreck).imports, parcel); syncResources(s); assert.deepEqual(totalResources(s), before);
  return s;
}
const request = s => ({ site: 'wreck', crewIds: ['crew-2', 'crew-4'], targets: {}, homeReserve: {}, interval: 60, enabled: true,
  includeConstruction: false, returnPlan: { targets: { alloy: at(s.sites.surface, 8, 10).stock.alloy + 2 }, reserve: { alloy: 2 } } });

test('standing surplus controls and detached observations replay identically for players and agents', () => {
  const player = fixture(), agent = fixture(), silent = fixture(), args = request(player); startRecording(player);
  assert.equal(controlBindings(() => player).configureSupplyPolicy(player, args.site, args.crewIds, args.targets, args.homeReserve, args.interval, args.enabled, args.includeConstruction, args.returnPlan).ok, true);
  assert.equal(createAgentInterface(() => agent).act('supply.policy.configure', args).ok, true);
  assert.equal(executeAction(silent, 'supply.policy.configure', args).ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(hash(player), hash(silent));
  const before = hash(player), status = observe(player).entities.colony.derived.supplyPolicies[0];
  assert.deepEqual(status.preview.returns.manifest, { alloy: 2 }); assert.equal(status.preview.returns.reserve.alloy, 2);
  status.preview.returns.reserve.alloy = 90; status.returnPlan.targets.alloy = 90;
  assert.equal(hash(player), before);
  assert.equal(systemFor('colony', ['supplyPolicies', 'orders']), 'supply_policies');
  assert.ok(actionCatalog().find(action => action.id === 'supply.policy.configure').parameters.properties.returnPlan);
  assert.ok(actionCatalog().find(action => action.id === 'supply.start').parameters.properties.returnReserve);
  for (const s of [player, agent, silent]) assert.equal(executeAction(s, 'simulation.step', { ticks: 1 }).ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(hash(player), hash(silent));
  assert.deepEqual(player.supplyRun.items, {}); assert.equal(player.supplyRun.returnReserve.alloy, 2);
  const records = rows(player), events = records.flatMap(row => row.event ? [row.event] : []);
  assert.deepEqual(events.find(event => event.id === 'supply.policy.configured').next.returnPlan, args.returnPlan);
  assert.equal(events.find(event => event.id === 'supply.started').returnReserve.alloy, 2);
  const replay = deserialize(JSON.stringify(records[0].initialState));
  for (const row of records) if (row.kind === 'action.requested') assert.equal(executeAction(replay, row.action.id, row.action.args).ok, true);
  assert.equal(hash(replay), hash(player)); assert.equal(hash(deserialize(serialize(player))), hash(player));
});

test('invalid return plans and reserve arguments reject atomically with labelled action results', () => {
  const s = fixture(), args = request(s); startRecording(s);
  for (const returnPlan of [null, { targets: {}, reserve: {} }, { targets: { tools: .5 }, reserve: {} }, { targets: { alloy: 1 }, reserve: { alloy: -1 } }, { ...args.returnPlan, extra: true }]) {
    const before = hash(s); assert.equal(executeAction(s, 'supply.policy.configure', { ...args, returnPlan }).ok, false); assert.equal(hash(s), before);
  }
  for (const options of [{ returnReserve: {} }, { returnItems: { alloy: 1 }, returnReserve: { alloy: -1 } }, { returnItems: { alloy: 1 }, returnReserve: { unknown: 1 } }]) {
    const before = hash(s);
    assert.equal(executeAction(s, 'supply.start', { site: 'wreck', crewIds: args.crewIds, items: { alloy: 1 }, ...options }).ok, false);
    assert.equal(hash(s), before);
  }
  assert.equal(rows(s).filter(row => row.kind === 'action.result' && row.result?.ok === false).length, 8);
  assert.equal(s.supplyPolicies, undefined); assert.equal(s.supplyRun, undefined); assert.equal(s.jobs.length, 0);
});

test('editing and removing a standing return plan preserve its active frozen collection and native ownership', () => {
  const s = fixture(), args = request(s);
  assert.equal(executeAction(s, 'supply.policy.configure', args).ok, true);
  assert.equal(executeAction(s, 'simulation.step', { ticks: 1 }).ok, true);
  const run = structuredClone(s.supplyRun), totals = totalResources(s), policy = s.supplyPolicies.orders[0];
  assert.equal(executeAction(s, 'supply.policy.configure', { ...args, returnPlan: { targets: { alloy: 100 }, reserve: { alloy: 99 } } }).ok, true);
  assert.deepEqual(s.supplyRun, run); assert.deepEqual(totalResources(s), totals);
  assert.equal(executeAction(s, 'supply.policy.remove', { policy: policy.id }).ok, true);
  assert.deepEqual(s.supplyRun, run); assert.deepEqual(totalResources(s), totals);
  assert.equal(hash(deserialize(serialize(s))), hash(s));
});
