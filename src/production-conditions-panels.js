import { RESOURCES } from './data.js';
import { discreteResource } from './item-lots.js';
import { productionConditionsStatus } from './production-conditions.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const name = rule => `${rule.resource} ${rule.operator === 'at_least' ? 'at least' : 'below'} ${rule.amount}`;
const copyRules = rules => rules.map(({ resource, operator, amount }) => ({ resource, operator, amount }));

export function createProductionConditionsDrafts() {
  let owner = null; const drafts = new Map();
  const current = (s, site, x, y, z = 0) => {
    if (owner !== s) { owner = s; drafts.clear(); }
    const status = productionConditionsStatus(s, site, x, y, z);
    if (!status) return null;
    const address = `${site}:${x}:${y}:${z}`, conditions = copyRules(status.conditions), snapshot = JSON.stringify(conditions);
    let draft = drafts.get(address);
    if (!draft || !draft.dirty && draft.snapshot !== snapshot) {
      draft = { conditions, resource: 'ore', operator: 'at_least', amount: 1, dirty: false, snapshot };
      drafts.set(address, draft);
    }
    return draft;
  };
  const reset = (s, site, x, y, z = 0) => { drafts.delete(`${site}:${x}:${y}:${z}`); return current(s, site, x, y, z); };
  return { current, reset };
}

export function addProductionCondition(draft, resource, operator, rawAmount) {
  const amount = Number(rawAmount);
  if (!draft || !RESOURCES.includes(resource) || !['at_least', 'below'].includes(operator) || String(rawAmount).trim() === '' || !Number.isFinite(amount) || amount < 0 || amount > 1000000 || discreteResource(resource) && !Number.isSafeInteger(amount)) return { ok: false, message: 'Choose a resource, comparison and finite amount from 0 to 1000000. Individual items need whole quantities.' };
  const index = draft.conditions.findIndex(rule => rule.resource === resource && rule.operator === operator);
  if (index < 0 && draft.conditions.length >= 8) return { ok: false, message: 'Use at most eight rules. Remove a rule before adding another.' };
  const rule = { resource, operator, amount };
  if (index < 0) draft.conditions.push(rule); else draft.conditions[index] = rule;
  draft.resource = resource; draft.operator = operator; draft.amount = rawAmount; draft.dirty = true;
  return { ok: true };
}

export function productionConditionsDetails(s, site, x, y, z = 0, draft = null) {
  const status = productionConditionsStatus(s, site, x, y, z);
  if (!status) return '';
  draft ||= { conditions: copyRules(status.conditions), resource: 'ore', operator: 'at_least', amount: 1, dirty: false };
  return `<details data-panel-key="production-conditions-${site}-${x}-${y}-${z}" data-production-conditions><summary data-production-conditions-focus="summary">Start conditions</summary>
    <p data-production-conditions-status>${!status.conditions.length ? 'No start conditions. Normal production requirements still apply.' : status.met ? 'Start conditions are met.' : 'Waiting for start conditions.'}</p>
    ${status.conditions.length ? `<ul data-production-conditions-current>${status.conditions.map(rule => `<li>${esc(name(rule))} · available ${rule.available} · <strong>${rule.met ? 'Met' : 'Waiting'}</strong></li>`).join('')}</ul>` : ''}
    ${status.committed ? '<p data-production-conditions-committed>The current batch keeps its ingredients and work. These conditions govern the next batch.</p>' : ''}
    <p class="crew-hint">All rules must be met to start a batch. Counts cover available packaged supplies across this site and every installed floor. Supplies committed to other work are unavailable; these conditions do not reserve stock or guarantee a hauling path.</p>
    <form class="production-form" data-production-conditions-form>
      <label>Resource<select name="condition-resource" data-production-conditions-focus="resource">${RESOURCES.map(resource => `<option value="${resource}" ${draft.resource === resource ? 'selected' : ''}>${resource}</option>`).join('')}</select></label>
      <label>Comparison<select name="condition-operator" data-production-conditions-focus="operator"><option value="at_least" ${draft.operator === 'at_least' ? 'selected' : ''}>At least (≥)</option><option value="below" ${draft.operator === 'below' ? 'selected' : ''}>Below (&lt;)</option></select></label>
      <label>Amount<input name="condition-amount" data-production-conditions-focus="amount" type="number" min="0" max="1000000" step="any" value="${esc(draft.amount)}" required></label>
      <button type="submit" data-ui-action="production.conditions.rule.set" data-production-conditions-focus="add">Add or update rule</button>
    </form>
    <h3>Rules to apply · ${draft.conditions.length} / 8</h3>
    <ul class="freight-manifest" data-production-condition-draft>${draft.conditions.map(rule => `<li><span>${esc(name(rule))}</span><button data-action="production-condition-remove" data-ui-action="production.conditions.rule.remove" data-resource="${rule.resource}" data-operator="${rule.operator}" data-production-conditions-focus="remove:${rule.resource}:${rule.operator}" aria-label="Remove ${esc(name(rule))}">×</button></li>`).join('') || '<li>No conditions · unrestricted starts.</li>'}</ul>
    <button data-action="production-conditions-apply" data-simulation-action="production.conditions" data-production-conditions-focus="apply">Apply start conditions</button>
    ${draft.dirty ? '<p class="crew-hint" data-production-conditions-unsaved>Unsaved rule choices.</p>' : ''}
    <p class="crew-hint">Adding a rule changes the draft until you apply it. Updating the same resource and comparison replaces its amount. Remove every rule for unrestricted starts. Carried deliveries and already-started batches keep their normal rules.</p>
  </details>`;
}

export function restoreProductionConditionsFocus(inspector, focus) {
  if (!focus) return;
  const controls = [...inspector.querySelectorAll('[data-production-conditions-focus]')];
  (controls.find(control => control.dataset.productionConditionsFocus === focus && !control.disabled) || controls.find(control => control.dataset.productionConditionsFocus === 'summary'))?.focus({ preventScroll: true });
}
