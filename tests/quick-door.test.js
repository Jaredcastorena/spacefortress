import test from 'node:test';
import assert from 'node:assert/strict';
import {at, createGame, deserialize, serialize, step, updateRooms} from '../src/simulation.js';
import {controlBindings, createAgentInterface, executeAction} from '../src/controls.js';
import {GASES, doorOpen, fillRoom, gasAmount, moveCrew, refreshAtmosphere, setDoorMode,
  settleQuickDoors, updateAtmosphere, validatePressureDoors} from '../src/atmosphere.js';
import {liquidOpen} from '../src/liquids.js';
import {exportRecording, startRecording, stopRecording, observe} from '../src/telemetry.js';
import {fixture as airlock} from './helpers/airlock-fixture.js';
import {tileAt} from '../src/spatial.js';
import {neighbors} from '../src/geometry.js';

const target={site:'surface',x:10,y:12,z:0,mode:'quick'};
const id='tile:surface:10:12';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
function setup(mode='quick'){
  const s=createGame(), site=s.sites.surface, door=at(site,10,12), c=s.crew[0];
  Object.assign(c,{x:10,y:11});
  assert.ok(executeAction(s,'door.mode',{...target,mode},'test').ok);
  return {s,site,door,c};
}
function finishMovement(s,site){
  settleQuickDoors(s,site);
  refreshAtmosphere(site);
}
function gasStep(s){s.tick++;updateAtmosphere(s);}
function records(s){
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  stopRecording(s);
  return rows;
}

test('shared pressure door commands expose Quick seal to players, agents and recordings',()=>{
  const s=createGame(), other=deserialize(serialize(s)), api=createAgentInterface(()=>other);
  const initial=serialize(other);
  for(const patch of [{mode:'fast'},{z:8},{mode:null},{site:'wreck',x:0,y:0},{x:11},{doorUntil:9}]){
    assert.equal(api.act('door.mode',{...target,...patch}).ok,false);
    assert.ok(serialize(other)===initial);
  }
  startRecording(s);
  assert.ok(controlBindings(()=>s).setDoorMode(s,'surface',10,12,'quick',0).ok);
  assert.ok(api.act('door.mode',target).ok);
  assert.ok(serialize(s)===serialize(other));
  assert.equal(observe(s).entities[id].doorMode,'quick');
  assert.equal(observe(s).schemaVersion,108);
  assert.ok(executeAction(s,'door.mode',target,'test').ok);
  const rows=records(s);
  assert.deepEqual(rows.filter(r=>r.event?.id==='door.mode.changed').map(r=>[r.event.entity,r.event.previous,r.event.next]),[[id,'auto','quick']]);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='doors')));
});

test('one crossing pays an open flow tick and then seals without the automatic tail',()=>{
  function cross(mode){
    const {s,site,door,c}=setup(mode), room=site.rooms[0], before={...room.gas};
    room.smoke=.4;
    startRecording(s);
    assert.ok(moveCrew(c,site,[10,12]));
    finishMovement(s,site);
    assert.ok(liquidOpen(site,door,s.tick+1));
    gasStep(s);
    const first=gasAmount(site.atmosphere.vented);
    assert.ok(first>0);
    assert.ok(moveCrew(c,site,[10,13]));
    finishMovement(s,site);
    assert.equal(liquidOpen(site,door,s.tick+1),mode==='auto');
    assert.equal(room.sealed,mode==='quick');
    gasStep(s);gasStep(s);gasStep(s);
    assert.ok(room.sealed);
    const events=records(s).map(r=>r.event).filter(Boolean);
    const losses=events.filter(e=>e.id==='atmosphere.door.vented');
    assert.equal(losses.length,mode==='quick'?1:3);
    const sum=f=>losses.reduce((n,e)=>n+f(e),0);
    for(const e of losses){
      assert.equal(e.entity,id);assert.equal(e.mode,mode);assert.equal(e.open,true);
      assert.equal(e.to,'space:surface');assert.equal(e.from,'room:surface:7,7');
      close(gasAmount(e.gas),e.amount);
    }
    for(const g of GASES){
      close(sum(e=>e.gas[g]),site.atmosphere.vented[g]);
      close(before[g],room.gas[g]+site.atmosphere.vented[g]);
    }
    close(sum(e=>e.heat),site.thermal.gasVented);
    close(sum(e=>e.smoke),site.fireSafety.smokeVented);
    if(mode==='quick'){
      assert.deepEqual(events.filter(e=>e.id==='door.threshold.changed').map(e=>[e.occupied,e.open]),[[true,true],[false,false]]);
      close(first,gasAmount(site.atmosphere.vented));
    }
    return {first,total:gasAmount(site.atmosphere.vented)};
  }
  const fast=cross('quick'),auto=cross('auto');
  close(fast.first,auto.first);assert.ok(fast.total<auto.total);
});

