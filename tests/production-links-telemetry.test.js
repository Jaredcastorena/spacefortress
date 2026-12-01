import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { executeAction, controlBindings, createAgentInterface } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION, tileEntityId } from '../src/telemetry.js';

const game = () => createGame(74219, { regionSchema: 2 });
const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const records = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const request = { site: 'surface', x: 13, y: 10, z: 0,
  inputs: [{ x: 8, y: 10, z: 0, kind: 'stock' }], outputs: [{ x: 8, y: 10, z: 0 }] };

test('production links share player and agent rules with detached full-address observations', () => {
  const player = game(), agent = game(), silent = game();
  startRecording(player); startRecording(agent);
  const binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.equal(binding.setProductionLinks(player, request.site, request.x, request.y, request.inputs, request.outputs, request.z).ok, true);
  assert.equal(api.act('production.links', request).ok, true);
  assert.equal(executeAction(silent, 'production.links', request).ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(hash(player), hash(silent));
  assert.equal(records(player).find(r => r.kind === 'action.requested').action.source, 'player');
  assert.equal(records(agent).find(r => r.kind === 'action.requested').action.source, 'agent');
  const before = hash(player), view = observe(player), tile = view.entities[tileEntityId('surface', 13, 10, 0)];
  assert.equal(view.schemaVersion, TELEMETRY_VERSION);
  assert.deepEqual(tile.derived.productionLinks.inputs, request.inputs);
  assert.equal(tile.derived.productionLinks.inputStores[0].entity, tileEntityId('surface', 8, 10, 0));
  assert.equal(tile.derived.productionLinks.inputStores[0].available, true);
  tile.machine.supplyLinks.inputs[0].x = 999;
  tile.derived.productionLinks.outputs.pop();
  assert.equal(hash(player), before); assert.equal(hash(deserialize(serialize(player))), before);
});

test('malformed route actions reject atomically through the shared argument schema', () => {
  const s = game(); assert.equal(executeAction(s, 'production.links', request).ok, true);
  const before = hash(s);
  for (const args of [
    { ...request, inputs: [{ x: 8, y: 10, kind: 'stock' }] },
    { ...request, inputs: [{ x: 8, y: 10, z: 0, kind: 'output' }] },
    { ...request, outputs: [{ x: 8, y: 10, z: 0, kind: 'stock' }] },
    { ...request, inputs: [request.inputs[0], request.inputs[0]] },
    { ...request, inputs: [{ ...request.inputs[0], z: 0.5 }] },
    { ...request, outputs: 'unrestricted' },
  ]) {
    assert.equal(executeAction(s, 'production.links', args).code, 'invalid_arguments');
    assert.equal(hash(s), before);
  }
  assert.equal(executeAction(s, 'production.links', { ...request, z: 900 }).ok, false);
  assert.equal(hash(s), before);
});

test('route edits have typed detached events and deltas with exact zero-tick replay and reconstruction', () => {
  const s = game(), initial = serialize(s); startRecording(s, { maxRecords: 200, maxBytes: 16000000 });
  for (const args of [request, { ...request, inputs: [], outputs: [] }, { ...request, inputs: null, outputs: null }]) {
    assert.equal(executeAction(s, 'production.links', args).ok, true);
  }
  const rows = records(s), events = rows.flatMap(r => r.event ? [r.event] : []), changes = rows.flatMap(r => r.changes || []);
  assert.equal(rows.at(-1).active, true);
  assert.equal(events.filter(e => e.id === 'production.links.changed').length, 3);
  const changed = events.filter(e => e.id === 'production.links.changed');
  assert.deepEqual(changed[0].next.inputs, request.inputs);
  assert.deepEqual(changed[1].next.inputs, []);
  assert.equal(changed[2].next.inputs, null);
  for (const change of changes.filter(c => c.path.includes('supplyLinks') || c.path.includes('productionLinks'))) {
    assert.equal(change.system, 'production_links');
  }
  assert.ok(changes.some(c => c.path.includes('supplyLinks')));
  assert.ok(changes.some(c => c.path.includes('productionLinks')));
  const reconstructed = structuredClone(rows[0].observation), replay = deserialize(initial);
  for (const row of rows.slice(1, -1)) {
    for (const change of row.changes || []) {
      let target = reconstructed.entities[change.entity];
      for (const key of change.path.slice(0, -1)) target = target[key];
      const key = change.path.at(-1);
      if (change.op === 'remove') delete target[key]; else target[key] = structuredClone(change.value);
    }
    if (row.kind === 'action.requested') assert.equal(executeAction(replay, row.action.id, row.action.args).ok, true);
  }
  assert.deepEqual(reconstructed, observe(s)); assert.equal(hash(replay), hash(s));
});
