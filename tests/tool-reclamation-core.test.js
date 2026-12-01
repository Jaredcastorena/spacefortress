import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, pathTo, order, cancelJob } from '../src/simulation.js';
import { TOOL_RECIPES, DEFAULT_TOOL_RECIPE, toolRecipeAcceptsItem } from '../src/tool-data.js';
import { finishToolBatch } from '../src/tools.js';
import { haul, spillStorage } from '../src/industry.js';
import { initializeStorage, add, extract, quantity, totalResources } from '../src/inventory.js';
import { positionOf, horizontalNeighbors } from '../src/spatial.js';
import { projectedStock, productionEligibility, scheduleProduction, operateMachine, setProductionRecipe, setProductionOrder, validateProduction } from '../src/production.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic physical boundary fixtures; no colony ticks, resource grants in a
// native run, or claim of progression. Root owns genuine save/native acceptance.
const tool = (id, material = 'alloy', condition = 100, kind = 'mining_tool', quality = 2) => ({ id: `item-${id}`, maker: 'crew-0', kind, material, quality, condition, created: 0 });
const cargo = (...items) => items.length ? { tools: items.length, _items: items } : {};
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(row => row.event).map(row => row.event);
const destination = bench => ({ kind: 'input', target: positionOf(bench), recipeId: bench.machine.recipeId });
function fixture(recipe = 'reclaim_alloy_tool') {
  const s = createGame(), site = s.sites.surface;
  s.jobs = [];
  for (const tile of site.tiles) {
    if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} });
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
  }
  for (const c of s.crew) {
    c.intent = c.carry = c.delivery = c.job = null;
    Object.assign(c, { x: 8, y: 8, z: 0 }); c.labors.hauling = true;
  }
  const bench = at(site, 13, 10), depot = at(site, 8, 10), other = at(site, 12, 11);
  bench.building = 'toolbench'; bench.hp = 100; bench.powered = true; delete bench.machine; initializeStorage(bench);
  other.building = 'stockpile'; other.hp = 100; initializeStorage(other);
  bench.machine.recipeId = recipe;
  bench.machine.order = { mode: 'batches', limit: 1, remaining: 1, priority: 5 };
  s.nextItemId = 20;
  return { s, site, bench, depot, other, c: s.crew[0] };
}
function finishHaul(f, c = f.c) {
  for (let calls = 0; calls < 80 && (c.intent || c.carry); calls++) haul(f.s, c, f.site, pathTo);
  assert.equal(c.intent, null, 'bounded physical pickup finishes');
  assert.equal(c.carry, null, 'bounded physical delivery or recovery finishes');
}
function startBatch(f) {
  const { s, site, bench, c } = f;
  Object.assign(c, horizontalNeighbors(positionOf(bench))[0]); c.skills.production.level = 3;
  scheduleProduction(s, order);
  const job = s.jobs.find(j => j.kind === 'operate' && j.x === bench.x && j.y === bench.y);
  assert.ok(job, productionEligibility(s, site, bench).message || 'production scheduled');
  job.worker = c.id; c.job = job.id;
  operateMachine(s, c, job, site, pathTo);
  assert.ok(quantity(bench.machine.batch), 'physical input committed');
  return job;
}

test('reclamation recipes declare bounded yields and accept every valid kind, quality and condition only for their material', () => {
  assert.equal(DEFAULT_TOOL_RECIPE, 'alloy_pick');
  for (const [id, material, output, duration, minSkill] of [
    ['reclaim_alloy_tool', 'alloy', { alloy: 1 }, 16, 0],
    ['reclaim_composite_tool', 'composite', { alloy: 1, components: 1 }, 24, 3],
  ]) {
    const recipe = TOOL_RECIPES[id];
    assert.deepEqual(recipe.input, { tools: 1 }); assert.deepEqual(recipe.output, output);
    assert.equal(recipe.duration, duration); assert.equal(recipe.minSkill, minSkill); assert.equal(recipe.reclaim, true);
    for (const kind of ['mining_tool', 'engineering_tool']) for (const quality of [1, 4]) for (const condition of [0, 37.5, 100]) assert.equal(toolRecipeAcceptsItem(recipe, tool(1, material, condition, kind, quality)), true);
    assert.equal(toolRecipeAcceptsItem(recipe, tool(1, material === 'alloy' ? 'composite' : 'alloy')), false);
    assert.equal(toolRecipeAcceptsItem(recipe, { id: 'item-1', style: 'art', material }), false);
  }
  assert.equal(toolRecipeAcceptsItem(TOOL_RECIPES.repair_pick, tool(1)), false);
  assert.equal(toolRecipeAcceptsItem(TOOL_RECIPES.repair_pick, tool(1, 'composite', 12)), true);
  assert.equal(toolRecipeAcceptsItem(TOOL_RECIPES.alloy_pick, tool(1)), false);
});

