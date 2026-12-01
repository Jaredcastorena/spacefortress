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
const rule = { preparation: 'prepared', kinds: null, recipes: ['basic_ration'], minQuality: 2, maxQuality: 4, minFreshness: 75 };
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const act = (s, id, args) => {
  const r = executeAction(s, id, args); assert.equal(r.ok, true, `${id}: ${r.message}`); return r;
};

// Synthetic aging portions exercise API boundaries; native cooking is separate.
function fixture() {
  const s = createGame(74219, { regionSchema: 2 }), depot = tileAt(s.sites.surface, location);
  const meal = { id: `meal-job-${s.nextId++}`, maker: 'crew-0', quality: 3, created: s.tick, recipeId: 'basic_ration', ingredients: { ration: 2 } };
  add(depot.stock, { food: 2, _food: [{ amount: 1, age: 100, meal }, { amount: 1, age: 2700, meal: structuredClone(meal) }] });
  syncResources(s); return s;
}

test('player and agent food-filter controls share schemas and preserve physical portions', () => {
  const player = fixture(), agent = fixture(); startRecording(player); startRecording(agent);
  const beforeStock = JSON.stringify(tileAt(player.sites.surface, location).stock);
  const binding = controlBindings(() => player), api = createAgentInterface(() => agent);
  assert.equal(binding.setDepotFoodFilter(player, 'surface', 8, 10, rule, 0).ok, true);
  assert.equal(api.act('depot.food_filter', { ...location, filter: rule }).ok, true);
  assert.equal(digest(player), digest(agent));
  assert.equal(JSON.stringify(tileAt(player.sites.surface, location).stock), beforeStock);
  assert.equal(rows(player).find(r => r.action).action.source, 'player');
  assert.equal(rows(agent).find(r => r.action).action.source, 'agent');
  const schema = actionCatalog(player).find(a => a.id === 'depot.food_filter');
  assert.ok(schema);
  // This checks the actual public catalog, not a separate UI-only argument map.
  assert.match(JSON.stringify(schema), /minFreshness/);
  assert.match(JSON.stringify(schema), /recipes/);
  const before = digest(player);
  for (const args of [
    { ...location, filter: { ...rule, minFreshness: '50' } },
    { ...location, filter: { ...rule, minQuality: 4, maxQuality: 2 } },
    { ...location, filter: { ...rule, kinds: ['unknown'] } },
    { ...location, filter: { ...rule, recipes: ['basic_ration', 'basic_ration'] } },
    { ...location, filter: { preparation: 'raw' } },
  ]) { assert.equal(executeAction(player, 'depot.food_filter', args).ok, false); assert.equal(digest(player), before); }
  assert.equal(digest(deserialize(serialize(player))), before);
});

test('food-filter observations are detached and exact action changes reconstruct and replay', () => {
  const s = fixture(), initial = serialize(s); startRecording(s);
  act(s, 'depot.food_filter', { ...location, filter: rule });
  const before = digest(s), view = observe(s), status = view.entities[tileId].derived.depotFoodFilter;
  assert.equal(status.matching, 1);
  assert.equal(status.rejected, tileAt(s.sites.surface, location).stock.food - 1);
  status.rule.recipes.length = 0;
  view.entities[tileId].stock._food[0].meal.quality = 1;
  assert.equal(digest(s), before);
  act(s, 'depot.food_filter', { ...location, filter: null });
  assert.equal(observe(s).entities[tileId].derived?.depotFoodFilter, undefined);
  const trace = rows(s), reconstructed = structuredClone(trace[0].observation), replay = deserialize(initial);
  assert.equal(trace.filter(r => r.event?.id === 'depot.food_filter.changed').length, 2);
  assert.ok(trace.flatMap(r => r.changes || []).some(c => c.entity === tileId && c.system === 'depot_food_filter'));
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
