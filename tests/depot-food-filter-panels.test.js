import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, serialize, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { storageDetails } from '../src/industry-panels.js';
import { createDepotFoodFilterDrafts, depotFoodFilterDetails, readDepotFoodFilterForm, depotFoodFilterDraftValue, depotFoodFilterFormMatches, restoreDepotFoodFilterFocus } from '../src/depot-food-filter-panels.js';
import { DEFAULT_DEPOT_FOOD_FILTER } from '../src/food-filter-rules.js';
import { FOOD_LIFETIME } from '../src/food-data.js';

const owner = {site:'surface',x:8,y:10,z:0};
const apply = (s,filter) => executeAction(s,'depot.food_filter',{...owner,filter},'player');
const fixture = () => { const s=createGame(188),view=createDepotFoodFilterDrafts(),tile=at(s.sites.surface,8,10);return {s,view,tile,draft:view.current(s,'surface',8,10)}; };

test('food sorting is collapsed, delivery-scoped, unrestricted and read-only by default',()=>{
  const {s,tile,draft}=fixture(),before=serialize(s),html=storageDetails(tile,s,'surface',null,null,null,draft);
  assert.match(html,/<details data-panel-key="depot-food-filter-surface-8-10-0" data-depot-food-filter><summary/);
  assert.doesNotMatch(html,/<details[^>]* open/);
  for(const text of ['Food sorting','food storage deliveries','Rejected existing food remains usable','Any food properties.','Raw only','Prepared only','Unlabelled raw food counts as Ration','Recipes and quality apply only to prepared meals','Older meals without a recipe','Minimum freshness (% remaining)','current age','Item sorting'])assert.ok(html.includes(text),text);
  assert.equal((html.match(/data-simulation-action="depot.food_filter"/g)||[]).length,2);
  assert.equal(Object.hasOwn(tile.storage,'foodFilter'),false);assert.equal(serialize(s),before);
  assert.equal(depotFoodFilterDetails(at(s.sites.surface,13,10),'surface'),'');
});

test('Any and empty Selected remain distinct for raw kinds and prepared recipes',()=>{
  const {s,tile,view}=fixture(),rule={...DEFAULT_DEPOT_FOOD_FILTER,preparation:'prepared',kinds:[],recipes:['fungal_stew'],minQuality:2,maxQuality:3,minFreshness:25.5};
  assert.equal(apply(s,rule).ok,true);
  const draft=view.current(s,'surface',8,10),html=depotFoodFilterDetails(tile,'surface',draft);
  assert.match(html,/None selected: no raw food deliveries/);assert.match(html,/value="prepared" selected/);
  assert.match(html,/<option value="fungal_stew" selected>/);assert.match(html,/name="minFreshness"[^>]*value="25.5"/);
  assert.deepEqual(depotFoodFilterDraftValue(draft.food),{ok:true,filter:rule});
  assert.equal(apply(s,{...rule,preparation:'any',kinds:null,recipes:[]}).ok,true);
  view.reset(s,'surface',8,10,0);assert.match(depotFoodFilterDetails(tile,'surface',view.current(s,'surface',8,10)),/None selected: no prepared meal deliveries/);
  assert.equal(apply(s,null).ok,true);view.reset(s,'surface',8,10,0);
  assert.deepEqual(view.current(s,'surface',8,10).food.rule,DEFAULT_DEPOT_FOOD_FILTER);
});

test('food form values stay detached and invalid quality or freshness cannot apply',()=>{
  const {s,draft}=fixture(),before=serialize(s),form={elements:{preparation:{value:'raw'},'kinds-mode':{value:'selected'},kinds:{selectedOptions:[]},'recipes-mode':{value:'any'},recipes:{selectedOptions:[{value:'fungal_stew'}]},minQuality:{value:'2'},maxQuality:{value:'4'},minFreshness:{value:'30.25'}}};
  assert.equal(readDepotFoodFilterForm(form,draft),true);assert.equal(draft.food.dirty,true);
  assert.deepEqual(depotFoodFilterDraftValue(draft.food).filter,{preparation:'raw',kinds:[],recipes:null,minQuality:2,maxQuality:4,minFreshness:30.25});assert.equal(serialize(s),before);
  for(const [field,value] of [['minQuality',''],['minQuality','2.5'],['minQuality','5'],['maxQuality','1'],['minFreshness','Infinity'],['minFreshness','-1'],['minFreshness','101'],['preparation','unknown']]){
    const invalid=structuredClone(draft.food);invalid.rule[field]=value;assert.equal(depotFoodFilterDraftValue(invalid).ok,false,`${field}:${value}`);
  }
  assert.equal(readDepotFoodFilterForm(form,null),false);
});

