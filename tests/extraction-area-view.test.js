import test from 'node:test';
import {createMapCursor,pastTapThreshold} from '../src/map-input.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { createExtractionAreaView, extractionAreaEditor, extractionAreaFormValue, extractionAreaPreviewText } from '../src/extraction-area-view.js';

const token={site:'surface',z:0,revision:1},event={pointerId:7,button:0,isPrimary:true,shiftKey:true};
function fixture(){
  const state=createGame(107),view=createExtractionAreaView(),site=state.sites.surface;
  for(const [x,y,terrain]of [[4,10,'ore'],[5,10,'rock'],[4,11,'ground'],[5,11,'ground']]){const tile=at(site,x,y);tile.building=null;tile.terrain=terrain;delete tile.deposit;}
  return {state,view,bindings:controlBindings(()=>state)};
}
const current=f=>f.view.current(f.state,'surface',token,'mine');
const begin=(f,e=event,p={x:4,y:10,z:0})=>f.view.begin(f.state,'surface',token,'mine',e,p);
const finish=(f,dispatch,e=event,p={x:5,y:11,z:0})=>f.view.finish(f.state,'surface',token,'mine',e,p,dispatch);
function options(f,changes){const c=current(f);return f.view.setOptions(f.state,'surface',token,'mine',c.owner,{...c.draft,...changes});}

test('area extraction settings are collapsed, finite and touch-accessible with no persistent state',()=>{
  const f=fixture(),before=JSON.stringify(f.state),c=current(f),html=extractionAreaEditor(c);
  assert.match(html,/<details data-extraction-area-panel><summary>Area extraction/);assert.doesNotMatch(html,/<details[^>]* open/);
  assert.match(html,/type="checkbox" name="extraction-area-enabled"/);assert.match(html,/Exhaust each current source/);assert.match(html,/min="1" max="1000" step="1"/);
  assert.match(html,/Existing orders are never edited/);assert.match(html,/Right or middle drag still pans/);
  for(const kind of ['all','ice','ore','rock','salvage','volatile'])assert.ok(html.includes(`value="${kind}"`));
  assert.equal(f.state.extractionOrders,undefined);assert.equal(JSON.stringify(f.state),before);
});

test('area extraction previews actual matching hexes and normalized reverse geometry without mutating simulation',()=>{
  const f=fixture(),before=JSON.stringify(f.state);assert.equal(begin(f,event,{x:5,y:11,z:0}),true);
  f.view.move(f.state,'surface',token,'mine',event,{x:4,y:10,z:0});const preview=current(f).preview;
  assert.equal(preview.ok,true);assert.deepEqual(preview.from,{x:4,y:10});assert.deepEqual(preview.to,{x:5,y:11});
  assert.deepEqual(preview.targets.map(t=>[t.x,t.y,t.kind]),[[4,10,'ore'],[5,10,'rock']]);assert.equal(preview.createCount,2);assert.equal(preview.ignored,2);
  const overlay=f.view.overlay(f.state,'surface',token,'mine');assert.equal(overlay.cells.length,4);assert.equal(overlay.cells.filter(c=>c.matched).length,2);
  assert.equal(JSON.stringify(f.state),before);assert.equal(f.state.extractionOrders,undefined);
});

test('area extraction preview distinguishes kept orders and totals only new requests',()=>{
  const f=fixture();assert.equal(f.bindings.configureExtractionOrder(f.state,'surface',4,10,'count',3,3,0).ok,true);
  options(f,{mode:'count',count:'2'});const before=JSON.stringify(f.state);begin(f);f.view.move(f.state,'surface',token,'mine',event,{x:5,y:10,z:0});
  const preview=current(f).preview;assert.equal(preview.keepCount,1);assert.equal(preview.createCount,1);assert.equal(preview.totalBatches,2);
  const overlay=f.view.overlay(f.state,'surface',token,'mine');assert.equal(overlay.cells[0].kept,true);assert.equal(overlay.cells[1].kept,false);
  assert.match(extractionAreaPreviewText(preview),/1 existing orders kept/);assert.equal(JSON.stringify(f.state),before);
});

test('area extraction selects only Shift or enabled primary gestures and leaves other drags for panning',()=>{
  const f=fixture();assert.equal(begin(f,{...event,shiftKey:false}),false);
  assert.equal(begin(f,{...event,button:1}),false);assert.equal(begin(f,{...event,button:2}),false);assert.equal(begin(f,{...event,isPrimary:false}),false);
  assert.equal(f.view.begin(f.state,'surface',token,'inspect',event,{x:4,y:10,z:0}),false);
  assert.equal(options(f,{enabled:true}),true);assert.equal(begin(f,{...event,shiftKey:false}),true);
  assert.equal(begin(f),false);f.view.cancel();assert.equal(current(f).dragging,false);
});

