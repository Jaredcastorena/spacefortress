import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { DEPOT_RESERVE_RULES } from '../src/depot-reserves.js';
import { storageDetails } from '../src/industry-panels.js';
import { createDepotReserveDrafts, depotReserveFormMatches, readDepotReserveForm, selectDepotReserveResource, depotReserveDraftValue, depotReserveDetails, restoreDepotReserveFocus } from '../src/depot-reserve-panels.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8'),target={site:'surface',x:8,y:10,z:0};
function fixture() {
  const state=createGame(127),tile=at(state.sites.surface,8,10),view=createDepotReserveDrafts();
  return {state,tile,view,draft:view.current(state,target.site,8,10)};
}
const configure=(state,resource,minimum)=>executeAction(state,'depot.reserve',{...target,resource,minimum},'player');
function formFor(draft) {
  return {dataset:{depotReserveOwner:String(draft.owner),site:draft.site,x:String(draft.tile.x),y:String(draft.tile.y),z:String(draft.tile.z??0),resource:draft.resource},elements:{'depot-reserve-resource':{value:draft.resource},'depot-reserve-minimum':{value:draft.resources[draft.resource].minimum}}};
}
const render=f=>depotReserveDetails(f.tile,target.site,f.view.current(f.state,target.site,8,10));

test('minimum reserves are folded in the existing depot inspector and inspection is pure',()=>{
  const f=fixture(),before=JSON.stringify(f.state),html=storageDetails(f.tile,f.state,target.site);
  assert.match(html,/<details data-panel-key="depot-reserves-surface-8-10-0" data-depot-reserves><summary/);
  assert.doesNotMatch(html,/<details[^>]* open/);assert.match(html,/Minimum reserves<\/summary>/);
  assert.match(html,/No minimum reserves configured/);assert.match(html,/Supply holds<\/summary>/);
  assert.match(html,/Item sorting/);assert.match(html,/Food sorting/);assert.match(html,/Delivery limits/);
  assert.equal((html.match(/data-depot-reserve-form/g)||[]).length,1);
  assert.equal((html.match(/data-simulation-action="depot.reserve"/g)||[]).length,2);
  for(const resource of DEPOT_RESERVE_RULES.resources)assert.ok(render(f).includes(`value="${resource}"`),resource);
  assert.equal(Object.hasOwn(f.tile.storage,'withdrawalReserves'),false);assert.equal(JSON.stringify(f.state),before);
  assert.equal(depotReserveDetails(at(f.state.sites.surface,13,10),target.site),'');
});

test('depot readings separate actual stock, applied minimum and surplus with absolute holds retained',()=>{
  const f=fixture();f.tile.stock.alloy=2.375;
  assert.equal(configure(f.state,'alloy',1.25).ok,true);assert.equal(configure(f.state,'ore',4).ok,true);
  let html=render(f);assert.match(html,/Stored 2.375 · applied minimum 1.25 · surplus 1.125/);
  assert.match(html,/<dt>Alloy<\/dt><dd>Stored 2.375 · minimum 1.25 · surplus 1.125/);
  assert.match(html,/<dt>Ore<\/dt><dd>Stored 0 · minimum 4 · surplus 0/);
  assert.equal(executeAction(f.state,'depot.hold',{...target,resource:'alloy',enabled:true},'player').ok,true);
  html=render(f);assert.match(html,/Stored 2.375 · applied minimum 1.25 · surplus 0/);
  assert.equal(configure(f.state,'alloy',0).ok,true);html=render(f);
  assert.match(html,/Stored 2.375 · applied minimum 0 · surplus 0/);assert.equal(f.tile.storage.withdrawalReserves.ore,4);
  assert.deepEqual(f.tile.storage.withdrawalHolds,['alloy']);assert.equal(f.tile.stock.alloy,2.375);
});

test('reserve scope explains routine recovery, claim exclusions, retained custody and physical losses',()=>{
  const f=fixture(),before=JSON.stringify(f.state),html=render(f);
  for(const text of ['including crew meals, water and suit supplies','This does not order refills','before pickup claims and selection filters','not all be available to a particular request','not specific food lots or item IDs','Supply holds still block all withdrawals','Already paid work, delivered inputs and carried supplies keep their owners','can cancel pickups that have not collected','Wildlife, spoilage and destruction can reduce stock below the minimum'])assert.ok(html.includes(text),text);
  assert.equal(JSON.stringify(f.state),before);
});

