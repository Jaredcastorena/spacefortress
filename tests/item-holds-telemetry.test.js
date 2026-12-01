import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { deserialize, serialize } from '../src/simulation.js';
import { itemOwners } from '../src/item-lots.js';
import { totalResources } from '../src/inventory.js';
import { actionCatalog, controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';

const fixture = name => deserialize(gunzipSync(readFileSync(new URL(`./fixtures/${name}.json.gz`, import.meta.url))).toString());
const carried = () => fixture('item-holds-schema99');
const stored = () => fixture('tool-reclamation-schema98');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const item = s => itemOwners(s).flatMap(owner => owner.inventory._items || []).find(i => i.id === 'item-1');

test('player and agent hold the same exact carried identity without revoking cargo or changing physical totals', () => {
  const player = carried(), agent = carried();
  const carrier = player.crew.find(c => c.carry?._items?.some(i => i.id === 'item-1'));
  assert.ok(carrier, 'genuine previous-schema endpoint carries the actual tool');
  const delivery = structuredClone(carrier.delivery), physical = totalResources(player), next = player.nextItemId;
  startRecording(player); startRecording(agent);
  const bindings = controlBindings(() => player), api = createAgentInterface(() => agent);
  const schema = actionCatalog(player).find(a => a.id === 'item.hold');
  assert.ok(schema); assert.match(JSON.stringify(schema), /entityType.*item/);
  assert.equal(bindings.setItemHold(player, 'item-1', true).ok, true);
  assert.equal(api.act('item.hold', { item: 'item-1', enabled: true }).ok, true);
  assert.equal(serialize(player), serialize(agent));
  assert.deepEqual(carrier.delivery, delivery); assert.deepEqual(totalResources(player), physical);
  assert.equal(player.nextItemId, next); assert.equal(item(player).withdrawalHold, true);
  const view = observe(player), reading = view.entities['item-1'];
  assert.equal(reading.location.entity, carrier.id); assert.equal(reading.location.slot, 'carry');
  assert.deepEqual(reading.derived.pickupHold, { held: true, publicSource: false, blocksPickup: false });
  const before = serialize(player);
  reading.withdrawalHold = false; reading.derived.pickupHold.held = false;
  assert.equal(serialize(player), before, 'observations are detached');
  for (const args of [{ item: 'item-9999', enabled: true }, { item: 'item-1', enabled: 'true' }, { item: 'item-1' }]) {
    assert.equal(executeAction(player, 'item.hold', args).ok, false); assert.equal(serialize(player), before);
  }
  assert.equal(bindings.setItemHold(player, 'item-1', true).ok, true);
  assert.equal(rows(player).filter(r => r.event?.id === 'item.hold.changed').length, 1, 'idempotence emits no transition');
  assert.equal(rows(player).find(r => r.action).action.source, 'player');
  assert.equal(rows(agent).find(r => r.action).action.source, 'agent');
  assert.equal(serialize(deserialize(serialize(player))), serialize(player));
});

test('public-item hold and release deltas reconstruct and replay while retaining stored supplies', () => {
  const s = stored(), initial = serialize(s), physical = totalResources(s); startRecording(s);
  assert.equal(executeAction(s, 'item.hold', { item: 'item-1', enabled: true }).ok, true);
  const held = observe(s).entities['item-1'];
  assert.equal(held.location.slot, 'stock');
  assert.deepEqual(held.derived.pickupHold, { held: true, publicSource: true, blocksPickup: true });
  assert.deepEqual(totalResources(s), physical);
  assert.equal(executeAction(s, 'item.hold', { item: 'item-1', enabled: false }).ok, true);
  assert.equal(Object.hasOwn(item(s), 'withdrawalHold'), false);
  assert.equal(observe(s).entities['item-1'].derived, undefined);
  const trace = rows(s), reconstructed = structuredClone(trace[0].observation), replay = deserialize(initial);
  assert.equal(trace.filter(r => r.event?.id === 'item.hold.changed').length, 2);
  assert.ok(trace.flatMap(r => r.changes || []).some(c => c.entity === 'item-1' && c.system === 'item_withdrawal_holds'));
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
    if (row.kind === 'action.requested') assert.equal(executeAction(replay, row.action.id, row.action.args).ok, true);
  }
  assert.deepEqual(reconstructed, observe(s)); assert.equal(serialize(replay), serialize(s));
  assert.deepEqual(totalResources(s), physical);
});
