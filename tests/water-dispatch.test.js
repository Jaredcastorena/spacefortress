import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {at, createGame, serialize, deserialize, step} from '../src/simulation.js';
import {executeAction, controlBindings, createAgentInterface} from '../src/controls.js';
import {inputBatchesWanted, setProductionOrder, validateOriginalWorkshopSupplies, validateProduction} from '../src/production.js';
import {workshopWaterDemand, waterDispatchSupported} from '../src/workshop-supplies.js';
import {dispatchDemand} from '../src/dispatch-demand.js';
import {initializeMaintenance} from '../src/maintenance.js';
import {refreshPower} from '../src/power.js';
import {initializeStorage, extract, totalResources} from '../src/inventory.js';
import {observe, startRecording, exportRecording, stopRecording} from '../src/telemetry.js';

const fresh = () => createGame(74219,{regionSchema:2});
const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const water = {site:'surface',x:13,y:10,z:0,mode:'waterDispatch',limit:0};
const plan = {site:'wreck',targets:{water:4},homeReserve:{water:8},crewIds:['crew-2','crew-4'],enabled:true,interval:60};
function act(s,id,args) {
  const result=executeAction(s,id,args,'player');
  assert.ok(result.ok,result.message);
}
function install(s,building) {
  const home=s.sites.surface, t=at(home,13,10);
  t.building=building;
  initializeMaintenance(t);
  refreshPower(s,home);
  return t;
}
function setup(options={},building='iceProcessor',limit=0) {
  const s=fresh(), home=s.sites.surface, t=install(s,building), depot=at(home,8,10);
  act(s,'production.order',{...water,limit});
  act(s,'supply.policy.configure',{...plan,...options});
  return {s,home,t,depot,p:s.supplyPolicies.orders[0],demand:()=>workshopWaterDemand(s,'surface',t)};
}

test('players and agents issue the same combined water order on both supported home producers',()=>{
  for (const [building,limit] of [['iceProcessor',0],['waterReclaimer',1000]]) {
    const s=fresh(), t=install(s,building), other=deserialize(serialize(s));
    const api=createAgentInterface(()=>other);
    assert.equal(api.definitions().workshopWater.homeFlightMode,'waterDispatch');
    assert.ok(controlBindings(()=>s).setProductionOrder(s,'surface',13,10,'waterDispatch',limit,0).ok);
    assert.ok(api.act('production.order',{...water,limit}).ok);
    assert.deepEqual(t.machine.order,{mode:'waterDispatch',limit,remaining:0,priority:1});
    assert.equal(hash(other),hash(s));
    const restored=deserialize(serialize(s));
    assert.equal(hash(restored),hash(s));
    step(restored);step(s);
    assert.equal(hash(restored),hash(s));
  }
});

test('flight water requires a home producer, a whole limit and a current save',()=>{
  const {s,t}=setup();
  for (const args of [{limit:1001},{limit:-1},{limit:.5},{x:7,y:9},{mode:'dispatch'},{mode:'waterdispatch'}]) {
    const before=hash(s);
    assert.equal(executeAction(s,'production.order',{...water,...args},'test').ok,false);
    assert.equal(hash(s),before);
  }
  assert.equal(waterDispatchSupported('wreck',t),false);
  assert.throws(()=>deserialize(serialize({...s,version:146})),/older save/);
  for(let version=40;version<=146;version++)
    assert.throws(()=>validateOriginalWorkshopSupplies({version,sites:{surface:{tiles:[t]}}}),/older save/);
  const other=at(s.sites.wreck,5,11);
  Object.assign(other,{building:'iceProcessor',terrain:'floor',hp:100});
  initializeStorage(other);
  assert.equal(setProductionOrder(s,'wreck',5,11,'waterDispatch',0).code,'water_dispatch_owner');
  other.machine.order.mode='waterDispatch';
  assert.throws(()=>validateProduction(s),/home ice processor/);
});

