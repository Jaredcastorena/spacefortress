import test from 'node:test';
import {pastTapThreshold} from '../src/map-input.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at, order } from '../src/simulation.js';
import { createConstructionPlan, setConstructionPlanEnabled, removeConstructionPlan } from '../src/construction-plans.js';
import { createConstructionPlanView, constructionPlanControlMatches, constructionPlanDetails, constructionPlansDetails, constructionFoundationCost, restoreConstructionPlanFocus } from '../src/construction-plan-panels.js';
import { Renderer } from '../src/render.js';
import { buildingCard } from '../src/build-catalog.js';
import { structureURL } from '../src/vector-art.js';
import { requiresConstructionFloor } from '../src/construction-placement.js';
import { constructionSpec } from '../src/materials.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
function fixture() {
  const state=createGame(109),tile=at(state.sites.surface,12,13),view=createConstructionPlanView();
  tile.building=null;tile.terrain='ground';delete tile.deposit;
  const result=createConstructionPlan(state,'surface',tile.x,tile.y,'floor',0,'composite',5);
  assert.equal(result.ok,true,result.message);
  return {state,tile,view,record:result.plan,current:()=>view.current(state,'surface',tile.x,tile.y)};
}
function controlFor(view,action='construction-plan-enable') {
  return {disabled:false,dataset:{action,planOwner:String(view.owner),planId:view.record.id,site:view.site,x:String(view.tile.x),y:String(view.tile.y),z:String(view.tile.z??0),enabled:String(!view.record.enabled)}};
}
function details(f){return constructionPlanDetails(f.state,'surface',f.tile,f.current());}
function pairFixture(){
  const f=fixture(),result=createConstructionPlan(f.state,'surface',12,13,'battery',0,undefined,3,'alloy');
  assert.equal(result.ok,true,result.message);
  return {...f,equipment:result.plan,equipmentView:()=>f.view.current(f.state,'surface',12,13,0,result.plan.id)};
}

test('construction plan inspection is collapsed and explains supplies, priority and native handoff without changing state',()=>{
  const f=fixture(),before=JSON.stringify(f.state),html=details(f);
  assert.match(html,/<details data-construction-plan-panel/);assert.doesNotMatch(html,/<details[^>]*\sopen[\s>]/);
  assert.match(html,/Construction plan · /);assert.match(html,/floor 0 · composite · High priority/);
  assert.match(html,/reachable \/ \d+ needed/);assert.match(html,/holds no supplies/);assert.match(html,/Existing work at this tile stays separate/);
  assert.match(html,/data-simulation-action="construction.plan.enable"/);assert.match(html,/data-simulation-action="construction.plan.remove"/);
  assert.equal(JSON.stringify(f.state),before);
});

test('construction plan inspection follows waiting, paused and changed placement without claiming completion',()=>{
  const f=fixture();f.state.crew=[];
  assert.match(details(f),/data-construction-plan-status="waiting"/);
  setConstructionPlanEnabled(f.state,f.record.id,false);assert.match(details(f),/Resume plan/);assert.match(details(f),/data-construction-plan-status="paused"/);
  setConstructionPlanEnabled(f.state,f.record.id,true);f.tile.terrain='floor';
  assert.match(details(f),/data-construction-plan-status="blocked"/);assert.match(details(f),/A floor is already here/);assert.match(details(f),/Remove plan/);
  assert.equal(f.state.constructionPlans.plans[0],f.record);
});

