import test from 'node:test';
import assert from 'node:assert/strict';
import {at, createGame, serialize} from '../src/simulation.js';
import {inputBatchesWanted, setProductionOrder} from '../src/production.js';
import {setProductionLinks} from '../src/production-links.js';
import {initializeStorage, add, extract} from '../src/inventory.js';
import {setDepotHold, setDepotReserve, setDepotAccepted} from '../src/storage.js';
import {positionOf} from '../src/spatial.js';
import {workshopWaterDemand} from '../src/workshop-supplies.js';
import {storageDetails} from '../src/industry-panels.js';
import {startRecording, stopRecording, exportRecording} from '../src/telemetry.js';

const ok = r => assert.ok(r.ok,r.message);
function setup() {
  const s=createGame(74219,{regionSchema:2}),home=s.sites.surface,old=at(home,8,10);
  function build(x,building) {
    const t=at(home,x,8);
    Object.assign(t,{building,terrain:'floor',powered:true,hp:100});
    initializeStorage(t);
    return t;
  }
  const ice=build(9,'iceProcessor'), air=build(8,'atmosphere'), depot=build(10,'stockpile');
  const source={...positionOf(depot),kind:'stock'};
  const route=(t,inputs,outputs)=>ok(setProductionLinks(s,'surface',t.x,t.y,inputs,outputs));
  route(ice,null,[positionOf(depot)]);
  route(air,[source],null);
  ok(setProductionOrder(s,'surface',9,8,'waterDispatch',0));
  return {s,home,old,ice,air,depot,source,route,build,demand:()=>workshopWaterDemand(s,'surface',ice)};
}
const move=(from,to,n)=>add(to,extract(from,{water:n}));

test('dedicated workshop demand wakes the ice processor despite unrelated water at home',()=>{
  const {s,home,ice,air,source,old,route,demand}=setup();
  const initial=serialize(s), d=demand();
  assert.equal(d.available,40);
  assert.equal(d.flight.missing,0);
  assert.equal(d.route.requests,2);
  assert.equal(d.missing,2);
  assert.equal(inputBatchesWanted(s,home,ice),1);
  const panel=storageDetails(ice,s,'surface');
  assert.match(panel,/Linked route<\/dt><dd>2 to make/);
  assert.ok(initial===serialize(s));
  startRecording(s);
  route(air,[source,{...positionOf(old),kind:'stock'}],null);
  assert.equal(demand().missing,0);
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  stopRecording(s);
  assert.ok(rows.some(row=>row.changes?.some(c=>c.system==='workshop_water_route')));
  route(air,[source],null);
  ok(setProductionOrder(s,'surface',9,8,'water',0));
  assert.equal(demand().route,undefined);
  assert.equal(demand().missing,0);
});

test('a linked water parcel replaces its claim, output and delivery as custody changes',()=>{
  const {s,ice,air,depot,old,demand}=setup(), crew=s.crew[0];
  const dest={kind:'stock',target:positionOf(depot)};
  move(old.stock,ice.machine.output,2);
  const check=(output,transit,available,requests=2)=>{
    const {route,missing}=demand();
    assert.deepEqual([route.output,route.transit,route.available,route.requests,missing],[output,transit,available,requests,0]);
  };
  check(2,0,0);
  crew.intent={type:'haul',target:positionOf(ice),source:'output',items:{water:2},destination:dest};
  check(0,2,0);
  crew.carry=extract(ice.machine.output,{water:2});crew.delivery=dest;crew.intent=null;
  check(0,2,0);
  add(depot.stock,crew.carry);crew.delivery=crew.carry=null;
  check(0,0,2);
  crew.intent={type:'haul',target:positionOf(depot),source:'stock',items:{water:2},destination:{kind:'input',target:positionOf(air)}};
  check(0,0,0,0);
  move(depot.stock,air.machine.input,2);crew.intent=null;
  check(0,0,0,0);
});

test('shared consumers and production promises count once with depot limits, holds and minimums',()=>{
  const {s,home,ice,old,depot,build,source,route,demand}=setup();
  const second=build(11,'iceProcessor'), farm=at(home,7,9);
  route(farm,[source],null);
  route(second,null,[positionOf(depot)]);
  move(old.stock,depot.stock,1);
  ok(setDepotReserve(s,'surface',10,8,'water',2));
  assert.deepEqual([demand().route.requests,demand().route.minimumGap,demand().missing],[4,1,5]);
  s.jobs.push({kind:'operate',site:'surface',sources:[],...positionOf(second)});
  assert.equal(demand().missing,3);
  second.machine.batch={ice:2};
  assert.equal(demand().missing,3);
  route(second,null,[positionOf(old)]);
  assert.equal(demand().missing,5);
  depot.storage.limits.water=2;
  assert.equal(demand().missing,1);
  depot.storage.limits.water=1;
  assert.equal(demand().route.blocked,'full');
  delete depot.storage.limits.water;
  ok(setDepotHold(s,'surface',10,8,'water',true));
  assert.equal(demand().route.blocked,'withdrawal_hold');
  assert.equal(inputBatchesWanted(s,home,ice),0);
  ok(setDepotHold(s,'surface',10,8,'water',false));
  ok(setDepotAccepted(s,'surface',10,8,'water',false));
  assert.equal(demand().route.blocked,'not_accepted');
  depot.building=null;
  assert.equal(demand().route.blocked,'missing_depot');
});

test('a dedicated input triggers a paid melt and a physical delivery without draining the other store',async()=>{
  const {step}=await import('../src/simulation.js');
  const {refreshPower}=await import('../src/power.js');
  const {packagedIce}=await import('../src/packaged-water.js');
  const {waterHeatAt,MELTING_KELVIN}=await import('../src/water-thermal.js');
  const {s,home,ice,air,old,demand}=setup();
  // Isolate the two crew-operated processors and their dedicated depot.
  at(home,7,9).machine.enabled=false;
  ice.cable={hp:100,enabled:true};
  air.cable={hp:100,enabled:true};
  ice.machine.input=packagedIce(2,waterHeatAt(2,MELTING_KELVIN-15));
  refreshPower(s,home);
  assert.equal(demand().missing,2);
  assert.equal(old.stock.water,40);
  startRecording(s);
  const moves=[];
  for (let n=0;n<160 && !(air.machine.input.water||air.machine.batch.water);n++) {
    step(s);
    if ((n+1)%4===0 || air.machine.input.water || air.machine.batch.water) {
      const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
      assert.equal(rows.at(-1).reason,null);
      moves.push(...rows.filter(r=>r.event?.id==='inventory.transferred'&&r.event.resources.water).map(r=>r.event));
      stopRecording(s);
      if (!(air.machine.input.water||air.machine.batch.water)) startRecording(s);
    }
  }
  stopRecording(s);
  assert.equal(ice.machine.completed,1);
  assert.ok(!ice.machine.input.ice && !ice.machine.batch.ice);
  for(const [side,entity] of [['from','tile:surface:9:8'],['to','tile:surface:10:8'],['from','tile:surface:10:8'],['to','tile:surface:8:8']])
    assert.equal(moves.filter(e=>e[side].entity===entity).reduce((n,e)=>n+e.resources.water,0),2);
  assert.equal((air.machine.input.water||0)+(air.machine.batch.water||0),2);
  assert.equal(old.stock.water,40);
});
