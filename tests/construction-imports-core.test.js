import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createGame,startSupplyRun,order} from '../src/simulation.js';
import {configureSupplyPolicy,updateSupplyPolicies,supplyPolicyStatus} from '../src/supply-policies.js';
import {supplyPolicyPreview} from '../src/supply-stock.js';
import {constructionProductionDemand} from '../src/construction-demand.js';
import {createConstructionPlan,setConstructionPlanEnabled,removeConstructionPlan,updateConstructionPlans} from '../src/construction-plans.js';
import {setProductionOrder,initializeProduction} from '../src/production.js';
import {initializeStorage,totalResources,syncResources} from '../src/inventory.js';
import {setDepotHold,setPileHold} from '../src/storage.js';
import {RESOURCES} from '../src/data.js';
import {tileAt,positionOf,horizontalNeighbors} from '../src/spatial.js';
import {startRecording,exportRecording} from '../src/telemetry.js';

// Finite owner/accounting fixtures. Native loading admission is exercised, but
// no ordinary travel, hauling, construction completion or simulation ticks run.
const crewIds=['crew-2','crew-4'];
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const allZero=()=>Object.fromEntries(RESOURCES.map(resource=>[resource,0]));
const at=(site,x,y,z=0)=>tileAt(site,{x,y,z});
function clear(t){Object.assign(t,{terrain:'ground',building:null,drop:null});for(const key of ['deposit','fire','verticalLink','cable','pipe','waterPipe','machine'])delete t[key];}
function fixture(){const s=createGame(1121,{regionSchema:2}),site=s.sites.wreck;for(const t of site.tiles){if(t.stock)t.stock={};if(t.imports)t.imports={};t.drop=null;if(t.machine)Object.assign(t.machine,{input:{},output:{},batch:{},enabled:false});}return{s,site};}
function configure(f,targets={alloy:2},includeConstruction=true,homeReserve={},enabled=true){const r=configureSupplyPolicy(f.s,'wreck',crewIds,targets,homeReserve,10,enabled,includeConstruction);assert.equal(r.ok,true,r.message);return f.s.supplyPolicies.orders.find(p=>p.id===r.policy);}
function plan(f,building='floor',x=12,y=13,material=undefined){const t=at(f.site,x,y);clear(t);if(building!=='floor')t.terrain='floor';const r=createConstructionPlan(f.s,'wreck',x,y,building,0,material);assert.equal(r.ok,true,r.message);return r.plan;}
function machine(f,building='refinery',x=14,y=13){const t=at(f.site,x,y);clear(t);Object.assign(t,{terrain:'floor',building,powered:true,hp:100});initializeStorage(t);initializeProduction(f.s);return t;}
function depot(f,x=11,y=13){const t=at(f.site,x,y);clear(t);Object.assign(t,{terrain:'floor',building:'stockpile'});delete t.storage;initializeStorage(t);return t;}
function localCrew(f,index=0){const c=f.s.crew[index];Object.assign(c,{site:'wreck',x:14,y:14,z:0,carry:null,intent:null,delivery:null,job:null});return c;}
function rejectUnchanged(f,call,code){const before=hash(f.s),r=call();assert.equal(r.ok,false);if(code)assert.equal(r.code,code);assert.equal(hash(f.s),before);}
const preview=(f,p)=>supplyPolicyPreview(f.s,p);

test('construction inclusion is explicit and default fixed-target preview semantics remain unchanged',()=>{
 const f=fixture(),p=configure(f,{alloy:3},false),before=hash(f.s);assert.equal(Object.hasOwn(p,'includeConstruction'),false);
 const omitted={...p};delete omitted.includeConstruction;const a=preview(f,omitted),b=preview(f,{...p,includeConstruction:false});assert.deepEqual(a,b);assert.equal(a.targets.alloy,3);assert.deepEqual(a.productionCoverage,allZero());assert.equal(a.construction,null);assert.equal(hash(f.s),before);
 // Since direct output pickup, finished, unrestricted alloy is usable stock.
 // Construction forecasts book the same output in their production column.
 const ref=machine(f);
 assert.equal(preview(f,p).deficit.alloy,3);
 ref.machine.output={alloy:20};
 const fixed=preview(f,p),planned=preview(f,{...p,includeConstruction:true});
 assert.equal(fixed.localAvailable.alloy,20);assert.equal(fixed.productionCoverage.alloy,0);
 assert.equal(planned.localAvailable.alloy,0);assert.equal(planned.productionCoverage.alloy,20);
 for(const report of [fixed,planned]){
   assert.equal(report.effectiveStock.alloy,20);assert.equal(report.deficit.alloy,0);
 }
});

