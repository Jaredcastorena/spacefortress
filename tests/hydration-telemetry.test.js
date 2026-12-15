import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { injure } from '../src/medicine.js';
import { refreshPower } from '../src/power.js';
import { totalResources } from '../src/inventory.js';
import { tileEntityId } from '../src/spatial.js';
const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);
function patch(view,change){
  if(!change.path.length){if(change.op==='remove')delete view.entities[change.entity];else view.entities[change.entity]=structuredClone(change.value);return;}
  let owner=view.entities[change.entity];for(const part of change.path.slice(0,-1))owner=owner[part];const key=change.path.at(-1);
  if(change.op==='remove')delete owner[key];else owner[key]=structuredClone(change.value);
}

test('player and agent bedside water orders share finite reservations, food coexistence and rejection rules',()=>{
  const player=createGame(1141),p=player.crew[0];
  at(player.sites.surface,10,9).building='medicalCot';p.x=10;p.y=9;p.z=0;injure(player,p,65,'debris impact');p.medical.bed={x:10,y:9,z:0};p.hydration=20;p.hunger=20;
  const agent=deserialize(serialize(player)),stock=totalResources(player),binding=controlBindings(()=>player),api=createAgentInterface(()=>agent);
  startRecording(player);startRecording(agent);
  const args={site:'surface',x:10,y:9,z:0,kind:'hydrate',building:p.id};
  const a=binding.order(player,args.site,args.x,args.y,args.kind,args.building,args.z),b=api.act('job.order',args);
  assert.equal(a.ok,true,a.message);assert.equal(b.ok,true,b.message);assert.equal(digest(player),digest(agent));assert.deepEqual(totalResources(player),stock);
  const care=player.jobs.find(j=>j.id===a.job);assert.ok(care);assert.deepEqual(care.cost,{water:.25});assert.equal(care.patient,p.id);assert.equal(care.building,null);
  assert.equal(rows(player).find(r=>r.action).action.source,'player');assert.equal(rows(agent).find(r=>r.action).action.source,'agent');
  const before=digest(player);assert.equal(executeAction(player,'job.order',args).ok,false);assert.equal(digest(player),before);
  assert.equal(executeAction(player,'job.order',{...args,building:'unknown-patient'}).ok,false);assert.equal(digest(player),before);
  assert.equal(executeAction(player,'job.order',{...args,kind:'feed'}).ok,true);assert.equal(player.jobs.filter(j=>j.patient===p.id).length,2);
  assert.equal(digest(deserialize(serialize(player))),digest(player));
});

test('native drinking has finite labeled water and heat, reconstructs observations and replays without recorder effects',()=>{
  // Synthetic thirsty actor already at a real public store. Two ordinary ticks
  // exercise personal recovery, not an endurance or original-stock base run.
  const s=createGame(1141),site=s.sites.surface,c=s.crew[0],source=site.tiles.find(t=>t.building==='stockpile'&&t.stock?.water>1);
  assert.ok(source);for(const t of site.tiles)if(t.machine)t.machine.enabled=false;
  for(const crew of s.crew){crew.labors.hauling=false;crew.labors.production=false;crew.life.policy='work';}
  Object.assign(c,{x:source.x,y:source.y,z:source.z,hydration:34,oxygen:100,hunger:90,energy:90});refreshPower(s,site);
  const initial=serialize(s),plain=deserialize(initial),water=source.stock.water;assert.equal(digest(plain),digest(s));
  startRecording(s,{maxRecords:5000,maxBytes:40_000_000});
  for(const state of [s,plain])assert.equal(executeAction(state,'simulation.step',{ticks:2},'agent').ok,true);
  assert.equal(digest(s),digest(plain));near(c.hydration,85);
  const data=rows(s),events=data.flatMap(r=>r.event?[r.event]:[]),drinks=events.filter(e=>e.id==='crew.water.consumed'&&e.actor===c.id);
  assert.equal(drinks.length,2);near(drinks.reduce((sum,e)=>sum+e.amount,0),water-source.stock.water);
  for(const e of drinks){assert.equal(e.source.entity,tileEntityId('surface',source.x,source.y,source.z));assert.equal(e.source.slot,'stock');assert.equal(e.reason,'personal');assert.ok(e.amount>0&&e.amount<=.25);assert.ok(e.heat>0);near(e.next-e.previous,e.amount*200);}
  assert.ok(events.some(e=>e.id==='crew.hydration.state_changed'&&e.actor===c.id));assert.equal(data.at(-1).reason,null);
  const view=observe(s);assert.equal(view.schemaVersion,TELEMETRY_VERSION);assert.equal(view.entities[c.id].hydration,85);assert.ok(view.entities[c.id].derived.hydration);
  assert.ok(data.flatMap(r=>r.changes||[]).some(change=>change.entity===c.id&&change.path[0]==='hydration'&&change.system==='needs'));
  const rebuilt=structuredClone(data[0].observation);for(const row of data.slice(1,-1))for(const change of row.changes||[])patch(rebuilt,change);
  assert.ok(isDeepStrictEqual(rebuilt.entities,view.entities));
  const replay=deserialize(initial);assert.equal(executeAction(replay,'simulation.step',{ticks:2},'agent').ok,true);assert.equal(digest(replay),digest(s));assert.equal(digest(deserialize(serialize(s))),digest(s));
});
