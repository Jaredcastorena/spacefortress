import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { configureSupplyPolicy } from '../src/supply-policies.js';
import { createConstructionPlan, setConstructionPlanEnabled } from '../src/construction-plans.js';
import { createSupplyPolicyDrafts, setSupplyPolicyResource, supplyPolicyDetails, restoreSupplyPolicyFocus } from '../src/supply-policy-panels.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const crew=s=>s.crew.slice(0,2).map(c=>c.id);
const field=(html,label)=>html.match(new RegExp(`<dt>${label}<\\/dt><dd>([^<]*)<\\/dd>`))?.[1];
function fixture(includeConstruction=true,targets={alloy:2,components:1}){
  const s=createGame(112),view=createSupplyPolicyDrafts();
  const configured=configureSupplyPolicy(s,'wreck',crew(s),targets,{alloy:5},60,true,includeConstruction);
  assert.equal(configured.ok,true,configured.message);
  return {s,view,policy:s.supplyPolicies.orders[0],draft:()=>view.select(s,'wreck')};
}
function paired(f){
  const tile=at(f.s.sites.wreck,8,10);tile.terrain='deck';tile.building=null;delete tile.drop;delete tile.deposit;
  const result=createConstructionPlan(f.s,'wreck',8,10,'battery',0,undefined,3,'alloy');assert.equal(result.ok,true,result.message);
  return result;
}
const configureButton=html=>html.match(/<button data-action="policy-configure"[^>]*>/)?.[0];

test('construction import checkbox stays inside the collapsed standing editor and allows an empty destination reserve',()=>{
  const s=createGame(112),view=createSupplyPolicyDrafts(),draft=view.select(s,'wreck');draft.crewIds=crew(s);
  const before=JSON.stringify(s);let html=supplyPolicyDetails(s,'surface',draft);
  assert.doesNotMatch(html,/<details[^>]*\sopen[\s>]/);assert.match(html,/name="policy-construction"[^>]*type="checkbox"/);
  assert.match(configureButton(html),/disabled/);assert.match(html,/No targets selected/);
  draft.includeConstruction=true;html=supplyPolicyDetails(s,'surface',draft);
  assert.doesNotMatch(configureButton(html),/disabled/);assert.match(html,/name="policy-construction"[^>]*checked/);
  assert.match(html,/Construction only; no destination reserve/);assert.match(html,/Adds enabled construction-plan costs to the destination reserve/);
  draft.includeConstruction=false;assert.match(configureButton(supplyPolicyDetails(s,'surface',draft)),/disabled/);assert.equal(JSON.stringify(s),before);
});

test('construction import drafts retain detached flag edits and reset on selection, cancellation and colony replacement',()=>{
  const f=fixture(),before=JSON.stringify(f.s),draft=f.draft();assert.equal(draft.includeConstruction,true);
  draft.includeConstruction=false;draft.targets.alloy=9;assert.equal(f.view.current(f.s),draft);assert.equal(f.policy.includeConstruction,true);assert.equal(f.policy.targets.alloy,2);
  assert.equal(f.draft().includeConstruction,true);assert.equal(f.view.select(f.s,'comet').includeConstruction,false);
  assert.equal(f.view.reset(f.s).includeConstruction,false);f.draft();assert.equal(f.view.current(createGame(112)).includeConstruction,false);
  assert.equal(JSON.stringify(f.s),before);
});

test('construction import preview separates reserve, direct build costs, total targets and finite production coverage',()=>{
  const f=fixture(),pair=paired(f),site=f.s.sites.wreck;
  const refinery=at(site,10,10);refinery.terrain='floor';refinery.building='refinery';delete refinery.machine;initializeStorage(refinery);refinery.machine.output={alloy:2};
  const fabricator=at(site,11,10);fabricator.terrain='floor';fabricator.building='fabricator';delete fabricator.machine;initializeStorage(fabricator);fabricator.machine.order={...fabricator.machine.order,mode:'construction',limit:0,remaining:0};
  const before=JSON.stringify(f.s),html=supplyPolicyDetails(f.s,'surface',f.draft());
  assert.match(field(html,'Destination reserve'),/alloy 2/);assert.match(field(html,'Destination reserve'),/components 1/);
  assert.match(field(html,'Planned build materials'),/alloy 5/);assert.match(field(html,'Planned build materials'),/components 1/);
  assert.match(field(html,'Total destination targets'),/alloy 7/);assert.match(field(html,'Total destination targets'),/components 2/);
  assert.match(field(html,'Local output & committed production'),/alloy 2/);
  assert.match(html,/ingredients for making them are not added again/);assert.match(html,/Current trips keep their original crew and cargo/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g,''),/construction-plan-\d+|supply-policy-\d+|job-\d+/);
  assert.equal(JSON.stringify(f.s),before);
  setConstructionPlanEnabled(f.s,pair.plan.id,false);const paused=supplyPolicyDetails(f.s,'surface',f.draft());assert.equal(field(paused,'Planned build materials'),'alloy 1');assert.match(field(paused,'Total destination targets'),/alloy 3/);
});

