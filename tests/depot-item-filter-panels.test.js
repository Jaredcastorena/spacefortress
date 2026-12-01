import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, serialize, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { storageDetails } from '../src/industry-panels.js';
import { createDepotItemFilterDrafts, depotItemFilterDetails, readDepotItemFilterForm, depotItemFilterDraftValue, depotItemFilterFormMatches, restoreDepotItemFilterFocus } from '../src/depot-item-filter-panels.js';
import { DEFAULT_DEPOT_ITEM_FILTERS } from '../src/depot-item-filters.js';

const owner = {site:'surface',x:8,y:10,z:0};
const apply = (s,resource,filter) => executeAction(s,'depot.item_filter',{...owner,resource,filter},'player');
const fixture = () => { const s=createGame(188),view=createDepotItemFilterDrafts(),tile=at(s.sites.surface,8,10);return {s,view,tile,draft:view.current(s,'surface',8,10)}; };

test('depot item sorting is collapsed, delivery-scoped, unrestricted and read-only by default',()=>{
  const {s,tile,draft}=fixture(),before=serialize(s),html=storageDetails(tile,s,'surface',null,null,draft);
  assert.match(html,/<details data-panel-key="depot-item-filters-surface-8-10-0" data-depot-item-filters><summary/);
  assert.doesNotMatch(html,/<details[^>]* open/);
  for(const text of ['Item sorting','storage deliveries','Rejected existing stock remains usable and can move elsewhere','Minimum condition (% remaining)','Condition measures wear','Any item properties.','Clear tools rule','Clear keepsakes rule'])assert.ok(html.includes(text),text);
  assert.equal((html.match(/data-depot-item-filter-form/g)||[]).length,2);
  assert.equal((html.match(/data-simulation-action="depot.item_filter"/g)||[]).length,4);
  assert.equal(Object.hasOwn(tile.storage,'itemFilters'),false);assert.equal(serialize(s),before);
  assert.equal(depotItemFilterDetails(at(s.sites.surface,13,10),'surface'),'');
});

test('Any and empty Selected stay distinct and ranges represent applied properties',()=>{
  const {s,tile,view}=fixture(),rule={...DEFAULT_DEPOT_ITEM_FILTERS.tools,kinds:[],materials:['composite'],minQuality:2,maxQuality:3,minCondition:20.5,maxCondition:90};
  assert.equal(apply(s,'tools',rule).ok,true);
  const draft=view.current(s,'surface',8,10),html=depotItemFilterDetails(tile,'surface',draft);
  assert.match(html,/None selected: no matching deliveries/);assert.match(html,/value="selected" selected/);
  assert.match(html,/<option value="composite" selected>/);assert.match(html,/name="minCondition"[^>]*value="20.5"/);
  assert.deepEqual(depotItemFilterDraftValue('tools',draft.tools),{ok:true,filter:rule});
  assert.equal(apply(s,'tools',null).ok,true);view.reset(s,'surface',8,10,0,'tools');
  assert.equal(view.current(s,'surface',8,10).tools.rule.kinds,null);
});

test('form input stays a detached draft and invalid, blank or reversed ranges cannot apply',()=>{
  const {s,draft}=fixture(),before=serialize(s),form={dataset:{resource:'tools'},elements:{
    'kinds-mode':{value:'selected'},kinds:{selectedOptions:[]},'materials-mode':{value:'any'},materials:{selectedOptions:[{value:'alloy'}]},
    minQuality:{value:'2'},maxQuality:{value:'4'},minCondition:{value:'10.25'},maxCondition:{value:'99'}
  }};
  assert.equal(readDepotItemFilterForm(form,draft),true);assert.equal(draft.tools.dirty,true);
  assert.deepEqual(depotItemFilterDraftValue('tools',draft.tools).filter,{kinds:[],materials:null,minQuality:2,maxQuality:4,minCondition:10.25,maxCondition:99});
  assert.equal(serialize(s),before);
  for(const [key,value] of [['minQuality',''],['minQuality','2.5'],['minQuality','5'],['minCondition','Infinity'],['maxCondition','1']]){
    const invalid=structuredClone(draft.tools);invalid.rule[key]=value;assert.equal(depotItemFilterDraftValue('tools',invalid).ok,false,`${key}:${value}`);
  }
  assert.equal(readDepotItemFilterForm(form,null),false);
});

