import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at } from '../src/simulation.js';
import { DEPOT_CAPACITY, RESOURCES } from '../src/data.js';
import { add, reserve, spend, initializeStorage, totalResources } from '../src/inventory.js';
import { positionOf } from '../src/spatial.js';
import { typedFood, foodLots } from '../src/food-lots.js';
import { availableInventory, availableItemInventory, outgoingWithdrawalInventory } from '../src/inventory-reservations.js';
import { depotWithdrawalBudget, depotWithdrawalPermitted, depotReserveStatus, validDepotWithdrawalReserves, DEPOT_RESERVE_RULES } from '../src/depot-reserves.js';
import { setDepotReserve, setDepotHold, cancelDisallowedDepotReservePickup, depotUsage } from '../src/storage.js';
import { spillStorage } from '../src/industry.js';
import { packagedWaterHeat } from '../src/packaged-water.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const tool = (id, held = false) => ({ id: `item-${id}`, maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 2, condition: 80, created: 0, ...(held ? { withdrawalHold: true } : {}) });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
function fixture() {
  const s = createGame(), site = s.sites.surface; s.jobs = [];
  for (const tile of site.tiles) { if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} }); tile.drop = null; }
  for (const c of s.crew) Object.assign(c, { intent: null, carry: null, delivery: null, job: null, x: 8, y: 8, z: 0 });
  const source = at(site, 8, 10), destination = at(site, 12, 10);
  destination.building = 'stockpile'; delete destination.machine; initializeStorage(destination); destination.stock = {};
  return { s, site, source, destination, c: s.crew[0] };
}
const configure = (f, resource, minimum) => setDepotReserve(f.s, f.site.id, f.source.x, f.source.y, resource, minimum, f.source.z);
const claim = (f, items) => ({ type: 'haul', target: positionOf(f.source), source: 'stock', items, destination: { kind: 'stock', target: positionOf(f.destination) } });
const available = (f, resource, exclude = null, selector = false) => availableInventory(f.s, f.site.id, positionOf(f.source), 'stock', resource, exclude, selector);

test('reserve maps require exact positive canonical amounts without executing accessors', () => {
  let invoked = false;
  const accessor = {}; Object.defineProperty(accessor, 'food', { enumerable: true, get() { invoked = true; return 1; } });
  const hidden = {}; Object.defineProperty(hidden, 'food', { value: 1 });
  for (const value of [null, undefined, {}, [], { food: 0 }, { food: -1 }, { food: Infinity }, { food: NaN }, { food: 321 }, { tools: .5 }, { keepsakes: 1.5 }, { unknown: 1 }, accessor, hidden, { [Symbol('food')]: 1 }, Object.assign(Object.create({ extra: 1 }), { food: 1 })]) assert.equal(validDepotWithdrawalReserves(value), false);
  assert.equal(invoked, false); assert.equal(validDepotWithdrawalReserves({ water: .125, tools: 2, food: 320 }), true);
  assert.equal(validDepotWithdrawalReserves(Object.assign(Object.create(null), { ore: 2 })), true);
  assert.equal(DEPOT_RESERVE_RULES.maximum, DEPOT_CAPACITY); assert.deepEqual(DEPOT_RESERVE_RULES.resources, RESOURCES);
});

test('pure budgets combine physical floors, claims and holds while preserving scratch metadata', () => {
  const tile = { building: 'stockpile', stock: { ore: 10, food: 4, _food: [{ kind: 'sunberry', amount: 4, age: 5 }] }, drop: { ore: 6 }, storage: { withdrawalReserves: { ore: 4 } } };
  const before = JSON.stringify(tile);
  assert.equal(depotWithdrawalBudget(tile, 'stock', 'ore'), 6);
  assert.equal(depotWithdrawalBudget(tile, 'stock', 'ore', tile.stock, 2), 4);
  assert.equal(depotWithdrawalBudget(tile, 'stock', 'ore', { ore: 5 }), 1);
  assert.equal(depotWithdrawalBudget(tile, 'drop', 'ore'), 6);
  assert.equal(depotWithdrawalPermitted(tile, 'stock', { ore: 6, food: 4 }), true);
  assert.equal(depotWithdrawalPermitted(tile, 'stock', { ore: 6.001, food: 1 }), false);
  assert.equal(JSON.stringify(tile), before);
  tile.storage.withdrawalHolds = ['ore']; assert.equal(depotWithdrawalBudget(tile, 'stock', 'ore'), 0);
  tile.pileHolds = ['ore']; assert.equal(depotWithdrawalBudget(tile, 'drop', 'ore'), 0);
});

