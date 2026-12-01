import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, serialize, deserialize, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { RESOURCES } from '../src/data.js';
import { storageDetails } from '../src/industry-panels.js';
import { createDepotHoldDrafts, depotHoldDetails, readDepotHoldForm, selectDepotHoldResource, depotHoldDraftValue, depotHoldFormMatches, restoreDepotHoldFocus } from '../src/depot-hold-panels.js';

const owner = {site:'surface',x:8,y:10,z:0};
const apply = (s,resource,enabled) => executeAction(s,'depot.hold',{...owner,resource,enabled},'player');
const fixture = () => { const s=createGame(188),view=createDepotHoldDrafts(),tile=at(s.sites.surface,8,10);return {s,view,tile,draft:view.current(s,'surface',8,10)}; };

test('supply holds are collapsed, withdrawal-scoped and read-only with existing editors preserved',()=>{
  const {s,tile,draft}=fixture(),before=serialize(s),html=storageDetails(tile,s,'surface',null,null,null,null,draft);
  assert.match(html,/<details data-panel-key="depot-holds-surface-8-10-0" data-depot-holds><summary/);
  assert.doesNotMatch(html,/<details[^>]* open/);
  for(const text of ['Supply holds','future colony withdrawals','Deliveries can still arrive','Already paid work, carried supplies and owned items stay usable','wildlife theft or decay','Item sorting','Food sorting','Supply hold resource','No supplies held.'])assert.ok(html.includes(text),text);
  assert.equal((html.match(/data-depot-hold-form/g)||[]).length,1);
  assert.equal((html.match(/data-simulation-action="depot.hold"/g)||[]).length,2);
  const panel=depotHoldDetails(tile,'surface',draft);assert.equal((panel.match(/<button /g)||[]).length,2);
  for(const resource of RESOURCES)assert.ok(panel.includes(`value="${resource}"`));
  assert.equal(Object.hasOwn(tile.storage,'withdrawalHolds'),false);assert.equal(serialize(s),before);
  assert.equal(depotHoldDetails(at(s.sites.surface,13,10),'surface'),'');
});

test('hold status shows actual stored quantities and shared release keeps other resources held',()=>{
  const {s,tile,view}=fixture();tile.stock.alloy=2.375;
  assert.equal(apply(s,'alloy',true).ok,true);assert.equal(apply(s,'air',true).ok,true);
  const draft=view.current(s,'surface',8,10),html=depotHoldDetails(tile,'surface',draft);
  assert.match(html,/Held: Alloy \(2.375\) · Breathing mix \(/);
  assert.match(html,/data-depot-hold-status="alloy">Held here · stored 2.375 alloy/);
  assert.equal(draft.resources.alloy.enabled,true);assert.equal(draft.resources.air.enabled,true);
  assert.deepEqual(depotHoldDraftValue('alloy',draft.resources.alloy),{ok:true,enabled:true});
  assert.equal(apply(s,'alloy',false).ok,true);view.reset(s,'surface',8,10,0,'alloy');
  assert.equal(draft.resources.alloy.enabled,false);assert.equal(draft.resources.air.enabled,true);
  assert.deepEqual(tile.storage.withdrawalHolds,['air']);assert.equal(tile.stock.alloy,2.375);
  assert.match(depotHoldDetails(tile,'surface',draft),/data-depot-hold-status="alloy">Withdrawals allowed · stored 2.375 alloy/);
});

test('hold form remains detached until apply and rejects unknown or malformed choices',()=>{
  const {s,draft}=fixture(),before=serialize(s),form={dataset:{resource:'food'},elements:{'depot-hold':{value:'held'}}};
  draft.resource='food';
  assert.equal(readDepotHoldForm(form,draft),true);assert.deepEqual(depotHoldDraftValue('food',draft.resources.food),{ok:true,enabled:true});
  assert.equal(draft.resources.food.dirty,true);assert.equal(serialize(s),before);
  assert.equal(readDepotHoldForm({...form,dataset:{resource:'unknown'}},draft),false);
  assert.equal(readDepotHoldForm({...form,elements:{'depot-hold':{value:'true'}}},draft),false);
  assert.equal(readDepotHoldForm(form,null),false);assert.equal(depotHoldDraftValue('food',{enabled:'true'}).ok,false);
  assert.equal(depotHoldDraftValue('unknown',{enabled:true}).ok,false);
});

test('hold drafts isolate resources, exact floors, sites and replaced storage or colony owners',()=>{
  const {s,tile,view,draft}=fixture();draft.resources.food.enabled=true;draft.resources.food.dirty=true;
  assert.equal(view.current(s,'surface',8,10),draft);
  assert.equal(apply(s,'air',true).ok,true);view.reset(s,'surface',8,10,0,'air');
  assert.equal(draft.resources.food.enabled,true);assert.equal(draft.resources.food.dirty,true);
  const site=s.sites.surface;site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(t=>({...structuredClone(t),z:1})));
  assert.notEqual(view.current(s,'surface',8,10,1).owner,draft.owner);assert.equal(view.current(s,'wreck',8,10),null);assert.equal(view.current(s,'missing',8,10),null);
  tile.storage=structuredClone(tile.storage);const replaced=view.current(s,'surface',8,10);
  assert.notEqual(replaced.owner,draft.owner);assert.equal(replaced.resources.food.dirty,false);
  assert.notEqual(view.current(createGame(188),'surface',8,10).owner,replaced.owner);
});