test('a stopped crew member, another passerby and then a living animal hold one threshold',()=>{
  const {s,site,c,door}=setup();
  assert.ok(moveCrew(c,site,[10,12]));
  for(let i=0;i<6;i++){gasStep(s);assert.ok(doorOpen(door,s.tick));}
  assert.equal(setDoorMode(s,'surface',10,12,'closed').ok,false);
  const other=s.crew[1];
  Object.assign(other,{x:10,y:12});
  assert.ok(moveCrew(c,site,[10,13]));finishMovement(s,site);
  assert.ok(doorOpen(door,s.tick));
  const animal=s.creatures[0];
  Object.assign(animal,{x:10,y:12,z:0});
  assert.ok(moveCrew(other,site,[10,11]));finishMovement(s,site);
  assert.ok(doorOpen(door,s.tick));
  assert.equal(setDoorMode(s,'surface',10,12,'closed').ok,false);
  animal.health=0;finishMovement(s,site);
  assert.equal(doorOpen(door,s.tick),false);
});

test('switching modes never shuts on a passerby and failures still leak',()=>{
  const {s,site,c,door}=setup('open');
  assert.ok(moveCrew(c,site,[10,12]));
  for (const mode of ['quick','auto','quick']){
    assert.ok(setDoorMode(s,'surface',10,12,mode).ok);
    assert.ok(doorOpen(door,s.tick));
  }
  assert.ok(moveCrew(c,site,[10,13]));finishMovement(s,site);
  door.hp=50;
  startRecording(s);gasStep(s);
  const leak=gasAmount(site.atmosphere.vented);
  assert.ok(leak>0 && !doorOpen(door,s.tick));
  door.hp=0;gasStep(s);
  assert.ok(doorOpen(door,s.tick)&&liquidOpen(site,door));
  assert.ok(gasAmount(site.atmosphere.vented)>2*leak);
  assert.deepEqual(records(s).filter(r=>r.event?.id==='atmosphere.door.vented').map(r=>r.event.open),[false,true]);
});

test('quick doors are deck-local and distinguish internal transfer from venting',()=>{
  const size=7,site={id:'wreck',size,levels:[{z:0},{z:2}],tiles:[],rooms:[]};
  for(const {z} of site.levels){
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)
      site.tiles.push({x,y,z,building:'wall',terrain:'floor',hp:100});
  }
  const [x,y]=neighbors(3,3)[0], t=z=>tileAt(site,{x:3,y:3,z});
  for (const {z} of site.levels){
    t(z).building='door';
    tileAt(site,{x,y,z}).building=null;
    const [a,b]=neighbors(3,3)[3];
    tileAt(site,{x:a,y:b,z}).building=null;
  }
  updateRooms(site);assert.equal(site.rooms.length,4);
  const s={sites:{wreck:site},tick:0,crew:[{site:'wreck',health:100,x:3,y:3,z:2}],creatures:[]};
  for(const z of [0,2])assert.ok(setDoorMode(s,'wreck',3,3,'quick',z).ok);
  assert.equal(doorOpen(t(0),0),false);assert.ok(doorOpen(t(2),0));
  const [a,b]=site.rooms.filter(r=>r.z===2);fillRoom(a);
  const initial=gasAmount(a.gas);
  gasStep(s);
  assert.ok(gasAmount(b.gas)>0);
  close(gasAmount(a.gas)+gasAmount(b.gas),initial);
  close(gasAmount(site.atmosphere.vented),0);
});

test('bound airlock doors reject player overrides and forged Quick seal saves',()=>{
  const {s,site,inner,outer}=airlock();
  for(const d of [inner,outer]){
    const before=serialize(s);
    const result=executeAction(s,'door.mode',{...target,x:d.x,y:d.y},'test');
    assert.equal(result.code,'simulation_rejected');
    assert.equal(result.reason,'airlock_controlled');assert.ok(before===serialize(s));
    d.doorMode='quick';
    assert.throws(()=>validatePressureDoors(s,site,140),/quick seal/);
    d.doorMode='closed';
  }
});

test('occupied doors reload exactly and reject foreign modes, clocks and pre-140 headers',()=>{
  const {s,site,c}=setup();
  assert.ok(moveCrew(c,site,[10,12]));finishMovement(s,site);
  const raw=serialize(s), restored=deserialize(raw);
  assert.equal(restored.version,161);
  assert.ok(serialize(restored)===raw);
  for(const alter of [
    v=>{v.version=139;},v=>{v.crew[0].y=11;},(v,d)=>{d.doorUntil=1;},
    (v,d)=>{d.doorUntil=0;},v=>{at(v.sites.surface,8,10).doorMode='quick';},
  ]){
    const copy=JSON.parse(raw);alter(copy,at(copy.sites.surface,10,12));
    assert.throws(()=>deserialize(JSON.stringify(copy)),/quick seal/);
  }
  startRecording(s);
  step(s,3);step(restored,3);
  assert.ok(serialize(s)===serialize(restored));
  assert.ok(records(s).some(r=>r.event?.id==='atmosphere.door.vented'));
});