test('construction plan view expires for replaced states, sites, tiles, plan identities and changed intent',()=>{
  const f=fixture(),original=f.current(),control=controlFor(original),selected={site:'surface',x:12,y:13,z:0};
  assert.equal(f.current(),original);assert.equal(constructionPlanControlMatches(control,original,'surface',selected),true);
  setConstructionPlanEnabled(f.state,f.record.id,false);
  assert.equal(constructionPlanControlMatches(control,original,'surface',selected),false);let prior=f.current();assert.notEqual(prior.owner,original.owner);
  f.state.constructionPlans.plans[0]={...f.record};let next=f.current();assert.notEqual(next.owner,prior.owner);prior=next;
  const site=f.state.sites.surface,index=site.tiles.indexOf(f.tile);site.tiles[index]={...f.tile};next=f.current();assert.notEqual(next.owner,prior.owner);prior=next;
  f.state.sites.surface={...site};next=f.current();assert.notEqual(next.owner,prior.owner);prior=next;
  const copied=structuredClone(f.state);next=f.view.current(copied,'surface',12,13);assert.notEqual(next.owner,prior.owner);
  assert.equal(f.view.current(copied,'missing',12,13),null);assert.equal(f.view.current(copied,'surface',12,13,8),null);
});

test('construction plan controls reject wrong site, floor, coordinates and removed or replaced plan IDs',()=>{
  const f=fixture(),view=f.current(),control=controlFor(view),selected={site:'surface',x:12,y:13,z:0};
  for(const [field,value] of [['planOwner','old'],['planId','construction-plan-other'],['site','wreck'],['x','13'],['y','14'],['z','1']]){
    assert.equal(constructionPlanControlMatches({dataset:{...control.dataset,[field]:value}},view,'surface',selected),false,field);
  }
  assert.equal(constructionPlanControlMatches(control,view,'surface',{...selected,z:1}),false);
  assert.equal(constructionPlanControlMatches(control,view,'surface',{...selected,site:'wreck'}),false);
  assert.equal(constructionPlanControlMatches(control,view,'surface',{crew:'crew-1'}),false);
  removeConstructionPlan(f.state,f.record.id);
  assert.equal(constructionPlanControlMatches(control,view,'surface',selected),false);assert.equal(constructionPlanDetails(f.state,'surface',f.tile,view),'');assert.equal(f.current(),null);
});

test('construction plan markup escapes record identifiers and stale detail views render nothing',()=>{
  const f=fixture(),stale=f.current();f.record.id='construction-plan-\"><img src=x onerror=1>';
  assert.equal(constructionPlanDetails(f.state,'surface',f.tile,stale),'');
  const html=details(f);assert.doesNotMatch(html,/<img/);assert.match(html,/&quot;&gt;&lt;img src=x onerror=1&gt;/);
  assert.equal(constructionPlanDetails({},'surface',f.tile,f.current()),'');
});

test('construction plan app guard rejects detached controls and expired colony or floor captures',()=>{
  const f=fixture(),control=controlFor(f.current()),inspector={contains:()=>true},deckView={matches:()=>true};
  const context={state:f.state,siteId:'surface',selected:{site:'surface',x:12,y:13,z:0},inspectorOwner:f.state,inspectorView:{},deckView,$:()=>inspector,constructionPlanView:f.view,constructionPlanControlMatches};
  const start=app.indexOf('function currentConstructionPlanView(control) {'),end=app.indexOf('const extractionOrderDrafts',start);
  vm.runInNewContext(app.slice(start,end),context);assert.equal(context.currentConstructionPlanView(control),f.current());
  inspector.contains=()=>false;assert.equal(context.currentConstructionPlanView(control),null);inspector.contains=()=>true;
  deckView.matches=()=>false;assert.equal(context.currentConstructionPlanView(control),null);deckView.matches=()=>true;
  context.inspectorOwner={};assert.equal(context.currentConstructionPlanView(control),null);context.inspectorOwner=f.state;
  removeConstructionPlan(f.state,f.record.id);assert.equal(context.currentConstructionPlanView(control),null);
});

