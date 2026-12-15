import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {createGame, at, order, pathTo, serialize, deserialize} from '../src/simulation.js';
import {createAgentInterface, executeAction, controlBindings} from '../src/controls.js';
import {productionEligibility, scheduleProduction, operateMachine} from '../src/production.js';
import {horizontalNeighbors, positionOf} from '../src/spatial.js';
import {workRate} from '../src/crew.js';
import {assayedOre, oreProfile} from '../src/ore-lots.js';
import {add, syncResources, totalResources} from '../src/inventory.js';
import {startRecording, exportRecording, stopRecording, observe} from '../src/telemetry.js';

const location={site:'surface',x:13,y:10,z:0};
const bench=s=>at(s.sites.surface,13,10);
const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9, String(a)+' vs '+b);
const assess=s=>productionEligibility(s,s.sites.surface,bench(s)).oreProfile;

// Controlled boundaries: stage feed and station an eligible operator next to
// the original refinery. The ordinary colony trial runs separately.
function fixture(feed) {
  const s=createGame(), c=s.crew[3], t=bench(s);
  Object.assign(c,horizontalNeighbors(positionOf(t))[0]);
  t.machine.input=feed;
  const r=executeAction(s,'production.order',{...location,mode:'batches',limit:1});
  assert.ok(r.ok,r.message);
  return s;
}
function stroke(s) {
  const c=s.crew[3];
  scheduleProduction(s,order);
  const job=s.jobs.find(j=>j.kind==='operate'&&j.building==='refinery');
  assert.ok(job);
  job.worker=c.id;c.job=job.id;
  const before=c.skills.production.xp;
  operateMachine(s,c,job,s.sites.surface,pathTo);
  return c.skills.production.xp-before;
}
function finish(s) {
  let labor=0;
  for(let i=0;i<50&&!bench(s).machine.completed;i++)labor+=stroke(s);
  const m=bench(s).machine;
  assert.equal(m.completed,1);
  assert.deepEqual(m.output,{alloy:2});
  assert.deepEqual(m.batch,{});
  return labor;
}

test('one unit of feed yields two alloy, operator time changes with the actual mineral',()=>{
  for(const [id,cost] of [['pooled',20],['miststone',20],['emberite',22],['duskshale',24],['starfall',26]]){
    const s=fixture(id==='pooled'?{ore:1}:assayedOre(id,1));
    const before=totalResources(s);
    assert.equal(assess(s).work,cost);
    const rate=workRate(s.crew[3],'production');
    const first=stroke(s);
    close(first,rate);
    close(bench(s).machine.progress,rate*20/cost);
    close(assess(s).laborRemaining,cost-first);
    close(first+finish(s),cost);
    const after=totalResources(s);
    assert.equal(after.ore,before.ore-1);
    assert.equal(after.alloy,before.alloy+2);
  }
});

test('later deliveries and a power interruption cannot change a committed blend, even across reload',()=>{
  const s=fixture(add(assayedOre('miststone',.5),assayedOre('starfall',1.5)));
  const t=bench(s),m=t.machine,first=stroke(s),progress=m.progress;
  assert.deepEqual(m.batch._ore,{miststone:.25,starfall:.75});
  const after=assess(s);
  assert.equal(after.committed,true);
  assert.equal(after.work,24.5);
  add(m.input,{ore:1});
  assert.notEqual(oreProfile(m.input).work,after.work);
  t.powered=false;scheduleProduction(s,order);
  assert.equal(m.progress,progress);
  assert.deepEqual(assess(s),after);
  t.powered=true;
  const peer=deserialize(serialize(s));
  assert.equal(digest(peer),digest(s));
  close(first+finish(peer),24.5);
  close(first+finish(s),24.5);
  assert.equal(digest(peer),digest(s));
  assert.deepEqual(m.input._ore,{miststone:.25,starfall:.75,pooled:1});
});

test('refinery recordings preserve the committed blend, final conversion and exact observable result',()=>{
  const s=fixture(add({ore:.5},assayedOre('duskshale',.5)));
  const twin=structuredClone(s);
  startRecording(s);
  stroke(s);
  const api=createAgentInterface(()=>s),view=api.observe().entities['tile:surface:13:10'];
  const measured=view.oreProfiles['machine.batch'];
  assert.equal(measured.work,22);
  assert.equal(view.derived.production.oreProfile.work,22);
  measured.composition.duskshale=0;
  assert.equal(bench(s).machine.batch._ore.duskshale,.5);
  exportRecording(s); // capture direct test strokes as external changes
  finish(s);finish(twin);
  assert.equal(digest(twin),digest(s));
  stopRecording(s);
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse), footer=rows.pop(),snap=rows.shift().observation;
  assert.equal(footer.reason,'stopped');
  const conversions=rows.filter(r=>r.event?.id==='production.minerals.converted').map(r=>r.event);
  assert.equal(conversions.length,1);
  assert.deepEqual(conversions[0].oreProfile.composition,{duskshale:.5,pooled:.5});
  assert.equal(conversions[0].loss,0);
  assert.ok(rows.some(r=>r.kind==='external'&&r.changes.some(ch=>ch.system==='ore_composition')));
  for (const row of rows) for(const change of row.changes??[]) {
    const path=[change.entity,...change.path],key=path.pop();
    const owner=path.reduce((parent,key)=>parent[key],snap.entities);
    if(change.op==='remove')delete owner[key];else owner[key]=change.value;
  }
  assert.ok(isDeepStrictEqual(snap,observe(s)));
});

test('request-only manifests cannot pin a grade or invoke a hidden field while cloning',()=>{
  const s=createGame(),depot=at(s.sites.surface,8,10);
  add(depot.stock,assayedOre('starfall',2));syncResources(s);
  const api=createAgentInterface(()=>s),player=controlBindings(()=>s),before=digest(s);
  assert.equal(api.definitions().minerals.refining.workPerHardness,2);
  let reads=0;
  const requests=[
    {ore:1,_ore:{starfall:1}},
    Object.defineProperty({ore:1},'_ore',{value:{starfall:1}}),
    {ore:1,get _ore(){reads++;return {starfall:1};}},
    {ore:1,toJSON(){reads++;return {ore:1};}},
  ];
  for(const items of requests) {
    assert.equal(api.act('freight.load',{items}).ok,false);
    assert.equal(player.loadFreight(s,items).ok,false);
    assert.equal(digest(s),before);
  }
  assert.equal(reads,0);
  assert.equal(api.act('freight.load',{items:{ore:1}}).ok,true);
  assert.deepEqual(depot.stock._ore,{starfall:1});
});
