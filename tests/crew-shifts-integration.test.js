import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { createGame,at,step,serialize,deserialize } from '../src/simulation.js';
import { executeAction,createAgentInterface } from '../src/controls.js';
import { totalResources,syncResources } from '../src/inventory.js';
import { observe,startRecording,exportRecording,TELEMETRY_VERSION } from '../src/telemetry.js';
import { injure } from '../src/medicine.js';

const target={site:'surface',x:13,y:10,z:0};
const act=(s,id,args={})=>{const result=executeAction(s,id,args,'test');assert.equal(result.ok,true,`${id}: ${result.message}`);return result;};
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
const atClock=(s,tick)=>{s.tick=tick;for(const site of Object.values(s.sites))site.atmosphere.tick=tick;return s;};
function prepared(){
  const s=atClock(createGame(74219,{regionSchema:2}),218);
  // Prepared clock boundary and finite input, not 218 elapsed colony ticks.
  at(s.sites.surface,13,10).machine.input.ore=1;syncResources(s);
  act(s,'production.enable',{site:'surface',x:7,y:9,enabled:false});
  for(const c of s.crew)for(const labor of Object.keys(c.labors))act(s,'crew.labor',{crew:c.id,labor,enabled:false});
  const day=s.crew[1],night=s.crew[3];
  for(const [c,shift,x] of [[day,'day',12],[night,'night',14]]){
    c.x=x;c.y=10;c.z=0;act(s,'crew.labor',{crew:c.id,labor:'production',enabled:true});act(s,'crew.routine',{crew:c.id,policy:'work'});act(s,'crew.shift',{crew:c.id,shift});
  }
  act(s,'production.order',{...target,mode:'batches',limit:1});
  assert.equal(serialize(deserialize(serialize(s))),serialize(s),'prepared boundary is an admitted save');
  return {s,day,night};
}
test('shared shift controls expose detached observations, strict arguments and recording labels',()=>{
  const s=createGame(),c=s.crew[0],api=createAgentInterface(()=>s);assert.equal(TELEMETRY_VERSION,108);
  const defs=api.definitions();assert.deepEqual(defs.crewShifts.shifts,['any','day','night']);defs.crewShifts.shifts.length=0;assert.equal(api.definitions().crewShifts.shifts.length,3);
  assert.ok(api.actions().some(a=>a.id==='crew.shift'));startRecording(s);
  for(const args of [{crew:c.id,shift:'dawn'},{crew:c.id,shift:'night',extra:1},{crew:'missing',shift:'day'}]){const before=serialize(s);assert.equal(executeAction(s,'crew.shift',args,'test').ok,false);assert.equal(serialize(s),before);}
  act(s,'crew.shift',{crew:c.id,shift:'night'});const before=serialize(s),view=observe(s).entities[c.id].derived.workShift;
  assert.equal(view.offDuty,true);view.onShift=true;assert.equal(serialize(s),before);
  assert.ok(rows(s).some(r=>r.changes?.some(change=>change.system==='crew_work_shift')));
  assert.equal(rows(s).filter(r=>r.event?.id==='crew.shift.changed').length,1);
});
test('native clock changes, scheduled rest and shared action replay preserve identical saves',()=>{
  const s=atClock(createGame(74219,{regionSchema:2}),219);const initial=serialize(s),plain=deserialize(initial);startRecording(s);
  for(const world of [s,plain])act(world,'crew.shift',{crew:world.crew[0].id,shift:'day'});
  act(s,'simulation.step',{ticks:1});step(plain);assert.equal(serialize(s),serialize(plain));
  const trace=rows(s),events=trace.flatMap(r=>r.event?[r.event]:[]);
  assert.equal(events.filter(e=>e.id==='crew.shift.duty_changed').length,1);assert.ok(events.some(e=>e.id==='crew.shift.rest_started'));
  const replay=deserialize(initial);for(const row of trace.filter(r=>r.kind==='action.requested'))act(replay,row.action.id,row.action.args);
  assert.equal(serialize(replay),serialize(s));assert.equal(serialize(deserialize(serialize(s))),serialize(s));
});
test('finishing recovery cannot start a new off-shift automatic pickup in the same tick',()=>{
  const s=createGame(74219,{regionSchema:2}),c=s.crew[0];
  act(s,'production.enable',{site:'surface',x:7,y:9,enabled:false});
  for(const person of s.crew)for(const labor of Object.keys(person.labors))act(s,'crew.labor',{crew:person.id,labor,enabled:person===c&&labor==='hauling'});
  c.x=8;c.y=10;c.z=0;c.energy=90;c.intent={type:'rest',target:null};at(s.sites.surface,8,10).drop={alloy:1};syncResources(s);
  const stockAir=at(s.sites.surface,8,10).stock.air,onDuty=deserialize(serialize(s));act(s,'crew.shift',{crew:c.id,shift:'night'});
  step(onDuty);step(s);
  assert.equal(onDuty.crew[0].carry?.air,6,'unrestricted control really collected the higher-priority air shipment');
  assert.equal(at(onDuty.sites.surface,8,10).stock.air,stockAir-6);assert.equal(at(s.sites.surface,8,10).stock.air,stockAir);
  assert.deepEqual(at(s.sites.surface,8,10).drop,{alloy:1});assert.ok(!c.carry);assert.equal(c.intent?.shiftRest,true);
  assert.equal(serialize(deserialize(serialize(s))),serialize(s));
});
test('native day-to-night operators continue one paid refinery batch within 24 ticks',()=>{
  const {s,day,night}=prepared(),m=at(s.sites.surface,13,10).machine,initial=serialize(s),start=totalResources(s),cap=24,trace=[];
  let continuation=null,boundary=null;
  try{
    for(let n=0;n<cap&&m.completed<1;n++){
      const before={tick:s.tick,progress:m.progress,batch:{...m.batch}};
      act(s,'simulation.step',{ticks:1});trace.push({id:'simulation.step',args:{ticks:1},tick:s.tick,progress:m.progress,worker:s.jobs.find(j=>j.kind==='operate'&&j.x===13&&j.y===10)?.worker??null});
      if(continuation){act(continuation,'simulation.step',{ticks:1});assert.equal(serialize(continuation),serialize(s));}
      if(s.tick===219){assert.equal(trace.at(-1).worker,day.id);assert.equal(m.batch.ore,1);assert.ok(m.progress>0);}
      if(s.tick===220){assert.equal(trace.at(-1).worker,night.id);assert.equal(m.batch.ore,1);assert.ok(m.progress>=before.progress,'handoff preserves paid progress while the next operator walks back');assert.equal(day.job,null);assert.equal(day.life.policy,'work');boundary=serialize(s);continuation=deserialize(boundary);assert.equal(serialize(continuation),boundary);}
      assert.ok(s.crew.every(c=>c.health>0));
    }
    assert.ok(boundary,'actual saved paid handoff reached');assert.equal(m.completed,1,`unfinished after ${cap} ticks: ${m.status}`);
    assert.equal(totalResources(s).ore,start.ore-1);assert.equal(totalResources(s).alloy,start.alloy+2);assert.deepEqual(m.batch,{});assert.equal(m.progress,0);
    assert.equal(serialize(deserialize(serialize(s))),serialize(s));
  }finally{
    const dir=process.env.SPACEFORTRESS_SHIFT_EVIDENCE;if(dir){mkdirSync(dir,{recursive:true});writeFileSync(`${dir}/initial.json`,initial);writeFileSync(`${dir}/actions.json`,JSON.stringify(trace,null,2)+'\n');if(boundary)writeFileSync(`${dir}/handoff.json`,boundary);writeFileSync(`${dir}/terminal.json`,serialize(s));writeFileSync(`${dir}/result.json`,JSON.stringify({cap,startTick:218,tick:s.tick,completed:m.completed,handoff:!!boundary,limitation:'Prepared clock and one finite ore input; no elapsed-colony endurance claim.'},null,2)+'\n');}
  }
});
test('a native rescue keeps its patient across sunset while off-shift medics cannot start another',()=>{
  const s=atClock(createGame(74219,{regionSchema:2}),218);const patient=s.crew[0],medic=s.crew[5];
  at(s.sites.surface,10,9).building='medicalCot';patient.x=10;patient.y=15;injure(s,patient,65,'test impact');
  for(const c of s.crew)act(s,'crew.labor',{crew:c.id,labor:'medicine',enabled:c===medic});
  act(s,'crew.shift',{crew:medic.id,shift:'day'});step(s);assert.equal(medic.rescue?.patient,patient.id);
  const custody=medic.rescue;step(s);assert.equal(medic.rescue,custody);assert.equal(medic.rescue.patient,patient.id);
  const other=atClock(createGame(74219,{regionSchema:2}),219);const fallen=other.crew[0];at(other.sites.surface,10,9).building='medicalCot';fallen.x=10;fallen.y=15;injure(other,fallen,65,'test impact');
  for(const c of other.crew){act(other,'crew.labor',{crew:c.id,labor:'medicine',enabled:c.id===medic.id});if(c.id===medic.id)act(other,'crew.shift',{crew:c.id,shift:'day'});}
  step(other);assert.ok(other.crew.every(c=>!c.rescue));assert.equal(fallen.x,10);assert.equal(fallen.y,15);
});
