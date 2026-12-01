import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { at, deserialize, serialize } from '../src/simulation.js';
import { add, extract, totalResources, syncResources } from '../src/inventory.js';
import { itemOwners } from '../src/item-lots.js';
import { actionCatalog, controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';

const raw = gunzipSync(readFileSync(new URL('./fixtures/item-reclamation-schema101.json.gz', import.meta.url))).toString();
const target = { site: 'surface', x: 11, y: 10, z: 0 }, args = { item: 'item-1', ...target };
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const machine = s => at(s.sites.surface, 11, 10).machine;
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const owner = s => itemOwners(s).find(o => o.inventory._items?.some(i => i.id === args.item));
function fixture() {
  const s = deserialize(raw), job = s.jobs.find(j => j.kind === 'relocateItem');
  assert.ok(job, 'genuine101 boundary retains the carried relocation');
  assert.equal(executeAction(s, 'job.cancel', { job: job.id }).ok, true);
  // Synthetic zero-tick arrangement for shared-action checks only. This transfer
  // is not native hauling evidence; the integration test owns that acceptance.
  const c = s.crew.find(c => c.carry?._items?.some(i => i.id === args.item));
  assert.ok(c);
  add(at(s.sites.surface, 8, 10).stock, extract(c.carry, { tools: 1, _items: [{ id: args.item }] }));
  c.carry = null; c.delivery = null; syncResources(s);
  return deserialize(serialize(s));
}

test('player and agent exact reclamation share selection, holds and safe cancellation without moving stock', () => {
  const player = fixture(), agent = fixture(), physical = totalResources(player);
  const originalItem = structuredClone(owner(player).inventory._items.find(i => i.id === args.item));
  const originalOwner = structuredClone(owner(player).location);
  startRecording(player); startRecording(agent);
  const bindings = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.ok(actionCatalog(player).some(a => a.id === 'item.reclaim'));
  assert.equal(bindings.setItemHold(player, args.item, true).ok, true);
  assert.equal(api.act('item.hold', { item: args.item, enabled: true }).ok, true);
  const held = digest(player);
  assert.equal(bindings.orderItemReclamation(player, args.item, target.site, target.x, target.y, target.z).ok, false);
  assert.equal(api.act('item.reclaim', args).ok, false);
  assert.equal(digest(player), held); assert.equal(digest(agent), held);
  assert.equal(bindings.setItemHold(player, args.item, false).ok, true);
  assert.equal(api.act('item.hold', { item: args.item, enabled: false }).ok, true);
  const selected = bindings.orderItemReclamation(player, args.item, target.site, target.x, target.y, target.z);
  assert.equal(selected.ok, true, selected.message);
  assert.deepEqual(api.act('item.reclaim', args), selected);
  assert.equal(digest(player), digest(agent));
  assert.equal(machine(player).reclaimItem, args.item);
  assert.equal(machine(player).recipeId, 'reclaim_alloy_tool');
  assert.equal(machine(player).order.mode, 'batches'); assert.equal(machine(player).order.remaining, 1);
  assert.deepEqual(owner(player).location, originalOwner, 'selection is demand, not a physical reservation');
  assert.deepEqual(totalResources(player), physical);
  assert.equal(bindings.cancelItemReclamation(player, target.site, target.x, target.y, target.z).ok, true);
  assert.equal(api.act('production.reclaim_cancel', target).ok, true);
  assert.equal(digest(player), digest(agent));
  assert.equal(Object.hasOwn(machine(player), 'reclaimItem'), false);
  assert.equal(machine(player).order.remaining, 0);
  assert.deepEqual(owner(player).inventory._items.find(i => i.id === args.item), originalItem);
  assert.deepEqual(totalResources(player), physical);
  assert.equal(rows(player).find(r => r.action).action.source, 'player');
  assert.equal(rows(agent).find(r => r.action).action.source, 'agent');
  assert.equal(digest(deserialize(serialize(player))), digest(player));
});

test('exact reclamation exposes detached actual-owner status and reconstructs and replays rejected and accepted commands', () => {
  const s = fixture(), initial = serialize(s); startRecording(s);
  const before = digest(s);
  for (const invalid of [{ ...args, item: 'item-9999' }, { ...args, z: 0.5 }, { ...args, site: 'missing' }, { ...args, x: -1 }]) {
    assert.equal(executeAction(s, 'item.reclaim', invalid).ok, false); assert.equal(digest(s), before);
  }
  const selected = executeAction(s, 'item.reclaim', args); assert.equal(selected.ok, true, selected.message);
  const status = observe(s).entities['tile:surface:11:10'].derived.itemReclamation;
  assert.equal(status.item, args.item); assert.equal(status.pending, true); assert.equal(status.stage, 'waiting');
  assert.deepEqual(status.owner, owner(s).location);
  const current = digest(s); status.owner.slot = 'fake'; assert.equal(digest(s), current);
  assert.equal(executeAction(s, 'production.reclaim_cancel', target).ok, true);
  const trace = rows(s), reconstructed = structuredClone(trace[0].observation), replay = deserialize(initial);
  assert.equal(trace.filter(r => r.event?.id === 'production.reclamation.selected').length, 1);
  assert.equal(trace.filter(r => r.event?.id === 'production.reclamation.cancelled').length, 1);
  assert.ok(trace.some(r => r.changes?.some(change => change.system === 'item_reclamation')));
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
  assert.ok(isDeepStrictEqual(reconstructed, observe(s)), 'all observations reconstruct');
  assert.equal(index, results.length); assert.equal(digest(replay), digest(s));
});
