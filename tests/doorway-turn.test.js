import assert from 'node:assert/strict';
import test from 'node:test';
import { at, createGame, serialize, deserialize, step } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { doorOpen, moveCrew, settleQuickDoors, refreshAtmosphere, roomAt } from '../src/atmosphere.js';
import { horizontalNeighbors, positionOf } from '../src/spatial.js';
import { idleDoorwayExit } from '../src/doorway-clearance.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const target={site:'surface',x:10,y:12,z:0};
const doorId='tile:surface:10:12';
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);

// Physical threshold with one idle worker. Start after entry so the first
// atmospheric update has to pay the open door loss even if the exit succeeds.
function visit(mode='quick'){
  const s=createGame(74219,{regionSchema:2}),site=s.sites.surface,c=s.crew[0];
  for(const member of s.crew){
    for(const labor of Object.keys(member.labors))member.labors[labor]=false;
    assert.ok(executeAction(s,'crew.routine',{crew:member.id,policy:'work'},'test').ok);
  }
  Object.assign(c,{x:10,y:11,z:0});
  assert.ok(executeAction(s,'door.mode',{...target,mode},'player').ok);
  assert.ok(moveCrew(c,site,[10,12]));
  settleQuickDoors(s,site);
  refreshAtmosphere(site);
  return {s,c,site,door:at(site,10,12)};
}

test('a real idle turn pays for entry, steps into the habitat and closes through normal occupancy',()=>{
  const {s,c,site,door}=visit();
  const raw=serialize(s),other=deserialize(raw);
  assert.ok(doorOpen(door,s.tick));
  startRecording(s);
  step(s);step(other);
  assert.ok(serialize(s)===serialize(other),'recording and reload preserve the same choice');
  assert.ok(horizontalNeighbors(positionOf(target)).some(p=>p.x===c.x&&p.y===c.y&&p.z===c.z));
  assert.ok(roomAt(site,c.x,c.y,c.z));
  assert.equal(doorOpen(door,s.tick),false);
  const events=rows(s).filter(r=>r.event?.entity===doorId).map(r=>r.event);
  const exit=events.find(e=>e.id==='door.threshold.stepped_aside');
  assert.equal(exit.actor,c.id);
  assert.equal(exit.from,doorId);
  assert.equal(exit.to,'tile:surface:'+c.x+':'+c.y);
  assert.equal(exit.reason,'habitat');
  const ids=events.map(e=>e.id);
  assert.ok(events.some(e=>e.id==='atmosphere.door.vented'&&e.amount>0));
  assert.ok(ids.indexOf('atmosphere.door.vented')<ids.indexOf(exit.id));
  assert.ok(ids.indexOf(exit.id)<ids.indexOf('door.threshold.changed'));
  step(s);
  assert.equal(rows(s).filter(r=>r.event?.id==='door.threshold.stepped_aside'&&r.event.actor===c.id).length,1);
  assert.ok(serialize(deserialize(serialize(s)))===serialize(s));
});

test('automatic timer and hold-open modes do not acquire Quick seal movement',()=>{
  for(const mode of ['auto','open']){
    const {s,c,door}=visit(mode);
    step(s);
    assert.deepEqual(positionOf(c),positionOf(target));
    assert.equal(doorOpen(door,s.tick),true);
  }
});

test('an exterior step needs usable suit reserves and a dry, unoccupied neighbor',()=>{
  const {s,c,site}=visit();
  for(const p of horizontalNeighbors(positionOf(c))){
    const t=at(site,p.x,p.y);
    if(t.terrain==='floor'&&t.building!=='wall')t.fire={intensity:1};
  }
  const exit=idleDoorwayExit(s,site,c);
  assert.equal(exit.reason,'exterior');
  c.oxygen=0;
  assert.equal(idleDoorwayExit(s,site,c),null);
  c.oxygen=100;
  at(site,exit.target.x,exit.target.y).liquid=1;
  assert.equal(idleDoorwayExit(s,site,c),null);
});