test('construction plan buttons dispatch shared enable/remove controls only for a current view',()=>{
  const f=fixture(),calls=[],inspector={contains:()=>true},view=f.current();let current=view;
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentConstructionPlanView:()=>current,state:f.state,
    setConstructionPlanEnabled:(state,id,enabled)=>{calls.push(['enable',id,enabled]);return {ok:true};},removeConstructionPlan:(state,id)=>{calls.push(['remove',id]);return {ok:true};},
    document:{activeElement:{blur:()=>{}}},result:()=>{},restoreConstructionPlanFocus:()=>{}};
  const start=app.indexOf("$('inspector').onclick ="),end=app.indexOf("  if(action==='extraction-enable'",start);
  vm.runInNewContext(app.slice(start,end)+'\n};',context);
  const click=control=>inspector.onclick({target:{closest:()=>control}});
  const control=controlFor(view);click(control);assert.deepEqual(calls,[['enable',f.record.id,false]]);
  control.dataset.enabled='true';click(control);assert.deepEqual(calls[1],['enable',f.record.id,true]);
  control.dataset.enabled='invalid';click(control);assert.equal(calls.length,2);
  control.dataset.action='construction-plan-remove';click(control);assert.deepEqual(calls[2],['remove',f.record.id]);
  current=null;click(control);assert.equal(calls.length,3);current=view;control.disabled=true;click(control);assert.equal(calls.length,3);
});

function mapHarness() {
  const state={sites:{surface:{id:'surface'}}},tile={terrain:'ground'},calls=[],handlers={},world={addEventListener:(name,callback)=>handlers[name]=callback};
  const context={pastTapThreshold,state,siteId:'surface',mode:'build',building:'wall',buildMaterial:'composite',deckView:{z:1,matches:()=>true},
    renderer:{screenToTile:()=>({x:12,y:13,z:1})},resourceRelocationPicker:{current:()=>null},itemRelocationPicker:{current:()=>null},crewAreaView:{paint:()=>null},
    extractionAreaView:{cancel:()=>{}},refreshExtractionArea:()=>{},$:()=>world,refresh:()=>{},result:()=>{},openDrawer:()=>{},structuralBuilding:id=>['wall','floor','door'].includes(id),
    at:()=>tile,requiresConstructionFloor,
    createConstructionPlan:(...args)=>{calls.push(['plan',...args.slice(1)]);return {ok:true};},order:(...args)=>{calls.push(['job',...args.slice(1)]);return {ok:true};}};
  const start=app.indexOf("$('world').addEventListener('pointerup'"),end=app.indexOf('function cancelMapPointer',start);
  vm.runInNewContext(app.slice(start,end),context);
  const arm=()=>{context.pointer={id:1,x:0,y:0,state,site:'surface',siteOwner:state.sites.surface,mode:context.mode,building:context.building,buildMaterial:context.buildMaterial,view:{},moved:false,button:0};};
  const click=()=>handlers.pointerup({pointerId:1,offsetX:0,offsetY:0});
  return {state,tile,calls,context,arm,click};
}

test('Build map clicks create shared plans with actual floor/material while other modes keep native jobs',()=>{
  const h=mapHarness();h.arm();h.click();assert.deepEqual(h.calls,[['plan','surface',12,13,'wall',1,'composite',3,undefined]]);
  h.context.building='battery';h.arm();h.click();assert.deepEqual(h.calls[1],['plan','surface',12,13,'battery',1,undefined,3,'composite']);
  h.context.mode='repair';h.context.building=null;h.arm();h.click();assert.deepEqual(h.calls[2],['job','surface',12,13,'repair',null,1]);
});

test('Build map clicks reject a changed colony, site owner, floor capture, building or material',()=>{
  const mutations=[h=>h.context.state={sites:h.state.sites},h=>h.context.siteId='wreck',h=>h.state.sites.surface={id:'surface'},h=>h.context.deckView.matches=()=>false,h=>h.context.building='door',h=>h.context.buildMaterial='alloy',h=>h.context.mode='inspect'];
  for(const change of mutations){const h=mapHarness();h.arm();change(h);h.click();assert.deepEqual(h.calls,[]);}
});

