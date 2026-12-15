import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createGame,order,cancelJob} from '../src/simulation.js';
import {constructionProductionDemand,constructionProductionSupported} from '../src/construction-demand.js';
import {createConstructionPlan,setConstructionPlanEnabled,removeConstructionPlan,updateConstructionPlans} from '../src/construction-plans.js';
import {setProductionOrder,inputBatchesWanted,scheduleProduction,operateMachine,productionEligibility,initializeProduction,validateProduction,validateOriginalConstructionProduction} from '../src/production.js';
import {initializeStorage,spill,syncResources,totalResources} from '../src/inventory.js';
import {setDepotHold,setPileHold} from '../src/storage.js';
import {positionOf,tileAt,horizontalNeighbors} from '../src/spatial.js';
import {setProductionLinks} from '../src/production-links.js';
import {settlementSite} from '../src/region.js';
import {startRecording,exportRecording} from '../src/telemetry.js';

// Focused synthetic physical-owner boundaries. One case calls native operator
// work to completion (<=60 work calls); none advances ordinary simulation ticks.
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const zero={alloy:0,components:0};
function clear(t){Object.assign(t,{terrain:'ground',building:null,drop:null});for(const key of ['fire','deposit','verticalLink','cable','pipe','waterPipe','machine'])delete t[key];}
function fixture(){
 const s=createGame(1111),site=s.sites.surface;
 for(const current of Object.values(s.sites))for(const t of current.tiles){if(t.stock)t.stock={};if(t.imports)t.imports={};t.drop=null;if(t.machine)Object.assign(t.machine,{input:{},output:{},batch:{},enabled:false,progress:0});}
 for(let y=10;y<=16;y++)for(let x=10;x<=17;x++)clear(tileAt(site,{x,y,z:0}));
 for(const c of s.crew){c.carry=c.delivery=c.intent=c.job=null;}Object.assign(s.crew[0],{site:'surface',x:14,y:14,z:0});
 syncResources(s);return {s,site};
}
function machine(f,building='refinery',x=14,y=13,z=0,site=f.site){const t=tileAt(site,{x,y,z});clear(t);Object.assign(t,{terrain:'floor',building,hp:100,powered:true});initializeStorage(t);initializeProduction(f.s);return t;}
function depot(f,x=11,y=13,z=0,site=f.site){const t=tileAt(site,{x,y,z});clear(t);Object.assign(t,{terrain:'floor',building:'stockpile'});delete t.storage;initializeStorage(t);return t;}
function plan(f,building='floor',x=12,y=13,z=0,material=undefined,site=f.site){const t=tileAt(site,{x,y,z});clear(t);if(building!=='floor')t.terrain='floor';const r=createConstructionPlan(f.s,site.id,x,y,building,z,material);assert.equal(r.ok,true,r.message);return r.plan;}
function mode(f,t){const r=setProductionOrder(f.s,tileSite(f,t),t.x,t.y,'construction',0,t.z);assert.equal(r.ok,true,r.message);}
function tileSite(f,t){return Object.values(f.s.sites).find(site=>site.tiles.includes(t)).id;}
function queue(f,t){const r=order(f.s,tileSite(f,t),t.x,t.y,'operate',t.building,t.z);assert.equal(r.ok,true,r.message);return r.job;}
function claim(c,source,kind,target,destination,items){c.carry=null;c.delivery=null;c.intent={type:'haul',target:positionOf(source),source:kind,items,destination:{kind:destination,target:positionOf(target)}};}
function demand(f,ignore=null,site=f.site){return constructionProductionDemand(f.s,site.id,ignore);}
function rejectUnchanged(f,call){const before=digest(f.s),r=call();assert.equal(r.ok,false);assert.equal(digest(f.s),before);}
function addUpper(site){site.levels.push({z:1,name:'Deck 1'});for(let y=0;y<site.size;y++)for(let x=0;x<site.size;x++)site.tiles.push({x,y,z:1,terrain:'floor',building:null,hp:100,drop:null});}

