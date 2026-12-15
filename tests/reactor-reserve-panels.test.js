import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { initializeElectrical } from '../src/power.js';
import { reactorDetails } from '../src/reactor-panels.js';
import { reactorReserveStatus } from '../src/reactor-reserve.js';
import { createReactorReserveDrafts, reactorReserveControlMatches, readReactorReserveForm, reactorReserveDraftValue, reactorReserveDetails, restoreReactorReserveFocus } from '../src/reactor-reserve-panels.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const target={site:'surface',x:12,y:11,z:0};
const fingerprint=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
function fixture() {
  const state=createGame(130),site=state.sites.surface,tile=at(site,target.x,target.y);
  tile.building='reactor';tile.hp=100;initializeStorage(tile);initializeElectrical(tile);
  for(let y=7;y<=11;y++)at(site,12,y).cable={enabled:true,hp:100};
  const bank=at(site,13,7);bank.charge=30;bank.cable={enabled:true,hp:100};
  const view=createReactorReserveDrafts(),draft=view.current(state,target.site,target.x,target.y);
  return {state,site,tile,bank,view,draft};
}
function formFor(draft) {
  return {dataset:{reactorReserveOwner:String(draft.owner),site:draft.site,x:String(draft.tile.x),y:String(draft.tile.y),z:String(draft.tile.z??0),building:'reactor'},elements:{enabled:{checked:draft.enabled},startAt:{value:draft.startAt},stopAt:{value:draft.stopAt}}};
}
const details=f=>reactorReserveDetails(f.state,f.site,f.tile,f.view.current(f.state,target.site,target.x,target.y));

test('automatic reserve stays folded inside the reactor inspector and legacy callers retain manual controls',()=>{
  const f=fixture(),before=fingerprint(f.state),html=reactorDetails(f.site,f.tile,f.state,f.draft);
  assert.match(html,/<details data-panel-key="reactor-reserve-surface-12-11-0" data-reactor-reserve><summary/);
  assert.doesNotMatch(html,/<details[^>]*\bopen(?:\s|>)/);
  assert.match(html,/Not configured · manual reactor control/);
  assert.match(html,/data-reactor-reserve-form data-simulation-action="reactor.reserve"/);
  assert.match(html,/name="enabled"[^>]*type="checkbox"/);
  assert.doesNotMatch(html,/name="enabled"[^>]*checked/);
  assert.match(html,/name="startAt"[^>]*min="0"[^>]*max="99"[^>]*step="1"[^>]*value="25"/);
  assert.match(html,/name="stopAt"[^>]*min="1"[^>]*max="100"[^>]*step="1"[^>]*value="75"/);
  for(const manual of ['data-reactor-form','data-action="reactor-toggle"','data-action="reactor-reset"'])assert.ok(html.includes(manual));
  assert.match(html,/Power requested does not guarantee generation/);
  assert.match(html,/Supply deliveries may continue/);
  assert.match(html,/without changing manual controls or clearing an overheat trip/);
  assert.doesNotMatch(reactorDetails(f.site,f.tile),/data-reactor-reserve/);
  assert.equal(Object.hasOwn(f.tile,'reactorReserve'),false);assert.equal(fingerprint(f.state),before);
});

test('reserve readings distinguish committed demand from the pure next assessment and preserve safety controls',()=>{
  const f=fixture();f.tile.reactorReserve={schema:1,startAt:25,stopAt:75,running:false};f.tile.machine.enabled=false;f.tile.reactor.tripped=true;
  const status=reactorReserveStatus(f.state,target.site,target.x,target.y),before=fingerprint(f.state),html=reactorDetails(f.site,f.tile,f.state);
  assert.equal(status.capacity,120);assert.equal(status.charge,30);assert.equal(status.nextRunning,true);
  assert.match(html,/Connected battery charge<\/dt><dd>30 \/ 120 kJ · 25% · 1 bank/);
  assert.match(html,/Committed automatic demand<\/dt><dd>Holding/);
  assert.match(html,/Next automatic demand<\/dt><dd>Power requested/);
  assert.match(html,/Start at or below 25% · stop at or above 75%/);
  assert.match(html,/name="enabled"[^>]*checked/);
  assert.match(html,/Tripped — manual reset required/);assert.match(html,/>Enable reactor<\/button>/);
  assert.equal(fingerprint(f.state),before);
});

