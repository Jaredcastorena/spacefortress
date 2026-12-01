import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { itemsDetails, possessionDetails, createItemRelocationPicker, restoreItemMoveFocus } from '../src/possession-panels.js';
import { storageDetails } from '../src/industry-panels.js';
import { toolDetails } from '../src/tool-panels.js';
import { controlBindings } from '../src/controls.js';
const tool=(id,held=false)=>({id,maker:'crew-0',kind:'mining_tool',material:'alloy',quality:2,condition:65,created:0,...(held?{withdrawalHold:true}:{})});
const stock=(...items)=>({tools:items.length,_items:items});
function fixture(){const state=createGame(199),tile=at(state.sites.surface,8,10);tile.stock=stock(tool('item-1'),tool('item-2'));state.nextItemId=3;return {state,tile,context:{state,site:'surface',tile,source:'stock'},data:{site:'surface',source:'stock',x:'8',y:'10',z:'0',item:'item-2'}};}

test('public lists retain collapsed holds and offer exact identity relocation, while private lists do not',()=>{
  const {state,tile,context}=fixture(),before=JSON.stringify(state),html=itemsDetails(tile.stock,null,context);
  assert.match(html,/<details data-item-list data-panel-key="items-inventory-item-1"><summary/);
  assert.equal((html.match(/data-action="item-move"/g)||[]).length,2);
  assert.match(html,/data-simulation-action="item.relocate" data-item="item-2"[^>]*data-site="surface"[^>]*data-x="8" data-y="10" data-z="0">Move and hold/);
  assert.doesNotMatch(html,/<details[^>]* open/);
  assert.doesNotMatch(itemsDetails(tile.stock,'Cargo'),/item-move/);
  state.crew[0].possessions.inventory=stock(tool('item-3'));
  assert.doesNotMatch(toolDetails(state,state.crew[0]),/item-move/);
  assert.doesNotMatch(possessionDetails(state.crew[0],state.crew),/item-move/);
  delete state.crew[0].possessions.inventory.tools;state.crew[0].possessions.inventory={};
  assert.equal(JSON.stringify(state),before);
});

test('depot and output offer moves; workshop input and committed batch keep hold-only controls',()=>{
  const {state,tile}=fixture(),workshop=at(state.sites.surface,12,10);
  workshop.building='toolbench';workshop.hp=100;initializeStorage(workshop);
  workshop.machine.input=stock(tool('item-3'));workshop.machine.batch=stock(tool('item-4'));workshop.machine.output=stock(tool('item-5'));
  const html=storageDetails(workshop,state,'surface');
  assert.equal((html.match(/data-action="item-move"/g)||[]).length,1);
  assert.match(html,/data-action="item-move"[^>]*data-item="item-5"[^>]*data-source="output"/);
  assert.match(storageDetails(tile,state,'surface'),/data-action="item-move"/);
});

test('held and claimed public identities explain why relocation is disabled',()=>{
  const {state,tile,context,data}=fixture(),picker=createItemRelocationPicker();
  tile.stock._items[1].withdrawalHold=true;
  let html=itemsDetails(tile.stock,null,context);
  assert.match(html,/Release pickup before moving this item/);assert.match(html,/data-item-move-focus="item-2"[^>]* disabled/);
  assert.equal(picker.begin(state,'surface',data).ok,false);
  delete tile.stock._items[1].withdrawalHold;
  tile.storage.withdrawalHolds=['tools'];
  assert.match(itemsDetails(tile.stock,null,context),/Release this depot’s supply hold/);
  assert.equal(picker.begin(state,'surface',data).ok,false);
  tile.storage.withdrawalHolds=[];
  state.crew[0].intent={type:'equipTool',source:'stock',item:'item-2',target:{x:8,y:10,z:0}};
  assert.match(itemsDetails(tile.stock,null,context),/Already claimed for pickup/);
  assert.equal(picker.begin(state,'surface',data).ok,false);
});

test('picker retains exact item through invalid target retry and dispatches explicit destination floor',()=>{
  const {state,data}=fixture(),picker=createItemRelocationPicker(),calls=[],before=JSON.stringify(state);
  assert.equal(picker.begin(state,'surface',data).ok,true);
  const dispatch=(...args)=>{calls.push(args.slice(1));return {ok:calls.length===2};};
  assert.equal(picker.place(state,'surface',{x:1,y:2,z:7},dispatch).ok,false);
  assert.equal(picker.current(state,'surface').item,'item-2');
  assert.equal(picker.place(state,'surface',{x:3,y:4,z:1},dispatch).ok,true);
  assert.deepEqual(calls,[['item-2','surface',1,2,7],['item-2','surface',3,4,1]]);
  assert.equal(picker.current(state,'surface'),null);assert.equal(JSON.stringify(state),before);
});

