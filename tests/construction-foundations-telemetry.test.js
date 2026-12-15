import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { totalResources } from '../src/inventory.js';
import { tileEntityId } from '../src/spatial.js';
const args={site:'surface',x:12,y:13,z:0,building:'battery',priority:5,foundation:'alloy'};
const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
function patch(view,change){
  if(!change.path.length){if(change.op==='remove')delete view.entities[change.entity];else view.entities[change.entity]=structuredClone(change.value);return;}
  let owner=view.entities[change.entity];for(const part of change.path.slice(0,-1))owner=owner[part];const key=change.path.at(-1);
  if(change.op==='remove')delete owner[key];else owner[key]=structuredClone(change.value);
}

test('foundation plans share atomic player/agent pairing and detached dependency observations',()=>{
  const player=createGame(1101),agent=deserialize(serialize(player)),stock=totalResources(player);startRecording(player);startRecording(agent);
  const binding=controlBindings(()=>player),api=createAgentInterface(()=>agent);
  assert.ok(api.definitions().construction.floorRequired.includes('battery'));assert.equal(api.definitions().construction.floorRequired.includes('floor'),false);
  const a=binding.createConstructionPlan(player,args.site,args.x,args.y,args.building,args.z,undefined,args.priority,args.foundation),b=api.act('construction.plan',args);
  assert.equal(a.ok,true,a.message);assert.equal(b.ok,true,b.message);assert.equal(digest(player),digest(agent));assert.deepEqual(totalResources(player),stock);assert.equal(player.jobs.length,0);
  const plans=player.constructionPlans.plans,floor=plans.find(p=>p.building==='floor'),equipment=plans.find(p=>p.building==='battery');assert.equal(plans.length,2);assert.equal(a.plan.id,equipment.id);assert.equal(a.foundationPlan.id,floor.id);
  const view=observe(player),tile=view.entities[tileEntityId('surface',12,13,0)],before=digest(player);assert.equal(view.schemaVersion,TELEMETRY_VERSION);
  assert.deepEqual(tile.derived.constructionPlans,plans.map(p=>p.id));assert.equal(tile.derived.constructionPlan,floor.id);
  assert.equal(view.entities[equipment.id].derived.state,'waiting');assert.equal(view.entities[equipment.id].derived.foundation.plan,floor.id);assert.equal(view.entities[equipment.id].derived.foundation.state,'planned');
  view.entities[equipment.id].derived.foundation.plan='forged';tile.derived.constructionPlans.length=0;assert.equal(digest(player),before);
  for(const invalid of [{...args,foundation:'free'},{...args,extra:true},{...args,building:'solar'},{...args,building:'floor'},{...args,z:99}]){assert.equal(executeAction(player,'construction.plan',invalid).ok,false);assert.equal(digest(player),before);}
  const data=rows(player),summary=data.flatMap(r=>r.event?[r.event]:[]).filter(e=>e.id==='construction.foundation.planned');assert.equal(summary.length,1);assert.equal(summary[0].plan,equipment.id);assert.equal(summary[0].foundationPlan,floor.id);assert.deepEqual(summary[0].created,plans.map(p=>p.id));
  assert.equal(data.find(r=>r.action).action.source,'player');assert.equal(rows(agent).find(r=>r.action).action.source,'agent');assert.ok(data.some(r=>r.result?.ok===false));
});

test('foundation dependency events reconstruct and replay paid floor cancellation without inventing replacement work',()=>{
  const s=createGame(1101),initial=serialize(s),plain=deserialize(initial),trace=[];startRecording(s,{maxRecords:5000,maxBytes:40_000_000});
  const act=(id,input)=>{trace.push([id,input]);const result=executeAction(s,id,input,'agent');assert.equal(result.ok,true,result.message);assert.equal(executeAction(plain,id,input,'agent').ok,true);assert.equal(digest(s),digest(plain));return result;};
  const result=act('construction.plan',args),floor=result.foundationPlan.id,equipment=result.plan.id;
  act('construction.plan.enable',{plan:floor,enabled:false});act('simulation.step',{ticks:1});assert.equal(s.jobs.some(j=>j.kind==='build'),false);
  act('construction.plan.enable',{plan:floor,enabled:true});act('simulation.step',{ticks:1});
  const job=s.jobs.find(j=>j.kind==='build'&&j.building==='floor'&&j.x===12&&j.y===13&&j.z===0);assert.ok(job);
  let view=observe(s);assert.equal(view.entities[equipment].derived.foundation.state,'active');assert.equal(view.entities[equipment].derived.foundation.job,job.id);assert.equal(s.constructionPlans.plans.length,1);
  act('job.cancel',{job:job.id});act('simulation.step',{ticks:1});view=observe(s);
  assert.equal(s.jobs.some(j=>j.kind==='build'&&j.x===12&&j.y===13&&j.z===0),false);assert.equal(s.constructionPlans.plans.length,1);assert.equal(s.constructionPlans.plans[0].id,equipment);assert.equal(view.entities[equipment].derived.foundation.state,'missing');
  const data=rows(s),events=data.flatMap(r=>r.event?[r.event]:[]),handoffs=events.filter(e=>e.id==='construction.plan.started');assert.equal(handoffs.length,1);assert.equal(handoffs[0].plan,floor);assert.equal(handoffs[0].job,job.id);assert.equal(data.at(-1).reason,null);
  const rebuilt=structuredClone(data[0].observation),replay=deserialize(initial);
  for(const row of data.slice(1,-1))for(const change of row.changes||[])patch(rebuilt,change);
  for(const [id,input] of trace)assert.equal(executeAction(replay,id,input,'agent').ok,true);
  assert.ok(isDeepStrictEqual(rebuilt.entities,observe(s).entities));assert.equal(digest(replay),digest(s));assert.ok(data.flatMap(r=>r.changes||[]).some(c=>c.system==='construction_plans'));
});
