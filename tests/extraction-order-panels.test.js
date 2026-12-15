import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { extractionOrderAt } from '../src/extraction-orders.js';
import { createExtractionOrderDrafts, extractionOrderControlMatches, readExtractionOrderForm, extractionOrderDraftValue, extractionOrderDetails, restoreExtractionOrderFocus } from '../src/extraction-order-panels.js';

function fixture() {
  const state=createGame(106),tile=at(state.sites.surface,4,10),view=createExtractionOrderDrafts();
  tile.building=null;tile.terrain='ore';tile.deposit={resource:'ore',remaining:9};
  return {state,tile,view,draft:view.current(state,'surface',4,10),bindings:controlBindings(()=>state)};
}
function formFor(draft) {
  return {dataset:{extractionOwner:String(draft.owner),site:draft.site,x:String(draft.tile.x),y:String(draft.tile.y),z:String(draft.tile.z??0),extractionSource:draft.sourceKey,extractionOrder:draft.record?.id||''},elements:{'extraction-mode':{value:draft.mode},'extraction-count':{value:draft.count},'extraction-priority':{value:draft.priority}}};
}
function createOrder(f,mode='count',count=2) {
  const r=f.bindings.configureExtractionOrder(f.state,'surface',4,10,mode,mode==='count'?count:undefined,3,0);
  assert.equal(r.ok,true,r.message);return extractionOrderAt(f.state,'surface',4,10);
}

test('repeat extraction panel is collapsed and does not initialize persistent orders while inspecting',()=>{
  const {state,tile,draft,view}=fixture(),before=JSON.stringify(state),html=extractionOrderDetails(state,'surface',tile,draft);
  assert.match(html,/<details data-extraction-order-panel data-panel-key="extraction-order-surface-4-10-0"><summary/);
  assert.doesNotMatch(html,/<details[^>]* open/);assert.match(html,/ore deposit · floor 0 · 3 batches currently available/);
  assert.match(html,/data-simulation-action="extraction.configure"/);assert.match(html,/max="1000" step="1"/);
  assert.match(html,/Future batch priority/);assert.match(html,/Pause or remove stops future scheduling; active work continues/);
  assert.match(html,/later impacts do not extend it/);assert.match(html,/No repeating order/);
  assert.equal(JSON.stringify(state),before);assert.equal(state.extractionOrders,undefined);
  const empty=at(state.sites.surface,8,10);assert.equal(view.current(state,'surface',8,10),null);assert.equal(extractionOrderDetails(state,'surface',empty,null),'');
});

test('repeat extraction drafts isolate actual source, colony, floor and replaced order ownership',()=>{
  const f=fixture(),{state,tile,view,draft}=f;draft.count='7';draft.dirty=true;
  tile.deposit.remaining=6;assert.equal(view.current(state,'surface',4,10),draft);assert.equal(draft.count,'7');
  const site=state.sites.surface;site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(t=>({...structuredClone(t),z:1})));
  assert.notEqual(view.current(state,'surface',4,10,1).owner,draft.owner);assert.equal(view.current(state,'surface',4,10,9),null);assert.equal(view.current(state,'missing',4,10),null);
  tile.deposit={...tile.deposit};let next=view.current(state,'surface',4,10);assert.notEqual(next.owner,draft.owner);assert.equal(next.count,'1');
  const before=next.owner;tile.deposit.remaining=0;next=view.current(state,'surface',4,10);assert.notEqual(next.owner,before);assert.equal(next.sourceKey,'terrain:ore');
  const record=createOrder(f);next=view.current(state,'surface',4,10);const orderOwner=next.owner;
  state.extractionOrders.orders[0]={...record};assert.notEqual(view.current(state,'surface',4,10).owner,orderOwner);
  assert.notEqual(view.current(createGame(106),'surface',4,10)?.owner,next.owner);
});

