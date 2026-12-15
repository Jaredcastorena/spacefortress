import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { commissionStairwell } from '../src/vertical.js';
import { controlBindings } from '../src/controls.js';
import { storageDetails } from '../src/industry-panels.js';
import { createConstructionPlanView } from '../src/construction-plan-panels.js';
import { createExtractionOrderDrafts } from '../src/extraction-order-panels.js';
import { itemReclamationDetails, itemReclamationChoices, createItemReclamationDrafts, itemReclamationFormMatches, readItemReclamationForm, restoreItemReclamationFocus } from '../src/item-reclamation-panels.js';

const tool = (id,extra={}) => ({id,maker:'crew-0',kind:'mining_tool',material:'alloy',quality:2,condition:65,created:0,...extra});
const inventory = (...items) => ({tools:items.length,_items:items});
function fixture() {
  const s=createGame(199),t=at(s.sites.surface,12,10),depot=at(s.sites.surface,8,10);
  t.building='toolbench';t.hp=100;initializeStorage(t);depot.stock=inventory(tool('item-1'),tool('item-2',{material:'composite',kind:'engineering_tool'}));s.nextItemId=20;
  const drafts=createItemReclamationDrafts(),draft=drafts.current(s,'surface',12,10,0);
  return {s,t,depot,drafts,draft};
}
const render=f=>storageDetails(f.t,f.s,'surface',null,null,null,null,null,f.draft);
const form=(draft,site='surface',position={x:12,y:10,z:0})=>({dataset:{reclaimOwner:String(draft.owner),reclaimSite:site,reclaimX:String(position.x),reclaimY:String(position.y),reclaimZ:String(position.z)},elements:{'reclaim-item':{value:'item-2',disabled:false}}});
const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const submitSource=app.slice(app.indexOf("$('inspector').onsubmit ="),app.indexOf("$('inspector').onclick ="));
const clickSource=app.slice(app.indexOf("$('inspector').onclick ="),app.indexOf("  if (action === 'item-hold')"))+'};';
const guardSource=app.slice(app.indexOf('function currentItemReclamationDraft('),app.indexOf('const siteFreightDrafts'));

test('hidden workshop selection lists actual exact identities and metadata without reserving or mutating',()=>{
  const f=fixture(),before=JSON.stringify(f.s),html=render(f);
  assert.match(html,/<details [^>]*data-item-reclamation>/);assert.doesNotMatch(html,/<details [^>]*data-item-reclamation[^>]*open/);
  assert.match(html,/item-2 · Composite engineering kit · quality 2\/4 · condition 65.0% · depot 8\/10 · floor 0/);
  assert.match(html,/Permanently destroys the chosen tool in one staffed batch/);assert.match(html,/without reserving it/);
  assert.match(html,/Changing the future recipe or quantity replaces this exact selection/);
  assert.equal((html.match(/data-item-reclamation-form/g)||[]).length,1);assert.equal(JSON.stringify(f.s),before);
  assert.equal(itemReclamationDetails(f.s,'surface',f.depot),'');
});

test('choices include public ground, output, imports and own input; exclude private and foreign owners',()=>{
  const f=fixture();f.t.machine.input=inventory(tool('item-3',{withdrawalHold:true}));f.t.machine.output=inventory(tool('item-4'));
  at(f.s.sites.surface,9,10).drop=inventory(tool('item-5'));
  const dock=at(f.s.sites.surface,11,10);dock.building='dock';dock.imports=inventory(tool('item-6'));
  const other=at(f.s.sites.surface,13,10);other.building='toolbench';other.hp=100;initializeStorage(other);other.machine.input=inventory(tool('item-7'));
  f.s.crew[0].carry=inventory(tool('item-8'));Object.values(f.s.sites).find(site=>site.id!=='surface').tiles[0].drop=inventory(tool('item-9'));
  const choices=itemReclamationChoices(f.s,'surface',f.t);
  assert.deepEqual(choices.map(c=>c.item.id).sort(),['item-1','item-2','item-3','item-4','item-5','item-6']);
  assert.equal(choices.find(c=>c.item.id==='item-3').reason,null);
  assert.deepEqual(choices.filter(c=>c.waiting).map(c=>c.item.id).sort(),['item-4','item-5']);
  assert.match(render(f),/ordinary delivery to a depot first/);
});

