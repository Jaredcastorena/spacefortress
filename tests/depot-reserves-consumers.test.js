import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, step, pathTo } from '../src/simulation.js';
import { add, initializeStorage, totalResources } from '../src/inventory.js';
import { availableInventory } from '../src/inventory-reservations.js';
import { positionOf } from '../src/spatial.js';
import { publicMealAvailable, publicMealReserve } from '../src/meals.js';
import { foodLots, storeLots } from '../src/food-lots.js';
import { DEFAULT_DEPOT_FOOD_FILTER } from '../src/food-filter-rules.js';
import { suitSupplyGoals, refillSuitFromSupply } from '../src/suit-supply.js';
import { packagedAir, packagedAirHeat, packagedWater, packagedWaterHeat } from '../src/packaged-water.js';
import { parcelHeat as airHeat } from '../src/gas-thermal.js';
import { parcelHeat as waterHeat } from '../src/water-thermal.js';
import { drinkFromTile, drinkingGoals } from '../src/hydration.js';
import { equipTool, advanceToolPickup, equippedTool } from '../src/tools.js';
import { craftKeepsake, collectPossession } from '../src/possessions.js';
import { orderItemRelocation } from '../src/item-relocation.js';
import { orderItemReclamation, itemReclamationStatus } from '../src/item-reclamation.js';
import { productionConditionStock } from '../src/production-conditions.js';
import { constructionProductionDemand } from '../src/construction-demand.js';
import { supplyPolicyPreview } from '../src/supply-stock.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic consumer/accounting boundaries; at most one ordinary tick in a
// case. This file makes no colony endurance or ordinary acquisition claim.
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} differs from ${expected}`);
const reserve = (tile, minimums) => { tile.storage.withdrawalReserves = { ...minimums }; };
const claim = (source, destination, items, kind = 'stock') => ({ type: 'haul', source: kind, target: positionOf(source), items, destination });
const stockTarget = tile => ({ kind: 'stock', target: positionOf(tile) });
const inputTarget = tile => ({ kind: 'input', target: positionOf(tile) });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
function fixture(siteId = 'surface') {
  const s = createGame(74219, { regionSchema: 2 }); s.jobs = [];
  for (const site of Object.values(s.sites)) for (const tile of site.tiles) {
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
    if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} });
  }
  const site = s.sites[siteId], depot = at(site, 8, 10), other = at(site, 12, 11), machine = at(site, 13, 10), c = s.crew[0];
  for (const t of [depot, other]) { Object.assign(t, { building: 'stockpile', hp: 100 }); initializeStorage(t); t.stock = {}; }
  Object.assign(machine, { building: 'toolbench', hp: 100, powered: true }); delete machine.machine; initializeStorage(machine);
  for (const member of s.crew) {
    Object.assign(member, positionOf(depot), { site: siteId, job: null, intent: null, carry: null, delivery: null, hunger: 100, energy: 100, oxygen: 100 });
    for (const labor of Object.keys(member.labors)) member.labors[labor] = false;
    member.life.policy = 'work';
  }
  return { s, site, depot, other, machine, c };
}
function tool(s, inventory, extra = {}) {
  const item = { id: `item-${s.nextItemId++}`, maker: s.crew[0].id, kind: 'mining_tool', material: 'alloy', quality: 2, condition: 73, created: s.tick, ...extra };
  add(inventory, { tools: 1, _items: [item] }); return item;
}
function keepsake(s, inventory) { const parcel = craftKeepsake(s, s.crew[0]); add(inventory, parcel); return parcel._items[0]; }
const policy = extra => ({ site: 'wreck', crewIds: ['crew-2', 'crew-4'], targets: {}, homeReserve: {}, ...extra });

test('meal quantities respect fractions while retaining recovery priority over ordinary claims', () => {
  const f = fixture(); f.depot.stock = { food: 2 }; reserve(f.depot, { food: 1.25 });
  assert.equal(publicMealAvailable(f.s, 'surface', f.depot, 'stock', f.c), false);
  assert.equal(publicMealReserve(f.s, 'surface', f.depot, 'stock'), 0);
  reserve(f.depot, { food: 1 });
  f.s.crew[1].intent = claim(f.depot, stockTarget(f.other), { food: 2 });
  const before = JSON.stringify(f.s);
  assert.equal(publicMealAvailable(f.s, 'surface', f.depot, 'stock', f.c), true);
  assert.equal(publicMealReserve(f.s, 'surface', f.depot, 'stock'), 0);
  assert.equal(JSON.stringify(f.s), before);
});

test('opening a meal leaves its depot floor and preserves the selected oldest food metadata', () => {
  const f = fixture(); f.depot.stock = { food: 2 };
  storeLots(f.depot.stock, [{ amount: 1, age: 120, kind: 'fungalcap' }, { amount: 1, age: 5, kind: 'ration' }]);
  reserve(f.depot, { food: 1 }); f.c.hunger = 15;
  f.c.intent = { type: 'meal', target: null, servings: 0, foodAge: 0 }; step(f.s);
  assert.equal(f.depot.stock.food, 1); assert.equal(f.c.intent.openedFood.food, 1);
  assert.equal(foodLots(f.c.intent.openedFood)[0].kind, 'fungalcap');
  assert.ok(foodLots(f.c.intent.openedFood)[0].age >= 120);
  assert.equal(foodLots(f.depot.stock)[0].kind || 'ration', 'ration');
});

test('selective food claims keep their oldest-first protection under a numeric depot floor', () => {
  const f = fixture(); f.depot.stock = { food: 3, _food: [{ amount: 1, age: 120 }] }; reserve(f.depot, { food: 1 });
  f.other.storage.priority = f.depot.storage.priority + 1;
  f.other.storage.foodFilter = { ...DEFAULT_DEPOT_FOOD_FILTER, preparation: 'raw' };
  f.s.crew[1].intent = claim(f.depot, stockTarget(f.other), { food: 1 });
  assert.equal(publicMealAvailable(f.s, 'surface', f.depot, 'stock', f.c), false);
  assert.equal(availableInventory(f.s, 'surface', positionOf(f.depot), 'stock', 'food', f.c), 0);
});

test('suit refill caps its finite air parcel at the reserve and retains exact proportional heat', () => {
  const f = fixture(); f.depot.stock = packagedAir(2, airHeat(2, 320)); reserve(f.depot, { air: 1.9 }); f.c.oxygen = 12;
  f.s.crew[1].intent = claim(f.depot, stockTarget(f.other), { air: 2 });
  const before = packagedAirHeat(f.depot.stock); startRecording(f.s);
  assert.equal(refillSuitFromSupply(f.s, f.site, f.c, f.depot), true);
  near(f.depot.stock.air, 1.9); near(packagedAirHeat(f.depot.stock), before * .95);
  near(f.c.oxygen, 12.21);
  const event = events(f.s).find(e => e.id === 'crew.suit.refilled'); near(event.air, .1); near(event.airHeat, before * .05);
  near(event.oxygenHeat + event.ventedInertHeat, event.airHeat);
  assert.equal(refillSuitFromSupply(f.s, f.site, f.c, f.depot), false);
  assert.equal(suitSupplyGoals(f.site).some(p => p.x === f.depot.x && p.y === f.depot.y && p.z === f.depot.z), false);
});

test('hydration uses shared availability and keeps the withheld water mass and heat', () => {
  const f = fixture(); f.depot.stock = packagedWater(1, waterHeat(1, 300)); reserve(f.depot, { water: .9 }); f.c.hydration = 20;
  const before = packagedWaterHeat(f.depot.stock), result = drinkFromTile(f.s, f.c, f.site, f.depot);
  near(result.amount, .1); near(result.heat, before * .1); near(f.depot.stock.water, .9); near(packagedWaterHeat(f.depot.stock), before * .9);
  assert.equal(drinkFromTile(f.s, f.c, f.site, f.depot), null); assert.equal(drinkingGoals(f.s, f.c, f.site).length, 0);
});

test('tool reserves retain quantities without assigning a protected item identity', () => {
  for (const selected of [0, 1]) {
    const f = fixture(), items = [tool(f.s, f.depot.stock), tool(f.s, f.depot.stock)]; reserve(f.depot, { tools: 1 });
    assert.equal(equipTool(f.s, f.c.id, 'stock', items[selected].id).ok, true);
    assert.equal(equipTool(f.s, f.s.crew[1].id, 'stock', items[1 - selected].id).ok, false);
    advanceToolPickup(f.s, f.c);
    assert.equal(equippedTool(f.c).id, items[selected].id); assert.equal(f.depot.stock.tools, 1);
    assert.equal(f.depot.stock._items[0].id, items[1 - selected].id);
    assert.equal(equipTool(f.s, f.s.crew[1].id, 'stock', items[1 - selected].id).ok, false);
  }
});

test('pending personal tools recheck the current floor and emit reserve cancellation', () => {
  const f = fixture(), item = tool(f.s, f.depot.stock); assert.equal(equipTool(f.s, f.c.id, 'stock', item.id).ok, true);
  reserve(f.depot, { tools: 1 }); startRecording(f.s); advanceToolPickup(f.s, f.c);
  assert.equal(f.c.intent, null); assert.equal(equippedTool(f.c), null); assert.deepEqual(f.depot.stock._items[0], item);
  assert.equal(events(f.s).filter(e => e.id === 'depot.reserve.pickup_cancelled').length, 1);
});

test('keepsake pickup reserves one quantity and prevents another personal claim consuming the minimum', () => {
  const f = fixture(), first = keepsake(f.s, f.depot.stock), second = keepsake(f.s, f.depot.stock); reserve(f.depot, { keepsakes: 1 });
  f.c.intent = { type: 'leisure', target: null, started: f.s.tick, rested: 0, keepsake: { id: second.id, source: 'stock', target: positionOf(f.depot) } };
  assert.equal(collectPossession(f.s, f.c, f.site, pathTo), true);
  assert.equal(f.c.possessions.inventory._items[0].id, second.id); assert.equal(f.depot.stock._items[0].id, first.id);
  const other = f.s.crew[1]; other.intent = { type: 'leisure', target: null, started: f.s.tick, rested: 0 };
  assert.equal(collectPossession(f.s, other, f.site, pathTo), false); assert.equal(other.intent.keepsake, undefined);
});

test('protected personal custody defers cancellation while a current floor still blocks withdrawal', () => {
  for (const resource of ['tools', 'keepsakes']) {
    const f = fixture(), item = resource === 'tools' ? tool(f.s, f.depot.stock) : keepsake(f.s, f.depot.stock);
    f.c.intent = resource === 'tools' ? { type: 'equipTool', source: 'stock', target: positionOf(f.depot), item: item.id }
      : { type: 'leisure', target: null, started: f.s.tick, rested: 0, keepsake: { id: item.id, source: 'stock', target: positionOf(f.depot) } };
    reserve(f.depot, { [resource]: 1 }); f.c.rescue = { patient: f.s.crew[1].id }; const intent = structuredClone(f.c.intent);
    if (resource === 'tools') advanceToolPickup(f.s, f.c); else collectPossession(f.s, f.c, f.site, pathTo);
    assert.deepEqual(f.c.intent, intent); assert.equal(f.depot.stock[resource], 1); assert.equal(f.c.possessions.inventory[resource] || 0, 0);
  }
});

test('exact relocation and reclamation reject withheld quantities atomically but accept an eligible identity', () => {
  const f = fixture(), first = tool(f.s, f.depot.stock), second = tool(f.s, f.depot.stock);
  const target = at(f.site, 10, 11); Object.assign(target, { terrain: 'floor', building: null, drop: null, fire: null });
  reserve(f.depot, { tools: 2 }); const before = JSON.stringify(f.s);
  assert.equal(orderItemRelocation(f.s, second.id, 'surface', target.x, target.y, target.z).ok, false);
  assert.equal(orderItemReclamation(f.s, second.id, 'surface', f.machine.x, f.machine.y, f.machine.z).ok, false);
  assert.equal(JSON.stringify(f.s), before);
  reserve(f.depot, { tools: 1 });
  assert.equal(orderItemReclamation(f.s, second.id, 'surface', f.machine.x, f.machine.y, f.machine.z).ok, true);
  reserve(f.depot, { tools: 2 });
  assert.match(itemReclamationStatus(f.s, 'surface', f.machine.x, f.machine.y, f.machine.z).blockedReason, /minimum/);
  reserve(f.depot, { tools: 1 }); const totals = totalResources(f.s);
  const ordered = orderItemRelocation(f.s, second.id, 'surface', target.x, target.y, target.z); assert.equal(ordered.ok, true);
  assert.equal(ordered.job.sources[0].items._items[0].id, second.id); assert.equal(f.depot.stock._items[0].id, first.id); assert.deepEqual(totalResources(f.s), totals);
});

test('production readiness caps unclaimed identities and excludes the same claim only once', () => {
  const f = fixture(), a = tool(f.s, f.depot.stock), b = tool(f.s, f.depot.stock), held = tool(f.s, f.depot.stock, { withdrawalHold: true });
  reserve(f.depot, { tools: 1 }); f.c.intent = { type: 'equipTool', source: 'stock', target: positionOf(f.depot), item: b.id };
  const before = JSON.stringify(f.s);
  assert.equal(productionConditionStock(f.s, 'surface', f.machine).tools, 1);
  assert.equal(availableInventory(f.s, 'surface', positionOf(f.depot), 'stock', 'tools'), 1);
  assert.equal(JSON.stringify(f.s), before); assert.deepEqual(f.depot.stock._items.map(item => item.id), [a.id, b.id, held.id]);
});

test('readiness counts claimed inbound surplus against the destination floor once across carriers', () => {
  const f = fixture(); f.depot.stock.alloy = 10; reserve(f.depot, { alloy: 5 });
  f.c.intent = claim(f.depot, inputTarget(f.other), { alloy: 6 });
  Object.assign(f.s.crew[1], { carry: { alloy: 2 }, delivery: stockTarget(f.depot) });
  Object.assign(f.s.crew[2], { carry: { alloy: 3 }, delivery: stockTarget(f.depot) });
  const before = JSON.stringify(f.s), demand = constructionProductionDemand(f.s, 'surface');
  assert.equal(productionConditionStock(f.s, 'surface', f.machine).alloy, 4);
  assert.equal(demand.stock.alloy, 0); assert.equal(demand.stockTransit.alloy, 4); assert.equal(demand.available.alloy, 4);
  assert.equal(JSON.stringify(f.s), before);
});

test('held incoming identities can fill a numeric floor without becoming eligible and order does not matter', () => {
  for (const reverse of [false, true]) {
    const f = fixture(); reserve(f.depot, { tools: 1 });
    const parcels = [{}, {}]; tool(f.s, parcels[0]); tool(f.s, parcels[1], { withdrawalHold: true }); if (reverse) parcels.reverse();
    for (let n = 0; n < 2; n++) Object.assign(f.s.crew[n], { carry: parcels[n], delivery: stockTarget(f.depot) });
    assert.equal(productionConditionStock(f.s, 'surface', f.machine).tools, 1);
  }
});

test('construction does not project any part of a mixed request that violates its source floor', () => {
  const f = fixture(); Object.assign(f.depot.stock, { alloy: 2, components: 2 }); reserve(f.depot, { components: 2 });
  f.c.intent = claim(f.depot, stockTarget(f.other), { alloy: 1, components: 1 });
  const demand = constructionProductionDemand(f.s, 'surface');
  assert.equal(demand.stockTransit.alloy, 0); assert.equal(demand.stockTransit.components, 0);
});

test('standing supply readiness respects both source admission and claimed destination floors', () => {
  const f = fixture('wreck'); f.depot.stock.alloy = 10; reserve(f.depot, { alloy: 5 });
  f.c.intent = claim(f.depot, inputTarget(f.machine), { alloy: 6 });
  Object.assign(f.s.crew[1], { carry: { alloy: 2 }, delivery: stockTarget(f.depot) });
  Object.assign(f.s.crew[2], { carry: { alloy: 3 }, delivery: stockTarget(f.depot) });
  let preview = supplyPolicyPreview(f.s, policy({ targets: { alloy: 10 } }));
  assert.equal(preview.localAvailable.alloy, 0); assert.equal(preview.localStockTransit.alloy, 4); assert.equal(preview.effectiveStock.alloy, 4); assert.equal(preview.deficit.alloy, 6);
  f.s.crew[1].carry = null; f.s.crew[1].delivery = null; f.s.crew[2].carry = null; f.s.crew[2].delivery = null;
  f.c.intent = claim(f.depot, stockTarget(f.other), { alloy: 6 });
  preview = supplyPolicyPreview(f.s, policy({ targets: { alloy: 10 } }));
  assert.equal(preview.localStockTransit.alloy, 0);
});

test('standing supply aggregates held and eligible incoming identities independent of carrier order', () => {
  for (const reverse of [false, true]) {
    const f = fixture('wreck'); reserve(f.depot, { tools: 1 });
    const parcels = [{}, {}]; tool(f.s, parcels[0]); tool(f.s, parcels[1], { withdrawalHold: true }); if (reverse) parcels.reverse();
    for (let n = 0; n < 2; n++) Object.assign(f.s.crew[n], { carry: parcels[n], delivery: stockTarget(f.depot) });
    const preview = supplyPolicyPreview(f.s, policy({ targets: { tools: 2 } }));
    assert.equal(preview.localStockTransit.tools, 1); assert.equal(preview.effectiveStock.tools, 1); assert.equal(preview.deficit.tools, 1);
  }
});
