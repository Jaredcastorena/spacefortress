import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { crewShiftStatus } from '../src/crew-shifts.js';
import { daylightStatus } from '../src/daylight.js';
import { planetDefinitions, siteDefinitions } from '../src/region.js';
import { crewDetails } from '../src/crew-panels.js';
import { createCrewShiftView, crewShiftControlMatches, crewShiftDetails, restoreCrewShiftFocus } from '../src/crew-shift-panels.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
function fixture() {
  const state=createGame(128),crew=state.crew[0],views=createCrewShiftView();
  return {state,crew,views,view:views.current(state,crew),bindings:controlBindings(()=>state)};
}
const render=f=>crewShiftDetails(f.state,f.crew,f.views.current(f.state,f.crew));
const buttonFor=(view,shift='day')=>({dataset:{action:'crew-shift',crewShiftOwner:String(view.owner),crew:view.crew.id,site:view.site,z:String(view.z),shift},disabled:false});
function remoteResident(f) {
  const id=Object.values(siteDefinitions(f.state)).find(def=>def.template==='outcrop').id;
  f.crew.site=id;f.state.outposts[id].established=true;f.state.outposts[id].residents=[f.crew.id];return id;
}

test('work shifts are folded inside the existing crew inspector and viewing does not create a policy',()=>{
  const f=fixture(),before=JSON.stringify(f.state),panel=render(f),html=crewDetails(f.crew,'Surface',f.state.crew,20,[],f.state.tick,'',true,'','',panel);
  assert.match(html,/<details data-panel-key="crew-shift-[^"]+" data-crew-shift-panel><summary/);assert.doesNotMatch(panel,/<details[^>]* open/);
  assert.match(panel,/Work shift<\/summary>/);assert.match(panel,/data-crew-shift-assignment="any">Any time/);
  assert.equal((panel.match(/data-simulation-action="crew.shift"/g)||[]).length,3);
  for(const shift of ['any','day','night'])assert.ok(panel.includes(`data-shift="${shift}"`));
  assert.match(panel,/data-shift="any"[^>]*aria-pressed="true"/);assert.doesNotMatch(panel,/<button[^>]* disabled/);
  assert.match(html,/PERSONAL LIFE/);assert.match(html,/SKILLS &amp; LABOR|SKILLS & LABOR/);
  assert.equal(Object.hasOwn(f.crew,'workShift'),false);assert.equal(JSON.stringify(f.state),before);
});

test('shift duty and local clock follow current daylight without silently changing the selected shift',()=>{
  const f=fixture();assert.equal(f.bindings.setCrewShift(f.state,f.crew.id,'day').ok,true);
  f.state.tick=0;let status=crewShiftStatus(f.state,f.crew),before=JSON.stringify(f.state),html=render(f);
  assert.equal(status.daylight,true);assert.match(html,/Daylight · Night in 220 ticks/);assert.match(html,/On duty · schedule permits work/);assert.equal(JSON.stringify(f.state),before);
  f.state.tick=220;status=crewShiftStatus(f.state,f.crew);before=JSON.stringify(f.state);html=render(f);
  assert.equal(status.daylight,false);assert.match(html,/Night · Daylight in 80 ticks/);assert.match(html,/Off duty · outside scheduled shift/);
  assert.match(html,/data-crew-shift-assignment="day">Day shift/);assert.match(html,/data-shift="day"[^>]*aria-pressed="true"/);assert.equal(JSON.stringify(f.state),before);
});

test('manual rest and focus on work remain independent of the assigned shift',()=>{
  const f=fixture();f.state.tick=0;f.crew.life.policy='rest';
  assert.equal(f.bindings.setCrewShift(f.state,f.crew.id,'day').ok,true);assert.equal(f.crew.life.policy,'rest');
  let html=render(f);assert.match(html,/Off duty · manual rest/);assert.match(html,/<dt>Personal routine<\/dt><dd>Off duty/);
  assert.match(html,/data-crew-shift-assignment="day">Day shift/);
  assert.equal(f.bindings.setCrewShift(f.state,f.crew.id,'any').ok,true);assert.equal(f.crew.life.policy,'rest');assert.equal(Object.hasOwn(f.crew,'workShift'),false);
  assert.match(render(f),/Off duty · manual rest/);
  f.crew.life.policy='work';assert.equal(f.bindings.setCrewShift(f.state,f.crew.id,'night').ok,true);
  html=render(f);assert.match(html,/Off duty · outside scheduled shift/);assert.match(html,/<dt>Personal routine<\/dt><dd>Focus on work/);
  assert.match(html,/Changing a shift keeps the personal routine unchanged/);assert.match(html,/Focus on work does not override a shift/);
  assert.match(html,/Already paid ingredients and work progress are retained/);assert.equal(f.crew.life.policy,'work');
});