test('construction-only targets are accepted only for the exact true flag and invalid inputs are atomic',()=>{
 const f=fixture();for(const flag of [null,1,'true',{},[]])rejectUnchanged(f,()=>configureSupplyPolicy(f.s,'wreck',crewIds,{}, {},10,true,flag),'invalid_supply_construction');
 rejectUnchanged(f,()=>configureSupplyPolicy(f.s,'wreck',crewIds,{}, {},10,true),'invalid_supply_targets');
 for(const targets of [{alloy:0},{alloy:-1},{alloy:NaN},{tools:.5},{unknown:1}])rejectUnchanged(f,()=>configureSupplyPolicy(f.s,'wreck',crewIds,targets,{},10,true,true),'invalid_supply_targets');
 const p=configure(f,{},true);assert.equal(p.includeConstruction,true);assert.deepEqual(p.targets,{});assert.equal(preview(f,p).blocked,'target_met');
 rejectUnchanged(f,()=>configureSupplyPolicy(f.s,'wreck',crewIds,{}, {},10,true,false),'invalid_supply_targets');assert.equal(p.includeConstruction,true);
});

test('reconfiguring false removes the optional field without changing unrelated policy settings',()=>{
 const f=fixture(),p=configure(f,{alloy:2},true),id=p.id,next=f.s.nextId;configure(f,{alloy:2},false);assert.equal(p.id,id);assert.equal(f.s.nextId,next);assert.equal(Object.hasOwn(p,'includeConstruction'),false);assert.deepEqual(p.crewIds,crewIds);assert.equal(p.interval,10);
});

test('destination reserve is added to each enabled floor and equipment material cost once',()=>{
 const f=fixture(),t=at(f.site,12,13);clear(t);const r=createConstructionPlan(f.s,'wreck',12,13,'battery',0,undefined,3,'composite');assert.equal(r.ok,true);const p=configure(f,{alloy:10,components:2,water:3});let v=preview(f,p);
 assert.equal(v.targets.alloy,15);assert.equal(v.targets.components,4);assert.equal(v.targets.water,3);assert.deepEqual(v.construction.demand,{alloy:5,components:2});assert.deepEqual(v.construction.plans,[r.foundationPlan.id,r.plan.id]);
 setConstructionPlanEnabled(f.s,r.foundationPlan.id,false);v=preview(f,p);assert.equal(v.targets.alloy,14);assert.equal(v.targets.components,3);removeConstructionPlan(f.s,r.plan.id);v=preview(f,p);assert.equal(v.targets.alloy,10);assert.equal(v.targets.components,2);
});

test('standing imports use direct costs and never add upstream alloy for imported finished components',()=>{
 const f=fixture();plan(f,'battery');const fab=machine(f,'fabricator');assert.equal(setProductionOrder(f.s,'wreck',fab.x,fab.y,'construction',0).ok,true);const budget=constructionProductionDemand(f.s,'wreck');assert.equal(budget.upstream.alloy,3);assert.equal(budget.required.alloy,7);
 const p=configure(f,{}),v=preview(f,p);assert.equal(v.targets.alloy,4);assert.equal(v.targets.components,1);assert.equal(v.deficit.alloy,4);assert.equal(v.deficit.components,1);assert.deepEqual(v.manifest,{components:1,alloy:4});
});

test('held stocks and paid construction sources remain excluded from construction coverage',()=>{
 const f=fixture();plan(f,'battery');const store=depot(f);store.stock={alloy:8,components:2};setDepotHold(f.s,'wreck',store.x,store.y,'alloy',true);const loose=at(f.site,10,13);loose.drop={alloy:3};setPileHold(f.s,'wreck',loose.x,loose.y,'alloy',true);
 f.s.jobs.push({id:'job-paid-test',site:'wreck',x:16,y:15,z:0,kind:'build',building:'wall',cost:{alloy:100},sources:[{x:10,y:10,z:0,kind:'drop',items:{alloy:7}}],materials:{alloy:4}});
 const c=localCrew(f);c.carry={alloy:2};c.delivery={kind:'job',job:'job-paid-test'};const v=preview(f,configure(f,{}));assert.equal(v.localAvailable.alloy,0);assert.equal(v.effectiveStock.alloy,0);assert.equal(v.deficit.alloy,4);assert.equal(v.localAvailable.components,2);
});

