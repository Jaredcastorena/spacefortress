import { tileAt } from './spatial.js';
import { TOOL_KINDS, TOOL_MATERIALS } from './tool-data.js';
import { ITEM_STYLES } from './item-lots.js';
import { DEFAULT_DEPOT_ITEM_FILTERS, depotItemFilterStatus, validDepotItemFilter, normalizeDepotItemFilter } from './depot-item-filters.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = value => structuredClone(value);
const lists = resource => resource === 'tools' ? ['kinds','materials'] : ['styles'];
const numbers = resource => resource === 'tools' ? ['minQuality','maxQuality','minCondition','maxCondition'] : ['minQuality','maxQuality'];
const familyDraft = (resource, rule) => ({ rule:clone(rule || DEFAULT_DEPOT_ITEM_FILTERS[resource]), snapshot:JSON.stringify(rule), dirty:false });

export function createDepotItemFilterDrafts() {
  let state = null, nextOwner = 0; const drafts = new Map();
  const current = (s, site, x, y, z = 0) => {
    if (state !== s) { state = s; drafts.clear(); }
    const key = `${site}:${x}:${y}:${z}`, tile = tileAt(s.sites[site],{x,y,z});
    if (tile?.building !== 'stockpile' || !tile.storage) { drafts.delete(key); return null; }
    let draft = drafts.get(key);
    if (!draft || draft.tile !== tile || draft.storage !== tile.storage) {
      draft = { owner:++nextOwner, tile, storage:tile.storage }; drafts.set(key,draft);
    }
    for (const resource of ['tools','keepsakes']) {
      const rule = tile.storage.itemFilters?.[resource] || null;
      if (!draft[resource] || !draft[resource].dirty && draft[resource].snapshot !== JSON.stringify(rule)) draft[resource] = familyDraft(resource,rule);
    }
    return draft;
  };
  const reset = (s,site,x,y,z,resource) => {
    const draft = current(s,site,x,y,z);
    if (draft) draft[resource] = familyDraft(resource,draft.tile.storage.itemFilters?.[resource] || null);
    return draft;
  };
  return { current, reset };
}

// Form values remain drafts until the shared action validates and applies them.
export function readDepotItemFilterForm(form, draft) {
  const resource = form.dataset.resource, family = draft?.[resource];
  if (!family) return false;
  for (const field of lists(resource)) family.rule[field] = form.elements[`${field}-mode`].value === 'any' ? null : [...form.elements[field].selectedOptions].map(option => option.value);
  for (const field of numbers(resource)) family.rule[field] = form.elements[field].value;
  family.dirty = true; return true;
}

export function depotItemFilterDraftValue(resource, family) {
  if (!family) return { ok:false, message:'Choose a current depot.' };
  const rule = clone(family.rule);
  for (const field of numbers(resource)) {
    if (String(rule[field]).trim() === '') return { ok:false, message:'Fill in both ends of every quality and condition range.' };
    rule[field] = Number(rule[field]);
  }
  if (!validDepotItemFilter(resource,rule)) return { ok:false, message:'Use quality 1–4 and tool condition 0–100%, with each minimum no greater than its maximum.' };
  return { ok:true, filter:normalizeDepotItemFilter(resource,rule) };
}

export function depotItemFilterFormMatches(form, draft, site, selected) {
  return !!draft && !!selected && !selected.crew && form.dataset.depotFilterOwner === String(draft.owner) && form.dataset.depotSite === site && Number(form.dataset.depotX) === selected.x && Number(form.dataset.depotY) === selected.y && Number(form.dataset.depotZ) === (selected.z ?? 0);
}

