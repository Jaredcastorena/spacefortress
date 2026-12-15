import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, deserialize, step } from '../src/simulation.js';
import { daylightStatus } from '../src/daylight.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { executeAction, createAgentInterface } from '../src/controls.js';

// Seed13 has a frontier sunset at tick1. Two actual ticks exercise the transition
// without altering clocks, orbital profiles, supplies, people or map contents.
const frontier='outcrop-pd';
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
test('native planetary sunset emits once per affected physical site with correct observations and exact saved continuation',()=>{
  const s=createGame(13),copy=deserialize(serialize(s));assert.equal(daylightStatus(s,frontier).ticksUntilChange,1);startRecording(s);
  step(s);step(copy);assert.equal(serialize(copy),serialize(s));assert.equal(daylightStatus(s,frontier).daylight,false);assert.equal(daylightStatus(s).daylight,true);
  const events=rows(s).filter(r=>r.event?.id==='environment.daylight.changed').map(r=>r.event);
  const expected=Object.keys(s.sites).filter(id=>{const previous=daylightStatus({...s,tick:0},id),now=daylightStatus(s,id);return previous.daylight!==now.daylight;});
  assert.equal(events.length,expected.length);assert.ok(events.length>=2);assert.equal(new Set(events.map(e=>e.entity)).size,events.length);
  for(const id of expected){const event=events.find(e=>e.entity===`site:${id}`),d=daylightStatus(s,id);assert.ok(event);assert.equal(event.site,id);assert.equal(event.planetId,d.planetId);assert.equal(event.previousDaylight,!d.daylight);assert.equal(event.daylight,d.daylight);assert.equal(event.phase,d.phase);assert.equal(event.ticksUntilChange,d.ticksUntilChange);}
  const resumed=deserialize(serialize(s));step(s);step(resumed);assert.equal(serialize(resumed),serialize(s));assert.equal(rows(s).filter(r=>r.event?.id==='environment.daylight.changed').length,expected.length);
});
test('planet daylight observations and definition queries are detached and do not alter RNG or saves',()=>{
  const s=createGame(13),before=serialize(s),observation=observe(s),api=createAgentInterface(()=>s),definitions=api.definitions();
  assert.equal(observation.schemaVersion,TELEMETRY_VERSION);assert.equal(TELEMETRY_VERSION,108);
  for(const id of Object.keys(s.sites))assert.deepEqual(observation.entities[`site:${id}`].derived.daylight,daylightStatus(s,id));
  observation.entities[`site:${frontier}`].derived.daylight.offset=-1;definitions.daylight.periods[0]=1;
  assert.equal(api.definitions().daylight.periods[0],240);assert.equal(serialize(s),before);
});
test('shared step actions replay local daylight transitions without recording changing physical state',()=>{
  const s=createGame(13),initial=serialize(s),plain=deserialize(initial);startRecording(s);
  const result=executeAction(s,'simulation.step',{ticks:2},'player');assert.equal(result.ok,true);step(plain,2);assert.equal(serialize(s),serialize(plain));
  const recording=rows(s),replay=deserialize(initial);assert.equal(recording.at(-1).active,true);
  for(const row of recording)if(row.kind==='action.requested')assert.equal(executeAction(replay,row.action.id,row.action.args,'agent').ok,true);
  assert.equal(serialize(replay),serialize(s));assert.ok(recording.some(row=>row.event?.id==='environment.daylight.changed'));
});
