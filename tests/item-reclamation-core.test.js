import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createGame, at, order, pathTo, serialize, deserialize } from '../src/simulation.js';
import { orderItemReclamation, cancelItemReclamation, itemReclamationStatus, reclamationItemMatches } from '../src/item-reclamation.js';
import { productionEligibility, scheduleProduction, operateMachine, setProductionRecipe, setProductionOrder, inputBatchesWanted } from '../src/production.js';
import { haul, spillStorage, setMachineEnabled } from '../src/industry.js';
import { add, extract, quantity, initializeStorage, totalResources, syncResources } from '../src/inventory.js';
import { itemOwners } from '../src/item-lots.js';
import { setItemHold } from '../src/item-hold-actions.js';
import { positionOf, tileAt, horizontalNeighbors } from '../src/spatial.js';
import { TOOL_RECIPES } from '../src/tool-data.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic physical-boundary checks only: no colony ticks or native-run grants.
const tool = (id, material='alloy', condition=100, kind='mining_tool', quality=2) => ({id:`item-${id}`,maker:'crew-0',kind,material,quality,condition,created:0});
const cargo = (...items) => items.length ? {tools:items.length,_items:items} : {};
const owner = (s,id) => itemOwners(s).filter(o=>o.inventory._items?.some(i=>i.id===id)).map(o=>o.location);
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(r=>r.event).map(r=>r.event);
const input = t => ({kind:'input',target:positionOf(t),recipeId:t.machine.recipeId});
function fixture() {
  const s=createGame(),site=s.sites.surface; s.jobs=[]; s.nextItemId=20;
  for(const t of site.tiles){if(t.machine)Object.assign(t.machine,{enabled:false,input:{},output:{},batch:{}});if(t.stock)t.stock={};if(t.imports)t.imports={};t.drop=null;}
  for(const c of s.crew){Object.assign(c,{x:8,y:8,z:0,intent:null,carry:null,delivery:null,job:null});c.labors.hauling=true;}
  const bench=at(site,13,10),depot=at(site,8,10),other=at(site,12,11);
  Object.assign(bench,{building:'toolbench',hp:100,powered:true});delete bench.machine;initializeStorage(bench);
  Object.assign(other,{building:'stockpile',hp:100});initializeStorage(other);
  bench.machine.order.priority=5; add(depot.stock,cargo(tool(1),tool(2)));
  return {s,site,bench,depot,other,c:s.crew[0]};
}
const select = (f,id='item-2') => orderItemReclamation(f.s,id,f.site.id,f.bench.x,f.bench.y,f.bench.z);
const status = f => itemReclamationStatus(f.s,f.site.id,f.bench.x,f.bench.y,f.bench.z);
const cancel = f => cancelItemReclamation(f.s,f.site.id,f.bench.x,f.bench.y,f.bench.z);
const rejectUnchanged = (f,act=()=>select(f)) => {const before=JSON.stringify(f.s);assert.equal(act().ok,false);assert.equal(JSON.stringify(f.s),before);};
function finishHaul(f,c=f.c){for(let n=0;n<80&&(c.intent||c.carry);n++)haul(f.s,c,f.site,pathTo);assert.equal(c.intent,null);assert.equal(c.carry,null);}
function pickup(f){for(let n=0;n<40&&!f.c.carry;n++)haul(f.s,f.c,f.site,pathTo);assert.ok(f.c.carry,'bounded actual pickup');}
function startBatch(f){Object.assign(f.c,horizontalNeighbors(positionOf(f.bench))[0]);f.c.skills.production.level=3;scheduleProduction(f.s,order);const j=f.s.jobs.find(j=>j.kind==='operate'&&j.x===f.bench.x&&j.y===f.bench.y&&j.z===f.bench.z);assert.ok(j,productionEligibility(f.s,f.site,f.bench).message);j.worker=f.c.id;f.c.job=j.id;operateMachine(f.s,f.c,j,f.site,pathTo);assert.ok(quantity(f.bench.machine.batch));return j;}

