import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, tileEntityId } from '../src/telemetry.js';

const game = () => createGame(74219, { regionSchema: 2 });
const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const act = (s, id, args) => {
  const result = executeAction(s, id, args);
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
const cell = { x: 12, y: 9, z: 0 };
const tileId = tileEntityId('surface', cell.x, cell.y, cell.z);

test('player and agent traffic controls agree without moving crew or supplies', () => {
  const player = game(), agent = game();
  const physical = JSON.stringify({ crew: player.crew, sites: player.sites, jobs: player.jobs, shuttle: player.shuttle });
  startRecording(player); startRecording(agent);
  const binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  const area = binding.createCrewArea(player, 'surface', 'Quiet route').areaId;
  assert.equal(api.act('area.create', { site: 'surface', name: 'Quiet route' }).areaId, area);
  assert.equal(binding.paintCrewArea(player, area, [cell], true).ok, true);
  assert.equal(api.act('area.paint', { area, cells: [cell], add: true }).ok, true);
  assert.equal(binding.setCrewAreaTraffic(player, area, 'avoid').ok, true);
  assert.equal(api.act('area.traffic', { area, traffic: 'avoid' }).ok, true);
  assert.equal(hash(player), hash(agent));
  assert.equal(JSON.stringify({ crew: player.crew, sites: player.sites, jobs: player.jobs, shuttle: player.shuttle }), physical);
  assert.equal(rows(player).find(r => r.action?.id === 'area.traffic').action.source, 'player');
  assert.equal(rows(agent).find(r => r.action?.id === 'area.traffic').action.source, 'agent');
  const before = hash(player);
  for (const args of [{ area, traffic: 'forbidden' }, { area: 'missing', traffic: 'prefer' }]) {
    assert.equal(executeAction(player, 'area.traffic', args).ok, false);
    assert.equal(hash(player), before);
  }
  assert.equal(hash(deserialize(serialize(player))), before);
});

test('overlapping traffic observations stay detached and reconstruct through painting, clearing and removal', () => {
  const s = game(), initial = serialize(s); startRecording(s);
  const prefer = act(s, 'area.create', { site: 'surface', name: 'Corridor' }).areaId;
  const avoid = act(s, 'area.create', { site: 'surface', name: 'Sensitive equipment' }).areaId;
  for (const area of [prefer, avoid]) act(s, 'area.paint', { area, cells: [cell], add: true });
  act(s, 'area.traffic', { area: prefer, traffic: 'prefer' });
  act(s, 'area.traffic', { area: avoid, traffic: 'avoid' });
  const before = hash(s), observation = observe(s);
  assert.deepEqual(observation.entities[tileId].derived.crewTraffic, { policy: 'avoid', cost: 4, areaIds: [prefer, avoid] });
  assert.equal(observation.entities[avoid].traffic, 'avoid');
  observation.entities[tileId].derived.crewTraffic.areaIds.pop();
  observation.entities[prefer].cells.length = 0;
  assert.equal(hash(s), before);
  act(s, 'area.paint', { area: avoid, cells: [cell], add: false });
  assert.equal(observe(s).entities[tileId].derived.crewTraffic.policy, 'prefer');
  act(s, 'area.traffic', { area: prefer, traffic: 'normal' });
  assert.equal(observe(s).entities[tileId].derived?.crewTraffic, undefined);
  act(s, 'area.remove', { area: avoid });
  const trace = rows(s), view = structuredClone(trace[0].observation), replay = deserialize(initial);
  assert.equal(trace.filter(r => r.event?.id === 'crew.area.traffic_changed').length, 3);
  assert.ok(trace.flatMap(r => r.changes || []).some(c => c.entity === tileId && c.system === 'crew_traffic'));
  for (const row of trace.slice(1, -1)) {
    for (const change of row.changes || []) {
      if (!change.path.length) {
        if (change.op === 'remove') delete view.entities[change.entity];
        else view.entities[change.entity] = structuredClone(change.value);
        continue;
      }
      let target = view.entities[change.entity];
      for (const key of change.path.slice(0, -1)) target = target[key];
      const key = change.path.at(-1);
      if (change.op === 'remove') delete target[key]; else target[key] = structuredClone(change.value);
    }
    if (row.kind === 'action.requested') act(replay, row.action.id, row.action.args);
  }
  assert.equal(hash(replay), hash(s));
  assert.deepEqual(view, observe(s));
  assert.equal(hash(deserialize(serialize(s))), hash(s));
});
