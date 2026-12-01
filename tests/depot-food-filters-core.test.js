import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, pathTo } from '../src/simulation.js';
import { add, extract, initializeStorage, totalResources } from '../src/inventory.js';
import { foodLots, typedFood, planFoodSelection, FOOD_LIFETIME } from '../src/food-lots.js';
import { DEFAULT_DEPOT_FOOD_FILTER, validDepotFoodFilter, normalizeDepotFoodFilter, foodLotAllowed } from '../src/food-filter-rules.js';
import { depotFoodFilterStatus } from '../src/depot-food-filters.js';
import { availableInventory, hasSelectiveFoodClaim } from '../src/inventory-reservations.js';
import { reserveConstruction } from '../src/construction.js';
import { acceptsShipment, setDepotFoodFilter } from '../src/storage.js';
import { haul } from '../src/industry.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const rule = overrides => ({ ...DEFAULT_DEPOT_FOOD_FILTER, ...overrides });
const pos = tile => ({ x: tile.x, y: tile.y, z: tile.z ?? 0 });
const mixed = (...inventories) => inventories.reduce((all, inventory) => add(all, inventory), {});
const meal = (amount, age, quality = 3, extras = {}) => ({ food: amount, _food: [{ amount, age, meal: { id: 'meal-job-999', maker: 'crew-0', quality, created: 0, recipeId: 'fungal_stew', ingredients: { fungalcap: 2 }, ...extras } }] });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(row => row.kind === 'event').map(row => row.event);
function fixture() {
  const s = createGame(), site = s.sites.surface;
  s.jobs = [];
  for (const t of site.tiles) {
    if (t.machine) Object.assign(t.machine, { enabled: false, input: {}, output: {}, batch: {} });
    if (t.stock) t.stock = {};
    if (t.imports) t.imports = {};
    t.drop = null;
  }
  for (const c of s.crew) Object.assign(c, { intent: null, carry: null, delivery: null, x: 8, y: 8, z: 0 });
  const source = at(site, 8, 10), destination = depot(site, 12, 10), c = s.crew[0];
  c.labors.hauling = true;
  source.storage.priority = destination.storage.priority = 3;
  return { s, site, source, destination, c };
}
function depot(site, x, y) {
  const t = at(site, x, y); t.building = 'stockpile'; t.hp = 100; delete t.machine; initializeStorage(t); t.stock = {}; return t;
}
function claim(c, source, destination, amount, kind = 'stock') {
  c.intent = { type: 'haul', target: pos(source), source: kind, items: { food: amount }, destination: { kind: 'stock', target: pos(destination) } };
}
function finish(s, site, c) {
  for (let i = 0; i < 40 && (c.intent || c.carry); i++) haul(s, c, site, pathTo);
  assert.equal(c.intent, null, 'bounded pickup finishes'); assert.equal(c.carry, null, 'bounded delivery finishes');
}

test('food rules validate exact plain descriptors, lists and ranges without invoking getters', () => {
  assert.equal(validDepotFoodFilter(null), true); assert.equal(validDepotFoodFilter(rule()), true);
  let invoked = false;
  const accessor = rule(); Object.defineProperty(accessor, 'kinds', { enumerable: true, get() { invoked = true; return null; } });
  const hidden = rule(); Object.defineProperty(hidden, 'recipes', { value: null, enumerable: false });
  const values = ['ration']; Object.defineProperty(values, '0', { enumerable: true, get() { invoked = true; return 'ration'; } });
  const alias = [];
  for (const invalid of [undefined, [], accessor, hidden, rule({ kinds: values }), rule({ kinds: alias, recipes: alias }), rule({ kinds: ['ration', 'ration'] }), rule({ recipes: ['unknown'] }), rule({ kinds: new Array(1) }), rule({ preparation: 'cooked' }), rule({ minQuality: 1.5 }), rule({ minQuality: 4, maxQuality: 3 }), rule({ minFreshness: NaN }), rule({ minFreshness: 101 }), { ...rule(), extra: 1 }, Object.assign(Object.create({ inherited: true }), rule())]) assert.equal(validDepotFoodFilter(invalid), false);
  assert.equal(invoked, false);
  const input = rule({ kinds: ['sunberry', 'ration'], recipes: ['fungal_stew', 'basic_ration'] }), normalized = normalizeDepotFoodFilter(input);
  assert.deepEqual(normalized.kinds, ['ration', 'sunberry']); assert.deepEqual(normalized.recipes, ['basic_ration', 'fungal_stew']);
  input.kinds.length = 0; assert.equal(normalized.kinds.length, 2); assert.ok(Object.isFrozen(DEFAULT_DEPOT_FOOD_FILTER));
});