test('construction demand is detached, site-scoped and never initializes an absent registry',()=>{
 const f=fixture(),before=digest(f.s),r=demand(f);assert.deepEqual(r.plans,[]);for(const [key,value]of Object.entries(r))if(key!=='plans')assert.deepEqual(value,zero);
 r.available.alloy=900;r.plans.push('invented');assert.equal(digest(f.s),before);assert.equal(f.s.constructionPlans,undefined);assert.deepEqual(constructionProductionDemand(f.s,'missing').missing,zero);
});

test('enabled paired material costs aggregate once and pause/remove/admission reduce only pending demand',()=>{
 const f=fixture(),target=tileAt(f.site,{x:12,y:13,z:0}),r=createConstructionPlan(f.s,'surface',target.x,target.y,'battery',0,undefined,3,'composite');assert.equal(r.ok,true);
 assert.deepEqual(demand(f).demand,{alloy:5,components:2});setConstructionPlanEnabled(f.s,r.foundationPlan.id,false);assert.deepEqual(demand(f).demand,{alloy:4,components:1});
 removeConstructionPlan(f.s,r.plan.id);assert.deepEqual(demand(f).demand,zero);setConstructionPlanEnabled(f.s,r.foundationPlan.id,true);const stock=depot(f);stock.stock={alloy:1,components:1};syncResources(f.s);updateConstructionPlans(f.s,{order});
 assert.equal(f.s.jobs.length,1);assert.deepEqual(demand(f).demand,zero);assert.deepEqual(demand(f).stock,zero);
});

test('construction production mode is explicit, supported and canonical with atomic refusals',()=>{
 const f=fixture(),ref=machine(f),fab=machine(f,'fabricator',15),farm=machine(f,'farm',16);assert.equal(constructionProductionSupported(ref),true);assert.equal(constructionProductionSupported(farm),false);
 rejectUnchanged(f,()=>setProductionOrder(f.s,'surface',farm.x,farm.y,'construction',0));rejectUnchanged(f,()=>setProductionOrder(f.s,'surface',ref.x,ref.y,'construction',1));mode(f,ref);mode(f,fab);
 assert.deepEqual(ref.machine.order,{mode:'construction',limit:0,remaining:0,priority:1});assert.equal(ref.machine.enabled,true);assert.equal(inputBatchesWanted(f.s,f.site,ref),0);
});

test('public held inventory and already paid construction cargo never masquerade as free material',()=>{
 const f=fixture(),store=depot(f);store.stock={alloy:8,components:2};const loose=tileAt(f.site,{x:10,y:13,z:0});loose.drop={alloy:3};setDepotHold(f.s,'surface',store.x,store.y,'alloy',true);setPileHold(f.s,'surface',loose.x,loose.y,'alloy',true);
 assert.deepEqual(demand(f).stock,{alloy:0,components:2});f.s.jobs.push({id:'job-paid',site:'surface',kind:'build',building:'wall',x:16,y:15,z:0,cost:{alloy:100},sources:[{x:10,y:10,z:0,kind:'drop',items:{alloy:7}}],materials:{alloy:4}});
 const c=f.s.crew[0];c.carry={alloy:2};c.delivery={kind:'job',job:'job-paid'};assert.deepEqual(demand(f).available,{alloy:0,components:2});
});

test('uncollected stock transfers and carried parcels each cover their original material exactly once',()=>{
 const f=fixture(),source=depot(f),target=depot(f,10,14);source.stock={alloy:5};const c=f.s.crew[0];claim(c,source,'stock',target,'stock',{alloy:3});let r=demand(f);
 assert.equal(r.stock.alloy,2);assert.equal(r.stockTransit.alloy,3);assert.equal(r.available.alloy,5);
 source.stock.alloy=2;c.carry={alloy:3};c.delivery={kind:'stock',target:positionOf(target)};r=demand(f);assert.equal(r.available.alloy,5);assert.equal(r.stockTransit.alloy,3);
 setDepotHold(f.s,'surface',target.x,target.y,'alloy',true);assert.equal(demand(f).stockTransit.alloy,0);
});

