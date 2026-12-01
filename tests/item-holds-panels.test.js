import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { itemsDetails, possessionDetails, restoreItemHoldFocus } from '../src/possession-panels.js';
import { toolDetails } from '../src/tool-panels.js';
import { crewDetails } from '../src/crew-panels.js';
import { storageDetails } from '../src/industry-panels.js';
import { controlBindings } from '../src/controls.js';

const tool=(id,held=false)=>({id,maker:'crew-0',kind:'mining_tool',material:'alloy',quality:2,condition:65,created:0,...(held?{withdrawalHold:true}:{})});
const keepsake=(id,held=false)=>({id,maker:'crew-0',style:'art',quality:3,created:0,...(held?{withdrawalHold:true}:{})});
const inventory=(...items)=>({tools:items.filter(i=>i.kind).length,keepsakes:items.filter(i=>!i.kind).length,_items:items});
const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const holdHandler=app.slice(app.indexOf("$('inspector').onclick ="),app.indexOf("  if (action === 'depot-hold-release')"))+'\n};';
function handler(state,setItemHold) {
  const inspector={contains:()=>true}, deckView={matches:()=>true},results=[],focused=[];
  const context={$:()=>inspector,deckView,inspectorView:{},inspectorOwner:state,state,selected:{x:99,y:99,z:7},siteId:'elsewhere',inspectorPress:{},document:{activeElement:{blur(){}}},setItemHold,result:r=>results.push(r),restoreItemHoldFocus:(_node,id)=>focused.push(id)};
  vm.runInNewContext(holdHandler,context);
  const button={dataset:{action:'item-hold',item:'item-2',enabled:'true'}};
  return {inspector,deckView,context,button,results,focused,click:()=>inspector.onclick({target:{closest:()=>button}})};
}

test('actual item lists have collapsed stable-ID holds, visible markers and precise pickup scope',()=>{
  const stock=inventory(tool('item-1',true),keepsake('item-2')),before=JSON.stringify(stock),html=itemsDetails(stock);
  assert.match(html,/<details data-item-list data-panel-key="items-inventory-item-1"><summary/);
  assert.doesNotMatch(html,/<details[^>]* open/);
  assert.match(html,/data-entity="item-1"[\s\S]*data-item-held>Pickup held/);
  assert.match(html,/data-item="item-1" data-enabled="false"[^>]*aria-pressed="true">Release pickup/);
  assert.match(html,/data-item="item-2" data-enabled="true"[^>]*aria-pressed="false">Hold pickup/);
  assert.equal((html.match(/data-simulation-action="item.hold"/g)||[]).length,2);
  assert.match(html,/future colony pickups/);assert.match(html,/Already carried or equipped items and paid work stay usable/);assert.match(html,/repair or reclamation inputs already delivered/);
  assert.equal(JSON.stringify(stock),before);assert.equal(itemsDetails({}), '');
  const escaped=itemsDetails(inventory({...tool('item-3'),maker:'<owner>'}),'Input <items>');
  assert.match(escaped,/Input &lt;items&gt;/);assert.match(escaped,/&lt;owner&gt;/);
});

test('depot, workshop input, paid batch and output render separate exact item policies',()=>{
  const s=createGame(199),depot=at(s.sites.surface,8,10),workshop=at(s.sites.surface,12,10);
  depot.stock=inventory(tool('item-1',true));workshop.building='toolbench';workshop.hp=100;initializeStorage(workshop);
  workshop.machine.input=inventory(tool('item-2',true));workshop.machine.batch=inventory(tool('item-3',true));workshop.machine.output=inventory(tool('item-4',true));
  workshop.machine.batchRecipeId='reclaim_alloy_tool';workshop.machine.recipeId='alloy_pick';
  const before=JSON.stringify(s),depotHtml=storageDetails(depot,s,'surface'),html=storageDetails(workshop,s,'surface');
  assert.match(depotHtml,/data-item="item-1"/);
  for(const [label,id] of [['Input items','item-2'],['Active batch items','item-3'],['Output items','item-4']])assert.ok(html.includes(`data-panel-key="items-${label}-${id}"`));
  assert.equal((html.match(/data-simulation-action="item.hold"/g)||[]).length,3);
  assert.match(html,/data-tool-reclamation="reclaim_alloy_tool"/);assert.match(html,/value="stock"/);
  assert.equal(JSON.stringify(s),before);
});