test('held and claimed public tools remain visible with disabled choices and actionable reasons',()=>{
  const f=fixture();f.depot.stock._items[0].withdrawalHold=true;
  f.s.crew[0].intent={type:'equipTool',source:'stock',item:'item-2',target:{x:8,y:10,z:0}};
  let html=render(f);assert.match(html,/value="item-1" disabled>[^<]*pickup hold/);assert.match(html,/value="item-2" disabled>[^<]*Already claimed for pickup/);
  delete f.depot.stock._items[0].withdrawalHold;f.depot.storage.withdrawalHolds=['tools'];
  assert.match(render(f),/Release this depot’s supply hold first/);
  f.depot.storage.withdrawalHolds=[];const other=at(f.s.sites.surface,13,10);other.building='toolbench';other.hp=100;initializeStorage(other);other.machine.reclaimItem='item-1';
  assert.match(render(f),/Selected for reclamation at another workshop/);
});

test('pending target states and committed batch show actual identity and bounded cancellation',()=>{
  const f=fixture(),bindings=controlBindings(()=>f.s);assert.equal(bindings.orderItemReclamation(f.s,'item-2','surface',12,10,0).ok,true);
  let html=render(f);assert.match(html,/data-reclamation-status="waiting"/);assert.match(html,/Cancel selected reclamation/);assert.match(html,/<strong>item-2<\/strong>/);assert.match(html,/depot 8\/10/);assert.doesNotMatch(html,/tile:surface:/);
  f.depot.stock=inventory(tool('item-1'));f.t.machine.input=inventory(tool('item-2',{material:'composite'}));
  assert.match(render(f),/data-reclamation-status="input"/);
  f.t.machine.input={};assert.match(render(f),/data-reclamation-status="unavailable"/);
  delete f.t.machine.reclaimItem;f.t.machine.batch=inventory(tool('item-2',{material:'composite'}));f.t.machine.batchRecipeId='reclaim_composite_tool';f.t.machine.progress=1;
  html=render(f);assert.match(html,/data-reclamation-status="committed"/);assert.match(html,/This batch cannot be undone/);assert.doesNotMatch(html,/Cancel selected reclamation/);
  assert.match(html,/name="reclaim-item"[^>]* disabled/);assert.match(html,/data-reclaim-focus="apply" disabled/);
});

test('draft selections survive refresh and are scoped to state, actual machine and explicit floor',()=>{
  const f=fixture(),oldForm=form(f.draft);assert.equal(readItemReclamationForm(oldForm,f.draft),true);
  assert.equal(f.drafts.current(f.s,'surface',12,10,0).item,'item-2');assert.equal(itemReclamationFormMatches(oldForm,f.draft,'surface',{x:12,y:10,z:0}),true);
  for(const [site,p] of [['other',{x:12,y:10,z:0}],['surface',{x:12,y:10,z:1}],['surface',{x:13,y:10,z:0}],['surface',{crew:'crew-0'}]])assert.equal(itemReclamationFormMatches(oldForm,f.draft,site,p),false);
  assert.equal(readItemReclamationForm({...oldForm,elements:{'reclaim-item':{value:'item-2',disabled:true}}},f.draft),false);
  f.t.machine={...f.t.machine};assert.equal(itemReclamationFormMatches(oldForm,f.drafts.current(f.s,'surface',12,10,0),'surface',{x:12,y:10,z:0}),false);
  const replacement=structuredClone(f.s);assert.notEqual(f.drafts.current(replacement,'surface',12,10,0).owner,f.draft.owner);
  assert.match(app,/activeElement\.closest\?\.\('[^']*\[data-item-reclamation-form\]/);assert.match(app,/openPanels\.get\(details\.dataset\.panelKey\)/);
});