test('matching and detached status distinguish raw kind, recipe, quality and inclusive freshness', () => {
  const inventory = mixed({ food: 1 }, typedFood('fungalcap', 2, 1800), meal(3, 1800), meal(4, 1800, 2));
  const filter = rule({ preparation: 'prepared', recipes: ['fungal_stew'], minQuality: 3, maxQuality: 3, minFreshness: 50 });
  const status = depotFoodFilterStatus(inventory, filter);
  assert.deepEqual(status, { rule: filter, matching: 3, rejected: 7 });
  status.rule.recipes.length = 0; assert.deepEqual(filter.recipes, ['fungal_stew']);
  assert.equal(foodLotAllowed({ amount: 1, age: 0 }, rule({ kinds: ['ration'] })), true);
  assert.equal(foodLotAllowed(foodLots(meal(1, 1800.001))[0], filter), false);
  const legacy = foodLots(meal(1, 0))[0]; delete legacy.meal.recipeId; delete legacy.meal.ingredients;
  assert.equal(foodLotAllowed(legacy, filter), false); assert.equal(foodLotAllowed(legacy, rule({ preparation: 'prepared' })), true);
  assert.equal(foodLotAllowed({ amount: 1, age: 0 }, rule({ kinds: [], minQuality: 4 })), false);
  assert.equal(foodLotAllowed({ amount: 1, age: 0, kind: 'fungalcap' }, rule({ recipes: [], minQuality: 4 })), true);
});

test('selectors preserve partial meal metadata, exclusion, typed and original oldest-first behavior', () => {
  const inventory = mixed(typedFood('sunberry', 2, 1000), meal(3, 900), meal(1, 800, 2), { food: 2 });
  const before = structuredClone(inventory), selected = extract(inventory, { food: 1.25 }, { foodFilter: rule({ preparation: 'prepared', minQuality: 3 }) });
  assert.deepEqual(foodLots(selected), [{ ...foodLots(before)[1], amount: 1.25 }]);
  assert.equal(foodLots(inventory).find(l => l.meal?.quality === 3).amount, 1.75);
  assert.equal(selected.food + inventory.food, before.food);
  assert.deepEqual(planFoodSelection(before, 2, false), [foodLots(before)[0]]);
  assert.deepEqual(planFoodSelection(before, 2, { foodFilter: rule() }), [foodLots(before)[0]]);
  assert.equal(planFoodSelection(before, 1, { rawOnly: true, foodFilter: rule({ preparation: 'prepared' }) }), null);
  assert.deepEqual(planFoodSelection(before, 1, { foodKinds: { ration: 1 }, rejectFoodFilter: rule({ kinds: ['sunberry'] }) }), [{ amount: 1, age: 0 }]);
  selected._food[0].meal.ingredients.fungalcap = 9; assert.equal(inventory._food.find(l => l.meal?.quality === 3).meal.ingredients.fungalcap, 2);
});

test('selective meal claims protect exact metadata from generic care extraction', () => {
  const { s, source, destination, c } = fixture(); destination.storage.priority = 5;
  source.stock = mixed(meal(1, 900, 4), meal(2, 900, 1), typedFood('sunberry', 2, 100));
  destination.storage.foodFilter = rule({ preparation: 'prepared', minQuality: 4 }); claim(c, source, destination, 1);
  assert.equal(hasSelectiveFoodClaim(s, 'surface', pos(source), 'stock'), true);
  assert.equal(availableInventory(s, 'surface', pos(source), 'stock', 'food'), 0);
  assert.equal(reserveConstruction(s, 'surface', 11, 10, { food: 1 }, pathTo), null);
  assert.equal(availableInventory(s, 'surface', pos(source), 'stock', 'food', null, { foodKinds: { sunberry: 2 } }), 2);
  assert.equal(source.stock.food, 5);
});

