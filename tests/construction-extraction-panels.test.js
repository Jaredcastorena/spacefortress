import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { extractionOrderAt } from '../src/extraction-orders.js';
import { createExtractionOrderDrafts, extractionOrderControlMatches, readExtractionOrderForm, extractionOrderDraftValue, extractionOrderDetails, extractionConstructionSummaryText } from '../src/extraction-order-panels.js';
import { createExtractionAreaView, extractionAreaEditor } from '../src/extraction-area-view.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const token={site:'surface',z:0,revision:1},event={pointerId:7,button:0,isPrimary:true,shiftKey:true};
function fixture() {
  const state=createGame(131),tile=at(state.sites.surface,4,10),view=createExtractionOrderDrafts();
  tile.building=null;tile.terrain='ore';tile.deposit={resource:'ore',remaining:9};
  return {state,tile,view,bindings:controlBindings(()=>state)};
}
const draft=f=>f.view.current(f.state,'surface',4,10);
const formFor=d=>({dataset:{extractionOwner:String(d.owner),site:d.site,x:String(d.tile.x),y:String(d.tile.y),z:String(d.tile.z??0),extractionSource:d.sourceKey,extractionOrder:d.record?.id||''},elements:{'extraction-mode':{value:d.mode},'extraction-count':{value:d.count},'extraction-priority':{value:d.priority}}});
function configure(f) {
  const result=f.bindings.configureExtractionOrder(f.state,'surface',4,10,'construction',undefined,3,0);
  assert.equal(result.ok,true,result.message);return extractionOrderAt(f.state,'surface',4,10);
}
function refinery(f) {
  const tile=at(f.state.sites.surface,12,10);tile.building='refinery';tile.terrain='floor';tile.hp=100;delete tile.machine;delete tile.deposit;initializeStorage(tile);
  tile.machine.enabled=true;tile.machine.order={...tile.machine.order,mode:'construction',limit:0,remaining:0};return tile;
}

test('construction extraction choice is folded and appears only for ore-yielding cell sources',()=>{
  for(const [source,kind,eligible]of [['deposit','ore',true],['terrain','ore',true],['terrain','rock',true],['deposit','ice',false],['building','salvage',false],['building','volatile',false]]){
    const f=fixture();f.tile.terrain=source==='terrain'?kind:'ground';f.tile.building=source==='building'?kind:null;delete f.tile.deposit;
    if(source==='deposit')f.tile.deposit={resource:kind,remaining:9};
    const before=JSON.stringify(f.state),html=extractionOrderDetails(f.state,'surface',f.tile,draft(f));
    assert.equal(html.includes('<option value="construction"'),eligible,`${source}:${kind}`);
    assert.doesNotMatch(html,/<details[^>]* open/);assert.equal(JSON.stringify(f.state),before);
  }
});

test('construction extraction form omits count while preserving its unsaved value for count mode',()=>{
  const f=fixture(),d=draft(f),form=formFor(d);form.elements['extraction-mode'].value='construction';form.elements['extraction-count'].value='NaN';
  assert.equal(readExtractionOrderForm(form,d),true);assert.deepEqual(extractionOrderDraftValue(d),{ok:true,mode:'construction',priority:3});
  const html=extractionOrderDetails(f.state,'surface',f.tile,d);assert.match(html,/value="construction" selected/);
  assert.match(html,/<label hidden>Remaining batches<input[^>]*value="NaN" disabled>/);assert.match(html,/Unsaved choices/);
  form.elements['extraction-mode'].value='count';assert.equal(readExtractionOrderForm(form,d),true);assert.equal(extractionOrderDraftValue(d).ok,false);assert.equal(d.count,'NaN');
  f.tile.deposit.resource='ice';const nonOre=draft(f),nonOreForm=formFor(nonOre);nonOreForm.elements['extraction-mode'].value='construction';
  assert.equal(readExtractionOrderForm(nonOreForm,nonOre),false);nonOre.mode='construction';assert.equal(extractionOrderDraftValue(nonOre).ok,false);
});

