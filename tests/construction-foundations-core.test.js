import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, order, cancelJob } from '../src/simulation.js';
import { createConstructionPlan, constructionPlansAt, constructionPlanAt, constructionPlanStatus, setConstructionPlanEnabled, removeConstructionPlan, updateConstructionPlans } from '../src/construction-plans.js';
import { requiresConstructionFloor } from '../src/construction-placement.js';
import { constructionSpec } from '../src/materials.js';
import { tileAt } from '../src/spatial.js';
import { spill, syncResources, totalResources } from '../src/inventory.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic placement/admission/ownership boundaries. Native floor and equipment
// completion are a separate bounded root gate; these checks advance no ticks.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ops = {order};
function clear(tile) { Object.assign(tile,{terrain:'ground',building:null,drop:null}); for(const key of ['deposit','fire','verticalLink','cable','pipe','waterPipe'])delete tile[key]; }
function fixture() {
  const s=createGame(1101),site=s.sites.surface;
  for(const tile of site.tiles){if(tile.stock)tile.stock={};if(tile.imports)tile.imports={};tile.drop=null;}
  for(let y=10;y<=16;y++)for(let x=10;x<=16;x++)clear(tileAt(site,{x,y,z:0}));
  Object.assign(s.crew[0],{site:'surface',x:14,y:14,z:0});syncResources(s);
  return {s,site,tile:tileAt(site,{x:12,y:13,z:0}),source:tileAt(site,{x:11,y:13,z:0})};
}
function request(f,{building='battery',material,priority=3,foundation='alloy',tile=f.tile}={}) { return createConstructionPlan(f.s,f.site.id,tile.x,tile.y,building,tile.z,material,priority,foundation); }
function create(f,options) { const result=request(f,options);assert.equal(result.ok,true,result.message);return result; }
function floor(f,material='alloy',priority=3) { const r=createConstructionPlan(f.s,f.site.id,f.tile.x,f.tile.y,'floor',f.tile.z,material,priority);assert.equal(r.ok,true,r.message);return r.plan; }
function supply(f) {spill(f.source,{alloy:40,components:20});syncResources(f.s);}
function rejectUnchanged(f,call) { const before=digest(f.s),result=call();assert.equal(result.ok,false);assert.equal(digest(f.s),before);return result; }
function addUpper(site) {site.levels.push({z:1,name:'Deck 1'});for(let y=0;y<site.size;y++)for(let x=0;x<site.size;x++)site.tiles.push({x,y,z:1,terrain:'void',building:null,hp:100,drop:null});}
const events=s=>exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row=>row.event?[row.event]:[]);

test('an explicit foundation creates an atomic canonical floor and equipment pair without terrain or resources',()=>{
  const f=fixture(),next=f.s.nextId,terrain=digest(f.site),resources=totalResources(f.s),r=create(f,{foundation:'composite',priority:5});
  assert.deepEqual(r.created,[`construction-plan-${next}`,`construction-plan-${next+1}`]);assert.deepEqual(r.kept,[]);assert.equal(f.s.nextId,next+2);
  assert.equal(r.foundationPlan.building,'floor');assert.equal(r.foundationPlan.material,'composite');assert.equal(r.plan.building,'battery');assert.equal(r.plan.material,null);assert.equal(r.plan.priority,5);assert.equal(r.foundationJob,null);
  assert.deepEqual(constructionPlansAt(f.s,'surface',12,13),[r.foundationPlan,r.plan]);assert.equal(constructionPlanAt(f.s,'surface',12,13),r.foundationPlan);
  assert.equal(digest(f.site),terrain);assert.deepEqual(totalResources(f.s),resources);assert.equal(f.s.jobs.length,0);
});