test('exact raw claims block only the reserved prefix of each typed consumer kind', () => {
  const { s, source, destination, c } = fixture(); destination.storage.priority = 5;
  source.stock = mixed(typedFood('fungalcap', 1, 900), typedFood('fungalcap', 2, 100), typedFood('sunberry', 2, 80));
  destination.storage.foodFilter = rule({ kinds: ['fungalcap'] }); claim(c, source, destination, 1);
  assert.equal(availableInventory(s, 'surface', pos(source), 'stock', 'food', null, { foodKinds: { fungalcap: 2 } }), 0);
  assert.equal(availableInventory(s, 'surface', pos(source), 'stock', 'food', null, { foodKinds: { fungalcap: 2, sunberry: 2 } }), 2);
  const reserved = reserveConstruction(s, 'surface', 11, 10, { food: 2 }, pathTo, { foodKinds: { sunberry: 2 } });
  assert.equal(reserved[0].items.food, 2); assert.equal(foodLots(reserved[0].items)[0].kind, 'sunberry');
  assert.equal(source.stock.food, 3);
});

test('partial selective claims expose only physically extractable oldest-first remainder', () => {
  const { s, source, destination, c } = fixture(); destination.storage.priority = 5;
  source.stock = mixed(typedFood('fungalcap', 2, 900), typedFood('fungalcap', 2, 100));
  destination.storage.foodFilter = rule({ kinds: ['fungalcap'] }); claim(c, source, destination, 1.25);
  assert.equal(availableInventory(s, 'surface', pos(source), 'stock', 'food'), .75);
  assert.equal(availableInventory(s, 'surface', pos(source), 'stock', 'food', null, { foodKinds: { fungalcap: 4 } }), .75);
  const consumed = reserveConstruction(s, 'surface', 11, 10, { food: .75 }, pathTo);
  assert.equal(foodLots(consumed[0].items)[0].age, 900); assert.equal(source.stock.food, 3.25);
  assert.equal(availableInventory(s, 'surface', pos(source), 'stock', 'food'), 0);
});

test('neutral or absent rules preserve original reservation behavior and query purity', () => {
  const { s, source, destination, c } = fixture(); destination.storage.priority = 5;
  source.stock = mixed(typedFood('fungalcap', 1, 900), typedFood('fungalcap', 2, 100)); claim(c, source, destination, 1);
  const absent = availableInventory(s, 'surface', pos(source), 'stock', 'food');
  destination.storage.foodFilter = rule();
  const before = JSON.stringify(s);
  assert.equal(hasSelectiveFoodClaim(s, 'surface', pos(source), 'stock'), false);
  assert.equal(availableInventory(s, 'surface', pos(source), 'stock', 'food'), absent);
  assert.equal(JSON.stringify(s), before);
});

test('equal and lower priority food evacuation moves rejected portions without accepted siblings', () => {
  for (const priority of [3, 1]) {
    const { s, site, source, destination, c } = fixture(); destination.storage.priority = priority;
    source.stock = mixed(typedFood('fungalcap', 2, 700), meal(2, 500)); source.storage.foodFilter = rule({ preparation: 'raw' });
    destination.storage.foodFilter = rule({ preparation: 'prepared' }); const before = totalResources(s).food;
    haul(s, c, site, pathTo); assert.equal(c.intent.items.food, 2); assert.equal(c.intent.items._food, undefined);
    finish(s, site, c);
    assert.deepEqual(foodLots(destination.stock), foodLots(meal(2, 500))); assert.deepEqual(source.stock, typedFood('fungalcap', 2, 700));
    assert.equal(totalResources(s).food, before);
  }
});

test('base food rejection evacuates all destination-admitted food even with a source rule', () => {
  const { s, site, source, destination, c } = fixture();
  source.storage.accepted = source.storage.accepted.filter(r => r !== 'food'); source.storage.foodFilter = rule({ preparation: 'prepared' });
  source.stock = mixed(meal(2, 800), typedFood('fungalcap', 2, 500)); destination.storage.foodFilter = rule({ preparation: 'prepared' });
  haul(s, c, site, pathTo); assert.equal(c.intent.items.food, 2); finish(s, site, c);
  assert.equal(destination.stock.food, 2); assert.equal(source.stock.food, 2);
});

