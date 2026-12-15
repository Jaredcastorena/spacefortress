import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { extractionOrderAt } from '../src/extraction-orders.js';
import { createExtractionOrderDrafts, extractionOrderControlMatches, readExtractionOrderForm, extractionOrderDraftValue, extractionOrderDetails, extractionStockDraftValue, extractionStockSummaryText } from '../src/extraction-order-panels.js';
import { createExtractionAreaView, extractionAreaEditor, extractionAreaFormValue } from '../src/extraction-area-view.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const token={site:'surface',z:0,revision:1},event={pointerId:7,button:0,isPrimary:true,shiftKey:true};
function fixture(resource='ore') {
  const state=createGame(132),tile=at(state.sites.surface,4,10),view=createExtractionOrderDrafts();
  tile.building=null;tile.terrain='ground';tile.deposit={resource,remaining:12};
  return {state,tile,view,bindings:controlBindings(()=>state)};
}
const draft=f=>f.view.current(f.state,'surface',4,10);
const formFor=d=>({dataset:{extractionOwner:String(d.owner),site:d.site,x:String(d.tile.x),y:String(d.tile.y),z:String(d.tile.z??0),extractionSource:d.sourceKey,extractionOrder:d.record?.id||''},elements:{'extraction-mode':{value:d.mode},'extraction-count':{value:d.count},'extraction-priority':{value:d.priority},'extraction-stock-resource':{value:d.stockResource},'extraction-stock-target':{value:d.stockTarget}}});
function configure(f,resource='ore',target=9) {
  const result=f.bindings.configureExtractionOrder(f.state,'surface',4,10,'stock',undefined,3,0,{resource,target});
  assert.equal(result.ok,true,result.message);return extractionOrderAt(f.state,'surface',4,10);
}

test('usable stock choice is folded and restricted to finite ore and ice sources',()=>{
  for(const [source,kind,resource]of [['deposit','ore','ore'],['terrain','ore','ore'],['terrain','rock','ore'],['deposit','ice','ice'],['building','salvage',null],['building','volatile',null]]){
    const f=fixture();delete f.tile.deposit;f.tile.terrain=source==='terrain'?kind:'ground';f.tile.building=source==='building'?kind:null;
    if(source==='deposit')f.tile.deposit={resource:kind,remaining:12};
    const d=draft(f),before=JSON.stringify(f.state),html=extractionOrderDetails(f.state,'surface',f.tile,d);
    assert.equal(html.includes('<option value="stock"'),!!resource,`${source}:${kind}`);assert.doesNotMatch(html,/<details[^>]* open/);
    if(resource)assert.equal(d.stockResource,resource);assert.equal(JSON.stringify(f.state),before);
  }
});

test('stock form parses a bounded policy and omits count without losing inactive count and target drafts',()=>{
  const f=fixture('ice'),d=draft(f),form=formFor(d);form.elements['extraction-mode'].value='stock';form.elements['extraction-count'].value='bad';form.elements['extraction-stock-target'].value='17';
  assert.equal(readExtractionOrderForm(form,d),true);assert.deepEqual(extractionOrderDraftValue(d),{ok:true,mode:'stock',stock:{resource:'ice',target:17},priority:3});
  const html=extractionOrderDetails(f.state,'surface',f.tile,d);assert.match(html,/value="stock" selected/);assert.match(html,/<label hidden>Remaining batches<input[^>]* disabled>/);
  assert.match(html,/<label>Usable stock above held\/reserved quantities<input[^>]*value="17" required>/);assert.match(html,/Unsaved choices/);
  form.elements['extraction-mode'].value='exhaust';readExtractionOrderForm(form,d);assert.deepEqual(extractionOrderDraftValue(d),{ok:true,mode:'exhaust',count:undefined,priority:3});
  assert.equal(d.count,'bad');assert.equal(d.stockTarget,'17');assert.equal(d.stockResource,'ice');
});

