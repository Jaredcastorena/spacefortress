import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { createResourceRelocationDrafts, resourceRelocationFormMatches, readResourceRelocationForm, createResourceRelocationPicker, resourceRelocationDetails, resourceRelocationJobDetails, restoreResourceMoveFocus } from '../src/resource-relocation-panels.js';

function fixture() {
  const state=createGame(203),view=createResourceRelocationDrafts(),tile=at(state.sites.surface,8,10);
  tile.stock={alloy:4.25,water:2.75};
  const draft=view.current(state,'surface',8,10);
  return {state,tile,view,draft,picker:createResourceRelocationPicker()};
}
function formFor(draft) {
  return {dataset:{resourceMoveOwner:String(draft.owner),site:draft.site,x:String(draft.tile.x),y:String(draft.tile.y),z:String(draft.tile.z ?? 0),source:draft.source,resource:draft.resource},elements:{'resource-move-source':{value:draft.source},'resource-move-resource':{value:draft.resource},'resource-move-amount':{value:draft.amount}}};
}
function upperFloor(state) {
  const site=state.sites.surface;
  site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(tile=>({...structuredClone(tile),z:1})));
}

test('resource panel exposes collapsed actual public slots without private cargo or mutation',()=>{
  const {state,tile,view}=fixture();
  tile.drop={ore:1.5};tile.imports={ice:2};tile.machine={input:{components:4},batch:{fuel:8},output:{waste:.25}};
  const before=JSON.stringify(state),draft=view.current(state,'surface',8,10),html=resourceRelocationDetails(state,'surface',tile,draft);
  assert.deepEqual(draft.choices.map(choice=>choice.kind),['stock','drop']);
  assert.match(html,/<details data-resource-move-panel data-panel-key="resource-move-surface-8-10-0"><summary/);
  assert.doesNotMatch(html,/<details[^>]* open|value="components"|value="fuel"|value="tools"|value="keepsakes"/);
  assert.match(html,/data-simulation-action="resource.relocate"/);assert.match(html,/step="any"/);
  assert.match(html,/4.25 stored · 4.25 available/);assert.match(html,/Food can spoil/);
  assert.equal(JSON.stringify(state),before);
  // Buffers on the wrong building are not public owners; use actual producer,
  // dock and sanitation ownership to inspect their distinct source controls.
  tile.building='dock';
  assert.deepEqual(view.current(state,'surface',8,10).choices.map(choice=>choice.kind),['drop','imports']);
  tile.building='refinery';tile.machine.output={alloy:2};
  let producer=view.current(state,'surface',8,10);producer.source='output';producer.resource='alloy';
  assert.deepEqual(producer.choices.map(choice=>choice.kind),['drop','output']);
  assert.match(resourceRelocationDetails(state,'surface',tile,producer),/data-source="output" data-resource="alloy"/);
  assert.doesNotMatch(resourceRelocationDetails(state,'surface',tile,producer),/value="components"|value="fuel"/);
  tile.building='sanitary';tile.sanitary={output:{waste:.25}};
  producer=view.current(state,'surface',8,10);producer.source='output';producer.resource='waste';
  assert.match(resourceRelocationDetails(state,'surface',tile,producer),/0.25 stored · 0.25 available/);
  const empty=at(state.sites.surface,13,10);delete empty.drop;delete empty.imports;
  assert.equal(resourceRelocationDetails(state,'surface',empty,view.current(state,'surface',13,10)),'');
});

test('resource panel labels source holds and offers empty ground-pile release including discrete resources',()=>{
  const {state,tile,view}=fixture();tile.storage.withdrawalHolds=['alloy'];tile.pileHolds=['alloy','tools'];
  const draft=view.current(state,'surface',8,10),before=JSON.stringify(state),html=resourceRelocationDetails(state,'surface',tile,draft);
  assert.match(html,/4.25 stored · 0 available · Depot supply pickup held/);
  assert.match(html,/data-resource-move-focus="choose" disabled/);
  assert.match(html,/alloy · 0 loose · pickup held/);assert.match(html,/tools · 0 loose · pickup held/);
  assert.equal((html.match(/Release ground-pile hold/g)||[]).length,2);
  assert.match(html,/data-resource="tools" data-enabled="false"/);assert.match(html,/persist when empty/);
  assert.equal(JSON.stringify(state),before);
  draft.source='drop';draft.resource='alloy';assert.match(resourceRelocationDetails(state,'surface',tile,draft),/Ground-pile pickup held/);
});