test('local inputs, extra stock and cargo have distinct owners, with no passenger water fee',()=>{
  const {s,home,t,demand}=setup({},'iceProcessor',3);
  const before=hash(s), d=demand();
  assert.equal(d.requests,2);
  assert.deepEqual([d.flight.service,d.flight.cargo,d.flight.reserve,d.flight.target],[0,4,8,12]);
  assert.deepEqual([d.reserve,d.required,d.available,d.missing],[3,17,40,0]);
  assert.equal(inputBatchesWanted(s,home,t),0);
  assert.equal(hash(s),before);
  act(s,'production.order',{...water,mode:'water',limit:3});
  assert.equal(demand().required,5);
  assert.equal(demand().flight,undefined);
});

test('a protected depot and fractional reclaimer output leave only the uncovered work',()=>{
  const {s,t,home,demand}=setup({},'waterReclaimer');
  act(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'water',minimum:27});
  const before=totalResources(s);
  assert.equal(demand().missing,1);
  assert.equal(inputBatchesWanted(s,home,t),2);
  t.machine.batch={waste:1};
  const d=demand();
  assert.equal(d.coverage.promised,.5);
  assert.equal(d.flight.promised,.5);
  assert.equal(d.missing,.5);
  assert.equal(inputBatchesWanted(s,home,t),1);
  assert.equal(totalResources(s).water,before.water);
});

test('the hold uses cargo priority even before water exists, then removes the projection on pause',()=>{
  const {s,t,demand,home}=setup({targets:{air:16,water:6,fuel:2},homeReserve:{water:0}});
  act(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'water',minimum:40});
  const fuel=at(home,8,8);
  Object.assign(fuel,{building:'fuelSynthesizer',terrain:'floor',hp:100});
  initializeStorage(fuel);
  act(s,'production.order',{...water,x:8,y:8,mode:'dispatch'});
  assert.equal(demand().flight.cargo,2);
  assert.equal(dispatchDemand(s,fuel).cargo,0);
  act(s,'production.enable',{site:'surface',x:t.x,y:t.y,z:0,enabled:false});
  assert.equal(dispatchDemand(s,fuel).cargo,2);
});

test('booked cargo leaves the forecast, and only explicitly maintained reserves stay active',()=>{
  for(const maintainReserve of [true,false]) {
    const {s,demand}=setup({maintainReserve});
    act(s,'simulation.step',{ticks:1});
    const d=demand();
    assert.equal(s.supplyRun.items.water,4);
    assert.equal(d.flight.busy,true);
    assert.equal(d.flight.activeService,undefined);
    assert.equal(d.flight.cargo,0);
    assert.equal(d.flight.target,maintainReserve?8:0);
    assert.equal(d.required,d.requests+(maintainReserve?8:0));
  }
});

test('one physical homebound parcel can cover both forecasts only once',()=>{
  const {s,p,demand,depot}=setup({maintainReserve:true,prepareNext:true});
  const run=s.supplyRun={id:'supply-9',phase:'returning',jobId:null,site:p.site,items:{alloy:1},returnFreight:{items:{water:6}},crewIds:[...p.crewIds]};
  p.runId=run.id;
  s.mission={site:p.site,phase:'returning',returnFuel:0,crew:[...p.crewIds],capacity:18,cargo:{}};
  s.shuttle.freight=extract(depot.stock,{water:3});
  act(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'water',minimum:40});
  const d=demand();
  assert.deepEqual([d.coverage.inbound,d.available,d.flight.nextTrip.inbound,d.flight.maintenance.inbound,d.flight.transit],[3,3,3,3,3]);
  assert.equal(d.missing,2+8+4-3);
});

test('typed observations expose the flight portion separately from local water needs',()=>{
  const {s,t,demand}=setup();
  const key='tile:surface:13:10';
  const projection=()=>observe(s).entities[key].derived.production.workshopWater;
  assert.deepEqual(projection(),demand());
  const before=hash(s);
  projection().flight.target=999;
  assert.equal(hash(s),before);
  startRecording(s);
  act(s,'supply.policy.configure',{...plan,targets:{water:6}});
  act(s,'production.order',{...water,mode:'water'});
  const trace=exportRecording(s).trim().split('\n').map(JSON.parse);
  stopRecording(s);
  assert.ok(trace.some(r=>r.changes?.some(c=>c.entity===key&&c.system==='water_dispatch')));
  assert.ok(trace.some(r=>r.event?.id==='production.order.configured'&&r.event.before.mode==='waterDispatch'));
  assert.equal(projection().flight,undefined);
  assert.equal(t.machine.order.mode,'water');
});