test('Build selection permits an installed settlement while its crew are elsewhere',()=>{
  const context={state:{sites:{remote:{settlement:true}},crew:[]},siteId:'remote',settlementSite:site=>site?.settlement===true};
  const start=app.indexOf('function buildBlock() {'),end=app.indexOf("$('build-menu').addEventListener",start);
  vm.runInNewContext(app.slice(start,end),context);assert.equal(context.buildBlock(),null);context.siteId='universe';assert.match(context.buildBlock(),/settlement-capable/);
});

function graphics() {
  const commands=[],renderer=Object.create(Renderer.prototype);
  renderer.ctx=new Proxy({},{get(target,key){return target[key]??(key==='createRadialGradient'?()=>({addColorStop(){}}):(...args)=>commands.push([key,...args]));}});
  Object.assign(renderer,{w:1440,h:1000,dpr:1,zoom:1,pan:{x:0,y:0},stars:[],cutaway:true});
  return {renderer,commands};
}

test('pending ghosts render only on the actual site/floor, remain beside independent jobs and disappear with pending intent',()=>{
  const f=fixture(),s=f.state,site=s.sites.surface;s.crew=[];s.creatures=[];
  site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(t=>({...structuredClone(t),z:1})));
  const upper={...f.record,id:'construction-plan-upper',z:1},remote={...f.record,id:'construction-plan-remote',site:'wreck'};
  s.constructionPlans.plans.push(upper,remote);s.jobs.push({id:'job-independent',site:'surface',x:12,y:13,z:1,kind:'mine',remaining:4,work:4,sources:[],materials:{}});
  const {renderer}=graphics(),drawn=[];renderer.constructionPlan=(state,owner,plan)=>drawn.push(plan.id);
  const before=JSON.stringify(s);renderer.draw(s,'surface','inspect',null,0);assert.deepEqual(drawn,[f.record.id]);
  drawn.length=0;renderer.draw(s,'surface','inspect',null,1);assert.deepEqual(drawn,[upper.id]);
  drawn.length=0;renderer.draw(s,'wreck','inspect',null,0);assert.deepEqual(drawn,[remote.id]);assert.equal(JSON.stringify(s),before);
  s.constructionPlans.plans.splice(1,1);drawn.length=0;renderer.draw(s,'surface','inspect',null,1);assert.deepEqual(drawn,[]);assert.equal(s.jobs.length,1);
});

test('plan marker draws a translucent building and distinct dashed paused/plan labels without mutating intent',()=>{
  const f=fixture(),{renderer,commands}=graphics(),ghosts=[];
  renderer.structure=(tile,...args)=>{
    ghosts.push({tile,alpha:renderer.ctx.globalAlpha});
    Renderer.prototype.structure.call(renderer,tile,...args);
  };
  const before=JSON.stringify(f.state);renderer.constructionPlan(f.state,f.state.sites.surface,f.record,20,30);
  const {tile,alpha}=ghosts[0];
  assert.equal(tile.building,'floor');assert.equal(tile.materials.structure,'composite');assert.equal(tile.z,0);
  assert.ok(alpha>0&&alpha<1);
  const floor=commands.find(c=>c[0]==='drawImage')[1].src;
  assert.ok(floor===structureURL('floor',{material:'composite',powered:false}));
  assert.ok(floor!==structureURL('floor',{material:'alloy',powered:false}),'selected material tint');
  assert.ok(commands.some(c=>c[0]==='setLineDash'&&c[1][0]===4));assert.ok(commands.some(c=>c[0]==='fillText'&&c[1]==='PLAN'));assert.equal(JSON.stringify(f.state),before);
  renderer.constructionPlan(f.state,f.state.sites.surface,{...f.record,enabled:false},20,30);assert.ok(commands.some(c=>c[0]==='fillText'&&c[1]==='PAUSED'));
});

