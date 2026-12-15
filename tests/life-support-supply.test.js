import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, order } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage, extract } from '../src/inventory.js';
import { positionOf } from '../src/spatial.js';
import { inputBatchesWanted, productionBlock } from '../src/production.js';
import { lifeSupportSupplyDemand, workshopWaterDemand } from '../src/workshop-supplies.js';

const ok = result => assert.equal(result.ok, true, result.message);
function install(site, x, building) {
  const t = at(site,x,8);
  Object.assign(t,{building,terrain:'floor',hp:100,powered:true});
  delete t.machine; initializeStorage(t); return t;
}
function fixture() {
  const s=createGame(74219,{regionSchema:2}), site=s.sites.surface;
  const air=install(site,8,'atmosphere'), water=install(site,9,'iceProcessor');
  const depot=at(site,8,10), scrubber=at(site,7,7);
  const act=(id,args)=>ok(executeAction(s,id,args,'player'));
  for(const [resource,minimum] of [['water',40],['air',160]])
    act('depot.reserve',{site:'surface',x:8,y:10,z:0,resource,minimum});
  act('production.enable',{site:'surface',x:7,y:9,z:0,enabled:false});
  for(const [t,mode] of [[air,'air'],[water,'water']])
    act('production.order',{site:'surface',...positionOf(t),mode,limit:0});
  const flight=()=>act('supply.policy.configure',{site:'wreck',crewIds:['crew-2','crew-4'],targets:{alloy:1},homeReserve:{},interval:5,enabled:true});
  return {s, site, air, water, depot, scrubber, flight, demand:()=>lifeSupportSupplyDemand(s,'surface',air)};
}

test('a scrubber and pending flight request separate air batches, which drive real ice processor demand',()=>{
  const {s,site,air,water,flight,demand}=fixture();
  assert.equal(demand().missing,10);
  assert.equal(workshopWaterDemand(s,'surface',water).requests,1);
  flight();
  const d=demand();
  assert.deepEqual([d.requests,d.flight.target,d.available,d.missing],[10,10,0,20]);
  assert.equal(inputBatchesWanted(s,site,air),2);
  assert.equal(workshopWaterDemand(s,'surface',water).requests,2);
  assert.equal(inputBatchesWanted(s,site,water),1);
  air.machine.input={water:2};
  assert.equal(inputBatchesWanted(s,site,water),0);
  ok(order(s,'surface',air.x,air.y,'operate','atmosphere',0));
  const queued=demand();
  assert.deepEqual([queued.coverage.promised,queued.flight.promised,queued.missing],[10,10,10]);
  assert.equal(productionBlock(s,site,air),null);
  air.machine.input={water:1}; air.machine.batch={water:1};
  assert.equal(inputBatchesWanted(s,site,air),1);
  assert.equal(workshopWaterDemand(s,'surface',water).requests,0);
});

test('hauler pickup and carried mix replace rather than duplicate the same life support refill',()=>{
  const {s,air,depot,scrubber,demand,flight}=fixture();
  flight();
  ok(executeAction(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'air',minimum:150}));
  assert.equal(demand().missing,10);
  const c=s.crew[0], destination={kind:'input',target:positionOf(scrubber)};
  c.intent={type:'haul',target:positionOf(depot),source:'stock',items:{air:5},destination};
  assert.equal(demand().consumers[0].incoming,5);
  assert.deepEqual([demand().requests,demand().available,demand().missing],[5,5,10]);
  c.carry=extract(depot.stock,{air:5}); c.delivery=destination;
  assert.equal(demand().missing,10);
  scrubber.machine.input=c.carry; c.intent=c.carry=c.delivery=null;
  assert.equal(demand().requests,5);
  scrubber.machine.input.air=5.25;
  assert.equal(demand().requests,0,'automatic hauling waits for a full five-unit deficit');
  assert.equal(demand().missing,5);
  air.machine.output={air:5};
  assert.equal(demand().missing,0);
});

test('an occupied shuttle suppresses only flight needs, and paused or broken scrubbers request nothing',()=>{
  const {s,site,air,scrubber,flight,demand}=fixture();flight();
  s.departure={site:'wreck'};
  assert.equal(demand().flight.busy,true);
  assert.equal(demand().missing,10);
  scrubber.machine.enabled=false; assert.equal(demand().missing,0);
  scrubber.machine.enabled=true; scrubber.hp=0;
  assert.equal(inputBatchesWanted(s,site,air),0);
  scrubber.hp=100; delete s.departure;
  assert.equal(inputBatchesWanted(s,site,air),2);
});

test('air orders on other planets see only their own life support and extra target',()=>{
  const {s,flight}=fixture();flight();
  const site=s.sites.wreck, t=install(site,8,'atmosphere'), local=install(site,9,'scrubber');
  ok(executeAction(s,'production.order',{site:'wreck',x:8,y:8,z:0,mode:'air',limit:3}));
  const d=lifeSupportSupplyDemand(s,'wreck',t);
  assert.equal(Object.hasOwn(d,'flight'),false);
  assert.equal(d.consumers.length,1); assert.equal(d.consumers[0].building,local.building);
  assert.deepEqual([d.requests,d.reserve,d.required,d.available,d.missing],[10,3,13,0,13]);
  assert.equal(inputBatchesWanted(s,site,t),2);
});

test('air held on a restricted output cannot cover the flight route even when local quantities are sufficient',()=>{
  const {s,air,scrubber,flight,demand}=fixture();
  scrubber.machine.enabled=false; flight();
  air.machine.output={air:10};
  assert.equal(demand().missing,0);
  const linked=executeAction(s,'production.links',{site:'surface',...positionOf(air),inputs:null,outputs:[]});
  ok(linked);
  const d=demand();
  assert.deepEqual([d.available,d.required,d.flight.reachable,d.flight.missing,d.missing],[10,10,0,10,10]);
});
