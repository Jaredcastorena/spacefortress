import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, serialize, deserialize, step, loadFreight } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { add, extract, syncResources, totalResources, quantity } from '../src/inventory.js';
import { flightAirStatus, freightReserved, freightStatus, freightRequest } from '../src/freight.js';
import { packagedAirHeat } from '../src/packaged-water.js';
import { parcelHeat } from '../src/gas-thermal.js';
import { observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';
import { currentOutpost } from './helpers/current-outpost.js';

const load = 'freight.load';
const fresh = () => createGame(74219, {regionSchema:2});
const depot = s => at(s.sites.surface,8,10);
const close = (a,b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
function act(s, id, args) {
  const r = executeAction(s,id,args,'test');
  assert.ok(r.ok, id + ' ' + r.message);
  return r;
}
function prefill(s, amount) {
  add(s.shuttle.supplies, extract(depot(s).stock, {air:amount}));
  syncResources(s);
}
function isolated() {
  const s = fresh();
  for (const tile of s.sites.surface.tiles) if (tile.machine) {
    act(s, 'production.enable', {site:'surface', x:tile.x, y:tile.y, enabled:false});
  }
  return s;
}
function run(s,id,check) {
  for (let i=0; i<160 && s.jobs.some(j=>j.id===id); i++) {
    step(s,1);
    check?.(s.jobs.find(j=>j.id===id));
  }
  assert.ok(!s.jobs.some(j=>j.id===id), 'job finished in the original time limit');
}

test('manual loading with flight air shares player and agent admission without taking hold space', () => {
  const a = fresh(), b = fresh(), api = createAgentInterface(()=>b);
  const items = {air:10, alloy:8};
  for (const s of [a,b]) prefill(s,9);
  const before = totalResources(a), stock = depot(a).stock.air;
  const player = controlBindings(()=>a).loadFreight(a, items, 'surface', true);
  assert.ok(player.ok,player.message);
  assert.deepEqual(api.act(load,{items,topUpAir:true}),player);
  assert.equal(digest(a),digest(b));
  assert.deepEqual(items,{air:10, alloy:8});
  assert.equal(depot(a).stock.air,stock-11);
  const j = a.jobs.find(j=>j.id===player.job);
  assert.equal(j.flightAir,1);
  assert.deepEqual(j.cost,{air:11,alloy:8});
  assert.equal(freightReserved(a),18);
  assert.equal(freightStatus(a).free,0);
  assert.deepEqual(totalResources(a),before);
  assert.equal(a.shuttle.supplies.air,9);
  assert.equal(quantity(a.shuttle.freight),0);
  const now = observe(a).entities['site:surface'].derived.flightAir;
  assert.equal(now.inProgress,1);
  assert.equal(now.topUp,0);
  assert.equal(now.aboard,9);
  assert.equal(digest(deserialize(serialize(a))),digest(a));
});

test('air preview uses current unclaimed, unlocked local stock without moving or promising a parcel', () => {
  const s = fresh(), t = depot(s);
  prefill(s,9);
  const p = {site:'surface',x:t.x,y:t.y,z:0};
  act(s,'depot.reserve',{...p,resource:'air',minimum:t.stock.air-13});
  act(s,'supply.crew_buffer',{...p,count:2});
  s.crew[0].intent={type:'haul',target:{x:8,y:10,z:0},source:'stock',items:{air:3},destination:{kind:'input',target:{x:7,y:7,z:0}}};
  const before = digest(s), items = {air:10};
  assert.deepEqual(flightAirStatus(s,items),{target:10,aboard:9,topUp:1,reachable:10,cargoAir:10,required:11,shortfall:1,inProgress:0});
  assert.equal(executeAction(s,load,{items,topUpAir:true},'test').ok,false);
  assert.equal(digest(s),before);
  s.crew[0].intent=null;
  assert.equal(flightAirStatus(s,items).reachable,13);
  act(s,'depot.hold',{...p,resource:'air',enabled:true});
  assert.equal(flightAirStatus(s,items).reachable,0);
});

test('empty, overfull, duplicate, foreign, malformed and underfunded orders reject atomically', () => {
  const s = fresh(), t = depot(s);
  t.stock.air=9;
  const unchanged = digest(s);
  for (const args of [{items:{}},{items:{air:19}},{items:{alloy:1}},{items:{air:1},topUpAir:1},{items:{air:1},site:'wreck'},{items:{air:1},flightAir:9}]) {
    assert.equal(executeAction(s,load,{topUpAir:true,...args},'test').ok,false);
    assert.equal(digest(s),unchanged);
  }
  assert.equal(loadFreight(s,{air:1},'surface','yes').ok,false);
  assert.equal(freightRequest(s,'surface','unloadCargo',{},true).ok,false);
  const remote=currentOutpost(), original=digest(remote);
  assert.equal(flightAirStatus(remote),null);
  assert.equal(executeAction(remote,load,{site:'wreck',items:{alloy:1},topUpAir:true},'test').ok,false);
  assert.equal(digest(remote),original);
  const full=fresh();prefill(full,10);
  const before=digest(full);
  assert.equal(executeAction(full,load,{items:{food:1},topUpAir:true},'test').reason,'flight_air_full');
  assert.equal(digest(full),before);
  const a=fresh(), b=fresh();
  act(a,load,{items:{air:1}});
  act(b,load,{items:{air:1},topUpAir:false});
  assert.equal(digest(a),digest(b));
  const busy=digest(a);
  assert.equal(executeAction(a,load,{items:{air:1},topUpAir:true},'test').ok,false);
  assert.equal(digest(a),busy);
});

test('multiple haulers deliver one warm blend, split only on completion, with separate service and cargo events', () => {
  const s=isolated(), t=depot(s);
  prefill(s,8.75);
  const heatBefore=packagedAirHeat(s.shuttle.supplies);
  t.stock._airHeat=parcelHeat(t.stock.air,330);
  act(s,'logistics.assistance',{enabled:true,scope:'shuttle'});
  const stock=t.stock.air, before=totalResources(s).air;
  startRecording(s,{maxRecords:40000,maxBytes:128000000});
  const {job:id}=act(s,load,{items:{air:18},topUpAir:true});
  const carriers=new Set();
  run(s,id,j=>{
    close(totalResources(s).air,before);
    assert.equal(freightStatus(s).free,0);
    if (!j) return;
    for(const c of s.crew) if(c.delivery?.job===id&&c.carry?.air) carriers.add(c.id);
    assert.equal(s.shuttle.supplies.air,8.75);
    assert.equal(quantity(s.shuttle.freight),0);
    assert.equal(freightReserved(s),18);
  });
  assert.ok(carriers.size>1);
  assert.equal(s.shuttle.supplies.air,10);
  assert.equal(s.shuttle.freight.air,18);
  assert.equal(freightReserved(s),0);
  close(t.stock.air,stock-19.25);
  close(packagedAirHeat(s.shuttle.supplies),heatBefore+parcelHeat(1.25,330));
  close(packagedAirHeat(s.shuttle.freight),parcelHeat(18,330));
  assert.equal(stopRecording(s).reason,'stopped');
  const logs=exportRecording(s).trim().split('\n').map(JSON.parse);
  const events=name=>logs.filter(r=>r.event?.id===name).map(r=>r.event);
  assert.deepEqual(events('freight.ordered').map(e=>[e.cargo.air,e.flightAir]),[[18,1.25]]);
  assert.deepEqual(events('freight.loaded').map(e=>e.cargo.air),[18]);
  assert.deepEqual(events('shuttle.supplies.loaded').map(e=>[e.job,e.cargo.air,e.reason]),[[id,1.25,'freight_air_top_up']]);
  assert.ok(logs.some(r=>r.changes?.some(c=>c.system==='flight_service')));
});

test('a partially carried combined job can be cancelled without creating air or occupying either store', () => {
  const s=isolated();
  const before=totalResources(s).air;
  const {job:id}=act(s,load,{items:{air:10},topUpAir:true});
  const j=s.jobs.find(j=>j.id===id);
  let mixed=false;
  for(let i=0;i<80;i++){
    step(s);
    if(j.materials.air>0&&j.sources.some(v=>v.items.air>0)&&s.crew.some(c=>c.delivery?.job===id&&c.carry?.air)){
      mixed=true;break;
    }
  }
  assert.ok(mixed);
  const copy=deserialize(serialize(s));
  for(const state of [s,copy]){
    act(state,'job.cancel',{job:id});
    assert.equal(freightReserved(state),0);
    assert.equal(flightAirStatus(state).topUp,10);
    assert.equal(quantity(state.shuttle.supplies)+quantity(state.shuttle.freight),0);
    close(totalResources(state).air,before);
  }
  assert.equal(digest(copy),digest(s));
});

test('a manifest without packaged air still fills the service tank and never puts that mix in cargo', () => {
  const s=isolated();
  prefill(s,9);
  const {job}=act(s,load,{items:{alloy:2},topUpAir:true});
  run(s,job);
  assert.equal(s.shuttle.supplies.air,10);
  assert.deepEqual(s.shuttle.freight,{alloy:2});
  assert.equal(freightStatus(s).free,16);
  assert.equal(digest(deserialize(serialize(s))),digest(s));
});
