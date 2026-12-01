import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, cancelJob, order } from '../src/simulation.js';
import { orderItemRelocation, itemRelocationGoals, itemRelocationStatus, completeItemRelocation } from '../src/item-relocation.js';
import { materialRoute, fetchMaterials, deliverMaterials, dropCarriedMaterials } from '../src/construction.js';
import { crewPathToPosition } from '../src/navigation.js';
import { positionOf, tileAt } from '../src/spatial.js';
import { add, initializeStorage, totalResources } from '../src/inventory.js';
import { setItemHold } from '../src/item-hold-actions.js';
import { itemOwners } from '../src/item-lots.js';
import { laborFor } from '../src/crew.js';
import { crewJobAreaStatus } from '../src/crew-areas.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic, zero-tick custody and route boundaries; native progression is a separate gate.
const tool = id => ({ id: `item-${id}`, maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 2, condition: 80, created: 0 });
const keepsake = id => ({ id: `item-${id}`, maker: 'crew-0', style: 'art', quality: 4, created: 0 });
const parcel = item => ({ [item.kind ? 'tools' : 'keepsakes']: 1, _items: [item] });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(r=>r.event).map(r=>r.event);
const locate = (s, id='item-1') => itemOwners(s).flatMap(o=>(o.inventory._items||[]).filter(i=>i.id===id).map(i=>({item:i,owner:o.location})));
function fixture(kind='stock',item=tool(1)) {
 const s=createGame(),site=s.sites.surface;s.jobs=[];s.nextItemId=100;
 const source=at(site,8,10),dest=at(site,10,11),c=s.crew[0];
 for(const t of site.tiles){if(t.stock)t.stock={};if(t.imports)t.imports={};t.drop=null;if(t.machine)Object.assign(t.machine,{enabled:false,input:{},output:{},batch:{}});}
 for(const worker of s.crew)Object.assign(worker,{x:8,y:10,z:0,intent:null,carry:null,delivery:null,job:null});
 Object.assign(dest,{terrain:'floor',building:null,drop:null,fire:null});
 if(kind==='output'){source.building=item.kind?'toolbench':'artisan';initializeStorage(source);source.machine.output=parcel(item);}
 else if(kind==='imports'){source.building='dock';source.imports=parcel(item);}
 else {source.building='stockpile';initializeStorage(source);source[kind]=parcel(item);}
 return {s,site,source,dest,c,kind};
}
const place = f => orderItemRelocation(f.s,'item-1','surface',f.dest.x,f.dest.y,f.dest.z);
const route = f => (site,from,goals)=>crewPathToPosition(f.s,site,from,goals);
function collect(f,j){Object.assign(f.c,positionOf(f.source));j.worker=f.c.id;f.c.job=j.id;fetchMaterials(f.s,f.c,j,f.site,route(f));assert.equal(f.c.carry?._items[0].id,'item-1');}
function stage(f,j){collect(f,j);Object.assign(f.c,positionOf(f.dest));assert.equal(deliverMaterials(f.s,f.c,f.site,route(f)),true);assert.equal(j.materials._items[0].id,'item-1');}
function rejectUnchanged(f,action=()=>place(f)){const before=JSON.stringify(f.s);assert.equal(action().ok,false);assert.equal(JSON.stringify(f.s),before);}