test('stock policy validation rejects unsupported resources, mismatched sources and invalid targets',()=>{
  const f=fixture(),d=draft(f),form=formFor(d);form.elements['extraction-mode'].value='stock';
  for(const target of ['', '0','-1','1.5','1001','Infinity','NaN']){
    form.elements['extraction-stock-target'].value=target;assert.equal(readExtractionOrderForm(form,d),true);assert.equal(extractionOrderDraftValue(d).ok,false,target);
  }
  form.elements['extraction-stock-target'].value='1000';readExtractionOrderForm(form,d);assert.equal(extractionOrderDraftValue(d).stock.target,1000);
  for(const resource of ['ice','alloy']){form.elements['extraction-stock-resource'].value=resource;readExtractionOrderForm(form,d);assert.equal(extractionOrderDraftValue(d).ok,false,resource);}
  assert.equal(extractionStockDraftValue('water','1').ok,false);assert.deepEqual(extractionStockDraftValue('ore','1'),{ok:true,stock:{resource:'ore',target:1}});
});

test('stock target edits survive quantity refresh and reset only on explicit reset or changed source ownership',()=>{
  const f=fixture(),record=configure(f),d=draft(f),form=formFor(d);assert.equal(d.stockTarget,'9');
  form.elements['extraction-stock-target'].value='23';readExtractionOrderForm(form,d);f.tile.deposit.remaining=9;record.stock.target=7;
  assert.equal(draft(f),d);assert.equal(d.stockTarget,'23');assert.equal(extractionOrderControlMatches(form,d,'surface',{x:4,y:10,z:0}),true);
  assert.equal(extractionOrderControlMatches(form,d,'surface',{x:4,y:10,z:1}),false);
  f.view.reset(f.state,'surface',4,10);assert.equal(d.stockTarget,'7');record.stock.target=8;assert.equal(draft(f).stockTarget,'8');
  f.tile.deposit={...f.tile.deposit};const replacement=draft(f);assert.notEqual(replacement.owner,d.owner);
  assert.equal(extractionOrderControlMatches(form,replacement,'surface',{x:4,y:10,z:0}),false);assert.equal(extractionOrderDetails(f.state,'surface',f.tile,d),'');
});

test('stock policy readout is pure and shows covered target waiting with enabled finite order',()=>{
  const f=fixture(),record=configure(f,'ore',1),stock=at(f.state.sites.surface,12,10);stock.building='stockpile';stock.terrain='floor';stock.hp=100;delete stock.deposit;delete stock.stock;delete stock.machine;initializeStorage(stock);stock.stock.ore=1000;
  const before=JSON.stringify(f.state),html=extractionOrderDetails(f.state,'surface',f.tile,draft(f));
  assert.match(html,/data-extraction-stock-summary/);assert.match(html,/data-extraction-status="waiting_stock"/);assert.match(html,/Waiting for usable stock demand/);assert.match(html,/Usable stock target is covered/);
  assert.equal(record.enabled,true);assert.equal(record.remaining,4);assert.equal(JSON.stringify(f.state),before);
  assert.match(extractionStockSummaryText({resource:'ice',target:12,available:2.5,missing:9.5}),/Usable ice stock: 2.5 available · 12 target · 9.5 missing/);assert.equal(extractionStockSummaryText(null),'');
});

test('stock area form preserves resource and target values and labels usable quantities',()=>{
  const f=fixture(),view=createExtractionAreaView(),current=()=>view.current(f.state,'surface',token,'mine'),initial=current();
  const fields={'extraction-area-enabled':{checked:true},'extraction-area-mode':{value:'stock'},'extraction-area-count':{value:'bad'},'extraction-area-priority':{value:'5'},'extraction-area-kind':{value:'all'},'extraction-area-stock-resource':{value:'ice'},'extraction-area-stock-target':{value:'12'}};
  const values=extractionAreaFormValue({elements:fields});assert.deepEqual(values,{enabled:true,mode:'stock',count:'bad',priority:'5',kind:'all',stockResource:'ice',stockTarget:'12'});
  assert.equal(view.setOptions(f.state,'surface',token,'mine',initial.owner,values),true);
  const before=JSON.stringify(f.state),value=current(),html=extractionAreaEditor(value);assert.doesNotMatch(html,/<details[^>]* open/);assert.match(html,/value="stock" selected/);
  assert.match(html,/<label hidden>Batches per new target<input[^>]* disabled>/);assert.match(html,/Usable stock above held\/reserved quantities/);assert.equal(value.stockDemand.resource,'ice');assert.equal(value.stockDemand.target,12);assert.equal(JSON.stringify(f.state),before);
  fields['extraction-area-stock-target'].value='';assert.equal(view.setOptions(f.state,'surface',token,'mine',value.owner,extractionAreaFormValue({elements:fields})),true);assert.equal(current().draft.stockTarget,'');assert.equal(current().stockDemand,undefined);
});

