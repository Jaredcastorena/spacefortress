import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, pathTo, serialize } from '../src/simulation.js';
import { positionOf } from '../src/spatial.js';
import { executeAction, controlBindings, createAgentInterface } from '../src/controls.js';
import { startRecording, stopRecording, exportRecording, observe } from '../src/telemetry.js';
import { crewBufferStatus, haulWithdrawalBudget, setCrewBuffer } from '../src/crew-buffer.js';
import { setDepotReserve, setDepotHold } from '../src/storage.js';
import { initializeStorage, add, extract, totalResources, syncResources } from '../src/inventory.js';
import { haul, priorityAirWork, spillStorage } from '../src/industry.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { productionEligibility, setProductionOrder } from '../src/production.js';
import { workshopWaterDemand } from '../src/workshop-supplies.js';
import { typedFood, foodOfKind } from '../src/food-lots.js';
import { publicMealAvailable } from '../src/meals.js';
import { drinkFromTile } from '../src/hydration.js';
import { refillSuitFromSupply } from '../src/suit-supply.js';
import { habitat, inspect, codes } from './helpers/habitat-readiness.js';
import { currentOutpost } from './helpers/current-outpost.js';

const id = 'supply.crew_buffer', home = { site: 'surface', x: 8, y: 10, z: 0 };
const fresh = () => createGame(74219, { regionSchema: 2 });
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const records = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const ok = r => assert.equal(r.ok, true, r.message);
const set = (s, site, t, count) => ok(executeAction(s, id, { site: site.id, ...positionOf(t), count }, 'test'));

test('player and agent share the local buffer, detached budget and typed recording', () => {
  const s = fresh(), other = fresh(), api = createAgentInterface(() => other);
  const tile = at(s.sites.surface, 8, 10), original = digest(s);
  startRecording(s);
  for (const count of [2, 2, 64, 0]) {
    const r = controlBindings(() => s).setCrewBuffer(s, 'surface', 8, 10, count, 0);
    ok(r);
    assert.deepEqual(api.act(id, { ...home, count }), r);
    assert.equal(digest(s), digest(other));
    const before = digest(s), view = observe(s).entities['tile:surface:8:10'].derived.crewBuffer;
    if (count) {
      assert.deepEqual(view, crewBufferStatus(s, 'surface', tile));
      assert.equal(view.resources.food.target, count * 2);
      view.resources.water.haulable = 999;
    } else assert.equal(view, undefined);
    assert.equal(digest(s), before);
  }
  stopRecording(s);
  assert.equal(digest(s), original);
  const logs = records(s);
  assert.deepEqual(logs.filter(r => r.event?.id === id + '.changed').map(r => r.event.after), [2, 64, 0]);
  assert.ok(logs.some(r => r.changes?.some(c => c.system === 'crew_buffer')));
});

test('invalid counts, owners, floors and extraneous fields are atomic', () => {
  const s = fresh(), before = digest(s);
  for (const patch of [{count:1.5},{count:-1},{count:65},{count:'2'},{count:false},{x:7,y:9},{z:91},{site:'missing'},{extra:1}]) {
    assert.equal(executeAction(s, id, { ...home, count: 1, ...patch }, 'test').ok, false);
  }
  assert.equal(setCrewBuffer(s, 'surface', 8, 10, NaN).ok, false);
  assert.equal(digest(s), before);
});

test('a locked minimum, pending claims and crew buffer spend each unit once on its own deck', () => {
  const s = fresh(), site = s.sites.surface, t = at(site, 8, 10), c = s.crew[0];
  t.stock = { water: 8.25, air: 11 };
  ok(setDepotReserve(s, site.id, 8, 10, 'water', 2));
  ok(setDepotHold(s, site.id, 8, 10, 'air', true));
  c.intent = { type:'haul', target:positionOf(t), source:'stock', items:{water:3}, destination:{kind:'input',target:positionOf(at(site,7,9))} };
  set(s, site, t, 2);
  const status = () => crewBufferStatus(s, site.id, t).resources;
  assert.deepEqual(status().water, { target:2, available:3.25, haulable:1.25 });
  assert.deepEqual(status().air, { target:10, available:0, haulable:0 });
  c.intent.target.z = 1;
  set(s, site, t, 4);
  assert.equal(c.intent.items.water, 3);
  assert.equal(status().water.haulable, 2.25);
  t.drop = { water: 5 };
  assert.equal(haulWithdrawalBudget(t, 'drop', 'water'), 5);
  spillStorage(t);
  assert.equal(Object.hasOwn(t, 'crewBuffer'), false);
  assert.equal(t.drop.water, 13.25);
});

test('a two-person reserve stays usable for readiness, personal water, meals and suit oxygen at either owner', () => {
  for (const slot of ['imports','stock']) {
    const f = habitat(), {s,site,depot,dock,crew:[c]} = f, tile = slot === 'stock' ? depot : dock;
    depot.stock = {};
    tile[slot] = { food:4, water:2, air:10 };
    set(s, site, tile, 2);
    assert.equal(inspect(f).ready, true);
    for (const budget of Object.values(crewBufferStatus(s, site.id, tile).resources)) assert.equal(budget.haulable, 0);
    Object.assign(c, positionOf(tile), { oxygen:58, hydration:20 });
    assert.ok(publicMealAvailable(s, site.id, tile, slot, c));
    tile[slot]._waterHeat = 2 * 360;
    assert.ok(codes(inspect(f)).includes('water_reserve_low'));
    assert.equal(drinkFromTile(s, c, site, tile), null);
    delete tile[slot]._waterHeat;
    assert.ok(drinkFromTile(s, c, site, tile));
    assert.equal(refillSuitFromSupply(s, site, c, tile), true);
    assert.ok(tile[slot].air < 10 && tile[slot].water < 2 && c.oxygen > 58 && c.hydration > 20);
    assert.equal(inspect(f).ready, false);
  }
});

