import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { productionPowerReserveStatus } from '../src/production-power-reserve.js';
import { storageDetails } from '../src/industry-panels.js';
import { createProductionPowerReserveDrafts, productionPowerReserveControlMatches, readProductionPowerReserveForm, productionPowerReserveDraftValue, productionPowerReserveDetails, restoreProductionPowerReserveFocus } from '../src/production-power-reserve-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const target = {site:'surface',x:13,y:10,z:0};
function fixture() {
  const state = createGame(126), tile = at(state.sites.surface,target.x,target.y), view = createProductionPowerReserveDrafts();
  return {state,tile,view,draft:view.current(state,target.site,target.x,target.y)};
}
const configure = (state,pauseAt=20,resumeAt=60) => executeAction(state,'production.power_reserve',{...target,pauseAt,resumeAt},'player');
function formFor(draft) {
  return {dataset:{powerReserveOwner:String(draft.owner),site:draft.site,x:String(draft.tile.x),y:String(draft.tile.y),z:String(draft.tile.z??0),building:draft.building},elements:{'power-reserve-pause':{value:draft.pauseAt},'power-reserve-resume':{value:draft.resumeAt}}};
}
const details = f => productionPowerReserveDetails(f.state,target.site,target.x,target.y,0,f.view.current(f.state,target.site,target.x,target.y));

test('battery reserve is folded inside the existing workstation inspector and inspecting stays pure',()=>{
  const f=fixture(),before=JSON.stringify(f.state),html=storageDetails(f.tile,f.state,target.site);
  assert.match(html,/<details data-panel-key="production-power-reserve-surface-13-10-0" data-production-power-reserve><summary/);
  assert.doesNotMatch(html,/<details[^>]* open/);assert.match(html,/Battery reserve<\/summary>/);
  assert.match(html,/data-power-reserve-status="unconfigured">Not configured/);
  assert.match(html,/data-simulation-action="production.power_reserve"/);
  assert.match(html,/name="power-reserve-pause"[^>]*step="1" value="20"/);
  assert.match(html,/name="power-reserve-resume"[^>]*step="1" value="60"/);
  assert.doesNotMatch(html,/data-action="production-power-reserve-clear"/);
  assert.match(html,/manual production switch, recipe, order, paid ingredients and work progress are retained/);
  assert.match(html,/Supply deliveries may continue/);assert.match(html,/start of each tick, before charging or discharging/);
  assert.match(html,/Applying thresholds assesses the current charge immediately/);
  assert.equal(Object.hasOwn(f.tile.machine,'productionPowerReserve'),false);assert.equal(JSON.stringify(f.state),before);
});

test('reserve readings show actual circuit banks and saved latch without converting a preview into a decision',()=>{
  const f=fixture();assert.equal(configure(f.state,0,1).ok,true);
  f.tile.machine.productionPowerReserve.holding=true;f.tile.machine.enabled=false;
  const status=productionPowerReserveStatus(f.state,target.site,target.x,target.y);
  assert.equal(status.nextHolding,false);assert.equal(status.holding,true);
  const before=JSON.stringify(f.state),html=details(f);
  assert.match(html,/data-power-reserve-status="holding">Holding · electrical demand and operating work paused/);
  assert.ok(html.includes(`${Number(status.charge.toFixed(2))} / ${Number(status.capacity.toFixed(2))} kJ`));
  assert.ok(html.includes(`${status.connectedBatteries} ${status.connectedBatteries===1?'bank':'banks'}`));
  assert.ok(html.includes(`<dd>${status.circuit}</dd>`));
  assert.match(html,/Pause at or below 0% · resume at or above 1%/);
  assert.match(html,/data-simulation-action="production.power_reserve.clear"/);
  assert.match(html,/charge shown here may differ from that decision/);assert.equal(JSON.stringify(f.state),before);
  f.tile.machine.productionPowerReserve.holding=false;
  assert.match(details(f),/Running · reserve permits work/);
  assert.match(details(f),/ordinary production requirements still apply/);assert.equal(f.tile.machine.enabled,false);
});