test('foundation requests reject unsupported equipment, invalid material and legacy missing-floor requests atomically',()=>{
  const f=fixture();assert.equal(requiresConstructionFloor('battery'),true);assert.equal(requiresConstructionFloor('fuelSynthesizer'),false);assert.equal(requiresConstructionFloor('toString'),false);
  for(const foundation of [null,'wood',{},true])rejectUnchanged(f,()=>request(f,{foundation}));
  for(const building of ['floor','wall','cable','stairwell','powerRiser','fuelSynthesizer'])rejectUnchanged(f,()=>request(f,{building}));
  rejectUnchanged(f,()=>createConstructionPlan(f.s,'surface',12,13,'battery'));
  rejectUnchanged(f,()=>request(f,{material:'composite'}));assert.equal(f.s.constructionPlans,undefined);
});

test('paired admission checks capacity for every new ID before allocating either intent',()=>{
  const f=fixture();let count=0;
  for(const tile of f.site.tiles){if(tile===f.tile||tile===f.source)continue;clear(tile);const r=createConstructionPlan(f.s,'surface',tile.x,tile.y,'floor',tile.z);assert.equal(r.ok,true,r.message);if(++count===255)break;}
  assert.equal(f.s.constructionPlans.plans.length,255);assert.equal(rejectUnchanged(f,()=>request(f)).code,'construction_plan_limit');
  removeConstructionPlan(f.s,f.s.constructionPlans.plans[0].id);const r=create(f);assert.equal(r.created.length,2);assert.equal(f.s.constructionPlans.plans.length,256);
});

test('paired admission checks global counter headroom for the complete request',()=>{
  const f=fixture();f.s.nextId=Number.MAX_SAFE_INTEGER-1;assert.equal(rejectUnchanged(f,()=>request(f)).code,'construction_plan_limit');assert.equal(f.s.constructionPlans,undefined);
  const parent=floor(f);assert.equal(f.s.nextId,Number.MAX_SAFE_INTEGER);rejectUnchanged(f,()=>request(f));assert.equal(f.s.constructionPlans.plans[0],parent);
});

test('existing paid habitat floor needs only one equipment intent and no selected foundation material',()=>{
  const f=fixture();f.tile.terrain='floor';const before=digest(f.site),next=f.s.nextId,r=create(f,{foundation:'composite'});
  assert.equal(r.created.length,1);assert.equal(f.s.nextId,next+1);assert.equal(r.foundationPlan,null);assert.equal(r.foundationJob,null);assert.deepEqual(r.kept,[]);assert.equal(constructionPlanStatus(f.s,r.plan).foundation,null);assert.equal(digest(f.site),before);
});

test('an existing paused floor plan is reused with its original material, priority and identity',()=>{
  const f=fixture(),parent=floor(f,'composite',1);setConstructionPlanEnabled(f.s,parent.id,false);const before=digest(parent),next=f.s.nextId,r=create(f,{foundation:'alloy',priority:5});
  assert.equal(r.foundationPlan,parent);assert.equal(digest(parent),before);assert.equal(f.s.nextId,next+1);assert.deepEqual(r.kept,[parent.id]);assert.deepEqual(r.created,[r.plan.id]);
  assert.deepEqual(constructionPlanStatus(f.s,r.plan).foundation,{state:'planned',plan:parent.id,job:null,material:'composite'});
  supply(f);updateConstructionPlans(f.s,ops);assert.equal(f.s.jobs.length,0);assert.equal(f.s.constructionPlans.plans.length,2);
});

test('an existing paid floor job is reused without changing its reserved supplies',()=>{
  const f=fixture();supply(f);const direct=order(f.s,'surface',12,13,'build','floor',0,'composite');assert.equal(direct.ok,true,direct.message);direct.job.priority=1;
  const before=digest(direct.job),resources=totalResources(f.s),r=create(f,{foundation:'alloy',priority:5});
  assert.equal(r.foundationPlan,null);assert.equal(r.foundationJob,direct.job.id);assert.deepEqual(r.kept,[direct.job.id]);assert.equal(digest(direct.job),before);assert.deepEqual(totalResources(f.s),resources);assert.equal(f.tile.terrain,'ground');
  assert.deepEqual(constructionPlanStatus(f.s,r.plan).foundation,{state:'active',plan:null,job:direct.job.id,material:'composite'});
});