test('construction draft survives refresh but stale source, owner and deck controls stay rejected',()=>{
  const f=fixture(),d=draft(f),form=formFor(d);form.elements['extraction-mode'].value='construction';readExtractionOrderForm(form,d);
  f.tile.deposit.remaining=6;assert.equal(draft(f),d);assert.equal(d.mode,'construction');assert.equal(d.dirty,true);
  assert.equal(extractionOrderControlMatches(form,d,'surface',{x:4,y:10,z:0}),true);
  assert.equal(extractionOrderControlMatches(form,d,'surface',{x:4,y:10,z:1}),false);
  f.tile.deposit={...f.tile.deposit};const replacement=draft(f);assert.notEqual(replacement.owner,d.owner);
  assert.equal(extractionOrderControlMatches(form,replacement,'surface',{x:4,y:10,z:0}),false);
  assert.equal(extractionOrderDetails(f.state,'surface',f.tile,d),'');assert.equal(replacement.mode,'count');
});

test('construction ore summary distinguishes missing, covered and missing-refinery conditions',()=>{
  const summary={oreRequired:1.5,oreAvailable:0.25,oreMissing:1.25,refineries:1,plans:1};
  assert.match(extractionConstructionSummaryText(summary),/1.5 required · 0.25 available · 1.25 missing/);
  assert.match(extractionConstructionSummaryText({...summary,refineries:0}),/Enable a refinery in construction mode/);
  assert.match(extractionConstructionSummaryText({...summary,oreMissing:0}),/Construction ore demand is covered/);
  assert.equal(extractionConstructionSummaryText(null),'');
});

test('construction order panel exposes no-refinery then covered-demand status without changing enabled orders',()=>{
  const f=fixture(),record=configure(f);let before=JSON.stringify(f.state),html=extractionOrderDetails(f.state,'surface',f.tile,draft(f));
  assert.match(html,/data-extraction-construction-summary/);assert.match(html,/Enable a refinery in construction mode/);assert.equal(JSON.stringify(f.state),before);
  refinery(f);before=JSON.stringify(f.state);html=extractionOrderDetails(f.state,'surface',f.tile,draft(f));
  assert.match(html,/data-extraction-status="waiting_construction"/);assert.match(html,/Waiting for construction demand/);assert.match(html,/Construction ore demand is covered/);
  assert.equal(record.enabled,true);assert.equal(record.remaining,3);assert.equal(JSON.stringify(f.state),before);
});

test('construction area editor keeps count hidden and reports a pure site demand summary',()=>{
  const f=fixture(),view=createExtractionAreaView(),current=()=>view.current(f.state,'surface',token,'mine'),initial=current();
  assert.equal(view.setOptions(f.state,'surface',token,'mine',initial.owner,{...initial.draft,mode:'construction',count:'invalid'}),true);
  const before=JSON.stringify(f.state),value=current(),html=extractionAreaEditor(value);
  assert.match(html,/value="construction" selected/);assert.doesNotMatch(html,/<details[^>]* open/);
  assert.match(html,/<label hidden>Batches per new target<input[^>]*value="invalid" disabled>/);
  assert.match(html,/only ore deposits, ore terrain and rock terrain within the target filter/);assert.match(html,/Enable a refinery in construction mode/);
  assert.equal(value.draft.count,'invalid');assert.equal(JSON.stringify(f.state),before);
});

test('construction area preview and commit receive the identical mode with no count on the selected deck',()=>{
  const f=fixture(),calls=[],view=createExtractionAreaView((...args)=>{calls.push(args.slice(1));return {ok:true,targets:[],createCount:0,keepCount:0,totalBatches:0,ignored:0};});
  const site=f.state.sites.surface;site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(tile=>({...structuredClone(tile),z:1})));
  const upper={...token,z:1},current=view.current(f.state,'surface',upper,'mine');
  assert.equal(view.setOptions(f.state,'surface',upper,'mine',current.owner,{...current.draft,mode:'construction',count:'999',kind:'rock',priority:'5'}),true);
  assert.equal(view.begin(f.state,'surface',upper,'mine',event,{x:4,y:10,z:1}),true);
  view.move(f.state,'surface',upper,'mine',event,{x:5,y:10,z:1});view.current(f.state,'surface',upper,'mine');
  view.finish(f.state,'surface',upper,'mine',event,{x:5,y:10,z:1},(...args)=>{calls.push(args.slice(1));return {ok:true};});
  assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);assert.deepEqual(calls[0],['surface',{x:4,y:10},{x:5,y:10},'construction',undefined,5,1,'rock']);
});