test('missing usable banks are explicit and automatic, life-support and empty tiles have no reserve editor',()=>{
  const f=fixture();for(const tile of f.state.sites.surface.tiles)if(tile.building==='battery')tile.hp=0;
  assert.equal(configure(f.state).ok,true);const html=details(f);
  assert.match(html,/0 \/ 0 kJ · 0 banks/);assert.match(html,/No connected usable battery bank/);
  assert.match(html,/data-power-reserve-status="holding"/);assert.match(html,/No connected bank means hold/);
  const life=f.state.sites.surface.tiles.find(tile=>tile.building==='scrubber'),empty=f.state.sites.surface.tiles.find(tile=>!tile.building);
  assert.doesNotMatch(storageDetails(life,f.state,target.site),/data-production-power-reserve/);
  assert.equal(productionPowerReserveDetails(f.state,target.site,empty.x,empty.y),'');
  assert.equal(f.view.current(f.state,'missing',13,10),null);assert.equal(f.view.current(f.state,target.site,13,10,8),null);
  f.tile.building='waterTank';assert.equal(f.view.current(f.state,target.site,13,10),null);
  assert.doesNotMatch(storageDetails(f.tile,f.state,target.site),/data-production-power-reserve/);
});

test('threshold drafts survive charge, latch and external setting refreshes while clean drafts follow settings',()=>{
  const f=fixture(),form=formFor(f.draft),before=JSON.stringify(f.state);
  form.elements['power-reserve-pause'].value='17';form.elements['power-reserve-resume'].value='73';
  assert.equal(readProductionPowerReserveForm(form,f.draft),true);assert.equal(JSON.stringify(f.state),before);
  assert.equal(configure(f.state,10,80).ok,true);f.tile.machine.productionPowerReserve.holding=!f.tile.machine.productionPowerReserve.holding;
  assert.equal(f.view.current(f.state,target.site,13,10),f.draft);assert.equal(f.draft.pauseAt,'17');assert.equal(f.draft.resumeAt,'73');
  assert.match(details(f),/value="17"/);assert.match(details(f),/Unsaved thresholds/);assert.match(details(f),/Pause at or below 10% · resume at or above 80%/);
  f.view.reset(f.state,target.site,13,10);assert.equal(f.draft.pauseAt,'10');assert.equal(f.draft.resumeAt,'80');assert.equal(f.draft.dirty,false);
  assert.equal(configure(f.state,12,88).ok,true);assert.equal(f.view.current(f.state,target.site,13,10).pauseAt,'12');
  assert.equal(executeAction(f.state,'production.power_reserve.clear',target,'player').ok,true);
  assert.equal(f.view.current(f.state,target.site,13,10).pauseAt,'20');assert.equal(f.draft.resumeAt,'60');
});

test('reserve draft ownership changes with the actual world, site, floor, tile, building and machine',()=>{
  const f=fixture(),{state,tile,view,draft}=f;draft.pauseAt='9';draft.dirty=true;
  const site=state.sites.surface;site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(t=>({...structuredClone(t),z:1})));
  const upper=view.current(state,target.site,13,10,1);assert.notEqual(upper.owner,draft.owner);assert.equal(upper.pauseAt,'20');
  tile.machine={...tile.machine};let next=view.current(state,target.site,13,10);assert.notEqual(next.owner,draft.owner);assert.equal(next.dirty,false);
  const owner=next.owner;tile.building='galley';next=view.current(state,target.site,13,10);assert.notEqual(next.owner,owner);
  const prior=next;site.tiles[10*site.size+13]={...tile};next=view.current(state,target.site,13,10);assert.notEqual(next.owner,prior.owner);
  state.sites.surface={...site};const replacement=view.current(state,target.site,13,10);assert.notEqual(replacement.owner,next.owner);
  assert.equal(productionPowerReserveDetails(state,target.site,13,10,0,next),'');
  assert.notEqual(view.current(createGame(126),target.site,13,10).owner,replacement.owner);
});

