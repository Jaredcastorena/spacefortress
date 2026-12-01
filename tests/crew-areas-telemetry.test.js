import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';

const game = () => createGame(74219, { regionSchema: 2 });
const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const records = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const apply = (s, id, args) => { const result = executeAction(s, id, args); assert.equal(result.ok, true, `${id}: ${result.message}`); return result; };

test('player and agent area controls share physical-free designation and detached stable entities', () => {
  const player = game(), agent = game(); startRecording(player); startRecording(agent);
  const binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  const area = binding.createCrewArea(player, 'surface', 'Habitat').areaId;
  assert.equal(api.act('area.create', { site: 'surface', name: 'Habitat' }).areaId, area);
  assert.equal(binding.fillCrewAreaRoom(player, area, 9, 8, 0, true).ok, true);
  assert.equal(api.act('area.room', { area, x: 9, y: 8, z: 0, add: true }).ok, true);
  assert.equal(binding.assignCrewAreas(player, 'crew-0', area, area).ok, true);
  assert.equal(api.act('crew.areas', { crew: 'crew-0', workArea: area, shelterArea: area }).ok, true);
  assert.equal(binding.setCrewShelter(player, ['crew-0'], true).ok, true);
  assert.equal(api.act('crew.shelter', { crewIds: ['crew-0'], enabled: true }).ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(player.tick, 0);
  assert.equal(records(player).find(r => r.action).action.source, 'player');
  assert.equal(records(agent).find(r => r.action).action.source, 'agent');
  const before = hash(player), view = observe(player);
  assert.equal(view.schemaVersion, TELEMETRY_VERSION);
  assert.deepEqual(view.entities.colony.crewAreas, { schema: 1, areaIds: [area] });
  assert.equal(view.entities[area].type, 'crew_area');
  assert.equal(view.entities['crew-0'].derived.crewAreas.shelterArea.id, area);
  assert.equal(view.entities['crew-0'].derived.shelter.phase, 'requested');
  view.entities[area].cells.pop(); view.entities['crew-0'].derived.crewAreas.workArea.name = 'Changed view';
  assert.equal(hash(player), before); assert.equal(hash(deserialize(serialize(player))), before);
});

test('area and batched shelter actions reject invalid edits atomically', () => {
  const s = game(), area = apply(s, 'area.create', { site: 'surface', name: 'Work' }).areaId;
  apply(s, 'crew.areas', { crew: 'crew-0', workArea: area, shelterArea: area });
  const before = hash(s), cell = { x: 12, y: 9, z: 0 };
  for (const [id, args] of [
    ['area.rename', { area, name: '\n' }],
    ['area.paint', { area, cells: [cell, cell], add: true }],
    ['area.paint', { area, cells: [{ x: 12, y: 9 }], add: true }],
    ['area.paint', { area, cells: [{ ...cell, z: 200 }], add: true }],
    ['area.room', { area: 'unknown', ...cell, add: true }],
    ['crew.areas', { crew: 'crew-0', workArea: 'unknown', shelterArea: area }],
    ['crew.shelter', { crewIds: ['crew-0', 'crew-0'], enabled: true }],
    ['crew.shelter', { crewIds: ['crew-0', 'crew-1'], enabled: true }],
  ]) { assert.equal(executeAction(s, id, args).ok, false, id); assert.equal(hash(s), before); }
});

test('area entity creation/removal and shelter transitions reconstruct and replay exactly', () => {
  const s = game(), initial = serialize(s); startRecording(s, { maxRecords: 2000, maxBytes: 16000000 });
  const area = apply(s, 'area.create', { site: 'surface', name: 'Interior' }).areaId;
  apply(s, 'area.paint', { area, cells: [{ x: 11, y: 9, z: 0 }], add: true });
  apply(s, 'crew.areas', { crew: 'crew-0', workArea: area, shelterArea: area });
  apply(s, 'crew.shelter', { crewIds: ['crew-0'], enabled: true });
  apply(s, 'simulation.step', { ticks: 3 });
  apply(s, 'area.remove', { area });
  const rows = records(s); assert.equal(rows.at(-1).active, true);
  assert.equal(rows.filter(r => r.event?.id === 'crew.area.created').length, 1);
  assert.equal(rows.filter(r => r.event?.id === 'crew.shelter.cancelled').length, 1);
  assert.equal(rows.filter(r => r.event?.id === 'crew.area.removed').length, 1);
  const changes = rows.flatMap(r => r.changes || []);
  assert.ok(changes.some(c => c.entity === area && c.op === 'add' && !c.path.length));
  assert.ok(changes.some(c => c.entity === area && c.op === 'remove' && !c.path.length));
  assert.ok(changes.some(c => c.path[0] === 'areaPolicy' && c.system === 'crew_areas'));
  const view = structuredClone(rows[0].observation), replay = deserialize(initial);
  for (const row of rows.slice(1, -1)) {
    for (const change of row.changes || []) {
      if (!change.path.length) { if (change.op === 'remove') delete view.entities[change.entity]; else view.entities[change.entity] = structuredClone(change.value); continue; }
      let target = view.entities[change.entity]; for (const key of change.path.slice(0, -1)) target = target[key];
      const key = change.path.at(-1); if (change.op === 'remove') delete target[key]; else target[key] = structuredClone(change.value);
    }
    if (row.fromTick !== undefined) view.tick = row.tick;
    if (row.kind === 'action.requested') apply(replay, row.action.id, row.action.args);
  }
  assert.deepEqual(view, observe(s)); assert.equal(hash(replay), hash(s));
  assert.equal(hash(deserialize(serialize(s))), hash(s));
});
