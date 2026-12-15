import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, order, serialize } from '../src/simulation.js';
import { inputBatchesWanted, setProductionOrder, setProductionRecipe, scheduleProduction,
  operateMachine, productionBlock, productionEligibility } from '../src/production.js';
import { setProductionConditions } from '../src/production-conditions.js';
import { initializeStorage, totalResources, add, extract } from '../src/inventory.js';
import { setDepotReserve, setDepotHold, setPileHold } from '../src/storage.js';
import { positionOf, tileEntityId } from '../src/spatial.js';
import { dockAt } from '../src/expedition.js';
import { configureSupplyPolicy } from '../src/supply-policies.js';
import { workshopWaterDemand } from '../src/workshop-supplies.js';
import { roomAt, fillRoom } from '../src/atmosphere.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const ok = result => assert.equal(result.ok, true, result.message);
const make = (site, x, y, building) => {
  const t = at(site, x, y);
  Object.assign(t, { terrain:'floor', building, hp:100, powered:true });
  delete t.machine;
  initializeStorage(t);
  return t;
};
function fixture(limit = 0) {
  const s = createGame(74219, {regionSchema:2}), site = s.sites.surface;
  const producer = make(site,13,10,'waterReclaimer');
  const depot = at(site,8,10), farm = at(site,7,9);
  ok(setProductionOrder(s,'surface',13,10,'water',limit));
  return {s, site, producer, farm, depot, demand:()=>workshopWaterDemand(s,'surface',producer)};
}
function move(from,to,items) {
  const held = extract(from,items); assert.ok(held); add(to,held);
}
function claim(c, source, kind, owner, destination, water) {
  c.intent = {type:'haul',target:positionOf(source),source:kind,items:{water},destination:{kind:destination,target:positionOf(owner)}};
}

// Prepared ownership states, independent of the speed of a particular colony.
test('the selected crop, order window, in-progress batch and delivered water determine the next request', () => {
  const {s,site,farm,producer,demand,depot} = fixture(40);
  assert.equal(demand().requests,2);
  ok(setProductionRecipe(s,'surface',7,9,'sunberry'));
  assert.equal(demand().requests,3);
  ok(setProductionOrder(s,'surface',7,9,'batches',2));
  farm.machine.batch = {water:1,fertilizer:.25}; farm.machine.batchRecipeId = 'fungalcap';
  assert.equal(demand().requests,1.5);
  move(depot.stock, farm.machine.input, {water:1});
  const view=demand();
  assert.deepEqual(view.consumers,[{id:tileEntityId('surface',7,9,0),building:'farm',batches:1,requested:1.5,delivered:1,incoming:0,missing:.5}]);
  assert.deepEqual([view.reserve,view.requests,view.required,view.available,view.missing],[40,.5,40.5,39,1.5]);
  assert.equal(inputBatchesWanted(s,site,producer),2);
  ok(setProductionOrder(s,'surface',7,9,'batches',1));
  assert.equal(demand().requests,0);
});

test('workshop conditions, paused and broken consumers suppress inputs while tanks and pipes stay separate', () => {
  const {s,site,farm,demand}=fixture();
  const air=make(site,8,8,'atmosphere'), tank=make(site,9,8,'waterTank');
  tank.machine.input.water=6;
  assert.equal(demand().requests,4); assert.equal(demand().available,40);
  ok(setProductionConditions(s,'surface',7,9,[{resource:'ore',operator:'at_least',amount:99}]));
  assert.equal(demand().requests,2);
  air.hp=0; assert.equal(demand().requests,0);
  air.hp=100; air.machine.enabled=false;
  ok(setProductionConditions(s,'surface',7,9,[]));
  assert.equal(demand().requests,2);
  farm.machine.enabled=false; assert.equal(demand().consumers.length,0);
});

test('household reserves, held goods and pickup claims change free water without duplicating it', () => {
  const {s,site,producer,farm,depot,demand}=fixture();
  ok(setDepotReserve(s,'surface',8,10,'water',39));
  assert.equal(demand().missing,1);
  const c=s.crew[0];
  claim(c,depot,'stock',farm,'input',1);
  assert.deepEqual([demand().coverage.stock,demand().requests,demand().missing],[0,1,1]);
  c.carry=extract(depot.stock,{water:1}); c.delivery=c.intent.destination;
  assert.equal(demand().consumers[0].incoming,1);
  c.intent=null; move(c.carry,farm.machine.input,{water:1}); c.carry=c.delivery=null;
  assert.equal(demand().missing,1);
  const pile=at(site,12,10); pile.drop={water:.5};
  assert.equal(demand().coverage.loose,.5);
  ok(setPileHold(s,'surface',12,10,'water',true)); assert.equal(demand().coverage.loose,0);
  ok(setDepotReserve(s,'surface',8,10,'water',0));
  ok(setDepotHold(s,'surface',8,10,'water',true));
  assert.equal(demand().available,0);
  assert.equal(inputBatchesWanted(s,site,producer),2);
});

test('a stock delivery fills a protected depot minimum once through claim, pickup and deposit', () => {
  const {s,producer,depot,demand}=fixture(), c=s.crew[0];
  ok(setDepotReserve(s,'surface',8,10,'water',40));
  move(depot.stock,producer.machine.output,{water:2});
  assert.equal(demand().coverage.output,2);
  ok(setDepotReserve(s,'surface',8,10,'water',39));
  claim(c,producer,'output',depot,'stock',2);
  assert.deepEqual([demand().coverage.output,demand().coverage.stockTransit,demand().missing],[0,1,1]);
  c.carry=extract(producer.machine.output,{water:2}); c.delivery=c.intent.destination;
  assert.equal(demand().coverage.stockTransit,1);
  c.intent=null; move(c.carry,depot.stock,{water:2}); c.carry=c.delivery=null;
  assert.deepEqual([demand().coverage.stock,demand().coverage.stockTransit,demand().missing],[1,0,1]);
});