test('only a matching floor job is excluded from future placement; other work and cargo claims stay blocking',()=>{
  const f=fixture();supply(f);const direct=order(f.s,'surface',12,13,'build','floor');assert.equal(direct.ok,true);
  const blocker={id:'job-other',site:'surface',x:15,y:15,z:0,kind:'build',building:'wall',sources:[{x:12,y:13,z:0,kind:'drop',items:{alloy:1}}],materials:{}};f.s.jobs.push(blocker);
  rejectUnchanged(f,()=>request(f));blocker.sources=[];blocker.x=12;blocker.y=13;assert.equal(rejectUnchanged(f,()=>request(f)).code,'work_reserved');
  f.s.jobs.pop();assert.equal(request(f).ok,true);
});

test('projection preserves actual clearing, utility-layer and finite-deposit blockers',()=>{
  for(const mutate of [f=>{f.tile.terrain='rock';},f=>{f.tile.deposit={resource:'ore',remaining:10};},f=>{f.tile.drop={alloy:1};},f=>{f.tile.building='wall';},f=>{f.tile.fire={id:'fire-test'};}]){
    const f=fixture();mutate(f);rejectUnchanged(f,()=>request(f));assert.equal(f.s.constructionPlans,undefined);
  }
  const f=fixture();f.tile.cable={hp:100,enabled:true};rejectUnchanged(f,()=>request(f,{building:'breaker'}));assert.equal(f.s.constructionPlans,undefined);
});

test('upper floor prerequisites require an installed deck and actual support below',()=>{
  const f=fixture();rejectUnchanged(f,()=>request(f,{tile:{x:12,y:13,z:1}}));addUpper(f.site);const upper=tileAt(f.site,{x:12,y:13,z:1});
  assert.equal(rejectUnchanged(f,()=>request(f,{tile:upper})).code,'unsupported_floor');f.tile.terrain='floor';const before=digest(f.site),r=create(f,{tile:upper});
  assert.equal(r.plan.z,1);assert.equal(r.foundationPlan.z,1);assert.equal(digest(f.site),before);assert.equal(upper.terrain,'void');assert.equal(f.site.verticalLinks.length,0);
});

test('prerequisite status is detached and preserves blocked placement before naming the missing floor',()=>{
  const f=fixture(),r=create(f);supply(f);const before=digest(f.s),status=constructionPlanStatus(f.s,r.plan);
  assert.equal(status.state,'waiting');assert.equal(status.code,'construction_floor_required');assert.equal(status.available.alloy,40);assert.deepEqual(status.cost,constructionSpec('battery').cost);
  status.foundation.material='wood';status.cost.alloy=0;assert.equal(digest(f.s),before);
  f.tile.deposit={resource:'ore',remaining:8};assert.equal(constructionPlanStatus(f.s,r.plan).state,'blocked');delete f.tile.deposit;
  removeConstructionPlan(f.s,r.foundationPlan.id);assert.deepEqual(constructionPlanStatus(f.s,r.plan).foundation,{state:'missing',plan:null,job:null,material:null});
});

test('only the floor reserves supplies before actual terrain satisfies equipment placement',()=>{
  const f=fixture();supply(f);const r=create(f),floorCost=constructionSpec('floor').cost,before=totalResources(f.s);updateConstructionPlans(f.s,ops);
  assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].building,'floor');assert.deepEqual(f.s.jobs[0].cost,floorCost);assert.equal(f.s.constructionPlans.plans[0],r.plan);assert.equal(f.source.drop.alloy,40-floorCost.alloy);assert.deepEqual(totalResources(f.s),before);
  updateConstructionPlans(f.s,ops);assert.equal(f.s.jobs.length,1);assert.equal(f.s.constructionPlans.plans.length,1);assert.equal(f.tile.terrain,'ground');
});