test('per-resource dirty edits survive selection changes and external updates while clean choices follow settings',()=>{
  const f=fixture(),form=formFor(f.draft),before=JSON.stringify(f.state);
  form.elements['depot-reserve-minimum'].value='7.5';assert.equal(readDepotReserveForm(form,f.draft),true);
  form.elements['depot-reserve-resource'].value='food';assert.equal(selectDepotReserveResource(form,f.draft),true);
  const food=formFor(f.draft);food.elements['depot-reserve-minimum'].value='3';readDepotReserveForm(food,f.draft);
  assert.equal(JSON.stringify(f.state),before);assert.equal(configure(f.state,'alloy',9).ok,true);assert.equal(configure(f.state,'air',2).ok,true);
  assert.equal(f.view.current(f.state,target.site,8,10),f.draft);
  assert.equal(f.draft.resources.alloy.minimum,'7.5');assert.equal(f.draft.resources.food.minimum,'3');assert.equal(f.draft.resources.air.minimum,'2');
  food.elements['depot-reserve-resource'].value='alloy';assert.equal(selectDepotReserveResource(food,f.draft),true);
  const html=render(f);assert.match(html,/value="7.5"/);assert.match(html,/applied minimum 9/);assert.match(html,/Unsaved minimum/);
  f.view.reset(f.state,target.site,8,10,0,'alloy');assert.equal(f.draft.resources.alloy.minimum,'9');assert.equal(f.draft.resources.alloy.dirty,false);
  assert.equal(f.draft.resources.food.minimum,'3');assert.equal(f.draft.resources.food.dirty,true);
  assert.equal(configure(f.state,'alloy',0).ok,true);f.view.current(f.state,target.site,8,10);assert.equal(f.draft.resources.alloy.minimum,'0');
});

test('reserve draft ownership follows actual colony, site, floor, tile and storage identity',()=>{
  const f=fixture(),{state,tile,view,draft}=f;draft.resources.alloy.minimum='9';draft.resources.alloy.dirty=true;
  const site=state.sites.surface;site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(t=>({...structuredClone(t),z:1})));
  const upper=view.current(state,target.site,8,10,1);assert.notEqual(upper.owner,draft.owner);assert.equal(upper.resources.alloy.minimum,'0');
  assert.equal(view.current(state,target.site,8,10,9),null);assert.equal(view.current(state,'missing',8,10),null);
  tile.storage={...tile.storage};let next=view.current(state,target.site,8,10);assert.notEqual(next.owner,draft.owner);assert.equal(next.resources.alloy.dirty,false);
  const previous=next;site.tiles[10*site.size+8]={...tile};next=view.current(state,target.site,8,10);assert.notEqual(next.owner,previous.owner);
  state.sites.surface={...site};const replacement=view.current(state,target.site,8,10);assert.notEqual(replacement.owner,next.owner);
  assert.equal(depotReserveDetails(replacement.tile,target.site,next),'');
  assert.notEqual(view.current(createGame(127),target.site,8,10).owner,replacement.owner);
  replacement.tile.building='refinery';assert.equal(view.current(state,target.site,8,10),null);
});

test('reserve form guards reject stale tokens, wrong resource, coordinates and replaced storage',()=>{
  const f=fixture(),form=formFor(f.draft);assert.equal(depotReserveFormMatches(form,f.draft,target.site,target),true);
  for(const [field,value] of [['depotReserveOwner','old'],['site','wreck'],['x','9'],['y','11'],['z','1'],['resource','food']])
    assert.equal(depotReserveFormMatches({dataset:{...form.dataset,[field]:value}},f.draft,target.site,target),false,field);
  assert.equal(depotReserveFormMatches(form,f.draft,'wreck',target),false);assert.equal(depotReserveFormMatches(form,f.draft,target.site,{...target,z:1}),false);
  assert.equal(depotReserveFormMatches(form,f.draft,target.site,{crew:'crew-1'}),false);assert.equal(depotReserveFormMatches(form,null,target.site,target),false);
  assert.equal(readDepotReserveForm({...form,dataset:{...form.dataset,resource:'food'}},f.draft),false);
  form.elements['depot-reserve-resource'].value='unknown';assert.equal(selectDepotReserveResource(form,f.draft),false);
  f.tile.storage={...f.tile.storage};assert.equal(depotReserveFormMatches(form,f.draft,target.site,target),false);
  assert.equal(readDepotReserveForm(form,f.draft),false);assert.equal(selectDepotReserveResource(form,f.draft),false);
});