test('stale pickups cannot fund a request, and extra water in one input cannot pay another', () => {
  const {s,site,producer,farm,depot,demand}=fixture();
  const air=make(site,8,8,'atmosphere'); air.machine.input.water=2;
  ok(setProductionOrder(s,'surface',8,8,'batches',1));
  move(depot.stock,{}, {water:40});
  claim(s.crew[0],depot,'stock',farm,'input',2);
  assert.equal(demand().requests,2); assert.equal(demand().missing,2);
  assert.equal(inputBatchesWanted(s,site,producer),2);
});

test('a remote producer follows its own orders and inbound shipment, independent of home stocks', () => {
  const {s,site,demand} = fixture(), remote=s.sites.wreck;
  const t=make(remote,12,10,'iceProcessor');
  make(remote,11,10,'fuelSynthesizer');
  ok(setProductionOrder(s,'wreck',12,10,'water',1));
  const budget=()=>workshopWaterDemand(s,'wreck',t);
  assert.deepEqual([budget().requests,budget().available,budget().missing],[4,0,5]);
  const parcel=extract(at(site,8,10).stock,{water:3});
  s.jobs.push({id:'test-unload',kind:'unloadCargo',site:'wreck',sources:[{items:parcel}],materials:{}});
  assert.equal(budget().coverage.inbound,3); assert.equal(budget().missing,2);
  s.jobs.pop(); add(dockAt(remote).imports,parcel);
  assert.deepEqual([budget().coverage.inbound,budget().coverage.stock,budget().missing],[0,3,2]);
  assert.equal(demand().available,37);
  assert.equal(inputBatchesWanted(s,remote,t),1);
});

test('flight preparation requests water and stands down when the standing order is disabled', () => {
  const {s,site,farm,depot,demand,producer}=fixture();
  farm.machine.enabled=false;
  const t=make(site,8,8,'atmosphere');
  ok(setProductionOrder(s,'surface',8,8,'dispatch',0));
  ok(setDepotReserve(s,'surface',8,10,'air',160));
  ok(setDepotReserve(s,'surface',8,10,'water',40));
  assert.equal(demand().required,0);
  ok(configureSupplyPolicy(s,'wreck',['crew-2','crew-4'],{alloy:1},{},10,true));
  assert.equal(inputBatchesWanted(s,site,t),1);
  assert.equal(demand().missing,1);
  assert.equal(inputBatchesWanted(s,site,producer),2);
  s.supplyPolicies.orders[0].enabled=false;
  assert.equal(demand().missing,0);
  assert.equal(depot.stock.water,40);
});

test('parallel water producers count one promise per job and do not sum their extra targets', () => {
  const {s,site,producer,farm,demand}=fixture(40);
  farm.machine.enabled=false;
  const t=make(site,8,8,'iceProcessor');
  ok(setProductionOrder(s,'surface',8,8,'water',41));
  t.machine.input={ice:2}; producer.machine.input={waste:1};
  const before=serialize(s);
  assert.equal(demand().missing,0); assert.equal(workshopWaterDemand(s,'surface',t).missing,1);
  assert.equal(serialize(s)===before,true);
  scheduleProduction(s,order);
  assert.equal(s.jobs.filter(j=>j.kind==='operate' && ['waterReclaimer','iceProcessor'].includes(j.building)).length,1);
  assert.equal(demand().coverage.promised,2);
  assert.equal(productionBlock(s,site,t),null);
  assert.equal(inputBatchesWanted(s,site,producer),0);
  t.machine.batch=t.machine.input; t.machine.input={};
  assert.equal(demand().coverage.promised,2);
  assert.equal(inputBatchesWanted(s,site,t),0);
});

test('a paid fractional recovery batch finishes after its last consumer pauses, without creating another batch', () => {
  const {s,site,producer:t,farm,demand}=fixture();
  ok(setDepotReserve(s,'surface',8,10,'water',40));
  t.machine.input={waste:1}; t.powered=false;
  assert.equal(productionBlock(s,site,t),'No power');
  t.powered=true; fillRoom(roomAt(site,13,10,0));
  const c=s.crew[0]; Object.assign(c,{x:12,y:10,z:0}); c.skills.production.level=2;
  const result=order(s,'surface',13,10,'operate',t.building,0);ok(result);
  const j=result.job; j.worker=c.id; c.job=j.id;
  const before=totalResources(s);
  startRecording(s);
  operateMachine(s,c,j,site);
  assert.equal(t.machine.batch.waste,1);
  assert.equal(demand().coverage.promised,.5);
  farm.machine.enabled=false;
  for(let i=0;i<100&&s.jobs.includes(j);i++)operateMachine(s,c,j,site);
  assert.equal(t.machine.completed,1); assert.equal(t.machine.output.water,.5);
  assert.equal(totalResources(s).waste,before.waste-1);
  assert.ok(Math.abs(totalResources(s).water-before.water-.5)<1e-8);
  assert.equal(productionEligibility(s,site,t).blockedCode,'order_complete');
  assert.equal(inputBatchesWanted(s,site,t),0);
  const ids=exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(r=>r.event?[r.event.id]:[]);
  assert.deepEqual(ids.filter(id=>id.startsWith('production.batch.')),['production.batch.started','production.batch.completed']);
});