test('construction plan focus restores only enabled controls inside an open panel',()=>{
  let closed=true,focused=0;const field={dataset:{constructionPlanFocus:'enable'},disabled:false,closest:()=>closed?{}:null,focus:()=>focused++},root={querySelectorAll:()=>[field]};
  restoreConstructionPlanFocus(root,'enable');assert.equal(focused,0);closed=false;restoreConstructionPlanFocus(root,'enable');assert.equal(focused,1);
  field.disabled=true;restoreConstructionPlanFocus(root,'enable');assert.equal(focused,1);restoreConstructionPlanFocus(root,'missing');assert.equal(focused,1);
});

test('paired floor and equipment inspection has distinct collapsed names, controls and unchanged kept material',()=>{
  const f=pairFixture(),before=JSON.stringify(f.state),html=constructionPlansDetails(f.state,'surface',f.tile,f.view);
  assert.equal((html.match(/data-construction-plan-panel/g)||[]).length,2);assert.doesNotMatch(html,/<details[^>]*\sopen[\s>]/);
  for(const record of [f.record,f.equipment]){
    assert.ok(html.includes(`data-panel-key="construction-plan-${record.id}"`));assert.ok(html.includes(`data-construction-plan-focus="${record.id}:enable"`));
    assert.ok(html.includes(`data-plan-id="${record.id}"`));
  }
  assert.match(html,/data-construction-foundation="planned"/);assert.match(html,/separate composite floor plan/);
  assert.match(html,/Equipment supplies are reserved only after the floor is complete/);assert.match(html,/removed floor plan is not recreated automatically/);
  assert.equal(JSON.stringify(f.state),before);
});

test('paired plan controls preserve the surviving identity when its sibling pauses or disappears',()=>{
  const f=pairFixture(),floor=f.current(),equipment=f.equipmentView(),floorControl=controlFor(floor),equipmentControl=controlFor(equipment),selected={site:'surface',x:12,y:13,z:0};
  assert.notEqual(floor.owner,equipment.owner);assert.equal(constructionPlanControlMatches(floorControl,equipment,'surface',selected),false);
  setConstructionPlanEnabled(f.state,f.record.id,false);
  assert.equal(f.equipmentView(),equipment);assert.equal(constructionPlanControlMatches(equipmentControl,equipment,'surface',selected),true);
  assert.equal(constructionPlanControlMatches(floorControl,floor,'surface',selected),false);
  removeConstructionPlan(f.state,f.record.id);
  assert.equal(f.equipmentView(),equipment);assert.equal(constructionPlanControlMatches(equipmentControl,equipment,'surface',selected),true);
  assert.equal(f.view.current(f.state,'surface',12,13,0,f.record.id),null);
  const index=f.state.constructionPlans.plans.indexOf(f.equipment);f.state.constructionPlans.plans[index]={...f.equipment};
  assert.equal(constructionPlanControlMatches(equipmentControl,equipment,'surface',selected),false);assert.notEqual(f.equipmentView().owner,equipment.owner);
});

test('paired app control lookup addresses the requested plan after its sibling disappears',()=>{
  const f=pairFixture(),floor=controlFor(f.current()),equipment=controlFor(f.equipmentView()),inspector={contains:()=>true};
  const context={state:f.state,siteId:'surface',selected:{site:'surface',x:12,y:13,z:0},inspectorOwner:f.state,inspectorView:{},deckView:{matches:()=>true},$:()=>inspector,constructionPlanView:f.view,constructionPlanControlMatches};
  const start=app.indexOf('function currentConstructionPlanView(control) {'),end=app.indexOf('const extractionOrderDrafts',start);
  vm.runInNewContext(app.slice(start,end),context);
  assert.equal(context.currentConstructionPlanView(floor).record,f.record);assert.equal(context.currentConstructionPlanView(equipment).record,f.equipment);
  removeConstructionPlan(f.state,f.record.id);assert.equal(context.currentConstructionPlanView(floor),null);assert.equal(context.currentConstructionPlanView(equipment).record,f.equipment);
});

