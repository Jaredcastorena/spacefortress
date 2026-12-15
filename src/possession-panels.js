import {toolName, itemPickupControl, itemPickupDetails, ITEM_PICKUP_SCOPE} from './tool-panels.js';
import {itemResource} from './item-lots.js';
import { ITEM_STYLES } from './item-lots.js';
import { tileAt } from './spatial.js';
import { availableItemInventory, availableInventory } from './inventory-reservations.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function itemsDetails(inventory, label = null, relocation = null) {
  const items=inventory?._items||[];if(!items.length)return '';
  return `<details data-item-list data-panel-key="items-${esc(label||'inventory')}-${esc(items[0].id)}"><summary>${label?`${esc(label)} · `:''}${items.length} crafted ${items.some(i=>itemResource(i)==='tools')?(items.length===1?'item':'items'):(items.length===1?'keepsake':'keepsakes')}${items.some(i=>i.withdrawalHold===true)?' · pickup held':''}</summary><ul class="crew-memories">${items.map(i=>`<li data-entity="${esc(i.id)}">${esc(itemResource(i)==='tools'?toolName(i):ITEM_STYLES[i.style])} · quality ${i.quality}/4${itemResource(i)==='tools'?` · condition ${i.condition.toFixed(1)}%`:``}<br><small>${esc(i.id)} · made by ${esc(i.maker)}</small><br>${itemPickupControl(i)}${itemRelocationControl(i,relocation)}</li>`).join('')}</ul><p class="crew-hint">${ITEM_PICKUP_SCOPE}</p></details>`;
}
export function restoreItemHoldFocus(inspector, itemId) {
  if (!itemId) return;
  const button=[...inspector.querySelectorAll('[data-item-hold-focus]')].find(el=>el.dataset.itemHoldFocus===itemId);
  if(button&&!button.disabled&&!button.closest('details:not([open])'))button.focus({preventScroll:true});
}
export function possessionDetails(c,crew) {
  const item=c.possessions.inventory._items?.find(i=>itemResource(i)==='keepsakes');
  return `<hr><div class="eyebrow">PERSONAL KEEPSAKE</div>${item?`<p data-entity="${esc(item.id)}">${esc(ITEM_STYLES[item.style])} · quality ${item.quality}/4</p><p class="crew-hint">${esc(item.id)} · made by ${esc(crew.find(p=>p.id===item.maker)?.name||item.maker)}. ${item.style===c.housing.preference?'Matches my preference.':'A different style from my preference.'}</p>`:'<p>None owned. Available keepsakes can be collected during a new break.</p>'}
  ${item?itemPickupDetails(item):''}${c.health>0?`<button data-action="possession-policy" data-crew="${esc(c.id)}" aria-pressed="${c.possessions.collect}">${c.possessions.collect?'Stop collecting keepsakes':'Collect a keepsake during downtime'}</button>${item&&c.site!=='transit'?`<button data-action="possession-release" data-crew="${esc(c.id)}">Put keepsake down here</button>`:''}`:''}
  <p class="crew-hint">One keepsake slot, alongside a separate work-tool slot. Actual downtime provides enjoyment; quality and matching style help. Putting it down disables collection until enabled again.</p>`;
}

// Public-list context is deliberately explicit: carried items, machine inputs and
// paid batches keep their hold control without offering a new transport order.
export function itemRelocationReason(item, context) {
  const {state,site,tile,source}=context||{};
  if(!state||!tile||!['stock','drop','imports','output'].includes(source))return 'This item is not in public stock.';
  const actual=tileAt(state.sites[site],{x:tile.x,y:tile.y,z:tile.z??0});
  const inventory=source==='output'?actual?.machine?.output:actual?.[source];
  if(actual!==tile||!inventory?._items?.some(i=>i.id===item.id))return 'This item has moved. Select its current location.';
  if(item.withdrawalHold===true)return 'Release pickup before moving this item.';
  if(!depotWithdrawalAllowed(tile,source,itemResource(item)))return 'Release this depot’s supply hold before moving this item.';
  if(!availableItemInventory(state,site,{x:tile.x,y:tile.y,z:tile.z??0},source,inventory)._items?.some(i=>i.id===item.id))return 'Already claimed for pickup.';
  if(source==='stock' && tile.storage?.withdrawalReserves?.[itemResource(item)] && availableInventory(state,site,{x:tile.x,y:tile.y,z:tile.z??0},source,itemResource(item))<1)return 'No surplus above this depot’s minimum is available.';
  return null;
}
export function itemRelocationControl(item,context) {
  if(!context)return '';
  const reason=itemRelocationReason(item,context),{site,tile,source}=context;
  return `<br><button data-action="item-move" data-simulation-action="item.relocate" data-item="${esc(item.id)}" data-item-move-focus="${esc(item.id)}" data-site="${esc(site)}" data-source="${esc(source)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${tile.z??0}"${reason?' disabled':''}>Move and hold</button>${reason?`<small> ${esc(reason)}</small>`:''}`;
}
export function restoreItemMoveFocus(inspector,itemId,reopen=false) {
  const button=[...inspector.querySelectorAll('[data-item-move-focus]')].find(el=>el.dataset.itemMoveFocus===itemId);
  if(reopen&&button&&!button.disabled){const list=button.closest('[data-item-list]');if(list)list.open=true;}
  if(button&&!button.disabled&&!button.closest('details:not([open])'))button.focus({preventScroll:true});
}
export function createItemRelocationPicker() {
  let pick=null;
  return {
    stop(){pick=null;},
    current(state,site){if(pick&&(pick.state!==state||pick.site!==site))pick=null;return pick;},
    begin(state,site,data){
      if(data.site!==site)return {ok:false,message:'Choose an item at this site.'};
      const position={x:Number(data.x),y:Number(data.y),z:Number(data.z)};
      if(!Object.values(position).every(Number.isSafeInteger))return {ok:false,message:'Choose the item again.'};
      const tile=tileAt(state.sites[site],position),inventory=data.source==='output'?tile?.machine?.output:tile?.[data.source];
      const item=inventory?._items?.find(i=>i.id===data.item);
      if(!item)return {ok:false,message:'This item has moved. Select its current location.'};
      const reason=itemRelocationReason(item,{state,site,tile,source:data.source});
      if(reason)return {ok:false,message:reason};
      pick={state,site,item:item.id,origin:position};return {ok:true};
    },
    place(state,site,position,dispatch){
      const active=this.current(state,site);
      if(!active)return {ok:false,message:'Choose an item at this site first.'};
      const r=dispatch(state,active.item,site,position.x,position.y,position.z??0);
      if(r.ok)pick=null;
      return r;
    },
  };
}