test('mixed sources select and deliver the exact matching tool without substituting another identity', () => {
  const f = fixture('reclaim_composite_tool'), selected = tool(2, 'composite', 100, 'engineering_tool', 4);
  add(f.depot.stock, cargo(tool(1), selected, tool(3, 'composite', 0)));
  haul(f.s, f.c, f.site, pathTo);
  assert.deepEqual(f.c.intent.items, cargo(selected));
  finishHaul(f);
  assert.deepEqual(f.bench.machine.input, cargo(selected));
  assert.deepEqual(f.depot.stock._items.map(item => item.id), ['item-1', 'item-3']);
});

test('actual source material and IDs defeat stale or forged reclamation claims before pickup', () => {
  for (const mutate of [
    inventory => { inventory._items[0].material = 'alloy'; },
    inventory => { inventory._items[0].id = 'item-3'; },
  ]) {
    const f = fixture('reclaim_composite_tool'); add(f.depot.stock, cargo(tool(1, 'composite'), tool(2, 'composite')));
    haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.intent.items._items[0].id, 'item-1');
    mutate(f.depot.stock); const before = structuredClone(f.depot.stock);
    haul(f.s, f.c, f.site, pathTo);
    assert.equal(f.c.intent, null); assert.equal(f.c.carry, null); assert.deepEqual(f.depot.stock, before);
  }
});

test('mismatching waiting and carried tools do not satisfy demand or exceed the physical two-tool buffer', () => {
  const f = fixture('reclaim_composite_tool'), wrong = tool(1), good = tool(2, 'composite');
  f.bench.machine.input = cargo(wrong); f.s.crew[1].carry = cargo(tool(3)); f.s.crew[1].delivery = destination(f.bench);
  add(f.depot.stock, cargo(good)); haul(f.s, f.c, f.site, pathTo);
  assert.deepEqual(f.c.intent?.items, cargo(good)); finishHaul(f);
  assert.equal(f.bench.machine.input.tools, 2); assert.deepEqual(f.bench.machine.input._items, [wrong, good]);
  assert.equal(productionEligibility(f.s, f.site, f.bench).requirements.find(r => r.resource === 'tools').delivered, 1);
  // A full physical buffer remains full even when none of its stock is usable.
  const g = fixture('reclaim_composite_tool'); g.bench.machine.input = cargo(tool(4), tool(5)); add(g.depot.stock, cargo(tool(6, 'composite')));
  haul(g.s, g.c, g.site, pathTo); assert.equal(g.c.intent, null); assert.equal(g.c.carry, null);
  assert.equal(productionEligibility(g.s, g.site, g.bench).blockedCode, 'tool_material');
});

test('stale incoming metadata cannot reserve a matching-input deficit', () => {
  const f = fixture('reclaim_composite_tool'), other = f.s.crew[1];
  add(f.depot.stock, cargo(tool(1))); add(f.other.stock, cargo(tool(2, 'composite')));
  other.intent = { type: 'haul', target: positionOf(f.depot), source: 'stock', items: cargo(tool(1, 'composite')), destination: destination(f.bench), recipeId: 'reclaim_composite_tool' };
  haul(f.s, f.c, f.site, pathTo);
  assert.deepEqual(f.c.intent?.items, cargo(tool(2, 'composite')));
});

test('depot holds, source links and disconnected floors constrain matching reclamation supply', () => {
  const f = fixture(); add(f.depot.stock, cargo(tool(1)));
  f.depot.storage.withdrawalHolds = ['tools'];
  assert.equal(productionEligibility(f.s, f.site, f.bench).requirements[0].available, 0);
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.intent, null);
  delete f.depot.storage.withdrawalHolds;
  f.bench.machine.supplyLinks = { inputs: [{ ...positionOf(f.other), kind: 'stock' }], outputs: null };
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.intent, null);
  assert.equal(productionEligibility(f.s, f.site, f.bench).requirements[0].available, 0);
  f.bench.machine.supplyLinks.inputs = null;
  const upstairs = structuredClone(f.depot); upstairs.z = 1; upstairs.stock = extract(f.depot.stock, { tools: 1 });
  f.site.levels.push({ z: 1, name: 'Disconnected test deck' }); f.site.tiles.push(upstairs);
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.intent, null);
  assert.equal(productionEligibility(f.s, f.site, f.bench).requirements[0].available, 0);
});