test('finished output and its collection claim are one promise, including output-route holds',()=>{
 const f=fixture(),ref=machine(f),target=depot(f);ref.machine.output={alloy:4};const c=f.s.crew[0];claim(c,ref,'output',target,'stock',{alloy:3});let r=demand(f);
 assert.equal(r.output.alloy,1);assert.equal(r.stockTransit.alloy,3);assert.equal(r.available.alloy,4);
 setProductionLinks(f.s,'surface',ref.x,ref.y,null,[]);r=demand(f);assert.equal(c.intent,null);assert.equal(r.output.alloy,4);assert.equal(r.stockTransit.alloy,0);
});

test('stale uncollected requests cannot fabricate transit beyond their finite source',()=>{
 const f=fixture(),source=depot(f),target=depot(f,10,14);source.stock={alloy:2};claim(f.s.crew[0],source,'stock',target,'stock',{alloy:10});claim(f.s.crew[1],source,'stock',target,'stock',{alloy:10});
 const r=demand(f);assert.equal(r.stock.alloy,0);assert.equal(r.stockTransit.alloy,2);assert.equal(r.available.alloy,2);
});

test('actual unload freight owners count once while raw requests and foreign-site jobs do not',()=>{
 const f=fixture();f.s.jobs.push({id:'job-unload',site:'surface',kind:'unloadCargo',cost:{alloy:100},materials:{alloy:2},sources:[{items:{alloy:3}}]},{id:'job-other',site:'foreign',kind:'unloadCargo',cost:{alloy:200},materials:{alloy:50},sources:[]});
 const c=f.s.crew[0];c.carry={alloy:1};c.delivery={kind:'job',job:'job-unload'};const r=demand(f);assert.equal(r.inbound.alloy,6);assert.equal(r.available.alloy,6);assert.equal(r.stockTransit.alloy,0);
});

test('upstream alloy exists only for enabled opted-in component production',()=>{
 const f=fixture();plan(f,'battery');const ref=machine(f),fab=machine(f,'fabricator',15);mode(f,ref);let r=demand(f);assert.equal(r.upstream.alloy,0);assert.equal(r.required.alloy,4);
 mode(f,fab);r=demand(f);assert.equal(r.upstream.alloy,3);assert.equal(r.required.alloy,7);fab.machine.enabled=false;assert.equal(demand(f).upstream.alloy,0);
});

test('fabricator input and input-bound claims offset upstream demand but never count as public alloy',()=>{
 const f=fixture();plan(f,'battery');const fab=machine(f,'fabricator');mode(f,fab);const source=depot(f);source.stock={alloy:5};fab.machine.input={alloy:1};claim(f.s.crew[0],source,'stock',fab,'input',{alloy:2});let r=demand(f);
 assert.equal(r.stock.alloy,3);assert.equal(r.stockTransit.alloy,0);assert.equal(r.componentInput.alloy,3);assert.equal(r.upstream.alloy,0);assert.equal(r.available.alloy,3);
 source.stock.alloy=3;f.s.crew[0].carry={alloy:2};f.s.crew[0].delivery={kind:'input',target:positionOf(fab)};r=demand(f);assert.equal(r.componentInput.alloy,3);assert.equal(r.available.alloy,3);
});

test('a queued component promise subtracts its own backing input before upstream credit',()=>{
 const f=fixture();plan(f,'battery');plan(f,'battery',12,14);const fab=machine(f,'fabricator');mode(f,fab);fab.machine.input={alloy:3};queue(f,fab);let r=demand(f);
 assert.equal(r.promised.components,1);assert.equal(r.componentInput.alloy,0);assert.equal(r.upstream.alloy,3);
 fab.machine.input.alloy=6;r=demand(f);assert.equal(r.promised.components,1);assert.equal(r.componentInput.alloy,3);assert.equal(r.upstream.alloy,0);
});

