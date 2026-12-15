import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, pathTo, serialize, step } from '../src/simulation.js';
import { roomAt, gasAmount, fillRoom, updateAtmosphere } from '../src/atmosphere.js';
import { executeAction, controlBindings, createAgentInterface } from '../src/controls.js';
import { observe, startRecording, exportRecording, stopRecording } from '../src/telemetry.js';
import { extract, initializeStorage, totalResources } from '../src/inventory.js';
import { packagedAirHeat } from '../src/packaged-water.js';
import { positionOf } from '../src/spatial.js';
import { haul } from '../src/industry.js';
import { inputBatchesWanted } from '../src/production.js';
import { lifeSupportSupplyDemand } from '../src/workshop-supplies.js';
import { habitat, inspect } from './helpers/habitat-readiness.js';

const action='life_support.recycle_only';
const args=(enabled=true)=>({site:'surface',x:7,y:7,z:0,enabled});
const set=(s,enabled=true)=>executeAction(s,action,args(enabled),'test');
const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
const status=s=>observe(s).entities['tile:surface:7:7'].derived.lifeSupport;
const events=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
function fixture() {
  const s=createGame(), site=s.sites.surface, t=at(site,7,7);
  return {s,site,t,room:roomAt(site,7,7),depot:at(site,8,10)};
}

test('the two shared controls toggle refills separately from power, with sparse state and typed events',()=>{
  const {s,t}=fixture(), other=createGame(), api=createAgentInterface(()=>other);
  assert.equal(t.machine.recycleOnly,undefined);
  const initial=status(s);
  assert.ok(initial.makeUpEnabled && initial.operating);
  const stock=totalResources(s), rng=s.rng;
  startRecording(s);
  const response=controlBindings(()=>s).setRecycleOnly(s,'surface',7,7,true);
  assert.ok(response.ok);
  assert.deepEqual(response,api.act(action,args()));
  assert.equal(digest(other),digest(s));
  assert.deepEqual(status(s),{recycleOnly:true,makeUpEnabled:false,operating:true,storedAir:0,incomingAir:0,
    meteredAir:false,meterState:'off',maxAirPerTick:0});
  assert.ok(set(s).ok);
  assert.equal(digest(other),digest(s));
  assert.equal(s.rng,rng);
  assert.deepEqual(totalResources(s),stock);
  assert.ok(executeAction(s,'production.enable',args(false)).ok);
  assert.equal(status(s).operating,false);
  assert.equal(t.machine.recycleOnly,true);
  assert.ok(set(s,false).ok);
  assert.ok(!Object.hasOwn(t.machine,'recycleOnly'));
  assert.equal(status(s).makeUpEnabled,false);
  assert.ok(executeAction(s,'production.enable',args()).ok);
  assert.deepEqual(status(s),initial);
  assert.equal(stopRecording(s).reason,'stopped');
  const rows=events(s);
  const changes=rows.filter(r=>r.event?.id==='life_support.recycle_mode.changed').map(r=>r.event);
  assert.deepEqual(changes.map(e=>[e.entity,e.previous,e.next]),[
    ['tile:surface:7:7',false,true],['tile:surface:7:7',true,false]]);
  assert.ok(rows.some(r=>r.action?.id===action && r.action.source==='player'));
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='life_support')));
});

test('bad site, deck, target, setting and extra fields are rejected without changing the colony',()=>{
  const {s}=fixture(), before=digest(s);
  for (const patch of [{enabled:1},{enabled:null},{enabled:'yes'},{z:2},{site:'missing'},{x:8,y:10},
    {x:7,y:9},{x:'7'},{z:0.1},{clearBuffer:true}]) {
    assert.equal(executeAction(s,action,{...args(),...patch}).ok,false);
    assert.equal(digest(s),before);
  }
});

test('recycling removes smoke and converts CO₂ while keeping a finite heated packet at low pressure',()=>{
  const {s,site,t,room,depot}=fixture();
  fillRoom(room,40);
  room.gas.oxygen-=.4;
  room.gas.co2+=.4;
  room.smoke=.3;
  const mix=t.machine.input=extract(depot.stock,{air:5});
  const packet=structuredClone(mix), heat=packagedAirHeat(mix), before=gasAmount(room.gas);
  const gas=structuredClone(room.gas), cleared=site.fireSafety.smokeCleared;
  const injected=gasAmount(site.atmosphere.injected);
  assert.ok(set(s).ok);
  startRecording(s);
  updateAtmosphere(s);
  assert.equal(stopRecording(s).reason,'stopped');
  close(room.gas.co2,gas.co2-.15);
  close(room.gas.oxygen,gas.oxygen+.15);
  close(room.smoke,.22);
  close(site.fireSafety.smokeCleared-cleared,.08);
  close(gasAmount(room.gas),before);
  close(gasAmount(site.atmosphere.injected),injected);
  assert.deepEqual(t.machine.input,packet);
  close(packagedAirHeat(t.machine.input),heat);
  const rows=events(s);
  const record=rows.find(r=>r.event?.id==='atmosphere.recycled' && r.event.entity==='tile:surface:7:7').event;
  assert.deepEqual([record.co2Converted,record.oxygenProduced,record.smokeFiltered,record.recycleOnly],[.15,.15,.08,true]);
  assert.ok(!rows.some(r=>r.event?.id==='atmosphere.supplied'));
  assert.ok(set(s,false).ok);
  updateAtmosphere(s);
  close(t.machine.input.air,3);
  close(gasAmount(room.gas),before+2);
  close(packagedAirHeat(t.machine.input),heat*3/5);
});

