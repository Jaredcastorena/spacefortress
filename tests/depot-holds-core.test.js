import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, pathTo } from '../src/simulation.js';
import { RESOURCES } from '../src/data.js';
import { tileAt } from '../src/spatial.js';
import { add, initializeStorage, totalResources, syncResources, reserve, spend } from '../src/inventory.js';
import { typedFood, FOOD_LIFETIME } from '../src/food-lots.js';
import { updateFood } from '../src/spoilage.js';
import { availableInventory } from '../src/inventory-reservations.js';
import { constructionResources, reserveConstruction, fetchMaterials, cancelMaterials } from '../src/construction.js';
import { haul, spillStorage } from '../src/industry.js';
import { projectedStock } from '../src/production.js';
import { productionConditionStock, productionConditionsStatus, setProductionConditions } from '../src/production-conditions.js';
import { acceptsShipment, depotUsage, setDepotHold, cancelHeldDepotPickup } from '../src/storage.js';
import { validDepotWithdrawalHolds, normalizeDepotWithdrawalHolds, depotResourceHeld, depotWithdrawalAllowed, depotHoldStatus } from '../src/depot-holds.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const pos = t => ({ x: t.x, y: t.y, z: t.z ?? 0 });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(row => row.event).map(row => row.event);
const claim = (source, destination, items, kind = 'stock') => ({ type: 'haul', target: pos(source), source: kind, items, destination: { kind: 'stock', target: pos(destination) } });
const hold = (f, resource, enabled = true, tile = f.source) => setDepotHold(f.s, f.site.id, tile.x, tile.y, resource, enabled, tile.z);
function fixture() {
  const s = createGame(), site = s.sites.surface;
  s.jobs = [];
  for (const tile of site.tiles) {
    if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} });
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
  }
  for (const c of s.crew) { Object.assign(c, { intent: null, carry: null, delivery: null, job: null, x: 8, y: 8, z: 0 }); c.labors.hauling = true; }
  const source = at(site, 8, 10), destination = at(site, 12, 10), machine = at(site, 13, 10);
  destination.building = 'stockpile'; destination.hp = 100; delete destination.machine; initializeStorage(destination); destination.stock = {};
  destination.storage.priority = 5;
  return { s, site, source, destination, machine, c: s.crew[0] };
}
function finish(f) {
  for (let i = 0; i < 40 && (f.c.intent || f.c.carry); i++) haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.intent, null); assert.equal(f.c.carry, null);
}

test('hold arrays reject hidden shape and accessors; canonical status is detached and source-specific', () => {
  let invoked = false;
  const accessor = ['food']; Object.defineProperty(accessor, '0', { enumerable: true, get() { invoked = true; return 'food'; } });
  const hidden = ['food']; Object.defineProperty(hidden, '0', { value: 'food', enumerable: false });
  const symbol = ['food']; symbol[Symbol('extra')] = true;
  for (const invalid of [null, undefined, {}, 'food', ['unknown'], ['food', 'food'], new Array(1), accessor, hidden, symbol,
    Object.assign(['food'], { extra: true }), Object.setPrototypeOf(['food'], null)]) assert.equal(validDepotWithdrawalHolds(invalid), false);
  assert.equal(invoked, false); assert.equal(validDepotWithdrawalHolds([]), true);
  const input = [...RESOURCES].reverse(), normalized = normalizeDepotWithdrawalHolds(input);
  input.length = 0; assert.deepEqual(normalized, RESOURCES);
  const tile = { building: 'stockpile', storage: { withdrawalHolds: ['food', 'ore'] }, stock: { food: 4, ore: 2 } };
  const status = depotHoldStatus(tile); assert.deepEqual(status, { resources: ['ore', 'food'], quantities: { ore: 2, food: 4 } });
  status.resources.length = 0; status.quantities.food = 0;
  assert.equal(depotResourceHeld(tile, 'food'), true); assert.equal(depotWithdrawalAllowed(tile, 'stock', 'food'), false);
  for (const kind of ['input', 'output', 'drop', 'imports']) assert.equal(depotWithdrawalAllowed(tile, kind, 'food'), true);
  assert.equal(depotResourceHeld({ ...tile, building: 'dock' }, 'food'), false);
  assert.equal(depotHoldStatus(tile).quantities.food, 4);
});

