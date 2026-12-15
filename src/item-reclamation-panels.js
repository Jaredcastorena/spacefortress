import { itemResource } from './item-lots.js';
import { TOOL_MATERIALS, TOOL_KINDS } from './tool-data.js';
import { quantity } from './inventory.js';
import { availableItemInventory, availableInventory } from './inventory-reservations.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { tileAt } from './spatial.js';
import { itemReclamationStatus } from './item-reclamation.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const installed = (s,site,tile) => tile && tileAt(s?.sites?.[site],{x:tile.x,y:tile.y,z:tile.z??0}) === tile;
const liveWorkshop = (s,site,tile) => installed(s,site,tile) && tile.building === 'toolbench' && tile.hp > 0 && tile.machine;

// These are public choices, not reservations. The shared action rechecks custody.
export function itemReclamationChoices(s,site,target) {
  if (!liveWorkshop(s,site,target)) return [];
  const choices = [], batch = quantity(target.machine.batch) > 0;
  for (const tile of s.sites[site].tiles) {
    if (!installed(s,site,tile)) continue;
    for (const [source,inventory,label] of [
      ['stock',tile.building === 'stockpile' ? tile.stock : null,'depot'],
      ['imports',tile.building === 'dock' ? tile.imports : null,'dock imports'],
      ['drop',tile.drop,'ground'],
      ['output',tile.building === 'toolbench' && tile.hp > 0 ? tile.machine?.output : null,'workshop output'],
      ['input',tile === target ? tile.machine.input : null,'this workshop input'],
    ]) {
      if (!inventory) continue;
      const available = source === 'input' ? inventory : availableItemInventory(s,site,{x:tile.x,y:tile.y,z:tile.z??0},source,inventory);
      for (const item of inventory._items || []) {
        if (itemResource(item) !== 'tools' || !Object.hasOwn(TOOL_MATERIALS,item.material)) continue;
        const elsewhere = Object.values(s.sites).some(place => place.tiles.some(other => other !== target && other.machine?.reclaimItem === item.id));
        const reason = batch ? 'Finish the current batch first.' : elsewhere ? 'Selected for reclamation at another workshop.' : source === 'input' ? null : item.withdrawalHold ? 'Release this item’s pickup hold first.' : !depotWithdrawalAllowed(tile,source,'tools') ? 'Release this depot’s supply hold first.' : !available._items?.some(actual => actual.id === item.id) ? 'Already claimed for pickup.' : source === 'stock' && tile.storage?.withdrawalReserves?.tools && availableInventory(s,site,{x:tile.x,y:tile.y,z:tile.z??0},source,'tools') < 1 ? 'No surplus above this depot’s minimum is available.' : null;
        choices.push({item,source,tile,reason,location:`${label} ${tile.x}/${tile.y} · floor ${tile.z??0}`,waiting:source === 'drop' || source === 'output'});
      }
    }
  }
  return choices;
}