test('exact one-shot demand carries and consumes only the second matching ID, without prefetch or new identity',()=>{
  for(const material of ['alloy','composite']){
    const f=fixture();f.depot.stock=cargo(tool(1,material),tool(2,material,0,'engineering_tool',4));startRecording(f.s);
    const before=totalResources(f.s),next=f.s.nextItemId;assert.ok(select(f).ok);
    assert.deepEqual(f.depot.stock._items.map(i=>i.id),['item-1','item-2']);assert.deepEqual(totalResources(f.s),before);
    assert.deepEqual(f.bench.machine.order,{mode:'batches',limit:1,remaining:1,priority:5});
    assert.equal(productionEligibility(f.s,f.site,f.bench).requirements[0].available,1);
    const snapshot=JSON.stringify(f.s),a=status(f);a.owner.slot='forged';assert.equal(JSON.stringify(f.s),snapshot);assert.equal(status(f).stage,'waiting');
    haul(f.s,f.c,f.site,pathTo);assert.equal(f.c.intent.items._items[0].id,'item-2');pickup(f);assert.equal(status(f).stage,'carried');assert.equal(status(f).carrier,f.c.id);finishHaul(f);assert.equal(status(f).stage,'input');
    const j=startBatch(f);assert.equal(f.bench.machine.reclaimItem,undefined);assert.equal(status(f).stage,'committed');assert.equal(f.bench.machine.batch._items[0].id,'item-2');assert.equal(inputBatchesWanted(f.s,f.site,f.bench),0);
    rejectUnchanged(f,()=>cancel(f));rejectUnchanged(f,()=>select(f,'item-1'));
    for(let n=0;n<35&&!f.bench.machine.completed;n++)operateMachine(f.s,f.c,j,f.site,pathTo);
    assert.equal(f.bench.machine.completed,1);assert.deepEqual(f.bench.machine.output,material==='alloy'?{alloy:1}:{alloy:1,components:1});assert.equal(f.s.nextItemId,next);assert.deepEqual(owner(f.s,'item-2'),[]);assert.equal(owner(f.s,'item-1').length,1);assert.equal(status(f),null);
    for(const id of ['production.reclamation.selected','production.reclamation.committed','tool.reclaimed'])assert.equal(events(f.s).filter(e=>e.id===id).length,1,id);
    assert.equal(events(f.s).find(e=>e.id==='production.reclamation.committed').item,'item-2');
  }
});

test('selection remains ordinary demand; another owner can take it and no matching substitute starts',()=>{
  const f=fixture();assert.ok(select(f).ok);f.c.carry=extract(f.depot.stock,cargo(tool(2)));f.c.delivery={kind:'stock',target:positionOf(f.other)};
  assert.equal(status(f).stage,'unavailable');assert.equal(status(f).owner.entity,f.c.id);
  f.bench.machine.input=extract(f.depot.stock,cargo(tool(1)));
  assert.equal(productionEligibility(f.s,f.site,f.bench).requirements[0].delivered,0);assert.equal(productionEligibility(f.s,f.site,f.bench).requirements[0].available,0);
  scheduleProduction(f.s,order);assert.equal(f.s.jobs.some(j=>j.kind==='operate'),false);
  f.c.carry=null;assert.equal(status(f).stage,'unavailable');assert.ok(select(f).ok,'reselecting same missing demand is inert');
});

