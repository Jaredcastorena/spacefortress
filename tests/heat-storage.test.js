import test from 'node:test';
import assert from 'node:assert/strict';
import { at,createGame,deserialize,serialize,step } from '../src/simulation.js';
import { initializeStorage,syncResources } from '../src/inventory.js';
import { controlBindings,createAgentInterface,executeAction } from '../src/controls.js';
import { startRecording,stopRecording,exportRecording,observe } from '../src/telemetry.js';
import { heatStorageStatus } from '../src/production.js';
import { batteryCoverage,initializeElectrical,previewPower,refreshPower,updatePower,validatePower } from '../src/power.js';
import { availablePowerWork } from '../src/power-work.js';
import { setFuse } from '../src/fuses.js';
import { roomAt } from '../src/atmosphere.js';
import { validateThermal } from '../src/thermal.js';
import { MELTING_KELVIN } from '../src/water-thermal.js';
import { packagedIce,packagedIceHeat,packagedWaterHeat } from '../src/packaged-water.js';
import { validateProductionPowerReserves } from '../src/production-power-reserve-persistence.js';

const action='production.heat_storage', target={site:'surface',x:12,y:10,z:0}, melt=2*MELTING_KELVIN;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
function install(site,x,y,building) {
  const t=at(site,x,y);
  assert.equal(t.building,null);
  Object.assign(t,{building,hp:100});
  initializeStorage(t);initializeElectrical(t);
  return t;
}
function rig({battery=120,stored=0,cold=0,feed=false}={}) {
  const s=createGame(74219,{regionSchema:2}), site=s.sites.surface;
  const t=install(site,12,10,'iceProcessor'),m=t.machine,bank=at(site,13,7);
  t.cable={hp:100,enabled:true};
  for(const a of site.tiles)if(['farm','refinery'].includes(a.building))a.machine.enabled=false;
  site.energy.initial=bank.charge=battery;
  if(stored)m.iceStoredHeat=stored;
  if(cold)m[feed?'input':'batch']=packagedIce(2,melt-cold);
  syncResources(s);refreshPower(s,site);
  return {s,site,t,m,bank,status:()=>heatStorageStatus(site,t,s)};
}
function act(s,id=action,args={...target,enabled:true}) {
  const result=executeAction(s,id,args,'test');
  assert.ok(result.ok,result.message);
}
function reload(s) {
  const raw=serialize(s),copy=deserialize(raw);
  assert.ok(serialize(copy)===raw);
  return copy;
}
function records(s) {
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  assert.ok(rows.at(-1).active);
  stopRecording(s);
  return rows;
}

test('storage is opt-in and uses the same strict command and detached preview for players and agents',()=>{
  const {s,status}=rig(),other=reload(s),api=createAgentInterface(()=>other);
  const before=serialize(s);
  assert.deepEqual(api.definitions().heatStorage,{capacityKJ:160,maxKW:3,maxReleaseKJ:8,heatFraction:.65});
  assert.ok(!status().enabled);
  for(const change of [{enabled:1},{x:13},{site:'wreck'},{z:1},{stored:1}]){
    assert.ok(!api.act(action,{...target,enabled:true,...change}).ok);
    assert.ok(serialize(other)===before);
  }
  startRecording(s);
  assert.ok(controlBindings(()=>s).setHeatStorage(s,'surface',12,10,true).ok);
  assert.ok(api.act(action,{...target,enabled:true}).ok);
  assert.ok(serialize(other)===serialize(s));
  const view=observe(s),preview=view.entities['tile:surface:12:10'].derived.heatStorage;
  assert.equal(view.schemaVersion,108);assert.equal(preview.plannedKW,3);
  preview.enabled=false;assert.ok(status().enabled);
  act(s);act(s,action,{...target,enabled:false});
  assert.ok(serialize(s)===before);
  const rows=records(s);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='heat_storage')));
  assert.equal(rows.filter(r=>r.event?.id===action+'.configured').length,2);
});

test('only otherwise curtailed power charges the insulated store, with measured room waste',()=>{
  const {s,site,t,bank,m,status}=rig({battery:115});
  const coverage=batteryCoverage(s,site), room=roomAt(site,12,10), before=room.heat;
  act(s);
  assert.equal(status().plannedKW,1);close(status().heatPerTick,.65);
  assert.deepEqual(batteryCoverage(s,site),coverage);
  const snapshot=serialize(s);
  previewPower(s,site);refreshPower(s,site);validatePower(s,site);
  assert.ok(snapshot===serialize(s));
  startRecording(s);updatePower(s,site);
  assert.equal(bank.charge,120);assert.equal(site.energy.consumed,7);
  assert.equal(availablePowerWork(s,site,t),3);
  close(m.iceStoredHeat,.65);close(room.heat-before,.35);close(site.thermal.equipment,.35);
  refreshPower(s,site);validatePower(s,site);validateThermal(s);
  const events=records(s).filter(r=>r.event?.id===action+'.charged');
  assert.equal(events.length,1);
  const e=events[0].event;
  close(e.allocated,e.heatAdded+e.wasteHeat);close(e.after-e.before,e.heatAdded);
  reload(s);
});