function tank() {
  const s = currentOutpost(), site = s.sites.wreck, dock = at(site, 4, 11), t = at(site, 5, 11);
  Object.assign(t, {terrain:'floor', building:'gasTank', hp:100});
  initializeStorage(t); initializeElectrical(t); refreshPower(s, site);
  add(dock.imports, extract(at(s.sites.surface,8,10).stock, {air:12.25}));
  const crew = s.crew.filter(c => c.site === site.id);
  for (const c of crew) Object.assign(c, positionOf(dock));
  syncResources(s);
  return { s, site, dock, t, c:crew[0] };
}

test('priority and ordinary tank fills take just the surplus and finish carried deliveries after a change', () => {
  for (const priority of [false, true]) {
    const {s,site,t,dock,c} = tank(), before = totalResources(s);
    set(s, site, dock, 2);
    if (priority) {
      ok(executeAction(s, 'gas.prioritize_air', {site:site.id,...positionOf(t),amount:6}, 'test'));
      assert.equal(priorityAirWork(s, site, {assign:true}).crew, c.id);
    }
    haul(s, c, site, pathTo);
    assert.equal(c.carry.air, 2.25);
    assert.equal(dock.imports.air, 10);
    set(s, site, dock, 3);
    for (let i=0; i<3 && c.carry; i++) haul(s, c, site, pathTo);
    assert.equal(t.machine.input.air, 2.25);
    assert.deepEqual(totalResources(s), before);
    assert.equal(priorityAirWork(s, site), null);
    if (priority) {
      assert.equal(t.machine.priorityAir, 3.75);
      set(s, site, dock, 0);
      assert.equal(priorityAirWork(s, site).phase, 'ready');
    }
  }
});

test('raising the buffer or losing stock releases unpaid promises without a refund', () => {
  const {s,site,t,dock,c} = tank();
  const originalCarry = c.carry;
  ok(executeAction(s, 'gas.prioritize_air', {site:site.id,...positionOf(t),amount:6}, 'test'));
  startRecording(s);
  priorityAirWork(s, site, {assign:true});
  assert.ok(c.intent.items.air > 2.25);
  set(s, site, dock, 2);
  assert.equal(c.intent, null);
  assert.equal(dock.imports.air, 12.25);
  priorityAirWork(s, site, {assign:true});
  assert.equal(c.intent.items.air, 2.25);
  add(t.drop = {}, extract(dock.imports, {air:1}));
  haul(s, c, site, pathTo);
  assert.equal(c.intent, null);
  assert.equal(c.carry, originalCarry);
  assert.equal(dock.imports.air, 11.25);
  stopRecording(s);
  assert.deepEqual(records(s).filter(r => r.event?.id === id + '.pickup_cancelled').map(r => r.event.reason), ['buffer_changed','pickup_recheck']);
});

test('depot sorting keeps the food floor and still moves other goods in the same parcel', () => {
  const f = habitat(), {s,site,dock,depot,crew:[c]} = f;
  dock.imports = { food:4, water:3, air:10, alloy:1 };
  depot.stock = {};
  f.scrubber.machine.enabled = false;
  set(s, site, dock, 2);
  haul(s, c, site, pathTo);
  assert.equal(c.delivery.kind, 'stock');
  assert.deepEqual([c.carry.water, c.carry.alloy], [1,1]);
  assert.deepEqual([dock.imports.food, dock.imports.water, dock.imports.air], [4,2,10]);
});

test('ingredient readiness and native hauling share one aggregate food allowance', () => {
  const s = fresh(), site = s.sites.surface, depot = at(site,8,10), t = at(site,13,10), c = s.crew[0];
  for (const tile of site.tiles) {
    if (tile.machine) tile.machine.enabled = false;
    tile.drop = null;
  }
  t.building = 'galley'; delete t.machine; initializeStorage(t);
  t.machine.recipeId = 'berry_curd';
  depot.stock = {};
  add(depot.stock, typedFood('sunberry', 3)); add(depot.stock, typedFood('curd', 3));
  set(s, site, depot, 2);
  const eligible = () => productionEligibility(s, site, t).requirements.filter(r => r.resource === 'food');
  assert.equal(eligible().reduce((n, r) => n + r.available, 0), 2);
  Object.assign(c, positionOf(depot));
  haul(s, c, site, pathTo);
  assert.equal(c.carry.food, 2);
  assert.equal(foodOfKind(c.carry, 'curd'), 1);
  assert.equal(foodOfKind(c.carry, 'sunberry'), 1);
  assert.equal(depot.stock.food, 4);
  assert.ok(eligible().every(r => r.available === 0));
});

test('machine forecasts can cover a public reserve without offering that water to a farm', () => {
  const s = fresh(), site = s.sites.surface, t = at(site,13,10), depot = at(site,8,10);
  t.building = 'waterReclaimer'; delete t.machine; initializeStorage(t);
  ok(setProductionOrder(s, site.id, t.x, t.y, 'water', 1));
  depot.stock = { water:3 };
  const forecast = () => workshopWaterDemand(s, site.id, t);
  assert.equal(forecast().requests, 2);
  assert.equal(forecast().missing, 0);
  set(s, site, depot, 2);
  assert.equal(forecast().available, 3);
  assert.equal(forecast().missing, 1);
  set(s, site, depot, 3);
  assert.equal(forecast().missing, 2);
});