test('setter emits detached changes once, rejects atomically and removes the last hold', () => {
  const f = fixture(); f.source.stock = { ore: 7 }; startRecording(f.s);
  assert.equal(hold(f, 'ore').ok, true); const first = f.source.storage.withdrawalHolds;
  assert.equal(hold(f, 'food').ok, true); assert.deepEqual(first, ['ore']);
  assert.equal(hold(f, 'food').ok, true);
  const before = JSON.stringify(f.s);
  for (const args of [['missing', 8, 10, 'food', true], ['surface', 0, 0, 'food', true], ['surface', 8, 10, 'unknown', true], ['surface', 8, 10, 'food', 1]]) {
    assert.equal(setDepotHold(f.s, ...args).ok, false); assert.equal(JSON.stringify(f.s), before);
  }
  assert.equal(hold(f, 'ore', false).ok, true); assert.equal(hold(f, 'food', false).ok, true);
  assert.equal(Object.hasOwn(f.source.storage, 'withdrawalHolds'), false);
  const changes = events(f.s).filter(e => e.id === 'depot.hold.changed');
  assert.equal(changes.length, 4); assert.deepEqual(changes[0].before, []); assert.deepEqual(changes[0].after, ['ore']);
  assert.equal(changes[0].entity, 'tile:surface:8:10'); assert.equal(f.source.stock.ore, 7);
  f.source.storage.withdrawalHolds = []; hold(f, 'food', false); assert.equal(Object.hasOwn(f.source.storage, 'withdrawalHolds'), false);
});

test('availability blocks generic, typed, filtered food and items without changing physical totals or stock targets', () => {
  const f = fixture(); add(f.source.stock, typedFood('fungalcap', 4)); add(f.source.stock, { food: 2 }); f.source.stock.ore = 8;
  f.source.stock.tools = 1; f.source.stock._items = [{ id: 'item-1', maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 2, condition: 100, created: 0 }];
  const before = totalResources(f.s); syncResources(f.s); const stock = { ...f.s.resources };
  hold(f, 'food'); hold(f, 'tools');
  for (const selector of [false, true, { rawOnly: true, foodKinds: { fungalcap: 4 } }, { foodFilter: { preparation: 'raw' } }])
    assert.equal(availableInventory(f.s, 'surface', pos(f.source), 'stock', 'food', null, selector), 0);
  assert.equal(availableInventory(f.s, 'surface', pos(f.source), 'stock', 'tools'), 0);
  assert.equal(availableInventory(f.s, 'surface', pos(f.source), 'stock', 'ore'), 8);
  assert.equal(constructionResources(f.s).food, 0); assert.equal(projectedStock(f.s, f.site, 'food'), 6);
  syncResources(f.s); assert.deepEqual(f.s.resources, stock); assert.deepEqual(totalResources(f.s), before);
  f.source.drop = typedFood('fungalcap', 1);
  assert.equal(availableInventory(f.s, 'surface', pos(f.source), 'drop', 'food'), 1);
  hold(f, 'food', false); assert.equal(availableInventory(f.s, 'surface', pos(f.source), 'stock', 'food'), 6);
});

test('reserve and immediate spend exclude held resource from both extraction and exact-amount fallback', () => {
  const f = fixture(); f.source.stock = { ore: 5, alloy: 4 }; f.destination.stock = { ore: .02 };
  hold(f, 'ore'); const before = JSON.stringify([f.source.stock, f.destination.stock]);
  assert.equal(reserve(f.s, { alloy: 2, ore: .03 }), null); assert.equal(JSON.stringify([f.source.stock, f.destination.stock]), before);
  assert.equal(spend(f.s, { ore: 1 }), false);
  assert.deepEqual(reserve(f.s, { ore: .02 }).map(source => source.items), [{ ore: .02 }]);
  assert.equal(f.source.stock.ore, 5); assert.equal(spend(f.s, { alloy: 1 }), true);
  f.source.stock.ore = .03; f.destination.stock.ore = .02; hold(f, 'ore', false);
  assert.equal(reserve(f.s, { ore: .05 }).length, 2, 'valid rounding remainder remains accepted');
});

