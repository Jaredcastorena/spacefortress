import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, pathTo, order } from '../src/simulation.js';
import { itemWithdrawalAllowed, withdrawableItemInventory, planItemWithdrawal } from '../src/item-holds.js';
import { setItemHold, cancelHeldItemPickup } from '../src/item-hold-actions.js';
import { add, extract, reserve, initializeStorage, totalResources, spill } from '../src/inventory.js';
import { availableInventory, availableItemInventory } from '../src/inventory-reservations.js';
import { reserveConstruction } from '../src/construction.js';
import { haul } from '../src/industry.js';
import { equipTool, advanceToolPickup, releaseTool, workEffort, finishToolBatch } from '../src/tools.js';
import { collectPossession, usePossession } from '../src/possessions.js';
import { haulSalvage } from '../src/expedition.js';
import { productionEligibility, projectedStock, scheduleProduction, operateMachine } from '../src/production.js';
import { productionConditionStock } from '../src/production-conditions.js';
import { setProductionLinks } from '../src/production-links.js';
import { setDepotHold, acceptsShipment, depotUsage } from '../src/storage.js';
import { TOOL_RECIPES } from '../src/tool-data.js';
import { positionOf, horizontalNeighbors } from '../src/spatial.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic boundary fixtures only. No colony ticks or native progression claim.
const tool = (id, held = false) => ({ id: `item-${id}`, maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 2, condition: 80, created: 0, ...(held ? { withdrawalHold: true } : {}) });
const keepsake = (id, held = false) => ({ id: `item-${id}`, maker: 'crew-0', style: 'art', quality: 4, created: 0, ...(held ? { withdrawalHold: true } : {}) });
const cargo = (...items) => ({ tools: items.filter(item => item.kind).length, keepsakes: items.filter(item => !item.kind).length, _items: items });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(row => row.event).map(row => row.event);
const claim = (source, destination, items, kind = 'stock') => ({ type: 'haul', target: positionOf(source), source: kind, items, destination: { kind: 'stock', target: positionOf(destination) } });
function fixture() {
  const s = createGame(), site = s.sites.surface;
  s.jobs = []; s.nextItemId = 100;
  for (const tile of site.tiles) {
    if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} });
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
  }
  for (const c of s.crew) { c.intent = c.carry = c.delivery = c.job = null; Object.assign(c, { x: 8, y: 8, z: 0 }); c.labors.hauling = true; }
  const source = at(site, 8, 10), destination = at(site, 12, 10), bench = at(site, 13, 10);
  destination.building = 'stockpile'; destination.hp = 100; delete destination.machine; initializeStorage(destination); destination.stock = {}; destination.storage.priority = 5;
  bench.building = 'toolbench'; bench.hp = 100; bench.powered = true; delete bench.machine; initializeStorage(bench);
  bench.machine.recipeId = 'reclaim_alloy_tool'; bench.machine.enabled = false; bench.machine.order = { mode: 'batches', limit: 1, remaining: 1, priority: 5 };
  return { s, site, source, destination, bench, c: s.crew[0] };
}

test('pure pickup views exclude held identities and exact requests resolve actual metadata', () => {
  const inventory = { ...cargo(tool(1, true), tool(2), keepsake(3, true), keepsake(4)), ore: 3, water: 2, _waterHeat: 600, food: 1, _food: [{ amount: 1, age: 0 }] }, before = JSON.stringify(inventory);
  const view = withdrawableItemInventory(inventory);
  assert.equal(view.tools, 1); assert.equal(view.keepsakes, 1); assert.equal(view.ore, 3); assert.equal(view._waterHeat, 600); assert.deepEqual(view._food, inventory._food);
  assert.deepEqual(planItemWithdrawal(inventory, { tools: 1, keepsakes: 1 })._items.map(item => item.id), ['item-4', 'item-2']);
  assert.equal(planItemWithdrawal(inventory, { tools: 1, _items: [{ ...tool(1), withdrawalHold: false }] }), null);
  const actual = planItemWithdrawal(inventory, { tools: 1, _items: [{ ...tool(2), withdrawalHold: true, condition: 0 }] });
  assert.equal(actual._items[0].condition, 80); assert.equal(actual._items[0].withdrawalHold, undefined);
  assert.equal(planItemWithdrawal(inventory, { tools: 2 }), null); assert.equal(JSON.stringify(inventory), before);
});

