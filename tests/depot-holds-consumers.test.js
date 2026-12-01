import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, step, serialize, deserialize, pathTo } from '../src/simulation.js';
import { add, initializeStorage, syncResources, totalResources } from '../src/inventory.js';
import { foodLots } from '../src/food-lots.js';
import { positionOf, tileAt } from '../src/spatial.js';
import { suitSupplyGoals, refillSuitFromSupply } from '../src/suit-supply.js';
import { equipTool, advanceToolPickup, equippedTool, releaseTool } from '../src/tools.js';
import { craftKeepsake, collectPossession, usePossession, releasePossession } from '../src/possessions.js';
import { startRecording, exportRecording } from '../src/telemetry.js';
import { updateRooms, fillRoom, refreshAtmosphere } from '../src/atmosphere.js';
import { roomHeatCapacity } from '../src/gas-thermal.js';
import { refreshPower } from '../src/power.js';
import { currentOutpost } from './helpers/current-outpost.js';

// Synthetic source/ownership boundaries. Each simulation check is capped at
// one or two ordinary ticks; these fixtures are not colony lifecycle evidence.
function fixture() {
  const s = createGame(), site = s.sites.surface, depot = at(site, 8, 10), c = s.crew[0];
  for (const member of s.crew) {
    for (const labor of Object.keys(member.labors)) member.labors[labor] = false;
    member.life.policy = 'work'; member.hunger = member.energy = member.oxygen = 100;
  }
  for (const tile of site.tiles) if (tile.machine) tile.machine.enabled = false;
  refreshPower(s, site);
  Object.assign(c, positionOf(depot), { job: null, intent: null, carry: null, delivery: null });
  return { s, site, depot, c };
}
const hold = (tile, ...resources) => { tile.storage.withdrawalHolds = resources; };
const meal = c => { c.hunger = 15; c.intent = { type: 'meal', target: null, servings: 0, foodAge: 0 }; };
const leisure = (s, c) => { c.intent = { type: 'leisure', target: null, started: s.tick, rested: 0 }; c.life.policy = 'rest'; };
const save = s => { syncResources(s); return deserialize(serialize(s)); };
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
function giveTool(s, inventory) {
  const item = { id: `item-${s.nextItemId++}`, maker: s.crew[0].id, kind: 'mining_tool', material: 'alloy', quality: 2, condition: 73, created: s.tick };
  add(inventory, { tools: 1, _items: [item] }); return item;
}
function giveKeepsake(s, inventory) {
  const parcel = craftKeepsake(s, s.crew[0]); add(inventory, parcel); return parcel._items[0];
}

test('held food blocks a saved ordinary meal intent at the actual source without a selective claim', () => {
  const f = fixture(); f.depot.stock = { food: 3 }; hold(f.depot, 'food'); meal(f.c);
  const s = save(f.s), c = s.crew[0], depot = at(s.sites.surface, 8, 10);
  step(s);
  assert.equal(depot.stock.food, 3); assert.equal(c.intent?.openedFood, undefined);
  assert.equal(c.intent?.servings || 0, 0); assert.equal(c.activity, 'Waiting for food');
});

test('meal selection uses loose food beside a held depot and preserves the held portions', () => {
  const { s, depot, c } = fixture(); depot.stock = { food: 3 }; depot.drop = { food: 1 }; hold(depot, 'food'); meal(c);
  step(s);
  assert.equal(depot.stock.food, 3); assert.equal(depot.drop, null);
  assert.equal(c.intent.openedFood.food, 1); assert.equal(c.intent.servings, 8);
});

test('opened and carried meals remain owned after the source depot holds food', () => {
  const { s, depot, c } = fixture(); depot.stock = { food: 3 }; meal(c);
  step(s); assert.equal(c.intent.servings, 8); assert.equal(depot.stock.food, 2);
  hold(depot, 'food'); step(s);
  assert.equal(c.intent.servings, 7); assert.equal(c.intent.openedFood.food, 7 / 8); assert.equal(depot.stock.food, 2);
  const other = fixture(); other.depot.stock = { food: 3 }; hold(other.depot, 'food');
  other.c.carry = { food: 2, _food: [{ amount: 2, age: 120 }] }; meal(other.c); step(other.s);
  assert.equal(other.depot.stock.food, 3); assert.equal(other.c.carry.food, 1);
  assert.equal(other.c.intent.openedFood.food, 1); assert.ok(foodLots(other.c.intent.openedFood).every(lot => lot.age >= 120));
});

