import { tileAt } from './spatial.js';
import { DEPOT_RESERVE_RULES, depotReserveStatus, depotWithdrawalBudget } from './depot-reserves.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = value => Number(value.toFixed(3));
const label = resource => resource === 'air' ? 'Breathing mix' : resource[0].toUpperCase() + resource.slice(1);
const choiceFor = minimum => ({minimum:String(minimum), snapshot:minimum, dirty:false});
function currentOwner(draft) {
  return !!draft && draft.state?.sites?.[draft.site] === draft.siteOwner &&
    tileAt(draft.siteOwner,{x:draft.tile.x,y:draft.tile.y,z:draft.tile.z ?? 0}) === draft.tile &&
    draft.tile.building === 'stockpile' && draft.tile.storage === draft.storage;
}

export function createDepotReserveDrafts() {
  let state = null, nextOwner = 0; const drafts = new Map();
  const current = (s,site,x,y,z=0) => {
    if (state !== s) { state = s; drafts.clear(); }
    const key = `${site}:${x}:${y}:${z}`, siteOwner = s?.sites?.[site], tile = siteOwner && tileAt(siteOwner,{x,y,z});
    if (tile?.building !== 'stockpile' || !tile.storage) { drafts.delete(key); return null; }
    let draft = drafts.get(key);
    if (!draft || !currentOwner(draft) || draft.tile !== tile) {
      draft = {owner:++nextOwner,state:s,site,siteOwner,tile,storage:tile.storage,resource:DEPOT_RESERVE_RULES.resources[0],resources:{}};
      drafts.set(key,draft);
    }
    const status = depotReserveStatus(tile);
    for (const resource of DEPOT_RESERVE_RULES.resources) {
      const minimum = status.minimums[resource] ?? 0, choice = draft.resources[resource];
      if (!choice || !choice.dirty && choice.snapshot !== minimum) draft.resources[resource] = choiceFor(minimum);
    }
    return draft;
  };
  return {current, reset(s,site,x,y,z=0,resource) {
    const draft = current(s,site,x,y,z);
    if (draft && DEPOT_RESERVE_RULES.resources.includes(resource)) draft.resources[resource] = choiceFor(depotReserveStatus(draft.tile).minimums[resource] ?? 0);
    return draft;
  }};
}

export function depotReserveFormMatches(form,draft,site,selected) {
  const data = form?.dataset;
  return !!data && currentOwner(draft) && !!selected && !selected.crew && draft.site === site &&
    data.depotReserveOwner === String(draft.owner) && data.site === site && data.x === String(selected.x) &&
    data.y === String(selected.y) && data.z === String(selected.z ?? 0) && data.resource === draft.resource &&
    selected.x === draft.tile.x && selected.y === draft.tile.y && (selected.z ?? 0) === (draft.tile.z ?? 0);
}

export function readDepotReserveForm(form,draft) {
  const resource = form?.dataset?.resource, minimum = form?.elements?.['depot-reserve-minimum']?.value;
  if (!currentOwner(draft) || resource !== draft.resource || !DEPOT_RESERVE_RULES.resources.includes(resource) || typeof minimum !== 'string') return false;
  draft.resources[resource].minimum = minimum; draft.resources[resource].dirty = true; return true;
}

export function selectDepotReserveResource(form,draft) {
  const resource = form?.elements?.['depot-reserve-resource']?.value;
  if (!currentOwner(draft) || form?.dataset?.resource !== draft.resource || !DEPOT_RESERVE_RULES.resources.includes(resource)) return false;
  draft.resource = resource; return true;
}

export function depotReserveDraftValue(resource,choice) {
  const minimum = Number(choice?.minimum), whole = DEPOT_RESERVE_RULES.integerResources.includes(resource);
  if (!DEPOT_RESERVE_RULES.resources.includes(resource) || !choice || typeof choice.minimum !== 'string' || choice.minimum.trim() === '' ||
    !Number.isFinite(minimum) || minimum < 0 || minimum > DEPOT_RESERVE_RULES.maximum || whole && !Number.isSafeInteger(minimum))
    return {ok:false,message:`Use a quantity from 0 to ${DEPOT_RESERVE_RULES.maximum}. Tools and keepsakes need whole quantities.`};
  return {ok:true,minimum};
}