test('stable-ID setter is atomic, idempotent and emits actual-owner changes once', () => {
  const f = fixture(); f.source.stock = cargo(tool(1)); startRecording(f.s);
  assert.equal(setItemHold(f.s, 'item-1', true).ok, true); assert.equal(setItemHold(f.s, 'item-1', true).ok, true);
  const before = JSON.stringify(f.s);
  for (const [id, enabled] of [['item-99', true], ['item-1', 1], [null, true]]) { assert.equal(setItemHold(f.s, id, enabled).ok, false); assert.equal(JSON.stringify(f.s), before); }
  f.c.carry = cargo(tool(1)); assert.equal(setItemHold(f.s, 'item-1', false).ok, false); assert.equal(f.source.stock._items[0].withdrawalHold, true); f.c.carry = null;
  assert.equal(setItemHold(f.s, 'item-1', false).ok, true); assert.equal(Object.hasOwn(f.source.stock._items[0], 'withdrawalHold'), false);
  const changes = events(f.s).filter(event => event.id === 'item.hold.changed'); assert.equal(changes.length, 2); assert.deepEqual(changes[0].owner, { entity: 'tile:surface:8:10', slot: 'stock' });
});

test('designation cancels exact mixed haul, salvage, equipment and leisure promises without moving stock', () => {
  for (const type of ['haul', 'salvage', 'equipTool', 'leisure']) {
    const f = fixture(), item = type === 'leisure' ? keepsake(1) : tool(1), resource = type === 'leisure' ? 'keepsakes' : 'tools';
    const kind = type === 'salvage' ? 'drop' : 'stock'; f.source[kind] = { ...cargo(item), ore: 3 };
    f.c.intent = type === 'haul' ? claim(f.source, f.destination, { ore: 2, [resource]: 1, _items: [{ ...item }] })
      : type === 'salvage' ? { type, target: positionOf(f.source), items: { ore: 2, tools: 1, _items: [{ ...item }] } }
      : type === 'equipTool' ? { type, target: positionOf(f.source), source: kind, item: item.id }
      : { type, searchedKeepsake: true, keepsake: { id: item.id, source: kind, target: positionOf(f.source) } };
    startRecording(f.s); const before = totalResources(f.s), position = positionOf(f.c);
    setItemHold(f.s, item.id, true);
    assert.equal(type === 'leisure' ? f.c.intent.keepsake : f.c.intent, type === 'leisure' ? undefined : null);
    assert.deepEqual(totalResources(f.s), before); assert.deepEqual(positionOf(f.c), position);
    const cancelled = events(f.s).filter(event => event.id === 'item.hold.pickup_cancelled'); assert.equal(cancelled.length, 1); assert.equal(cancelled[0].item, item.id); assert.equal(cancelled[0].source.slot, kind);
  }
});

test('protected traversal, rescue and held cargo retain custody and recheck after protection', () => {
  for (const protection of ['airlockTraversal', 'rescue', 'carry']) {
    const f = fixture(); f.source.stock = cargo(tool(1)); f.c.intent = claim(f.source, f.destination, cargo(tool(1))); f.c[protection] = protection === 'carry' ? { ore: 1 } : { phase: 'protected' };
    const intent = f.c.intent, protectedValue = f.c[protection]; setItemHold(f.s, 'item-1', true);
    assert.equal(f.c.intent, intent); assert.equal(f.c[protection], protectedValue);
    f.c[protection] = null; assert.equal(cancelHeldItemPickup(f.s, f.c), true); assert.equal(f.c.intent, null);
  }
});

test('legacy numeric claims release when held material matters', () => {
  const f = fixture(); f.source.stock = cargo(tool(1), tool(2)); f.c.intent = claim(f.source, f.destination, { tools: 1 });
  setItemHold(f.s, 'item-1', true); assert.equal(f.c.intent, null);
  setItemHold(f.s, 'item-1', false); assert.equal(f.c.intent, null);
});

