import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, deserialize, step } from '../src/simulation.js';
import { climateStatus } from '../src/planet-climate.js';
import { validateThermal } from '../src/thermal.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { executeAction, createAgentInterface } from '../src/controls.js';
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);

test('native local sunset records actual ambient change once and preserves thermal ledgers and saved continuation',()=>{
  const s=createGame(13),copy=deserialize(serialize(s)),before=Object.fromEntries(Object.entries(s.sites).map(([id,site])=>[id,site.thermal.ambient]));startRecording(s);
  step(s);step(copy);assert.equal(serialize(copy),serialize(s));validateThermal(s);
  const changed=Object.keys(before).filter(id=>s.sites[id].thermal.ambient!==before[id]),events=rows(s).filter(r=>r.event?.id==='environment.temperature.changed').map(r=>r.event);
  assert.ok(changed.includes('outcrop-pd'));assert.equal(events.length,changed.length);assert.equal(new Set(events.map(e=>e.site)).size,events.length);
  for(const id of changed){const event=events.find(e=>e.entity===`site:${id}`),status=climateStatus(s,id);assert.ok(event);assert.equal(event.previousAmbient,before[id]);assert.equal(event.ambient,status.ambient);assert.equal(event.daylight,status.daylight);assert.equal(event.model,status.model);}
  const resumed=deserialize(serialize(s));step(s);step(resumed);assert.equal(serialize(s),serialize(resumed));validateThermal(s);
  assert.equal(rows(s).filter(r=>r.event?.id==='environment.temperature.changed').length,changed.length);
});
test('climate observations and shared definitions are detached and readonly with no phantom transitions',()=>{
  const s=createGame(13),before=serialize(s);startRecording(s);const obs=observe(s),api=createAgentInterface(()=>s),definitions=api.definitions();assert.equal(obs.schemaVersion,TELEMETRY_VERSION);assert.equal(TELEMETRY_VERSION,108);
  for(const id of Object.keys(s.sites))assert.deepEqual(obs.entities[`site:${id}`].derived.climate,climateStatus(s,id));
  obs.entities['site:outcrop-pd'].derived.climate.ambient=999;definitions.climate.dayAmbient=99;assert.equal(api.definitions().climate.dayAmbient,8);validateThermal(s);assert.equal(serialize(s),before);assert.equal(rows(s).filter(r=>r.event?.id==='environment.temperature.changed').length,0);
});
test('shared two-tick actions replay climate transitions with identical recorded and unrecorded simulation',()=>{
  const s=createGame(13),initial=serialize(s),plain=deserialize(initial);startRecording(s);assert.equal(executeAction(s,'simulation.step',{ticks:2},'player').ok,true);step(plain,2);assert.equal(serialize(s),serialize(plain));
  const replay=deserialize(initial),recording=rows(s);assert.equal(recording.at(-1).active,true);for(const row of recording)if(row.kind==='action.requested')assert.equal(executeAction(replay,row.action.id,row.action.args,'agent').ok,true);assert.equal(serialize(replay),serialize(s));assert.ok(recording.some(r=>r.event?.id==='environment.temperature.changed'));
});
