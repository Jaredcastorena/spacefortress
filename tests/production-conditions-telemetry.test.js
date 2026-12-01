import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION, tileEntityId } from '../src/telemetry.js';

const game = () => createGame(74219, { regionSchema: 2 });
const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const request = { site: 'surface', x: 13, y: 10, z: 0, conditions: [
  { resource: 'ore', operator: 'at_least', amount: 5 },
  { resource: 'alloy', operator: 'below', amount: 40 },
] };

test('conditional orders share player and agent rules and expose detached actual-stock diagnostics', () => {
  const player = game(), agent = game(), silent = game(); startRecording(player); startRecording(agent);
  const controls = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.equal(controls.setProductionConditions(player, request.site, request.x, request.y, request.conditions, request.z).ok, true);
  assert.equal(api.act('production.conditions', request).ok, true);
  assert.equal(executeAction(silent, 'production.conditions', request).ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(hash(player), hash(silent));
  assert.equal(rows(player).find(r => r.kind === 'action.requested').action.source, 'player');
  assert.equal(rows(agent).find(r => r.kind === 'action.requested').action.source, 'agent');
  const before = hash(player), view = observe(player), tile = view.entities[tileEntityId('surface', 13, 10, 0)];
  assert.equal(view.schemaVersion, TELEMETRY_VERSION);
  assert.equal(tile.derived.productionConditions.met, false);
  assert.deepEqual(tile.derived.productionConditions.conditions.map(c => [c.available, c.met]), [[0, false], [36, true]]);
  tile.machine.productionConditions.pop(); tile.derived.productionConditions.conditions[0].amount = 0;
  assert.equal(hash(player), before); assert.equal(hash(deserialize(serialize(player))), before);
});

test('shared conditions reject malformed, duplicate and unsupported-owner edits atomically', () => {
  const s = game(); assert.equal(executeAction(s, 'production.conditions', request).ok, true); const before = hash(s);
  for (const args of [
    { ...request, conditions: null },
    { ...request, conditions: [{ resource: 'ore', operator: 'above', amount: 1 }] },
    { ...request, conditions: [{ resource: 'ore', operator: 'at_least', amount: -1 }] },
    { ...request, conditions: [{ resource: 'ore', operator: 'at_least', amount: 1000001 }] },
    { ...request, conditions: [{ resource: 'tools', operator: 'at_least', amount: 0.5 }] },
    { ...request, conditions: [{ ...request.conditions[0], extra: true }] },
    { ...request, conditions: [request.conditions[0], { ...request.conditions[0], amount: 4 }] },
    { ...request, conditions: Array.from({ length: 9 }, (_, i) => ({ resource: 'ore', operator: 'below', amount: i })) },
    { ...request, x: 7, y: 7 },
    { ...request, z: 8 },
  ]) {
    assert.equal(executeAction(s, 'production.conditions', args).ok, false); assert.equal(hash(s), before);
  }
});

test('condition changes record immutable assessments and exact replayable production-condition deltas', () => {
  const s = game(), initial = serialize(s); startRecording(s, { maxRecords: 200, maxBytes: 16000000 });
  for (const conditions of [request.conditions, [{ resource: 'alloy', operator: 'at_least', amount: 36 }], []]) {
    assert.equal(executeAction(s, 'production.conditions', { ...request, conditions }).ok, true);
  }
  const records = rows(s); assert.equal(records.at(-1).active, true);
  const events = records.filter(r => r.event?.id === 'production.conditions.changed').map(r => r.event);
  assert.equal(events.length, 3); assert.deepEqual(events[0].next, request.conditions); assert.deepEqual(events[2].next, []);
  const changes = records.flatMap(r => r.changes || []).filter(c => c.path.includes('productionConditions'));
  assert.ok(changes.some(c => c.path[0] === 'machine')); assert.ok(changes.some(c => c.path[0] === 'derived'));
  assert.ok(changes.every(c => c.system === 'production_conditions'));
  const view = structuredClone(records[0].observation), replay = deserialize(initial);
  for (const row of records.slice(1, -1)) {
    for (const change of row.changes || []) {
      let target = view.entities[change.entity]; for (const key of change.path.slice(0, -1)) target = target[key];
      const key = change.path.at(-1); if (change.op === 'remove') delete target[key]; else target[key] = structuredClone(change.value);
    }
    if (row.kind === 'action.requested') assert.equal(executeAction(replay, row.action.id, row.action.args).ok, true);
  }
  assert.deepEqual(view, observe(s)); assert.equal(hash(replay), hash(s));
});
