import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { at, deserialize, serialize } from '../src/simulation.js';
import { itemOwners } from '../src/item-lots.js';
import { totalResources } from '../src/inventory.js';
import { actionCatalog, controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';

const raw = gunzipSync(readFileSync(new URL('./fixtures/item-relocation-schema100.json.gz', import.meta.url))).toString();
const fixture = () => deserialize(raw), target = { site: 'surface', x: 10, y: 11, z: 0 };
const args = { item: 'item-1', ...target }, output = s => at(s.sites.surface, 11, 10).machine.output;
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const owner = s => itemOwners(s).find(o => o.inventory._items?.some(i => i.id === args.item));

test('player and agent relocation reserve the same exact item and share hold, priority and cancellation rules', () => {
  const player = fixture(), agent = fixture(), physical = totalResources(player);
  startRecording(player); startRecording(agent);
  const bindings = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.ok(actionCatalog(player).some(a => a.id === 'item.relocate'));
  const before = serialize(player);
  assert.equal(bindings.orderItemRelocation(player, args.item, target.site, target.x, target.y, target.z).ok, false);
  assert.equal(api.act('item.relocate', args).ok, false);
  assert.equal(serialize(player), before); assert.equal(serialize(agent), before);
  assert.equal(bindings.setItemHold(player, args.item, false).ok, true);
  assert.equal(api.act('item.hold', { item: args.item, enabled: false }).ok, true);
  const expected = structuredClone(output(player)._items[0]);
  const result = bindings.orderItemRelocation(player, args.item, target.site, target.x, target.y, target.z);
  const other = api.act('item.relocate', args);
  assert.equal(result.ok, true, result.message); assert.equal(other.ok, true, other.message);
  assert.equal(result.job, other.job); assert.equal(player.jobs.find(j => j.id === result.job).relocationItem, args.item);
  assert.equal(serialize(player), serialize(agent)); assert.deepEqual(totalResources(player), physical);
  assert.equal(output(player).tools || 0, 0); assert.deepEqual(owner(player).inventory._items, [expected]);
  assert.equal(owner(player).location.entity, result.job);
  assert.equal(owner(player).location.slot, 'sources.0');
  assert.equal(bindings.setJobPriority(player, result.job, 5).ok, true);
  assert.equal(api.act('job.priority', { job: other.job, priority: 5 }).ok, true);
  assert.equal(serialize(player), serialize(agent));
  assert.equal(bindings.cancelJob(player, result.job).ok, true);
  assert.equal(api.act('job.cancel', { job: other.job }).ok, true);
  assert.equal(serialize(player), serialize(agent)); assert.deepEqual(output(player)._items, [expected]);
  assert.equal(Object.hasOwn(expected, 'withdrawalHold'), false, 'cancelling before arrival adds no hold');
  assert.deepEqual(totalResources(player), physical);
  assert.equal(rows(player).find(r => r.action).action.source, 'player');
  assert.equal(rows(agent).find(r => r.action).action.source, 'agent');
  assert.equal(serialize(deserialize(serialize(player))), serialize(player));
});

test('relocation observations are detached, rejected requests are inert, and all records reconstruct and replay', () => {
  const s = fixture(), initial = serialize(s); startRecording(s);
  assert.equal(executeAction(s, 'item.hold', { item: args.item, enabled: false }).ok, true);
  const before = serialize(s);
  for (const invalid of [{ ...args, item: 'item-9999' }, { ...args, z: 0.5 }, { ...args, site: 'missing' }, { ...args, x: -1 }]) {
    assert.equal(executeAction(s, 'item.relocate', invalid).ok, false); assert.equal(serialize(s), before);
  }
  const result = executeAction(s, 'item.relocate', args); assert.equal(result.ok, true, result.message);
  const view = observe(s), status = view.entities[result.job].derived.relocation;
  assert.equal(status.item, args.item); assert.equal(status.stage, 'reserved');
  assert.deepEqual(status.target, target); assert.equal(status.destinationValid, true);
  assert.deepEqual(status.owner, owner(s).location); assert.equal(status.carrier, null);
  const current = serialize(s); status.target.x = 0; status.owner.slot = 'fake';
  assert.equal(serialize(s), current, 'query mutations cannot change job custody');
  assert.equal(executeAction(s, 'job.cancel', { job: result.job }).ok, true);
  const trace = rows(s), reconstructed = structuredClone(trace[0].observation), replay = deserialize(initial);
  assert.equal(trace.filter(r => r.event?.id === 'item.relocation.ordered').length, 1);
  assert.equal(trace.filter(r => r.event?.id === 'item.relocation.cancelled').length, 1);
  const results = trace.filter(r => r.kind === 'action.result').map(r => r.result); let index = 0;
  for (const row of trace.slice(1, -1)) {
    for (const change of row.changes || []) {
      if (!change.path.length) {
        if (change.op === 'remove') delete reconstructed.entities[change.entity];
        else reconstructed.entities[change.entity] = structuredClone(change.value);
        continue;
      }
      let target = reconstructed.entities[change.entity];
      for (const key of change.path.slice(0, -1)) target = target[key];
      if (change.op === 'remove') delete target[change.path.at(-1)]; else target[change.path.at(-1)] = structuredClone(change.value);
    }
    if (row.kind === 'action.requested') assert.deepEqual(executeAction(replay, row.action.id, row.action.args), results[index++]);
  }
  assert.equal(index, results.length); assert.deepEqual(reconstructed, observe(s));
  assert.equal(serialize(replay), serialize(s));
});