test('standby can capture the last fraction without granting work, then holds full through disable and reload',()=>{
  const {s,site,t,m,status}=rig({stored:159.35});
  act(s,'production.standby');act(s);
  assert.ok(!t.powered);close(status().plannedKW,1);
  updatePower(s,site);
  assert.equal(availablePowerWork(s,site,t),0);
  assert.equal(m.iceStoredHeat,160);assert.equal(m.progress,0);
  refreshPower(s,site);assert.equal(status().reason,'full');
  assert.ok(!site.circuits.some(c=>c.heatStores));
  act(s,action,{...target,enabled:false});
  const other=reload(s);
  assert.equal(at(other.sites.surface,12,10).machine.iceStoredHeat,160);
  assert.equal(status().reason,'off');
});

test('an unpowered, disconnected melt consumes only stored heat and stops at the phase boundary',()=>{
  const {s,site,t,m,status}=rig({stored:30,cold:10.25,battery:0});
  s.tick=220;t.cable=null;
  act(s);assert.equal(status().releaseKJ,8);
  assert.equal(status().plannedKW,0);
  startRecording(s);
  for(const [stored,remaining] of [[22,2.25],[19.75,0],[19.75,0]]){
    updatePower(s,site);refreshPower(s,site);
    assert.equal(t.powered,false);assert.equal(site.energy.consumed,0);
    close(m.iceStoredHeat,stored);close(packagedIceHeat(m.batch),melt-remaining);
    assert.equal(m.batch.ice,2);assert.equal(m.progress,0);assert.equal(m.output.water,undefined);
    assert.equal(availablePowerWork(s,site,t),0);
  }
  const rows=records(s).filter(r=>r.event?.id===action+'.released');
  assert.equal(rows.length,2);
  for(const {event:e} of rows)close(e.before-e.after,e.heatAfter-e.heatBefore);
  validatePower(s,site);
});

test('direct heating precedes passive transfer, with neither overfill nor double charging',()=>{
  const {s,site,m,status}=rig({stored:1,cold:2.25});
  act(s);act(s,'production.surplus_heat');
  assert.equal(status().plannedKW,0);close(status().releaseKJ,.30);
  updatePower(s,site);
  close(m.iceStoredHeat,.70);close(packagedIceHeat(m.batch),melt);
  assert.equal(site.energy.consumed,9);
  refreshPower(s,site);
  assert.equal(status().plannedKW,3);assert.equal(status().releaseKJ,0);
});

test('empty storage disappears on discharge and unclaimed input stays cold until a crew member loads it',()=>{
  const {s,site,m,status}=rig({stored:3,cold:160,feed:true});
  act(s);updatePower(s,site);
  close(packagedIceHeat(m.input),melt-160);assert.equal(m.batch.ice,undefined);
  close(m.iceStoredHeat,4.95);
  m.batch=m.input;m.input={};
  refreshPower(s,site);close(status().releaseKJ,4.95);
  updatePower(s,site);close(packagedIceHeat(m.batch),melt-155.05);
  assert.ok(!Object.hasOwn(m,'iceStoredHeat'));
  refreshPower(s,site);validatePower(s,site);reload(s);
});

test('paused, reserved, burning, broken and battery-held processors retain heat without transferring it',()=>{
  for(const cold of [0,80]){
    const {s,site,t,m,status}=rig({stored:10,cold});
    act(s);
    function held(reason) {
      refreshPower(s,site);
      assert.equal(status().reason,reason);
      assert.equal(status().plannedKW,0);assert.equal(status().releaseKJ,0);
      updatePower(s,site);assert.equal(m.iceStoredHeat,10);
    }
    m.enabled=false;held('paused');m.enabled=true;
    t.fire={};held('unavailable');delete t.fire;
    t.hp=0;held('unavailable');t.hp=100;
    s.jobs.push({...target,kind:'service'});held('service');s.jobs.pop();
    m.productionPowerReserve={schema:1,pauseAt:20,resumeAt:60,holding:true};held('power_reserve');
  }
});

