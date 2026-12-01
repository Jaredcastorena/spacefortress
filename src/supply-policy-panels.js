import { RESOURCES } from './data.js';
import { siteDefinition } from './region.js';
import { shuttlePresence } from './outposts.js';
import { expeditionCandidates, expeditionCrewLimits, expeditionCrewCountAllowed } from './expedition-readiness.js';
import { supplyPolicyStatus } from './supply-policies.js';
import { inventoryText } from './industry-panels.js';
import { discreteResource } from './item-lots.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fresh = () => ({ policy: null, site: '', crewIds: [], targets: {}, homeReserve: {}, interval: 60, enabled: true, resource: 'food', target: 1, reserve: 0 });
const counts = value => Object.entries(value || {}).filter(([,n]) => n > 0).map(([r,n]) => `${r} ${n}`).join(' · ') || 'None';

export function createSupplyPolicyDrafts() {
  let owner = null, draft;
  const current = s => { if (owner !== s) { owner = s; draft = fresh(); } return draft; };
  const select = (s, site) => {
    current(s);
    const policy = s.supplyPolicies?.orders.find(order => order.site === site);
    draft = policy ? { ...fresh(), policy: policy.id, site, crewIds: [...policy.crewIds], targets: { ...policy.targets }, homeReserve: { ...policy.homeReserve }, interval: policy.interval, enabled: policy.enabled } : { ...fresh(), site };
    draft.resource = Object.keys(draft.targets)[0] || 'food'; draft.target = draft.targets[draft.resource] ?? 1; draft.reserve = draft.homeReserve[draft.resource] ?? 0;
    return draft;
  };
  return { current, select, reset: s => select(s, '') };
}

export function setSupplyPolicyResource(draft, resource, targetValue, reserveValue) {
  const target = Number(targetValue), reserve = Number(reserveValue);
  if (!RESOURCES.includes(resource) || targetValue === '' || reserveValue === '' || !Number.isFinite(target) || !Number.isFinite(reserve) || target < 0 || reserve < 0 || discreteResource(resource) && (!Number.isSafeInteger(target) || !Number.isSafeInteger(reserve))) return false;
  if (target) draft.targets[resource] = target; else delete draft.targets[resource];
  if (reserve) draft.homeReserve[resource] = reserve; else delete draft.homeReserve[resource];
  draft.resource = resource; draft.target = targetValue; draft.reserve = reserveValue;
  return true;
}

