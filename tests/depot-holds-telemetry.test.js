import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction, actionCatalog } from '../src/controls.js';
import { observe, startRecording, exportRecording, tileEntityId } from '../src/telemetry.js';
import { tileAt } from '../src/spatial.js';

const location = { site: 'surface', x: 8, y: 10, z: 0 };
const tileId = tileEntityId(location.site, location.x, location.y, location.z);
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const act = (s, id, args) => {
  const r = executeAction(s, id, args); assert.equal(r.ok, true, `${id}: ${r.message}`); return r;
};

const fixture = () => createGame(74219, { regionSchema: 2 });

test('player and agent hold controls share schemas and preserve all physical owners and existing stock', () => {
  const player = fixture(), agent = fixture(); startRecording(player); startRecording(agent);
  const beforeStock = JSON.stringify(tileAt(player.sites.surface, location).stock);
  const binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.equal(binding.setDepotHold(player, 'surface', 8, 10, 'food', true, 0).ok, true);
  assert.equal(api.act('depot.hold', { ...location, resource: 'food', enabled: true }).ok, true);
  assert.equal(digest(player), digest(agent));
  assert.equal(JSON.stringify(tileAt(player.sites.surface, location).stock), beforeStock);
  assert.equal(rows(player).find(r => r.action).action.source, 'player');
  assert.equal(rows(agent).find(r => r.action).action.source, 'agent');
  const schema = actionCatalog(player).find(a => a.id === 'depot.hold');
  assert.ok(schema);
  // This checks the actual public catalog, not a separate UI-only argument map.
  assert.match(JSON.stringify(schema), /resource/);
  assert.match(JSON.stringify(schema), /enabled/);
  const before = digest(player);
  for (const args of [
    { ...location, resource: 'unknown', enabled: true },
    { ...location, resource: 'food', enabled: 'true' },
    { ...location, resource: 'food' },
    { ...location, x: 0, y: 0, resource: 'food', enabled: true },
  ]) { assert.equal(executeAction(player, 'depot.hold', args).ok, false); assert.equal(digest(player), before); }
  assert.equal(digest(deserialize(serialize(player))), before);
});

test('hold observations are detached and exact action changes reconstruct and replay', () => {
  const s = fixture(), initial = serialize(s); startRecording(s);
  act(s, 'depot.hold', { ...location, resource: 'food', enabled: true });
  act(s, 'depot.hold', { ...location, resource: 'air', enabled: true });
  const before = digest(s), view = observe(s), status = view.entities[tileId].derived.depotHolds;
  assert.deepEqual(status.resources, ['food', 'air']);
  assert.equal(status.quantities.food, tileAt(s.sites.surface, location).stock.food);
  assert.equal(status.quantities.air, tileAt(s.sites.surface, location).stock.air || 0);
  status.resources.length = 0; status.quantities.food = -1;
  view.entities[tileId].stock.food = -1;
  assert.equal(digest(s), before);
  act(s, 'depot.hold', { ...location, resource: 'food', enabled: false });
  act(s, 'depot.hold', { ...location, resource: 'air', enabled: false });
  assert.equal(observe(s).entities[tileId].derived?.depotHolds, undefined);
  const trace = rows(s), reconstructed = structuredClone(trace[0].observation), replay = deserialize(initial);
  assert.equal(trace.filter(r => r.event?.id === 'depot.hold.changed').length, 4);
  assert.ok(trace.flatMap(r => r.changes || []).some(c => c.entity === tileId && c.system === 'depot_withdrawal_holds'));
  for (const row of trace.slice(1, -1)) {
    for (const change of row.changes || []) {
      if (!change.path.length) {
        if (change.op === 'remove') delete reconstructed.entities[change.entity];
        else reconstructed.entities[change.entity] = structuredClone(change.value);
        continue;
      }
      let target = reconstructed.entities[change.entity];
      for (const key of change.path.slice(0, -1)) target = target[key];
      const key = change.path.at(-1);
      if (change.op === 'remove') delete target[key]; else target[key] = structuredClone(change.value);
    }
    if (row.kind === 'action.requested') act(replay, row.action.id, row.action.args);
  }
  assert.deepEqual(reconstructed, observe(s));
  assert.equal(digest(replay), digest(s));
  assert.equal(digest(deserialize(serialize(s))), digest(s));
});