test('a fuse that opens under the extra load discards the draft charge and does not spend energy',()=>{
  const s=createGame(74253),site=s.sites.surface;
  for(const t of site.tiles){t.cable=null;if(t.machine)t.machine.enabled=false;}
  install(site,9,9,'advanced');
  const fuse=install(site,10,9,'fuseBox'),ice=install(site,11,8,'iceProcessor');
  assert.ok(setFuse(s,'surface',10,9,true,'ne',0,4).ok);
  act(s,action,{site:'surface',x:11,y:8,enabled:true});
  assert.equal(previewPower(s,site).routing.contacts.get('10,9').throughput,6);
  assert.equal(fuse.protection.blown,false);
  updatePower(s,site);
  assert.ok(fuse.protection.blown);assert.equal(ice.machine.iceStoredHeat,undefined);
  assert.equal(site.energy.consumed,0);assert.equal(site.thermal.equipment,0);
  refreshPower(s,site);validatePower(s,site);
});

test('a paid melt can resume mid-transfer, consumes real ice and still needs operator labor',()=>{
  const {s,m}=rig({stored:140,cold:160,feed:true});
  act(s);act(s,'production.surplus_heat');
  for(let i=0;i<20&&!m.batch.ice;i++)step(s);
  assert.equal(m.batch.ice,2);
  step(s);
  const other=reload(s);
  assert.ok(m.iceStoredHeat>0 && m.iceStoredHeat<160);assert.equal(m.output.water,undefined);
  for(let i=0;i<50&&!m.completed;i++){step(s);step(other);}
  assert.ok(serialize(s)===serialize(other));
  assert.equal(m.completed,1);assert.equal(m.output.water,2);
  close(packagedWaterHeat(m.output),melt);reload(s);
});

test('actual dismantling returns all residual heat once, including a disabled store',()=>{
  const {s,t}=rig({stored:62.5});
  act(s,'job.order',{...target,kind:'remove'});
  startRecording(s);
  for(let i=0;i<45&&t.building;i++)step(s);
  assert.equal(t.building,null);assert.equal(t.machine,undefined);
  const events=records(s).filter(r=>r.event?.id===action+'.removed');
  assert.equal(events.length,1);assert.equal(events[0].event.heat,62.5);
  assert.match(events[0].event.heatRecipient,/^room:/);
  validateThermal(s);reload(s);
});

test('only installed ice processors own bounded stored heat, and old saves cannot smuggle fields or allocations',()=>{
  const {s,t}=rig({stored:15});act(s);reload(s);
  const raw=serialize(s);
  for(const change of [
    (v,m)=>{m.heatStorage=false;},(v,m)=>{m.iceStoredHeat=0;},(v,m)=>{m.iceStoredHeat=160.01;},
    (v,m)=>{m.iceStoredHeat='2';},(v,m)=>{m.ice_stored_heat=3;},v=>{v.version=141;},
    v=>{v.crew[0].heatStorage=true;},v=>{at(v.sites.surface,13,10).machine.iceStoredHeat=4;},
    v=>{v.sites.surface.circuits[0].heatStores[0].kw=2;},
    v=>{v.sites.surface.circuits[0].heatStores[0].entity='tile:surface:11:10';},
    v=>{delete v.sites.surface.circuits[0].heatStores;},
  ]){
    const v=JSON.parse(raw);change(v,at(v.sites.surface,12,10).machine);
    assert.throws(()=>deserialize(serialize(v)),/heat storage|surplus heat/i);
  }
  Object.defineProperty(t.machine,'iceStoredHeat',{get(){throw Error('getter ran');}});
  assert.throws(()=>validateProductionPowerReserves(s),/heat storage/i);
});

test('competing stores share only the local remainder after direct heating in priority order',()=>{
  const {s,site,t,status}=rig(),second=install(site,11,10,'iceProcessor');
  t.powerPriority=5;second.powerPriority=1;
  second.machine.heatStorage=true;
  second.machine.surplusHeat=true;
  second.machine.batch=packagedIce(2,melt-.65);
  act(s);
  // Nine ordinary kW, then one for the lower-priority live batch.
  close(status().plannedKW,2);
  close(heatStorageStatus(site,second,s).plannedKW,0);
  updatePower(s,site);refreshPower(s,site);
  close(t.machine.iceStoredHeat,1.30);close(packagedIceHeat(second.machine.batch),melt);
  assert.equal(second.machine.iceStoredHeat,undefined);
  // With no cold load, changing priority gives the other store all 3 kW.
  close(status().plannedKW,3);
  t.powerPriority=1;second.powerPriority=5;
  refreshPower(s,site);close(status().plannedKW,0);close(heatStorageStatus(site,second,s).plannedKW,3);
  for(const tile of site.tiles)if(tile.building==='solar')tile.cable.enabled=false;
  refreshPower(s,site);
  assert.ok(t.powered && second.powered);
  close(site.power.curtailed,12);
  assert.ok(!site.circuits.some(c=>c.heatStores));
  updatePower(s,site);
  close(t.machine.iceStoredHeat,1.30);assert.equal(second.machine.iceStoredHeat,undefined);
});