test('remote safety recovery does not promise held food and still recognizes loose alternatives', () => {
  for (const mode of ['available', 'held', 'held-with-loose']) {
    const s = currentOutpost(), site = s.sites.wreck;
    for (const tile of site.tiles) {
      Object.assign(tile, { terrain: 'deck', building: null, hp: 100, drop: null, cable: null });
      for (const key of ['stock', 'storage', 'machine', 'imports', 'deposit']) delete tile[key];
    }
    for (let y = 6; y <= 10; y++) for (let x = 6; x <= 10; x++) {
      const tile = at(site, x, y); tile.terrain = 'floor';
      if ([6, 10].includes(x) || [6, 10].includes(y)) tile.building = 'wall';
    }
    Object.assign(at(site, 8, 10), { building: 'door', doorMode: 'auto', doorUntil: 0 });
    Object.assign(at(site, 4, 11), { building: 'dock', imports: {} });
    const depot = at(site, 7, 7); depot.building = 'stockpile'; initializeStorage(depot); depot.stock.food = 4;
    if (mode !== 'available') hold(depot, 'food');
    if (mode === 'held-with-loose') depot.drop = { food: 4 };
    updateRooms(site); const room = site.rooms.find(value => value.cells.includes('7,7'));
    fillRoom(room); room.heat = (20 + 273.15) * roomHeatCapacity(room); refreshAtmosphere(site);
    for (const c of s.crew) {
      for (const labor of Object.keys(c.labors)) c.labors[labor] = false;
      c.hunger = c.energy = c.oxygen = 100; c.life.policy = 'work';
      if (s.mission.crew.includes(c.id)) Object.assign(c, positionOf(depot), { job: null, intent: null, carry: null, delivery: null });
    }
    for (const current of Object.values(s.sites)) for (const tile of current.tiles) if (tile.machine) tile.machine.enabled = false;
    s.crew.find(c => c.id === s.mission.crew[0]).hunger = 20;
    step(s);
    assert.equal(s.mission.phase, mode === 'held' ? 'boarding' : 'working', mode);
    if (mode !== 'available') assert.equal(depot.stock.food, 4);
  }
});

test('held suit air is excluded from goals and actual refill while owned oxygen stays unchanged', () => {
  const { s, site, depot, c } = fixture(); c.oxygen = 12; hold(depot, 'air');
  const stock = structuredClone(depot.stock), oxygen = c.oxygen, vented = structuredClone(site.atmosphere.vented);
  assert.equal(suitSupplyGoals(site).some(p => p.x === depot.x && p.y === depot.y && p.z === depot.z), false);
  assert.equal(refillSuitFromSupply(s, site, c, depot), false);
  assert.deepEqual(depot.stock, stock); assert.equal(c.oxygen, oxygen); assert.deepEqual(site.atmosphere.vented, vented);
  delete depot.storage.withdrawalHolds;
  assert.equal(refillSuitFromSupply(s, site, c, depot), true); assert.equal(c.oxygen, oxygen + 2);
});

test('suit holds follow the exact depot floor and do not block an operational dock owner', () => {
  const { s, site, depot, c } = fixture();
  site.levels.push({ z: 7, name: 'Synthetic upper deck' });
  site.tiles.push(...site.tiles.map(tile => ({ ...structuredClone(tile), z: 7 })));
  const upper = tileAt(site, { x: 8, y: 10, z: 7 }); hold(depot, 'air');
  Object.assign(c, positionOf(upper), { oxygen: 12 });
  const lowerAir = depot.stock.air, upperAir = upper.stock.air;
  assert.equal(refillSuitFromSupply(s, site, c, depot), false);
  assert.equal(refillSuitFromSupply(s, site, c, upper), true);
  assert.equal(depot.stock.air, lowerAir); assert.ok(upper.stock.air < upperAir);
  const dock = at(s.sites.wreck, 4, 11); dock.imports.air = 2;
  Object.assign(c, positionOf(dock), { site: 'wreck', oxygen: 12 });
  assert.equal(refillSuitFromSupply(s, s.sites.wreck, c, dock), true); assert.ok(dock.imports.air < 2);
});