test('inspector shares exact selection and cancel actions on an installed upper floor without ticks',()=>{
  const f=fixture();assert.equal(commissionStairwell(f.s,f.s.sites.surface,{id:'ui-stair',x:10,y:11,z:0,cost:{},worker:null}).ok,true);
  const t=at(f.s.sites.surface,12,10,1);t.building='toolbench';t.hp=100;initializeStorage(t);
  const selected={x:12,y:10,z:1},draft=f.drafts.current(f.s,'surface',12,10,1),target=form(draft,'surface',selected),inspector={contains:()=>true},calls=[],results=[];
  const bindings=controlBindings(()=>f.s),context={createConstructionPlanView,createExtractionOrderDrafts,$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},inspectorOwner:f.s,state:f.s,siteId:'surface',selected,itemReclamationDrafts:f.drafts,itemReclamationFormMatches,readItemReclamationForm,document:{activeElement:{blur(){}}},restoreItemReclamationFocus(){},result:r=>results.push(r),orderItemReclamation:(...args)=>{calls.push(['select',...args.slice(1)]);return bindings.orderItemReclamation(...args);},cancelItemReclamation:(...args)=>{calls.push(['cancel',...args.slice(1)]);return bindings.cancelItemReclamation(...args);}};
  vm.runInNewContext(guardSource+submitSource+clickSource,context);
  inspector.onsubmit({target:{closest:s=>s==='[data-item-reclamation-form]'?target:null},preventDefault(){},submitter:{disabled:false}});
  assert.equal(t.machine.reclaimItem,'item-2');assert.equal(t.machine.order.remaining,1);
  const button={dataset:{action:'item-reclaim-cancel'},closest:()=>target};inspector.onclick({target:{closest:()=>button}});
  assert.deepEqual(calls,[['select','item-2','surface',12,10,1],['cancel','surface',12,10,1]]);assert.ok(results.every(r=>r.ok));assert.equal(t.machine.reclaimItem,undefined);assert.equal(t.machine.order.remaining,0);assert.equal(f.s.tick,0);
});

test('inspector ignores detached, disabled, stale state, site and floor submissions',()=>{
  const f=fixture(),inspector={contains:()=>true},deckView={matches:()=>true},target=form(f.draft),calls=[];
  const context={createConstructionPlanView,createExtractionOrderDrafts,$:()=>inspector,deckView,inspectorView:{},inspectorOwner:f.s,state:f.s,siteId:'surface',selected:{x:12,y:10,z:0},itemReclamationDrafts:f.drafts,itemReclamationFormMatches,readItemReclamationForm,orderItemReclamation:(...args)=>{calls.push(args);return {ok:false};},document:{activeElement:{blur(){}}},restoreItemReclamationFocus(){},result(){}};
  vm.createContext(context);vm.runInContext(guardSource+submitSource,context);
  const submit=(disabled=false)=>inspector.onsubmit({target:{closest:s=>s==='[data-item-reclamation-form]'?target:null},submitter:{disabled},preventDefault(){}});
  submit(true);inspector.contains=()=>false;submit();inspector.contains=()=>true;deckView.matches=()=>false;submit();deckView.matches=()=>true;
  context.inspectorOwner={};submit();context.inspectorOwner=f.s;context.siteId='other';submit();context.siteId='surface';context.selected.z=1;submit();context.selected.z=0;
  assert.equal(calls.length,0);submit();assert.equal(calls.length,1);
});

test('choice text is escaped and focus restores only visible enabled controls',()=>{
  const f=fixture();f.depot.stock._items[0].id='item-1"><img src=x>';
  const html=render(f);assert.doesNotMatch(html,/<img/);assert.match(html,/item-1&quot;&gt;&lt;img src=x&gt;/);
  let focused=0;const field={dataset:{reclaimFocus:'item'},disabled:false,closest:()=>false,focus:()=>focused++},inspector={querySelectorAll:()=>[field]};
  restoreItemReclamationFocus(inspector,'item');field.disabled=true;restoreItemReclamationFocus(inspector,'item');field.disabled=false;field.closest=()=>true;restoreItemReclamationFocus(inspector,'item');assert.equal(focused,1);
});
