import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, serialize, step, order, setJobPriority, recall, pathTo } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { initializeStorage, add, extract, totalResources, syncResources } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { priorityAirWork, haul } from '../src/industry.js';
import { supplyRunEvent, supplyRunStatus, updateSupplyRun } from '../src/supply-runs.js';
import { observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';
import { currentOutpost } from './helpers/current-outpost.js';

const id='gas.prioritize_air', address={site:'wreck',x:5,y:11,z:0};
const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');
const set=(s,amount)=>executeAction(s,id,{...address,amount},'test');
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
function tankSite(air=12) {
  const s=currentOutpost(), site=s.sites.wreck, t=at(site,5,11), dock=at(site,4,11);
  Object.assign(t,{terrain:'floor',building:'gasTank',hp:100});
  initializeStorage(t);
  initializeElectrical(t);
  refreshPower(s,site);
  if (air) add(dock.imports,extract(at(s.sites.surface,8,10).stock,{air}));
  const crew=s.crew.filter(c=>c.site==='wreck');
  for (const c of crew) Object.assign(c,{x:dock.x,y:dock.y});
  syncResources(s);
  return {s,site,t,dock,crew};
}

test('priority replacement shares both control paths, reserves no air and reports detached changes',()=>{
  const {s,t}=tankSite(), other=tankSite().s, api=createAgentInterface(()=>other);
  const stock=totalResources(s), rng=s.rng, next=s.nextId;
  startRecording(s);
  for (const amount of [80,15,15,0]) {
    const result=controlBindings(()=>s).setPriorityAir(s,'wreck',5,11,amount,0);
    assert.ok(result.ok);
    assert.deepEqual(api.act(id,{...address,amount}),result);
    assert.equal(digest(s),digest(other));
    const info=observe(s).entities['tile:wreck:5:11'].derived.airPriority;
    assert.deepEqual(info,{remaining:amount,storedAir:0,incomingAir:0,available:true});
    info.remaining=-1;
    assert.equal(t.machine.priorityAir||0,amount);
  }
  assert.ok(!Object.hasOwn(t.machine,'priorityAir'));
  assert.deepEqual(totalResources(s),stock);
  assert.deepEqual([s.nextId,s.rng],[next,rng]);
  assert.equal(stopRecording(s).reason,'stopped');
  assert.deepEqual(rows(s).filter(r=>r.event?.id==='gas.priority.changed').map(r=>r.event.remaining),[80,15,0]);
  assert.ok(rows(s).some(r=>r.changes?.some(c=>c.system==='gas_priority')));
});

test('bad locations, extra fields, fractional requests and bounds fail atomically',()=>{
  const {s}=tankSite(), before=digest(s);
  for (const patch of [{amount:-1},{amount:.1},{amount:'1'},{amount:81},{amount:null},{amount:false},
    {x:4},{z:99},{site:'missing'},{enabled:true}]) {
    assert.equal(executeAction(s,id,{...address,amount:1,...patch},'test').ok,false);
    assert.equal(digest(s),before);
  }
});

test('a partial finite delivery counts only at drop and an accepted parcel survives cancellation',()=>{
  const {s,t,site,crew:[c]}=tankSite(3.25), stock=totalResources(s);
  set(s,6);
  startRecording(s);
  assert.equal(priorityAirWork(s,site,{assign:true}).crew,c.id);
  assert.equal(haul(s,c,site,pathTo),true);
  assert.equal(c.carry.air,3.25);
  assert.equal(t.machine.priorityAir,6);
  assert.equal(priorityAirWork(s,site).phase,'delivery');
  for (let i=0;i<3 && c.carry;i++) haul(s,c,site,pathTo);
  assert.equal(t.machine.priorityAir,2.75);
  assert.equal(t.machine.input.air,3.25);
  assert.deepEqual(totalResources(s),stock);
  assert.equal(priorityAirWork(s,site),null);
  stopRecording(s);
  const e=rows(s).find(r=>r.event?.id==='gas.priority.delivered').event;
  assert.deepEqual([e.delivered,e.previous,e.remaining,e.completed],[3.25,6,2.75,false]);

  const second=tankSite(6), carrier=second.crew[0];
  set(second.s,1);
  haul(second.s,carrier,second.site,pathTo);
  assert.equal(carrier.carry.air,6);
  set(second.s,0);
  for (let i=0;i<3 && carrier.carry;i++) haul(second.s,carrier,second.site,pathTo);
  assert.equal(second.t.machine.input.air,6);
  assert.ok(!Object.hasOwn(second.t.machine,'priorityAir'));
});

test('only one eligible hauler takes precedence over routine builds and urgent builds go first',()=>{
  for (const priority of [3,5]) {
    const {s,crew,site}=tankSite();
    set(s,8);
    for (const [x,y] of [[5,10],[6,10]]) {
      const work=order(s,'wreck',x,y,'build','floor');
      assert.ok(work.ok,work.message);
      assert.ok(setJobPriority(s,work.job.id,priority).ok);
    }
    startRecording(s);
    step(s,1);
    stopRecording(s);
    const count=priority===3?1:0;
    assert.equal(crew.filter(c=>c.carry?.air || c.intent?.items?.air).length,count);
    assert.equal(crew.filter(c=>c.job).length,2-count);
    assert.equal(rows(s).filter(r=>r.event?.id==='gas.priority.assigned').length,count);
    if (count) assert.equal(priorityAirWork(s,site,{assign:true}).phase,'delivery');
  }
});

test('unavailable stock, labor, buffer or tank cannot hold back construction',()=>{
  for (const change of [
    ({t})=>{t.machine.enabled=false;},({t})=>{t.hp=0;},({t})=>{t.fire=1;},
    ({crew})=>crew.forEach(c=>{c.labors.hauling=false;}),
    ({crew})=>crew.forEach(c=>{c.oxygen=0;}),
    ({t})=>{t.machine.input.air=20;},({dock})=>{dock.imports={};}
  ]) {
    const ctx=tankSite();
    set(ctx.s,6);
    change(ctx);
    const before=digest(ctx.s);
    assert.equal(priorityAirWork(ctx.s,ctx.site,{assign:true}),null);
    assert.equal(digest(ctx.s),before);
  }
});

// The shipment is already physically unloaded. The event is emitted before
// the worker's unload job is cleared, which matters for a sole eligible hauler.
function stop(wait=8,amount=6,stock=6) {
  const {s,crew,site,t}=tankSite(stock);
  s.tick=10;
  const run=s.supplyRun={id:'supply-'+s.nextId++,site:'wreck',phase:'unloading',jobId:'job-'+s.nextId++,
    crewIds:[...s.mission.crew],items:{air:6},createdAt:0,updatedAt:8,loadedAt:1,deliveredAt:null,returnedAt:null,reason:null};
  if (wait) run.buildWait=wait;
  crew[1].labors.hauling=false;
  set(s,amount);
  crew[0].job=run.jobId;
  supplyRunEvent(s,'freight.unloaded',{entity:run.jobId,site:'site:wreck',cargo:{air:6}});
  crew[0].job=null;
  return {s,run,c:crew[0],site,t};
}

test('a construction stop can cover priority air alone, then calls crew back on delivery',()=>{
  const {s,run,c,site,t}=stop(8,1);
  assert.equal(run.phase,'building');
  const before=digest(s), status=()=>supplyRunStatus(s).constructionStop;
  assert.deepEqual(status().airHaul,{crew:c.id,tank:'tile:wreck:5:11',remaining:1,phase:'ready'});
  assert.equal(status().deadline,18);
  assert.equal(digest(s),before);
  startRecording(s);
  haul(s,c,site,pathTo);
  assert.equal(status().airHaul.phase,'delivery');
  updateSupplyRun(s,{recall});
  assert.equal(run.phase,'building');
  for(let i=0;i<3 && c.carry;i++) haul(s,c,site,pathTo);
  assert.equal(t.machine.input.air,6);
  assert.ok(!Object.hasOwn(t.machine,'priorityAir'));
  updateSupplyRun(s,{recall});
  assert.equal(run.phase,'returning');
  assert.equal(s.mission.phase,'boarding');
  stopRecording(s);
  const events=rows(s).flatMap(r=>r.event?[r.event]:[]);
  const delivered=events.find(e=>e.id==='gas.priority.delivered');
  assert.deepEqual([delivered.delivered,delivered.remaining,delivered.completed],[6,0,true]);
  assert.equal(events.find(e=>e.id==='supply.construction.ended').reason,'work_clear');
});

test('priority cannot extend a deadline, override manual recall or impose a stop by default',()=>{
  assert.equal(stop(0).run.phase,'returning');
  assert.equal(stop(10,0).run.phase,'returning');
  const {s,run,t}=stop(1);
  s.tick++;
  updateSupplyRun(s,{recall});
  assert.equal(run.phase,'returning');
  assert.equal(s.mission.phase,'boarding');
  assert.equal(t.machine.priorityAir,6);
  const manual=stop(10);
  assert.ok(executeAction(manual.s,'expedition.recall',{},'test').ok);
  assert.equal(manual.s.mission.phase,'boarding');
  assert.equal(manual.run.phase,'interrupted');
  assert.equal(manual.run.reason,'manual_override');
});

test('a short shipment leaves priority for a later visit and releases the stop when stock runs out',()=>{
  const {s,run,c,site,t}=stop(12,24);
  for(let i=0;i<4 && run.phase==='building';i++) {
    haul(s,c,site,pathTo);
    updateSupplyRun(s,{recall});
  }
  assert.equal(t.machine.priorityAir,18);
  assert.equal(run.phase,'returning');
  assert.equal(s.mission.phase,'boarding');
});