test('minimum parsing permits continuous quantities, requires whole items and accepts zero clear',()=>{
  for(const minimum of ['', ' ', '-1','Infinity','NaN',String(DEPOT_RESERVE_RULES.maximum+1)])assert.equal(depotReserveDraftValue('alloy',{minimum}).ok,false,minimum);
  for(const minimum of ['0','0.125',String(DEPOT_RESERVE_RULES.maximum)])assert.deepEqual(depotReserveDraftValue('alloy',{minimum}),{ok:true,minimum:Number(minimum)});
  for(const resource of ['tools','keepsakes']){
    assert.equal(depotReserveDraftValue(resource,{minimum:'1.5'}).ok,false);
    assert.deepEqual(depotReserveDraftValue(resource,{minimum:'2'}),{ok:true,minimum:2});
    assert.deepEqual(depotReserveDraftValue(resource,{minimum:'0'}),{ok:true,minimum:0});
  }
  assert.equal(depotReserveDraftValue('unknown',{minimum:'0'}).ok,false);assert.equal(depotReserveDraftValue('alloy',null).ok,false);
  for(const minimum of [null,undefined,false,[],{}])assert.equal(depotReserveDraftValue('alloy',{minimum}).ok,false);
  const f=fixture(),before=JSON.stringify(f.state);assert.equal(readDepotReserveForm({dataset:{resource:'alloy'},elements:{}},f.draft),false);assert.equal(JSON.stringify(f.state),before);
});

test('selected resource changes the numeric step and retains the applied quantity until submit',()=>{
  const f=fixture();assert.match(render(f),/name="depot-reserve-minimum"[^>]*step="any" value="0"/);
  f.draft.resource='tools';assert.match(render(f),/name="depot-reserve-minimum"[^>]*step="1" value="0"/);
  assert.equal(configure(f.state,'tools',2).ok,true);const form=formFor(f.view.current(f.state,target.site,8,10));form.elements['depot-reserve-minimum'].value='3';readDepotReserveForm(form,f.draft);
  const before=JSON.stringify(f.state),html=render(f);assert.match(html,/step="1" value="3"/);assert.match(html,/applied minimum 2/);assert.equal(JSON.stringify(f.state),before);
  f.draft.resources.tools.minimum='" autofocus="true';assert.doesNotMatch(render(f),/value="" autofocus=/);assert.match(render(f),/&quot; autofocus=&quot;true/);
});

test('app reserve guard rejects detached controls, stale worlds, sites and floor views',()=>{
  const f=fixture(),form=formFor(f.draft),inspector={contains:()=>true},deckView={matches:()=>true};
  const context={state:f.state,siteId:target.site,selected:target,inspectorOwner:f.state,inspectorView:{},deckView,$:()=>inspector,depotReserveDrafts:f.view,depotReserveFormMatches};
  const start=app.indexOf('function currentDepotReserveDraft(form) {'),end=app.indexOf('const resourceRelocationDrafts',start);vm.runInNewContext(app.slice(start,end),context);
  assert.equal(context.currentDepotReserveDraft(form),f.draft);
  inspector.contains=()=>false;assert.equal(context.currentDepotReserveDraft(form),null);inspector.contains=()=>true;
  deckView.matches=()=>false;assert.equal(context.currentDepotReserveDraft(form),null);deckView.matches=()=>true;
  context.inspectorOwner={};assert.equal(context.currentDepotReserveDraft(form),null);context.inspectorOwner=f.state;
  context.siteId='wreck';assert.equal(context.currentDepotReserveDraft(form),null);context.siteId=target.site;
  f.tile.storage={...f.tile.storage};assert.equal(context.currentDepotReserveDraft(form),null);
});