test('actual remote residents use their planet clock and explicit floor in enabled controls',()=>{
  const f=fixture(),site=remoteResident(f),clock=daylightStatus(f.state,site);
  f.state.tick=(clock.daylightTicks-clock.offset+clock.period)%clock.period;
  const native=f.state.sites[site];native.levels.push({z:1,name:'Upper'});native.tiles.push(...native.tiles.map(tile=>({...structuredClone(tile),z:1})));f.crew.z=1;
  assert.equal(f.bindings.setCrewShift(f.state,f.crew.id,'night').ok,true);
  const status=crewShiftStatus(f.state,f.crew),before=JSON.stringify(f.state),html=render(f);
  assert.equal(status.daylight,false);assert.ok(html.includes(planetDefinitions(f.state)[status.planetId].name));
  assert.ok(html.includes(`Night · Daylight in ${status.ticksUntilChange} ticks`));assert.match(html,/On duty · schedule permits work/);
  assert.ok(html.includes(`data-site="${site}" data-z="1"`));assert.doesNotMatch(html,/<button[^>]* disabled/);
  assert.equal(JSON.stringify(f.state),before);
});

test('visitors, transit and deceased crew retain visible settings but cannot change them',()=>{
  const f=fixture();assert.equal(f.bindings.setCrewShift(f.state,f.crew.id,'day').ok,true);
  f.crew.site='wreck';let html=render(f);assert.equal((html.match(/<button[^>]* disabled/g)||[]).length,3);
  assert.match(html,/Travel and visiting crew are read only/);assert.match(html,/data-crew-shift-assignment="day">Day shift/);
  assert.equal(crewShiftControlMatches(buttonFor(f.views.current(f.state,f.crew)),f.views.current(f.state,f.crew)),false);
  f.crew.site='transit';html=render(f);assert.match(html,/No local planet clock/);assert.match(html,/Off duty · no local clock/);
  assert.equal((html.match(/<button[^>]* disabled/g)||[]).length,3);
  f.crew.site='surface';f.crew.health=0;html=render(f);assert.match(html,/data-crew-shift-duty="deceased">Deceased/);assert.match(html,/only be changed for living crew/);
  assert.equal((html.match(/<button[^>]* disabled/g)||[]).length,3);
  assert.equal(crewShiftDetails(f.state,{...f.crew}),'');
});

test('shift view ownership changes with colony, crew identity, actual site and floor',()=>{
  const f=fixture(),{state,crew,views,view}=f;crew.x++;
  assert.equal(views.current(state,crew),view,'ordinary walking within the floor retains crew control ownership');
  crew.z=1;let next=views.current(state,crew);assert.notEqual(next.owner,view.owner);assert.equal(crewShiftDetails(state,crew,view),'');
  const floorOwner=next.owner;crew.site='wreck';next=views.current(state,crew);assert.notEqual(next.owner,floorOwner);
  const replaced={...crew};state.crew[0]=replaced;const replacement=views.current(state,replaced);assert.notEqual(replacement.owner,next.owner);
  assert.equal(views.current(state,crew),null);assert.equal(crewShiftDetails(state,replaced,next),'');
  const other=createGame(128);assert.notEqual(views.current(other,other.crew[0]).owner,replacement.owner);
});

