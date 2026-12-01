import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, pathTo } from '../src/simulation.js';
import { haul, spillStorage } from '../src/industry.js';
import { add, initializeStorage, totalResources } from '../src/inventory.js';
import { typedFood, foodOfKind } from '../src/food-lots.js';
import { packagedAir, packagedAirHeat, packagedWater, packagedWaterHeat } from '../src/packaged-water.js';
import { startRecording, exportRecording } from '../src/telemetry.js';
import { setProductionLinks, productionHaulAllowed, productionLinksStatus } from '../src/production-links.js';

const pos = tile => ({ x: tile.x, y: tile.y, z: tile.z });
const input = (tile, kind = 'stock') => ({ ...pos(tile), kind });
const records = s => exportRecording(s).trim().split('\n').map(JSON.parse);
function fixture(building = 'refinery') {
  const s = createGame(), site = s.sites.surface;
  s.jobs = [];
  for (const tile of site.tiles) {
    if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} });
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
  }
  for (const c of s.crew) {
    c.intent = c.carry = c.delivery = null;
    Object.assign(c, { x: 8, y: 8, z: 0 }); c.labors.hauling = true;
  }
  const machine = at(site, 13, 10), depot = at(site, 8, 10), other = at(site, 12, 11);
  machine.building = building; machine.hp = 100; delete machine.machine; initializeStorage(machine);
  other.building = 'stockpile'; other.hp = 100; initializeStorage(other);
  return { s, site, machine, depot, other, c: s.crew[0] };
}
const configure = (f, inputs, outputs = null) => setProductionLinks(f.s, f.site.id, f.machine.x, f.machine.y, inputs, outputs, f.machine.z);
const status = f => productionLinksStatus(f.s, f.site.id, f.machine.x, f.machine.y, f.machine.z);
function finish(f) {
  for (let count = 0; count < 40 && (f.c.intent || f.c.carry); count++) haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.intent, null, 'claim resolves within forty calls');
  assert.equal(f.c.carry, null, 'carried parcel resolves within forty calls');
}
function pickup(f) {
  for (let count = 0; count < 20 && !f.c.carry; count++) haul(f.s, f.c, f.site, pathTo);
  assert.ok(f.c.carry, 'actual pickup within twenty calls');
}

test('configuration validates both complete lists atomically and copies caller ownership', () => {
  const f = fixture(), selected = [input(f.depot)], output = [pos(f.other)];
  assert.equal(configure(f, selected, output).ok, true);
  selected[0].x = 99; output.length = 0;
  assert.deepEqual(f.machine.machine.supplyLinks, { inputs: [input(f.depot)], outputs: [pos(f.other)] });
  const before = JSON.stringify(f.s);
  for (const [inputs, outputs] of [
    [undefined, null], [[input(f.depot), input(f.depot)], null], [[input(f.machine)], null],
    [[{ ...input(f.depot), site: 'surface' }], null], [[{ ...input(f.depot), z: 99 }], null],
    [[{ ...input(f.depot), x: .5 }], null], [[{ ...input(f.depot), kind: 'imports' }], null],
    [[input(f.other)], [{ ...pos(f.depot), kind: 'stock' }]], [[input(f.other)], [pos(f.machine)]],
    [[input(f.other)], [pos(f.depot), pos(f.depot)]], [new Array(1), null],
  ]) {
    assert.equal(configure(f, inputs, outputs).ok, false);
    assert.equal(JSON.stringify(f.s), before);
  }
  assert.equal(setProductionLinks(f.s, 'surface', f.depot.x, f.depot.y, null, null).ok, false);
});

test('status is detached and distinguishes unrestricted, held and unavailable links', () => {
  const f = fixture(), before = JSON.stringify(f.s);
  assert.deepEqual(status(f), { inputs: null, outputs: null, inputStores: [], outputStores: [], heldInputs: false, heldOutputs: false });
  assert.equal(JSON.stringify(f.s), before);
  assert.equal(configure(f, [input(f.depot)], [pos(f.other)]).ok, true);
  const view = status(f); view.inputs[0].x = 99; view.inputStores[0].available = false;
  assert.equal(status(f).inputStores[0].available, true);
  f.depot.building = null; f.other.building = 'wall';
  assert.equal(status(f).inputStores[0].available, false);
  assert.equal(status(f).outputStores[0].available, false);
  assert.equal(status(f).inputStores[0].entity, 'tile:surface:8:10');
  assert.equal(configure(f, [], []).ok, true);
  assert.equal(status(f).heldInputs, true); assert.equal(status(f).heldOutputs, true);
  assert.equal(productionLinksStatus(f.s, 'surface', f.other.x, f.other.y), null);
});