test('stock area preview and commit receive the same captured policy after the explicit floor argument',()=>{
  const f=fixture(),calls=[],view=createExtractionAreaView((...args)=>{calls.push(args.slice(1));return {ok:true,targets:[],createCount:0,keepCount:0,totalBatches:0,ignored:0};});
  const site=f.state.sites.surface;site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(tile=>({...structuredClone(tile),z:1})));
  const upper={...token,z:1},current=view.current(f.state,'surface',upper,'mine');
  assert.equal(view.setOptions(f.state,'surface',upper,'mine',current.owner,{...current.draft,mode:'stock',stockResource:'ice',stockTarget:'18',count:'invalid',kind:'ice',priority:'5'}),true);
  assert.equal(view.begin(f.state,'surface',upper,'mine',event,{x:4,y:10,z:1}),true);view.move(f.state,'surface',upper,'mine',event,{x:5,y:10,z:1});view.current(f.state,'surface',upper,'mine');
  view.finish(f.state,'surface',upper,'mine',event,{x:5,y:10,z:1},(...args)=>{calls.push(args.slice(1));return {ok:true};});
  assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);assert.equal(calls[0][8],calls[1][8]);assert.deepEqual(calls[0],['surface',{x:4,y:10},{x:5,y:10},'stock',undefined,5,1,'ice',{resource:'ice',target:18}]);
});

test('stock area native filtering keeps compatible existing orders and ignores incompatible source yields',()=>{
  const f=fixture(),site=f.state.sites.surface,view=createExtractionAreaView();
  const rock=at(site,5,10);rock.terrain='rock';rock.building=null;delete rock.deposit;
  const ice=at(site,4,11);ice.terrain='ground';ice.building=null;ice.deposit={resource:'ice',remaining:12};
  const volatile=at(site,5,11);volatile.terrain='ground';volatile.building='volatile';delete volatile.deposit;
  assert.equal(f.bindings.configureExtractionOrder(f.state,'surface',4,10,'count',2,1,0).ok,true);const kept=extractionOrderAt(f.state,'surface',4,10),old=JSON.stringify(kept),current=view.current(f.state,'surface',token,'mine');
  view.setOptions(f.state,'surface',token,'mine',current.owner,{...current.draft,mode:'stock',stockResource:'ore',stockTarget:'10'});
  view.begin(f.state,'surface',token,'mine',event,{x:4,y:10,z:0});view.move(f.state,'surface',token,'mine',event,{x:5,y:11,z:0});
  const preview=view.current(f.state,'surface',token,'mine').preview;assert.equal(preview.ok,true);assert.equal(preview.createCount,1);assert.equal(preview.keepCount,1);assert.equal(preview.ignored,2);
  const result=view.finish(f.state,'surface',token,'mine',event,{x:5,y:11,z:0},f.bindings.configureExtractionArea);assert.equal(result.ok,true,result.message);assert.equal(JSON.stringify(kept),old);
  assert.deepEqual(extractionOrderAt(f.state,'surface',5,10).stock,{resource:'ore',target:10});assert.equal(extractionOrderAt(f.state,'surface',4,11),null);assert.equal(extractionOrderAt(f.state,'surface',5,11),null);assert.equal(f.state.tick,0);
});