test('area extraction cancels stale colony, site, floor, deck revision and mode releases',()=>{
  for(const change of ['state','site','floor','revision','mode']){
    const f=fixture();begin(f);let calls=0;
    const state=change==='state'?{...f.state}:f.state,site=change==='site'?'wreck':'surface',view={...token,...(change==='site'?{site:'wreck'}:{}),...(change==='floor'?{z:1}:{}),...(change==='revision'?{revision:2}:{})};
    const result=f.view.finish(state,site,view,change==='mode'?'inspect':'mine',event,{x:5,y:10,z:view.z},()=>{calls++;});
    assert.equal(result,null,change);assert.equal(calls,0,change);
  }
});

test('area extraction ignores unrelated pointer events and commits once through explicit shared arguments',()=>{
  const f=fixture(),calls=[];options(f,{mode:'count',count:'4',priority:'5',kind:'ore'});begin(f);
  assert.equal(f.view.move(f.state,'surface',token,'mine',{...event,pointerId:8},{x:5,y:11,z:0}),false);
  assert.equal(finish(f,()=>calls.push('wrong'),{...event,pointerId:8}),null);assert.equal(current(f).dragging,true);
  const dispatch=(...args)=>{calls.push(args.slice(1));return {ok:true,created:['extraction-order-1'],kept:[]};};
  assert.equal(finish(f,dispatch).ok,true);assert.equal(finish(f,dispatch),null);
  assert.deepEqual(calls,[['surface',{x:4,y:10},{x:5,y:11},'count',4,5,0,'ore']]);
});

test('area extraction supports a single cell and snapshots exhaust without a count argument',()=>{
  const f=fixture();begin(f);const calls=[];
  finish(f,(...args)=>{calls.push(args.slice(1));return {ok:true};},event,{x:4,y:10,z:0});
  assert.deepEqual(calls,[['surface',{x:4,y:10},{x:4,y:10},'exhaust',undefined,3,0,'all']]);
});

test('area extraction cancellation, outside releases and wrong-button releases cannot leave a latent commit',()=>{
  const f=fixture();let calls=0;const dispatch=()=>{calls++;return {ok:true};};
  begin(f);f.view.cancel(8);assert.equal(current(f).dragging,true);f.view.cancel(7);assert.equal(finish(f,dispatch),null);
  begin(f);f.view.move(f.state,'surface',token,'mine',event,null);assert.match(extractionAreaPreviewText(current(f).preview),/Blocked: Move back/);
  assert.equal(finish(f,dispatch,event,null).ok,false);assert.equal(current(f).dragging,false);
  begin(f);assert.equal(finish(f,dispatch,{...event,button:2}),null);assert.equal(current(f).dragging,false);assert.equal(calls,0);
});

test('area extraction settings reject stale controls and cancel an in-progress gesture when changed',()=>{
  const f=fixture(),c=current(f);begin(f);assert.equal(options(f,{kind:'ore'}),true);assert.equal(current(f).dragging,false);
  assert.equal(f.view.setOptions(f.state,'surface',{...token,revision:2},'mine',c.owner,c.draft),false);
  assert.equal(options(f,{priority:'2'}),false);assert.equal(options(f,{kind:'unknown'}),false);assert.equal(options(f,{mode:'forever'}),false);
  const fields={'extraction-area-enabled':{checked:true},'extraction-area-mode':{value:'count'},'extraction-area-count':{value:'2'},'extraction-area-priority':{value:'1'},'extraction-area-kind':{value:'ice'}};
  assert.deepEqual(extractionAreaFormValue({elements:fields}),{enabled:true,mode:'count',count:'2',priority:'1',kind:'ice'});
});

test('area extraction blocked preview stays visible and rejected shared commit preserves state',()=>{
  const f=fixture();options(f,{kind:'ice'});const before=JSON.stringify(f.state);begin(f);f.view.move(f.state,'surface',token,'mine',event,{x:5,y:11,z:0});
  assert.equal(current(f).preview.ok,false);const overlay=f.view.overlay(f.state,'surface',token,'mine');assert.equal(overlay.ok,false);assert.equal(overlay.cells.length,4);
  assert.match(extractionAreaPreviewText(current(f).preview),/^Blocked:/);
  assert.equal(finish(f,f.bindings.configureExtractionArea).ok,false);assert.equal(JSON.stringify(f.state),before);
});