export function depotReserveDetails(tile,site='',draft=null) {
  const status = depotReserveStatus(tile);
  if (!status || draft && (!currentOwner(draft) || draft.tile !== tile || draft.site !== site)) return '';
  const z = tile.z ?? 0, resource = draft?.resource || DEPOT_RESERVE_RULES.resources[0], minimum = status.minimums[resource] ?? 0;
  const choice = draft?.resources[resource] || choiceFor(minimum), stored = tile.stock?.[resource] || 0, surplus = depotWithdrawalBudget(tile,'stock',resource);
  const configured = DEPOT_RESERVE_RULES.resources.filter(r => Object.hasOwn(status.minimums,r));
  return `<details data-panel-key="depot-reserves-${esc(site)}-${tile.x}-${tile.y}-${z}" data-depot-reserves><summary data-depot-reserve-focus="summary">Minimum reserves</summary>
    <p class="crew-hint">Keep a minimum quantity here while allowing withdrawals from the surplus. All routine colony withdrawals, including crew meals, water and suit supplies, respect it. This does not order refills.</p>
    ${configured.length ? `<dl data-depot-reserve-summary>${configured.map(r => `<dt>${label(r)}</dt><dd>Stored ${number(status.quantities[r])} · minimum ${number(status.minimums[r])} · surplus ${number(status.surplus[r])}</dd>`).join('')}</dl>` : '<p data-depot-reserve-summary>No minimum reserves configured.</p>'}
    <form class="production-form" data-depot-reserve-form data-simulation-action="depot.reserve" data-depot-reserve-owner="${draft?.owner ?? ''}" data-site="${esc(site)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${z}" data-resource="${resource}">
      <label>Resource<select name="depot-reserve-resource" aria-label="Minimum reserve resource" data-depot-reserve-focus="resource">${DEPOT_RESERVE_RULES.resources.map(r => `<option value="${r}"${r === resource ? ' selected' : ''}>${label(r)}${status.minimums[r] ? ` · minimum ${number(status.minimums[r])}` : ''}</option>`).join('')}</select></label>
      <label>${label(resource)} minimum<input name="depot-reserve-minimum" aria-label="${label(resource)} minimum reserve" data-depot-reserve-focus="${resource}:minimum" type="number" min="0" max="${DEPOT_RESERVE_RULES.maximum}" step="${DEPOT_RESERVE_RULES.integerResources.includes(resource)?'1':'any'}" value="${esc(choice.minimum)}" required></label>
      <p data-depot-reserve-status="${resource}">Stored ${number(stored)} · applied minimum ${number(minimum)} · surplus ${number(surplus)}.</p>
      <button type="submit" data-depot-reserve-focus="${resource}:apply">Apply minimum</button>
      <button type="button" data-action="depot-reserve-clear" data-simulation-action="depot.reserve" data-depot-reserve-focus="${resource}:clear">Clear minimum</button>
      ${choice.dirty ? '<p class="crew-hint" data-depot-reserve-unsaved>Unsaved minimum. Apply to change withdrawals.</p>' : ''}
    </form>
    <p class="crew-hint">Stored is the actual stock in this depot. Surplus is after minimum reserves and supply holds, before pickup claims and selection filters; it may not all be available to a particular request. A reserve protects a quantity, not specific food lots or item IDs.</p>
    <p class="crew-hint">Zero clears this resource’s minimum. Supply holds still block all withdrawals of held resources. Already paid work, delivered inputs and carried supplies keep their owners. Raising a minimum can cancel pickups that have not collected their supplies. Wildlife, spoilage and destruction can reduce stock below the minimum.</p>
  </details>`;
}

export function restoreDepotReserveFocus(inspector,key) {
  if (!key) return;
  const controls = [...inspector.querySelectorAll('[data-depot-reserve-focus]')];
  const target = controls.find(control => control.dataset.depotReserveFocus === key && !control.disabled) || controls.find(control => control.dataset.depotReserveFocus === 'summary');
  if (target && (target.dataset.depotReserveFocus === 'summary' || !target.closest('details:not([open])'))) target.focus({preventScroll:true});
}