test('resource source and quantity drafts isolate floors, colonies, sites and replaced physical owners',()=>{
  const {state,tile,view,draft}=fixture();draft.amount='2.375';upperFloor(state);
  assert.equal(view.current(state,'surface',8,10),draft);assert.equal(draft.amount,'2.375');
  const upper=view.current(state,'surface',8,10,1);assert.notEqual(upper.owner,draft.owner);assert.equal(upper.tile.z,1);
  assert.equal(view.current(state,'missing',8,10),null);assert.equal(view.current(state,'surface',8,10,99),null);
  tile.stock={...tile.stock};const replacement=view.current(state,'surface',8,10);
  assert.notEqual(replacement.owner,draft.owner);assert.equal(replacement.amount,'1');
  assert.notEqual(view.current(createGame(203),'surface',8,10).owner,replacement.owner);
});

test('resource forms reject wrong source, owner, site and actual floor while retaining fractional input',()=>{
  const {draft}=fixture(),form=formFor(draft),selection={x:8,y:10,z:0};
  assert.equal(resourceRelocationFormMatches(form,draft,'surface',selection),true);
  for(const bad of [{...selection,z:1},{...selection,x:9},{crew:'crew-1'},null])assert.equal(resourceRelocationFormMatches(form,draft,'surface',bad),false);
  assert.equal(resourceRelocationFormMatches(form,draft,'wreck',selection),false);
  form.dataset.resourceMoveOwner='stale';assert.equal(resourceRelocationFormMatches(form,draft,'surface',selection),false);
  form.dataset.resourceMoveOwner=String(draft.owner);form.dataset.source='input';assert.equal(resourceRelocationFormMatches(form,draft,'surface',selection),false);
  form.elements['resource-move-amount'].value='2.375';assert.equal(readResourceRelocationForm(form,draft),true);assert.equal(draft.amount,'2.375');
  form.elements['resource-move-source'].value='input';assert.equal(readResourceRelocationForm(form,draft,'resource-move-source'),false);assert.equal(readResourceRelocationForm(form,draft),false);
  form.elements['resource-move-source'].value='stock';form.elements['resource-move-resource'].value='water';
  assert.equal(readResourceRelocationForm(form,draft,'resource-move-resource'),true);assert.equal(draft.resource,'water');assert.equal(draft.amount,'1');
});

test('resource picker rejects zero, negative, nonfinite, unavailable and held quantities without changing simulation',()=>{
  const {state,tile,draft,picker}=fixture(),before=JSON.stringify(state);
  for(const amount of ['', '0','-1','NaN','Infinity','4.251']){draft.amount=amount;assert.equal(picker.begin(state,'surface',draft).ok,false,amount);}
  assert.equal(JSON.stringify(state),before);
  draft.amount='2.375';assert.equal(picker.begin(state,'surface',draft).ok,true);picker.stop();
  tile.storage.withdrawalHolds=['alloy'];assert.match(picker.begin(state,'surface',draft).message,/depot/);
  delete tile.storage.withdrawalHolds;tile.drop={alloy:1};tile.pileHolds=['alloy'];
  const loose=createResourceRelocationDrafts().current(state,'surface',8,10);loose.source='drop';loose.resource='alloy';
  assert.match(picker.begin(state,'surface',loose).message,/ground-pile/);
});

test('resource picker dispatches actual source and target floors and retains invalid target retries',()=>{
  const {state,view,picker}=fixture();upperFloor(state);
  const draft=view.current(state,'surface',8,10,1);draft.amount='2.375';const calls=[],before=JSON.stringify(state);
  assert.equal(picker.begin(state,'surface',draft).ok,true);
  const dispatch=(...args)=>{calls.push(args.slice(1));return {ok:calls.length===2};};
  assert.equal(picker.place(state,'surface',{x:1,y:2,z:9},dispatch).ok,false);
  assert.equal(picker.current(state,'surface').amount,2.375);
  assert.equal(picker.place(state,'surface',{x:3,y:4,z:0},dispatch).ok,true);
  assert.deepEqual(calls,[['surface',{x:8,y:10,z:1,kind:'stock'},'alloy',2.375,1,2,9],['surface',{x:8,y:10,z:1,kind:'stock'},'alloy',2.375,3,4,0]]);
  assert.equal(picker.current(state,'surface'),null);assert.equal(JSON.stringify(state),before);
});

test('resource picker rechecks source ownership, availability and holds before map dispatch',()=>{
  const {state,tile,view,draft,picker}=fixture();let calls=0;const dispatch=()=>{calls++;return {ok:true};},target={x:10,y:11,z:0};
  picker.begin(state,'surface',draft);tile.stock={...tile.stock};assert.equal(picker.place(state,'surface',target,dispatch).ok,false);
  picker.begin(state,'surface',view.current(state,'surface',8,10));tile.stock.alloy=.5;assert.equal(picker.place(state,'surface',target,dispatch).ok,false);
  tile.stock.alloy=4;tile.storage.withdrawalHolds=['alloy'];assert.equal(picker.place(state,'surface',target,dispatch).ok,false);assert.equal(calls,0);
});