test('construction area uses native filtering and shared dispatch while retaining existing orders',()=>{
  const f=fixture(),site=f.state.sites.surface,view=createExtractionAreaView();
  const rock=at(site,5,10);rock.terrain='rock';rock.building=null;delete rock.deposit;
  const ice=at(site,4,11);ice.terrain='ground';ice.building=null;ice.deposit={resource:'ice',remaining:12};
  const salvage=at(site,5,11);salvage.terrain='ground';salvage.building='salvage';delete salvage.deposit;
  assert.equal(f.bindings.configureExtractionOrder(f.state,'surface',4,10,'count',2,1,0).ok,true);
  const kept=extractionOrderAt(f.state,'surface',4,10),old=JSON.stringify(kept),current=view.current(f.state,'surface',token,'mine');
  view.setOptions(f.state,'surface',token,'mine',current.owner,{...current.draft,mode:'construction',count:'invalid'});
  view.begin(f.state,'surface',token,'mine',event,{x:4,y:10,z:0});view.move(f.state,'surface',token,'mine',event,{x:5,y:11,z:0});
  const before=JSON.stringify(f.state),preview=view.current(f.state,'surface',token,'mine').preview;
  assert.equal(preview.ok,true);assert.equal(preview.createCount,1);assert.equal(preview.keepCount,1);assert.equal(preview.ignored,2);assert.equal(JSON.stringify(f.state),before);
  const result=view.finish(f.state,'surface',token,'mine',event,{x:5,y:11,z:0},f.bindings.configureExtractionArea);
  assert.equal(result.ok,true,result.message);assert.equal(JSON.stringify(kept),old);assert.equal(extractionOrderAt(f.state,'surface',5,10).mode,'construction');
  assert.equal(extractionOrderAt(f.state,'surface',4,11),null);assert.equal(extractionOrderAt(f.state,'surface',5,11),null);assert.equal(f.state.tick,0);
});

test('construction cell submit dispatches the shared binding with an omitted count and explicit floor',()=>{
  const f=fixture(),d=draft(f),form=formFor(d),inspector={contains:node=>node===form},calls=[];form.elements['extraction-mode'].value='construction';form.elements['extraction-count'].value='invalid';
  const start=app.indexOf("$('inspector').onsubmit ="),end=app.indexOf('  const moveForm =',start);
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentExtractionOrderDraft:()=>d,readExtractionOrderForm,extractionOrderDraftValue,configureExtractionOrder:(...args)=>{calls.push(args.slice(1));return {ok:true};},state:f.state,siteId:'surface',selected:{x:4,y:10,z:1},extractionOrderDrafts:{reset:()=>{}},document:{activeElement:{blur:()=>{}}},result:()=>{},restoreExtractionOrderFocus:()=>{},toast:()=>{}};
  vm.runInNewContext(app.slice(start,end)+'\n};',context);form.closest=selector=>selector==='[data-extraction-order-form]'?form:null;
  inspector.onsubmit({target:form,preventDefault:()=>{},submitter:{disabled:false}});assert.deepEqual(calls,[['surface',4,10,'construction',undefined,3,1]]);
});

test('area refresh updates construction summary without replacing the current draft form',()=>{
  const summary={hidden:true,textContent:''},form={unsaved:'keep'},status={classList:{toggle:()=>{}}};let replaced=false;
  const root={querySelector:selector=>selector==='[data-extraction-area-form]'?form:selector==='[data-extraction-area-status]'?status:summary,set innerHTML(value){replaced=true;}};
  const current={owner:2,draft:{mode:'construction'},preview:null,constructionDemand:{oreRequired:2,oreAvailable:1,oreMissing:1,refineries:1,plans:1}};
  const context={$:()=>root,extractionAreaView:{current:()=>current,overlay:()=>null},state:{},siteId:'surface',deckView:{capture:()=>token},mode:'mine',extractionAreaEditorOwner:2,renderer:{},extractionAreaPreviewText:()=>'',extractionConstructionSummaryText};
  const start=app.indexOf('function refreshExtractionArea('),end=app.indexOf('function updateExtractionAreaOptions(',start);vm.runInNewContext(app.slice(start,end),context);
  context.refreshExtractionArea();assert.equal(replaced,false);assert.equal(form.unsaved,'keep');assert.equal(summary.hidden,false);assert.match(summary.textContent,/2 required · 1 available · 1 missing/);
  delete current.constructionDemand;context.refreshExtractionArea();assert.equal(summary.hidden,true);assert.equal(summary.textContent,'');
});