test('fixed-only policies keep their existing target presentation and unchecked construction preference',()=>{
  const f=fixture(false),html=supplyPolicyDetails(f.s,'surface',f.draft());
  assert.equal(f.draft().includeConstruction,false);assert.equal(Object.hasOwn(f.policy,'includeConstruction'),false);
  assert.match(field(html,'Local stock targets'),/alloy 2/);assert.equal(field(html,'Planned build materials'),undefined);assert.equal(field(html,'Total destination targets'),undefined);
  assert.doesNotMatch(html.match(/<input name="policy-construction"[^>]*>/)[0],/checked/);
});

test('construction-only drafts preserve home reserves when the last destination target is removed',()=>{
  const f=fixture(),draft=f.draft();assert.equal(setSupplyPolicyResource(draft,'alloy','0','5'),true);assert.equal(setSupplyPolicyResource(draft,'components','0','0'),true);
  assert.deepEqual(draft.targets,{});assert.deepEqual(draft.homeReserve,{alloy:5});assert.doesNotMatch(configureButton(supplyPolicyDetails(f.s,'surface',draft)),/disabled/);
  draft.includeConstruction=false;assert.match(configureButton(supplyPolicyDetails(f.s,'surface',draft)),/disabled/);
  assert.equal(setSupplyPolicyResource(draft,'alloy','1','5'),true);assert.doesNotMatch(configureButton(supplyPolicyDetails(f.s,'surface',draft)),/disabled/);
});

test('construction checkbox input and change keep the flag while refreshing the configure gate and focus',()=>{
  const s=createGame(112),views=createSupplyPolicyDrafts(),draft=views.select(s,'wreck'),inspector={},focus=[];let refreshed=0;
  const context={state:s,inspectorOwner:s,supplyPolicyDrafts:views,$:()=>inspector,document:{activeElement:{blur(){}}},refresh:()=>refreshed++,restoreSupplyPolicyFocus:(root,key)=>focus.push(key)};
  const changeStart=app.indexOf("  if(e.target.closest('[data-policy-form]')&&e.target.name==='policy-construction')"),changeEnd=app.indexOf("  if (e.target.closest('[data-policy-form]')",changeStart);
  vm.runInNewContext(`function change(e){${app.slice(changeStart,changeEnd)}\n}`,context);
  const inputStart=app.indexOf("$('inspector').addEventListener('input'"),start=app.indexOf("  const policyForm = e.target.closest('[data-policy-form]');",inputStart),end=app.indexOf('  const supplyForm =',start);
  vm.runInNewContext(`function input(e){${app.slice(start,end)}\n}`,context);
  const form={dataset:{},elements:{'policy-resource':{value:'alloy'},'policy-target':{value:'0'},'policy-reserve':{value:'5'},'policy-interval':{value:'90'},'policy-enabled':{checked:true},'policy-construction':{checked:true}}};
  const target={name:'policy-construction',checked:true,closest:()=>form};context.input({target});context.change({target});
  assert.equal(draft.includeConstruction,true);assert.equal(draft.interval,'90');assert.equal(draft.reserve,'5');assert.equal(refreshed,1);assert.deepEqual(focus,['construction']);
  target.checked=false;form.elements['policy-construction'].checked=false;context.input({target});context.change({target});assert.equal(draft.includeConstruction,false);assert.equal(refreshed,2);
});

test('existing policy configure action passes a final boolean with detached targets and crew',()=>{
  const s=createGame(112),views=createSupplyPolicyDrafts(),draft=views.select(s,'wreck'),calls=[];draft.crewIds=crew(s);draft.includeConstruction=true;draft.homeReserve={alloy:5};
  const context={state:s,supplyPolicyDrafts:views,configureSupplyPolicy:(...args)=>{calls.push(args);return {ok:false};},result(){}};
  const start=app.indexOf("  if (action === 'policy-configure') {"),end=app.indexOf("  if (action === 'policy-enable')",start);
  vm.runInNewContext(`function configure(){const action='policy-configure';${app.slice(start,end)}\n}`,context);context.configure();
  assert.equal(calls[0][0],s);assert.equal(calls[0][1],'wreck');assert.equal(calls[0][7],true);assert.deepEqual({...calls[0][3]},{});assert.deepEqual({...calls[0][4]},{alloy:5});
  assert.notEqual(calls[0][2],draft.crewIds);assert.notEqual(calls[0][3],draft.targets);assert.notEqual(calls[0][4],draft.homeReserve);
  draft.includeConstruction=false;context.configure();assert.equal(calls[1][7],false);delete draft.includeConstruction;context.configure();assert.equal(calls[2][7],false);
});

test('construction checkbox focus returns to the surviving control or existing standing summary',()=>{
  let focused=null;const element=key=>({dataset:{policyFocus:key},focus:()=>focused=key});
  restoreSupplyPolicyFocus({querySelectorAll:()=>[element('summary'),element('construction')]},'construction');assert.equal(focused,'construction');
  restoreSupplyPolicyFocus({querySelectorAll:()=>[element('summary')]},'construction');assert.equal(focused,'summary');
});
