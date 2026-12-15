import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createGame, at, order, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { dispatchDemand } from '../src/dispatch-demand.js';
import { supplyPolicyPreview } from '../src/supply-stock.js';
import { dockAt } from '../src/expedition.js';
import { productionBlock, inputBatchesWanted, operateMachine, scheduleProduction } from '../src/production.js';
import { initializeStorage, extract, add, totalResources, syncResources } from '../src/inventory.js';
import { positionOf, horizontalNeighbors } from '../src/spatial.js';

const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const home = s => s.sites.surface;
const store = s => home(s).tiles.find(t => t.stock);
const farm = s => home(s).tiles.find(t => t.building === 'farm');
const policy = s => s.supplyPolicies.orders[0];
const fresh = () => createGame(74219);
function act(s, id, args) {
  const result = executeAction(s, id, args, 'player');
  assert.equal(result.ok, true, result.message);
  return result;
}
function configure(s, targets, homeReserve = {}, site = 'wreck', extra = {}) {
  return act(s, 'supply.policy.configure', {site, crewIds:['crew-2','crew-4'], targets, homeReserve, interval:60, enabled:true, ...extra});
}
const enable = (s, t) => act(s, 'production.order', {site:'surface', ...positionOf(t), mode:'dispatch', limit:0});
function positionOperator(s, t, j) {
  const c = s.crew[0];
  const workCell = horizontalNeighbors(positionOf(t)).find(p => {
    const neighbor = at(home(s), p.x, p.y);
    return !neighbor.building && neighbor.terrain === 'ground';
  });
  assert.ok(workCell);
  Object.assign(c, workCell); c.job = j.id; j.worker = c.id;
  return c;
}
function move(source, target, items) {
  const held = extract(source, items);
  assert.ok(held);
  add(target, held);
}

// These focused cases prepare workshops or transport states. No colony
// journey, travel time, installation cost or power network is inferred.
function workshop(s, building = 'atmosphere', x = 13) {
  const t = at(home(s), x, 13);
  Object.assign(t, {terrain:'floor', hp:100, powered:true, building});
  initializeStorage(t);
  enable(s, t);
  return t;
}

test('one hold applies cargo priority across participating producers, protecting only exported reserves', () => {
  const s = fresh(), air = workshop(s), food = farm(s), fuel = workshop(s, 'fuelSynthesizer', 14);
  enable(s, food);
  configure(s, {air:12, food:20, fuel:9}, {air:145, food:22, fuel:18});
  const before = hash(s);
  const a = dispatchDemand(s, air), b = dispatchDemand(s, food), c = dispatchDemand(s, fuel);
  assert.deepEqual([a.service, a.cargo, a.reserve, a.reachable, a.missing], [10,12,145,160,7]);
  assert.deepEqual([b.service, b.cargo, b.reserve, b.reachable, b.missing], [2,6,22,24,6]);
  assert.deepEqual([c.service, c.cargo, c.reserve, c.reachable, c.missing], [2,0,0,14,0]);
  assert.equal(inputBatchesWanted(s, home(s), air), 1);
  assert.equal(inputBatchesWanted(s, home(s), food), 2);
  assert.equal(inputBatchesWanted(s, home(s), fuel), 0);
  assert.equal(hash(s), before);
  configure(s, {fuel:4}, {fuel:11});
  assert.equal(dispatchDemand(s, fuel).missing, 3);
  assert.equal(inputBatchesWanted(s, home(s), fuel), 2);
});

test('unavailable higher priority goods without a participating workshop do not crowd out food', () => {
  const s = fresh(), t = farm(s);
  enable(s, t); configure(s, {air:99, food:15}, {air:160, food:20});
  assert.equal(dispatchDemand(s, t).cargo, 15);
  const air = workshop(s);
  assert.equal(dispatchDemand(s, t).cargo, 0);
  air.machine.enabled = false;
  assert.equal(dispatchDemand(s, t).cargo, 15);
});

test('multiple policies take a per-product peak, then stand down on pause, busy or satisfied demand', () => {
  const s = fresh(), t = farm(s); enable(s, t);
  assert.equal(dispatchDemand(s, t).policyId, null);
  const a = configure(s, {food:3}, {food:24});
  const b = configure(s, {food:7}, {food:24}, 'comet');
  const d = () => dispatchDemand(s, t);
  assert.equal(d().policyId, b.policy); assert.equal(d().missing, 9);
  act(s, 'supply.policy.enable', {policy:b.policy, enabled:false});
  assert.equal(d().policyId, a.policy); assert.equal(d().missing, 5);
  s.departure = {site:'wreck'};
  assert.equal(d().busy, true); assert.equal(d().missing, 0);
  delete s.departure;
  move(store(s).stock, dockAt(s.sites.wreck).imports, {food:3});
  assert.equal(d().policyId, null);
  assert.equal(inputBatchesWanted(s, home(s), t), 0);
});