test('repeat extraction forms reject stale owner, source, order, site and floor controls',()=>{
  const {draft}=fixture(),form=formFor(draft),selected={x:4,y:10,z:0};
  assert.equal(extractionOrderControlMatches(form,draft,'surface',selected),true);
  for(const [field,value] of [['extractionOwner','old'],['site','wreck'],['x','5'],['z','1'],['extractionSource','terrain:rock'],['extractionOrder','extraction-order-99']]){
    const changed={dataset:{...form.dataset,[field]:value}};assert.equal(extractionOrderControlMatches(changed,draft,'surface',selected),false,field);
  }
  assert.equal(extractionOrderControlMatches(form,draft,'wreck',selected),false);assert.equal(extractionOrderControlMatches(form,draft,'surface',{...selected,z:1}),false);
  assert.equal(extractionOrderControlMatches(form,draft,'surface',{crew:'crew-1'}),false);assert.equal(extractionOrderControlMatches(form,null,'surface',selected),false);
});

test('repeat extraction input validates finite whole batches and omits count in exhaust mode',()=>{
  const {draft}=fixture(),form=formFor(draft);
  for(const count of ['', '0','-1','1.5','1001','Infinity','NaN']){
    form.elements['extraction-count'].value=count;assert.equal(readExtractionOrderForm(form,draft),true);assert.equal(extractionOrderDraftValue(draft).ok,false,count);
  }
  form.elements['extraction-count'].value='1000';form.elements['extraction-priority'].value='5';readExtractionOrderForm(form,draft);
  assert.deepEqual(extractionOrderDraftValue(draft),{ok:true,mode:'count',count:1000,priority:5});
  form.elements['extraction-mode'].value='exhaust';form.elements['extraction-count'].value='NaN';readExtractionOrderForm(form,draft);
  assert.deepEqual(extractionOrderDraftValue(draft),{ok:true,mode:'exhaust',count:undefined,priority:5});
  for(const priority of ['0','2','4','6']){form.elements['extraction-priority'].value=priority;readExtractionOrderForm(form,draft);assert.equal(extractionOrderDraftValue(draft).ok,false);}
  form.elements['extraction-mode'].value='forever';assert.equal(readExtractionOrderForm(form,draft),false);assert.equal(readExtractionOrderForm(form,null),false);
});

test('repeat extraction status shows native job ownership and keeps existing work distinct from future priority',()=>{
  const f=fixture(),record=createOrder(f);record.jobId='job-panel-active';
  f.state.jobs.push({id:record.jobId,site:'surface',x:4,y:10,z:0,kind:'mine',building:null,cost:{},sources:[],materials:{},work:7,remaining:5,priority:5,worker:null,blockedReason:null,missingFood:0,foodSpoiled:0});
  const draft=f.view.current(f.state,'surface',4,10),before=JSON.stringify(f.state),html=extractionOrderDetails(f.state,'surface',f.tile,draft);
  assert.match(html,/0 completed · 2 remaining · 2 requested/);assert.match(html,/Active batch: job-panel-active/);
  assert.match(html,/Pause future batches/);assert.match(html,/Count includes the active associated batch/);
  assert.match(html,/Future priority does not change an active batch/);assert.equal(JSON.stringify(f.state),before);
  f.bindings.setExtractionOrderEnabled(f.state,record.id,false);
  assert.equal(f.state.jobs.find(j=>j.id==='job-panel-active').priority,5);
  const paused=extractionOrderDetails(f.state,'surface',f.tile,f.view.current(f.state,'surface',4,10));assert.match(paused,/Resume order/);assert.match(paused,/Active batch: job-panel-active/);
});

test('repeat extraction keeps depleted and changed target status visible and blocks unsafe retargeting',()=>{
  const f=fixture(),record=createOrder(f);record.enabled=false;record.stopReason='depleted';record.remaining=0;record.completed=2;record.requested=2;
  f.tile.deposit.remaining=0;f.tile.terrain='ground';
  let html=extractionOrderDetails(f.state,'surface',f.tile,f.view.current(f.state,'surface',4,10));
  assert.match(html,/No extractable source/);assert.match(html,/2 completed · 0 remaining · 2 requested/);
  assert.match(html,/data-extraction-focus="enable"[^>]* disabled/);assert.match(html,/data-extraction-focus="apply" disabled/);assert.match(html,/Remove repeat order/);
  f.tile.terrain='rock';record.remaining=1;record.requested=3;record.stopReason='source_changed';record.jobId='job-old-source';
  html=extractionOrderDetails(f.state,'surface',f.tile,f.view.current(f.state,'surface',4,10));
  assert.match(html,/rock terrain/);assert.match(html,/Resolve that batch before targeting the new source/);assert.match(html,/data-extraction-focus="apply" disabled/);
});