test('ignorePending excludes both an empty queued promise and its backing adjustment',()=>{
 const f=fixture();plan(f,'battery');plan(f,'battery',12,14);const fab=machine(f,'fabricator');mode(f,fab);fab.machine.input={alloy:3};queue(f,fab);const r=demand(f,fab);
 assert.equal(r.promised.components,0);assert.equal(r.componentInput.alloy,3);assert.equal(r.upstream.alloy,3);assert.equal(inputBatchesWanted(f.s,f.site,fab),2);assert.deepEqual(productionEligibility(f.s,f.site,fab).constructionDemand,demand(f));assert.equal(productionEligibility(f.s,f.site,fab).constructionDemand.promised.components,1);
});

test('actual batch ingredients are committed once even when an operation also exists',()=>{
 const f=fixture();plan(f,'battery');plan(f,'battery',12,14);const fab=machine(f,'fabricator');mode(f,fab);fab.machine.input={alloy:3};const job=queue(f,fab);fab.machine.batch={alloy:3};fab.machine.input={};
 const r=demand(f,fab);assert.equal(r.promised.components,1);assert.equal(r.componentInput.alloy,0);assert.equal(r.upstream.alloy,3);assert.equal(r.available.alloy,0);assert.ok(f.s.jobs.includes(job));
});

test('sequential construction-mode refineries share one projected output budget',()=>{
 const f=fixture();plan(f);const a=machine(f),b=machine(f,'refinery',15);mode(f,a);mode(f,b);a.machine.input={ore:1};b.machine.input={ore:1};scheduleProduction(f.s,order);
 const jobs=f.s.jobs.filter(j=>j.kind==='operate');assert.equal(jobs.length,1);assert.equal(demand(f).promised.alloy,2);assert.equal(inputBatchesWanted(f.s,f.site,b),0);scheduleProduction(f.s,order);assert.equal(f.s.jobs.filter(j=>j.kind==='operate').length,1);
});

test('plan removal releases an unstarted operation and requests no further input',()=>{
 const f=fixture(),p=plan(f),ref=machine(f);mode(f,ref);ref.machine.input={ore:1};queue(f,ref);removeConstructionPlan(f.s,p.id);scheduleProduction(f.s,order);
 assert.equal(f.s.jobs.filter(j=>j.kind==='operate').length,0);assert.deepEqual(ref.machine.input,{ore:1});assert.equal(inputBatchesWanted(f.s,f.site,ref),0);
});

test('native operator work finishes a paid batch after plan removal and preserves finite recipe conversion',()=>{
 const f=fixture(),p=plan(f),ref=machine(f);mode(f,ref);ref.machine.input={ore:1};const job=queue(f,ref),c=f.s.crew[0];Object.assign(c,horizontalNeighbors(positionOf(ref))[0]);c.job=job.id;job.worker=c.id;
 const before=totalResources(f.s);operateMachine(f.s,c,job,f.site,null);assert.deepEqual(ref.machine.batch,{ore:1});removeConstructionPlan(f.s,p.id);
 let calls=1;while(f.s.jobs.includes(job)&&calls<60){operateMachine(f.s,c,job,f.site,null);calls++;}
 assert.equal(f.s.jobs.includes(job),false);assert.equal(ref.machine.completed,1);assert.deepEqual(ref.machine.batch,{});assert.equal(ref.machine.output.alloy,2);assert.equal(totalResources(f.s).alloy,before.alloy+2);assert.equal(totalResources(f.s).ore,before.ore-1);assert.equal(inputBatchesWanted(f.s,f.site,ref),0);
});