test('mixed depot haul offers omit held resource while preserving the rest and incoming delivery', () => {
  const f = fixture(); f.source.stock = { ore: 3, alloy: 2 }; hold(f, 'ore'); Object.assign(f.c, pos(f.source));
  const before = totalResources(f.s); haul(f.s, f.c, f.site, pathTo);
  assert.deepEqual(f.c.carry, { alloy: 2 }); assert.equal(f.source.stock.ore, 3); finish(f);
  assert.equal(f.destination.stock.alloy, 2); assert.deepEqual(totalResources(f.s), before);
  hold(f, 'ore', true, f.destination); f.c.carry = { ore: 1 }; f.c.delivery = { kind: 'stock', target: pos(f.destination) }; Object.assign(f.c, pos(f.destination));
  assert.equal(acceptsShipment(f.s, 'surface', f.destination, f.c.carry, f.c), true);
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.destination.stock.ore, 1); assert.equal(f.c.carry, null);
});

test('mixed uncollected promise releases wholly and direct policy edits are rechecked at pickup', () => {
  const f = fixture(); f.source.stock = { ore: 3, alloy: 2 }; startRecording(f.s);
  f.c.intent = claim(f.source, f.destination, { ore: 3, alloy: 2 }); hold(f, 'ore');
  assert.equal(f.c.intent, null); assert.equal(f.c.carry, null);
  const cancelled = events(f.s).find(e => e.id === 'depot.hold.pickup_cancelled');
  assert.equal(cancelled.actor, f.c.id); assert.equal(cancelled.resource, 'ore'); assert.equal(cancelled.source.entity, 'tile:surface:8:10');
  f.c.intent = claim(f.source, f.destination, { ore: 3, alloy: 2 }); Object.assign(f.c, pos(f.source));
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.carry, null); assert.equal(f.c.intent, null); assert.deepEqual(f.source.stock, { ore: 3, alloy: 2 });
});

test('hold releases tool and keepsake promises but defers active service owners and keeps cargo', () => {
  const f = fixture(), [tool, keepsake, protectedCrew] = f.s.crew; startRecording(f.s);
  tool.intent = { type: 'equipTool', target: pos(f.source), source: 'stock', item: 'item-1' };
  keepsake.intent = { type: 'leisure', rested: 0, searchedKeepsake: true, keepsake: { target: pos(f.source), source: 'stock', id: 'item-2' } };
  protectedCrew.intent = claim(f.source, f.destination, { tools: 1 }); protectedCrew.airlockTraversal = { controller: 'native-owner' };
  hold(f, 'tools'); hold(f, 'keepsakes');
  assert.equal(tool.intent, null); assert.equal(keepsake.intent.type, 'leisure'); assert.equal(keepsake.intent.keepsake, undefined);
  assert.ok(protectedCrew.intent); protectedCrew.airlockTraversal = null; protectedCrew.rescue = { patient: 'native-owner' };
  assert.equal(cancelHeldDepotPickup(f.s, protectedCrew), false); protectedCrew.rescue = null;
  protectedCrew.carry = { tools: 1 }; assert.equal(cancelHeldDepotPickup(f.s, protectedCrew), false); assert.deepEqual(protectedCrew.carry, { tools: 1 });
  protectedCrew.carry = null; assert.equal(cancelHeldDepotPickup(f.s, protectedCrew), true);
  assert.equal(events(f.s).filter(e => e.id === 'depot.hold.pickup_cancelled').length, 3);
});

test('machine and life-support pickup planning skips held inputs and preexisting input claims recheck', () => {
  const f = fixture(), scrubber = at(f.site, 7, 7); f.destination.storage.accepted = [];
  f.source.stock = { air: 5, ore: 2 }; scrubber.machine.enabled = true; f.machine.machine.enabled = true;
  hold(f, 'air'); Object.assign(f.c, pos(f.source)); haul(f.s, f.c, f.site, pathTo);
  assert.deepEqual(f.c.carry, { ore: 2 }); assert.equal(f.source.stock.air, 5); finish(f);
  f.c.intent = { ...claim(f.source, scrubber, { air: 5 }), destination: { kind: 'input', target: pos(scrubber) } }; Object.assign(f.c, pos(f.source));
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.carry, null); assert.equal(f.c.intent, null); assert.deepEqual(scrubber.machine.input, {});
  hold(f, 'air', false); haul(f.s, f.c, f.site, pathTo); assert.deepEqual(f.c.carry, { air: 5 });
  hold(f, 'air'); finish(f); assert.equal(scrubber.machine.input.air, 5, 'already collected input remains deliverable');
});