test('repeat extraction clean drafts follow progress and dirty edits survive refresh until reset',()=>{
  const f=fixture(),record=createOrder(f),draft=f.view.current(f.state,'surface',4,10);
  assert.equal(draft.count,'2');record.remaining=1;record.completed=1;assert.equal(f.view.current(f.state,'surface',4,10).count,'1');
  const form=formFor(draft);form.elements['extraction-count'].value='8';readExtractionOrderForm(form,draft);
  record.priority=5;f.view.current(f.state,'surface',4,10);assert.equal(draft.count,'8');assert.equal(draft.priority,'3');
  f.view.reset(f.state,'surface',4,10);assert.equal(draft.count,'1');assert.equal(draft.priority,'5');assert.equal(draft.dirty,false);
});

test('repeat extraction app guards detached controls, stale colony ownership and floor captures',()=>{
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8'),start=app.indexOf('function currentExtractionOrderDraft(control) {'),end=app.indexOf('const siteFreightDrafts',start);
  const f=fixture(),form=formFor(f.draft),inspector={contains:()=>true},deckView={matches:()=>true};
  const context={state:f.state,siteId:'surface',selected:{x:4,y:10,z:0},inspectorOwner:f.state,inspectorView:{},deckView,$:()=>inspector,extractionOrderDrafts:f.view,extractionOrderControlMatches};
  vm.runInNewContext(app.slice(start,end),context);assert.equal(context.currentExtractionOrderDraft(form),f.draft);
  inspector.contains=()=>false;assert.equal(context.currentExtractionOrderDraft(form),null);inspector.contains=()=>true;
  deckView.matches=()=>false;assert.equal(context.currentExtractionOrderDraft(form),null);deckView.matches=()=>true;
  context.inspectorOwner={};assert.equal(context.currentExtractionOrderDraft(form),null);context.inspectorOwner=f.state;
  f.tile.deposit={...f.tile.deposit};assert.equal(context.currentExtractionOrderDraft(form),null);
});

test('repeat extraction submit uses shared binding argument order with explicit installed floor',()=>{
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8'),start=app.indexOf("$('inspector').onsubmit ="),end=app.indexOf("  const moveForm =",start);
  const f=fixture(),form=formFor(f.draft),inspector={contains:()=>true},calls=[];
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentExtractionOrderDraft:()=>f.draft,readExtractionOrderForm,extractionOrderDraftValue,configureExtractionOrder:(...args)=>{calls.push(args.slice(1));return {ok:true};},state:f.state,siteId:'surface',selected:{x:4,y:10,z:1},extractionOrderDrafts:{reset:()=>{}},document:{activeElement:{blur:()=>{}}},result:()=>{},restoreExtractionOrderFocus:()=>{},toast:()=>{}};
  vm.runInNewContext(app.slice(start,end)+'\n};',context);form.closest=selector=>selector==='[data-extraction-order-form]'?form:null;
  inspector.onsubmit({target:form,preventDefault:()=>{},submitter:{disabled:false}});
  assert.deepEqual(calls,[['surface',4,10,'count',1,3,1]]);
  form.elements['extraction-mode'].value='exhaust';inspector.onsubmit({target:form,preventDefault:()=>{},submitter:{disabled:false}});
  assert.deepEqual(calls[1],['surface',4,10,'exhaust',undefined,3,1]);
  inspector.onsubmit({target:form,preventDefault:()=>{},submitter:{disabled:true}});assert.equal(calls.length,2);
});

test('repeat extraction focus stays within an open panel and leaves disabled fields alone',()=>{
  let closed=true,focused=0;const field={dataset:{extractionFocus:'count'},disabled:false,closest:()=>closed?{}:null,focus:()=>focused++},root={querySelectorAll:()=>[field]};
  restoreExtractionOrderFocus(root,'count');assert.equal(focused,0);closed=false;restoreExtractionOrderFocus(root,'count');assert.equal(focused,1);
  field.disabled=true;restoreExtractionOrderFocus(root,'count');assert.equal(focused,1);restoreExtractionOrderFocus(root,'missing');assert.equal(focused,1);
});
