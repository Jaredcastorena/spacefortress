import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createGame, at, order, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { totalResources, syncResources } from '../src/inventory.js';
import { initializeMaintenance } from '../src/maintenance.js';
import { refreshPower } from '../src/power.js';
import { operateMachine, setProductionOrder } from '../src/production.js';
import { packagedWaterHeat } from '../src/packaged-water.js';
import { tileEntityId } from '../src/spatial.js';
const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);
function patch(view,change){
  if(!change.path.length){if(change.op==='remove')delete view.entities[change.entity];else view.entities[change.entity]=structuredClone(change.value);return;}
  let owner=view.entities[change.entity];for(const part of change.path.slice(0,-1))owner=owner[part];const key=change.path.at(-1);
  if(change.op==='remove')delete owner[key];else owner[key]=structuredClone(change.value);
}

test('water reclaimer shares player/agent floor plans, definitions and resource-neutral intent',()=>{
  const player=createGame(1131),agent=deserialize(serialize(player)),stock=totalResources(player);
  startRecording(player);startRecording(agent);
  const api=createAgentInterface(()=>agent),binding=controlBindings(()=>player);
  assert.ok(api.definitions().construction.floorRequired.includes('waterReclaimer'));
  const args={site:'surface',x:12,y:13,z:0,building:'waterReclaimer',priority:3,foundation:'alloy'};
  const a=binding.createConstructionPlan(player,args.site,args.x,args.y,args.building,args.z,undefined,args.priority,args.foundation),b=api.act('construction.plan',args);
  assert.equal(a.ok,true,a.message);assert.equal(b.ok,true,b.message);assert.equal(digest(player),digest(agent));
  assert.deepEqual(totalResources(player),stock);assert.equal(player.jobs.length,0);
  const view=observe(player),before=digest(player);assert.equal(view.schemaVersion,TELEMETRY_VERSION);
  assert.equal(view.entities[a.plan.id].derived.foundation.plan,a.foundationPlan.id);
  view.entities[a.plan.id].derived.foundation.plan='changed';assert.equal(digest(player),before);
  assert.equal(rows(player).find(row=>row.action).action.source,'player');assert.equal(rows(agent).find(row=>row.action).action.source,'agent');
  const event=rows(player).find(row=>row.event?.id==='construction.foundation.planned').event;
  assert.equal(event.plan,a.plan.id);assert.equal(event.foundationPlan,a.foundationPlan.id);
});

test('one native water batch completion emits a reconstructable heat event and replays without recorder effects',()=>{
  // Synthetic near-complete native job; this tests a one-tick integration
  // boundary, not original-stock construction or external-base endurance.
  const s=createGame(1131),site=s.sites.surface,t=at(site,13,10),c=s.crew.find(crew=>crew.id==='crew-1');
  for(const tile of site.tiles)if(tile.machine)tile.machine.enabled=false;
  t.building='waterReclaimer';t.machine.enabled=true;initializeMaintenance(t);t.machine.input={waste:1};refreshPower(s,site);
  for(const crew of s.crew){crew.labors.production=false;crew.labors.hauling=false;}
  Object.assign(c,{x:12,y:10,z:0,job:null,intent:null,carry:null,delivery:null});c.labors.production=true;
  assert.equal(setProductionOrder(s,'surface',13,10,'batches',1,0).ok,true);
  const result=order(s,'surface',13,10,'operate','waterReclaimer',0);assert.equal(result.ok,true,result.message);
  const j=result.job;c.job=j.id;j.worker=c.id;operateMachine(s,c,j,site);
  assert.equal(t.machine.batch.waste,1);t.machine.progress=39.5;j.remaining=.5;syncResources(s);
  const initial=serialize(s),plain=deserialize(initial);assert.equal(digest(plain),digest(s));
  startRecording(s,{maxRecords:5000,maxBytes:40_000_000});
  for(const state of [s,plain])assert.equal(executeAction(state,'simulation.step',{ticks:1},'agent').ok,true);
  assert.equal(t.machine.completed,1);assert.equal(t.machine.output.water,.5);assert.equal(digest(s),digest(plain));
  const data=rows(s),events=data.flatMap(row=>row.event?[row.event]:[]),packets=events.filter(e=>e.id==='production.water.packaged');
  assert.equal(packets.length,1);const packet=packets[0];assert.equal(packet.entity,tileEntityId('surface',13,10,0));assert.equal(packet.actor,c.id);assert.equal(packet.job,j.id);
  assert.equal(packet.amount,.5);near(packet.heat-packet.referenceHeat,packet.roomExchange);near(packet.heat,packagedWaterHeat(t.machine.output));
  assert.equal(events.filter(e=>e.id==='production.batch.completed'&&e.recipe==='waterReclaimer').length,1);assert.equal(data.at(-1).reason,null);
  const reconstructed=structuredClone(data[0].observation);
  for(const row of data.slice(1,-1))for(const change of row.changes||[])patch(reconstructed,change);
  assert.ok(isDeepStrictEqual(reconstructed.entities,observe(s).entities));
  const replay=deserialize(initial);assert.equal(executeAction(replay,'simulation.step',{ticks:1},'agent').ok,true);assert.equal(digest(replay),digest(s));
  assert.equal(digest(deserialize(serialize(s))),digest(s));
});