test('a broken or isolated battery is explained as an automatic hold without changing the saved demand',()=>{
  const f=fixture();f.tile.reactorReserve={schema:1,startAt:25,stopAt:75,running:true};f.bank.hp=0;
  const before=fingerprint(f.state),html=details(f);
  assert.match(html,/Connected battery charge<\/dt><dd>0 \/ 0 kJ · 0 banks/);
  assert.match(html,/Committed automatic demand<\/dt><dd>Power requested/);
  assert.match(html,/Next automatic demand<\/dt><dd>Holding/);
  assert.match(html,/No connected usable battery bank. An enabled reserve holds the reactor until a bank is connected/);
  assert.equal(fingerprint(f.state),before);
  assert.equal(reactorReserveDetails(f.state,f.site,f.bank),'');
  assert.equal(reactorReserveDetails(f.state,{...f.site},f.tile),'');
});

test('reserve drafts retain unsaved edits, escape field values and reset only for changed ownership or an applied policy',()=>{
  const f=fixture(),form=formFor(f.draft),before=fingerprint(f.state);
  form.elements.enabled.checked=true;form.elements.startAt.value='17';form.elements.stopAt.value='83';
  assert.equal(readReactorReserveForm(form,f.draft),true);assert.equal(f.view.current(f.state,target.site,target.x,target.y),f.draft);
  assert.match(details(f),/Unsaved reserve settings/);assert.equal(f.draft.startAt,'17');assert.equal(fingerprint(f.state),before);
  f.draft.startAt='"><img src=x>';assert.match(details(f),/value="&quot;&gt;&lt;img src=x&gt;"/);assert.doesNotMatch(details(f),/<img/);
  f.tile.reactorReserve={schema:1,startAt:30,stopAt:80,running:true};
  f.view.reset(f.state,target.site,target.x,target.y);assert.equal(f.draft.enabled,true);assert.equal(f.draft.startAt,'30');assert.equal(f.draft.stopAt,'80');assert.equal(f.draft.dirty,false);
  f.tile.reactorReserve.running=false;assert.equal(f.view.current(f.state,target.site,target.x,target.y),f.draft);
  delete f.tile.reactorReserve;f.view.current(f.state,target.site,target.x,target.y);assert.equal(f.draft.enabled,false);assert.equal(f.draft.startAt,'25');
  f.tile.reactor={...f.tile.reactor};assert.notEqual(f.view.current(f.state,target.site,target.x,target.y).owner,f.draft.owner);
  assert.equal(readReactorReserveForm(form,f.draft),false);
});

test('reserve controls reject stale ownership, different floors and invalid ordered integer thresholds',()=>{
  const f=fixture(),form=formFor(f.draft),before=fingerprint(f.state);
  assert.equal(reactorReserveControlMatches(form,f.draft,target.site,target),true);
  for(const [field,value] of [['reactorReserveOwner','old'],['site','wreck'],['x','13'],['y','10'],['z','1'],['building','radiator']])
    assert.equal(reactorReserveControlMatches({dataset:{...form.dataset,[field]:value}},f.draft,target.site,target),false,field);
  assert.equal(reactorReserveControlMatches(form,f.draft,target.site,{...target,z:1}),false);
  assert.equal(reactorReserveControlMatches(form,f.draft,target.site,{crew:'crew-1'}),false);
  for(const [startAt,stopAt] of [['','75'],['25',''],['-1','75'],['25','101'],['25','25'],['75','25'],['1.5','75'],['25','75.5'],['NaN','75'],['25','Infinity']]) {
    form.elements.startAt.value=startAt;form.elements.stopAt.value=stopAt;
    assert.equal(readReactorReserveForm(form,f.draft),true);assert.equal(reactorReserveDraftValue(f.draft).ok,false,`${startAt}/${stopAt}`);
  }
  form.elements.startAt.value='0';form.elements.stopAt.value='100';
  for(const enabled of [true,false]) {
    form.elements.enabled.checked=enabled;readReactorReserveForm(form,f.draft);
    assert.deepEqual(reactorReserveDraftValue(f.draft),{ok:true,enabled,startAt:0,stopAt:100});
  }
  assert.equal(readReactorReserveForm({elements:{}},f.draft),false);assert.equal(reactorReserveDraftValue(null).ok,false);
  assert.equal(fingerprint(f.state),before);
});