test('keepsake release refreshes only local searches for newly public keepsakes', () => {
  const f = fixture(); f.source.stock = cargo(tool(1, true), keepsake(2, true)); f.c.possessions.inventory = cargo(keepsake(3, true));
  const other = f.s.crew[1]; other.site = 'foreign';
  for (const c of [f.c, other]) c.intent = { type: 'leisure', rested: 0, searchedKeepsake: true };
  setItemHold(f.s, 'item-1', false); assert.equal(f.c.intent.searchedKeepsake, true);
  setItemHold(f.s, 'item-3', false); assert.equal(f.c.intent.searchedKeepsake, true);
  setItemHold(f.s, 'item-2', false); assert.equal(f.c.intent.searchedKeepsake, undefined); assert.equal(other.intent.searchedKeepsake, true);
});

test('depot reservation selects the allowed second identity and rolls back mixed insufficient requests', () => {
  const f = fixture(); f.source.stock = { ...cargo(tool(1, true), tool(2)), alloy: 3 }; const before = JSON.stringify(f.source.stock);
  assert.equal(reserve(f.s, { alloy: 3, tools: 2 }), null); assert.equal(JSON.stringify(f.source.stock), before);
  const result = reserve(f.s, { tools: 1 }); assert.equal(result[0].items._items[0].id, 'item-2'); assert.equal(f.source.stock._items[0].id, 'item-1');
});

test('construction excludes exact promises and preflights all physical families before extracting', () => {
  const f = fixture(); f.source.stock = { ...cargo(tool(1, true), tool(2), tool(3)), alloy: 3 };
  f.s.crew[1].intent = claim(f.source, f.destination, cargo(tool(2)));
  const result = reserveConstruction(f.s, 'surface', 13, 8, { tools: 1 }, pathTo); assert.equal(result[0].items._items[0].id, 'item-3');
  f.destination.stock = { tools: 1 }; const before = JSON.stringify([f.source.stock, f.destination.stock]);
  assert.equal(reserveConstruction(f.s, 'surface', 13, 8, { alloy: 3, tools: 1 }, pathTo), null); assert.equal(JSON.stringify([f.source.stock, f.destination.stock]), before);
});

test('availability reserves actual allowed IDs across exact and numeric claims without double subtracting holds', () => {
  const f = fixture(); f.source.stock = cargo(tool(1, true), tool(2), tool(3));
  f.c.intent = claim(f.source, f.destination, cargo(tool(1))); assert.equal(availableInventory(f.s, 'surface', positionOf(f.source), 'stock', 'tools'), 2);
  f.c.intent.items = cargo(tool(3)); assert.deepEqual(availableItemInventory(f.s, 'surface', positionOf(f.source), 'stock', f.source.stock)._items.map(item => item.id), ['item-2']);
  f.c.intent.items = { tools: 1 }; assert.equal(availableInventory(f.s, 'surface', positionOf(f.source), 'stock', 'tools'), 1);
  f.c.intent.target.z = 1; assert.equal(availableInventory(f.s, 'surface', positionOf(f.source), 'stock', 'tools'), 2);
});

test('generic hauling from every public slot picks exact allowed identities and preserves held stock', () => {
  for (const kind of ['stock', 'drop', 'imports', 'output', 'sanitary']) {
    const f = fixture(); Object.assign(f.c, positionOf(f.source)); const payload = cargo(tool(1, true), tool(2));
    if (kind === 'imports') { f.source.building = 'dock'; f.source.imports = payload; }
    else if (kind === 'output') { f.source.building = 'toolbench'; f.source.machine = { input: {}, output: payload, batch: {}, enabled: false }; }
    else if (kind === 'sanitary') { f.source.building = 'sanitary'; f.source.sanitary = { output: payload }; }
    else f.source[kind] = payload;
    haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.carry?._items[0].id, 'item-2', kind); assert.equal(payload._items[0].id, 'item-1'); assert.equal(payload.tools, 1);
  }
});