test('held, claimed, private, foreign, duplicate, invalid, and committed admission rejects without any mutation',()=>{
  for(const kind of ['hold','depot','count','exact','personal','carry','pocket','input','batch','job','foreign','duplicate','active','floor','invalid','keepsake']){
    const f=fixture(),selected=tool(2);
    if(kind==='hold')setItemHold(f.s,'item-2',true);
    else if(kind==='depot')f.depot.storage.withdrawalHolds=['tools'];
    else if(['count','exact','personal'].includes(kind))f.c.intent=kind==='personal'?{type:'equipTool',source:'stock',target:positionOf(f.depot),item:'item-2'}:{type:'haul',source:'stock',target:positionOf(f.depot),items:kind==='count'?{tools:2}:cargo(selected),destination:{kind:'stock',target:positionOf(f.other)}};
    else if(kind==='duplicate'){f.other.building='toolbench';initializeStorage(f.other);f.other.machine.reclaimItem='item-2';}
    else if(kind==='active')f.bench.machine.batch={alloy:2,components:1};
    else if(kind==='keepsake'){f.depot.stock={keepsakes:1,_items:[{id:'item-2',maker:'crew-0',style:'art',quality:2,created:0}]};}
    else if(!['floor','invalid'].includes(kind)){
      const parcel=extract(f.depot.stock,cargo(selected));
      if(kind==='carry')f.c.carry=parcel;else if(kind==='pocket')f.c.possessions.inventory=parcel;
      else if(kind==='job')f.s.jobs.push({id:'job-999',materials:parcel,sources:[]});
      else if(kind==='foreign')f.s.sites.comet.tiles[0].drop=parcel;
      else {f.other.building='toolbench';initializeStorage(f.other);f.other.machine[kind]=parcel;}
    }
    try{rejectUnchanged(f,kind==='floor'?()=>orderItemReclamation(f.s,'item-2','surface',13,10,99):kind==='invalid'?()=>select(f,'item-x'):()=>select(f));}catch(e){e.message=`${kind}: ${e.message}`;throw e;}
  }
  // A genuine prior save supplies the physical tool; only this zero-tick
  // synthetic ownership boundary is changed, never relabelled as native play.
  const s=deserialize(gunzipSync(readFileSync(new URL('./fixtures/item-reclamation-schema101.json.gz',import.meta.url))).toString()),bench=at(s.sites.surface,11,10),c=s.crew.find(c=>c.carry?._items?.some(i=>i.id==='item-1'));
  s.jobs=s.jobs.filter(j=>j.id!==c.job);c.job=null;add(bench.machine.input,c.carry);c.carry=c.delivery=c.intent=null;bench.machine.recipeId='reclaim_alloy_tool';bench.machine.batch={tools:0};syncResources(s);
  assert.doesNotThrow(()=>deserialize(serialize(s)));bench.machine.batch._items=[];assert.throws(()=>deserialize(serialize(s)),/Invalid machine state/);delete bench.machine.batch._items;
  assert.ok(orderItemReclamation(s,'item-1','surface',11,10).ok);assert.deepEqual(bench.machine.batch,{});assert.doesNotThrow(()=>deserialize(serialize(s)));
});

test('own input hold is consumable; selecting an exact ID spills all other input even under the same recipe',()=>{
  const f=fixture();f.bench.machine.recipeId='reclaim_alloy_tool';f.bench.machine.input={alloy:3,...extract(f.depot.stock,{tools:2})};setItemHold(f.s,'item-2',true);
  const before=totalResources(f.s);assert.ok(select(f).ok);assert.deepEqual(f.bench.machine.input._items.map(i=>i.id),['item-2']);assert.equal(f.bench.drop.tools,1);assert.equal(f.bench.drop.alloy,3);assert.deepEqual(totalResources(f.s),before);
  assert.equal(status(f).stage,'input');assert.equal(startBatch(f).kind,'operate');assert.equal(f.bench.machine.batch._items[0].withdrawalHold,true);
});

test('replacement clears uncollected input promises and stale copied metadata cannot satisfy exact demand',()=>{
  const f=fixture();assert.ok(select(f,'item-1').ok);haul(f.s,f.c,f.site,pathTo);assert.ok(f.c.intent);assert.ok(select(f).ok);assert.equal(f.c.intent,null);
  const other=f.s.crew[1];other.intent={type:'haul',source:'stock',target:positionOf(f.other),recipeId:'reclaim_alloy_tool',items:cargo(tool(1)),destination:input(f.bench)};f.other.stock=extract(f.depot.stock,cargo(tool(1)));other.intent.items._items[0].material='composite';
  haul(f.s,f.c,f.site,pathTo);assert.equal(f.c.intent.items._items[0].id,'item-2');
  haul(f.s,other,f.site,pathTo);assert.equal(other.intent,null);assert.equal(other.carry,null);
});

test('replacing a selected tool preserves old carried ownership and reroutes it through native storage',()=>{
  const f=fixture();assert.ok(select(f,'item-1').ok);pickup(f);const before=totalResources(f.s);assert.ok(select(f).ok);assert.equal(f.c.carry._items[0].id,'item-1');finishHaul(f);
  assert.equal(f.bench.machine.input.tools||0,0);assert.equal(owner(f.s,'item-1')[0].slot,'stock');assert.deepEqual(totalResources(f.s),before);
  haul(f.s,f.c,f.site,pathTo);finishHaul(f);assert.equal(f.bench.machine.input._items[0].id,'item-2');
});

