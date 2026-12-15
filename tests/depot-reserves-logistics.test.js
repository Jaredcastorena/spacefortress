import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, pathTo } from '../src/simulation.js';
import { positionOf } from '../src/spatial.js';
import { add, initializeStorage, totalResources, quantity } from '../src/inventory.js';
import { typedFood, foodLots, foodOfKind } from '../src/food-lots.js';
import { reserveConstruction, constructionResources, cancelMaterials } from '../src/construction.js';
import { setDepotReserve } from '../src/storage.js';
import { haul } from '../src/industry.js';
import { productionEligibility, projectedStock } from '../src/production.js';
import { orderResourceRelocation } from '../src/resource-relocation.js';
import { packagedWaterHeat } from '../src/packaged-water.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

function fixture(building = 'refinery') {
  const s = createGame(), site = s.sites.surface; s.jobs = [];
  for (const tile of site.tiles) { if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} }); tile.drop = null; }
  for (const c of s.crew) { Object.assign(c, { intent: null, carry: null, delivery: null, job: null, x: 8, y: 8, z: 0 }); c.labors.hauling = true; }
  const source = at(site, 8, 10), destination = at(site, 12, 10), machine = at(site, 13, 10);
  destination.building = 'stockpile'; delete destination.machine; initializeStorage(destination); destination.stock = {}; destination.storage.priority = 5;
  machine.building = building; delete machine.machine; initializeStorage(machine); machine.machine.enabled = false;
  return { s, site, source, destination, machine, c: s.crew[0] };
}
const configure = (f, resource, minimum, tile = f.source) => setDepotReserve(f.s, 'surface', tile.x, tile.y, resource, minimum, tile.z);
const payment = (f, cost, selector = false) => reserveConstruction(f.s, 'surface', 13, 10, cost, pathTo, selector);
const claim = (f, items) => ({ type: 'haul', target: positionOf(f.source), source: 'stock', items, destination: { kind: 'stock', target: positionOf(f.destination) } });
function finish(f) {
  for (let i = 0; i < 40 && (f.c.intent || f.c.carry); i++) haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.intent, null, 'claim resolves within 40 calls'); assert.equal(f.c.carry, null, 'delivery resolves within 40 calls');
}

test('construction uses one aggregate food budget across all typed ingredients', () => {
  const f = fixture(); add(f.source.stock, typedFood('fungalcap', 2, 100)); add(f.source.stock, typedFood('sunberry', 2, 200)); configure(f, 'food', 2);
  const before = JSON.stringify(f.source.stock), selector = { rawOnly: true, foodKinds: { fungalcap: 2, sunberry: 2 } };
  assert.equal(constructionResources(f.s, 'surface', selector).food, 2);
  assert.equal(payment(f, { food: 4 }, selector), null); assert.equal(JSON.stringify(f.source.stock), before);
  const paid = payment(f, { food: 2 }, { rawOnly: true, foodKinds: { fungalcap: 1, sunberry: 1 } });
  assert.equal(paid.length, 1); assert.equal(paid[0].items.food, 2); assert.equal(f.source.stock.food, 2);
  assert.equal(foodOfKind(paid[0].items, 'fungalcap'), 1); assert.equal(foodOfKind(paid[0].items, 'sunberry'), 1);
  assert.deepEqual(foodLots(paid[0].items).map(lot => lot.age), [200, 100]);
});

test('typed multi-source payment remains atomic and preserves each depot minimum', () => {
  const f = fixture();
  for (const tile of [f.source, f.destination]) { add(tile.stock, typedFood('fungalcap', 2)); add(tile.stock, typedFood('sunberry', 2)); configure(f, 'food', 3, tile); }
  const before = JSON.stringify([f.source.stock, f.destination.stock]);
  assert.equal(payment(f, { food: 3 }, { rawOnly: true, foodKinds: { fungalcap: 1.5, sunberry: 1.5 } }), null);
  assert.equal(JSON.stringify([f.source.stock, f.destination.stock]), before);
  const paid = payment(f, { food: 2 }, { rawOnly: true, foodKinds: { fungalcap: 1, sunberry: 1 } });
  assert.equal(paid.length, 2); assert.equal(f.source.stock.food, 3); assert.equal(f.destination.stock.food, 3);
  assert.equal(paid.reduce((n, part) => n + foodOfKind(part.items, 'fungalcap'), 0), 1);
  assert.equal(paid.reduce((n, part) => n + foodOfKind(part.items, 'sunberry'), 0), 1);
});