test('status reports detached physical surplus before claims without changing totals or capacity', () => {
  const f = fixture(); f.source.stock = { ore: 7, water: 2 }; configure(f, 'ore', 4); configure(f, 'water', 3);
  f.c.intent = claim(f, { ore: 2 }); const before = JSON.stringify(f.s), physical = totalResources(f.s), capacity = depotUsage(f.s, 'surface', f.source);
  const view = depotReserveStatus(f.source);
  assert.deepEqual(view, { minimums: { ore: 4, water: 3 }, quantities: { ore: 7, water: 2 }, surplus: { ore: 3, water: 0 } });
  view.minimums.ore = 99; view.quantities.water = 99; view.surplus.ore = 99;
  assert.equal(JSON.stringify(f.s), before); assert.deepEqual(totalResources(f.s), physical); assert.deepEqual(depotUsage(f.s, 'surface', f.source), capacity);
  assert.equal(depotReserveStatus({ building: 'dock' }), null); assert.deepEqual(depotReserveStatus(f.destination), { minimums: {}, quantities: {}, surplus: {} });
});

test('native configuration is atomic, emits only real changes and removes empty policy maps', () => {
  const f = fixture(); f.source.stock.ore = 7; startRecording(f.s); const rng = f.s.rng;
  assert.equal(configure(f, 'ore', 4).ok, true); const first = f.source.storage.withdrawalReserves;
  assert.equal(configure(f, 'water', .25).ok, true); assert.deepEqual(first, { ore: 4 });
  configure(f, 'water', .25); const before = JSON.stringify(f.s);
  for (const [resource, n] of [['ore', -1], ['ore', 321], ['ore', NaN], ['ore', '4'], ['tools', .5], ['keepsakes', .5], ['missing', 1]]) {
    assert.equal(configure(f, resource, n).ok, false); assert.equal(JSON.stringify(f.s), before);
  }
  for (const args of [['missing', 8, 10, 'ore', 1], ['surface', 8, 10, 'ore', 1, 99], ['surface', 0, 0, 'ore', 1]]) {
    assert.equal(setDepotReserve(f.s, ...args).ok, false); assert.equal(JSON.stringify(f.s), before);
  }
  configure(f, 'ore', 0); configure(f, 'water', 0); assert.equal(Object.hasOwn(f.source.storage, 'withdrawalReserves'), false);
  const changed = events(f.s).filter(event => event.id === 'depot.reserve.changed');
  assert.equal(changed.length, 4); assert.deepEqual([changed[0].before, changed[0].after, changed[0].stored, changed[0].withdrawable], [0, 4, 7, 3]);
  assert.equal(changed[0].entity, 'tile:surface:8:10'); assert.equal(changed[0].site, 'site:surface'); assert.equal(changed[0].z, 0); assert.equal(f.s.rng, rng);
});

test('numeric queries subtract simultaneous promises once and exclude the collecting owner', () => {
  const f = fixture(); f.source.stock.ore = 10; configure(f, 'ore', 4);
  f.s.crew[0].intent = claim(f, { ore: 2 }); f.s.crew[1].intent = claim(f, { ore: 1 });
  assert.equal(available(f, 'ore'), 3); assert.equal(available(f, 'ore', f.c), 5);
  assert.equal(outgoingWithdrawalInventory(f.s, 'surface', positionOf(f.source), 'stock', 'ore'), 3);
  f.s.crew[1].carry = { ore: 1 }; assert.equal(available(f, 'ore'), 4, 'carried cargo is no longer a source promise');
});

test('item floors cap quantities while leaving every unclaimed identity selectable', () => {
  const f = fixture(); f.source.stock = { tools: 5, _items: [tool(1, true), tool(2), tool(3), tool(4), tool(5)] }; configure(f, 'tools', 3);
  const candidates = availableItemInventory(f.s, 'surface', positionOf(f.source), 'stock', f.source.stock);
  assert.equal(candidates.tools, 4); assert.equal(candidates._items.length, 4); assert.equal(available(f, 'tools'), 2);
  f.c.intent = { type: 'equipTool', target: positionOf(f.source), source: 'stock', item: 'item-5' };
  assert.equal(available(f, 'tools'), 1); assert.equal(available(f, 'tools', f.c), 2);
  assert.equal(outgoingWithdrawalInventory(f.s, 'surface', positionOf(f.source), 'stock', 'tools'), 1);
  const unclaimed = availableItemInventory(f.s, 'surface', positionOf(f.source), 'stock', f.source.stock);
  assert.deepEqual(unclaimed._items.map(item => item.id), ['item-2', 'item-3', 'item-4']);
  assert.equal(depotWithdrawalPermitted(f.source, 'stock', { tools: 2, _items: [tool(2), tool(4)] }), true);
});

