import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { createConstructionPlan, setConstructionPlanEnabled, removeConstructionPlan } from '../src/construction-plans.js';
import { storageDetails, constructionProductionDetails, syncProductionOrderForm } from '../src/industry-panels.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const options=html=>html.match(/<select name="production-mode"[^>]*>([\s\S]*?)<\/select>/)?.[1]||'';
function fixture(building='refinery') {
  const s=createGame(111),t=at(s.sites.surface,12,10);
  t.building=building;t.terrain='floor';t.hp=100;delete t.machine;initializeStorage(t);
  return {s,t,m:t.machine};
}
function construction(f) {f.m.order={...f.m.order,mode:'construction',limit:0,remaining:0};return f;}
function demandFixture() {
  const f=construction(fixture()),site=f.s.sites.surface;
  for(const tile of site.tiles)for(const slot of ['stock','imports','drop','output'])if(tile[slot]){tile[slot].alloy=0;tile[slot].components=0;}
  for(const tile of site.tiles)if(tile.machine){tile.machine.output.alloy=0;tile.machine.output.components=0;}
  const fabricator=at(site,14,10);fabricator.building='fabricator';fabricator.terrain='floor';fabricator.hp=100;delete fabricator.machine;initializeStorage(fabricator);
  fabricator.machine.order={...fabricator.machine.order,mode:'construction',limit:0,remaining:0};
  const target=at(site,12,13);target.building=null;target.terrain='ground';delete target.deposit;
  const result=createConstructionPlan(f.s,'surface',12,13,'battery',0,undefined,3,'alloy');assert.equal(result.ok,true,result.message);
  return {...f,fabricator,plan:result.plan,floor:result.foundationPlan};
}

test('Supply construction appears only on refinery and fabricator within their existing order menu',()=>{
  for(const building of ['refinery','fabricator','farm','galley','toolbench','iceProcessor','atmosphere']){
    const f=fixture(building),html=storageDetails(f.t,f.s,'surface'),menu=options(html);
    assert.equal(/value="construction"/.test(menu),['refinery','fabricator'].includes(building),building);
    assert.match(menu,/value="continuous"/);assert.match(menu,/value="batches"/);assert.match(menu,/value="stock"/);
    assert.equal((html.match(/data-production-form/g)||[]).length,1);
    if(['refinery','fabricator'].includes(building))assert.match(menu,/>Supply construction<\/option>/);
  }
});

test('automatic production orders hide and disable the numeric amount while finite modes retain it',()=>{
  const f=fixture();
  for(const mode of ['continuous','construction','batches','stock']){
    f.m.order={...f.m.order,mode,limit:['continuous','construction'].includes(mode)?0:7,remaining:mode==='batches'?7:0};
    const html=storageDetails(f.t,f.s,'surface'),label=html.match(/<label[^>]*>Batch count \/ stock target<input name="production-limit"[^>]*><\/label>/)?.[0];
    assert.ok(label,mode);const automatic=['continuous','construction'].includes(mode);
    assert.equal(/<label hidden>/.test(label),automatic,mode);assert.equal(/ disabled/.test(label),automatic,mode);assert.equal(/ required/.test(label),!automatic,mode);
    assert.match(options(html),new RegExp(`value="${mode}" selected`));
  }
});

test('construction production explains the direct plan budget and additional component alloy without exposing IDs',()=>{
  const f=demandFixture(),before=JSON.stringify(f.s),html=constructionProductionDetails(f.s,'surface',f.t);
  assert.match(html,/For 2 enabled construction plans: 5 alloy, 1 components/);
  assert.match(html,/Remaining production: 8 alloy, 1 components/);assert.match(html,/Includes 3 alloy for component production/);
  assert.match(html,/Blocked plans still count/);assert.match(html,/workers and delivery routes are still required/);
  assert.doesNotMatch(html,/construction-plan-\d+|crew-\d+|job-\d+/);assert.equal(JSON.stringify(f.s),before);
});