export function createItemReclamationDrafts() {
  let state = null, nextOwner = 0; const drafts = new Map();
  const current = (s,site,x,y,z=0) => {
    if (state !== s) { state = s; drafts.clear(); }
    const key = `${site}:${x}:${y}:${z}`, tile = tileAt(s?.sites?.[site],{x,y,z});
    if (!liveWorkshop(s,site,tile)) { drafts.delete(key); return null; }
    let draft = drafts.get(key);
    if (!draft || draft.tile !== tile || draft.machine !== tile.machine) { draft = {owner:++nextOwner,tile,machine:tile.machine,item:'',dirty:false}; drafts.set(key,draft); }
    if (!draft.dirty) draft.item = tile.machine.reclaimItem || '';
    return draft;
  };
  return {current,reset(s,site,x,y,z=0) { const draft = current(s,site,x,y,z); if(draft) { draft.dirty=false;draft.item=draft.machine.reclaimItem||''; } return draft; }};
}
export function itemReclamationFormMatches(form,draft,site,selected) {
  return !!draft && !!selected && !selected.crew && form?.dataset.reclaimOwner === String(draft.owner) && form.dataset.reclaimSite === site && Number(form.dataset.reclaimX) === selected.x && Number(form.dataset.reclaimY) === selected.y && Number(form.dataset.reclaimZ) === (selected.z??0);
}
export function readItemReclamationForm(form,draft) {
  const field = form?.elements['reclaim-item'];
  if (!draft || !field || field.disabled || !/^item-[1-9]\d*$/.test(field.value)) return false;
  draft.item = field.value; draft.dirty = true; return true;
}
export function restoreItemReclamationFocus(inspector,focus) {
  if (!focus) return;
  const field = [...inspector.querySelectorAll('[data-reclaim-focus]')].find(el=>el.dataset.reclaimFocus===focus);
  if (field && !field.disabled && !field.closest('details:not([open])')) field.focus({preventScroll:true});
}
export function itemReclamationDetails(s,site,tile,draft=null) {
  if (!liveWorkshop(s,site,tile)) return '';
  const status = itemReclamationStatus(s,site,tile.x,tile.y,tile.z??0), choices = itemReclamationChoices(s,site,tile), selected = draft?.item || tile.machine.reclaimItem || '';
  const choice = choices.find(c=>c.item.id===selected), batch = quantity(tile.machine.batch)>0;
  const stage = {waiting:'Waiting for pickup',input:'Delivered to this workshop',carried:'Being carried to this workshop',committed:'Committed to the active batch',unavailable:'Unavailable at this workshop'};
  const carrierName = status?.carrier && s.crew.find(c=>c.id===status.carrier)?.name;
  const ownerLocation = choices.find(c=>c.item.id===status?.item)?.location;
  const details = choice ? `${TOOL_MATERIALS[choice.item.material].name} ${TOOL_KINDS[choice.item.kind].name} · quality ${choice.item.quality}/4 · condition ${choice.item.condition.toFixed(1)}% · ${choice.location}` : '';
  return `<details data-panel-key="item-reclamation-${esc(site)}-${tile.x}-${tile.y}-${tile.z??0}" data-item-reclamation><summary data-reclaim-focus="summary">Reclaim one exact tool</summary>
    <p class="crew-hint">Workshop ${tile.x}/${tile.y} · floor ${tile.z??0}. Permanently destroys the chosen tool in one staffed batch. The choice requests this identity without reserving it; other work may take it first.</p>
    ${status?`<p data-reclamation-status="${esc(status.stage)}"><strong>${esc(status.item)}</strong> · ${esc(stage[status.stage]||status.stage)}${carrierName?` · ${esc(carrierName)}`:''}${ownerLocation?`<br>${esc(ownerLocation)}`:''}${status.blockedReason?`<br>${esc(status.blockedReason)}`:''}</p>${status.stage==='committed'?'<p class="crew-hint">This batch cannot be undone. The same tool will be consumed when work finishes.</p>':''}`:''}
    <form class="production-form" data-item-reclamation-form data-simulation-action="item.reclaim" data-reclaim-owner="${draft?.owner??''}" data-reclaim-site="${esc(site)}" data-reclaim-x="${tile.x}" data-reclaim-y="${tile.y}" data-reclaim-z="${tile.z??0}">
      <label>Exact tool<select name="reclaim-item" aria-label="Exact tool to reclaim" data-reclaim-focus="item"${batch?' disabled':''}><option value=""${!selected?' selected':''}>Choose a physical tool</option>${selected&&!choice?`<option value="${esc(selected)}" selected disabled>${esc(selected)} · no longer in public stock or this input</option>`:''}${choices.map(c=>`<option value="${esc(c.item.id)}"${c.item.id===selected?' selected':''}${c.reason?' disabled':''}>${esc(c.item.id)} · ${esc(TOOL_MATERIALS[c.item.material].name)} ${esc(TOOL_KINDS[c.item.kind].name)} · quality ${esc(c.item.quality)}/4 · condition ${esc(c.item.condition.toFixed(1))}% · ${esc(c.location)}${c.reason?` · ${esc(c.reason)}`:''}</option>`).join('')}</select></label>
      ${choice?`<p data-reclamation-choice>${esc(selected)} · ${esc(details)}${choice.reason?`<br>${esc(choice.reason)}`:''}</p>`:''}
      <p class="crew-hint">Ground and workshop-output tools wait for ordinary delivery to a depot first. Supply routes, pickup holds, start conditions and crew access still apply. Changing the future recipe or quantity replaces this exact selection.</p>
      ${!choices.length?'<p>No public tools or waiting input tools at this site.</p>':''}${batch?'<p>Finish the current batch before choosing another tool.</p>':''}
      <button type="submit" data-reclaim-focus="apply"${!choice||choice.reason||batch?' disabled':''}>Reclaim this tool</button>
      ${status?.pending?'<button type="button" data-action="item-reclaim-cancel" data-simulation-action="production.reclaim_cancel" data-reclaim-focus="cancel">Cancel selected reclamation</button>':''}
    </form></details>`;
}
