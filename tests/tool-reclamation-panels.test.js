import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { TOOL_RECIPES } from '../src/tool-data.js';
import { storageDetails } from '../src/industry-panels.js';
import { controlBindings } from '../src/controls.js';

function workshop(recipeId='alloy_pick') {
  const s=createGame(199),t=at(s.sites.surface,12,10);
  t.building='toolbench';t.hp=100;initializeStorage(t);t.machine.recipeId=recipeId;
  return {s,t,m:t.machine};
}
const render=f=>storageDetails(f.t,f.s,'surface');
const options=(html,name)=>html.match(new RegExp(`<select name="${name}"[^>]*>([\\s\\S]*?)<\\/select>`))[1];
const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const submitSource=app.slice(app.indexOf("$('inspector').onsubmit ="),app.indexOf("$('inspector').onclick ="));

test('reclamation uses one recipe selector with exact material, permanent consumption and finite raw yield',()=>{
  for(const [id,material,yieldText,work,skill] of [['reclaim_alloy_tool','Alloy','1 alloy',16,0],['reclaim_composite_tool','Composite','1 alloy, 1 components',24,3]]) {
    const f=workshop(id),before=JSON.stringify(f.m),html=render(f);
    assert.equal((html.match(/data-recipe-form/g)||[]).length,1);
    assert.equal((html.match(/data-production-form/g)||[]).length,1);
    for(const recipe of ['reclaim_alloy_tool','reclaim_composite_tool'])assert.match(options(html,'production-recipe'),new RegExp(`value="${recipe}"[^>]*>[^<]*destroys tool`));
    assert.match(html,new RegExp(`Permanently removes one supplied ${material} tool of either kind, at any quality or condition`));
    assert.ok(html.includes(`Fixed return: ${yieldText} · ${work} work`));
    assert.ok(html.includes(`1 ${material} tool → ${yieldText} · ${work} work`));
    assert.ok(html.includes(`<dt>${material} tool</dt><dd>Needs 1`));
    assert.ok(html.includes(`requires Production ${skill}`));
    assert.match(html,/Continuous permanently reclaims every matching supplied tool and ignores the amount/);
    assert.match(html,/Source links and depot supply holds can restrict supplies/);
    assert.doesNotMatch(options(html,'production-mode'),/value="stock"/);
    assert.doesNotMatch(html,/undefined|NaN/);
    assert.equal(JSON.stringify(f.m),before);
  }
});

test('a pinned reclaim batch keeps its own yield and destruction warning after a recipe change',()=>{
  const f=workshop('alloy_pick');
  f.m.batchRecipeId='reclaim_composite_tool';f.m.batch={tools:1};f.m.progress=7;
  let html=render(f);
  assert.ok(html.includes(`<dt>Current batch</dt><dd>${TOOL_RECIPES.reclaim_composite_tool.name}`));
  assert.match(html,/<dt>Next batch<\/dt><dd>Alloy mining tool/);
  assert.match(html,/data-tool-reclamation="reclaim_composite_tool"/);
  assert.match(html,/1 Composite tool → 1 alloy, 1 components · 24 work/);
  assert.match(html,/<dt>Progress<\/dt><dd>7.0 \/ 24 work/);
  assert.match(options(html,'production-mode'),/value="stock"/);
  f.m.batchRecipeId='alloy_pick';f.m.batch={alloy:2,components:1};f.m.recipeId='reclaim_alloy_tool';
  html=render(f);
  assert.match(html,/data-tool-reclamation="reclaim_alloy_tool"/);
  assert.match(html,/2 alloy, 1 components → 1 Alloy mining tool · 24 work/);
  assert.doesNotMatch(options(html,'production-mode'),/value="stock"/);
});

test('crafting keeps stock orders while repair names a worn input and preserves the supplied item',()=>{
  const f=workshop();let html=render(f);
  assert.match(html,/2 alloy, 1 components → 1 Alloy mining tool · 24 work/);
  assert.match(options(html,'production-mode'),/value="stock"/);
  f.m.recipeId='repair_pick';html=render(f);
  assert.match(html,/1 worn tool, 1 alloy → 1 repaired tool \(same item\) · 12 work/);
  assert.match(html,/<dt>Worn tool<\/dt>/);
  assert.doesNotMatch(html,/data-tool-reclamation/);
  assert.doesNotMatch(options(html,'production-mode'),/value="stock"/);
});

test('existing inspector submits shared reclamation recipe and batch order without advancing time',()=>{
  const f=workshop(),bindings=controlBindings(()=>f.s),results=[],calls=[];
  const inspector={contains:()=>true};let prevented=0;
  vm.runInNewContext(submitSource,{$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},state:f.s,siteId:'surface',selected:{x:f.t.x,y:f.t.y,z:0},document:{activeElement:{blur(){}}},setProductionRecipe:(...args)=>{calls.push('production.recipe');return bindings.setProductionRecipe(...args);},setProductionOrder:(...args)=>{calls.push('production.order');return bindings.setProductionOrder(...args);},result:r=>results.push(r)});
  for(const [selector,elements] of [['[data-recipe-form]',{'production-recipe':{value:'reclaim_composite_tool'}}],['[data-production-form]',{'production-mode':{value:'batches'},'production-limit':{value:'2'}}]])inspector.onsubmit({target:{closest:s=>s===selector?{elements}:null},preventDefault:()=>prevented++});
  assert.deepEqual(calls,['production.recipe','production.order']);assert.equal(prevented,2);assert.ok(results.every(r=>r.ok));
  assert.equal(f.m.recipeId,'reclaim_composite_tool');assert.equal(f.m.order.mode,'batches');assert.equal(f.m.order.remaining,2);assert.equal(f.s.tick,0);
});

test('existing inspector preserves site and floor dispatch and rejects detached or stale views',()=>{
  const calls=[],inspector={contains:()=>true},view={matches:()=>true},selected={x:4,y:5,z:1};
  vm.runInNewContext(submitSource,{$:()=>inspector,deckView:view,inspectorView:{},state:{},siteId:'frontier',selected,document:{activeElement:{blur(){}}},setProductionRecipe:(...args)=>{calls.push(args.slice(1));return {ok:true};},result(){}});
  const form={elements:{'production-recipe':{value:'reclaim_alloy_tool'}}};
  const submit=()=>inspector.onsubmit({target:{closest:s=>s==='[data-recipe-form]'?form:null},preventDefault(){}});
  submit();assert.deepEqual(calls,[['frontier',4,5,'reclaim_alloy_tool',1]]);
  inspector.contains=()=>false;submit();assert.equal(calls.length,1);
  inspector.contains=()=>true;view.matches=()=>false;submit();assert.equal(calls.length,1);
  assert.match(app,/activeElement\.closest\?\.\('[^']*\[data-recipe-form\]/);
  assert.match(app,/activeElement\.closest\?\.\('[^']*\[data-production-form\]/);
  assert.match(app,/openPanels\.get\(details\.dataset\.panelKey\)/);
});