test('resource picker clears at colony and site boundaries or explicit cancel',()=>{
  const {state,draft,picker}=fixture();assert.equal(picker.begin(state,'wreck',draft).ok,false);
  picker.begin(state,'surface',draft);assert.equal(picker.current(state,'wreck'),null);
  picker.begin(state,'surface',draft);assert.equal(picker.current({...state},'surface'),null);
  picker.begin(state,'surface',draft);picker.stop();assert.equal(picker.current(state,'surface'),null);
});

test('resource panel uses shared player actions for physical reservation and empty hold release',()=>{
  const {state,tile,draft,picker}=fixture(),binding=controlBindings(()=>state);draft.amount='2.375';
  assert.equal(picker.begin(state,'surface',draft).ok,true);const before=JSON.stringify(state);
  assert.equal(picker.place(state,'surface',{x:8,y:10,z:0},binding.orderResourceRelocation).ok,false);assert.equal(JSON.stringify(state),before);
  const result=picker.place(state,'surface',{x:10,y:11,z:0},binding.orderResourceRelocation);
  assert.equal(result.ok,true);const job=state.jobs.find(job=>job.id===result.job);assert.equal(job.relocationResource,'alloy');assert.equal(job.cost.alloy,2.375);assert.equal(tile.stock.alloy,1.875);assert.equal(state.tick,0);
  assert.match(resourceRelocationJobDetails(state,job),/2.375 alloy requested · 2.375 awaiting pickup · 0 carried · 0 staged/);
  assert.equal(binding.setPileHold(state,'surface',10,11,'tools',true,0).ok,true);
  const target=at(state.sites.surface,10,11),view=createResourceRelocationDrafts();assert.match(resourceRelocationDetails(state,'surface',target,view.current(state,'surface',10,11)),/tools · 0 loose · pickup held/);
  assert.equal(binding.setPileHold(state,'surface',10,11,'tools',false,0).ok,true);assert.equal(target.pileHolds,undefined);
});

test('resource inspector guards detached forms, replaced colonies and stale floor captures',()=>{
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8'),start=app.indexOf('function currentResourceRelocationDraft(control) {'),end=app.indexOf('function currentDepotHoldDraft(form)',start);
  const {state,draft,view}=fixture(),form=formFor(draft),inspector={contains:()=>true},deckView={matches:()=>true};
  const context={state,siteId:'surface',selected:{x:8,y:10,z:0},inspectorOwner:state,inspectorView:{},deckView,$:()=>inspector,resourceRelocationDrafts:view,resourceRelocationFormMatches};
  vm.runInNewContext(app.slice(start,end),context);
  assert.equal(context.currentResourceRelocationDraft(form),draft);
  inspector.contains=()=>false;assert.equal(context.currentResourceRelocationDraft(form),null);inspector.contains=()=>true;
  deckView.matches=()=>false;assert.equal(context.currentResourceRelocationDraft(form),null);deckView.matches=()=>true;
  context.inspectorOwner={};assert.equal(context.currentResourceRelocationDraft(form),null);context.inspectorOwner=state;
  context.selected.z=1;assert.equal(context.currentResourceRelocationDraft(form),null);
});

test('resource cancel restores original floor and focus without stealing a newer selection',()=>{
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8'),start=app.indexOf('function cancelResourceRelocationPick() {'),end=app.indexOf('const resourceMoveCancel=',start);
  const state={},pick={state,site:'surface',origin:{x:8,y:10,z:1}},scheduled=[],focused=[],floors=[];let active=pick;
  const context={state,siteId:'surface',resourceRelocationPicker:{current:()=>active,stop:()=>active=null},itemRelocationPicker:{current:()=>null},deckView:{select:z=>floors.push(z)},renderer:{},openDrawer:()=>{},refresh:()=>{},$:()=>({classList:{contains:()=>true}}),restoreResourceMoveFocus:(_node,key)=>focused.push(key),requestAnimationFrame:f=>scheduled.push(f)};
  vm.runInNewContext(app.slice(start,end),context);context.cancelResourceRelocationPick();scheduled.pop()();scheduled.pop()();assert.deepEqual(floors,[1]);assert.deepEqual(focused,['amount','amount']);
  active=pick;context.cancelResourceRelocationPick();context.selected={x:2,y:2,z:1};scheduled.pop()();scheduled.pop()();assert.equal(focused.length,3);
  const panel={open:false},node={dataset:{resourceMoveFocus:'amount'},closest:s=>s==='[data-resource-move-panel]'?panel:panel.open?null:panel,focus:()=>focused.push('focused')},root={querySelectorAll:()=>[node]};
  restoreResourceMoveFocus(root,'amount');assert.equal(panel.open,false);restoreResourceMoveFocus(root,'amount',true);assert.equal(panel.open,true);assert.equal(focused.at(-1),'focused');
});
