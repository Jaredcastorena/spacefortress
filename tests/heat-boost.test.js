import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, roomAt, serialize, deserialize, step } from '../src/simulation.js';
import { roomHeatCapacity } from '../src/gas-thermal.js';
import { refreshAtmosphere } from '../src/atmosphere.js';
import { temperature, validateThermal } from '../src/thermal.js';
import { initializeStorage } from '../src/inventory.js';
import { packagedIce } from '../src/packaged-water.js';
import { MELTING_KELVIN } from '../src/water-thermal.js';
import { batteryCoverage, climateBoostStatus, previewPower, refreshPower, updatePower,
  validatePower, initializeElectrical } from '../src/power.js';
import { setFuse } from '../src/fuses.js';
import { createAgentInterface, controlBindings, executeAction } from '../src/controls.js';
import { startRecording, stopRecording, exportRecording, observe } from '../src/telemetry.js';

const action='climate.heat_boost', target={site:'surface',x:12,y:10,z:0};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');
const set=(s,enabled=true)=>executeAction(s,action,{...target,enabled},'test');
function install(site,x,y,building) {
  const t=at(site,x,y);
  assert.equal(t.building,null);
  Object.assign(t,{building,hp:100});
  initializeStorage(t);
  initializeElectrical(t);
  return t;
}
function setTemp(site,room,temp) {
  const change=(temp-temperature(room))*roomHeatCapacity(room);
  site.thermal[change>0?'added':'removed']+=Math.abs(change);
  room.heat+=change;
  refreshAtmosphere(site);
}
// Isolate one cold compartment on a live circuit, with a known amount
// of installed charge and no machine demand from the starter workshops.
function fixture(charge=120) {
  const s=createGame(74219,{regionSchema:2}),site=s.sites.surface;
  for (const t of site.tiles) if (t.machine) t.machine.enabled=false;
  const bank=at(site,13,7);
  bank.charge=charge;
  site.energy.initial=charge;
  const t=install(site,12,10,'climate'), room=roomAt(site,12,10);
  t.cable={hp:100,enabled:true};
  setTemp(site,room,-5);
  refreshPower(s,site);
  return {s,site,bank,t,room,status:()=>climateBoostStatus(site,t)};
}

test('preview is pure, one committed grant meters both ledgers, and the player and agent agree',()=>{
  const {s,site,t,room,status}=fixture(), agent=fixture().s;
  const api=createAgentInterface(()=>agent);
  assert.equal(status().enabled,false);
  const before=room.heat;
  startRecording(s);
  const result=controlBindings(()=>s).setHeatBoost(s,'surface',12,10,true,0);
  assert.equal(result.ok,true);
  assert.deepEqual(api.act(action,{...target,enabled:true}),result);
  assert.equal(digest(s),digest(agent));
  const info=api.observe().entities['tile:surface:12:10'].derived.climateBoost;
  assert.deepEqual(info,status());
  assert.equal(info.allocatedKW,5);
  close(info.heatToSafe,10*roomHeatCapacity(room));
  info.enabled=false;
  assert.ok(api.observe().entities['tile:surface:12:10'].derived.climateBoost.enabled);
  const configured=digest(s);
  previewPower(s,site);
  refreshPower(s,site);
  assert.equal(digest(s),configured);
  assert.equal(room.heat,before);
  assert.equal(site.thermal.heating,0);
  const network=site.circuits.find(n=>n.id===t.circuit);
  assert.equal(network.demand,7);
  assert.equal(batteryCoverage(s,site).find(n=>n.circuit===t.circuit).demandKW,2);
  updatePower(s,site);
  close(room.heat-before,30);
  close(site.thermal.heating,30);
  close(site.energy.consumed,7);
  close(site.energy.generated-site.energy.curtailed,7);
  refreshPower(s,site);
  validatePower(s,site);
  validateThermal(s);
  assert.equal(stopRecording(s).reason,'stopped');
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  const events=rows.flatMap(r=>r.event?[r.event]:[]);
  assert.equal(events.filter(e=>e.id==='climate.heat_boost.changed').length,1);
  const grants=events.filter(e=>e.id==='climate.heat_boost.applied');
  assert.equal(grants.length,1);
  assert.deepEqual([grants[0].energyKJ,grants[0].heatAdded],[5,30]);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='climate_boost')));
});

test('strict controls, cancellation and a live save preserve targets and enforce the computed quote',()=>{
  const {s,t,site}=fixture(), before=digest(s);
  for (const patch of [{enabled:1},{enabled:null},{enabled:'yes'},{x:8},{site:'unknown'},{z:2},{amount:5}]) {
    assert.equal(executeAction(s,action,{...target,enabled:true,...patch},'test').ok,false);
    assert.equal(digest(s),before);
  }
  assert.ok(set(s).ok);
  const raw=serialize(s),other=deserialize(raw);
  assert.ok(serialize(other)===raw);
  for(const mutate of [n=>n.climateBoosts[0].kw++,n=>n.climateBoosts[0].entity='tile:surface:11:10',
    n=>n.climateBoosts.push({...n.climateBoosts[0]}),n=>{delete n.climateBoosts;}]) {
    const clone=JSON.parse(raw);
    mutate(clone.sites.surface.circuits.find(n=>n.climateBoosts));
    assert.throws(()=>deserialize(JSON.stringify(clone)),/climate boost allocation/i);
  }
  step(s);step(other);
  assert.equal(digest(s),digest(other));
  assert.ok(set(s,false).ok);
  assert.equal(t.climate.target,20);
  assert.ok(!Object.hasOwn(t.climate,'heatBoost'));
  assert.ok(!site.circuits.some(n=>n.climateBoosts));
  assert.equal(observe(s).entities['tile:surface:12:10'].derived.climateBoost.enabled,false);
});