export function depotItemFilterDetails(tile, site = '', draft = null) {
  if (tile?.building !== 'stockpile' || !tile.storage) return '';
  const status = depotItemFilterStatus(tile), z = tile.z ?? 0;
  const listField = (resource,rule,field,label,choices) => `<label>${label} mode<select name="${field}-mode" data-depot-filter-mode data-depot-filter-focus="${resource}:${field}:mode"><option value="any" ${rule[field] === null ? 'selected' : ''}>Any</option><option value="selected" ${rule[field] !== null ? 'selected' : ''}>Selected only</option></select></label>
    <label>${label}<select name="${field}" multiple size="${Object.keys(choices).length}" data-depot-filter-focus="${resource}:${field}" ${rule[field] === null ? 'disabled' : ''}>${Object.entries(choices).map(([value,label]) => `<option value="${value}" ${rule[field]?.includes(value) ? 'selected' : ''}>${esc(label.name || label)}</option>`).join('')}</select></label>
    <p class="crew-hint">${rule[field] === null ? `Any ${label.toLowerCase()}.` : rule[field].length ? `${rule[field].length} selected. Use Ctrl or Command to select several.` : 'None selected: no matching deliveries.'}</p>`;
  const rangeField = (resource,rule,field,label,max,step) => `<label>${label}<input name="${field}" data-depot-filter-focus="${resource}:${field}" type="number" min="${field.includes('Quality') ? 1 : 0}" max="${max}" step="${step}" value="${esc(rule[field])}" required></label>`;
  return `<details data-panel-key="depot-item-filters-${esc(site)}-${tile.x}-${tile.y}-${z}" data-depot-item-filters><summary data-depot-filter-focus="summary">Item sorting</summary>
    <p class="crew-hint">These rules control storage deliveries. Accepted resources, room purpose, limits and capacity still apply. Rejected existing stock remains usable and can move elsewhere.</p>
    ${['tools','keepsakes'].map(resource => {
      const family = draft?.[resource] || familyDraft(resource,status.rules[resource]), rule = family.rule;
      return `<form class="production-form" data-depot-item-filter-form data-simulation-action="depot.item_filter" data-resource="${resource}" data-depot-filter-owner="${draft?.owner ?? ''}" data-depot-site="${esc(site)}" data-depot-x="${tile.x}" data-depot-y="${tile.y}" data-depot-z="${z}">
        <h3>${resource === 'tools' ? 'Tools' : 'Keepsakes'}</h3><p data-depot-filter-status="${resource}">${status.rules[resource] ? 'Delivery rule applied.' : 'Any item properties.'} Stored: ${status.matching[resource]} matching · ${status.rejected[resource]} rejected by item rule.</p>
        ${resource === 'tools' ? listField(resource,rule,'kinds','Tool kinds',TOOL_KINDS) + listField(resource,rule,'materials','Tool materials',TOOL_MATERIALS) : listField(resource,rule,'styles','Keepsake styles',ITEM_STYLES)}
        ${rangeField(resource,rule,'minQuality','Minimum quality',4,1)}${rangeField(resource,rule,'maxQuality','Maximum quality',4,1)}
        ${resource === 'tools' ? rangeField(resource,rule,'minCondition','Minimum condition (% remaining)',100,'any') + rangeField(resource,rule,'maxCondition','Maximum condition (% remaining)',100,'any') + '<p class="crew-hint">Condition measures wear: 100% is unworn; 0% is worn out.</p>' : ''}
        <button type="submit" data-depot-filter-focus="${resource}:apply">Apply ${resource} rule</button>
        <button type="button" data-action="depot-item-filter-clear" data-simulation-action="depot.item_filter" data-depot-filter-focus="${resource}:clear">Clear ${resource} rule</button>
        ${family.dirty ? '<p class="crew-hint">Unsaved choices. Apply to change deliveries.</p>' : ''}
      </form>`;
    }).join('')}
  </details>`;
}

export function restoreDepotItemFilterFocus(root,key) {
  if (key) [...root.querySelectorAll('[data-depot-filter-focus]')].find(element => element.dataset.depotFilterFocus === key)?.focus({preventScroll:true});
}
