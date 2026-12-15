import test from 'node:test';
import {createMapCursor,pastTapThreshold} from '../src/map-input.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { createCrewAreaView, crewAreaEditor, crewAreaDetails, restoreCrewAreaFocus } from '../src/crew-area-panels.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
function area(s,site='surface',name='Workshop') { const r=executeAction(s,'area.create',{site,name},'player');assert.equal(r.ok,true);return r.areaId; }

test('areas and crew assignment panels start collapsed without initializing simulation state',()=>{
  const s=createGame(188),view=createCrewAreaView(),before=serialize(s);
  const html=crewAreaEditor(s,'surface',0,view.current(s,'surface'));
  assert.match(html,/<details data-panel-key="crew-areas" data-crew-areas><summary/);
  assert.doesNotMatch(html,/<details[^>]* open/);assert.match(html,/No area selected/);
  assert.match(html,/data-simulation-action="area.create"/);
  const crew=crewAreaDetails(s,s.crew[0],view.crewDraft(s,s.crew[0].id));
  assert.match(crew,/Work & shelter/);assert.match(crew,/Unrestricted/);assert.match(crew,/Unassigned/);
  assert.match(crew,/data-simulation-action="crew.areas"/);
  assert.equal(serialize(s),before);assert.equal(Object.hasOwn(s,'crewAreas'),false);
});

test('current-site selection exposes explicit cell and room controls while other sites remain separate',()=>{
  const s=createGame(188),view=createCrewAreaView(),id=area(s),remote=area(s,'wreck','Remote room');
  assert.equal(executeAction(s,'area.paint',{area:id,cells:[{x:10,y:10,z:0}],add:true},'player').ok,true);
  view.select(s,'surface',id);view.setPaint(s,'surface',0,true);
  const before=serialize(s),html=crewAreaEditor(s,'surface',0,view.current(s,'surface'),view.paint(s,'surface',0),{site:'surface',x:10,y:10,z:0});
  assert.match(html,/1 cells total · 1 on floor 0/);assert.match(html,/Adding hexes on floor 0/);
  assert.match(html,/data-area-focus="room-add" >Add selected room/);
  assert.match(html,/Work areas limit routine work destinations/);assert.match(html,/Supply routes and personal needs may leave/);
  assert.doesNotMatch(html,/Remote room/);assert.equal(serialize(s),before);
  view.select(s,'surface',remote);assert.equal(view.selected(s,'surface'),null);
  assert.match(crewAreaEditor(s,'universe',0,view.current(s,'universe')),/Select a physical site/);
});

test('painting and overlays cannot leak across floors, sites, removal or colony replacement',()=>{
  const s=createGame(188),view=createCrewAreaView(),id=area(s);
  executeAction(s,'area.paint',{area:id,cells:[{x:10,y:10,z:0}],add:true},'player');
  view.select(s,'surface',id);assert.deepEqual(view.setPaint(s,'surface',0,false),{area:id,site:'surface',z:0,add:false});
  assert.equal(view.paint(s,'surface',1),null);assert.equal(view.overlay(s,'surface',1).cells.length,0);
  view.setPaint(s,'surface',0,true);assert.equal(view.paint(s,'wreck',0),null);assert.equal(view.overlay(s,'wreck',0),null);
  const overlay=view.overlay(s,'surface',0);overlay.cells[0].x=999;assert.equal(s.crewAreas.areas[0].cells[0].x,10);
  view.setPaint(s,'surface',0,true);assert.equal(executeAction(s,'area.remove',{area:id},'player').ok,true);
  assert.equal(view.paint(s,'surface',0),null);assert.equal(view.selected(s,'surface'),null);
  const replacement=createGame(188);assert.equal(view.current(replacement,'surface').area,null);assert.equal(view.paint(replacement,'surface',0),null);
});

test('crew selectors preserve explicit assignments and show pending shelter without claiming safety',()=>{
  const s=createGame(188),view=createCrewAreaView(),id=area(s,'surface','Empty shelter'),crew=s.crew[0];
  assert.equal(executeAction(s,'crew.areas',{crew:crew.id,workArea:id,shelterArea:id},'player').ok,true);
  assert.equal(executeAction(s,'crew.shelter',{crewIds:[crew.id],enabled:true},'player').ok,true);
  const before=serialize(s),html=crewAreaDetails(s,crew,view.crewDraft(s,crew.id));
  assert.match(html,/requested/);assert.match(html,/Currently safe cells<\/dt><dd>0/);
  assert.match(html,/At a safe cell<\/dt><dd>No/);assert.match(html,/not an endurance promise/);
  assert.equal(serialize(s),before);
  assert.equal(executeAction(s,'crew.shelter',{crewIds:[crew.id],enabled:false},'player').ok,true);
  assert.match(crewAreaDetails(s,crew,view.crewDraft(s,crew.id)),/data-crew-shelter-status>Inactive/);
  assert.equal(crew.areaPolicy.shelterArea,id);
});