test('reserve controls reject stale owners and every target coordinate before accepting edits',()=>{
  const f=fixture(),form=formFor(f.draft),selected={x:13,y:10,z:0};
  assert.equal(productionPowerReserveControlMatches(form,f.draft,target.site,selected),true);
  for(const [field,value] of [['powerReserveOwner','old'],['site','wreck'],['x','12'],['y','11'],['z','1'],['building','galley']])
    assert.equal(productionPowerReserveControlMatches({dataset:{...form.dataset,[field]:value}},f.draft,target.site,selected),false,field);
  assert.equal(productionPowerReserveControlMatches(form,f.draft,'wreck',selected),false);
  assert.equal(productionPowerReserveControlMatches(form,f.draft,target.site,{...selected,z:1}),false);
  assert.equal(productionPowerReserveControlMatches(form,f.draft,target.site,{crew:'crew-1'}),false);
  assert.equal(productionPowerReserveControlMatches(form,null,target.site,selected),false);
  f.tile.machine={...f.tile.machine};assert.equal(productionPowerReserveControlMatches(form,f.draft,target.site,selected),false);
  assert.equal(readProductionPowerReserveForm(form,f.draft),false);
});

test('threshold parsing accepts whole ordered percentages and rejects blanks, nonfinite values and invalid bands',()=>{
  const f=fixture(),form=formFor(f.draft),before=JSON.stringify(f.state);
  for(const [pauseAt,resumeAt] of [['','60'],['20',''],['-1','60'],['20','101'],['20','20'],['60','20'],['1.5','60'],['20','60.5'],['NaN','60'],['20','Infinity'],['100','100'],['0','0']]){
    form.elements['power-reserve-pause'].value=pauseAt;form.elements['power-reserve-resume'].value=resumeAt;
    assert.equal(readProductionPowerReserveForm(form,f.draft),true);assert.equal(productionPowerReserveDraftValue(f.draft).ok,false,`${pauseAt}/${resumeAt}`);
  }
  form.elements['power-reserve-pause'].value='0';form.elements['power-reserve-resume'].value='100';readProductionPowerReserveForm(form,f.draft);
  assert.deepEqual(productionPowerReserveDraftValue(f.draft),{ok:true,pauseAt:0,resumeAt:100});
  assert.equal(readProductionPowerReserveForm({elements:{}},f.draft),false);assert.equal(productionPowerReserveDraftValue(null).ok,false);
  assert.equal(JSON.stringify(f.state),before);
});

test('app reserve guard rejects detached controls, stale colony ownership and changed floor or building',()=>{
  const start=app.indexOf('function currentProductionPowerReserveDraft(control) {'),end=app.indexOf('const depotItemFilterDrafts',start),f=fixture(),form=formFor(f.draft);
  const inspector={contains:()=>true},deckView={matches:()=>true},context={state:f.state,siteId:target.site,selected:target,inspectorOwner:f.state,inspectorView:{},deckView,$:()=>inspector,productionPowerReserveDrafts:f.view,productionPowerReserveControlMatches};
  vm.runInNewContext(app.slice(start,end),context);assert.equal(context.currentProductionPowerReserveDraft(form),f.draft);
  inspector.contains=()=>false;assert.equal(context.currentProductionPowerReserveDraft(form),null);inspector.contains=()=>true;
  deckView.matches=()=>false;assert.equal(context.currentProductionPowerReserveDraft(form),null);deckView.matches=()=>true;
  context.inspectorOwner={};assert.equal(context.currentProductionPowerReserveDraft(form),null);context.inspectorOwner=f.state;
  context.siteId='wreck';assert.equal(context.currentProductionPowerReserveDraft(form),null);context.siteId=target.site;
  f.tile.building='galley';assert.equal(context.currentProductionPowerReserveDraft(form),null);
});