test('construction reservation refuses held material and later holds preserve paid parcels and refunds', () => {
  const f = fixture(); f.source.stock = { alloy: 10 }; hold(f, 'alloy');
  assert.equal(reserveConstruction(f.s, 'surface', 11, 14, { alloy: 3 }, pathTo), null);
  hold(f, 'alloy', false); const sources = reserveConstruction(f.s, 'surface', 11, 14, { alloy: 3 }, pathTo);
  assert.equal(sources.length, 1); const job = { id: 'job-999', kind: 'build', site: 'surface', x: 11, y: 14, z: 0, sources, materials: {} }; f.s.jobs.push(job);
  hold(f, 'alloy'); assert.equal(depotHoldStatus(f.source).quantities.alloy, 7); assert.equal(depotUsage(f.s, 'surface', f.source).reserved, 3);
  Object.assign(f.c, pos(f.source)); fetchMaterials(f.s, f.c, job, f.site, pathTo);
  assert.deepEqual(f.c.carry, { alloy: 3 }); assert.deepEqual(job.sources[0].items, {});
  add(job.sources[0].items, f.c.carry); f.c.carry = null; f.c.delivery = null; cancelMaterials(f.s, job);
  assert.equal(f.source.stock.alloy, 10); assert.equal(depotResourceHeld(f.source, 'alloy'), true);
});

test('start conditions exclude held depots but count own inputs and eligible carried cargo exactly once', () => {
  const f = fixture(); f.source.stock = { ore: 8 }; f.machine.machine.input = { ore: 2 };
  f.c.carry = { ore: 1 }; f.c.delivery = { kind: 'input', target: pos(f.machine) };
  f.s.crew[1].intent = { ...claim(f.source, f.machine, { ore: 3 }), destination: { kind: 'input', target: pos(f.machine) } };
  hold(f, 'ore'); setProductionConditions(f.s, 'surface', f.machine.x, f.machine.y, [{ resource: 'ore', operator: 'at_least', amount: 4 }]);
  assert.equal(productionConditionStock(f.s, 'surface', f.machine).ore, 3);
  assert.equal(productionConditionsStatus(f.s, 'surface', f.machine.x, f.machine.y).met, false);
  f.machine.machine.batch = { ore: 1 }; assert.equal(productionConditionsStatus(f.s, 'surface', f.machine.x, f.machine.y).committed, true);
  assert.equal(f.source.stock.ore, 8); assert.deepEqual(f.c.carry, { ore: 1 });
});

test('holds bind exact site, deck and stock slot while physical spoilage and dismantle retain native effects', () => {
  const f = fixture(); f.source.stock = typedFood('fungalcap', 2, FOOD_LIFETIME - 1e-9); hold(f, 'food');
  updateFood(f.s); assert.equal(f.source.stock.food || 0, 0); assert.equal(f.source.stock.waste, 2);
  f.source.stock.ore = 4; hold(f, 'ore'); spillStorage(f.source); assert.equal(f.source.drop.ore, 4); assert.equal(f.source.storage, undefined);
  const size = 2, levels = [{ z: 0 }, { z: 1 }], tiles = levels.flatMap(({ z }) => Array.from({ length: 4 }, (_, i) => ({ x: i % 2, y: Math.floor(i / 2), z, building: 'stockpile', stock: { ore: 2 }, storage: { accepted: ['ore'], priority: 3, limits: {} } })));
  const site = { id: 'deck', size, levels, tiles }, state = { sites: { deck: site }, crew: [], jobs: [] };
  setDepotHold(state, 'deck', 0, 0, 'ore', true, 1);
  assert.equal(availableInventory(state, 'deck', { x: 0, y: 0, z: 1 }, 'stock', 'ore'), 0);
  assert.equal(availableInventory(state, 'deck', { x: 0, y: 0, z: 0 }, 'stock', 'ore'), 2);
  assert.equal(depotResourceHeld(tileAt(site, { x: 1, y: 0, z: 1 }), 'ore'), false);
});