test('exact identity is reserved from each public source without creating an item or changing totals',()=>{
 for(const kind of ['stock','drop','imports','output'])for(const item of [tool(1),keepsake(1)]){
  const f=fixture(kind,item);const inventory=kind==='output'?f.source.machine.output:f.source[kind];add(inventory,parcel(item.kind?tool(2):keepsake(2)));
  const before=totalResources(f.s),next=f.s.nextItemId,j=place(f).job;assert.ok(j);assert.equal(j.sources[0].kind,kind);assert.equal(j.sources[0].items._items[0].id,'item-1');assert.equal(inventory._items[0].id,'item-2');assert.equal(f.s.nextItemId,next);assert.deepEqual(totalResources(f.s),before);assert.equal(locate(f.s).length,1);assert.equal(itemRelocationStatus(f.s,j).stage,'reserved');
 }
});
test('held depot, held item, count claim, exact claim and personal claim reject without mutation',()=>{
 for(const type of ['depot','hold','count','exact','personal']){
  const f=fixture();if(type==='depot')f.source.storage.withdrawalHolds=['tools'];else if(type==='hold')setItemHold(f.s,'item-1',true);else if(type==='personal')f.c.intent={type:'equipTool',target:positionOf(f.source),source:'stock',item:'item-1'};else f.c.intent={type:'haul',target:positionOf(f.source),source:'stock',items:type==='count'?{tools:1}:parcel(tool(1)),destination:{kind:'drop',target:positionOf(f.dest)}};
  rejectUnchanged(f);
 }
});
test('private equipment, carry, machine input/batch and already reserved items cannot be seized',()=>{
 for(const owner of ['pocket','carry','input','batch','job']){
  const f=fixture();const items=f.source.stock;f.source.stock={};
  if(owner==='pocket')f.c.possessions.inventory=items;
  else if(owner==='carry')f.c.carry=items;
  else if(owner==='job'){f.source.stock=items;assert.ok(place(f).ok);}
  else {f.source.building='toolbench';initializeStorage(f.source);f.source.machine[owner]=items;}
  rejectUnchanged(f);
 }
});
test('invalid, same, foreign, unavailable and unreachable destination checks precede mutation',()=>{
 for(const bad of ['same','wall','fire','rock','void','floor','foreign','dead','route']){
  const f=fixture();let action=()=>place(f);
  if(bad==='same')action=()=>orderItemRelocation(f.s,'item-1','surface',8,10,0);
  else if(bad==='foreign')action=()=>orderItemRelocation(f.s,'item-1','absent',10,11,0);
  else if(bad==='floor')action=()=>orderItemRelocation(f.s,'item-1','surface',10,11,5);
  else if(bad==='dead')f.s.crew.forEach(c=>c.health=0);
  else if(bad==='route'){for(const t of f.site.tiles)if(t!==f.dest&&t!==f.source)t.terrain='rock';}
  else if(bad==='wall')f.dest.building='wall';else if(bad==='fire')f.dest.fire={id:'synthetic'};else f.dest.terrain=bad;
  try { rejectUnchanged(f,action); } catch(error) { error.message=`${bad}: ${error.message}`; throw error; }
 }
});
test('multiple items may share a destination; structural designations stay protected',()=>{
 const f=fixture();add(f.source.stock,parcel(tool(2)));const j=place(f).job;assert.ok(j);assert.ok(orderItemRelocation(f.s,'item-2','surface',10,11,0).ok);rejectUnchanged(f,()=>order(f.s,'surface',10,11,'build','wall'));
 const g=fixture();g.s.jobs.push({id:'job-999',site:'surface',x:10,y:11,z:0,kind:'build',building:'wall'});rejectUnchanged(g);
});
test('native collection/delivery uses exact destination, preserves transit holds and emits owner transitions',()=>{
 const f=fixture();startRecording(f.s);const before=totalResources(f.s),j=place(f).job;
 assert.deepEqual(itemRelocationGoals(f.site,j),[positionOf(f.dest)]);assert.deepEqual(materialRoute(j,f.c,f.site,route(f)),[]);
 setItemHold(f.s,'item-1',true);collect(f,j);assert.equal(itemRelocationStatus(f.s,j).stage,'carried');setItemHold(f.s,'item-1',false);
 for(let n=0;n<30&&!j.materials.tools;n++)deliverMaterials(f.s,f.c,f.site,route(f));
 assert.equal(j.materials.tools,1);assert.deepEqual(positionOf(f.c),positionOf(f.dest));assert.equal(itemRelocationStatus(f.s,j).stage,'staged');assert.ok(completeItemRelocation(f.s,f.c,j).ok);f.s.jobs=f.s.jobs.filter(job=>job!==j);f.c.job=null;
 assert.equal(locate(f.s)[0].item.withdrawalHold,true);assert.equal(locate(f.s)[0].owner.slot,'drop');assert.deepEqual(totalResources(f.s),before);assert.equal(f.s.tick,0);
 for(const id of ['item.relocation.ordered','item.relocation.picked_up','item.relocation.staged','item.relocation.completed']){const e=events(f.s).find(e=>e.id===id);assert.equal(e.item,'item-1');assert.ok(e.from&&e.to);assert.deepEqual(e.target,{site:'surface',...positionOf(f.dest)});}
 assert.ok(events(f.s).some(e=>e.id==='job.created'));
});
test('dynamic blocked destination retains carrier and exact reservation until clear',()=>{
 const f=fixture(),j=place(f).job;collect(f,j);f.dest.building='wall';assert.equal(itemRelocationStatus(f.s,j).destinationValid,false);assert.deepEqual(itemRelocationGoals(f.site,j),[]);deliverMaterials(f.s,f.c,f.site,route(f));assert.equal(f.c.carry._items[0].id,'item-1');assert.equal(completeItemRelocation(f.s,f.c,j).ok,false);f.dest.building=null;Object.assign(f.c,positionOf(f.dest));deliverMaterials(f.s,f.c,f.site,route(f));assert.ok(completeItemRelocation(f.s,f.c,j).ok);
});
test('cancellation preserves uncollected, carried, staged and interrupted ownership without a new hold',()=>{
 for(const state of ['reserved','carried','staged','interrupted']){
  const f=fixture(),before=totalResources(f.s);startRecording(f.s);const j=place(f).job;
  if(state==='staged')stage(f,j);else if(state!=='reserved')collect(f,j);
  if(state==='interrupted'){Object.assign(f.c,{x:9,y:11,z:0});dropCarriedMaterials(f.s,f.c);assert.equal(j.sources.length,2);assert.equal(j.sources[0].items.tools,undefined);assert.equal(j.sources[1].items._items[0].id,'item-1');}
  cancelJob(f.s,j.id);assert.equal(locate(f.s).length,1);assert.equal(locate(f.s)[0].item.withdrawalHold,undefined);assert.deepEqual(totalResources(f.s),before);if(state==='carried'){assert.equal(f.c.carry._items[0].id,'item-1');assert.equal(f.c.delivery,null);}assert.ok(events(f.s).some(e=>e.id==='item.relocation.cancelled'&&e.from&&e.to));
 }
});
test('output cancellation refunds only compatible nonfull output and safely spills otherwise',()=>{
 for(const mode of ['available','full','replaced','destroyed']){
  const f=fixture('output'),j=place(f).job;setItemHold(f.s,'item-1',true);
  if(mode==='full')for(let n=2;n<=13;n++)add(f.source.machine.output,parcel(tool(n)));
  if(mode==='replaced')f.source.building='artisan';if(mode==='destroyed'){f.source.building=null;delete f.source.machine;}
  const before=totalResources(f.s);cancelJob(f.s,j.id);assert.deepEqual(totalResources(f.s),before);assert.equal(locate(f.s)[0].item.withdrawalHold,true);assert.equal(locate(f.s)[0].owner.slot,mode==='available'?'machine.output':'drop');
 }
});
test('relocation uses hauling and destination area admission while source pickup may lie outside area',()=>{
 const f=fixture();f.s.crewAreas ??= {schema:1,areas:[]};f.c.areaPolicy ??= {workArea:null,shelterArea:null,shelter:false};f.s.crewAreas.areas.push({id:'area-1',site:'surface',name:'Target',cells:[positionOf(f.dest)]});f.c.areaPolicy.workArea='area-1';f.c.labors.hauling=false;
 const j=place(f).job;assert.ok(j);assert.equal(laborFor(j),'hauling');assert.equal(crewJobAreaStatus(f.s,f.c,j).allowed,true);assert.notEqual(materialRoute(j,f.c,f.site,route(f)),null);f.s.crewAreas.areas[0].cells=[positionOf(f.source)];assert.equal(crewJobAreaStatus(f.s,f.c,j).allowed,false);
});
test('explicit upper-floor ownership routes on its own floor and rejects disconnected floors',()=>{
 const f=fixture();const blank=f.site.tiles.find(t=>!t.building&&!t.machine&&!t.flora);f.site.levels.push({z:1,name:'Synthetic upper'});
 for(let y=0;y<f.site.size;y++)for(let x=0;x<f.site.size;x++)f.site.tiles.push({...structuredClone(blank),x,y,z:1,terrain:'floor',building:null,drop:null});
 const upper=tileAt(f.site,{x:8,y:10,z:1});upper.drop=f.source.stock;f.source.stock={};f.source=upper;f.kind='drop';f.dest=tileAt(f.site,{x:10,y:11,z:1});
 rejectUnchanged(f);f.c.z=1;const j=place(f).job;assert.ok(j);assert.equal(j.sources[0].z,1);stage(f,j);assert.ok(completeItemRelocation(f.s,f.c,j).ok);assert.equal(locate(f.s)[0].owner.entity,'tile:surface:10:11:1');
});