test('hold form token and exact resource, site, floor and selection reject stale forms',()=>{
  const {draft}=fixture(),form={dataset:{resource:'food',depotHoldOwner:String(draft.owner),depotSite:'surface',depotX:'8',depotY:'10',depotZ:'0'}};
  draft.resource='food';
  assert.equal(depotHoldFormMatches(form,draft,'surface',owner),true);
  for(const selection of [{...owner,z:1},{...owner,x:9},{crew:'crew-1'},null])assert.equal(depotHoldFormMatches(form,draft,'surface',selection),false);
  assert.equal(depotHoldFormMatches(form,draft,'wreck',owner),false);
  assert.equal(depotHoldFormMatches(form,{...draft,owner:draft.owner+1},'surface',owner),false);
  assert.equal(depotHoldFormMatches({...form,dataset:{...form.dataset,resource:'unknown'}},draft,'surface',owner),false);
  assert.equal(depotHoldFormMatches({...form,dataset:{...form.dataset,resource:'air'}},draft,'surface',owner),false);
});

test('one resource picker preserves independent unfinished choices and rejects stale resource forms',()=>{
  const {s,tile,draft}=fixture(),before=serialize(s);
  const select = (from,to) => ({dataset:{resource:from},elements:{'depot-hold-resource':{value:to}}});
  assert.equal(selectDepotHoldResource(select('alloy','food'),draft),true);
  assert.equal(readDepotHoldForm({dataset:{resource:'food'},elements:{'depot-hold':{value:'held'}}},draft),true);
  assert.equal(selectDepotHoldResource(select('food','air'),draft),true);
  assert.equal(draft.resources.air.dirty,false);assert.equal(draft.resources.food.enabled,true);
  assert.match(depotHoldDetails(tile,'surface',draft),/data-resource="air"/);
  assert.equal(selectDepotHoldResource(select('food','alloy'),draft),false);
  assert.equal(readDepotHoldForm({dataset:{resource:'food'},elements:{'depot-hold':{value:'available'}}},draft),false);
  assert.equal(selectDepotHoldResource(select('air','food'),draft),true);
  assert.match(depotHoldDetails(tile,'surface',draft),/value="held" selected/);
  assert.equal(selectDepotHoldResource(select('food','unknown'),draft),false);assert.equal(serialize(s),before);
});

test('external hold changes refresh clean choices but preserve unfinished drafts',()=>{
  const {s,tile,view,draft}=fixture();assert.equal(apply(s,'food',true).ok,true);
  draft.resource='food';
  assert.equal(view.current(s,'surface',8,10).resources.food.enabled,true);
  draft.resources.food.enabled=false;draft.resources.food.dirty=true;
  assert.equal(view.current(s,'surface',8,10).resources.food.enabled,false);
  const html=depotHoldDetails(tile,'surface',draft);
  assert.match(html,/Unsaved choice/);assert.match(html,/data-depot-hold-status="food">Held here/);
  assert.match(html,/data-depot-hold-focus="food:policy"><option value="available" selected/);
});

test('saved hold policy returns as a fresh applied draft and final release removes optional policy',()=>{
  const {s,view,draft}=fixture();assert.equal(apply(s,'food',true).ok,true);
  const restored=deserialize(serialize(s)),loaded=view.current(restored,'surface',8,10);
  assert.notEqual(loaded.owner,draft.owner);assert.equal(loaded.resources.food.enabled,true);assert.equal(loaded.resources.food.dirty,false);
  assert.equal(apply(restored,'food',false).ok,true);view.reset(restored,'surface',8,10,0,'food');
  assert.equal(Object.hasOwn(at(restored.sites.surface,8,10).storage,'withdrawalHolds'),false);
});

test('app dispatches shared hold and release with owner guards and restores keyboard focus',()=>{
  let focused;restoreDepotHoldFocus({querySelectorAll:()=>[{dataset:{depotHoldFocus:'food:apply'},focus:options=>{focused=options;}}]},'food:apply');assert.deepEqual(focused,{preventScroll:true});
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  assert.match(app,/inspectorOwner !== state/);assert.match(app,/depotHoldFormMatches\(form,draft,siteId,selected\)/);
  assert.match(app,/setDepotHold\(state,siteId,selected.x,selected.y,resource,value.enabled,selected.z \?\? 0\)/);
  assert.match(app,/setDepotHold\(state,siteId,selected.x,selected.y,resource,false,selected.z \?\? 0\)/);
  assert.match(app,/restoreDepotHoldFocus\(\$\('inspector'\), depotHoldFocus\)/);
  assert.match(app,/depotHoldDrafts.current\(state, siteId, t.x, t.y, t.z \?\? 0\)/);
  assert.match(app,/e.target.dataset.depotHoldFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space'\) \{ e.stopPropagation\(\)/);
  assert.match(app,/document\.activeElement\.closest\?\.\('[^']*\[data-depot-hold-form\][^']*'\)/);
});