test('generic, typed and filtered food availability shares the physical quantity floor', () => {
  const f = fixture(); add(f.source.stock, typedFood('fungalcap', 3, 100)); add(f.source.stock, typedFood('sunberry', 3, 200)); configure(f, 'food', 4);
  const before = foodLots(f.source.stock);
  for (const selector of [false, true, { rawOnly: true, foodKinds: { fungalcap: 3 } }, { foodFilter: { preparation: 'raw', kinds: ['sunberry'], recipes: null, minQuality: 1, maxQuality: 4, minFreshness: 0 } }]) assert.equal(available(f, 'food', null, selector), 2);
  assert.deepEqual(foodLots(f.source.stock), before); assert.equal(f.source.stock.food, 6);
  setDepotHold(f.s, 'surface', 8, 10, 'food', true); assert.equal(available(f, 'food'), 0);
});

test('mixed direct payments fail atomically and spend only surplus from each actual source', () => {
  const f = fixture(); f.source.stock = { ore: 6, alloy: 2 }; f.destination.stock = { ore: 2 }; configure(f, 'ore', 4);
  const before = JSON.stringify([f.source.stock, f.destination.stock]);
  assert.equal(reserve(f.s, { alloy: 1, ore: 5 }), null); assert.equal(JSON.stringify([f.source.stock, f.destination.stock]), before);
  const paid = reserve(f.s, { ore: 4, alloy: 1 }); assert.equal(paid.reduce((n, source) => n + (source.items.ore || 0), 0), 4);
  assert.equal(f.source.stock.ore, 4); assert.equal(f.destination.stock.ore || 0, 0); assert.equal(spend(f.s, { ore: .01 }), false);
});

test('fractional parcel payment preserves exact remaining heat and mass at its floor', () => {
  const f = fixture(); f.source.stock = { water: 3, _waterHeat: 900 }; configure(f, 'water', 1.5);
  const before = packagedWaterHeat(f.source.stock), paid = reserve(f.s, { water: 1.5 });
  assert.equal(paid.length, 1); assert.equal(paid[0].items.water, 1.5); assert.equal(f.source.stock.water, 1.5);
  assert.equal(packagedWaterHeat(paid[0].items) + packagedWaterHeat(f.source.stock), before);
  assert.equal(reserve(f.s, { water: .01 }), null);
});

test('raising a floor releases excess uncollected promises while preserving paid and carried custody', () => {
  const f = fixture(); f.source.stock.ore = 10;
  f.s.crew[0].intent = claim(f, { ore: 3 }); f.s.crew[1].intent = claim(f, { ore: 3 });
  f.s.crew[2].carry = { ore: 2 }; f.s.crew[2].delivery = { kind: 'stock', target: positionOf(f.destination) };
  f.s.jobs = [{ id: 'job-999', kind: 'build', site: 'surface', x: 9, y: 10, z: 0, sources: [{ ...positionOf(f.source), kind: 'stock', items: { ore: 2 } }], materials: { alloy: 1 } }];
  const owned = JSON.stringify([f.s.jobs, f.s.crew[2].carry, f.s.crew[2].delivery]); startRecording(f.s); configure(f, 'ore', 5);
  assert.equal(f.s.crew[0].intent, null); assert.equal(f.s.crew[1].intent.items.ore, 3); assert.equal(f.source.stock.ore, 10);
  assert.equal(JSON.stringify([f.s.jobs, f.s.crew[2].carry, f.s.crew[2].delivery]), owned);
  const cancelled = events(f.s).filter(event => event.id === 'depot.reserve.pickup_cancelled'); assert.equal(cancelled.length, 1);
  assert.equal(cancelled[0].actor, f.c.id); assert.equal(cancelled[0].source.entity, 'tile:surface:8:10');
});

test('native cancellation preserves active airlock and rescue custody until final pickup recheck', () => {
  for (const boundary of ['airlockTraversal', 'rescue']) {
    const f = fixture(); f.source.stock.ore = 5; f.c.intent = claim(f, { ore: 2 }); f.c[boundary] = { active: true };
    const before = structuredClone(f.c.intent); configure(f, 'ore', 5); assert.deepEqual(f.c.intent, before);
    f.c[boundary] = null; assert.equal(cancelDisallowedDepotReservePickup(f.s, f.c, 'pickup_recheck'), true); assert.equal(f.c.intent, null);
  }
});

test('reserves do not protect material from destructive spill or change conservation totals', () => {
  const f = fixture(); f.source.stock = { ore: 5, water: 2, _waterHeat: 600 }; configure(f, 'ore', 5); configure(f, 'water', 2);
  const before = totalResources(f.s); spillStorage(f.source);
  assert.equal(f.source.stock, undefined); assert.equal(f.source.storage, undefined); assert.equal(f.source.drop.ore, 5); assert.equal(f.source.drop.water, 2);
  assert.deepEqual(totalResources(f.s), before);
});