test('explicit cancel clears pickup promises or preserves carried/delivered tools under zero future work',()=>{
  for(const boundary of ['pickup','carried','input']){
    const f=fixture();assert.ok(select(f).ok);haul(f.s,f.c,f.site,pathTo);if(boundary!=='pickup')pickup(f);if(boundary==='input')finishHaul(f);
    const before=totalResources(f.s);startRecording(f.s);assert.ok(cancel(f).ok);assert.equal(f.bench.machine.reclaimItem,undefined);assert.equal(f.bench.machine.order.remaining,0);
    if(boundary==='pickup')assert.equal(f.c.intent,null);else if(boundary==='carried'){assert.equal(f.c.carry._items[0].id,'item-2');finishHaul(f);}
    scheduleProduction(f.s,order);assert.equal(f.s.jobs.some(j=>j.kind==='operate'),false);assert.deepEqual(totalResources(f.s),before);assert.equal(events(f.s).filter(e=>e.id==='production.reclamation.cancelled').length,1);
  }
});

test('valid ordinary recipe/order edits including same recipe cancel pending demand and never undo a committed batch',()=>{
  for(const change of ['same','recipe','order']){
    const f=fixture();assert.ok(select(f).ok);haul(f.s,f.c,f.site,pathTo);
    const result=change==='order'?setProductionOrder(f.s,'surface',13,10,'batches',2):setProductionRecipe(f.s,'surface',13,10,change==='same'?'reclaim_alloy_tool':'alloy_pick');
    assert.ok(result.ok);assert.equal(f.bench.machine.reclaimItem,undefined);assert.equal(f.c.intent,null);
  }
  const waiting=fixture();assert.ok(select(waiting).ok);waiting.bench.machine.input=extract(waiting.depot.stock,cargo(tool(2)));const total=totalResources(waiting.s);startRecording(waiting.s);
  assert.ok(setProductionRecipe(waiting.s,'surface',13,10,'alloy_pick').ok);assert.deepEqual(events(waiting.s).find(e=>e.id==='production.reclamation.cancelled').from,{entity:'tile:surface:13:10',slot:'machine.input'});assert.deepEqual(totalResources(waiting.s),total);
  const f=fixture();assert.ok(select(f).ok);f.bench.machine.input=extract(f.depot.stock,cargo(tool(2)));const j=startBatch(f),batch=JSON.stringify(f.bench.machine.batch);
  assert.ok(setProductionRecipe(f.s,'surface',13,10,'alloy_pick').ok);assert.ok(setProductionOrder(f.s,'surface',13,10,'batches',0).ok);assert.equal(JSON.stringify(f.bench.machine.batch),batch);assert.equal(f.bench.machine.batchRecipeId,'reclaim_alloy_tool');
  for(let n=0;n<25&&!f.bench.machine.completed;n++)operateMachine(f.s,f.c,j,f.site,pathTo);assert.deepEqual(f.bench.machine.output,{alloy:1});
});

test('drop and output selection waits for the ordinary depot leg, while imports supply directly',()=>{
  for(const kind of ['drop','output','imports']){
    const f=fixture(),parcel=extract(f.depot.stock,cargo(tool(2)));f.depot.stock={};
    if(kind==='drop')f.other.drop=parcel;
    else if(kind==='imports'){f.other.building='dock';f.other.imports=parcel;}
    else {f.other.building='toolbench';delete f.other.machine;initializeStorage(f.other);f.other.machine.enabled=false;f.other.machine.output=parcel;}
    assert.ok(select(f).ok);assert.equal(status(f).stage,'waiting');if(kind!=='imports'){
      assert.match(status(f).blockedReason,/ordinary hauling/);assert.ok(setItemHold(f.s,'item-2',true).ok);assert.match(status(f).blockedReason,/held or claimed/);assert.ok(setItemHold(f.s,'item-2',false).ok);
      f.c.intent={type:'haul',source:kind,target:positionOf(f.other),items:cargo(tool(2)),destination:{kind:'stock',target:positionOf(f.depot)}};assert.match(status(f).blockedReason,/held or claimed/);f.c.intent=null;
    }
    haul(f.s,f.c,f.site,pathTo);assert.equal(f.c.intent.destination.kind,kind==='imports'?'input':'stock');finishHaul(f);
    if(kind!=='imports'){assert.equal(f.bench.machine.input.tools||0,0);haul(f.s,f.c,f.site,pathTo);finishHaul(f);}
    assert.equal(f.bench.machine.input._items[0].id,'item-2');
  }
});