test('food drafts isolate sites, floors, replaced storage and replaced colony state',()=>{
  const {s,tile,view,draft}=fixture();draft.food.rule.kinds=[];draft.food.dirty=true;
  assert.equal(view.current(s,'surface',8,10),draft);
  const site=s.sites.surface;site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(t=>({...structuredClone(t),z:1})));
  assert.notEqual(view.current(s,'surface',8,10,1),draft);assert.equal(view.current(s,'wreck',8,10),null);assert.equal(view.current(s,'missing',8,10),null);
  tile.storage=structuredClone(tile.storage);const replaced=view.current(s,'surface',8,10);assert.notEqual(replaced.owner,draft.owner);assert.equal(replaced.food.dirty,false);
  assert.notEqual(view.current(createGame(188),'surface',8,10).owner,replaced.owner);
});

test('exact owner, site and floor reject stale food forms',()=>{
  const {draft}=fixture(),form={dataset:{depotFoodFilterOwner:String(draft.owner),depotSite:'surface',depotX:'8',depotY:'10',depotZ:'0'}};
  assert.equal(depotFoodFilterFormMatches(form,draft,'surface',owner),true);
  for(const selected of [{...owner,z:1},{...owner,x:9},{crew:'crew-1'},null])assert.equal(depotFoodFilterFormMatches(form,draft,'surface',selected),false);
  assert.equal(depotFoodFilterFormMatches(form,draft,'wreck',owner),false);
  assert.equal(depotFoodFilterFormMatches(form,{...draft,owner:draft.owner+1},'surface',owner),false);
});

test('clean food drafts refresh external policy while dirty values stay escaped',()=>{
  const {s,tile,view,draft}=fixture();apply(s,{...DEFAULT_DEPOT_FOOD_FILTER,minFreshness:60});
  assert.equal(view.current(s,'surface',8,10).food.rule.minFreshness,60);
  draft.food.rule.minFreshness='"<bad>';draft.food.dirty=true;apply(s,null);
  assert.equal(view.current(s,'surface',8,10).food.rule.minFreshness,'"<bad>');
  const html=depotFoodFilterDetails(tile,'surface',draft);assert.match(html,/&quot;&lt;bad&gt;/);assert.match(html,/Unsaved choices/);
});

test('food status reports actual stored portions under the applied rule',()=>{
  const {s,tile,view}=fixture();tile.stock={food:6,_food:[{amount:2,age:FOOD_LIFETIME*.75,kind:'fungalcap'},{amount:1,age:0,meal:{quality:3,recipe:'fungal_stew',ingredients:{fungalcap:1}}}]};
  apply(s,{...DEFAULT_DEPOT_FOOD_FILTER,minFreshness:50});
  const before=serialize(s),html=depotFoodFilterDetails(tile,'surface',view.current(s,'surface',8,10));
  assert.match(html,/Stored: 4 matching · 2 rejected by food rule/);assert.equal(serialize(s),before);
});

test('food apply and clear use shared actions with stale guards and focused controls',()=>{
  let focused;restoreDepotFoodFilterFocus({querySelectorAll:()=>[{dataset:{depotFoodFilterFocus:'apply'},focus:()=>{focused='apply';}}]},'apply');assert.equal(focused,'apply');
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  assert.match(app,/inspectorOwner !== state/);assert.match(app,/depotFoodFilterFormMatches\(form,draft,siteId,selected\)/);
  assert.match(app,/setDepotFoodFilter\(state,siteId,selected.x,selected.y,value.filter,selected.z \?\? 0\)/);
  assert.match(app,/setDepotFoodFilter\(state,siteId,selected.x,selected.y,null,selected.z \?\? 0\)/);
  assert.match(app,/closest\?\.\('[^']*\[data-depot-food-filter-form\]/);assert.match(app,/restoreDepotFoodFilterFocus\(\$\('inspector'\), depotFoodFilterFocus\)/);
  assert.match(app,/e.target.dataset.depotFoodFilterFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space'/);
});
