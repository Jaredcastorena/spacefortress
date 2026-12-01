import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, serialize, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { productionConditionsStatus } from '../src/production-conditions.js';
import { storageDetails } from '../src/industry-panels.js';
import { createProductionConditionsDrafts, addProductionCondition, productionConditionsDetails, restoreProductionConditionsFocus } from '../src/production-conditions-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const owner = { site:'surface', x:13, y:10, z:0 };
const configure = (s, conditions) => executeAction(s,'production.conditions',{...owner,conditions},'player');

test('staffed start conditions are collapsed and absent state remains unrestricted without mutation',()=>{
  const s=createGame(188),tile=at(s.sites.surface,13,10),before=serialize(s);
  const html=storageDetails(tile,s,'surface');
  assert.match(html,/<details data-panel-key="production-conditions-surface-13-10-0" data-production-conditions><summary/);
  assert.doesNotMatch(html,/<details[^>]* open/);
  assert.match(html,/No start conditions\. Normal production requirements still apply/);
  assert.match(html,/No conditions · unrestricted starts/);
  assert.match(html,/All rules must be met to start a batch/);
  assert.match(html,/Supplies committed to other work are unavailable/);
  assert.equal(Object.hasOwn(tile.machine,'productionConditions'),false);
  assert.equal(serialize(s),before);
});

test('applied conditions show actual diagnostics and AND outcome while draft edits stay separate',()=>{
  const s=createGame(188),conditions=[{resource:'ore',operator:'at_least',amount:1},{resource:'alloy',operator:'below',amount:100}];
  assert.equal(configure(s,conditions).ok,true);
  const status=productionConditionsStatus(s,'surface',13,10),view=createProductionConditionsDrafts(),draft=view.current(s,'surface',13,10),before=serialize(s);
  assert.equal(addProductionCondition(draft,'ore','at_least','0').ok,true);
  const html=productionConditionsDetails(s,'surface',13,10,0,draft);
  assert.match(html,/Waiting for start conditions/);
  assert.ok(html.includes(`ore at least 1 · available ${status.conditions[0].available} · <strong>Waiting`));
  assert.ok(html.includes(`alloy below 100 · available ${status.conditions[1].available} · <strong>Met`));
  assert.match(html,/ore at least 0<\/span>/);
  assert.match(html,/Unsaved rule choices/);
  assert.equal(serialize(s),before);
  assert.equal(configure(s,[conditions[1]]).ok,true);
  assert.match(productionConditionsDetails(s,'surface',13,10),/Start conditions are met/);
  assert.equal(configure(s,[]).ok,true);
  assert.match(productionConditionsDetails(s,'surface',13,10),/No start conditions/);
});

test('committed batch status does not claim an unmet next batch can start',()=>{
  const s=createGame(188);assert.equal(configure(s,[{resource:'ore',operator:'at_least',amount:100}]).ok,true);
  at(s.sites.surface,13,10).machine.batch={ore:1};
  const before=serialize(s),html=productionConditionsDetails(s,'surface',13,10);
  assert.match(html,/Waiting for start conditions/);
  assert.match(html,/The current batch keeps its ingredients and work\. These conditions govern the next batch/);
  assert.match(html,/Carried deliveries and already-started batches keep their normal rules/);
  assert.equal(serialize(s),before);
});

test('draft rule editor updates matching comparisons, accepts bands and enforces eight finite rules',()=>{
  const s=createGame(188),draft=createProductionConditionsDrafts().current(s,'surface',13,10);
  assert.equal(addProductionCondition(draft,'ore','at_least','1').ok,true);
  assert.equal(addProductionCondition(draft,'ore','at_least','2').ok,true);assert.equal(draft.conditions.length,1);assert.equal(draft.conditions[0].amount,2);
  assert.equal(addProductionCondition(draft,'ore','below','2').ok,true);assert.equal(draft.conditions.length,2);
  for(const resource of ['alloy','food','water','air','fuel','medicine'])assert.equal(addProductionCondition(draft,resource,'below','100').ok,true);
  assert.equal(draft.conditions.length,8);const unchanged=JSON.stringify(draft);
  for(const [resource,operator,amount] of [['cells','below',3],['ore','at_least',''],['ore','at_least',Infinity],['ore','at_least',-1],['ore','at_least',1000001],['keepsakes','at_least',0.5],['ore','nope',1],['nope','below',1]])assert.equal(addProductionCondition(draft,resource,operator,amount).ok,false);
  assert.equal(JSON.stringify(draft),unchanged);
  assert.equal(addProductionCondition(draft,'ore','below',0).ok,true);assert.equal(draft.conditions.length,8);
});

test('drafts preserve unsaved choices, track clean external settings and reset with the colony',()=>{
  const s=createGame(188),view=createProductionConditionsDrafts(),draft=view.current(s,'surface',13,10),before=serialize(s);
  addProductionCondition(draft,'ore','at_least',1);assert.equal(view.current(s,'surface',13,10),draft);assert.equal(serialize(s),before);
  assert.equal(configure(s,[{resource:'alloy',operator:'below',amount:100}]).ok,true);assert.equal(view.current(s,'surface',13,10),draft);
  const actual=view.reset(s,'surface',13,10);assert.deepEqual(actual.conditions,[{resource:'alloy',operator:'below',amount:100}]);
  assert.equal(configure(s,[]).ok,true);assert.deepEqual(view.current(s,'surface',13,10).conditions,[]);
  assert.deepEqual(view.current(createGame(188),'surface',13,10).conditions,[]);
  assert.match(app,/setProductionConditions\(state, siteId, selected\.x, selected\.y, draft\.conditions\.map\(rule => \(\{ \.\.\.rule \}\)\), selected\.z \?\? 0\)/);
});

test('automatic and life-support owners omit controls and focus returns to surviving fields or summary',()=>{
  const s=createGame(188),life=s.sites.surface.tiles.find(t=>t.building==='scrubber'),automatic=s.sites.surface.tiles.find(t=>!t.building);
  automatic.building='waterTank';initializeStorage(automatic);
  assert.doesNotMatch(storageDetails(life,s,'surface'),/data-production-conditions/);
  assert.doesNotMatch(storageDetails(automatic,s,'surface'),/data-production-conditions/);
  assert.equal(productionConditionsDetails(s,'surface',8,10),'');
  let focused;const element=key=>({dataset:{productionConditionsFocus:key},focus:()=>{focused=key;}}),inspector={querySelectorAll:()=>[element('summary'),element('amount')]};
  restoreProductionConditionsFocus(inspector,'amount');assert.equal(focused,'amount');
  restoreProductionConditionsFocus(inspector,'remove:ore:below');assert.equal(focused,'summary');
  assert.match(app,/restoreProductionConditionsFocus\(\$\('inspector'\), productionConditionsFocus\)/);
  assert.match(app,/e\.target\.dataset\.productionConditionsFocus.*e\.code === 'Space'.*e\.stopPropagation\(\)/);
});