test('null, selected and empty route predicates compose without treating array order as priority', () => {
  const f = fixture(), destination = { kind: 'input', target: pos(f.machine) };
  const allowed = (source, kind = 'stock', dest = destination) => productionHaulAllowed(f.s, 'surface', pos(source), kind, dest);
  assert.equal(allowed(f.depot), true);
  configure(f, [input(f.depot)], [pos(f.other)]);
  assert.equal(allowed(f.depot), true); assert.equal(allowed(f.other), false); assert.equal(allowed(f.depot, 'imports'), false);
  assert.equal(allowed(f.machine, 'output', { kind: 'stock', target: pos(f.other) }), true);
  assert.equal(allowed(f.machine, 'output', { kind: 'stock', target: pos(f.depot) }), false);
  assert.equal(allowed(f.machine, 'output'), false);
  configure(f, [], []);
  assert.equal(allowed(f.depot), false); assert.equal(allowed(f.machine, 'output', { kind: 'stock', target: pos(f.other) }), false);
  configure(f, null, null); assert.equal(allowed(f.depot), true);
});

test('native input selection takes only the chosen stock and preserves actual resource quantities', () => {
  const f = fixture(); f.depot.stock.ore = 2; f.other.stock.ore = 3;
  configure(f, [input(f.other)]); const before = totalResources(f.s);
  pickup(f); assert.deepEqual(f.c.carry, { ore: 2 }); assert.equal(f.depot.stock.ore, 2); assert.equal(f.other.stock.ore, 1);
  finish(f); assert.equal(f.machine.machine.input.ore, 2); assert.deepEqual(totalResources(f.s), before);
});

test('native dock imports can be selected independently of depot stocks', () => {
  const f = fixture(); f.depot.stock.ore = 3; f.other.building = 'dock'; delete f.other.stock; f.other.imports = { ore: 2 };
  f.machine.machine.order.priority = 4;
  assert.equal(configure(f, [input(f.other, 'imports')]).ok, true);
  pickup(f); assert.equal(f.c.carry.ore, 2); finish(f);
  assert.equal(f.machine.machine.input.ore, 2); assert.equal(f.depot.stock.ore, 3); assert.equal(f.other.imports.ore || 0, 0);
});

test('selected output depots keep native priority and full-capacity rules', () => {
  const f = fixture(); f.machine.machine.enabled = false; f.machine.machine.output = { alloy: 2 };
  f.depot.storage.priority = 2; f.other.storage.priority = 4;
  configure(f, null, [pos(f.depot), pos(f.other)]);
  pickup(f); assert.deepEqual(f.c.delivery.target, pos(f.other)); finish(f); assert.equal(f.other.stock.alloy, 2);
  f.machine.machine.output = { alloy: 2 }; f.other.stock = { ore: 320 }; configure(f, null, [pos(f.other)]);
  f.depot.storage.priority = 1;
  assert.equal(haul(f.s, f.c, f.site, pathTo), false);
  assert.equal(f.c.intent, null); assert.equal(f.machine.machine.output.alloy, 2);
});

test('configuration cancels an affected uncollected claim once without moving inventory', () => {
  const f = fixture(); f.depot.stock.ore = 2; configure(f, [input(f.depot)]);
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.intent?.type, 'haul'); assert.equal(f.c.carry, null);
  const before = totalResources(f.s); startRecording(f.s);
  configure(f, []); configure(f, []);
  assert.equal(f.c.intent, null); assert.equal(f.depot.stock.ore, 2); assert.deepEqual(totalResources(f.s), before);
  const events = records(f.s).filter(row => row.event?.id === 'production.links.pickup_cancelled').map(row => row.event);
  assert.equal(events.length, 1); assert.equal(events[0].actor, f.c.id); assert.equal(events[0].source.kind, 'stock');
  assert.deepEqual(events[0].destination, { entity: 'tile:surface:13:10', ...pos(f.machine), kind: 'input' });
  assert.equal(events[0].reason, 'supply_links_changed');
});

test('pickup rechecks externally changed links before taking the reserved stock', () => {
  const f = fixture(); f.depot.stock.ore = 2;
  haul(f.s, f.c, f.site, pathTo); assert.equal(f.c.intent?.type, 'haul');
  f.machine.machine.supplyLinks = { inputs: [], outputs: null }; startRecording(f.s);
  assert.equal(haul(f.s, f.c, f.site, pathTo), true);
  assert.equal(f.c.intent, null); assert.equal(f.c.carry, null); assert.equal(f.depot.stock.ore, 2);
  assert.equal(records(f.s).find(row => row.event?.id === 'production.links.pickup_cancelled').event.reason, 'pickup_recheck');
});

