import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, order, pathTo, setLabor } from '../src/simulation.js';
import { BUILDINGS, RECIPES } from '../src/data.js';
import { DEFAULT_MILLING, MILLING_RECIPES, FOOD_KINDS, MEAL_RECIPES, CROPS } from '../src/food-data.js';
import { processRawFood, usesRawFood } from '../src/food-processing.js';
import { add, initializeStorage, totalResources } from '../src/inventory.js';
import { typedFood, foodLots, foodOfKind, validFoodLots, FOOD_LIFETIME } from '../src/food-lots.js';
import { haul, setMachineEnabled } from '../src/industry.js';
import { incomingInventory } from '../src/inventory-reservations.js';
import { recipeFor, productionEligibility, operateMachine, setProductionRecipe, projectedStock, inputBatchesWanted } from '../src/production.js';
import { refreshPower } from '../src/power.js';
import { updateFood } from '../src/spoilage.js';

const milling = () => MILLING_RECIPES[DEFAULT_MILLING];
const mixed = (...inventories) => inventories.reduce((all, inventory) => add(all, inventory), {});
const prepared = (amount, age = 200) => ({ food: amount, _food: [{ amount, age, meal: { id: 'meal-job-999', maker: 'crew-0', quality: 1, created: 0 } }] });
const lotAmountsAndAges = inventory => foodLots(inventory).map(({ amount, age }) => ({ amount, age })).sort((a, b) => a.age - b.age);

function fixture(building = 'grainMill') {
  const s = createGame(), site = s.sites.surface;
  s.jobs = [];
  for (const tile of site.tiles) {
    if (tile.machine) {
      if (tile.building !== 'scrubber') setMachineEnabled(s, site.id, tile.x, tile.y, false);
      tile.machine.input = {}; tile.machine.output = {}; tile.machine.batch = {};
    }
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
  }
  for (const crew of s.crew) {
    crew.intent = null; crew.carry = null; crew.delivery = null; crew.job = null;
    crew.x = 8; crew.y = 8;
    setLabor(s, crew.id, 'production', false);
    setLabor(s, crew.id, 'hauling', true);
  }
  const t = at(site, 12, 10), c = s.crew[0], depot = at(site, 8, 10);
  t.building = building; t.hp = 100; delete t.machine; initializeStorage(t);
  t.cable = { hp: 100, enabled: true }; refreshPower(s, site);
  c.x = 11; c.y = 10; c.skills.production.level = 3; setLabor(s, c.id, 'production', true);
  return { s, site, t, m: t.machine, c, other: s.crew[1], depot };
}

function begin(f) {
  const result = order(f.s, f.site.id, f.t.x, f.t.y, 'operate');
  assert.equal(result.ok, true, result.message);
  const j = result.job;
  f.c.job = j.id; j.worker = f.c.id;
  operateMachine(f.s, f.c, j, f.site, pathTo);
  assert.ok(f.m.progress > 0, 'one native work call commits a batch');
  return j;
}

function finishHaul(f, c = f.c) {
  for (let i = 0; i < 40 && (c.intent || c.carry); i++) haul(f.s, c, f.site, pathTo);
  assert.equal(c.intent, null, 'pickup finishes within forty calls');
  assert.equal(c.carry, null, 'delivery and recovery finish within forty calls');
}

test('grain milling definitions and flour meals append exact finite recipes without replacing old meals', () => {
  assert.equal(DEFAULT_MILLING, 'mill_siltgrain');
  assert.deepEqual(FOOD_KINDS.siltflour, { id: 'siltflour', name: 'Silt flour', origin: 'processed_crop' });
  const { name, cost, work, demand, noise } = BUILDINGS.grainMill;
  assert.deepEqual({ name, cost, work, demand, noise }, { name: 'Grain mill', cost: { alloy: 4, components: 1 }, work: 10, demand: 2, noise: 1 });
  const r = milling();
  for (const [key, expected] of Object.entries({ id: DEFAULT_MILLING, input: { food: 2 }, foodKinds: { siltgrain: 2 }, output: { food: 2 }, outputKind: 'siltflour', duration: 16, minSkill: 0, tier: 1, air: 40, temperature: [5, 35], foodProcessing: true })) assert.deepEqual(r[key], expected, key);
  assert.deepEqual(RECIPES.grainMill, r);
  for (const [id, name, kinds, duration, minSkill, comfort] of [
    ['flour_flatbread', 'Flour flatbread', { siltflour: 2 }, 20, 0, .02],
    ['curd_pastry', 'Curd pastry', { siltflour: 1, curd: 1 }, 28, 3, .06],
  ]) {
    assert.deepEqual(MEAL_RECIPES[id], { id, name, tier: 1 + Math.floor(minSkill / 3), minSkill, input: { food: 2, water: .25 }, output: { food: 2 }, duration, temperature: [5, 35], air: 40, foodKinds: kinds, comfort });
  }
  assert.deepEqual(MEAL_RECIPES.grain_flatbread.foodKinds, { siltgrain: 2 });
  assert.equal(MEAL_RECIPES.grain_flatbread.duration, 26);
  assert.deepEqual(MEAL_RECIPES.curd_bake.foodKinds, { siltgrain: 1, curd: 1 });
  assert.equal(MEAL_RECIPES.curd_bake.duration, 32);
});