test('construction respects concurrent pickup promises without subtracting them twice', () => {
  const f = fixture(); f.source.stock = { ore: 10 }; configure(f, 'ore', 4); f.c.intent = claim(f, { ore: 2 });
  assert.equal(payment(f, { ore: 5 }), null); assert.equal(f.source.stock.ore, 10);
  const paid = payment(f, { ore: 4 }); assert.equal(paid[0].items.ore, 4); assert.equal(f.source.stock.ore, 6); assert.equal(f.c.intent.items.ore, 2);
});

test('failed mixed construction payment cannot partially consume available heat-bearing stock', () => {
  const f = fixture(); f.source.stock = { water: 3, _waterHeat: 900, alloy: 3 }; configure(f, 'water', 2); configure(f, 'alloy', 2);
  const before = JSON.stringify(f.source.stock);
  assert.equal(payment(f, { water: 1, alloy: 2 }), null); assert.equal(JSON.stringify(f.source.stock), before);
  const paid = payment(f, { water: 1, alloy: 1 });
  assert.equal(f.source.stock.water, 2); assert.equal(f.source.stock.alloy, 2);
  assert.equal(packagedWaterHeat(f.source.stock) + packagedWaterHeat(paid[0].items), 900);
});

test('native depot sorting hauls only whole mixed surplus and leaves original lots at the floor', () => {
  const f = fixture(); f.source.stock.ore = 8; add(f.source.stock, typedFood('sunberry', 4, 300)); configure(f, 'ore', 7); configure(f, 'food', 3);
  Object.assign(f.c, positionOf(f.source)); const totals = totalResources(f.s);
  assert.equal(haul(f.s, f.c, f.site, pathTo), true); assert.equal(f.c.carry.ore, 1); assert.equal(f.c.carry.food, 1);
  assert.equal(f.source.stock.ore, 7); assert.equal(f.source.stock.food, 3); finish(f);
  assert.equal(f.destination.stock.ore, 1); assert.equal(f.destination.stock.food, 1); assert.equal(foodLots(f.source.stock)[0].age, 300);
  assert.deepEqual(totalResources(f.s), totals);
});

test('native workstation hauling collects only the unreserved ore surplus', () => {
  const f = fixture(); f.source.stock.ore = 5; configure(f, 'ore', 4); f.machine.machine.enabled = true;
  f.machine.machine.order.priority = 5; Object.assign(f.c, positionOf(f.source));
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.carry.ore, 1); assert.equal(f.c.delivery.kind, 'input'); assert.equal(f.source.stock.ore, 4);
  finish(f); assert.equal(f.machine.machine.input.ore, 1);
  assert.equal(projectedStock(f.s, f.site, 'ore'), 4, 'physical stock targets retain the held ore');
});

test('native multi-ingredient hauling shares the same food floor across recipe kinds', () => {
  const f = fixture('galley'); add(f.source.stock, typedFood('sunberry', 3)); add(f.source.stock, typedFood('curd', 3)); configure(f, 'food', 4);
  f.machine.machine.enabled = true; f.machine.machine.recipeId = 'berry_curd'; f.machine.machine.order.priority = 5;
  Object.assign(f.c, positionOf(f.source)); haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.carry.food, 2); assert.equal(f.source.stock.food, 4); assert.equal(f.c.delivery.kind, 'input');
  assert.equal(Object.values(f.c.intent?.foodKinds || {}).reduce((n, value) => n + value, 0), 0, 'pickup became owned cargo');
  finish(f); assert.equal(f.machine.machine.input.food, 2); assert.equal(quantity(f.source.stock), 4);
});