test('pickup uses current age and policy changes cancel uncollected claims once', () => {
  const { s, site, source, destination, c } = fixture(); destination.storage.priority = 5;
  source.stock = meal(2, FOOD_LIFETIME / 2); destination.storage.foodFilter = rule({ preparation: 'prepared', minFreshness: 50 }); claim(c, source, destination, 2);
  startRecording(s); source.stock._food[0].age += .01; haul(s, c, site, pathTo);
  assert.equal(c.intent, null); assert.equal(c.carry, null); assert.equal(source.stock.food, 2);
  assert.equal(events(s).filter(event => event.id === 'depot.food_filter.pickup_cancelled').length, 1);
  source.stock = meal(2, 500); source.storage.foodFilter = rule({ preparation: 'raw' }); destination.storage.priority = 3; destination.storage.foodFilter = rule({ preparation: 'prepared' }); claim(c, source, destination, 2);
  assert.equal(setDepotFoodFilter(s, 'surface', source.x, source.y, null), true); assert.equal(c.intent, null);
  assert.equal(events(s).filter(event => event.id === 'depot.food_filter.pickup_cancelled').length, 2);
});

test('mixed filtered food and tools keep physical IDs and full carried metadata through reroute', () => {
  const { s, site, source, destination, c } = fixture(); destination.storage.priority = 5;
  const tool = { id: 'item-991', maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 3, condition: 100, created: 0 };
  source.stock = mixed(typedFood('fungalcap', 1, 900), meal(2, 700), { tools: 1, _items: [tool] });
  source.storage.foodFilter = rule({ preparation: 'raw' }); destination.storage.foodFilter = rule({ preparation: 'prepared' });
  destination.storage.itemFilters = { tools: { kinds: ['mining_tool'], materials: null, minQuality: 3, maxQuality: 4, minCondition: 0, maxCondition: 100 } };
  c.x = source.x; c.y = source.y;
  haul(s, c, site, pathTo); assert.equal(c.carry.food, 2); assert.deepEqual(c.carry._items, [tool]);
  const carried = structuredClone(c.carry), fallback = depot(site, 12, 11); fallback.storage.priority = 3; fallback.storage.foodFilter = rule({ preparation: 'prepared' });
  assert.equal(setDepotFoodFilter(s, 'surface', destination.x, destination.y, rule({ preparation: 'raw' })), true);
  assert.deepEqual(c.carry, carried); finish(s, site, c); assert.deepEqual(fallback.stock, carried);
  assert.deepEqual(source.stock, typedFood('fungalcap', 1, 900)); assert.equal(destination.stock.food, undefined);
});

test('setter detaches and validates without consuming existing stock; full loads need every portion admitted', () => {
  const { s, source } = fixture(); source.stock = mixed(meal(1, 300), typedFood('fungalcap', 1, 200));
  const input = rule({ preparation: 'prepared', recipes: ['fungal_stew'] }); startRecording(s);
  assert.equal(setDepotFoodFilter(s, 'surface', source.x, source.y, input), true); input.recipes.length = 0;
  assert.deepEqual(source.storage.foodFilter.recipes, ['fungal_stew']); assert.equal(source.stock.food, 2);
  assert.equal(setDepotFoodFilter(s, 'surface', source.x, source.y, rule({ minQuality: 8 })), false);
  assert.equal(acceptsShipment(s, 'surface', source, source.stock), false);
  assert.equal(acceptsShipment(s, 'surface', source, meal(1, 300)), true);
  assert.equal(acceptsShipment(s, 'surface', source, { food: 1, _food: [{ amount: 2, age: 100, meal: meal(1, 100)._food[0].meal }] }), false);
  assert.equal(acceptsShipment(s, 'surface', source, meal(1, -100)), false);
  assert.ok(extract(source.stock, { food: 1 })); assert.equal(source.stock.food, 1);
  assert.equal(setDepotFoodFilter(s, 'surface', source.x, source.y, null), true); assert.equal(Object.hasOwn(source.storage, 'foodFilter'), false);
  assert.equal(events(s).filter(event => event.id === 'depot.food_filter.changed').length, 2);
});