test('charging always wins and the forecast excludes extra heater current even under partial sunlight',()=>{
  const {s,site,t,room,status,bank}=fixture(112);
  assert.ok(set(s).ok);
  const network=site.circuits.find(n=>n.id===t.circuit);
  assert.equal(network.charging,8);
  assert.equal(status().allocatedKW,2);
  const before=room.heat;
  updatePower(s,site);
  close(room.heat-before,12);
  assert.equal(bank.charge,120);
  close(site.energy.consumed,4);
  close(site.energy.curtailed,0);
  for (const tile of site.tiles) if(tile.building==='solar') tile.hp=50;
  refreshPower(s,site);
  close(status().allocatedKW,4);
  const coverage=batteryCoverage(s,site).find(n=>n.circuit===t.circuit);
  assert.equal(coverage.demandKW,2);
  assert.equal(coverage.covered,60);
  s.tick=220;
  refreshPower(s,site);
  assert.equal(status().allocatedKW,0);
  const atNight=room.heat;
  updatePower(s,site);
  close(room.heat,atNight);
  close(bank.charge,118);
  close(site.energy.consumed,6);
});

test('pause, fire, leaks, lack of power and cooling never claim boost energy',()=>{
  for (const change of [
    ({t})=>{t.climate.enabled=false;},
    ({t})=>{t.fire=1;},
    ({t})=>{t.hp=0;},
    ({room})=>{room.sealed=false;},
    ({site,room})=>setTemp(site,room,34),
    ({site,room})=>setTemp(site,room,20-8/roomHeatCapacity(room)),
    ({site,bank})=>{bank.charge=0;for(const t of site.tiles) if(t.building==='solar') t.hp=0;}
  ]) {
    const f=fixture();
    change(f);
    assert.ok(set(f.s).ok);
    assert.equal(f.status().allocatedKW,0);
    const before=f.room.heat;
    updatePower(f.s,f.site);
    assert.equal(f.room.heat,before);
  }
});

test('damaged heat output scales, and several units share one room deficit at the last fraction',()=>{
  const {s,site,room,t,status}=fixture();
  t.hp=40;
  assert.ok(set(s).ok);
  close(status().limitKW,2);
  close(status().allocatedKW,2);
  updatePower(s,site);
  close(site.thermal.heating,12);
  const second=install(site,11,10,'climate');
  t.hp=100;
  second.climate.heatBoost=true;
  second.powerPriority=5;
  t.powerPriority=1;
  setTemp(site,room,20-27/roomHeatCapacity(room));
  refreshPower(s,site);
  close(climateBoostStatus(site,second).allocatedKW,.5);
  close(status().allocatedKW,0);
  const before=room.heat;
  updatePower(s,site);
  close(room.heat-before,3);
  close((20-temperature(room))*roomHeatCapacity(room),24);
  close(site.energy.consumed,8.5);
});

test('existing direct and stored ice heating receive their allocation first',()=>{
  for(const direct of [true,false]){
    const {s,site,status}=fixture();
    const ice=install(site,11,10,'iceProcessor');
    if (direct) {
      ice.machine.batch=packagedIce(2,2*MELTING_KELVIN-80);
      ice.machine.surplusHeat=true;
    } else ice.machine.heatStorage=true;
    assert.ok(set(s).ok);
    const network=site.circuits.find(n=>n.id===ice.circuit);
    assert.equal(network[direct?'iceHeaters':'heatStores'][0].kw,3);
    close(status().allocatedKW,4);
    close(network.used,12);
    close(network.curtailed,0);
    assert.equal(batteryCoverage(s,site).find(n=>n.circuit===network.id).demandKW,5);
  }
});

test('the protective device sees additional demand and a rejected route deposits no heat',()=>{
  const s=createGame(74253),site=s.sites.surface;
  for(const t of site.tiles){t.cable=null;if(t.machine)t.machine.enabled=false;}
  install(site,9,9,'advanced');
  const fuse=install(site,10,9,'fuseBox'),unit=install(site,11,8,'climate'),room=roomAt(site,11,8);
  setTemp(site,room,-5);
  assert.ok(setFuse(s,'surface',10,9,true,'ne',0,4).ok);
  const flow=()=>previewPower(s,site).routing.contacts.get('10,9').throughput;
  assert.equal(flow(),2);
  assert.ok(executeAction(s,action,{site:'surface',x:11,y:8,enabled:true},'test').ok);
  assert.equal(flow(),7);
  const before=room.heat,consumed=site.energy.consumed;
  updatePower(s,site);
  assert.equal(fuse.protection.blown,true);
  assert.equal(unit.powered,false);
  assert.equal(room.heat,before);
  assert.equal(site.energy.consumed,consumed);
  assert.equal(site.thermal.heating,0);
  refreshPower(s,site);
  validatePower(s,site);
});