test('arrival rechecks complete requests after physical loss and never partially extracts a mixed pickup', () => {
  const f = fixture(); f.source.stock = { ore: 8, water: 3, _waterHeat: 900 }; configure(f, 'ore', 4); configure(f, 'water', 2);
  f.c.intent = claim(f, { ore: 4, water: 1 }); f.source.stock.ore = 6; Object.assign(f.c, positionOf(f.source));
  const before = JSON.stringify(f.source.stock); startRecording(f.s); haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.carry, null); assert.equal(f.c.intent, null); assert.equal(JSON.stringify(f.source.stock), before);
  const events = exportRecording(f.s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
  assert.ok(events.some(event => event.id === 'depot.reserve.pickup_cancelled' && event.reason === 'pickup_recheck'));
});

test('paid construction parcels remain independent of a later reserve and cancel back to their physical owner', () => {
  const f = fixture(); f.source.stock.ore = 6; configure(f, 'ore', 4);
  const sources = payment(f, { ore: 2 }), job = { id: 'job-999', site: 'surface', x: 13, y: 10, z: 0, sources, materials: {}, cost: { ore: 2 }, kind: 'build' };
  f.s.jobs.push(job); configure(f, 'ore', 6); assert.equal(job.sources[0].items.ore, 2); assert.equal(f.source.stock.ore, 4);
  cancelMaterials(f.s, job); assert.equal(f.source.stock.ore, 6); assert.equal(f.source.storage.withdrawalReserves.ore, 6);
});

test('workstation readiness caps shared food requirements without reducing physical stock targets', () => {
  const f = fixture('galley'); add(f.source.stock, typedFood('sunberry', 3)); add(f.source.stock, typedFood('curd', 3)); configure(f, 'food', 5);
  f.machine.machine.recipeId = 'berry_curd';
  const requirements = productionEligibility(f.s, f.site, f.machine).requirements.filter(row => row.resource === 'food');
  assert.equal(requirements.reduce((n, row) => n + row.missing, 0), 1);
  assert.equal(projectedStock(f.s, f.site, 'food'), 6);
});

test('immediate resource relocation pays only the surplus and retains its new job custody', () => {
  const f = fixture(); f.source.stock.ore = 5; configure(f, 'ore', 4);
  const args = [{ kind: 'stock', ...positionOf(f.source) }, 'ore'];
  const before = JSON.stringify([f.source.stock, f.s.jobs]);
  const rejected = orderResourceRelocation(f.s, 'surface', ...args, 2, 9, 10, 0);
  assert.equal(rejected.ok, false); assert.equal(JSON.stringify([f.source.stock, f.s.jobs]), before);
  const moved = orderResourceRelocation(f.s, 'surface', ...args, 1, 9, 10, 0);
  assert.equal(moved.ok, true); assert.equal(f.source.stock.ore, 4); assert.equal(moved.job.sources[0].items.ore, 1);
  configure(f, 'ore', 5); assert.equal(moved.job.sources[0].items.ore, 1);
});

function competingFoodFixture() {
  const f = fixture('galley');
  add(f.source.stock, typedFood('glazeegg', 1)); add(f.source.stock, typedFood('fungalcap', 1));
  add(f.destination.stock, typedFood('glazeegg', 1)); configure(f, 'food', 1);
  f.machine.machine.recipeId = 'glaze_omelet'; f.machine.machine.order.priority = 5;
  return f;
}
const competingFoodSelector = () => ({ rawOnly: true, foodKinds: { glazeegg: 1, fungalcap: 1 } });

test('reserve food allocation counts a feasible mixed-source diet instead of exhausting the flexible depot first', () => {
  const f = competingFoodFixture(), before = JSON.stringify(f.s);
  assert.equal(constructionResources(f.s, 'surface', competingFoodSelector()).food, 2);
  assert.equal(JSON.stringify(f.s), before, 'readiness allocation is pure');
});

test('reserve food allocation pays the flexible source for fungus and the dedicated source for egg', () => {
  const f = competingFoodFixture(), paid = payment(f, { food: 2 }, competingFoodSelector());
  assert.ok(paid, 'a legal complete allocation exists');
  const flexible = paid.find(part => part.x === f.source.x && part.y === f.source.y);
  const dedicated = paid.find(part => part.x === f.destination.x && part.y === f.destination.y);
  assert.equal(foodOfKind(flexible.items, 'fungalcap'), 1); assert.equal(foodOfKind(flexible.items, 'glazeegg'), 0);
  assert.equal(foodOfKind(dedicated.items, 'glazeegg'), 1); assert.equal(f.source.stock.food, 1);
  assert.equal(foodOfKind(f.source.stock, 'glazeegg'), 1); assert.equal(f.destination.stock.food || 0, 0);
});