test('arrival recheck ignores forged claim flags and cancels a mixed load atomically', () => {
  const f = fixture(); Object.assign(f.c, positionOf(f.source)); f.source.stock = { ...cargo(tool(1, true), tool(2)), ore: 3 };
  f.c.intent = claim(f.source, f.destination, { ore: 2, tools: 1, _items: [tool(1)] }); const before = JSON.stringify(f.source.stock);
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.carry, null); assert.equal(f.c.intent, null); assert.equal(JSON.stringify(f.source.stock), before);
  f.c.intent = claim(f.source, f.destination, { tools: 1, _items: [tool(2, true)] }); haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.carry._items[0].id, 'item-2'); assert.equal(f.c.carry._items[0].withdrawalHold, undefined);
});

test('input demand ignores held uncollected promises while paid input and carried tools remain useful', () => {
  const f = fixture(); f.bench.machine.enabled = true; f.source.stock = cargo(tool(1, true)); f.destination.stock = cargo(tool(2));
  const input = { kind: 'input', target: positionOf(f.bench), recipeId: 'reclaim_alloy_tool' };
  f.s.crew[1].intent = { ...claim(f.source, f.bench, cargo(tool(1))), destination: input, recipeId: 'reclaim_alloy_tool' };
  Object.assign(f.c, positionOf(f.destination)); haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.carry._items[0].id, 'item-2'); assert.equal(f.c.delivery.kind, 'input');
  setItemHold(f.s, 'item-2', true); Object.assign(f.c, positionOf(f.bench)); haul(f.s, f.c, f.site, pathTo); assert.equal(f.bench.machine.input._items[0].withdrawalHold, true);
  assert.equal(productionEligibility(f.s, f.site, f.bench).requirements[0].delivered, 1);
});

test('production readiness combines item holds, depot holds, supply links and physical floors', () => {
  const f = fixture(); f.source.stock = cargo(tool(1, true), tool(2)); f.destination.stock = cargo(tool(3));
  const available = () => productionEligibility(f.s, f.site, f.bench).requirements[0].available;
  assert.equal(available(), 2);
  assert.equal(setProductionLinks(f.s, 'surface', f.bench.x, f.bench.y, [{ kind: 'stock', ...positionOf(f.source) }], null).ok, true); assert.equal(available(), 1);
  setDepotHold(f.s, 'surface', f.source.x, f.source.y, 'tools', true); assert.equal(available(), 0);
  setDepotHold(f.s, 'surface', f.source.x, f.source.y, 'tools', false); f.bench.machine.supplyLinks.inputs[0].z = 1; assert.equal(available(), 0);
});

test('conditions count public allowed stock and already owned cargo/input without changing projected totals', () => {
  const f = fixture(); f.source.stock = cargo(tool(1, true), tool(2)); f.source.drop = cargo(keepsake(3, true)); f.bench.machine.input = cargo(tool(4, true)); f.c.carry = cargo(tool(5, true)); f.c.delivery = { kind: 'input', target: positionOf(f.bench) };
  const before = totalResources(f.s), stock = productionConditionStock(f.s, 'surface', f.bench);
  assert.equal(stock.tools, 3); assert.equal(stock.keepsakes, 0); assert.equal(projectedStock(f.s, f.site, 'tools'), 2); assert.deepEqual(totalResources(f.s), before);
  assert.equal(acceptsShipment(f.s, 'surface', f.destination, cargo(tool(6, true))), true); f.destination.stock = cargo(tool(6, true)); assert.equal(depotUsage(f.s, 'surface', f.destination).stored, 1);
});

test('equipment checks actual holds at request and arrival, then permits release and ordinary wear', () => {
  const f = fixture(); Object.assign(f.c, positionOf(f.source)); f.source.stock = cargo(tool(1, true));
  assert.equal(equipTool(f.s, f.c.id, 'stock', 'item-1').code, 'item_pickup_held');
  f.c.intent = { type: 'equipTool', target: positionOf(f.source), source: 'stock', item: 'item-1' }; advanceToolPickup(f.s, f.c); assert.equal(f.c.intent, null);
  setItemHold(f.s, 'item-1', false); assert.equal(equipTool(f.s, f.c.id, 'stock', 'item-1').ok, true); advanceToolPickup(f.s, f.c); setItemHold(f.s, 'item-1', true);
  const item = f.c.possessions.inventory._items[0]; workEffort(f.s, f.c, { id: 'job-1', kind: 'mine', remaining: 10 }, 1); assert.ok(item.condition < 80); assert.equal(item.withdrawalHold, true);
  assert.equal(releaseTool(f.s, f.c.id).ok, true); assert.equal(f.source.drop._items[0].withdrawalHold, true); assert.equal(itemWithdrawalAllowed(f.source.drop._items[0]), false);
});