test('shift button guards reject stale identity, location, unknown choices and readonly controls',()=>{
  const f=fixture(),button=buttonFor(f.view);assert.equal(crewShiftControlMatches(button,f.view),true);
  for(const [key,value] of [['crewShiftOwner','old'],['crew','crew-other'],['site','wreck'],['z','1'],['shift','always']])
    assert.equal(crewShiftControlMatches({dataset:{...button.dataset,[key]:value}},f.view),false,key);
  assert.equal(crewShiftControlMatches({...button,disabled:true},f.view),false);assert.equal(crewShiftControlMatches(button,null),false);
  f.crew.health=0;assert.equal(crewShiftControlMatches(button,f.view),false);f.crew.health=100;
  f.crew.site='transit';assert.equal(crewShiftControlMatches(button,f.view),false);
});

test('app shift guard rejects detached controls, old worlds, changed selection and stale floor captures',()=>{
  const f=fixture(),button=buttonFor(f.view),inspector={contains:()=>true},deckView={matches:()=>true};
  const context={state:f.state,selected:{crew:f.crew.id},inspectorOwner:f.state,inspectorView:{},deckView,$:()=>inspector,crewShiftView:f.views,crewShiftControlMatches};
  const start=app.indexOf('function currentCrewShiftView(control) {'),end=app.indexOf('const productionPowerReserveDrafts',start);vm.runInNewContext(app.slice(start,end),context);
  assert.equal(context.currentCrewShiftView(button),f.view);
  inspector.contains=()=>false;assert.equal(context.currentCrewShiftView(button),null);inspector.contains=()=>true;
  deckView.matches=()=>false;assert.equal(context.currentCrewShiftView(button),null);deckView.matches=()=>true;
  context.inspectorOwner={};assert.equal(context.currentCrewShiftView(button),null);context.inspectorOwner=f.state;
  context.selected={crew:f.state.crew[1].id};assert.equal(context.currentCrewShiftView(button),null);context.selected={crew:f.crew.id};
  f.crew.z=1;assert.equal(context.currentCrewShiftView(button),null);
});

test('app shift click calls the shared control binding and never edits the personal routine directly',()=>{
  const f=fixture(),button=buttonFor(f.view,'night'),inspector={contains:()=>true},calls=[];button.closest=()=>button;
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentCrewShiftView:()=>f.view,setCrewShift:(...args)=>{calls.push(args);return {ok:true};},state:f.state,document:{activeElement:{blur:()=>{}}},result:()=>{},restoreCrewShiftFocus:()=>{}};
  const start=app.indexOf("$('inspector').onclick ="),end=app.indexOf("  if (action === 'depot-reserve-clear')",start),handler=app.slice(start,end);vm.runInNewContext(handler+'\n};',context);
  const before=JSON.stringify(f.crew.life);inspector.onclick({target:button});assert.equal(calls.length,1);
  assert.equal(calls[0][0],f.state);assert.deepEqual(calls[0].slice(1),[f.crew.id,'night']);assert.equal(JSON.stringify(f.crew.life),before);
  button.dataset.shift='any';inspector.onclick({target:button});assert.equal(calls[1][2],'any');
  context.currentCrewShiftView=()=>null;inspector.onclick({target:button});assert.equal(calls.length,2);
  assert.match(app,/setLifePolicy, setCrewShift\b[^}]*\} = controlBindings/);assert.doesNotMatch(handler,/life\.policy\s*=/);
});

test('crew shift focus stays in an open panel and summary Space does not pause the simulation',()=>{
  let focused=null,closed=false;const field=key=>({dataset:{crewShiftFocus:key},disabled:false,closest:()=>closed?{}:null,focus:()=>{focused=key;}});
  const summary=field('summary'),day=field('day'),inspector={querySelectorAll:()=>[summary,day]};
  restoreCrewShiftFocus(inspector,'day');assert.equal(focused,'day');closed=true;focused=null;
  restoreCrewShiftFocus(inspector,'day');assert.equal(focused,null);restoreCrewShiftFocus(inspector,'night');assert.equal(focused,'summary');
  closed=false;day.disabled=true;restoreCrewShiftFocus(inspector,'day');assert.equal(focused,'summary');
  assert.match(app,/restoreCrewShiftFocus\(\$\('inspector'\), crewShiftFocus\)/);
  assert.match(app,/e\.target\.dataset\.crewShiftFocus.*e\.code === 'Space'.*e\.stopPropagation\(\)/);
  assert.match(app,/crewShiftDetails\(state,c,crewShiftView\.current\(state,c\)\)/);
});