test('app reserve submit dispatches one shared player action with explicit upper floor and preserves rejected drafts',()=>{
  const f=fixture(),form=formFor(f.draft),inspector={contains:()=>true},calls=[];let resets=0;
  form.closest=selector=>selector==='[data-production-power-reserve-form]'?form:null;
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentProductionPowerReserveDraft:()=>f.draft,readProductionPowerReserveForm,productionPowerReserveDraftValue,executeAction:(...args)=>{calls.push(args);return {ok:true};},state:f.state,siteId:target.site,selected:{...target,z:1},productionPowerReserveDrafts:{reset:()=>resets++},document:{activeElement:{blur:()=>{}}},result:()=>{},restoreProductionPowerReserveFocus:()=>{},toast:()=>{}};
  const start=app.indexOf("$('inspector').onsubmit ="),end=app.indexOf('  const extractionForm=',start);vm.runInNewContext(app.slice(start,end)+'\n};',context);
  const event={target:form,preventDefault:()=>{},submitter:{disabled:false}};inspector.onsubmit(event);
  assert.equal(calls.length,1);assert.equal(calls[0][0],f.state);assert.equal(calls[0][1],'production.power_reserve');
  assert.deepEqual({...calls[0][2]},{...target,z:1,pauseAt:20,resumeAt:60});assert.equal(calls[0][3],'player');assert.equal(resets,1);
  form.elements['power-reserve-pause'].value='80';inspector.onsubmit(event);assert.equal(calls.length,1);assert.equal(resets,1);assert.equal(f.draft.pauseAt,'80');
  form.elements['power-reserve-pause'].value='20';inspector.onsubmit({...event,submitter:{disabled:true}});assert.equal(calls.length,1);
  context.currentProductionPowerReserveDraft=()=>null;inspector.onsubmit(event);assert.equal(calls.length,1);
});

test('app reserve removal uses the shared clear action and rejects stale or disabled controls',()=>{
  const f=fixture(),button={...formFor(f.draft),disabled:false},inspector={contains:()=>true},calls=[];button.dataset.action='production-power-reserve-clear';button.closest=()=>button;
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentProductionPowerReserveDraft:()=>f.draft,executeAction:(...args)=>{calls.push(args);return {ok:true};},state:f.state,siteId:target.site,selected:{...target,z:1},productionPowerReserveDrafts:{reset:()=>{}},document:{activeElement:{blur:()=>{}}},result:()=>{},restoreProductionPowerReserveFocus:()=>{}};
  const start=app.indexOf("$('inspector').onclick ="),end=app.indexOf("  if(action==='hydrate')",start);vm.runInNewContext(app.slice(start,end)+'\n};',context);
  inspector.onclick({target:button});assert.equal(calls.length,1);assert.equal(calls[0][1],'production.power_reserve.clear');
  assert.deepEqual({...calls[0][2]},{...target,z:1});assert.equal(calls[0][3],'player');
  button.disabled=true;inspector.onclick({target:button});assert.equal(calls.length,1);button.disabled=false;
  context.currentProductionPowerReserveDraft=()=>null;inspector.onclick({target:button});assert.equal(calls.length,1);
});

test('reserve focus stays within the open section, falls back after removal and avoids a space-key pause',()=>{
  let focused=null,closed=false;
  const field=key=>({dataset:{powerReserveFocus:key},disabled:false,closest:()=>closed?{}:null,focus:()=>{focused=key;}}),summary=field('summary'),pause=field('pause'),inspector={querySelectorAll:()=>[summary,pause]};
  restoreProductionPowerReserveFocus(inspector,'pause');assert.equal(focused,'pause');
  focused=null;closed=true;restoreProductionPowerReserveFocus(inspector,'pause');assert.equal(focused,null);
  restoreProductionPowerReserveFocus(inspector,'clear');assert.equal(focused,'summary');
  closed=false;pause.disabled=true;restoreProductionPowerReserveFocus(inspector,'pause');assert.equal(focused,'summary');
  assert.match(app,/restoreProductionPowerReserveFocus\(\$\('inspector'\), powerReserveFocus\)/);
  assert.match(app,/e\.target\.dataset\.powerReserveFocus.*e\.code === 'Space'.*e\.stopPropagation\(\)/);
  assert.match(app,/document\.activeElement\.closest\?\.\('[^']*\[data-production-power-reserve-form\]/);
});