test('equipment inspection distinguishes a removed prerequisite from an active paid floor job',()=>{
  const f=pairFixture();removeConstructionPlan(f.state,f.record.id);
  let html=constructionPlanDetails(f.state,'surface',f.tile,f.equipmentView());
  assert.match(html,/data-construction-foundation="missing"/);assert.match(html,/Add a floor plan at this tile/);
  const result=order(f.state,'surface',12,13,'build','floor',0,'composite');assert.equal(result.ok,true,result.message);
  html=constructionPlanDetails(f.state,'surface',f.tile,f.equipmentView());
  assert.match(html,/data-construction-foundation="active"/);assert.match(html,/paid composite floor job to finish/);assert.match(html,/data-foundation-job="job-/);assert.doesNotMatch(html.replace(/<[^>]+>/g,''),/job-\d+|construction-plan-\d+/);
});

test('Build equipment explains selected extra floor cost and omits its prerequisite request on an actual floor',()=>{
  for(const material of ['alloy','composite']){
    const cost=constructionFoundationCost('battery',material);
    assert.ok(cost.includes(`(${material} floor)`));
    for(const [resource,amount] of Object.entries(constructionSpec('floor',material).cost))assert.ok(cost.includes(`${amount} ${resource}`));
  }
  assert.equal(constructionFoundationCost('wall','composite'),'');
  const h=mapHarness();h.context.building='battery';h.arm();h.click();assert.equal(h.calls[0].at(-1),'composite');
  h.tile.terrain='floor';h.arm();h.click();assert.deepEqual(h.calls[1],['plan','surface',12,13,'battery',1,undefined,3,undefined]);
  const battery=buildingCard('battery','composite'),wall=buildingCard('wall','composite');
  assert.ok(battery.includes('If missing, add 1 alloy · 1 component for the composite floor'));
  assert.ok(battery.includes(`src="${structureURL('battery')}"`));
  assert.ok(!wall.includes('If missing, add'));
  assert.ok(wall.includes(`src="${structureURL('wall',{material:'composite'})}"`));
});

test('paired markers show both intents on their actual floor with separate floor and equipment labels',()=>{
  const f=pairFixture(),s=f.state;s.crew=[];s.creatures=[];const site=s.sites.surface;
  site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(t=>({...structuredClone(t),z:1})));
  const {renderer}=graphics(),drawn=[];renderer.constructionPlan=(state,owner,plan,x,y,paired)=>drawn.push([plan.id,paired]);
  renderer.draw(s,'surface','inspect',null,0);assert.deepEqual(drawn,[[f.record.id,true],[f.equipment.id,true]]);
  drawn.length=0;renderer.draw(s,'surface','inspect',null,1);assert.deepEqual(drawn,[]);
  const marks=graphics();marks.renderer.structure=()=>{};marks.renderer.constructionPlan(s,site,f.record,20,30,true);marks.renderer.constructionPlan(s,site,f.equipment,20,30,true);
  const labels=marks.commands.filter(c=>c[0]==='fillText');assert.ok(labels.some(c=>c[1]==='FLOOR PLAN'&&c[3]===47));assert.ok(labels.some(c=>c[1]==='PLAN'&&c[3]===16));
  removeConstructionPlan(s,f.equipment.id);drawn.length=0;renderer.draw(s,'surface','inspect',null,0);assert.deepEqual(drawn,[[f.record.id,false]]);
});

test('paired focus restoration never selects a sibling with the same button purpose',()=>{
  let chosen=null;const fields=['floor','equipment'].map(id=>({dataset:{constructionPlanFocus:`${id}:enable`},disabled:false,closest:()=>null,focus:()=>chosen=id}));
  restoreConstructionPlanFocus({querySelectorAll:()=>fields},'equipment:enable');assert.equal(chosen,'equipment');
  chosen=null;restoreConstructionPlanFocus({querySelectorAll:()=>[fields[0]]},'equipment:enable');assert.equal(chosen,null);
});