test('raw processing returns detached flour lots with each original amount and age', () => {
  const input = mixed(typedFood('siltgrain', .75, 400), typedFood('siltgrain', 1.25, 120));
  const before = structuredClone(input), output = processRawFood(input, milling());
  assert.deepEqual(input, before);
  assert.equal(output.food, 2);
  assert.equal(foodOfKind(output, 'siltflour'), 2);
  assert.equal(validFoodLots(output), true);
  assert.deepEqual(lotAmountsAndAges(output), lotAmountsAndAges(input));
  assert.ok(foodLots(output).every(lot => !lot.meal && lot.kind === 'siltflour'));
  output._food[0].age++;
  assert.deepEqual(input, before, 'returned portions do not alias the paid ingredients');
});

test('raw processing rejects wrong, prepared, incomplete and surplus inputs atomically', () => {
  for (const input of [typedFood('curd', 2, 90), prepared(2), mixed(typedFood('siltgrain', 1), prepared(1)), typedFood('siltgrain', 1.5), typedFood('siltgrain', 3), mixed(typedFood('siltgrain', 2), { water: .25 })]) {
    const before = structuredClone(input);
    assert.throws(() => processRawFood(input, milling()));
    assert.deepEqual(input, before);
  }
  assert.throws(() => processRawFood(typedFood('siltgrain', 2), MEAL_RECIPES.grain_flatbread));
});

test('raw ingredient selection is shared by meals and milling without broadening other machines', () => {
  assert.equal(usesRawFood(milling()), true);
  assert.equal(usesRawFood(MEAL_RECIPES.basic_ration), true);
  assert.equal(usesRawFood(MEAL_RECIPES.flour_flatbread), true);
  assert.equal(usesRawFood(CROPS.siltgrain), false);
  assert.equal(usesRawFood(RECIPES.refinery), false);
  assert.equal(usesRawFood(null), false);
});

test('mill readiness requires two actual raw grain portions and reports that exact ingredient', () => {
  const f = fixture();
  for (const input of [typedFood('siltflour', 2), prepared(2), mixed(typedFood('siltgrain', 1), typedFood('curd', 1))]) {
    f.m.input = input;
    const status = productionEligibility(f.s, f.site, f.t);
    assert.equal(status.blockedCode, 'ingredients');
    const grain = status.requirements.find(r => r.kind === 'siltgrain');
    assert.equal(grain.required, 2);
    assert.equal(grain.delivered, foodOfKind(input, 'siltgrain'));
  }
  f.m.input = typedFood('siltgrain', 2, 80);
  assert.equal(productionEligibility(f.s, f.site, f.t).blockedCode, null);
  f.t.powered = false;
  assert.equal(productionEligibility(f.s, f.site, f.t).blockedCode, 'power');
});

test('native mill hauling claims only its grain requirement once and preserves both lot ages', () => {
  const f = fixture();
  f.m.order = { mode: 'batches', limit: 1, remaining: 1, priority: 3 };
  f.depot.stock = mixed(typedFood('siltgrain', .75, 400), typedFood('siltgrain', 1.25, 120), typedFood('curd', 2, 70), prepared(2));
  const before = totalResources(f.s).food;
  haul(f.s, f.c, f.site, pathTo);
  assert.deepEqual(f.c.intent.foodKinds, { siltgrain: 2 });
  assert.equal(f.c.intent.recipeId, DEFAULT_MILLING);
  assert.equal(f.c.intent.destination.recipeId, DEFAULT_MILLING);
  assert.equal(incomingInventory(f.s, f.site.id, f.c.intent.destination, 'food', 'siltgrain'), 2);
  haul(f.s, f.other, f.site, pathTo);
  assert.equal(f.other.intent, null, 'another hauler cannot promise the same grain demand');
  finishHaul(f);
  assert.equal(foodOfKind(f.m.input, 'siltgrain'), 2);
  assert.deepEqual(lotAmountsAndAges(f.m.input), [{ amount: 1.25, age: 120 }, { amount: .75, age: 400 }]);
  assert.equal(f.depot.stock.food, 4);
  assert.equal(totalResources(f.s).food, before);
});

test('mill ingredient pickup honors source holds both before and after a claim', () => {
  const f = fixture();
  f.m.order = { mode: 'batches', limit: 1, remaining: 1, priority: 3 };
  f.depot.stock = typedFood('siltgrain', 2, 230);
  const before = structuredClone(f.depot.stock);
  f.depot.storage.withdrawalHolds = ['food'];
  assert.equal(productionEligibility(f.s, f.site, f.t).requirements.find(r => r.kind === 'siltgrain').available, 0);
  haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.intent, null);
  f.depot.storage.withdrawalHolds = [];
  haul(f.s, f.c, f.site, pathTo);
  assert.ok(f.c.intent);
  f.depot.storage.withdrawalHolds = ['food'];
  finishHaul(f);
  assert.deepEqual(f.depot.stock, before);
  assert.equal(f.m.input.food, undefined);
});