test('stock and output claims reuse shared finite coverage without duplicate transit',()=>{
 const f=fixture(),store=depot(f),ref=machine(f),c=localCrew(f);ref.machine.output={alloy:4};c.intent={type:'haul',target:positionOf(ref),source:'output',items:{alloy:3},destination:{kind:'stock',target:positionOf(store)}};
 const p=configure(f,{alloy:6}),v=preview(f,p),b=constructionProductionDemand(f.s,'wreck');assert.equal(v.localStockTransit.alloy,3);assert.equal(v.productionCoverage.alloy,1);assert.equal(v.effectiveStock.alloy,4);assert.equal(v.deficit.alloy,2);
 assert.equal(v.localAvailable.alloy,b.stock.alloy);assert.equal(v.localStockTransit.alloy,b.stockTransit.alloy);assert.equal(v.productionCoverage.alloy,b.output.alloy+b.promised.alloy);assert.equal(v.effectiveStock.alloy,b.available.alloy);
 setDepotHold(f.s,'wreck',store.x,store.y,'alloy',true);assert.equal(preview(f,p).localStockTransit.alloy,0);
});

test('actual inbound unload cargo covers direct costs without counting its raw job request',()=>{
 const f=fixture();plan(f,'battery');f.s.jobs.push({id:'job-unload-test',site:'wreck',kind:'unloadCargo',cost:{alloy:100,components:100},sources:[{items:{alloy:2}}],materials:{components:1}});const c=localCrew(f);c.carry={alloy:1};c.delivery={kind:'job',job:'job-unload-test'};
 const v=preview(f,configure(f,{}));assert.equal(v.inboundFreight.alloy,3);assert.equal(v.inboundFreight.components,1);assert.equal(v.effectiveStock.alloy,3);assert.equal(v.deficit.alloy,1);assert.equal(v.deficit.components,0);
});

test('committed batches and active reclamation recipes are counted as production only once',()=>{
 const f=fixture();plan(f,'battery');const ref=machine(f),bench=machine(f,'toolbench',15);ref.machine.batch={ore:1};bench.machine.recipeId='reclaim_alloy_tool';bench.machine.batchRecipeId='reclaim_composite_tool';bench.machine.batch={tools:1,_items:[{id:`item-${f.s.nextId++}`,maker:'crew-0',kind:'mining_tool',material:'composite',condition:75,quality:2,created:0}]};
 f.s.jobs.push({id:'job-refinery-test',site:'wreck',x:ref.x,y:ref.y,z:0,kind:'operate',building:'refinery',cost:{},sources:[],materials:{}});
 const v=preview(f,configure(f,{}));assert.equal(v.productionCoverage.alloy,3);assert.equal(v.productionCoverage.components,1);assert.equal(v.deficit.alloy,1);assert.equal(v.deficit.components,0);
});

test('non-construction resources keep fixed-target accounting when construction is included',()=>{
 const f=fixture();plan(f);const store=depot(f);store.stock={water:2,food:1};const a=preview(f,configure(f,{water:5,food:3},false)),b=preview(f,{...f.s.supplyPolicies.orders[0],includeConstruction:true});
 for(const resource of RESOURCES.filter(r=>!['alloy','components'].includes(r)))for(const field of ['targets','localAvailable','localStockTransit','inboundFreight','effectiveStock','deficit'])assert.equal(b[field][resource],a[field][resource],`${field}.${resource}`);
 assert.equal(b.targets.alloy,1);assert.equal(b.productionCoverage.water,0);
});