test('reserve food allocation exposes jointly feasible workshop ingredient readiness', () => {
  const f = competingFoodFixture(), before = JSON.stringify(f.s);
  const food = productionEligibility(f.s, f.site, f.machine).requirements.filter(row => row.resource === 'food');
  assert.deepEqual(food.map(row => [row.kind, row.missing]), [['glazeegg', 0], ['fungalcap', 0]]);
  assert.equal(JSON.stringify(f.s), before);
});

test('reserve food allocation hauls a feasible next batch before filling the later batch buffer', () => {
  const f = competingFoodFixture(); f.machine.machine.enabled = true; f.destination.storage.accepted = [];
  Object.assign(f.c, positionOf(f.source)); const before = totalResources(f.s);
  haul(f.s, f.c, f.site, pathTo);
  assert.equal(foodOfKind(f.c.carry, 'fungalcap'), 1, 'flexible surplus supplies the ingredient missing from the other depot');
  assert.equal(foodOfKind(f.c.carry, 'glazeegg'), 0); assert.equal(f.c.delivery.kind, 'input'); finish(f);
  for (let i = 0; i < 20 && !f.c.carry; i++) haul(f.s, f.c, f.site, pathTo);
  assert.equal(foodOfKind(f.c.carry, 'glazeegg'), 1, 'dedicated source supplies the other next-batch ingredient'); finish(f);
  assert.equal(foodOfKind(f.machine.machine.input, 'glazeegg'), 1); assert.equal(foodOfKind(f.machine.machine.input, 'fungalcap'), 1);
  assert.equal(f.source.stock.food, 1); assert.deepEqual(totalResources(f.s), before);
});

test('reserve food allocation subtracts delivered or incoming ingredients before choosing the next pickup kind', () => {
  for (const custody of ['delivered', 'incoming']) {
    const f = competingFoodFixture(); f.machine.machine.enabled = true; f.destination.storage.accepted = [];
    if (custody === 'delivered') { f.destination.stock = {}; add(f.machine.machine.input, typedFood('glazeegg', 1)); }
    else f.s.crew[1].intent = { type: 'haul', target: positionOf(f.destination), source: 'stock', items: { food: 1 }, foodKinds: { glazeegg: 1 }, recipeId: 'glaze_omelet', destination: { kind: 'input', target: positionOf(f.machine), recipeId: 'glaze_omelet' } };
    Object.assign(f.c, positionOf(f.source)); haul(f.s, f.c, f.site, pathTo);
    assert.equal(foodOfKind(f.c.carry, 'fungalcap'), 1, custody); assert.equal(foodOfKind(f.c.carry, 'glazeegg'), 0, custody);
    assert.equal(f.source.stock.food, 1); assert.equal(f.c.delivery.kind, 'input');
  }
});

test('reserve food allocation retains finite partial ingredient hauling when no complete batch is currently possible', () => {
  const f = competingFoodFixture(); f.destination.stock = {}; f.destination.storage.accepted = []; f.machine.machine.enabled = true;
  Object.assign(f.c, positionOf(f.source)); haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.carry.food, 1); assert.equal(f.source.stock.food, 1); assert.equal(f.c.delivery.kind, 'input');
});

test('reserve food allocation leaves ordinary no-reserve two-batch hauling unchanged', () => {
  const f = competingFoodFixture(); configure(f, 'food', 0); f.destination.stock = {}; f.destination.storage.accepted = []; f.machine.machine.enabled = true;
  Object.assign(f.c, positionOf(f.source)); haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.carry.food, 2); assert.equal(foodOfKind(f.c.carry, 'glazeegg'), 1); assert.equal(foodOfKind(f.c.carry, 'fungalcap'), 1);
  assert.equal(f.source.stock.food || 0, 0); assert.equal(f.c.delivery.kind, 'input');
});