test('no automatic refill or recycling through a blackout, fire, damage or pause',()=>{
  const {s,t,room,depot}=fixture();
  t.machine.input=extract(depot.stock,{air:5});
  fillRoom(room,20);
  room.gas.co2=1;
  room.smoke=1;
  assert.ok(set(s).ok);
  for (const [object,key,blocked] of [[t,'powered',false],[t,'fire',1],[t,'hp',0],[t.machine,'enabled',false]]) {
    const original=object[key];
    object[key]=blocked;
    updateAtmosphere(s);
    assert.equal(t.machine.input.air,5);
    assert.equal(room.gas.co2,1);
    assert.equal(room.smoke,1);
    assert.equal(status(s).operating,false);
    object[key]=original;
  }
  t.hp=50;
  updateAtmosphere(s);
  close(room.gas.co2,.925);
  close(room.smoke,.96);
  assert.equal(t.machine.input.air,5);
});

test('a committed pickup can finish with one owner but the next refill is suppressed',()=>{
  const {s,t,site,depot}=fixture(), carrier=s.crew[0];
  for (const tile of site.tiles) if (tile.machine && tile!==t) tile.machine.enabled=false;
  const target=positionOf(t);
  Object.assign(carrier,{...positionOf(depot),intent:{type:'haul',target:positionOf(depot),source:'stock',
    items:{air:5},destination:{kind:'input',target}},carry:null,delivery:null});
  carrier.labors.hauling=true;
  const old=totalResources(s).air;
  assert.equal(status(s).incomingAir,5);
  assert.ok(set(s).ok);
  assert.equal(inputBatchesWanted(s,site,t),0);
  assert.equal(status(s).incomingAir,5);
  assert.ok(haul(s,carrier,site,pathTo));
  assert.equal(carrier.carry.air,5);
  assert.equal(status(s).incomingAir,5);
  for (let i=0;i<20 && carrier.carry;i++) haul(s,carrier,site,pathTo);
  assert.equal(carrier.carry,null);
  assert.equal(t.machine.input.air,5);
  assert.equal(status(s).incomingAir,0);
  assert.equal(totalResources(s).air,old);
  assert.equal(haul(s,carrier,site,pathTo),false);
  assert.equal(inputBatchesWanted(s,site,t),0);
  assert.ok(set(s,false).ok);
  assert.equal(inputBatchesWanted(s,site,t),2);
  assert.ok(haul(s,carrier,site,pathTo));
});

test('atmosphere processors stop counting refill demand but preserve the flight air target',()=>{
  const {s,site}=fixture(), unit=at(site,8,8);
  Object.assign(unit,{terrain:'floor',building:'atmosphere',hp:100,powered:true});
  initializeStorage(unit);
  const act=(id,a)=>assert.ok(executeAction(s,id,a).ok);
  act('depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'air',minimum:160});
  act('production.order',{site:'surface',x:8,y:8,z:0,mode:'air',limit:0});
  act('supply.policy.configure',{site:'wreck',crewIds:['crew-2','crew-4'],targets:{alloy:1},homeReserve:{},interval:5,enabled:true});
  const demand=()=>lifeSupportSupplyDemand(s,'surface',unit);
  assert.equal(demand().missing,20);
  assert.ok(set(s).ok);
  const d=demand();
  assert.deepEqual([d.requests,d.consumers.length,d.flight.target,d.missing],[0,0,10,10]);
  assert.equal(inputBatchesWanted(s,site,unit),1);
});

test('outpost readiness counts usable air and keeps a powered recycling scrubber eligible',()=>{
  const f=habitat();
  f.scrubber.machine.input=extract(f.depot.stock,{air:10});
  delete f.depot.stock.air;
  const before=inspect(f);
  assert.equal(before.provisions.available.air,10);
  assert.ok(executeAction(f.s,action,{site:f.site.id,...positionOf(f.scrubber),enabled:true}).ok);
  const after=inspect(f);
  assert.equal(after.provisions.available.air,0);
  assert.equal(after.ready,false);
  assert.equal(after.rooms.find(r=>r.volume===9).lifeSupport.length,1);
  assert.equal(f.scrubber.machine.input.air,10);
});

test('the recorder observes ordinary CO₂ conversion without changing subsequent steps',()=>{
  const {s,room}=fixture(), {s:other,room:second}=fixture();
  for (const r of [room,second]) {r.gas.co2=.2;r.gas.oxygen-=.2;}
  startRecording(s);
  step(s);step(other);
  assert.equal(digest(s),digest(other));
  assert.equal(stopRecording(s).reason,'stopped');
  assert.ok(events(s).some(r=>r.event?.id==='atmosphere.recycled' && r.event.recycleOnly===false));
});