test('area-wide buttons count only living assigned crew and removal clears stale assignment drafts',()=>{
  const s=createGame(188),view=createCrewAreaView(),id=area(s);
  for(const crew of s.crew.slice(0,2))executeAction(s,'crew.areas',{crew:crew.id,workArea:null,shelterArea:id},'player');
  s.crew[1].health=0;view.select(s,'surface',id);
  assert.match(crewAreaEditor(s,'surface',0,view.current(s,'surface')),/1 living crew assigned here for shelter/);
  const draft=view.crewDraft(s,s.crew[0].id);draft.workArea=id;draft.dirty=true;
  executeAction(s,'area.remove',{area:id},'player');
  const cleared=view.crewDraft(s,s.crew[0].id);assert.equal(cleared.workArea,'');assert.equal(cleared.shelterArea,'');
  assert.doesNotMatch(crewAreaDetails(s,s.crew[1],view.crewDraft(s,s.crew[1].id)),/data-crew-area-form/);
});

test('draft names and crew choices remain private while focus falls back after removal',()=>{
  const s=createGame(188),view=createCrewAreaView(),before=serialize(s);
  view.current(s,'surface').name='Unsubmitted area';const draft=view.crewDraft(s,s.crew[0].id);draft.workArea='draft-only';draft.dirty=true;
  assert.equal(view.current(s,'surface').name,'Unsubmitted area');assert.equal(serialize(s),before);
  assert.equal(view.current(createGame(188),'surface').name,'');
  let focused;const control=key=>({dataset:{areaFocus:key},focus:()=>{focused=key;}}),root={querySelectorAll:()=>[control('summary'),control('name')]};
  restoreCrewAreaFocus(root,'name');assert.equal(focused,'name');restoreCrewAreaFocus(root,'remove');assert.equal(focused,'summary');
  assert.match(app,/paintCrewArea\(state, painting\.area, \[\{ x: pos\.x, y: pos\.y, z: pos\.z \}\], painting\.add\)/);
  // Reuse the map-event VM boundary: a drag pans, while a primary click paints once.
  const handlers={},paints=[],world={focus(){},setPointerCapture(){},addEventListener:(name,callback)=>handlers[name]=callback},renderer={pan:{x:0,y:0},screenToTile:(x,y)=>({x,y,z:0})};
  const context={$:()=>world,state:s,siteId:'surface',mode:'inspect',building:null,buildMaterial:'alloy',deckView:{capture:()=>({site:'surface',z:0,revision:0}),matches:()=>true,z:0},renderer,
    pastTapThreshold,mapCursor:createMapCursor(renderer,{}),
    extractionAreaView:{begin:()=>false,cancel(){}},refreshExtractionArea(){},result(){},refresh(){},resourceRelocationPicker:{current:()=>null},itemRelocationPicker:{current:()=>null},
    crewAreaView:{paint:()=>({area:'draft-area',add:true})},paintCrewArea:(state,area,cells,add)=>{paints.push({area,cells:Array.from(cells,cell=>({...cell})),add});return {ok:true};}};
  const start=app.indexOf('let pointer = null;'),end=app.indexOf("$('inspector').addEventListener('keydown'",start);vm.runInNewContext(app.slice(start,end),context);
  const event=(x,y,button=0)=>({pointerId:1,isPrimary:true,offsetX:x,offsetY:y,button});
  handlers.pointerdown(event(4,10));handlers.pointermove(event(24,30));handlers.pointerup(event(24,30));assert.deepEqual(renderer.pan,{x:20,y:20});assert.equal(paints.length,0);
  handlers.pointerdown(event(4,10));handlers.pointerup(event(4,10));handlers.pointerup(event(4,10));assert.deepEqual(paints,[{area:'draft-area',cells:[{x:4,y:10,z:0}],add:true}]);
  handlers.pointerdown(event(4,10,2));handlers.pointerup(event(4,10,2));assert.equal(paints.length,1);
  assert.match(app,/e\.key === 'Escape' && crewAreaView\.paint/);
  assert.match(app,/form:not\(\[data-simulation-action\]\)/);
});