test('raw flour stock targets ignore other food and count queued then committed output exactly once', () => {
  const f = fixture();
  f.depot.stock = mixed(typedFood('siltflour', 1, 100), typedFood('siltgrain', 8, 90), prepared(2));
  f.m.input = mixed(typedFood('siltgrain', 2, 200), typedFood('siltflour', 1, 80));
  f.m.order = { mode: 'stock', limit: 3, remaining: 0, priority: 1 };
  assert.equal(projectedStock(f.s, f.site, 'food', null, false, milling()), 1);
  assert.equal(inputBatchesWanted(f.s, f.site, f.t), 1);
  const result = order(f.s, f.site.id, f.t.x, f.t.y, 'operate');
  assert.equal(result.ok, true, result.message);
  assert.equal(projectedStock(f.s, f.site, 'food', null, false, milling()), 3);
  f.c.job = result.job.id; result.job.worker = f.c.id;
  operateMachine(f.s, f.c, result.job, f.site, pathTo);
  assert.ok(f.m.progress > 0);
  assert.equal(projectedStock(f.s, f.site, 'food', null, false, milling()), 3);
  assert.equal(inputBatchesWanted(f.s, f.site, f.t), 0);
});

test('mill recipe selection rejects meal identities and preserves its paid batch and progress', () => {
  const f = fixture();
  assert.equal(setProductionRecipe(f.s, f.site.id, f.t.x, f.t.y, DEFAULT_MILLING).ok, true);
  f.m.input = typedFood('siltgrain', 2, 310);
  const j = begin(f), paid = structuredClone(f.m.batch), progress = f.m.progress;
  assert.equal(f.m.batchRecipeId, DEFAULT_MILLING);
  assert.equal(recipeFor(f.t).id, DEFAULT_MILLING);
  assert.equal(setProductionRecipe(f.s, f.site.id, f.t.x, f.t.y, 'flour_flatbread').ok, false);
  assert.equal(setProductionRecipe(f.s, f.site.id, f.t.x, f.t.y, DEFAULT_MILLING).ok, true);
  assert.deepEqual(f.m.batch, paid);
  assert.equal(f.m.progress, progress);
  assert.equal(j.work, 16);
});

test('new flour meal selection keeps the committed recipe while returning incompatible waiting grain', () => {
  const f = fixture('galley');
  assert.equal(setProductionRecipe(f.s, f.site.id, f.t.x, f.t.y, 'flour_flatbread').ok, true);
  f.m.input = mixed(typedFood('siltflour', 2, 180), typedFood('siltgrain', 1, 330), { water: .25 });
  const j = begin(f), paid = structuredClone(f.m.batch), progress = f.m.progress, before = totalResources(f.s);
  assert.equal(setProductionRecipe(f.s, f.site.id, f.t.x, f.t.y, 'curd_pastry').ok, true);
  assert.equal(recipeFor(f.t).id, 'flour_flatbread');
  assert.equal(recipeFor(f.t, 'selected').id, 'curd_pastry');
  assert.equal(f.m.batchRecipeId, 'flour_flatbread');
  assert.equal(j.work, 20);
  assert.deepEqual(f.m.batch, paid);
  assert.equal(f.m.progress, progress);
  assert.deepEqual(foodLots(f.t.drop), [{ kind: 'siltgrain', amount: 1, age: 330 }]);
  assert.deepEqual(totalResources(f.s), before);
});

test('spoiled committed grain cancels its paid milling batch without creating flour', () => {
  const f = fixture();
  f.m.input = typedFood('siltgrain', 2, FOOD_LIFETIME - .1);
  const j = begin(f);
  updateFood(f.s, pathTo);
  assert.equal(f.m.batchRecipeId, undefined);
  assert.equal(f.m.progress, 0);
  assert.deepEqual(f.m.batch, {});
  assert.equal(f.s.jobs.includes(j), false);
  assert.equal(f.c.job, null);
  assert.equal(f.t.drop.waste, 2);
  assert.equal(f.m.output.food, undefined);
});

test('freshly processed flour still spoils according to each inherited grain age', () => {
  const f = fixture();
  f.m.output = processRawFood(mixed(typedFood('siltgrain', .75, FOOD_LIFETIME - .1), typedFood('siltgrain', 1.25, 10)), milling());
  updateFood(f.s, pathTo);
  assert.equal(foodOfKind(f.m.output, 'siltflour'), 1.25);
  assert.equal(f.t.drop.waste, .75);
  assert.equal(foodLots(f.m.output).length, 1);
  assert.ok(foodLots(f.m.output)[0].age > 10);
  assert.ok(foodLots(f.m.output)[0].age < 12);
});
