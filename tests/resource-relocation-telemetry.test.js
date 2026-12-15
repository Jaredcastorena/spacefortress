import test from 'node:test';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { actionCatalog, controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { TELEMETRY_VERSION, observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';
import { totalResources } from '../src/inventory.js';
import { fetchMaterials, deliverMaterials } from '../src/construction.js';
import { completeResourceRelocation } from '../src/resource-relocation.js';
import { positionOf, tileEntityId } from '../src/spatial.js';
import { crewPathToPosition } from '../src/navigation.js';

const args = { site: 'surface', source: { x: 8, y: 10, kind: 'stock' }, resource: 'alloy', amount: 2.5, x: 10, y: 11 };
const hash = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
const digest = s => hash(serialize(s));
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
function apply(observation, change) {
  if (!change.path.length) { if (change.op === 'remove') delete observation.entities[change.entity]; else observation.entities[change.entity] = structuredClone(change.value); return; }
  let target = observation.entities[change.entity];
  for (const part of change.path.slice(0, -1)) target = target[part];
  const key = change.path.at(-1); if (change.op === 'remove') delete target[key]; else target[key] = structuredClone(change.value);
}
test('bulk relocation player and agent actions share strict schemas and physical custody', () => {
  const player = createGame(1041), agent = createGame(1041), before = totalResources(player); startRecording(player); startRecording(agent);
  const binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.ok(actionCatalog(player).some(action => action.id === 'resource.relocate')); assert.ok(actionCatalog(player).some(action => action.id === 'pile.hold'));
  const result = binding.orderResourceRelocation(player, args.site, args.source, args.resource, args.amount, args.x, args.y);
  const other = api.act('resource.relocate', args); assert.equal(result.ok, true, result.message); assert.equal(other.ok, true, other.message); assert.equal(result.job, other.job);
  assert.equal(digest(player), digest(agent)); assert.deepEqual(totalResources(player), before);
  const serialized = serialize(player);
  for (const bad of [{ ...args, amount: 0 }, { ...args, amount: Infinity }, { ...args, resource: 'tools' }, { ...args, source: { ...args.source, kind: 'input' } }, { ...args, source: { ...args.source, fake: 1 } }, { ...args, z: .5 }]) {
    assert.equal(executeAction(player, 'resource.relocate', bad).ok, false); assert.equal(digest(player), hash(serialized));
  }
  assert.equal(binding.setJobPriority(player, result.job, 5).ok, true); assert.equal(api.act('job.priority', { job: other.job, priority: 5 }).ok, true);
  assert.equal(binding.cancelJob(player, result.job).ok, true); assert.equal(api.act('job.cancel', { job: other.job }).ok, true);
  assert.equal(binding.setPileHold(player, args.site, 10, 11, 'food', true).ok, true); assert.equal(api.act('pile.hold', { site: args.site, x: 10, y: 11, resource: 'food', enabled: true }).ok, true);
  assert.equal(digest(player), digest(agent)); assert.deepEqual(totalResources(player), before);
  assert.equal(rows(player).find(row => row.action).action.source, 'player'); assert.equal(rows(agent).find(row => row.action).action.source, 'agent');
  assert.ok(rows(player).some(row => row.result?.ok === false));
});
test('bulk relocation observations detach and action changes reconstruct and replay without RNG changes', () => {
  const s = createGame(5198), initial = serialize(s), unrecorded = deserialize(initial), initialRng = s.rng; startRecording(s);
  const actions = [['resource.relocate', args], ['pile.hold', { site: 'surface', x: 10, y: 11, resource: 'alloy', enabled: true }]];
  for (const [id, values] of actions) { assert.equal(executeAction(s, id, values).ok, true); assert.equal(executeAction(unrecorded, id, values).ok, true); }
  const job = s.jobs.find(job => job.kind === 'relocateResource'), tile = tileEntityId('surface', 10, 11, 0), before = serialize(s), view = observe(s);
  assert.equal(view.schemaVersion, TELEMETRY_VERSION); assert.ok(view.schemaVersion >= 37); assert.equal(view.entities[job.id].derived.resourceRelocation.reserved, 2.5); assert.deepEqual(view.entities[tile].derived.pileHolds.resources, ['alloy']);
  view.entities[job.id].derived.resourceRelocation.sources[0].amount = -1; view.entities[tile].derived.pileHolds.resources.length = 0;
  assert.equal(digest(s), hash(before)); assert.equal(digest(unrecorded), hash(before)); assert.equal(s.rng, initialRng);
  stopRecording(s); const trace = rows(s), reconstructed = structuredClone(trace[0].observation), replay = deserialize(initial);
  for (const row of trace.slice(1, -1)) { for (const change of row.changes || []) apply(reconstructed, change); if (row.kind === 'action.requested') assert.equal(executeAction(replay, row.action.id, row.action.args).ok, true); }
  assert.ok(isDeepStrictEqual(reconstructed.entities, observe(s).entities)); assert.equal(digest(replay), digest(s));
  const systems = trace.flatMap(row => row.changes || []).map(change => change.system); assert.ok(systems.includes('resource_relocation')); assert.ok(systems.includes('pile_withdrawal_holds'));
});
test('bulk native material functions emit distinct physical ownership transitions before completion', () => {
  const s = createGame(), site = s.sites.surface, c = s.crew[0], source = at(site, 8, 10), dest = at(site, 10, 11); startRecording(s);
  const result = executeAction(s, 'resource.relocate', args); assert.equal(result.ok, true); const job = s.jobs.find(j => j.id === result.job), path = (current, from, goals) => crewPathToPosition(s, current, from, goals);
  Object.assign(c, positionOf(source)); c.job = job.id; job.worker = c.id; fetchMaterials(s, c, job, site, path);
  Object.assign(c, positionOf(dest)); deliverMaterials(s, c, site, path); assert.equal(completeResourceRelocation(s, c, job).ok, true);
  const events = rows(s).flatMap(row => row.event ? [row.event] : []);
  for (const id of ['ordered', 'picked_up', 'staged', 'completed']) { const event = events.find(event => event.id === `resource.relocation.${id}`); assert.ok(event, id); assert.equal(event.resource, 'alloy'); assert.ok(event.from && event.to); }
  const done = events.find(event => event.id === 'resource.relocation.completed'); assert.equal(done.delivered, 2.5); assert.equal(done.lost, 0);
  assert.ok(events.findIndex(event => event.id === 'pile.hold.changed') < events.indexOf(done)); assert.equal(dest.drop.alloy, 2.5);
});