test('home reserves, native departure service and freight capacity constrain the additive manifest',()=>{
 const f=fixture();plan(f);const p=configure(f,{alloy:5}),base=preview(f,p);const reserve=Math.max(0,base.homeReachable.alloy-base.serviceGap.alloy-2);configure(f,{alloy:5},true,{alloy:reserve});const v=preview(f,p);
 assert.equal(v.targets.alloy,6);assert.equal(v.exportable.alloy,2);assert.equal(v.manifest.alloy,2);assert.ok(v.free>=2);assert.equal(v.serviceGap.air,base.serviceGap.air);
});

test('native loading reserves the finite direct-cost manifest and edits retain active run custody',()=>{
 const f=fixture(),construction=plan(f),p=configure(f,{alloy:2}),v=preview(f,p);assert.equal(v.blocked,null,v.message);assert.deepEqual(v.manifest,{alloy:3});const before=totalResources(f.s);updateSupplyPolicies(f.s,{startSupplyRun});
 assert.ok(p.runId);assert.equal(f.s.supplyRun.phase,'loading');const job=f.s.jobs.find(j=>j.kind==='loadCargo');assert.ok(job);assert.deepEqual(job.cost,{alloy:3});assert.equal(job.sources.reduce((n,source)=>n+(source.items.alloy||0),0),3);assert.deepEqual(totalResources(f.s),before);
 const runBefore=hash(f.s.supplyRun),jobBefore=hash(job),runId=p.runId;configure(f,{alloy:8},false);removeConstructionPlan(f.s,construction.id);let calls=0;updateSupplyPolicies(f.s,{startSupplyRun:()=>{calls++;throw new Error('busy policy dispatched');}});
 assert.equal(calls,0);assert.equal(p.runId,runId);assert.equal(hash(f.s.supplyRun),runBefore);assert.equal(hash(job),jobBefore);assert.deepEqual(totalResources(f.s),before);
});

test('construction-only empty demand remains cadence-bound without dispatching fake cargo',()=>{
 const f=fixture(),p=configure(f,{});let calls=0;updateSupplyPolicies(f.s,{startSupplyRun:()=>{calls++;throw new Error('empty manifest dispatched');}});assert.equal(calls,0);assert.equal(p.nextTick,f.s.tick+10);assert.equal(f.s.supplyRun,undefined);
 const before=hash(f.s);updateSupplyPolicies(f.s,{startSupplyRun:()=>{calls++;}});assert.equal(hash(f.s),before);assert.equal(calls,0);
});

test('shared preview is detached, recording neutral and labels checked target decisions',()=>{
 const f=fixture(),construction=plan(f),p=configure(f,{},true,{alloy:1000});startRecording(f.s);const before=hash(f.s),recording=exportRecording(f.s),v=preview(f,p);v.targets.alloy=999;v.construction.plans.push('fake');v.construction.demand.alloy=999;v.productionCoverage.alloy=999;
 assert.equal(hash(f.s),before);assert.equal(exportRecording(f.s),recording);updateSupplyPolicies(f.s,{startSupplyRun:()=>{throw new Error('protected home supplies dispatched');}});
 const rows=exportRecording(f.s).trim().split('\n').map(JSON.parse),event=rows.find(row=>row.event?.id==='supply.policy.checked').event;assert.equal(event.targets.alloy,1);assert.deepEqual(event.construction,{plans:[construction.id],demand:{alloy:1,components:0}});assert.equal(event.reason,'home_reserve');
 const status=supplyPolicyStatus(f.s)[0];status.preview.construction.plans.length=0;assert.equal(preview(f,p).construction.plans.length,1);
});

test('admitted construction leaves only the configured destination reserve as future demand',()=>{
 const f=fixture(),construction=plan(f),store=depot(f);store.stock={alloy:1};const c=localCrew(f),work=horizontalNeighbors(construction).find(p=>p.x!==store.x||p.y!==store.y);clear(tileAt(f.site,work));Object.assign(c,work);f.s.mission={site:'wreck',phase:'working',crew:[c.id],returnCrew:[]};syncResources(f.s);const p=configure(f,{alloy:2});assert.equal(preview(f,p).targets.alloy,3);updateConstructionPlans(f.s,{order});
 assert.equal(f.s.constructionPlans.plans.includes(construction),false);const v=preview(f,p);assert.equal(v.targets.alloy,2);assert.equal(v.localAvailable.alloy,0);assert.equal(v.effectiveStock.alloy,0);assert.equal(v.deficit.alloy,2);
});