test('owned tool and keepsake expose collapsed policy while held public tools cannot be chosen',()=>{
  const s=createGame(),c=s.crew[0],depot=at(s.sites.surface,8,10);
  c.possessions.inventory=inventory(tool('item-1',true),keepsake('item-2',true));
  assert.match(toolDetails(s,c),/data-panel-key="item-pickup-item-1"><summary>Pickup policy · Pickup held/);
  assert.match(toolDetails(s,c),/data-action="tool-release"/);
  assert.match(possessionDetails(c,s.crew),/data-panel-key="item-pickup-item-2"><summary>Pickup policy · Pickup held/);
  assert.match(possessionDetails(c,s.crew),/data-action="possession-release"/);
  c.possessions.inventory={};depot.stock=inventory(tool('item-3',true),tool('item-4'));
  const html=toolDetails(s,c);
  assert.match(html,/data-item="item-3" data-source="stock" disabled>Pickup held:/);
  assert.match(html,/data-item="item-4" data-source="stock">Collect/);
  c.carry=inventory(tool('item-5',true));
  assert.match(crewDetails(c,'Surface',s.crew),/data-item="item-5" data-enabled="false"/);
});

test('inspector dispatch holds the exact identity independently of current tile and rejects stale views',()=>{
  const s=createGame(),depot=at(s.sites.surface,8,10);depot.stock=inventory(tool('item-1'),tool('item-2'));s.nextItemId=3;
  const bindings=controlBindings(()=>s),calls=[],h=handler(s,(...args)=>{calls.push(args.slice(1));return bindings.setItemHold(...args);});
  h.click();assert.deepEqual(calls,[['item-2',true]]);assert.equal(h.results[0].ok,true);assert.equal(depot.stock._items[1].withdrawalHold,true);assert.equal(depot.stock._items[0].withdrawalHold,undefined);assert.deepEqual(h.focused,['item-2']);assert.equal(s.tick,0);
  h.button.dataset.enabled='false';h.click();assert.equal(depot.stock._items[1].withdrawalHold,undefined);
  h.inspector.contains=()=>false;h.click();assert.equal(calls.length,2);
  h.inspector.contains=()=>true;h.deckView.matches=()=>false;h.click();assert.equal(calls.length,2);
  h.deckView.matches=()=>true;h.context.inspectorOwner={};h.click();assert.equal(calls.length,2);
  h.context.inspectorOwner=s;h.button.dataset.enabled='invalid';h.click();assert.equal(calls.length,2);
});

test('hold focus restoration follows exact item identity and never opens a hidden panel',()=>{
  const focused=[],button={dataset:{itemHoldFocus:'item-2'},disabled:false,closest:()=>null,focus:opts=>focused.push(opts)};
  const inspector={querySelectorAll:()=>[{...button,dataset:{itemHoldFocus:'item-1'}},button]};
  restoreItemHoldFocus(inspector,'item-2');assert.deepEqual(focused,[{preventScroll:true}]);
  button.closest=()=>({});restoreItemHoldFocus(inspector,'item-2');assert.equal(focused.length,1);
  button.closest=()=>null;button.disabled=true;restoreItemHoldFocus(inspector,'item-2');restoreItemHoldFocus(inspector,'missing');assert.equal(focused.length,1);
  assert.match(app,/restoreItemHoldFocus\(\$\('inspector'\), itemHoldFocus\)/);
  assert.match(app,/openPanels\.get\(details\.dataset\.panelKey\)/);
  assert.doesNotMatch(app,/querySelectorAll\('\[data-item-list\],/);
});