test('a hold cancels future pickup but preserves a tool already carried to reclamation', () => {
  const f = fixture(); add(f.depot.stock, cargo(tool(1))); haul(f.s, f.c, f.site, pathTo);
  f.depot.storage.withdrawalHolds = ['tools']; haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.intent, null); assert.equal(f.c.carry, null); assert.equal(f.depot.stock.tools, 1);
  delete f.depot.storage.withdrawalHolds; haul(f.s, f.c, f.site, pathTo);
  for (let calls = 0; calls < 40 && !f.c.carry; calls++) haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.carry?.tools, 1); f.depot.storage.withdrawalHolds = ['tools']; finishHaul(f);
  assert.deepEqual(f.bench.machine.input, cargo(tool(1)));
});

test('recipe changes retain only material-compatible input and split mixed carried cargo without loss', () => {
  const f = fixture('repair_pick'), alloy = tool(1, 'alloy', 40), composite = tool(2, 'composite', 20);
  f.bench.machine.input = { ...cargo(alloy, composite), alloy: 1 };
  assert.equal(setProductionRecipe(f.s, f.site.id, f.bench.x, f.bench.y, 'reclaim_composite_tool').ok, true);
  assert.deepEqual(f.bench.machine.input, cargo(composite)); assert.deepEqual(f.bench.drop, { alloy: 1, ...cargo(alloy) });
  const g = fixture('reclaim_composite_tool'); g.c.carry = cargo(alloy, composite); g.c.delivery = destination(g.bench);
  finishHaul(g); assert.deepEqual(g.bench.machine.input, cargo(composite));
  assert.equal(totalResources(g.s).tools, 2); assert.ok([g.depot, g.other].some(t => t.stock._items?.some(item => item.id === alloy.id)));
  const h = fixture('reclaim_composite_tool'); h.c.carry = cargo(alloy); h.c.delivery = destination(h.bench);
  finishHaul(h); assert.deepEqual(h.bench.machine.input, {}); assert.equal(totalResources(h.s).tools, 1);
});

test('reclamation completion removes exactly its committed identity, returns finite raw yield and allocates no item', () => {
  for (const [recipe, material, output] of [['reclaim_alloy_tool', 'alloy', { alloy: 1 }], ['reclaim_composite_tool', 'composite', { alloy: 1, components: 1 }]]) {
    const f = fixture(recipe), consumed = tool(1, material, 100, 'engineering_tool', 4);
    f.bench.machine.input = cargo(consumed); startRecording(f.s); const before = f.s.nextItemId;
    const job = startBatch(f); assert.deepEqual(f.bench.machine.batch, cargo(consumed)); assert.deepEqual(f.bench.machine.output, {});
    assert.equal(totalResources(f.s).tools, 1); assert.equal(events(f.s).some(e => e.id === 'tool.reclaimed'), false);
    for (let calls = 0; calls < 30 && !f.bench.machine.completed; calls++) operateMachine(f.s, f.c, job, f.site, pathTo);
    assert.equal(f.bench.machine.completed, 1); assert.deepEqual(f.bench.machine.output, output); assert.deepEqual(f.bench.machine.batch, {});
    assert.equal(totalResources(f.s).tools, 0); assert.equal(f.s.nextItemId, before);
    assert.deepEqual(events(f.s).filter(e => e.id === 'tool.reclaimed'), [{ id: 'tool.reclaimed', entity: consumed.id, actor: f.c.id, recipe, item: consumed, output }]);
    assert.equal(events(f.s).filter(e => e.id === 'production.batch.completed').length, 1);
    assert.equal(events(f.s).some(e => e.id === 'tool.crafted'), false);
  }
});

