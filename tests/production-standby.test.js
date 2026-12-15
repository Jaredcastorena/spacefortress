import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, serialize, deserialize, step, order } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, stopRecording } from '../src/telemetry.js';
import { productionStandbyStatus, productionBlock, operateMachine } from '../src/production.js';
import { validateProductionPowerReserves } from '../src/production-power-reserve-persistence.js';
import { refreshPower, previewPower, updatePower, validatePower, initializeElectrical } from '../src/power.js';
import { availablePowerWork } from '../src/power-work.js';
import { updateGasNetworks } from '../src/gas-networks.js';
import { totalResources, syncResources, initializeStorage } from '../src/inventory.js';
import { tileAt } from '../src/spatial.js';

const target = {site:'surface', x:13, y:10, z:0};
const refinery = s => at(s.sites.surface,13,10);
const reading = s => productionStandbyStatus(s,s.sites.surface,refinery(s));
function act(s,id,args) {
  const result = executeAction(s,id,args,'test');
  assert.equal(result.ok,true,result.message);
}
const standby = (s,enabled=true) => act(s,'production.standby',{...target,enabled});
function roundtrip(s) {
  const raw = serialize(s), copy = deserialize(raw);
  assert.ok(serialize(copy) === raw);
  return copy;
}
function events(s) {
  const records = exportRecording(s).trim().split('\n').map(JSON.parse);
  assert.ok(records.at(-1).active);
  stopRecording(s);
  return records;
}

test('player and agent opt in identically, with explicit idle readings, transitions and strict targets',()=>{
  const s = createGame(), other = roundtrip(s), api = createAgentInterface(()=>other);
  const before = serialize(s), nominal = s.sites.surface.power.demand;
  assert.equal(reading(s).enabled,false);
  assert.ok(api.actions().some(a=>a.id==='production.standby'));
  for (const change of [{x:7,y:7},{x:13,y:7},{x:8,y:10},{z:1},{enabled:1},{enabled:null},{extra:true}]) {
    assert.equal(api.act('production.standby',{...target,enabled:true,...change}).ok,false);
    assert.ok(serialize(other) === before);
  }
  startRecording(s);
  const bindings = controlBindings(()=>s);
  assert.ok(bindings.setProductionStandby(s,'surface',13,10,true,0).ok);
  assert.ok(api.act('production.standby',{...target,enabled:true}).ok);
  assert.ok(serialize(s) === serialize(other));
  const view = observe(s), data = view.entities['tile:surface:13:10'].derived.productionStandby;
  assert.equal(view.schemaVersion,108);
  assert.equal(data.reason,'inputs');
  assert.equal(data.ratedKW,3);
  assert.equal(s.sites.surface.power.demand,nominal-3);
  assert.equal(refinery(s).powerStatus,'Workshop standby');
  assert.match(productionBlock(s,s.sites.surface,refinery(s)),/ore/);
  data.holding=false;
  assert.ok(reading(s).holding);
  standby(s);
  refreshPower(s,s.sites.surface);
  standby(s,false);
  assert.ok(serialize(s) === before);
  const rows = events(s);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='production_standby')));
  assert.deepEqual(rows.flatMap(r=>r.event?.id.startsWith('production.standby.')?[r.event.id]:[]),[
    'production.standby.configured','production.standby.entered',
    'production.standby.configured','production.standby.exited',
  ]);
});

test('a held load leaves exactly its rated energy in the bank in darkness and creates no paid work',()=>{
  const s=createGame(), other=roundtrip(s);
  for(const colony of [s,other]) {
    colony.tick=220;
    refreshPower(colony,colony.sites.surface);
  }
  standby(s);
  const site=s.sites.surface, reference=other.sites.surface;
  const before=serialize(s);
  assert.equal(previewPower(s,site).powered.has(refinery(s)),false);
  validatePower(s,site);
  assert.ok(serialize(s)===before);
  updatePower(s,site);updatePower(other,reference);
  assert.equal(site.power.output,0);
  assert.equal(reference.energy.consumed-site.energy.consumed,3);
  assert.equal(site.power.battery-reference.power.battery,3);
  assert.equal(availablePowerWork(s,site,refinery(s)),0);
  assert.ok(at(site,7,7).powered);
  for(const colony of [s,other]) {
    refreshPower(colony,colony.sites.surface);
    validatePower(colony,colony.sites.surface);
  }
});

test('a delivery after allocation cannot buy a free stroke, and the next paid stroke can run only once',()=>{
  const s=createGame(),site=s.sites.surface,t=refinery(s),c=s.crew[3];
  standby(s);
  updatePower(s,site);
  t.machine.input.ore=1;
  refreshPower(s,site);
  assert.ok(t.powered && !reading(s).holding);
  c.x=12;c.y=10;
  const result=order(s,'surface',13,10,'operate','refinery');
  assert.ok(result.ok,result.message);
  const j=result.job;
  j.worker=c.id;c.job=j.id;
  operateMachine(s,c,j,site);
  assert.equal(t.machine.progress,0);
  assert.equal(t.machine.input.ore,1);
  s.tick++;
  updatePower(s,site);
  updateGasNetworks(s);
  assert.equal(availablePowerWork(s,site,t),3);
  operateMachine(s,c,j,site);
  const paid=t.machine.progress;
  assert.ok(paid>0);
  assert.equal(t.machine.batch.ore,1);
  operateMachine(s,c,j,site);
  assert.equal(t.machine.progress,paid);
  assert.equal(availablePowerWork(s,site,t),0);
});