test('cancelling a paid floor leaves equipment waiting and never recreates floor work',()=>{
  const f=fixture();supply(f);const r=create(f);updateConstructionPlans(f.s,ops);cancelJob(f.s,f.s.jobs[0].id);updateConstructionPlans(f.s,ops);
  assert.equal(f.s.jobs.length,0);assert.deepEqual(f.s.constructionPlans.plans,[r.plan]);assert.equal(constructionPlanStatus(f.s,r.plan).foundation.state,'missing');
  const parent=floor(f,'composite',1);assert.deepEqual(constructionPlansAt(f.s,'surface',12,13),[r.plan,parent]);assert.equal(parent.material,'composite');
  removeConstructionPlan(f.s,r.plan.id);assert.deepEqual(f.s.constructionPlans.plans,[parent]);
});

test('removing either pending record changes only that intent and never spawns a substitute',()=>{
  const f=fixture(),r=create(f);supply(f);setConstructionPlanEnabled(f.s,r.foundationPlan.id,false);removeConstructionPlan(f.s,r.plan.id);updateConstructionPlans(f.s,ops);
  assert.deepEqual(f.s.constructionPlans.plans,[r.foundationPlan]);assert.equal(f.s.jobs.length,0);assert.equal(r.foundationPlan.enabled,false);
  const second=create(f);removeConstructionPlan(f.s,r.foundationPlan.id);updateConstructionPlans(f.s,ops);assert.deepEqual(f.s.constructionPlans.plans,[second.plan]);assert.equal(f.s.jobs.length,0);
});

test('same-cell combinations allow only a single floor and a single floor-requiring equipment plan',()=>{
  const f=fixture(),r=create(f);for(const building of ['battery','farm','floor','wall','cable','powerRiser'])rejectUnchanged(f,()=>createConstructionPlan(f.s,'surface',12,13,building));
  rejectUnchanged(f,()=>request(f));assert.deepEqual(constructionPlansAt(f.s,'surface',12,13),[r.foundationPlan,r.plan]);
  const g=fixture();const other=createConstructionPlan(g.s,'surface',12,13,'wall');assert.equal(other.ok,true);rejectUnchanged(g,()=>request(g));
});

test('actual floor arrival admits the original equipment through native cost and cancellation rules',()=>{
  const f=fixture();supply(f);const r=create(f);removeConstructionPlan(f.s,r.foundationPlan.id);f.tile.terrain='floor'; // Explicit external arrival boundary, not physical completion evidence.
  assert.equal(constructionPlanStatus(f.s,r.plan).foundation,null);assert.equal(constructionPlanStatus(f.s,r.plan).state,'ready');const before=totalResources(f.s);updateConstructionPlans(f.s,ops);
  assert.equal(f.s.constructionPlans.plans.length,0);assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].building,'battery');assert.deepEqual(f.s.jobs[0].cost,constructionSpec('battery').cost);assert.deepEqual(totalResources(f.s),before);
  cancelJob(f.s,f.s.jobs[0].id);updateConstructionPlans(f.s,ops);assert.equal(f.s.jobs.length,0);assert.equal(f.s.constructionPlans.plans.length,0);
});

test('explicit foundation summary follows complete creation and rejected requests emit nothing',()=>{
  const f=fixture();startRecording(f.s);const r=create(f,{foundation:'composite'}),all=events(f.s),created=all.filter(event=>event.id==='construction.plan.created'),summary=all.find(event=>event.id==='construction.foundation.planned');
  assert.equal(created.length,2);assert.ok(summary);assert.equal(summary.plan,r.plan.id);assert.equal(summary.foundationPlan,r.foundationPlan.id);assert.equal(summary.foundationMaterial,'composite');assert.deepEqual(summary.created,r.created);
  const before=exportRecording(f.s);rejectUnchanged(f,()=>request(f));assert.equal(exportRecording(f.s),before);
});