test('app reserve guard rejects detached forms, stale colony ownership, changed views and replaced reactors',()=>{
  const f=fixture(),form=formFor(f.draft),inspector={contains:()=>true},deckView={matches:()=>true};
  const context={state:f.state,siteId:target.site,selected:target,inspectorOwner:f.state,inspectorView:{},deckView,$:()=>inspector,reactorReserveDrafts:f.view,reactorReserveControlMatches};
  const start=app.indexOf('function currentReactorReserveDraft(control) {'),end=app.indexOf('const crewShiftView',start);
  vm.runInNewContext(app.slice(start,end),context);assert.equal(context.currentReactorReserveDraft(form),f.draft);
  inspector.contains=()=>false;assert.equal(context.currentReactorReserveDraft(form),null);inspector.contains=()=>true;
  deckView.matches=()=>false;assert.equal(context.currentReactorReserveDraft(form),null);deckView.matches=()=>true;
  context.inspectorOwner={};assert.equal(context.currentReactorReserveDraft(form),null);context.inspectorOwner=f.state;
  context.selected={...target,z:1};assert.equal(context.currentReactorReserveDraft(form),null);context.selected=target;
  f.tile.reactor={...f.tile.reactor};assert.equal(context.currentReactorReserveDraft(form),null);
});

test('app reserve submit sends one shared player action with explicit floor and preserves a rejected draft',()=>{
  const f=fixture(),form=formFor(f.draft),inspector={contains:()=>true},calls=[];let resets=0,reject=false;
  form.elements.enabled.checked=true;form.closest=selector=>selector==='[data-reactor-reserve-form]'?form:null;
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentReactorReserveDraft:()=>f.draft,readReactorReserveForm,reactorReserveDraftValue,executeAction:(...args)=>{calls.push(args);return {ok:!reject};},state:f.state,siteId:target.site,selected:{...target,z:2},reactorReserveDrafts:{reset:()=>resets++},document:{activeElement:{blur(){}}},result(){},restoreReactorReserveFocus(){},toast(){}};
  const start=app.indexOf("$('inspector').onsubmit ="),end=app.indexOf("  const reserveForm =",start);
  vm.runInNewContext(app.slice(start,end)+'\n};',context);
  const event={target:form,preventDefault(){},submitter:{disabled:false}};inspector.onsubmit(event);
  assert.equal(calls.length,1);assert.equal(calls[0][0],f.state);assert.equal(calls[0][1],'reactor.reserve');
  assert.deepEqual({...calls[0][2]},{...target,z:2,enabled:true,startAt:25,stopAt:75});assert.equal(calls[0][3],'player');assert.equal(resets,1);
  form.elements.enabled.checked=false;reject=true;inspector.onsubmit(event);assert.equal(calls.length,2);assert.equal(calls[1][2].enabled,false);assert.equal(resets,1);assert.equal(f.draft.dirty,true);
  form.elements.startAt.value='80';inspector.onsubmit(event);assert.equal(calls.length,2);assert.equal(f.draft.startAt,'80');
  form.elements.startAt.value='25';inspector.onsubmit({...event,submitter:{disabled:true}});assert.equal(calls.length,2);
  context.currentReactorReserveDraft=()=>null;inspector.onsubmit(event);assert.equal(calls.length,2);
});

test('reserve keyboard focus and inspector refresh preserve the hidden form editing path',()=>{
  const focused=[],summary={dataset:{reactorReserveFocus:'summary'},focus:()=>focused.push('summary')},apply={dataset:{reactorReserveFocus:'apply'},closest:()=>null,focus:()=>focused.push('apply')};
  const inspector={querySelectorAll:()=>[summary,apply]};restoreReactorReserveFocus(inspector,'apply');assert.deepEqual(focused,['apply']);
  apply.closest=()=>({});restoreReactorReserveFocus(inspector,'apply');assert.deepEqual(focused,['apply']);
  apply.disabled=true;restoreReactorReserveFocus(inspector,'apply');assert.deepEqual(focused,['apply','summary']);
  assert.match(app,/document\.activeElement\.closest\?\.\('[^']*\[data-reactor-reserve-form\]/);
  assert.match(app,/reactorReserveFocus && e\.target\.tagName === 'SUMMARY' && e\.code === 'Space'/);
  assert.match(app,/reactorDetails\(state\.sites\[siteId\],t,state,reactorReserveDrafts\.current/);
});
