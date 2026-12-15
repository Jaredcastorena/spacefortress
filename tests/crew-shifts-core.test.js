import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize } from '../src/simulation.js';
import { crewShiftStatus, crewOffShift, setCrewShift, crewShiftSnapshot, emitCrewShiftTransitions } from '../src/crew-shifts.js';
import { prepareDowntime, setLifePolicy } from '../src/crew-life.js';
import { workReadiness } from '../src/crew.js';
import { expeditionCrewStatus, selectExpeditionCrew } from '../src/expedition-readiness.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const events=s=>exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row=>row.event?[row.event]:[]);
const fixture=()=>{const s=createGame(13);return {s,c:s.crew[0]};};
const release=(s,c)=>{const j=s.jobs.find(j=>j.id===c.job);if(j)j.worker=null;c.job=null;};
const breakIntent=(s)=>({type:'leisure',target:null,started:s.tick,rested:0,shiftRest:true});

test('optional local shifts are pure, detached and leave default crew unrestricted',()=>{
  const {s,c}=fixture(),before=serialize(s);
  assert.ok(s.crew.every(c=>!Object.hasOwn(c,'workShift')));
  const view=crewShiftStatus(s,c);assert.equal(view.shift,'any');assert.equal(view.onShift,true);
  view.onShift=false;assert.equal(crewOffShift(s,c),false);assert.equal(serialize(s),before);
  c.workShift='day';const saved=serialize(s);assert.equal(workReadiness(c,s).available,true);
  assert.ok(workReadiness(c).blockers.includes('off_shift'),'configured duty requires a real clock');
  assert.equal(serialize(s),saved);
});
test('direct shift configuration requires canonical strings without coercing caller objects',()=>{
  const {s,c}=fixture();let coerced=false;const shift={toString(){coerced=true;return 'night';}},before=serialize(s);
  assert.equal(setCrewShift(s,c.id,shift).ok,false);assert.equal(coerced,false);assert.equal(serialize(s),before);
});
test('a missing configured crew location cannot borrow the default home clock',()=>{
  const {s,c}=fixture();c.workShift='day';delete c.site;
  const before=serialize(s),status=crewShiftStatus(s,c);assert.equal(status.onShift,false);assert.equal(status.planetId,null);assert.equal(status.reason,'clock_unavailable');assert.equal(serialize(s),before);
});
test('day and night use the actual planet, exact boundaries and no deck-specific clock',()=>{
  const {s,c}=fixture();c.workShift='day';s.tick=1;
  assert.equal(crewShiftStatus(s,c).onShift,true);c.site='outcrop-pd';
  assert.equal(crewShiftStatus(s,c).planetId,'planet-a-pd');assert.equal(crewShiftStatus(s,c).onShift,false);
  c.workShift='night';assert.equal(crewShiftStatus(s,c).onShift,true);
  const before=crewShiftStatus(s,c);c.z=1;assert.deepEqual(crewShiftStatus(s,c),before);
  c.site='surface';c.workShift='day';
  for(const [tick,onShift,count] of [[219,true,1],[220,false,80],[299,false,1],[300,true,220]]){
    s.tick=tick;const view=crewShiftStatus(s,c);assert.equal(view.onShift,onShift);assert.equal(view.ticksUntilChange,count);
  }
  c.site='transit';assert.equal(crewShiftStatus(s,c).reason,'clock_unavailable');
});
test('configuration rejects unknown, dead and absent crew atomically and clearing leaves no policy',()=>{
  const {s,c}=fixture();startRecording(s);
  for(const [id,shift] of [['unknown','day'],[c.id,'dawn'],[c.id,null]]){const before=serialize(s);assert.equal(setCrewShift(s,id,shift).ok,false);assert.equal(serialize(s),before);}
  c.site='wreck';assert.equal(setCrewShift(s,c.id,'day').ok,false);
  c.site='surface';c.health=0;assert.equal(setCrewShift(s,c.id,'day').ok,false);c.health=100;
  const rng=s.rng;assert.equal(setCrewShift(s,c.id,'night').ok,true);setCrewShift(s,c.id,'night');
  assert.equal(events(s).filter(e=>e.id==='crew.shift.changed').length,1);
  setCrewShift(s,c.id,'any');assert.equal(Object.hasOwn(c,'workShift'),false);assert.equal(s.rng,rng);
});
test('manual routines remain independent and off-shift blocks work focus',()=>{
  const {s,c}=fixture();setCrewShift(s,c.id,'night');setLifePolicy(s,c.id,'work');
  assert.equal(c.life.policy,'work');assert.ok(workReadiness(c,s).blockers.includes('off_shift'));
  prepareDowntime(s,release);assert.equal(c.intent.shiftRest,true);assert.equal(c.life.policy,'work');
  c.intent=null;s.tick=220;assert.equal(workReadiness(c,s).available,true);
  setLifePolicy(s,c.id,'rest');assert.equal(crewShiftStatus(s,c).reason,'manual_rest');assert.equal(crewShiftStatus(s,c).onShift,true);
  assert.ok(workReadiness(c,s).blockers.includes('off_duty'));
});
test('shift end releases ordinary work without cancelling its paid inventory or progress',()=>{
  const {s,c}=fixture();c.workShift='night';c.life.policy='work';
  const job={id:'job-test',worker:c.id,remaining:12,priority:5,materials:{alloy:3}};s.jobs.push(job);c.job=job.id;
  prepareDowntime(s,release);assert.equal(job.worker,null);assert.equal(c.job,null);
  assert.equal(job.remaining,12);assert.deepEqual(job.materials,{alloy:3});assert.ok(s.jobs.includes(job));assert.equal(c.intent.shiftRest,true);
});
test('scheduled rest defers to active cargo, traversal, rescue and personal recovery custody',()=>{
  for(const field of ['carry','airlockTraversal','rescue','intent']){
    const {s,c}=fixture();c.workShift='night';c.job='job-held';
    c[field]=field==='intent'?{type:'meal',servings:3}:field==='carry'?{alloy:2}:{claim:'owned'};
    const before=JSON.stringify(c);let released=false;prepareDowntime(s,()=>{released=true;});
    assert.equal(released,false,field);assert.equal(JSON.stringify(c),before,field);
  }
});
test('uncollected hauling releases its promise while existing stock remains unchanged',()=>{
  const {s,c}=fixture();c.workShift='night';c.intent={type:'haul',source:'stock',target:{x:8,y:10,z:0},items:{alloy:2},destination:{kind:'stock',target:{x:12,y:10,z:0}}};
  const stock=JSON.stringify(s.sites.surface.tiles.map(t=>t.stock));prepareDowntime(s,release);
  assert.equal(c.intent.shiftRest,true);assert.equal(JSON.stringify(s.sites.surface.tiles.map(t=>t.stock)),stock);
});
test('scheduled downtime clears at duty start while voluntary and manual breaks keep their rules',()=>{
  const {s,c}=fixture();c.workShift='day';c.intent=breakIntent(s);prepareDowntime(s,release);assert.equal(c.intent,null);
  c.intent={type:'leisure',target:null,started:0,rested:1};const voluntary=c.intent;prepareDowntime(s,release);assert.equal(c.intent,voluntary);
  c.intent=breakIntent(s);c.life.policy='rest';prepareDowntime(s,release);assert.equal(c.intent.shiftRest,true);
  c.life.policy='balanced';c.airlockTraversal={claim:'owned'};prepareDowntime(s,release);assert.equal(c.intent.shiftRest,true);
  delete c.airlockTraversal;prepareDowntime(s,release);assert.equal(c.intent,null);
});
test('already committed boarding clears scheduled leisure but manual off duty is retained',()=>{
  const {s,c}=fixture();c.workShift='night';c.intent=breakIntent(s);s.departure={stage:'boarding',crew:[c.id]};
  prepareDowntime(s,release);assert.equal(c.intent,null);assert.equal(expeditionCrewStatus(c,{s,boarding:true}).eligible,true);
  c.life.policy='rest';prepareDowntime(s,release);assert.equal(expeditionCrewStatus(c,{s,boarding:true}).blocked,'off_duty');
});
test('new expedition selection respects duty without changing resources or the selected crew',()=>{
  const {s,c}=fixture();c.workShift='night';const before=serialize(s);
  assert.equal(expeditionCrewStatus(c,{s}).blocked,'off_shift');assert.equal(selectExpeditionCrew(s,[c.id,s.crew[1].id],'wreck').ok,false);
  assert.equal(serialize(s),before);
});
test('visiting crews release uncollected salvage at shift end and retain already-carried shuttle cargo',()=>{
  const {s,c}=fixture();c.workShift='night';c.site='wreck';
  c.intent={type:'salvage',target:{x:5,y:10,z:0},items:{alloy:2}};
  prepareDowntime(s,release);assert.equal(c.intent.shiftRest,true,'a visitor follows the assigned shift too');
  c.intent=null;c.carry={alloy:2};c.delivery={kind:'shuttle',target:{x:4,y:11,z:0}};
  const before=JSON.stringify(c);prepareDowntime(s,release);assert.equal(JSON.stringify(c),before);
});
test('same-tick clock and site transitions have separate semantic events without query events',()=>{
  const {s,c}=fixture();c.workShift='day';s.tick=219;startRecording(s);let before=crewShiftSnapshot(s);
  s.tick=220;before=emitCrewShiftTransitions(s,before);c.site='outcrop-pd';emitCrewShiftTransitions(s,before);
  const transitions=events(s).filter(e=>e.id==='crew.shift.duty_changed');assert.equal(transitions.length,2);
  assert.equal(transitions[0].previous.onShift,true);assert.equal(transitions[0].next.onShift,false);
  assert.equal(transitions[0].reason,'local_clock');assert.equal(transitions[1].reason,'site_changed');
  const count=events(s).length;crewShiftStatus(s,c);crewShiftSnapshot(s);assert.equal(events(s).length,count);
});