test('pickup-only requests need collectible goods before service production starts', () => {
  const s = fresh(), t = workshop(s);
  store(s).storage.withdrawalReserves = {air:160};
  configure(s, {}, {}, 'wreck', {returnPlan:{targets:{alloy:60}, reserve:{alloy:1}}});
  assert.equal(dispatchDemand(s, t).missing, 0);
  move(store(s).stock, dockAt(s.sites.wreck).imports, {alloy:4});
  const d = dispatchDemand(s, t);
  assert.deepEqual([d.service,d.cargo,d.reserve,d.reachable,d.missing], [10,0,0,0,10]);
});

test('one physical output moves through pickup claim, carry, reserve refill and public stock once', () => {
  const s = fresh(), t = workshop(s), depot = store(s), c = s.crew[0];
  configure(s, {alloy:1});
  move(depot.stock, t.machine.output, {air:8});
  depot.storage.withdrawalReserves = {air:155};
  const check = (reachable, transit) => {
    const d = dispatchDemand(s, t);
    assert.deepEqual([d.reachable,d.transit,d.missing], [reachable,transit,10-reachable-transit]);
  };
  check(8,0);
  const destination = {kind:'stock', target:positionOf(depot)};
  c.intent = {type:'haul', source:'output', target:positionOf(t), destination, items:{air:8}};
  check(0,5);
  c.carry = extract(t.machine.output, {air:8}); c.delivery = destination; c.intent = null;
  check(0,5);
  move(c.carry, depot.stock, {air:8}); c.carry = c.delivery = null;
  check(5,0);
});

test('parallel processors share one queue promise, keep their power constraint and finish a paid batch after pause', () => {
  const s = fresh(), a = workshop(s), b = workshop(s,'atmosphere',14);
  store(s).storage.withdrawalReserves = {air:160};
  configure(s, {alloy:1});
  for (const t of [a,b]) move(store(s).stock, t.machine.input, {water:1});
  a.powered = false; assert.equal(productionBlock(s, home(s), a), 'No power'); a.powered = true;
  scheduleProduction(s, order);
  const jobs = s.jobs.filter(j=>j.kind==='operate' && j.building==='atmosphere');
  assert.equal(jobs.length, 1);
  const j = jobs[0], t = at(home(s), j.x, j.y);
  assert.equal(dispatchDemand(s,a).promised,10); assert.equal(dispatchDemand(s,b).missing,0);
  assert.equal(productionBlock(s,home(s),t),null);
  const c = positionOperator(s, t, j);
  operateMachine(s,c,j,home(s),null);
  assert.equal(t.machine.batch.water,1); assert.equal(dispatchDemand(s,t).promised,10);
  act(s,'supply.policy.enable',{policy:policy(s).id,enabled:false});
  for (let i=0; i<60 && s.jobs.includes(j); i++) operateMachine(s,c,j,home(s),null);
  assert.equal(t.machine.completed,1); assert.equal(t.machine.output.air,10);
  assert.equal(inputBatchesWanted(s,home(s),t),0);
  assert.equal(productionBlock(s,home(s),t),'No unmet flight demand');
});

test('prepared first-trip shortage converts one existing water to ten real air and clears service without exporting the reserve', () => {
  const raw = gunzipSync(readFileSync(new URL('./fixtures/supply-policy-shortage-schema91.json.gz', import.meta.url)));
  const s = deserialize(raw.toString()), p = policy(s), preview = () => supplyPolicyPreview(s,p);
  assert.equal(s.tick,204); assert.equal(preview().blocked,'departure_supplies');
  const before = totalResources(s), t = workshop(s);
  const d = dispatchDemand(s,t);
  assert.deepEqual([d.reachable,d.service,d.cargo,d.reserve], [0,preview().serviceGap.air,7,30]);
  assert.equal(d.missing, 37 + d.service);
  move(store(s).stock,t.machine.input,{water:1});
  syncResources(s);
  const queued = order(s,'surface',t.x,t.y,'operate',t.building,t.z);
  assert.equal(queued.ok,true,queued.message);
  const c = positionOperator(s, t, queued.job);
  for (let i=0; i<60 && s.jobs.includes(queued.job); i++) operateMachine(s,c,queued.job,home(s),null);
  assert.equal(t.machine.completed,1);
  const after = totalResources(s);
  assert.equal(after.water,before.water-1); assert.equal(after.air,before.air+10);
  const ready = preview();
  assert.equal(ready.homeReachable.air,10); assert.equal(ready.blocked,null);
  assert.deepEqual(ready.manifest,{food:2,water:2,components:1});
  assert.equal(ready.exportable.air,0);
  assert.equal(dispatchDemand(s,t).missing,d.missing-10);
  assert.equal(s.tick,204);
});