test('manual pause, battery reserve, completed orders and full output remain independent waiting states',()=>{
  const s=createGame(), site=s.sites.surface, t=refinery(s);
  standby(s);
  act(s,'production.enable',{...target,enabled:false});
  assert.ok(!reading(s).holding && reading(s).enabled);
  assert.equal(t.powerStatus,'Paused by player');
  act(s,'production.enable',{...target,enabled:true});
  act(s,'production.power_reserve',{...target,pauseAt:85,resumeAt:95});
  assert.equal(reading(s).holding,false);
  assert.equal(t.powerStatus,'Holding battery reserve');
  roundtrip(s);
  act(s,'production.power_reserve.clear',target);
  assert.equal(reading(s).reason,'inputs');
  act(s,'production.order',{...target,mode:'batches',limit:0});
  assert.equal(reading(s).reason,'order_complete');
  roundtrip(s);
  t.machine.output.alloy=12;
  act(s,'production.order',{...target,mode:'continuous',limit:0});
  assert.equal(reading(s).reason,'output_full');
  t.machine.output={}; t.machine.input.ore=1;
  for(const crew of s.crew)crew.labors.production=false;
  refreshPower(s,site);
  assert.equal(reading(s).holding,false);
  assert.ok(t.powered);
  t.hp=0;
  refreshPower(s,site);
  assert.equal(t.powerStatus,'Needs repair');
  assert.equal(reading(s).holding,false);
});

test('a real stock delivery wakes a workshop, retains a committed batch through save, and returns to standby',()=>{
  const s=createGame(), site=s.sites.surface, t=refinery(s);
  // Isolate the hauling and work cycle with one finite unit already in storage.
  at(site,8,10).stock.ore=1;syncResources(s);
  const stock=totalResources(s);
  act(s,'production.enable',{site:'surface',x:7,y:9,enabled:false});
  act(s,'production.order',{...target,mode:'batches',limit:1});
  standby(s);
  assert.equal(reading(s).reason,'inputs');
  for(let i=0;i<45 && !t.machine.progress;i++)step(s);
  assert.ok(t.machine.progress>0);
  assert.equal(t.machine.batch.ore,1);
  assert.equal(reading(s).holding,false);
  const restored=roundtrip(s);
  for(let i=0;i<35 && !t.machine.completed;i++){
    step(s);step(restored);
  }
  assert.equal(t.machine.completed,1);
  assert.equal(reading(s).reason,'order_complete');
  assert.equal(t.powered,false);
  assert.equal(totalResources(s).ore,stock.ore-1);
  assert.equal(totalResources(s).alloy,stock.alloy+2);
  assert.ok(serialize(s)===serialize(restored));
  roundtrip(s);
});

test('standby validates original schema, true-only sparse storage, physical ownership and cached demand',()=>{
  const s=createGame(), before=serialize(s);
  for(const change of [
    v=>{refinery(v).machine.productionStandby=false;},
    v=>{refinery(v).machine.productionStandby={holding:true};},
    v=>{v.crew[0].productionStandby=true;},
    v=>{at(v.sites.surface,7,7).machine.productionStandby=true;},
    v=>{refinery(v).machine.production_standby=true;},
    v=>{v.version=137;refinery(v).machine.productionStandby=true;},
  ]){
    const v=JSON.parse(before);change(v);
    assert.throws(()=>deserialize(JSON.stringify(v)),/production power reserve/i);
  }
  const malformed=JSON.parse(before);
  Object.defineProperty(refinery(malformed).machine,'productionStandby',{get(){throw Error('getter called');}});
  assert.throws(()=>validateProductionPowerReserves(malformed),/standby/);
  standby(s);
  const stale=JSON.parse(serialize(s));
  delete refinery(stale).machine.productionStandby;
  assert.throws(()=>deserialize(JSON.stringify(stale)),/power|circuit/i);
  assert.ok(reading(roundtrip(s)).holding);
});

test('a remote upper floor opts in without affecting the same coordinates on other floors or sites',()=>{
  const s=createGame(), site=s.sites.wreck;
  assert.ok(site);
  // Independent physical decks isolate owner addressing from stairs and travel.
  const z=1;
  const level=site.tiles.filter(t=>t.z===0).map(t=>({...t,z,building:null,machine:undefined,cable:null}));
  site.tiles.push(...level);site.levels.push({z});
  const t=tileAt(site,{x:2,y:2,z});
  Object.assign(t,{building:'refinery',terrain:'floor',hp:100});
  initializeStorage(t);initializeElectrical(t);
  refreshPower(s,site);
  const home=JSON.stringify(s.sites.surface.power);
  act(s,'production.standby',{site:site.id,x:2,y:2,z,enabled:true});
  assert.equal(productionStandbyStatus(s,site,t).reason,'inputs');
  assert.equal(t.powerStatus,'Workshop standby');
  assert.equal(at(site,2,2).machine?.productionStandby,undefined);
  assert.equal(JSON.stringify(s.sites.surface.power),home);
});
