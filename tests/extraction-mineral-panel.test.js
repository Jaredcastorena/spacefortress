import assert from 'node:assert/strict';
import test from 'node:test';
import { at, createGame } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { extractionOrderAt } from '../src/extraction-orders.js';
import { createExtractionOrderDrafts, extractionOrderDetails, extractionOrderDraftValue,
  extractionStockDraftValue, readExtractionOrderForm } from '../src/extraction-order-panels.js';
import { createExtractionAreaView, extractionAreaEditor, extractionAreaFormValue } from '../src/extraction-area-view.js';
import { MINERALS } from '../src/mineral-laws.js';

const site='surface', stock={resource:'ore',target:7,mineral:'starfall'};
const view={site,z:0,revision:1}, event={button:0,isPrimary:true,pointerId:1,shiftKey:true};
const start={x:4,y:10}, end={x:5,y:10};
function fixture() {
  const state=createGame(132), tile=at(state.sites[site],4,10), other=at(state.sites[site],5,10);
  tile.building=null;tile.terrain='ground';tile.deposit={resource:'ore',remaining:12};
  other.building=null;other.terrain='ore';delete other.deposit;
  return {state,tile,actions:controlBindings(()=>state)};
}
function fields(prefix) {
  const values={mode:'stock',count:'1',priority:'3','stock-resource':'ore','stock-mineral':'starfall','stock-target':'7'};
  return Object.fromEntries(Object.entries(values).map(([name,value])=>[prefix+name,{value}]));
}

test('single source offers only its own mineral and retains the draft through mode and quantity changes',()=>{
  const {state,tile,actions}=fixture(), drafts=createExtractionOrderDrafts();
  const current=()=>drafts.current(state,site,4,10), render=()=>extractionOrderDetails(state,site,tile,current());
  const draft=current(), form={elements:fields('extraction-')};
  assert.equal(readExtractionOrderForm(form,draft),true);
  const before=JSON.stringify(state), html=render();
  assert.match(html,/name="extraction-stock-mineral" data-extraction-focus="stock-mineral"/);
  assert.match(html,/<option value="">All ore<\/option><option value="starfall" selected>Pure Starfall<\/option>/);
  assert.doesNotMatch(html,/Pure Miststone/);
  assert.match(html,/Usable pure Starfall stock/);
  assert.match(html,/Mixed and unassayed ore are excluded/);
  assert.equal(JSON.stringify(state)===before,true);
  form.elements['extraction-mode'].value='exhaust';readExtractionOrderForm(form,draft);
  assert.equal(extractionOrderDraftValue(draft).stock,undefined);
  tile.deposit.remaining=9;
  assert.equal(current().stockMineral,'starfall');
  form.elements['extraction-mode'].value='stock';readExtractionOrderForm(form,draft);
  const value=extractionOrderDraftValue(draft);
  assert.deepEqual(value,{ok:true,mode:'stock',stock,priority:3});
  const result=actions.configureExtractionOrder(state,site,4,10,value.mode,value.count,value.priority,0,value.stock);
  assert.equal(result.ok,true,result.message);
  assert.equal(current().stockMineral,'starfall');
  const record=extractionOrderAt(state,site,4,10);
  record.enabled=false;record.stopReason='source_changed';
  delete tile.deposit;tile.terrain='ore';
  assert.match(render(),/Usable pure Starfall stock/);
  assert.match(render(),/Pure Miststone/);
});

test('clearing the mineral restores total ore and invalid or unavailable grades cannot be submitted',()=>{
  const {state,tile}=fixture(), drafts=createExtractionOrderDrafts();
  const draft=drafts.current(state,site,4,10), form={elements:fields('extraction-')};
  for(const mineral of ['miststone','pooled','mixed','__proto__']){
    form.elements['extraction-stock-mineral'].value=mineral;
    readExtractionOrderForm(form,draft);
    assert.equal(extractionOrderDraftValue(draft).ok,false);
  }
  form.elements['extraction-stock-mineral'].value='';readExtractionOrderForm(form,draft);
  assert.deepEqual(extractionOrderDraftValue(draft).stock,{resource:'ore',target:7});
  assert.equal(extractionStockDraftValue('ore','7',null).ok,false);
  assert.equal(extractionStockDraftValue('ice','7','starfall').ok,false);
  tile.deposit.resource='ice';
  assert.doesNotMatch(extractionOrderDetails(state,site,tile,drafts.current(state,site,4,10)),/extraction-stock-mineral/);
});

test('area mineral choice survives an ice edit and preview and order select the same grade',()=>{
  const {state,actions}=fixture(), area=createExtractionAreaView(), args=[state,site,view,'mine'];
  const current=()=>area.current(...args);
  const elements={...fields('extraction-area-'),'extraction-area-enabled':{checked:true},'extraction-area-kind':{value:'all'}};
  const apply=()=>area.setOptions(...args,current().owner,extractionAreaFormValue({elements}));
  assert.equal(apply(),true);
  const html=extractionAreaEditor(current());
  for(const {name} of Object.values(MINERALS))assert.ok(html.includes('Pure '+name));
  assert.match(html,/Usable pure Starfall stock/);
  elements['extraction-area-stock-resource'].value='ice';assert.equal(apply(),true);
  assert.match(extractionAreaEditor(current()),/name="extraction-area-stock-mineral" disabled/);
  assert.equal(current().stockDemand.mineral,undefined);
  assert.equal(area.begin(...args,event,start),true);
  assert.deepEqual(current().preview.settings.stock,{resource:'ice',target:7});
  elements['extraction-area-stock-resource'].value='ore';assert.equal(apply(),true);
  assert.equal(current().draft.stockMineral,'starfall');
  assert.equal(area.begin(...args,event,start),true);
  area.move(...args,event,end);
  const {preview}=current();
  assert.deepEqual(preview.settings.stock,stock);
  assert.deepEqual(preview.targets.map(t=>t.x),[4]);
  assert.equal(preview.ignored,1);
  const result=area.finish(...args,event,end,actions.configureExtractionArea);
  assert.equal(result.ok,true,result.message);
  assert.deepEqual(extractionOrderAt(state,site,4,10).stock,stock);
  assert.equal(extractionOrderAt(state,site,5,10),null);
});
