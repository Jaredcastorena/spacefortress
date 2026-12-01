import { tileAt } from './spatial.js';
import { FOOD_KINDS, MEAL_RECIPES } from './food-data.js';
import { DEFAULT_DEPOT_FOOD_FILTER, validDepotFoodFilter, normalizeDepotFoodFilter } from './food-filter-rules.js';
import { depotFoodFilterStatus } from './depot-food-filters.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = value => structuredClone(value);
const numbers = ['minQuality','maxQuality','minFreshness'];
const ruleDraft = rule => ({ rule:clone(rule || DEFAULT_DEPOT_FOOD_FILTER), snapshot:JSON.stringify(rule), dirty:false });

export function createDepotFoodFilterDrafts() {
  let state = null, nextOwner = 0; const drafts = new Map();
  const current = (s, site, x, y, z = 0) => {
    if (state !== s) { state = s; drafts.clear(); }
    const key = `${site}:${x}:${y}:${z}`, tile = s.sites[site] && tileAt(s.sites[site],{x,y,z});
    if (tile?.building !== 'stockpile' || !tile.storage) { drafts.delete(key); return null; }
    let draft = drafts.get(key);
    if (!draft || draft.tile !== tile || draft.storage !== tile.storage) {
      draft = { owner:++nextOwner, tile, storage:tile.storage }; drafts.set(key,draft);
    }
    const rule = tile.storage.foodFilter || null;
    if (!draft.food || !draft.food.dirty && draft.food.snapshot !== JSON.stringify(rule)) draft.food = ruleDraft(rule);
    return draft;
  };
  const reset = (s,site,x,y,z) => {
    const draft = current(s,site,x,y,z);
    if (draft) draft.food = ruleDraft(draft.tile.storage.foodFilter || null);
    return draft;
  };
  return { current, reset };
}

// Input changes only detached drafts; the shared action owns stored policy.
export function readDepotFoodFilterForm(form, draft) {
  if (!draft?.food) return false;
  const rule = draft.food.rule;
  rule.preparation = form.elements.preparation.value;
  for (const field of ['kinds','recipes']) rule[field] = form.elements[`${field}-mode`].value === 'any' ? null : [...form.elements[field].selectedOptions].map(option => option.value);
  for (const field of numbers) rule[field] = form.elements[field].value;
  draft.food.dirty = true; return true;
}

export function depotFoodFilterDraftValue(family) {
  if (!family) return { ok:false, message:'Choose a current depot.' };
  const rule = clone(family.rule);
  for (const field of numbers) {
    if (String(rule[field]).trim() === '') return { ok:false, message:'Fill in the quality range and minimum freshness.' };
    rule[field] = Number(rule[field]);
  }
  if (!validDepotFoodFilter(rule)) return { ok:false, message:'Use quality 1–4 with minimum no greater than maximum, and freshness 0–100%.' };
  return { ok:true, filter:normalizeDepotFoodFilter(rule) };
}

export function depotFoodFilterFormMatches(form, draft, site, selected) {
  return !!draft && !!selected && !selected.crew && form.dataset.depotFoodFilterOwner === String(draft.owner) && form.dataset.depotSite === site && Number(form.dataset.depotX) === selected.x && Number(form.dataset.depotY) === selected.y && Number(form.dataset.depotZ) === (selected.z ?? 0);
}

export function depotFoodFilterDetails(tile, site = '', draft = null) {
  if (tile?.building !== 'stockpile' || !tile.storage) return '';
  const status = depotFoodFilterStatus(tile.stock,tile.storage.foodFilter), z = tile.z ?? 0;
  const family = draft?.food || ruleDraft(status.rule), rule = family.rule;
  const listField = (field,label,choices,scope) => `<label>${label} mode<select name="${field}-mode" data-depot-food-filter-focus="${field}:mode"><option value="any" ${rule[field] === null ? 'selected' : ''}>Any</option><option value="selected" ${rule[field] !== null ? 'selected' : ''}>Selected only</option></select></label>
    <label>${label}<select name="${field}" multiple size="${Math.min(5,Object.keys(choices).length)}" data-depot-food-filter-focus="${field}" ${rule[field] === null ? 'disabled' : ''}>${Object.entries(choices).map(([value,choice]) => `<option value="${value}" ${rule[field]?.includes(value) ? 'selected' : ''}>${esc(choice.name)}</option>`).join('')}</select></label>
    <p class="crew-hint">${rule[field] === null ? `Any ${label.toLowerCase()}.` : rule[field].length ? `${rule[field].length} selected. Use Ctrl or Command to select several.` : `None selected: no ${scope} deliveries.`}</p>`;
  const numberField = (field,label,max,step) => `<label>${label}<input name="${field}" data-depot-food-filter-focus="${field}" type="number" min="${field.includes('Quality') ? 1 : 0}" max="${max}" step="${step}" value="${esc(rule[field])}" required></label>`;
  return `<details data-panel-key="depot-food-filter-${esc(site)}-${tile.x}-${tile.y}-${z}" data-depot-food-filter><summary data-depot-food-filter-focus="summary">Food sorting</summary>
    <p class="crew-hint">This rule controls food storage deliveries. Accepted resources, room purpose, limits and capacity still apply. Rejected existing food remains usable and can move elsewhere.</p>
    <form class="production-form" data-depot-food-filter-form data-simulation-action="depot.food_filter" data-depot-food-filter-owner="${draft?.owner ?? ''}" data-depot-site="${esc(site)}" data-depot-x="${tile.x}" data-depot-y="${tile.y}" data-depot-z="${z}">
      <p data-depot-food-filter-status>${status.rule ? 'Food delivery rule applied.' : 'Any food properties.'} Stored: ${Number(status.matching.toFixed(2))} matching · ${Number(status.rejected.toFixed(2))} rejected by food rule.</p>
      <label>Preparation<select name="preparation" data-depot-food-filter-focus="preparation">${[['any','Any (raw and prepared)'],['raw','Raw only'],['prepared','Prepared only']].map(([value,label]) => `<option value="${value}" ${rule.preparation === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <h3>Raw food</h3><p class="crew-hint">Kinds apply only to raw portions. Unlabelled raw food counts as Ration.</p>
      ${listField('kinds','Raw kinds',FOOD_KINDS,'raw food')}
      <h3>Prepared meals</h3><p class="crew-hint">Recipes and quality apply only to prepared meals. Older meals without a recipe match Any recipes only.</p>
      ${listField('recipes','Meal recipes',MEAL_RECIPES,'prepared meal')}
      ${numberField('minQuality','Minimum meal quality',4,1)}${numberField('maxQuality','Maximum meal quality',4,1)}
      ${numberField('minFreshness','Minimum freshness (% remaining)',100,'any')}
      <p class="crew-hint">Freshness applies to raw and prepared food: 100% is fresh; 0% reaches its spoilage age. Deliveries are checked at their current age.</p>
      <button type="submit" data-depot-food-filter-focus="apply">Apply food rule</button>
      <button type="button" data-action="depot-food-filter-clear" data-simulation-action="depot.food_filter" data-depot-food-filter-focus="clear">Clear food rule</button>
      ${family.dirty ? '<p class="crew-hint">Unsaved choices. Apply to change deliveries.</p>' : ''}
    </form>
  </details>`;
}

export function restoreDepotFoodFilterFocus(root,key) {
  if (key) [...root.querySelectorAll('[data-depot-food-filter-focus]')].find(element => element.dataset.depotFoodFilterFocus === key)?.focus({preventScroll:true});
}