test('selected recipe changes and cancellation preserve a paid reclamation batch; dismantling spills its identity', () => {
  const f = fixture('reclaim_composite_tool'), identity = tool(1, 'composite', 55); f.bench.machine.input = cargo(identity);
  const job = startBatch(f), progress = f.bench.machine.progress;
  assert.equal(setProductionRecipe(f.s, f.site.id, f.bench.x, f.bench.y, 'alloy_pick').ok, true);
  assert.equal(f.bench.machine.batchRecipeId, 'reclaim_composite_tool'); assert.equal(f.bench.machine.progress, progress);
  cancelJob(f.s, job.id); assert.equal(f.s.jobs.some(j => j.id === job.id), false); assert.deepEqual(f.bench.machine.batch, cargo(identity));
  validateProduction(f.s); spillStorage(f.bench);
  assert.deepEqual(f.bench.drop, cargo(identity)); assert.equal(totalResources(f.s).tools, 1); assert.equal(f.s.nextItemId, 20);
});

test('raw recovery projections distinguish active commitments, future selections and manufactured tools', () => {
  const f = fixture('alloy_pick'), { s, site, bench, depot } = f;
  add(depot.stock, { ...cargo(tool(1)), alloy: 4, components: 2 });
  bench.machine.batch = cargo(tool(2, 'composite')); bench.machine.batchRecipeId = 'reclaim_composite_tool';
  assert.equal(projectedStock(s, site, 'tools'), 1);
  assert.equal(projectedStock(s, site, 'tools', null, false, TOOL_RECIPES.alloy_pick), 1);
  assert.equal(projectedStock(s, site, 'alloy', null, false, TOOL_RECIPES.reclaim_alloy_tool), 5);
  assert.equal(projectedStock(s, site, 'components', null, false, TOOL_RECIPES.reclaim_composite_tool), 3);
  assert.equal(projectedStock(s, site, 'tools', null, false, TOOL_RECIPES.reclaim_alloy_tool), 0);
  bench.machine.batch = { alloy: 2, components: 1 }; bench.machine.batchRecipeId = 'alloy_pick'; bench.machine.recipeId = 'reclaim_composite_tool';
  assert.equal(projectedStock(s, site, 'tools', null, false, TOOL_RECIPES.alloy_pick), 2);
  assert.equal(projectedStock(s, site, 'tools', null, false, TOOL_RECIPES.reclaim_composite_tool), 0);
  assert.equal(projectedStock(s, site, 'components', null, false, TOOL_RECIPES.reclaim_composite_tool), 2);
  bench.machine.batch = {}; delete bench.machine.batchRecipeId;
  s.jobs = [{ kind: 'operate', site: site.id, ...positionOf(bench) }];
  assert.equal(projectedStock(s, site, 'tools'), 1); assert.equal(projectedStock(s, site, 'alloy'), 5);
});

test('reclamation stock targets and invalid material or count commitments are rejected', () => {
  const f = fixture();
  assert.equal(setProductionOrder(f.s, f.site.id, f.bench.x, f.bench.y, 'stock', 4).ok, false);
  for (const mode of ['continuous', 'batches']) assert.equal(setProductionOrder(f.s, f.site.id, f.bench.x, f.bench.y, mode, 1).ok, true);
  f.bench.machine.order = { mode: 'stock', limit: 4, remaining: 0, priority: 5 };
  assert.throws(() => validateProduction(f.s), /reclamation stock/);
  f.bench.machine.recipeId = 'alloy_pick';
  assert.equal(setProductionRecipe(f.s, f.site.id, f.bench.x, f.bench.y, 'reclaim_alloy_tool').ok, false);
  f.bench.machine.order.mode = 'batches'; f.bench.machine.recipeId = 'reclaim_alloy_tool'; f.bench.machine.batchRecipeId = 'reclaim_alloy_tool';
  for (const invalid of [cargo(tool(1, 'composite')), cargo(tool(1), tool(2)), { tools: 1 }, cargo({kind:'mining_tool',material:'alloy'}), { ...cargo(tool(1)), ore: 1 }]) {
    f.bench.machine.batch = invalid; assert.throws(() => validateProduction(f.s), /committed tool reclamation/);
    assert.throws(() => finishToolBatch(f.s, f.c, TOOL_RECIPES.reclaim_alloy_tool, invalid), /physical tool/);
  }
  f.bench.machine.batch = cargo(tool(1)); validateProduction(f.s);
  f.bench.machine.batchRecipeId = 'missing'; assert.throws(() => validateProduction(f.s), /committed production recipe/);
  f.bench.machine.batch = {}; assert.throws(() => validateProduction(f.s), /committed production recipe/);
});
