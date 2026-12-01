import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { at, deserialize, serialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction, actionCatalog } from '../src/controls.js';
import { observe, startRecording, exportRecording, tileEntityId } from '../src/telemetry.js';

const raw = gunzipSync(readFileSync(new URL('./fixtures/tool-reclamation-schema98.json.gz', import.meta.url))).toString();
const fixture = () => deserialize(raw);
const location = { site: 'surface', x: 11, y: 10, z: 0 }, tileId = tileEntityId('surface', 11, 10, 0);
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);

test('reclamation recipes use the same catalog and player/agent controls, including rejected stock targets', () => {
  const player = fixture(), agent = fixture(); startRecording(player); startRecording(agent);
  const controls = controlBindings(() => player), api = createAgentInterface(() => agent);
  const catalog = actionCatalog(player).find(a => a.id === 'production.recipe');
  for (const recipe of ['reclaim_alloy_tool', 'reclaim_composite_tool']) {
    assert.ok(JSON.stringify(catalog).includes(recipe));
    assert.equal(controls.setProductionRecipe(player, 'surface', 11, 10, recipe, 0).ok, true);
    assert.equal(api.act('production.recipe', { ...location, recipe }).ok, true);
    assert.equal(serialize(player), serialize(agent));
    const before = serialize(player);
    assert.equal(controls.setProductionOrder(player, 'surface', 11, 10, 'stock', 2, 0).ok, false);
    assert.equal(api.act('production.order', { ...location, mode: 'stock', limit: 2 }).ok, false);
    assert.equal(serialize(player), before); assert.equal(serialize(agent), before);
  }
  assert.ok(rows(player).filter(r => r.action).every(r => r.action.source === 'player'));
  assert.ok(rows(agent).filter(r => r.action).every(r => r.action.source === 'agent'));
  assert.equal(rows(player).filter(r => r.kind === 'action.result' && !r.result.ok).length, 2);
});

test('recipe selection and order observations reconstruct and replay exactly without changing physical tools', () => {
  const s = fixture(), initial = serialize(s), original = structuredClone(at(s.sites.surface, 8, 10).stock);
  startRecording(s);
  for (const [id, args] of [['production.recipe', { recipe: 'reclaim_alloy_tool' }], ['production.order', { mode: 'batches', limit: 1 }], ['production.recipe', { recipe: 'reclaim_composite_tool' }]]) {
    assert.equal(executeAction(s, id, { ...location, ...args }).ok, true);
  }
  assert.deepEqual(at(s.sites.surface, 8, 10).stock, original);
  const view = observe(s), before = serialize(s);
  assert.equal(view.entities[tileId].machine.recipeId, 'reclaim_composite_tool');
  view.entities[tileId].machine.recipeId = 'alloy_pick'; assert.equal(serialize(s), before);
  const trace = rows(s), reconstructed = structuredClone(trace[0].observation), replay = deserialize(initial);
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
  assert.equal(trace.some(row => row.event?.id === 'tool.reclaimed'), false, 'selection alone never destroys a tool');
});