test('keepsake search skips a held preference and preserves enjoyment once owned', () => {
  const f = fixture(); Object.assign(f.c, positionOf(f.source)); f.source.stock = cargo(keepsake(1, true), { ...keepsake(2), quality: 1 }); f.c.intent = { type: 'leisure', target: null, started: 0, rested: 0 };
  collectPossession(f.s, f.c, f.site, pathTo); assert.equal(f.c.possessions.inventory._items[0].id, 'item-2');
  setItemHold(f.s, 'item-2', true); f.c.life.leisure = 40; usePossession(f.s, f.c); assert.ok(f.c.life.leisure > 40);
});

test('protected same-cell keepsake arrival cannot withdraw a held identity or cancel service', () => {
  for (const protection of ['airlockTraversal', 'rescue']) {
    const f = fixture(); Object.assign(f.c, positionOf(f.source)); f.source.stock = cargo(keepsake(1, true));
    f.c.intent = { type: 'leisure', target: null, rested: 0, searchedKeepsake: true, keepsake: { id: 'item-1', source: 'stock', target: positionOf(f.source) } }; f.c[protection] = { phase: 'protected' };
    const intent = f.c.intent, service = f.c[protection]; collectPossession(f.s, f.c, f.site, pathTo);
    assert.equal(f.c.possessions.inventory.keepsakes || 0, 0); assert.equal(f.source.stock.keepsakes, 1); assert.equal(f.c.intent, intent); assert.equal(f.c[protection], service);
    f.c[protection] = null; assert.equal(cancelHeldItemPickup(f.s, f.c), true);
  }
});

test('independent salvage selects allowed identities and retains flagged carried salvage', () => {
  const f = fixture(); Object.assign(f.c, positionOf(f.source)); f.source.drop = cargo(tool(1, true), tool(2)); f.s.shuttle.accepted = ['tools'];
  f.destination.building = 'dock';
  f.s.mission = { phase: 'working', site: 'surface', crew: [f.c.id], returnCrew: [f.c.id], cargo: {}, capacity: 18 };
  haulSalvage(f.s, f.c, f.site, pathTo); assert.equal(f.c.carry._items[0].id, 'item-2'); setItemHold(f.s, 'item-2', true);
  const dock = f.site.tiles.find(tile => tile.building === 'dock'); Object.assign(f.c, positionOf(dock)); haulSalvage(f.s, f.c, f.site, pathTo); assert.equal(f.s.mission.cargo._items[0].withdrawalHold, true);
});

test('flagged private transfers, repair and reclaim preserve established custody', () => {
  const f = fixture(), inventory = cargo(tool(1, true)), moved = extract(inventory, { tools: 1 }); add(f.bench.machine.input, moved);
  const repair = TOOL_RECIPES.repair_pick;
  const repaired = finishToolBatch(f.s, f.c, repair, moved); assert.equal(repaired._items[0].withdrawalHold, true); assert.equal(repaired._items[0].condition, 100);
  assert.deepEqual(finishToolBatch(f.s, f.c, TOOL_RECIPES.reclaim_alloy_tool, moved), { alloy: 1 });
  f.bench.machine.enabled = true; Object.assign(f.c, horizontalNeighbors(positionOf(f.bench))[0]); scheduleProduction(f.s, order);
  const job = f.s.jobs.find(job => job.kind === 'operate' && job.x === f.bench.x && job.y === f.bench.y); assert.ok(job); job.worker = f.c.id; f.c.job = job.id;
  operateMachine(f.s, f.c, job, f.site, pathTo); assert.equal(f.bench.machine.batch._items[0].withdrawalHold, true);
  spill(f.source, repaired); assert.equal(withdrawableItemInventory(f.source.drop).tools || 0, 0);
});