test('production changes and finite output do not bypass native power or physical build admission',()=>{
 const f=fixture(),p=plan(f),ref=machine(f);mode(f,ref);ref.machine.input={ore:1};ref.powered=false;scheduleProduction(f.s,order);assert.equal(f.s.jobs.length,0);assert.equal(productionEligibility(f.s,f.site,ref).blockedCode,'power');
 ref.machine.output={alloy:2};assert.equal(demand(f).missing.alloy,0);updateConstructionPlans(f.s,{order});assert.equal(f.s.jobs.length,1);
 const job=f.s.jobs[0];assert.equal(job.kind,'build');assert.equal(job.building,'floor');assert.equal(f.s.constructionPlans.plans.includes(p),false);
 assert.deepEqual(job.sources,[{...positionOf(ref),kind:'output',items:{alloy:1}}]);assert.deepEqual(ref.machine.output,{alloy:1});assert.deepEqual(job.materials,{});
 assert.equal(job.remaining,job.work);assert.ok(job.remaining>0);assert.equal(tileAt(f.site,positionOf(p)).terrain,'ground');assert.equal(f.s.tick,0);
});

test('reclaimed tool outputs and active recipe promises cover materials without enabling the new mode there',()=>{
 const f=fixture(),bench=machine(f,'toolbench');bench.machine.output={alloy:2,components:1};bench.machine.recipeId='reclaim_alloy_tool';bench.machine.batchRecipeId='reclaim_composite_tool';bench.machine.batch={tools:1,_items:[{id:`item-${f.s.nextId++}`,maker:'crew-0',kind:'mining_tool',material:'composite',quality:2,condition:75,created:0}]};
 const r=demand(f);assert.deepEqual(r.output,{alloy:2,components:1});assert.deepEqual(r.promised,{alloy:1,components:1});assert.deepEqual(r.available,{alloy:3,components:2});assert.equal(constructionProductionSupported(bench),false);rejectUnchanged(f,()=>setProductionOrder(f.s,'surface',bench.x,bench.y,'construction',0));
});

test('actual site and deck owners are aggregated without viewed-floor aliases',()=>{
 const f=fixture();addUpper(f.site);plan(f,'battery',12,13,1);const upper=depot(f,11,13,1);upper.stock={alloy:2};const remote=Object.values(f.s.sites).find(site=>site.id!=='surface'&&settlementSite(site));assert.ok(remote);
 plan(f,'battery',12,13,0,undefined,remote);const remoteStore=depot(f,11,13,0,remote);remoteStore.stock={alloy:9,components:1};let r=demand(f);assert.deepEqual(r.demand,{alloy:4,components:1});assert.deepEqual(r.stock,{alloy:2,components:0});
 r=demand(f,null,remote);assert.deepEqual(r.stock,{alloy:9,components:1});assert.deepEqual(r.demand,{alloy:4,components:1});assert.equal(r.plans.length,1);
});

test('mode changes emit detached typed intent and diagnostics expose a pure construction budget',()=>{
 const f=fixture();plan(f);const ref=machine(f);startRecording(f.s);mode(f,ref);const data=exportRecording(f.s).trim().split('\n').map(JSON.parse),event=data.find(row=>row.event?.id==='production.order.configured').event;
 assert.equal(event.before.mode,'continuous');assert.equal(event.after.mode,'construction');const before=digest(f.s),status=productionEligibility(f.s,f.site,ref);assert.ok(status.constructionDemand);status.constructionDemand.required.alloy=999;assert.equal(digest(f.s),before);
});

test('original saves reject the new mode and current validation rejects unsupported or noncanonical orders',()=>{
 const f=fixture(),ref=machine(f);mode(f,ref);assert.throws(()=>validateOriginalConstructionProduction({...f.s,version:108}),/older save/);validateOriginalConstructionProduction(f.s);
 ref.machine.order.limit=1;assert.throws(()=>validateProduction(f.s),/production order/);ref.machine.order.limit=0;ref.machine.order.remaining=1;assert.throws(()=>validateProduction(f.s),/production order/);ref.machine.order.remaining=0;
 const farm=machine(f,'farm',15);farm.machine.order={mode:'construction',limit:0,remaining:0,priority:1};assert.throws(()=>validateProduction(f.s),/refinery or fabricator/);
});