test('picker rejects changed sources and clears on state/site boundaries or explicit cancellation',()=>{
  const {state,tile,data}=fixture(),picker=createItemRelocationPicker();
  assert.equal(picker.begin(state,'other',data).ok,false);
  assert.equal(picker.begin(state,'surface',{...data,z:'1'}).ok,false);
  assert.equal(picker.begin(state,'surface',{...data,source:'input'}).ok,false);
  assert.equal(picker.begin(state,'surface',data).ok,true);
  assert.equal(picker.current(state,'other'),null);
  picker.begin(state,'surface',data);assert.equal(picker.current({...state},'surface'),null);
  picker.begin(state,'surface',data);picker.stop();assert.equal(picker.current(state,'surface'),null);
  tile.stock=stock(tool('item-1'));assert.equal(picker.begin(state,'surface',data).ok,false);
});

test('real action validates targets and preserves state until valid map placement',()=>{
  const {state,data}=fixture(),picker=createItemRelocationPicker(),binding=controlBindings(()=>state);
  assert.equal(picker.begin(state,'surface',data).ok,true);
  const before=JSON.stringify(state);
  assert.equal(picker.place(state,'surface',{x:8,y:10,z:0},binding.orderItemRelocation).ok,false);
  assert.equal(JSON.stringify(state),before);
  const result=picker.place(state,'surface',{x:10,y:11,z:0},binding.orderItemRelocation);
  assert.equal(result.ok,true);assert.equal(state.jobs.find(j=>j.id===result.job).relocationItem,'item-2');assert.equal(state.tick,0);
});

test('inspector ignores detached, wrong-owner, stale-floor and disabled move controls',()=>{
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  const body=app.slice(app.indexOf("$('inspector').onclick ="),app.indexOf("  if (action === 'depot-hold-release')"))+'\n};';
  const {state,data}=fixture(),calls=[],inspector={contains:()=>true},deckView={matches:()=>true};
  const context={$:()=>inspector,deckView,inspectorView:{},inspectorOwner:state,state,siteId:'surface',itemRelocationPicker:{begin:(...args)=>{calls.push(args);return {ok:false};}},document:{},result:()=>{}};
  vm.runInNewContext(body,context);const button={dataset:{action:'item-move',...data},disabled:false},click=()=>inspector.onclick({target:{closest:()=>button}});
  inspector.contains=()=>false;click();inspector.contains=()=>true;deckView.matches=()=>false;click();deckView.matches=()=>true;context.inspectorOwner={};click();context.inspectorOwner=state;button.disabled=true;click();assert.equal(calls.length,0);
  button.disabled=false;click();assert.equal(calls.length,1);assert.equal(calls[0][2].item,'item-2');
});

test('move focus stays on exact item and only reopens the source list on explicit cancel',()=>{
  const list={open:false},calls=[],button={dataset:{itemMoveFocus:'item-2'},disabled:false,closest:s=>s==='[data-item-list]'?list:list.open?null:list,focus:()=>calls.push('focus')},inspector={querySelectorAll:()=>[button]};
  restoreItemMoveFocus(inspector,'item-1',true);assert.equal(list.open,false);
  restoreItemMoveFocus(inspector,'item-2');assert.equal(calls.length,0);
  restoreItemMoveFocus(inspector,'item-2',true);assert.equal(list.open,true);assert.equal(calls.length,1);
});

test('cancel restores focus after drawer layout without affecting a new selection',()=>{
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8'),start=app.indexOf('function cancelItemRelocationPick() {'),end=app.indexOf('const itemMoveCancel=',start);
  const state={},pick={state,site:'surface',item:'item-2',origin:{x:12,y:10,z:1}},scheduled=[],focused=[];
  let active=pick;
  const context={state,siteId:'surface',itemRelocationPicker:{current:()=>active,stop:()=>active=null},deckView:{select:()=>{}},renderer:{},openDrawer:()=>{},refresh:()=>{},$:()=>({classList:{contains:()=>true}}),restoreItemMoveFocus:(_node,id)=>focused.push(id),requestAnimationFrame:f=>scheduled.push(f)};
  vm.runInNewContext(app.slice(start,end),context);context.cancelItemRelocationPick();assert.equal(scheduled.length,1);scheduled.pop()();scheduled.pop()();assert.deepEqual(focused,['item-2','item-2']);
  active=pick;context.cancelItemRelocationPick();context.selected={x:2,y:2,z:1};scheduled.pop()();scheduled.pop()();assert.equal(focused.length,3);
});
