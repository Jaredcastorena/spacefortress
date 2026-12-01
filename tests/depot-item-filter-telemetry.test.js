import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { add, syncResources } from '../src/inventory.js';
import { controlBindings, createAgentInterface, executeAction, actionCatalog } from '../src/controls.js';
import { observe, startRecording, exportRecording, tileEntityId } from '../src/telemetry.js';
import { tileAt } from '../src/spatial.js';

const location = { site: 'surface', x: 8, y: 10, z: 0 };
const tileId = tileEntityId(location.site, location.x, location.y, location.z);
const toolRule = { kinds: ['mining_tool'], materials: ['alloy'], minQuality: 2, maxQuality: 4, minCondition: 0, maxCondition: 60 };
const keepsakeRule = { styles: ['quiet'], minQuality: 2, maxQuality: 4 };
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const act = (s, id, args) => {
  const r = executeAction(s, id, args); assert.equal(r.ok, true, `${id}: ${r.message}`); return r;
};

// Synthetic physical-item fixture for API and observation boundaries, not a
// claim that these goods were manufactured by this colony.
function fixture() {
  const s = createGame(74219, { regionSchema: 2 }), depot = tileAt(s.sites.surface, location);
  const item = extra => ({ id: `item-${s.nextItemId++}`, maker: 'crew-0', quality: 3, created: s.tick, ...extra });
  add(depot.stock, { tools: 2, keepsakes: 1, _items: [
    item({ kind: 'mining_tool', material: 'alloy', condition: 50 }),
    item({ kind: 'engineering_tool', material: 'composite', condition: 100 }),
    item({ style: 'quiet' }),
  ] });
  syncResources(s); return s;
}

test('player and agent item-filter controls share schemas and preserve all physical owners', () => {
  const player = fixture(), agent = fixture(); startRecording(player); startRecording(agent);
  const beforeStock = JSON.stringify(tileAt(player.sites.surface, location).stock);
  const binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.equal(binding.setDepotItemFilter(player, 'surface', 8, 10, 'tools', toolRule, 0).ok, true);
  assert.equal(api.act('depot.item_filter', { ...location, resource: 'tools', filter: toolRule }).ok, true);
  assert.equal(digest(player), digest(agent));
  assert.equal(JSON.stringify(tileAt(player.sites.surface, location).stock), beforeStock);
  assert.equal(rows(player).find(r => r.action).action.source, 'player');
  assert.equal(rows(agent).find(r => r.action).action.source, 'agent');
  const schema = actionCatalog(player).find(a => a.id === 'depot.item_filter');
  assert.ok(schema);
  // This checks the actual public catalog, not a separate UI-only argument map.
  assert.match(JSON.stringify(schema), /minCondition/);
  assert.match(JSON.stringify(schema), /styles/);
  const before = digest(player);
  for (const args of [
    { ...location, resource: 'food', filter: null },
    { ...location, resource: 'tools', filter: { ...toolRule, minCondition: '50' } },
    { ...location, resource: 'keepsakes', filter: toolRule },
  ]) { assert.equal(executeAction(player, 'depot.item_filter', args).ok, false); assert.equal(digest(player), before); }
  assert.equal(digest(deserialize(serialize(player))), before);
});

test('filtered item observations are detached and exact action changes reconstruct and replay', () => {
  const s = fixture(), initial = serialize(s); startRecording(s);
  act(s, 'depot.item_filter', { ...location, resource: 'tools', filter: toolRule });
  act(s, 'depot.item_filter', { ...location, resource: 'keepsakes', filter: keepsakeRule });
  const before = digest(s), view = observe(s), status = view.entities[tileId].derived.depotItemFilters;
  assert.deepEqual(status.matching, { tools: 1, keepsakes: 1 });
  assert.deepEqual(status.rejected, { tools: 1, keepsakes: 0 });
  status.rules.tools.materials.length = 0;
  view.entities[tileId].stock._items[0].quality = 1;
  assert.equal(digest(s), before);
  act(s, 'depot.item_filter', { ...location, resource: 'tools', filter: null });
  act(s, 'depot.item_filter', { ...location, resource: 'keepsakes', filter: null });
  assert.equal(observe(s).entities[tileId].derived?.depotItemFilters, undefined);
  const trace = rows(s), reconstructed = structuredClone(trace[0].observation), replay = deserialize(initial);
  assert.equal(trace.filter(r => r.event?.id === 'depot.item_filter.changed').length, 4);
  assert.ok(trace.flatMap(r => r.changes || []).some(c => c.entity === tileId && c.system === 'depot_item_filters'));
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