test('installed upper-floor workshop has exact local demand and disconnected supply waits without rejection',()=>{
  const f=fixture(),blank=f.site.tiles.find(t=>!t.building&&!t.machine&&!t.flora);f.site.levels.push({z:1,name:'Synthetic upper'});
  for(let y=0;y<f.site.size;y++)for(let x=0;x<f.site.size;x++)f.site.tiles.push({...structuredClone(blank),x,y,z:1,terrain:'floor',building:null,drop:null});
  const upper=tileAt(f.site,{x:13,y:10,z:1});Object.assign(upper,{building:'toolbench',hp:100,powered:true});initializeStorage(upper);f.bench=upper;
  assert.ok(select(f).ok);assert.equal(productionEligibility(f.s,f.site,upper).requirements[0].available,0);
  const depot=tileAt(f.site,{x:8,y:10,z:1});Object.assign(depot,{building:'stockpile',hp:100});initializeStorage(depot);depot.stock=extract(f.depot.stock,cargo(tool(2)));f.c.z=1;
  haul(f.s,f.c,f.site,pathTo);assert.equal(f.c.intent.destination.target.z,1);finishHaul(f);assert.equal(status(f).owner.entity,'tile:surface:13:10:1');assert.equal(status(f).stage,'input');
});

test('native supply conditions, links, capacity, labor and power remain waiting constraints',()=>{
  for(const condition of ['conditions','links','capacity','labor','power']){
    const f=fixture();if(condition==='conditions')f.bench.machine.productionConditions=[{resource:'alloy',operator:'at_least',amount:5}];
    if(condition==='links')f.bench.machine.supplyLinks={inputs:[],outputs:null};if(condition==='capacity')f.bench.machine.output={alloy:80};if(condition==='labor')f.s.crew.forEach(c=>c.labors.production=false);if(condition==='power')f.bench.powered=false;
    assert.ok(select(f).ok);
    if(['conditions','links'].includes(condition)){haul(f.s,f.c,f.site,pathTo);assert.equal(f.c.intent,null);}
    else {f.bench.machine.input=extract(f.depot.stock,cargo(tool(2)));scheduleProduction(f.s,order);assert.equal(f.s.jobs.some(j=>j.kind==='operate'),condition==='labor');assert.notEqual(productionEligibility(f.s,f.site,f.bench).blockedCode,null);}
    assert.equal(f.bench.machine.reclaimItem,'item-2');
  }
});

test('pause retains selection, holds after pickup retain custody, and dismantling leaves contents physical',()=>{
  const f=fixture();assert.ok(select(f).ok);assert.ok(setMachineEnabled(f.s,'surface',13,10,false).ok);assert.equal(f.bench.machine.reclaimItem,'item-2');assert.ok(setMachineEnabled(f.s,'surface',13,10,true).ok);pickup(f);assert.ok(setItemHold(f.s,'item-2',true).ok);finishHaul(f);
  assert.equal(status(f).stage,'input');const before=totalResources(f.s);spillStorage(f.bench);f.bench.building=null;delete f.bench.machine;assert.equal(status(f),null);assert.deepEqual(totalResources(f.s),before);assert.equal(owner(f.s,'item-2')[0].slot,'drop');
});

test('generic repair and reclaim keep their normal predicates, while generic reclaim exposes committed identity',()=>{
  const f=fixture();assert.equal(reclamationItemMatches(f.bench,TOOL_RECIPES.repair_pick,tool(1,'alloy',20)),true);assert.equal(reclamationItemMatches(f.bench,TOOL_RECIPES.reclaim_alloy_tool,tool(2)),true);
  f.bench.machine.recipeId='reclaim_alloy_tool';f.bench.machine.input=extract(f.depot.stock,cargo(tool(1)));startBatch(f);assert.equal(status(f).item,'item-1');assert.equal(status(f).pending,false);
});