export function supplyPolicyDetails(s, siteId = 'surface', draft = fresh()) {
  if (!s.sites[siteId]) return '';
  const policies = supplyPolicyStatus(s).filter(policy => siteId === 'surface' || policy.site === siteId);
  const destinations = Object.keys(s.sites).filter(id => id !== 'surface' && shuttlePresence(s, id).terminal?.condition > 0);
  const limits = expeditionCrewLimits(s, draft.site), candidates = expeditionCandidates(s);
  const valid = destinations.includes(draft.site) && expeditionCrewCountAllowed(s, draft.site, draft.crewIds.length) && Object.keys(draft.targets).length && Number.isInteger(Number(draft.interval)) && Number(draft.interval) >= 1 && Number(draft.interval) <= 86400;
  const reports = policies.map(policy => `<section data-supply-policy="${esc(policy.id)}">
    <h3>${esc(siteDefinition(s, policy.site)?.name || policy.site)} · ${policy.enabled ? 'Enabled' : 'Paused'}</h3>
    <dl><dt>Local stock targets</dt><dd>${esc(counts(policy.targets))}</dd><dt>Keep at home</dt><dd>${esc(counts(policy.homeReserve))}</dd><dt>Check interval</dt><dd>${policy.interval} ticks</dd><dt>Completed trips</dt><dd>${policy.completed}</dd><dt>Next assessment</dt><dd>${policy.enabled ? `Tick ${policy.nextTick}` : 'Paused'}</dd></dl>
    ${policy.message ? `<p ${policy.blocked ? 'data-policy-blocked' : 'data-policy-message'}>${esc(policy.message)}</p>` : ''}
    ${policy.preview ? `<details data-panel-key="policy-preview-${esc(policy.id)}"><summary data-policy-focus="preview:${esc(policy.id)}">Current stock & next load</summary><dl><dt>Local uncommitted stock</dt><dd>${esc(counts(policy.preview.localAvailable))}</dd><dt>Stock in transit locally</dt><dd>${esc(counts(policy.preview.localStockTransit))}</dd><dt>Inbound freight</dt><dd>${esc(counts(policy.preview.inboundFreight))}</dd><dt>Remaining deficit</dt><dd>${esc(counts(policy.preview.deficit))}</dd><dt>Home travel supply gap</dt><dd>${esc(counts(policy.preview.serviceGap))}</dd><dt>Available to export</dt><dd>${esc(counts(policy.preview.exportable))}</dd><dt>Next finite load</dt><dd>${esc(inventoryText(policy.preview.manifest))}</dd></dl><p class="crew-hint">A current estimate. Local stock may still need hauling; later consumption can change availability.</p></details>` : ''}
    ${policy.runId ? '<p data-policy-current-trip>A shipment is in progress. Pausing, editing or removing this policy leaves that trip running.</p>' : ''}
    ${policy.lastRun ? `<p data-policy-last-run>Last trip: ${esc(policy.lastRun.phase)}${policy.lastRun.reason ? ` · ${esc(policy.lastRun.reason.replaceAll('_', ' '))}` : ''}${policy.lastRun.deliveredAt != null ? ` · delivered tick ${policy.lastRun.deliveredAt}` : ''}${policy.lastRun.returnedAt != null ? ` · home tick ${policy.lastRun.returnedAt}` : ''}.</p>` : ''}
    <button data-action="policy-edit" data-ui-action="supply.policy.edit" data-policy="${esc(policy.id)}" data-policy-focus="edit:${esc(policy.id)}">Edit future trips</button>
    <button data-action="policy-enable" data-simulation-action="supply.policy.enable" data-policy="${esc(policy.id)}" data-enabled="${!policy.enabled}" data-policy-focus="enable:${esc(policy.id)}">${policy.enabled ? 'Pause future trips' : 'Enable future trips'}</button>
    <button data-action="policy-remove" data-simulation-action="supply.policy.remove" data-policy="${esc(policy.id)}" data-policy-focus="remove:${esc(policy.id)}">Remove policy</button>
  </section>`).join('');
  return `<details data-panel-key="supply-policies" data-supply-policies><summary data-policy-focus="summary">Standing supply orders · ${policies.length}</summary>${reports || '<p>No standing supply orders.</p>'}
    <details data-panel-key="policy-editor"><summary data-policy-focus="editor">${draft.policy ? 'Edit future settings' : 'Configure a destination'}</summary>
      <form class="production-form freight-form" data-policy-form>
        <label>Destination<select name="policy-site" data-policy-focus="destination"><option value="">Choose an existing dock</option>${destinations.map(id => `<option value="${esc(id)}" ${draft.site === id ? 'selected' : ''}>${esc(siteDefinition(s,id)?.name || id)}</option>`).join('')}</select></label>
        <label>Check every (ticks)<input name="policy-interval" data-policy-focus="interval" type="number" min="1" max="86400" step="1" value="${esc(draft.interval)}" required></label>
        <label><input name="policy-enabled" data-policy-focus="enabled" type="checkbox" ${draft.enabled ? 'checked' : ''}>Enable future checks</label>
        <label>Material<select name="policy-resource" data-policy-focus="resource">${RESOURCES.map(r => `<option value="${r}" ${draft.resource === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
        <label>Destination target<input name="policy-target" data-policy-focus="target" type="number" min="0" step="any" value="${esc(draft.target)}" required></label>
        <label>Keep at home<input name="policy-reserve" data-policy-focus="reserve" type="number" min="0" step="any" value="${esc(draft.reserve)}" required></label>
        <button type="submit" data-ui-action="supply.policy.resource.set" data-policy-focus="set-resource">Set target & reserve</button>
      </form>
      <ul data-policy-targets>${[...new Set([...Object.keys(draft.targets), ...Object.keys(draft.homeReserve)])].map(r => `<li>${esc(r)} · target ${draft.targets[r] || 0} · keep home ${draft.homeReserve[r] || 0}</li>`).join('') || '<li>No targets selected.</li>'}</ul>
      <p class="crew-hint">Set a target to zero to remove it. Reserves protect stock at dispatch; they do not reserve or create goods.</p>
      <details data-panel-key="policy-crew"><summary data-policy-focus="crew-summary">Choose ${limits.min === 1 ? 'one or two crew' : 'two crew'} · ${draft.crewIds.length} selected</summary><div class="supply-policy-crew">${candidates.map(candidate => {
        const crew = s.crew.find(c => c.id === candidate.id), selected = draft.crewIds.includes(crew.id);
        return `<button class="crew-row" data-action="policy-crew" data-ui-action="supply.policy.crew.select" data-crew="${esc(crew.id)}" data-policy-focus="crew:${esc(crew.id)}" aria-pressed="${selected}" ${!selected && draft.crewIds.length >= limits.max ? 'disabled' : ''}><span aria-hidden="true">${selected ? '☑' : '☐'}</span><span class="crew-text"><strong>${esc(crew.name)}</strong><small>${esc(candidate.eligible ? crew.role : candidate.reason)}</small></span></button>`;
      }).join('')}</div></details>
      <button data-action="policy-configure" data-simulation-action="supply.policy.configure" data-policy-focus="configure" ${valid ? '' : 'disabled'}>${draft.policy ? 'Save future settings' : 'Create standing order'}</button>
      <p class="crew-hint">Targets count uncommitted local stock and committed arrivals. The single shuttle carries finite loads when due and ready. Current trips keep their original crew and cargo.</p>
    </details>
  </details>`;
}

export function restoreSupplyPolicyFocus(inspector, key) {
  if (!key) return;
  const controls = [...inspector.querySelectorAll('[data-policy-focus]')];
  (controls.find(control => control.dataset.policyFocus === key && !control.disabled) || controls.find(control => control.dataset.policyFocus === 'summary'))?.focus({ preventScroll: true });
}
