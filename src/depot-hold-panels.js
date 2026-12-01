import { RESOURCES } from './data.js';
import { tileAt } from './spatial.js';
import { depotHoldStatus } from './depot-holds.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const resourceDraft = enabled => ({ enabled, snapshot:enabled, dirty:false });
const label = resource => resource === 'air' ? 'Breathing mix' : resource[0].toUpperCase() + resource.slice(1);

export function createDepotHoldDrafts() {
  let state = null, nextOwner = 0; const drafts = new Map();
  const current = (s,site,x,y,z = 0) => {
    if (state !== s) { state = s; drafts.clear(); }
    const key = `${site}:${x}:${y}:${z}`, tile = s?.sites?.[site] && tileAt(s.sites[site],{x,y,z});
    if (tile?.building !== 'stockpile' || !tile.storage) { drafts.delete(key); return null; }
    let draft = drafts.get(key);
    if (!draft || draft.tile !== tile || draft.storage !== tile.storage) {
      draft = { owner:++nextOwner, tile, storage:tile.storage, resource:RESOURCES[0], resources:{} }; drafts.set(key,draft);
    }
    const held = depotHoldStatus(tile).resources;
    for (const resource of RESOURCES) {
      const enabled = held.includes(resource), choice = draft.resources[resource];
      if (!choice || !choice.dirty && choice.snapshot !== enabled) draft.resources[resource] = resourceDraft(enabled);
    }
    return draft;
  };
  const reset = (s,site,x,y,z,resource) => {
    const draft = current(s,site,x,y,z);
    if (draft && RESOURCES.includes(resource)) draft.resources[resource] = resourceDraft(depotHoldStatus(draft.tile).resources.includes(resource));
    return draft;
  };
  return { current, reset };
}

export function readDepotHoldForm(form,draft) {
  const resource = form?.dataset.resource, choice = draft?.resources[resource], value = form?.elements['depot-hold']?.value;
  if (!RESOURCES.includes(resource) || resource !== draft?.resource || !choice || !['held','available'].includes(value)) return false;
  choice.enabled = value === 'held'; choice.dirty = true; return true;
}

export function selectDepotHoldResource(form,draft) {
  const resource = form?.elements['depot-hold-resource']?.value;
  if (!draft || form.dataset.resource !== draft.resource || !RESOURCES.includes(resource)) return false;
  draft.resource = resource; return true;
}

export function depotHoldDraftValue(resource,choice) {
  if (!RESOURCES.includes(resource) || !choice || typeof choice.enabled !== 'boolean') return { ok:false, message:'Choose a current depot resource and withdrawal policy.' };
  return { ok:true, enabled:choice.enabled };
}

export function depotHoldFormMatches(form,draft,site,selected) {
  return !!draft && !!selected && !selected.crew && form.dataset.depotHoldOwner === String(draft.owner) && form.dataset.depotSite === site && Number(form.dataset.depotX) === selected.x && Number(form.dataset.depotY) === selected.y && Number(form.dataset.depotZ) === (selected.z ?? 0) && RESOURCES.includes(form.dataset.resource) && form.dataset.resource === draft.resource;
}

export function depotHoldDetails(tile,site = '',draft = null) {
  if (tile?.building !== 'stockpile' || !tile.storage) return '';
  const status = depotHoldStatus(tile), z = tile.z ?? 0, resource = draft?.resource || RESOURCES[0];
  const held = status.resources.includes(resource), choice = draft?.resources[resource] || resourceDraft(held);
  const stored = held ? status.quantities[resource] : tile.stock?.[resource] || 0;
  return `<details data-panel-key="depot-holds-${esc(site)}-${tile.x}-${tile.y}-${z}" data-depot-holds><summary data-depot-hold-focus="summary">Supply holds</summary>
    <p class="crew-hint">Hold supplies here to block future colony withdrawals. Deliveries can still arrive. Already paid work, carried supplies and owned items stay usable. Holds do not prevent wildlife theft or decay.</p>
    <p class="crew-hint" data-depot-hold-summary>${status.resources.length ? 'Held: ' + status.resources.map(r => `${label(r)} (${Number(status.quantities[r].toFixed(3))})`).join(' · ') : 'No supplies held.'}</p>
      <form class="production-form" data-depot-hold-form data-simulation-action="depot.hold" data-resource="${resource}" data-depot-hold-owner="${draft?.owner ?? ''}" data-depot-site="${esc(site)}" data-depot-x="${tile.x}" data-depot-y="${tile.y}" data-depot-z="${z}">
        <label>Resource<select name="depot-hold-resource" aria-label="Supply hold resource" data-depot-hold-focus="resource">${RESOURCES.map(r => `<option value="${r}" ${r === resource ? 'selected' : ''}>${label(r)}${status.resources.includes(r) ? ' · held' : ''}</option>`).join('')}</select></label>
        <label>${label(resource)} withdrawals<select name="depot-hold" aria-label="${label(resource)} withdrawals" data-depot-hold-focus="${resource}:policy"><option value="available" ${!choice.enabled ? 'selected' : ''}>Allowed</option><option value="held" ${choice.enabled ? 'selected' : ''}>Held here</option></select></label>
        <p data-depot-hold-status="${resource}">${held ? 'Held here' : 'Withdrawals allowed'} · stored ${Number(stored.toFixed(3))} ${label(resource).toLowerCase()}.</p>
        <button type="submit" data-depot-hold-focus="${resource}:apply">Apply policy</button>
        <button type="button" data-action="depot-hold-release" data-simulation-action="depot.hold" data-depot-hold-focus="${resource}:release">Release hold</button>
        ${choice.dirty ? '<p class="crew-hint">Unsaved choice. Apply to change withdrawals.</p>' : ''}
      </form>
  </details>`;
}

export function restoreDepotHoldFocus(root,key) {
  if (key) [...root.querySelectorAll('[data-depot-hold-focus]')].find(element => element.dataset.depotHoldFocus === key)?.focus({preventScroll:true});
}