test('drafts isolate resources, depots, floors, site and replaced colony or storage owners',()=>{
  const {s,tile,view,draft}=fixture();draft.tools.rule.kinds=[];draft.tools.dirty=true;
  assert.equal(view.current(s,'surface',8,10),draft);
  assert.equal(apply(s,'keepsakes',{...DEFAULT_DEPOT_ITEM_FILTERS.keepsakes,styles:[]}).ok,true);
  view.reset(s,'surface',8,10,0,'keepsakes');assert.deepEqual(draft.tools.rule.kinds,[]);assert.deepEqual(draft.keepsakes.rule.styles,[]);
  const site=s.sites.surface;site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(t=>({...structuredClone(t),z:1})));
  assert.notEqual(view.current(s,'surface',8,10,1),draft);assert.equal(view.current(s,'wreck',8,10),null);
  tile.storage=structuredClone(tile.storage);const replaced=view.current(s,'surface',8,10);assert.notEqual(replaced.owner,draft.owner);assert.equal(replaced.tools.dirty,false);
  assert.notEqual(view.current(createGame(188),'surface',8,10).owner,replaced.owner);
});

test('form owner token and exact current site and floor reject stale forms',()=>{
  const {draft}=fixture(),form={dataset:{depotFilterOwner:String(draft.owner),depotSite:'surface',depotX:'8',depotY:'10',depotZ:'0'}};
  assert.equal(depotItemFilterFormMatches(form,draft,'surface',owner),true);
  for(const selection of [{...owner,z:1},{...owner,x:9},{crew:'crew-1'},null])assert.equal(depotItemFilterFormMatches(form,draft,'surface',selection),false);
  assert.equal(depotItemFilterFormMatches(form,draft,'wreck',owner),false);
  assert.equal(depotItemFilterFormMatches(form,{...draft,owner:draft.owner+1},'surface',owner),false);
});

test('applied external updates refresh clean drafts and render escaped unfinished input',()=>{
  const {s,tile,view,draft}=fixture();apply(s,'tools',{...DEFAULT_DEPOT_ITEM_FILTERS.tools,minQuality:3});
  assert.equal(view.current(s,'surface',8,10).tools.rule.minQuality,3);
  draft.tools.rule.minQuality='"<bad>';draft.tools.dirty=true;apply(s,'tools',null);
  assert.equal(view.current(s,'surface',8,10).tools.rule.minQuality,'"<bad>');
  const html=depotItemFilterDetails(tile,'surface',draft);assert.match(html,/&quot;&lt;bad&gt;/);assert.match(html,/Unsaved choices/);
});

test('app uses shared apply and clear with owner guards and preserves focused editor controls',()=>{
  let focused;restoreDepotItemFilterFocus({querySelectorAll:()=>[{dataset:{depotFilterFocus:'tools:apply'},focus:()=>{focused='tools:apply';}}]},'tools:apply');assert.equal(focused,'tools:apply');
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  assert.match(app,/inspectorOwner !== state/);assert.match(app,/depotItemFilterFormMatches\(form,draft,siteId,selected\)/);
  assert.match(app,/setDepotItemFilter\(state,siteId,selected.x,selected.y,resource,value.filter,selected.z \?\? 0\)/);
  assert.match(app,/setDepotItemFilter\(state,siteId,selected.x,selected.y,resource,null,selected.z \?\? 0\)/);
  assert.match(app,/document\.activeElement\.closest\?\.\('[^']*\[data-depot-item-filter-form\][^']*'\)/);assert.match(app,/restoreDepotItemFilterFocus\(\$\('inspector'\), depotItemFilterFocus\)/);
  assert.match(app,/e.target.dataset.depotFilterFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space'/);
});
