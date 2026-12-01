import { RESOURCES } from './data.js';
import { siteDefinition } from './region.js';
import { shuttlePresence } from './outposts.js';
import { expeditionCandidates, expeditionCrewLimits, expeditionCrewCountAllowed } from './expedition-readiness.js';
import { freightStatus } from './freight.js';
import { supplyRunStatus } from './supply-runs.js';
import { inventoryText } from './industry-panels.js';
import { quantity } from './inventory.js';
import { discreteResource } from './item-lots.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const phases = { loading: 'Loading at home', preparing: 'Preparing departure', outbound: 'Flying to destination', unloading: 'Unloading at destination', returning: 'Returning home', complete: 'Delivered · crew home', interrupted: 'Interrupted', cancelled: 'Automation cancelled' };
const number = value => String(Number(value || 0));

export function createSupplyRunDrafts() {
  let owner = null, draft;
  return s => {
    if (owner !== s) { owner = s; draft = { site: '', crewIds: [], items: {}, resource: 'alloy', amount: 1 }; }
    return draft;
  };
}

export function addSupplyRunItem(draft, resource, rawAmount) {
  const units = Number(rawAmount), total = (draft.items[resource] || 0) + units;
  if (!RESOURCES.includes(resource) || !Number.isFinite(units) || units <= 0 || !Number.isFinite(total) || !Number.isFinite(quantity({ ...draft.items, [resource]: total })) || (discreteResource(resource) && !Number.isSafeInteger(total))) return false;
  draft.items[resource] = total; draft.resource = resource; draft.amount = rawAmount;
  return true;
}

export function supplyRunDetails(s, siteId = 'surface', draft = {}) {
  const status = supplyRunStatus(s);
  if (siteId !== 'surface' && status?.site !== siteId) return '';
  const report = status ? `<section data-supply-run-id="${esc(status.id)}" data-supply-phase="${esc(status.phase)}">
    <p><strong>${esc(phases[status.phase] || status.phase)}</strong> · ${esc(siteDefinition(s, status.site)?.name || status.site)}</p>
    <dl><dt>Selected crew</dt><dd>${status.crewIds.map(id => esc(s.crew.find(c => c.id === id)?.name || id)).join(' · ')}</dd><dt>Requested delivery</dt><dd>${esc(inventoryText(status.items))}</dd>
    ${status.deliveredAt != null ? `<dt>Delivery confirmed</dt><dd>Tick ${status.deliveredAt}</dd>` : ''}${status.returnedAt != null ? `<dt>Return confirmed</dt><dd>Tick ${status.returnedAt}</dd>` : ''}</dl>
    ${status.message ? `<p ${status.blocked ? 'data-supply-blocked' : 'data-supply-message'}>${esc(status.message)}</p>` : ''}
    ${status.active ? '<button data-action="supply-cancel" data-simulation-action="supply.cancel" data-supply-focus="cancel">Stop automation</button><p class="crew-hint">Stops this order. Current hauling, cargo and travel remain in place for manual control.</p>' : ''}
  </section>` : '';
  let editor = '';
  if (siteId === 'surface' && !status?.active) {
    const destinations = Object.keys(s.sites).filter(id => id !== 'surface' && shuttlePresence(s, id).terminal?.condition > 0);
    const selected = draft.crewIds || [], items = draft.items || {}, limits = expeditionCrewLimits(s, draft.site), candidates = expeditionCandidates(s);
    const canStart = destinations.includes(draft.site) && expeditionCrewCountAllowed(s, draft.site, selected.length) && quantity(items) > 0 && !freightStatus(s).blocked;
    editor = `<form class="production-form freight-form" data-supply-form>
      <label>Destination<select name="supply-site" data-supply-focus="destination"><option value="">Choose an existing dock</option>${destinations.map(id => `<option value="${esc(id)}" ${draft.site === id ? 'selected' : ''}>${esc(siteDefinition(s, id)?.name || id)}</option>`).join('')}</select></label>
      <label>Material<select name="supply-resource" data-supply-focus="resource">${RESOURCES.map(r => `<option value="${r}" ${r === (draft.resource || 'alloy') ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
      <label>Units<input name="supply-amount" data-supply-focus="amount" type="number" min="0" step="any" value="${esc(draft.amount ?? 1)}" required></label>
      <button type="submit" data-ui-action="supply.manifest.add" data-supply-focus="add">Add to delivery</button>
    </form>
    <ul class="freight-manifest" data-supply-manifest>${Object.entries(items).map(([resource, units]) => `<li><span>${esc(resource)} · ${number(units)}</span><button data-action="supply-draft-remove" data-ui-action="supply.manifest.remove" data-resource="${esc(resource)}" data-supply-focus="remove:${esc(resource)}" aria-label="Remove ${esc(resource)} from delivery">×</button></li>`).join('') || '<li>No materials selected.</li>'}</ul>
    <details data-panel-key="supply-crew"><summary data-supply-focus="crew-summary">Choose ${limits.min === 1 ? 'one or two crew' : 'two crew'} · ${selected.length} selected</summary><div class="supply-run-crew">${candidates.map(candidate => {
      const crew = s.crew.find(c => c.id === candidate.id), chosen = selected.includes(crew.id);
      return `<button class="crew-row" data-action="supply-crew" data-ui-action="supply.crew.select" data-crew="${esc(crew.id)}" data-supply-focus="crew:${esc(crew.id)}" aria-pressed="${chosen}" ${!chosen && (!candidate.eligible || selected.length >= limits.max) ? 'disabled' : ''}><span aria-hidden="true">${chosen ? '☑' : '☐'}</span><span class="crew-text"><strong>${esc(crew.name)}</strong><small>${esc(candidate.eligible ? crew.role : candidate.reason)}</small></span></button>`;
    }).join('')}</div></details>
    <button data-action="supply-start" data-simulation-action="supply.start" data-supply-focus="start" ${canStart ? '' : 'disabled'}>Start supply run · ${number(quantity(items))} units</button>
    <p class="crew-hint">One delivery from home, then the selected crew return. Crew haul the manifest and prepare paid travel supplies. Draft quantities do not reserve goods.</p>${!destinations.length ? '<p>No usable remote dock is known.</p>' : ''}`;
  }
  return `<details data-panel-key="supply-run" data-supply-run><summary data-supply-focus="summary">Supply run${status ? ` · ${esc(phases[status.phase] || status.phase)}` : ''}</summary>${report}${editor}</details>`;
}

export function restoreSupplyRunFocus(inspector, key) {
  if (!key) return;
  const controls = [...inspector.querySelectorAll('[data-supply-focus]')];
  const target = controls.find(control => control.dataset.supplyFocus === key && !control.disabled) || controls.find(control => control.dataset.supplyFocus === 'summary');
  target?.focus({ preventScroll: true });
}