test('construction production status updates for paused and removed plans and stays absent in other modes',()=>{
  const f=demandFixture();setConstructionPlanEnabled(f.s,f.plan.id,false);
  let html=constructionProductionDetails(f.s,'surface',f.t);assert.match(html,/For 1 enabled construction plan: 1 alloy/);assert.doesNotMatch(html,/Includes \d+ alloy for component production/);
  removeConstructionPlan(f.s,f.floor.id);html=constructionProductionDetails(f.s,'surface',f.t);assert.match(html,/No enabled construction plans need supplies/);assert.match(html,/Started batches finish when plans change/);
  f.m.order.mode='continuous';assert.equal(constructionProductionDetails(f.s,'surface',f.t),'');
  f.m.order.mode='construction';assert.equal(constructionProductionDetails(null,'surface',f.t),'');
  const unsupported=construction(fixture('galley'));assert.equal(constructionProductionDetails(unsupported.s,'surface',unsupported.t),'');
});

test('construction supply inspection retains active batch details and escapes existing machine status',()=>{
  const f=demandFixture();f.m.batch={ore:1};f.m.progress=4;f.m.status='<img src=x onerror=1>';
  const before=JSON.stringify(f.s),html=storageDetails(f.t,f.s,'surface');
  assert.match(html,/<dt>Active batch<\/dt><dd>1 ore<\/dd>/);assert.match(html,/<dt>Progress<\/dt><dd>4.0 \/ 20 work<\/dd>/);
  assert.match(html,/Started batches keep their ingredients and work/);assert.match(html,/&lt;img src=x onerror=1&gt;/);assert.doesNotMatch(html,/<img src=x/);
  assert.equal(JSON.stringify(f.s),before);
});

test('switching the production mode updates amount availability without losing a typed finite amount',()=>{
  const label={hidden:false},limit={value:'17',disabled:false,required:true,closest:()=>label},mode={value:'batches'},form={elements:{'production-mode':mode,'production-limit':limit}};
  for(const next of ['construction','continuous','stock','batches']){
    mode.value=next;syncProductionOrderForm(form);const automatic=['construction','continuous'].includes(next);
    assert.equal(label.hidden,automatic);assert.equal(limit.disabled,automatic);assert.equal(limit.required,!automatic);assert.equal(limit.value,'17');
  }
  assert.doesNotThrow(()=>syncProductionOrderForm(null));
});

test('inspector production changes adjust the existing form without applying a simulation order',()=>{
  const handlers={},inspector={addEventListener:(event,callback)=>handlers[event]=callback},label={hidden:false},limit={value:'9',closest:()=>label},form={elements:{'production-mode':{value:'construction'},'production-limit':limit}};
  const start=app.indexOf("$('inspector').addEventListener('change'"),end=app.indexOf("  const extractionForm=",start);
  vm.runInNewContext(app.slice(start,end)+'\n});',{$:()=>inspector,syncProductionOrderForm});
  handlers.change({target:{closest:selector=>selector==='[data-production-form]'?form:null}});assert.equal(limit.disabled,true);assert.equal(label.hidden,true);assert.equal(limit.value,'9');
});

test('production submission sends canonical zero for automatic modes with the current site and floor',()=>{
  const calls=[],inspector={contains:()=>true},view={matches:()=>true},context={$:()=>inspector,deckView:view,inspectorView:{},state:{},siteId:'frontier',selected:{x:4,y:5,z:1},document:{activeElement:{blur(){}}},setProductionOrder:(...args)=>{calls.push(args.slice(1));return {ok:true};},result(){}};
  const source=app.slice(app.indexOf("$('inspector').onsubmit ="),app.indexOf("$('inspector').onclick ="));vm.runInNewContext(source,context);
  const form={elements:{'production-mode':{value:'construction'},'production-limit':{value:'NaN'}}},event={target:{closest:selector=>selector==='[data-production-form]'?form:null},preventDefault(){}};
  inspector.onsubmit(event);assert.deepEqual(calls[0],['frontier',4,5,'construction',0,1]);
  form.elements['production-mode'].value='continuous';inspector.onsubmit(event);assert.deepEqual(calls[1],['frontier',4,5,'continuous',0,1]);
  form.elements['production-mode'].value='batches';form.elements['production-limit'].value='7';inspector.onsubmit(event);assert.deepEqual(calls[2],['frontier',4,5,'batches',7,1]);
  form.elements['production-mode'].value='stock';inspector.onsubmit(event);assert.deepEqual(calls[3],['frontier',4,5,'stock',7,1]);
  inspector.contains=()=>false;inspector.onsubmit(event);assert.equal(calls.length,4);inspector.contains=()=>true;
  view.matches=()=>false;inspector.onsubmit(event);assert.equal(calls.length,4);view.matches=()=>true;
  context.selected={crew:'crew-1'};inspector.onsubmit(event);assert.equal(calls.length,4);
});