test('output holds release uncollected output claims and removed selected stores never enable fallback', () => {
  const f = fixture(); f.machine.machine.enabled = false; f.machine.machine.output = { alloy: 2 };
  configure(f, null, [pos(f.other)]); haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.intent?.source, 'output'); assert.equal(f.c.carry, null);
  const before = totalResources(f.s); configure(f, null, []);
  assert.equal(f.c.intent, null); assert.deepEqual(totalResources(f.s), before);
  configure(f, null, [pos(f.other)]); f.other.building = null; delete f.other.stock; delete f.other.storage;
  assert.equal(haul(f.s, f.c, f.site, pathTo), false); assert.equal(f.machine.machine.output.alloy, 2);
});

test('carried inputs complete after a hold and carried output recovers through native storage', () => {
  const f = fixture(); f.depot.stock.ore = 2; configure(f, [input(f.depot)]);
  pickup(f); const carried = structuredClone(f.c.carry), delivery = structuredClone(f.c.delivery);
  configure(f, []); assert.deepEqual(f.c.carry, carried); assert.deepEqual(f.c.delivery, delivery);
  finish(f); assert.equal(f.machine.machine.input.ore, 2);
  f.machine.machine.enabled = false; f.machine.machine.output = { alloy: 2 }; configure(f, [], [pos(f.other)]);
  pickup(f); configure(f, [], []); f.other.building = null; delete f.other.stock; delete f.other.storage;
  const before = totalResources(f.s); finish(f); assert.equal(f.depot.stock.alloy, 2); assert.deepEqual(totalResources(f.s), before);
});

test('linked galley pickup preserves food kind and age and leaves other raw/prepared food', () => {
  const f = fixture('galley'); f.machine.machine.recipeId = 'fungal_stew'; f.machine.machine.input = { water: 1 };
  add(f.depot.stock, typedFood('fungalcap', 4, 75)); add(f.depot.stock, typedFood('sunberry', 2, 90));
  add(f.depot.stock, { food: 1, _food: [{ amount: 1, age: 20, meal: { id: 'meal-job-999', maker: 'crew-0', quality: 1, created: 0 } }] });
  add(f.other.stock, typedFood('fungalcap', 4, 40)); configure(f, [input(f.depot)]);
  pickup(f); assert.deepEqual(f.c.carry._food, [{ kind: 'fungalcap', amount: 4, age: 75 }]); finish(f);
  assert.equal(foodOfKind(f.machine.machine.input, 'fungalcap'), 4); assert.equal(f.depot.stock.food, 3); assert.equal(f.other.stock.food, 4);
});

test('linked repair input preserves the chosen discrete tool identity and condition', () => {
  const f = fixture('toolbench'), tool = { id: 'item-900', maker: 'crew-0', kind: 'mining_tool', material: 'composite', quality: 1, condition: 31.5, created: 0 };
  f.machine.machine.recipeId = 'repair_pick'; f.machine.machine.input = { alloy: 2 };
  add(f.depot.stock, { tools: 1, _items: [tool] }); configure(f, [input(f.depot)]);
  pickup(f); assert.deepEqual(f.c.carry._items, [tool]); finish(f);
  assert.deepEqual(f.machine.machine.input._items, [tool]); assert.equal(f.depot.stock.tools || 0, 0);
});

test('automatic and life-support input links preserve packaged heat through hauling', () => {
  for (const [building, inventory, heat] of [['waterTank', packagedWater(4, 1700), packagedWaterHeat], ['scrubber', packagedAir(5, 2000), packagedAirHeat]]) {
    const f = fixture(building); f.depot.stock = inventory; configure(f, [input(f.depot)]);
    const before = heat(f.depot.stock); pickup(f); assert.equal(heat(f.c.carry), before); finish(f);
    assert.equal(heat(f.machine.machine.input), before); assert.equal(heat(f.depot.stock), 0);
  }
});

test('declared sparse floors distinguish matching coordinates and removal spills links with their owner', () => {
  const f = fixture(); f.site.levels.push({ z: 7, name: 'Upper deck' });
  f.site.tiles.push(...f.site.tiles.map(tile => ({ ...structuredClone(tile), z: 7 })));
  const upper = { ...input(f.depot), z: 7 };
  assert.equal(configure(f, [upper]).ok, true);
  const destination = { kind: 'input', target: pos(f.machine) };
  assert.equal(productionHaulAllowed(f.s, 'surface', upper, 'stock', destination), true);
  assert.equal(productionHaulAllowed(f.s, 'surface', pos(f.depot), 'stock', destination), false);
  assert.equal(status(f).inputStores[0].entity, 'tile:surface:8:10:7');
  f.machine.machine.input = { ore: 2 }; spillStorage(f.machine);
  assert.equal(f.machine.machine, undefined); assert.equal(f.machine.drop.ore, 2);
});
