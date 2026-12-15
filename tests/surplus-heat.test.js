import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, deserialize, serialize, step } from '../src/simulation.js';
import { createAgentInterface, controlBindings, executeAction } from '../src/controls.js';
import { observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';
import { initializeStorage, syncResources } from '../src/inventory.js';
import { packagedIce, packagedIceHeat, packagedWaterHeat } from '../src/packaged-water.js';
import { MELTING_KELVIN } from '../src/water-thermal.js';
import { roomAt } from '../src/atmosphere.js';
import { validateThermal } from '../src/thermal.js';
import { surplusHeatStatus } from '../src/production.js';
import { batteryCoverage, initializeElectrical, previewPower, refreshPower, updatePower, validatePower } from '../src/power.js';
import { availablePowerWork, claimPowerWork } from '../src/power-work.js';
import { setFuse } from '../src/fuses.js';
import { powerDetails } from '../src/power-panels.js';
import { validateProductionPowerReserves } from '../src/production-power-reserve-persistence.js';

const action='production.surplus_heat', target={site:'surface',x:12,y:10,z:0};
const melt=2*MELTING_KELVIN;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
function install(site,x,y,building){
  const tile=at(site,x,y);
  assert.equal(tile.building,null);
  Object.assign(tile,{building,hp:100});
  initializeStorage(tile);
  initializeElectrical(tile);
  return tile;
}
// These prepared circuits isolate delivery, routing and energy accounting.
// The filled battery and committed batch are finite fixture inputs.
function fixture({charge=120,missing=160,loaded=true}={}){
  const s=createGame(74219,{regionSchema:2}),site=s.sites.surface;
  const t=install(site,12,10,'iceProcessor');
  t.cable={hp:100,enabled:true};
  t.machine[loaded?'batch':'input']=packagedIce(2,melt-missing);
  const bank=at(site,13,7);
  bank.charge=charge;
  site.energy.initial=charge;
  for(const tile of site.tiles)if(['farm','refinery'].includes(tile.building))tile.machine.enabled=false;
  refreshPower(s,site);
  syncResources(s);
  return {s,site,t,bank,m:t.machine};
}
function act(s,id=action,args={...target,enabled:true}){
  const r=executeAction(s,id,args,'test');
  assert.equal(r.ok,true,r.message);
}
function reload(s){
  const raw=serialize(s),copy=deserialize(raw);
  assert.ok(serialize(copy)===raw);
  return copy;
}
function rows(s){
  const list=exportRecording(s).trim().split('\n').map(JSON.parse);
  assert.ok(list.at(-1).active);
  stopRecording(s);return list;
}

test('agents and players use one strict opt-in command, with detached projections and typed changes',()=>{
  const {s,site,t}=fixture(),copy=reload(s),api=createAgentInterface(()=>copy);
  const before=serialize(s);
  assert.equal(surplusHeatStatus(site,t).enabled,false);
  assert.deepEqual(api.definitions().surplusHeat,{maxKW:3,heatFraction:.65});
  for(const delta of [{x:13},{z:3},{site:'wreck'},{enabled:0},{enabled:null},{kw:5}]){
    assert.ok(!api.act(action,{...target,enabled:true,...delta}).ok);
    assert.ok(serialize(copy)===before);
  }
  startRecording(s);
  assert.ok(controlBindings(()=>s).setSurplusHeat(s,'surface',12,10,true).ok);
  assert.ok(api.act(action,{...target,enabled:true}).ok);
  assert.ok(serialize(copy)===serialize(s));
  const view=observe(s),h=view.entities['tile:surface:12:10'].derived.surplusHeat;
  assert.equal(view.schemaVersion,108);
  assert.equal(h.plannedKW,3);close(h.heatPerTick,1.95);
  h.enabled=false;assert.ok(surplusHeatStatus(site,t).enabled);
  assert.match(powerDetails(site,t,s),/Surplus ice heating uses 3 kW/);
  act(s);
  act(s,action,{...target,enabled:false});
  assert.ok(serialize(s)===before);
  const records=rows(s);
  assert.ok(records.some(r=>r.changes?.some(c=>c.system==='surplus_heat')));
  assert.equal(records.filter(r=>r.event?.id===action+'.configured').length,2);
  assert.equal(records.filter(r=>r.event?.id===action+'.applied').length,0);
});

test('normal loads and charging come first, then one paid remainder splits between ice and the room',()=>{
  const {s,site,t,bank,m}=fixture({charge:115});
  const room=roomAt(site,t.x,t.y),initial=room.heat,heat=packagedIceHeat(m.batch);
  const ordinary=batteryCoverage(s,site);
  act(s);
  const frozen=serialize(s), plan=previewPower(s,site);
  refreshPower(s,site);validatePower(s,site);
  assert.ok(serialize(s)===frozen);
  assert.deepEqual(batteryCoverage(s,site),ordinary);
  assert.equal(plan.networks[0].charging,5);
  assert.equal(surplusHeatStatus(site,t).plannedKW,1);
  assert.equal(site.power.used,7);
  assert.equal(site.power.curtailed,0);
  startRecording(s);
  updatePower(s,site);
  assert.equal(bank.charge,120);
  assert.equal(site.energy.generated,12);
  assert.equal(site.energy.consumed,7);
  assert.equal(site.energy.curtailed,0);
  close(packagedIceHeat(m.batch)-heat,.65);
  close(room.heat-initial,.35);
  close(site.thermal.equipment,.35);
  assert.equal(m.progress,0);assert.equal(m.completed,0);
  assert.equal(availablePowerWork(s,site,t),3);
  assert.equal(claimPowerWork(s,site,t),3);assert.equal(claimPowerWork(s,site,t),0);
  refreshPower(s,site);validatePower(s,site);validateThermal(s);
  const paid=rows(s).filter(r=>r.event?.id===action+'.applied');
  assert.equal(paid.length,1);
  const e=paid[0].event;
  assert.equal(e.entity,'tile:surface:12:10');
  assert.equal(e.circuit,t.circuit);assert.equal(e.allocated,1);
  close(e.heatAdded+e.wasteHeat,e.allocated);
  assert.match(e.heatRecipient,/^room:surface:/);
});

test('the last fraction is metered exactly, then a melted batch waits for real labor',()=>{
  const {s,site,t,m}=fixture({missing:.26});
  for (const crew of s.crew) crew.labors.production=false;
  act(s);
  close(surplusHeatStatus(site,t).plannedKW,.4);
  updatePower(s,site);
  close(packagedIceHeat(m.batch),melt);
  close(site.energy.consumed,6.4);
  close(site.energy.curtailed,5.6);
  refreshPower(s,site);
  assert.equal(surplusHeatStatus(site,t).reason,'melted');
  assert.equal(m.completed,0);
  assert.equal(m.progress,0);
  assert.equal(m.output.water,undefined);
  step(s);
  close(site.energy.consumed,12.4);
  close(packagedIceHeat(m.batch),melt);
  assert.equal(m.progress,0);
  refreshPower(s,site);reload(s);
});

test('empty feed, paused machinery, reserve holds, service, output jams, fire and darkness block auxiliary heating',()=>{
  const waiting=fixture({loaded:false});act(waiting.s);
  const stored=packagedIceHeat(waiting.m.input);
  updatePower(waiting.s,waiting.site);
  close(packagedIceHeat(waiting.m.input),stored);
  assert.equal(waiting.m.batch.ice,undefined);
  const {s,site,t,m,bank}=fixture();act(s);
  const start=packagedIceHeat(m.batch);
  const check=()=>{
    refreshPower(s,site);
    assert.equal(surplusHeatStatus(site,t).plannedKW,0);
    assert.equal(previewPower(s,site).networks.flatMap(n=>n.heaters).length,0);
    close(packagedIceHeat(m.batch),start);
  };
  m.enabled=false;check();m.enabled=true;
  t.fire={};check();delete t.fire;
  t.hp=0;check();t.hp=100;
  m.output.water=12;check();delete m.output.water;
  s.jobs.push({kind:'service',...target});check();s.jobs.pop();
  m.productionPowerReserve={schema:1,pauseAt:20,resumeAt:60,holding:true};
  check();delete m.productionPowerReserve;
  bank.charge=100;site.energy.initial=100;check();
  s.tick=220;check();
  updatePower(s,site);
  assert.equal(bank.charge,94);assert.ok(t.powered);
  close(packagedIceHeat(m.batch),start);
});

test('two processors split finite excess in power priority order and cannot borrow from isolated arrays',()=>{
  const {s,site,t}=fixture(),second=install(site,11,10,'iceProcessor');
  second.machine.batch=packagedIce(2,melt-160);
  second.powerPriority=5;second.machine.surplusHeat=true;
  act(s);
  assert.equal(surplusHeatStatus(site,second).plannedKW,3);
  assert.equal(surplusHeatStatus(site,t).plannedKW,0);
  second.machine.batch=packagedIce(2,melt-.65);
  refreshPower(s,site);
  close(surplusHeatStatus(site,second).plannedKW,1);
  close(surplusHeatStatus(site,t).plannedKW,2);
  close(site.power.used,12);
  for(const tile of site.tiles)if(tile.building==='solar')tile.cable.enabled=false;
  refreshPower(s,site);
  assert.ok(t.powered && second.powered);
  assert.equal(surplusHeatStatus(site,t).plannedKW,0);
  assert.equal(surplusHeatStatus(site,second).plannedKW,0);
  assert.equal(site.power.curtailed,12);
});

test('extra routed power can blow a fuse and a discarded allocation never heats ice or spends charge',()=>{
  const s=createGame(74253),site=s.sites.surface;
  for(const t of site.tiles){t.cable=null;if(t.machine)t.machine.enabled=false;}
  install(site,9,9,'advanced');
  const fuse=install(site,10,9,'fuseBox'),ice=install(site,11,8,'iceProcessor');
  ice.machine.batch=packagedIce(2,melt-160);
  assert.ok(setFuse(s,'surface',10,9,true,'ne',0,4).ok);
  const flow=()=>previewPower(s,site).routing.contacts.get('10,9').throughput;
  assert.equal(flow(),3);
  act(s,action,{site:'surface',x:11,y:8,enabled:true});
  assert.equal(flow(),6);assert.equal(fuse.protection.blown,false);
  const energy=site.energy.consumed;
  updatePower(s,site);
  assert.equal(fuse.protection.blown,true);
  assert.equal(ice.powered,false);
  close(packagedIceHeat(ice.machine.batch),melt-160);
  assert.equal(site.energy.consumed,energy);
  refreshPower(s,site);validatePower(s,site);
});

test('a staffed melt resumes identically after a reload, with both heat sources and no duplicated grants',()=>{
  const {s,site,m}=fixture({loaded:false,missing:70});
  act(s);act(s,'production.standby',{...target,enabled:true});
  for(let n=0;n<20&&!m.batch.ice;n++)step(s);
  assert.equal(m.batch.ice,2);
  close(packagedIceHeat(m.batch),melt-70+1.95);
  const other=reload(s);
  const tile=at(other.sites.surface,12,10);
  assert.equal(availablePowerWork(other,other.sites.surface,tile),0);
  const before=packagedIceHeat(m.batch);
  step(s);step(other);
  close(packagedIceHeat(m.batch)-before,3.9);
  for(let n=0;n<45&&!m.completed;n++){step(s);step(other);}
  assert.ok(serialize(s)===serialize(other));
  assert.equal(m.completed,1);assert.equal(m.output.water,2);
  close(packagedWaterHeat(m.output),melt);
  assert.equal(site.circuits.some(c=>c.iceHeaters),false);
  reload(s);
});

test('only installed ice processors own the true-only setting and the power cache must match the physical preview',()=>{
  const {s,t}=fixture();act(s);reload(s);
  const raw=serialize(s);
  for(const change of [
    (v,m)=>{m.surplusHeat=false;},(v,m)=>{m.surplusHeat=1;},(v,m)=>{m.surplus_heat=true;},
    v=>{v.version=138;},v=>{v.crew[0].surplusHeat=true;},
    v=>{at(v.sites.surface,13,10).machine.surplusHeat=true;},
    v=>{v.sites.surface.circuits[0].iceHeaters[0].kw=4;},
    v=>{v.sites.surface.circuits[0].iceHeaters[0].entity='tile:surface:11:10';},
    v=>{delete v.sites.surface.circuits[0].iceHeaters;},
  ]){
    const v=JSON.parse(raw);
    change(v,at(v.sites.surface,12,10).machine);
    assert.throws(()=>deserialize(serialize(v)),/surplus heat/i);
  }
  Object.defineProperty(t.machine,'surplusHeat',{get(){throw Error('getter ran');}});
  assert.throws(()=>validateProductionPowerReserves(s),/surplus heat/i);
});