test('area extraction shared commit creates persistent target orders with no immediate physical work',()=>{
  const f=fixture(),beforeOre=at(f.state.sites.surface,4,10).terrain,beforeJobs=f.state.jobs.length;
  begin(f);const result=finish(f,f.bindings.configureExtractionArea,event,{x:5,y:10,z:0});
  assert.equal(result.ok,true);assert.equal(result.created.length,2);assert.equal(f.state.jobs.length,beforeJobs);
  assert.equal(at(f.state.sites.surface,4,10).terrain,beforeOre);assert.equal(f.state.tick,0);assert.equal(current(f).dragging,false);
});

test('map pointer integration preserves pan, single Dig and one guarded area commit',()=>{
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8'),start=app.indexOf('let pointer = null;'),end=app.indexOf("$('inspector').addEventListener('keydown'",start),f=fixture(),handlers={},calls=[],world={focus:()=>{},setPointerCapture:()=>{},addEventListener:(name,fn)=>handlers[name]=fn};
  const renderer={pan:{x:0,y:0},screenToTile:(x,y)=>({x,y,z:0})},context={$:()=>world,state:f.state,siteId:'surface',mode:'mine',building:null,buildMaterial:'alloy',deckView:{capture:()=>({...token}),matches:v=>v.revision===token.revision,z:0},renderer,extractionAreaView:f.view,refreshExtractionArea:()=>{},configureExtractionArea:(...args)=>{calls.push(['area',args.slice(1)]);return {ok:true,created:['a'],kept:[]};},result:()=>{},refresh:()=>{},order:(...args)=>{calls.push(['single',args.slice(1)]);return {ok:true};},resourceRelocationPicker:{current:()=>null},itemRelocationPicker:{current:()=>null},crewAreaView:{paint:()=>null},openDrawer:()=>{}};
  context.mapCursor=createMapCursor(renderer,{});
  context.pastTapThreshold=pastTapThreshold;
  vm.runInNewContext(app.slice(start,end),context);
  const e=(x,y,extra={})=>({...event,offsetX:x,offsetY:y,shiftKey:false,...extra});
  handlers.pointerdown(e(4,10));handlers.pointermove(e(24,30));handlers.pointerup(e(24,30));assert.deepEqual(renderer.pan,{x:20,y:20});assert.equal(calls.length,0);
  handlers.pointerdown(e(4,10));handlers.pointerup(e(4,10));assert.equal(calls[0][0],'single');assert.equal(calls[0][1][3],'mine');
  handlers.pointerdown(e(4,10,{shiftKey:true}));handlers.pointermove(e(5,11));handlers.pointerup(e(5,11));handlers.pointerup(e(5,11));assert.equal(calls.filter(c=>c[0]==='area').length,1);
  handlers.pointerdown(e(4,10,{shiftKey:true}));handlers.pointercancel(e(4,10));handlers.pointerup(e(5,11));assert.equal(calls.length,2);
  handlers.pointerdown(e(4,10,{shiftKey:true}));context.state={...f.state};handlers.pointerup(e(5,11));assert.equal(calls.length,2);
});

test('renderer paints actual floor hexes with distinct new and kept markers and blocked color',()=>{
  const source=readFileSync(new URL('../src/render.js',import.meta.url),'utf8'),start=source.indexOf('    if(this.extractionAreaPreview?.site==='),end=source.indexOf('    if (this.selection',start),hexes=[],labels=[];
  const renderer={extractionAreaPreview:{site:'surface',z:0,ok:true,cells:[{x:4,y:10,z:0,matched:true,kept:false},{x:5,y:10,z:0,matched:true,kept:true},{x:4,y:11,z:0,matched:false,kept:false}]},inViewport:()=>true,project:(x,y)=>[x,y],hex:(...args)=>hexes.push(args)};
  const context={renderer,c:{fillText:(text)=>labels.push(text)},siteId:'surface',viewZ:0,origin:{}};
  vm.runInNewContext('(function(){'+source.slice(start,end)+'}).call(renderer)',context);assert.equal(hexes.length,3);assert.deepEqual(labels,['+','=']);assert.equal(hexes[0][3],'#f0c27d');assert.equal(hexes[1][3],'#8be5dc');
  renderer.extractionAreaPreview.ok=false;vm.runInNewContext('(function(){'+source.slice(start,end)+'}).call(renderer)',context);assert.equal(hexes[3][3],'#f19589');
  context.viewZ=1;vm.runInNewContext('(function(){'+source.slice(start,end)+'}).call(renderer)',context);assert.equal(hexes.length,6);
});