test('app submit dispatches the shared action with a finite resource minimum and explicit installed floor',()=>{
  const f=fixture(),form=formFor(f.draft),inspector={contains:()=>true},calls=[];let resets=0;
  form.closest=selector=>selector==='[data-depot-reserve-form]'?form:null;form.elements['depot-reserve-minimum'].value='2.5';
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentDepotReserveDraft:()=>f.draft,readDepotReserveForm,depotReserveDraftValue,executeAction:(...args)=>{calls.push(args);return {ok:true};},state:f.state,siteId:target.site,selected:{...target,z:1},depotReserveDrafts:{reset:()=>resets++},document:{activeElement:{blur:()=>{}}},result:()=>{},restoreDepotReserveFocus:()=>{},toast:()=>{}};
  const start=app.indexOf("$('inspector').onsubmit ="),end=app.indexOf('  const powerReserveForm =',start);vm.runInNewContext(app.slice(start,end)+'\n};',context);
  const event={target:form,preventDefault:()=>{},submitter:{disabled:false}};inspector.onsubmit(event);
  assert.equal(calls.length,1);assert.equal(calls[0][0],f.state);assert.equal(calls[0][1],'depot.reserve');assert.equal(calls[0][3],'player');
  assert.deepEqual({...calls[0][2]},{...target,z:1,resource:'alloy',minimum:2.5});assert.equal(resets,1);
  form.elements['depot-reserve-minimum'].value='';inspector.onsubmit(event);assert.equal(calls.length,1);assert.equal(resets,1);
  form.elements['depot-reserve-minimum'].value='0';inspector.onsubmit(event);assert.equal(calls.length,2);assert.equal(calls[1][2].minimum,0);
  inspector.onsubmit({...event,submitter:{disabled:true}});assert.equal(calls.length,2);
  context.currentDepotReserveDraft=()=>null;inspector.onsubmit(event);assert.equal(calls.length,2);
});

test('app clear sends minimum zero for only the selected resource and rejects stale or disabled controls',()=>{
  const f=fixture(),form=formFor(f.draft),button={dataset:{action:'depot-reserve-clear'},disabled:false},inspector={contains:()=>true},calls=[],resets=[];
  button.closest=selector=>selector==='[data-action]'?button:selector==='[data-depot-reserve-form]'?form:null;
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentDepotReserveDraft:()=>f.draft,executeAction:(...args)=>{calls.push(args);return {ok:true};},state:f.state,siteId:target.site,selected:{...target,z:1},depotReserveDrafts:{reset:(...args)=>resets.push(args)},document:{activeElement:{blur:()=>{}}},result:()=>{},restoreDepotReserveFocus:()=>{}};
  const start=app.indexOf("$('inspector').onclick ="),end=app.indexOf("  if (action === 'production-power-reserve-clear')",start);vm.runInNewContext(app.slice(start,end)+'\n};',context);
  inspector.onclick({target:button});assert.equal(calls.length,1);assert.equal(calls[0][1],'depot.reserve');assert.equal(calls[0][3],'player');
  assert.deepEqual({...calls[0][2]},{...target,z:1,resource:'alloy',minimum:0});assert.equal(resets[0].at(-1),'alloy');
  button.disabled=true;inspector.onclick({target:button});assert.equal(calls.length,1);button.disabled=false;
  context.currentDepotReserveDraft=()=>null;inspector.onclick({target:button});assert.equal(calls.length,1);
});

test('reserve focus respects folded sections and app refresh preserves active edits and summary Space',()=>{
  let focused=null,closed=false;const field=key=>({dataset:{depotReserveFocus:key},disabled:false,closest:()=>closed?{}:null,focus:()=>{focused=key;}});
  const summary=field('summary'),minimum=field('alloy:minimum'),inspector={querySelectorAll:()=>[summary,minimum]};
  restoreDepotReserveFocus(inspector,'alloy:minimum');assert.equal(focused,'alloy:minimum');
  closed=true;focused=null;restoreDepotReserveFocus(inspector,'alloy:minimum');assert.equal(focused,null);
  restoreDepotReserveFocus(inspector,'food:minimum');assert.equal(focused,'summary');
  closed=false;minimum.disabled=true;restoreDepotReserveFocus(inspector,'alloy:minimum');assert.equal(focused,'summary');
  assert.match(app,/restoreDepotReserveFocus\(\$\('inspector'\), depotReserveFocus\)/);
  assert.match(app,/e\.target\.dataset\.depotReserveFocus.*e\.code === 'Space'.*e\.stopPropagation\(\)/);
  assert.match(app,/document\.activeElement\.closest\?\.\('[^']*\[data-depot-reserve-form\]/);
  assert.match(app,/e\.target\.name === 'depot-reserve-resource' \? selectDepotReserveResource/);
});