test('stock area edits and stale owner or floor cancel pending gestures without committing',()=>{
  const f=fixture(),view=createExtractionAreaView(),current=()=>view.current(f.state,'surface',token,'mine'),initial=current();let dispatched=0;
  const values={...initial.draft,mode:'stock',stockResource:'ore',stockTarget:'9'};assert.equal(view.setOptions(f.state,'surface',token,'mine',initial.owner,values),true);
  view.begin(f.state,'surface',token,'mine',event,{x:4,y:10,z:0});assert.equal(view.setOptions(f.state,'surface',token,'mine',initial.owner,{...values,stockTarget:'11'}),true);
  assert.equal(view.finish(f.state,'surface',token,'mine',event,{x:4,y:10,z:0},()=>dispatched++),null);assert.equal(current().draft.stockTarget,'11');
  assert.equal(view.setOptions(f.state,'surface',{...token,revision:2},'mine',initial.owner,values),false);assert.equal(dispatched,0);
});

test('stock cell submit uses the real guarded handler and appended policy with explicit floor',()=>{
  const f=fixture('ice'),d=draft(f),form=formFor(d),inspector={contains:node=>node===form},calls=[];form.elements['extraction-mode'].value='stock';form.elements['extraction-stock-target'].value='20';form.elements['extraction-count'].value='invalid';
  const start=app.indexOf("$('inspector').onsubmit ="),end=app.indexOf('  const moveForm =',start);
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},currentExtractionOrderDraft:()=>d,readExtractionOrderForm,extractionOrderDraftValue,configureExtractionOrder:(...args)=>{calls.push(args.slice(1));return {ok:true};},state:f.state,siteId:'surface',selected:{x:4,y:10,z:1},extractionOrderDrafts:{reset:()=>{}},document:{activeElement:{blur:()=>{}}},result:()=>{},restoreExtractionOrderFocus:()=>{},toast:()=>{}};
  vm.runInNewContext(app.slice(start,end)+'\n};',context);form.closest=selector=>selector==='[data-extraction-order-form]'?form:null;
  inspector.onsubmit({target:form,preventDefault:()=>{},submitter:{disabled:false}});assert.deepEqual(calls,[['surface',4,10,'stock',undefined,3,1,{resource:'ice',target:20}]]);
  inspector.onsubmit({target:{closest:form.closest},preventDefault:()=>{},submitter:{disabled:false}});assert.equal(calls.length,1);
});

test('stock area refresh updates the readout while preserving draft form DOM',()=>{
  const stockSummary={hidden:true,textContent:''},constructionSummary={hidden:true,textContent:''},form={unsaved:'keep'},status={classList:{toggle:()=>{}}};let replaced=false;
  const elements={'[data-extraction-area-form]':form,'[data-extraction-area-status]':status,'[data-extraction-construction-summary]':constructionSummary,'[data-extraction-stock-summary]':stockSummary};
  const root={querySelector:selector=>elements[selector]||null,set innerHTML(value){replaced=true;}};
  const current={owner:2,draft:{mode:'stock'},preview:null,stockDemand:{resource:'ore',target:7,available:2,missing:5}};
  const context={$:()=>root,extractionAreaView:{current:()=>current,overlay:()=>null},state:{},siteId:'surface',deckView:{capture:()=>token},mode:'mine',extractionAreaEditorOwner:2,renderer:{},extractionAreaPreviewText:()=>'',extractionConstructionSummaryText:()=>'',extractionStockSummaryText};
  const start=app.indexOf('function refreshExtractionArea('),end=app.indexOf('function updateExtractionAreaOptions(',start);vm.runInNewContext(app.slice(start,end),context);context.refreshExtractionArea();
  assert.equal(replaced,false);assert.equal(form.unsaved,'keep');assert.equal(stockSummary.hidden,false);assert.match(stockSummary.textContent,/2 available · 7 target · 5 missing/);
  delete current.stockDemand;context.refreshExtractionArea();assert.equal(stockSummary.hidden,true);assert.equal(stockSummary.textContent,'');
});
