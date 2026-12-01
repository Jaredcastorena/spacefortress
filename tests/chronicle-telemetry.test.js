import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,serialize,deserialize} from '../src/simulation.js';
import {executeAction,controlBindings,createAgentInterface} from '../src/controls.js';
import {TELEMETRY_VERSION,observe,startRecording,exportRecording,emitEvent} from '../src/telemetry.js';
import {chronicleStatus} from '../src/chronicle.js';

const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
const step=s=>assert.equal(executeAction(s,'simulation.step',{ticks:1}).ok,true);

test('persistent contact history is identical with recording off, player recording and agent recording',()=>{
  const plain=createGame(74219,{regionSchema:2}),player=deserialize(serialize(plain)),agent=deserialize(serialize(plain));
  assert.equal(Object.hasOwn(plain,'chronicle'),false);
  startRecording(player);startRecording(agent);
  assert.equal(executeAction(plain,'trade.contact').ok,true);
  assert.equal(controlBindings(()=>player).contactTrader(player).ok,true);
  assert.equal(createAgentInterface(()=>agent).act('trade.contact').ok,true);
  assert.equal(serialize(plain),serialize(player));assert.equal(serialize(plain),serialize(agent));
  assert.equal(plain.chronicle.entries.length,1);
  assert.equal(plain.chronicle.entries[0].kind,'contact');
  for(const [s,source] of [[player,'player'],[agent,'agent']]){
    const record=rows(s).find(r=>r.event?.id==='trade.contacted');
    assert.equal(record.event.chronicle,s.chronicle.entries[0].id);
    assert.equal(rows(s).find(r=>r.action?.id==='trade.contact').action.source,source);
  }
  const before=serialize(plain),view=observe(plain),status=chronicleStatus(plain);
  assert.equal(view.schemaVersion,TELEMETRY_VERSION);
  assert.equal(view.entities.colony.derived.chronicle.total,1);
  assert.equal(Object.hasOwn(view.entities.colony.derived.chronicle,'entries'),false);
  view.entities.colony.chronicle.entries[0].subject='modified-view';
  status.entries[0].subject='modified-status';
  assert.equal(serialize(plain),before,'history views are detached and pure');
});

test('ordinary need damage records a recognized crew death once and preserves it across reload',()=>{
  // Declared near-death boundary, followed by ordinary starvation and cleanup.
  const s=createGame(74219,{regionSchema:2}),c=s.crew[0];
  c.health=.1;c.hunger=0;
  startRecording(s);step(s);
  assert.equal(c.health,0);assert.equal(c.activity,'Deceased');
  const death=chronicleStatus(s,{kind:'death'}).entries;
  assert.equal(death.length,1);assert.equal(death[0].subject,c.id);
  assert.equal(death[0].tick,s.tick);
  assert.equal(s.chronicle.deaths[c.id].id,death[0].id);
  assert.equal(rows(s).filter(r=>r.event?.id==='crew.death.recorded').length,1);
  const copy=deserialize(serialize(s));
  step(s);step(copy);
  assert.equal(serialize(s),serialize(copy));
  assert.equal(chronicleStatus(s,{kind:'death'}).entries.length,1);
  assert.equal(rows(s).filter(r=>r.event?.id==='crew.death.recorded').length,1);
});

test('unrelated and incomplete notifications leave the persistent chronicle unallocated',()=>{
  const s=createGame(74219,{regionSchema:2}),before=serialize(s);
  startRecording(s);
  emitEvent(s,'crew.air.allocated',{entity:s.crew[0].id,amount:1});
  emitEvent(s,'expedition.arrived',{reason:'incomplete_test_notification'});
  assert.equal(Object.hasOwn(s,'chronicle'),false);
  assert.equal(serialize(s),before);
  assert.equal(rows(s).filter(r=>r.kind==='event').length,2,'optional recorder still retains notifications');
});