test('tool requests reject held depot identities atomically but allow a loose tool there', () => {
  const { s, depot, c } = fixture(), item = giveTool(s, depot.stock); hold(depot, 'tools');
  const before = serialize(s), result = equipTool(s, c.id, 'stock', item.id);
  assert.equal(result.ok, false); assert.equal(result.code, 'depot_resource_held'); assert.equal(serialize(s), before);
  const loose = giveTool(s, depot.drop = {});
  assert.equal(equipTool(s, c.id, 'drop', loose.id).ok, true); advanceToolPickup(s, c);
  assert.equal(equippedTool(c).id, loose.id); assert.equal(depot.stock._items[0].id, item.id);
});

test('saved pending tool pickup rechecks a later hold without transferring its identity', () => {
  const f = fixture(), item = giveTool(f.s, f.depot.stock);
  assert.equal(equipTool(f.s, f.c.id, 'stock', item.id).ok, true); hold(f.depot, 'tools');
  const s = save(f.s), c = s.crew[0], depot = at(s.sites.surface, 8, 10); startRecording(s);
  assert.equal(advanceToolPickup(s, c), true); assert.equal(c.intent, null); assert.equal(equippedTool(c), null);
  assert.deepEqual(depot.stock._items[0], item); assert.equal(totalResources(s).tools, 1);
  assert.equal(events(s).filter(event => event.id === 'depot.hold.pickup_cancelled').length, 1);
});

test('keepsake planning skips held stock and physically collects an alternative loose owner', () => {
  const { s, site, depot, c } = fixture(), held = giveKeepsake(s, depot.stock), loose = giveKeepsake(s, depot.drop = {});
  hold(depot, 'keepsakes'); leisure(s, c);
  assert.equal(collectPossession(s, c, site, pathTo), true);
  assert.equal(c.possessions.inventory._items[0].id, loose.id); assert.equal(depot.stock._items[0].id, held.id);
  assert.equal(totalResources(s).keepsakes, 2);
});

test('saved pending keepsake pickup rechecks a hold at the source before ownership changes', () => {
  const f = fixture(), item = giveKeepsake(f.s, f.depot.stock); leisure(f.s, f.c);
  f.c.intent.keepsake = { id: item.id, target: positionOf(f.depot), source: 'stock' }; f.c.intent.searchedKeepsake = true;
  hold(f.depot, 'keepsakes'); const s = save(f.s), c = s.crew[0], site = s.sites.surface, depot = at(site, 8, 10); startRecording(s);
  assert.equal(collectPossession(s, c, site, pathTo), true); assert.equal(c.intent.keepsake, undefined);
  assert.equal(c.possessions.inventory.keepsakes || 0, 0); assert.deepEqual(depot.stock._items[0], item);
  assert.equal(events(s).filter(event => event.id === 'depot.hold.pickup_cancelled').length, 1);
});

test('protected service defers personal claim cancellation but never permits a held pickup', () => {
  for (const kind of ['tools', 'keepsakes']) {
    const { s, site, depot, c } = fixture();
    if (kind === 'tools') { const item = giveTool(s, depot.stock); assert.equal(equipTool(s, c.id, 'stock', item.id).ok, true); }
    else { const item = giveKeepsake(s, depot.stock); leisure(s, c); c.intent.keepsake = { id: item.id, target: positionOf(depot), source: 'stock' }; }
    hold(depot, kind); c.rescue = { protectedFixture: true }; const intent = structuredClone(c.intent), stock = structuredClone(depot.stock);
    const advance = () => kind === 'tools' ? advanceToolPickup(s, c) : collectPossession(s, c, site, pathTo);
    assert.equal(advance(), true); assert.deepEqual(c.intent, intent); assert.deepEqual(depot.stock, stock);
    assert.equal(c.possessions.inventory[kind] || 0, 0); c.rescue = null; assert.equal(advance(), true);
    assert.equal(kind === 'tools' ? c.intent : c.intent.keepsake, kind === 'tools' ? null : undefined);
  }
});

test('already owned equipment and keepsakes remain usable and release to the actual held-depot tile', () => {
  const { s, depot, c } = fixture(), tool = giveTool(s, c.possessions.inventory), keepsake = giveKeepsake(s, c.possessions.inventory);
  hold(depot, 'tools', 'keepsakes'); c.life.leisure = 40; usePossession(s, c); assert.ok(c.life.leisure > 40);
  assert.equal(equippedTool(c).id, tool.id); assert.equal(releaseTool(s, c.id).ok, true); assert.equal(releasePossession(s, c.id).ok, true);
  assert.deepEqual(depot.drop._items.map(item => item.id).sort(), [tool.id, keepsake.id].sort());
  assert.equal(totalResources(s).tools, 1); assert.equal(totalResources(s).keepsakes, 1);
});
