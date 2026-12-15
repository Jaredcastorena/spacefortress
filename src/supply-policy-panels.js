import { RESOURCES } from './data.js';
import { siteDefinition } from './region.js';
import { shuttlePresence } from './outposts.js';
import { expeditionCandidates, expeditionCrewLimits, expeditionCrewCountAllowed } from './expedition-readiness.js';
import { supplyPolicyStatus } from './supply-policies.js';
import { inventoryText } from './industry-panels.js';
import { discreteResource } from './item-lots.js';
import { buildWaitField, validBuildWait, destinationPowerDetails } from './supply-run-panels.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fresh = () => ({ policy: null, site: '', crewIds: [], targets: {}, homeReserve: {}, interval: 60, enabled: true, includeConstruction: false, resource: 'food', target: 1, reserve: 0 });
const counts = value => Object.entries(value || {}).filter(([,n]) => n > 0).map(([r,n]) => `${r} ${n}`).join(' · ') || 'None';

function validSchedule(draft) {
  const interval = Number(draft.interval), wait = Number(draft.haulWait ?? 0);
  return validBuildWait(draft) && Number.isInteger(interval) && interval >= 1 && interval <= 86400 &&
    draft.haulWait !== '' && Number.isInteger(wait) && wait >= 0 && wait < interval;
}

function canConfigure(s, draft) {
  return validSchedule(draft) && draft.site !== 'surface' && !!s.sites[draft.site] &&
    shuttlePresence(s, draft.site).terminal?.condition > 0 &&
    expeditionCrewCountAllowed(s, draft.site, draft.crewIds.length) &&
    (Object.keys(draft.targets).length > 0 || draft.includeConstruction === true || Object.keys(draft.returnPlan?.targets || {}).length > 0);
}

export function createSupplyPolicyDrafts() {
  let owner = null, draft;
  const current = s => { if (owner !== s) { owner = s; draft = fresh(); } return draft; };
  const select = (s, site) => {
    current(s);
    const policy = s.supplyPolicies?.orders.find(order => order.site === site);
    draft = policy ? { ...fresh(), policy: policy.id, site, crewIds: [...policy.crewIds], targets: { ...policy.targets }, homeReserve: { ...policy.homeReserve }, interval: policy.interval, enabled: policy.enabled, includeConstruction: policy.includeConstruction===true } : { ...fresh(), site };
    draft.resource = Object.keys(draft.targets)[0] || 'food'; draft.target = draft.targets[draft.resource] ?? 1; draft.reserve = draft.homeReserve[draft.resource] ?? 0;
    if (policy?.haulWait > 0) draft.haulWait = policy.haulWait;
    if (policy?.prepareNext) draft.prepareNext = true;
    if (policy?.maintainReserve) draft.maintainReserve = true;
    if (policy?.buildWait > 0) draft.buildWait = policy.buildWait;
    if (policy?.protectServiceReserve) draft.protectServiceReserve = true;
    if (policy?.returnPlan) {
      draft.returnPlan = { targets: { ...policy.returnPlan.targets }, reserve: { ...policy.returnPlan.reserve } };
      draft.returnResource = Object.keys(draft.returnPlan.targets)[0] || 'food';
      draft.returnTarget = draft.returnPlan.targets[draft.returnResource] ?? 1; draft.returnReserve = draft.returnPlan.reserve[draft.returnResource] ?? 0;
    }
    return draft;
  };
  return { current, select, reset: s => select(s, ''), canConfigure, validSchedule };
}

export function setSupplyPolicyResource(draft, resource, targetValue, reserveValue) {
  const target = Number(targetValue), reserve = Number(reserveValue);
  if (!RESOURCES.includes(resource) || targetValue === '' || reserveValue === '' || !Number.isFinite(target) || !Number.isFinite(reserve) || target < 0 || reserve < 0 || discreteResource(resource) && (!Number.isSafeInteger(target) || !Number.isSafeInteger(reserve))) return false;
  if (target) draft.targets[resource] = target; else delete draft.targets[resource];
  if (reserve) draft.homeReserve[resource] = reserve; else delete draft.homeReserve[resource];
  draft.resource = resource; draft.target = targetValue; draft.reserve = reserveValue;
  return true;
}

export function setSupplyPolicyReturnResource(draft, resource, targetValue, reserveValue) {
  const target = Number(targetValue), reserve = Number(reserveValue);
  if (!RESOURCES.includes(resource) || targetValue === '' || reserveValue === '' || !Number.isFinite(target) || !Number.isFinite(reserve) || target < 0 || reserve < 0 || discreteResource(resource) && (!Number.isSafeInteger(target) || !Number.isSafeInteger(reserve))) return false;
  const plan = draft.returnPlan ||= { targets: {}, reserve: {} };
  if (target) plan.targets[resource] = target; else delete plan.targets[resource];
  if (reserve) plan.reserve[resource] = reserve; else delete plan.reserve[resource];
  draft.returnResource = resource; draft.returnTarget = targetValue; draft.returnReserve = reserveValue;
  return true;
}

const amount = value => value > 0 && value < 0.001 ? '&lt;0.001' : Number(value.toFixed(3));

function serviceReservePreview(policy) {
  if (!policy.protectServiceReserve) return '';
  const rows = Object.entries(policy.preview.serviceReserve || {});
  return `<section data-policy-service-reserve>
    <h3>Home reserves at booking</h3>
    ${rows.map(([resource, { minimum, service, required, reachable, missing }]) =>
      `<p data-service-reserve-resource="${esc(resource)}"><strong>${esc(resource)} · ${missing > 0 ? amount(missing) + ' short' : 'Covered'}</strong><br>
        Keep ${amount(minimum)} + flight ${amount(service)} = ${amount(required)} needed · ${amount(reachable)} reachable</p>`
    ).join('') || '<p>No remaining flight cost overlaps a home reserve.</p>'}
    <p class="crew-hint">Booking checks the remaining flight costs. Supplies stay available for other uses, and suit needs can change.</p>
  </section>`;
}

function returnPreview(policy) {
  const preview = policy.preview?.returns;
  if (!preview) return '';
  return `<details data-panel-key="policy-return-preview-${esc(policy.id)}" data-policy-return-preview><summary data-policy-focus="return-preview:${esc(policy.id)}">Return cargo estimate</summary>
    <dl><dt>Home stock targets</dt><dd>${esc(counts(preview.targets))}</dd><dt>Protected destination minimum</dt><dd>${esc(counts(preview.reserve))}</dd>
    <dt>Home uncommitted stock</dt><dd>${esc(counts(preview.homeAvailable))}</dd><dt>Stock in transit at home</dt><dd>${esc(counts(preview.homeStockTransit))}</dd><dt>Actual inbound cargo at home</dt><dd>${esc(counts(preview.homeInbound))}</dd><dt>Home stock with arrivals</dt><dd>${esc(counts(preview.homeEffective))}</dd>
    <dt>Remaining home deficit</dt><dd>${esc(counts(preview.deficit))}</dd><dt>Reachable destination stock</dt><dd>${esc(counts(preview.remoteReachable))}</dd><dt>Destination stock available to export</dt><dd>${esc(counts(preview.exportable))}</dd><dt>Next finite return load</dt><dd>${esc(inventoryText(preview.manifest))}</dd><dt>Return cargo space</dt><dd>${esc(preview.free)} units</dd></dl>
    <p class="crew-hint">An estimate of existing goods, not a reservation or production order. Destination targets and return reserves overlap: the larger minimum is kept. Actual stock is checked again before return loading.</p>
  </details>`;
}

function lastTripText(lastRun) {
  const outcome = lastRun.returnOutcome;
  return `Last trip: ${esc(lastRun.phase)}${lastRun.reason ? ` · ${esc(lastRun.reason.replaceAll('_', ' '))}` : ''}${lastRun.deliveredAt != null ? ` · ${outcome ? 'outward ' : ''}delivered tick ${lastRun.deliveredAt}` : ''}${outcome?.pickupArrivedAt != null ? ` · pickup reached destination tick ${outcome.pickupArrivedAt}` : ''}${outcome?.loadedAt != null ? ` · return cargo loaded tick ${outcome.loadedAt}` : ''}${lastRun.returnedAt != null ? ` · ${outcome ? 'crew ' : ''}home tick ${lastRun.returnedAt}` : ''}${outcome?.deliveredAt != null ? ` · return cargo delivered home tick ${outcome.deliveredAt}` : ''}.`;
}

export function supplyPolicyDetails(s, siteId = 'surface', draft = fresh()) {
  if (!s.sites[siteId]) return '';
  const policies = supplyPolicyStatus(s).filter(policy => siteId === 'surface' || policy.site === siteId);
  const destinations = Object.keys(s.sites).filter(id => id !== 'surface' && shuttlePresence(s, id).terminal?.condition > 0);
  const limits = expeditionCrewLimits(s, draft.site), candidates = expeditionCandidates(s);
  const returnPlan = draft.returnPlan || { targets: {}, reserve: {} };
  const valid = canConfigure(s, draft);
  const reports = policies.map(policy => `<section data-supply-policy="${esc(policy.id)}" data-policy-run="${esc(policy.runId || '')}">
    <h3>${esc(siteDefinition(s, policy.site)?.name || policy.site)} · ${policy.enabled ? 'Enabled' : 'Paused'}</h3>
    <dl><dt>${policy.includeConstruction?'Destination reserve':'Local stock targets'}</dt><dd>${esc(counts(policy.targets))}</dd>${policy.includeConstruction?'<dt>Planned construction</dt><dd>Included in future supply targets</dd>':''}<dt>Keep at home</dt><dd>${esc(counts(policy.homeReserve))}</dd><dt>Check interval</dt><dd>${policy.interval} ticks</dd><dt>Completed trips</dt><dd>${policy.completed}</dd><dt>Next assessment</dt><dd>${policy.enabled ? `Tick ${policy.nextTick}` : 'Paused'}</dd></dl>
    ${policy.haulWait > 0 ? `<dl data-policy-haul-wait><dt>Wait for haulers</dt><dd>${esc(policy.haulWait)} ${policy.haulWait === 1 ? 'tick' : 'ticks'}</dd></dl>` : ''}
    ${policy.buildWait > 0 ? `<dl data-policy-build-wait><dt>Construction stop</dt><dd>Up to ${esc(policy.buildWait)} ${policy.buildWait === 1 ? 'tick' : 'ticks'}</dd></dl>` : ''}
    ${policy.prepareNext ? `<dl data-policy-prepare-next><dt>Prepare next shipment while away</dt><dd>${policy.enabled ? 'On' : 'Paused'}</dd></dl>` : ''}
    ${policy.maintainReserve ? `<dl data-policy-maintain-reserve><dt>Replenish home reserves</dt><dd>${policy.enabled ? 'On' : 'Paused'}</dd></dl>` : ''}
    <dl data-policy-reserve-scope><dt>Keep at home applies to</dt><dd>${policy.protectServiceReserve ? 'Cargo and flight costs' : 'Cargo only'}</dd></dl>
    ${policy.returnPlan ? `<dl data-policy-return-settings><dt>Home stock targets</dt><dd>${esc(counts(policy.returnPlan.targets))}</dd><dt>Keep at destination</dt><dd>${esc(counts(policy.returnPlan.reserve))}</dd></dl>` : ''}
    ${policy.message ? `<p ${policy.blocked ? 'data-policy-blocked' : 'data-policy-message'}${policy.haulDeadline != null ? ` data-policy-haul-deadline="${esc(policy.haulDeadline)}"` : ''}>${esc(policy.message)}</p>` : ''}
    ${policy.preview ? `<details data-panel-key="policy-preview-${esc(policy.id)}"><summary data-policy-focus="preview:${esc(policy.id)}">Current stock & next load</summary><dl>${policy.includeConstruction?`<dt>Destination reserve</dt><dd>${esc(counts(policy.targets))}</dd><dt>Planned build materials</dt><dd>${esc(counts(policy.preview.construction?.demand))}</dd><dt>Total destination targets</dt><dd>${esc(counts(policy.preview.targets))}</dd>`:''}<dt>Local uncommitted stock</dt><dd>${esc(counts(policy.preview.localAvailable))}</dd><dt>Stock in transit locally</dt><dd>${esc(counts(policy.preview.localStockTransit))}</dd><dt>Inbound freight</dt><dd>${esc(counts(policy.preview.inboundFreight))}</dd>${policy.includeConstruction?`<dt>Local output & committed production</dt><dd>${esc(counts(policy.preview.productionCoverage))}</dd>`:''}<dt>Remaining deficit</dt><dd>${esc(counts(policy.preview.deficit))}</dd><dt>Home travel supply gap</dt><dd>${esc(counts(policy.preview.serviceGap))}</dd><dt>Available to export</dt><dd>${esc(counts(policy.preview.exportable))}</dd><dt>Next finite load</dt><dd>${esc(inventoryText(policy.preview.manifest))}</dd></dl>
      ${serviceReservePreview(policy)}
      <p class="crew-hint">A current estimate. Local stock may still need hauling; later consumption can change availability.${policy.includeConstruction?' Destination reserves are added to planned build costs. Imports cover finished build materials; ingredients for making them are not added again.':''}</p></details>` : ''}
    ${returnPreview(policy)}
    ${destinationPowerDetails(s, policy.site, `policy-${policy.id}`)}
    ${policy.runId ? '<p data-policy-current-trip>A shipment is in progress. Pausing, editing or removing this policy leaves that trip running.</p>' : ''}
    ${policy.lastRun ? `<p data-policy-last-run>${lastTripText(policy.lastRun)}</p>` : ''}
    <button data-action="policy-edit" data-ui-action="supply.policy.edit" data-policy="${esc(policy.id)}" data-policy-focus="edit:${esc(policy.id)}">Edit future trips</button>
    <button data-action="policy-enable" data-simulation-action="supply.policy.enable" data-policy="${esc(policy.id)}" data-enabled="${!policy.enabled}" data-policy-focus="enable:${esc(policy.id)}">${policy.enabled ? 'Pause future trips' : 'Enable future trips'}</button>
    <button data-action="policy-remove" data-simulation-action="supply.policy.remove" data-policy="${esc(policy.id)}" data-policy-focus="remove:${esc(policy.id)}">Remove policy</button>
  </section>`).join('');
  return `<details data-panel-key="supply-policies" data-supply-policies><summary data-policy-focus="summary">Standing supply orders · ${policies.length}</summary>${reports || '<p>No standing supply orders.</p>'}
    <details data-panel-key="policy-editor"><summary data-policy-focus="editor">${draft.policy ? 'Edit future settings' : 'Configure a destination'}</summary>
      <form class="production-form freight-form" data-policy-form>
        <label>Destination<select name="policy-site" data-policy-focus="destination"><option value="">Choose an existing dock</option>${destinations.map(id => `<option value="${esc(id)}" ${draft.site === id ? 'selected' : ''}>${esc(siteDefinition(s,id)?.name || id)}</option>`).join('')}</select></label>
        <label>Check every (ticks)<input name="policy-interval" data-policy-focus="interval" type="number" min="1" max="86400" step="1" value="${esc(draft.interval)}" required></label>
        <label>Wait for haulers (ticks)<input name="policy-haul-wait" data-policy-focus="haul-wait" type="number" min="0" max="86399" step="1" value="${esc(draft.haulWait ?? 0)}" required></label>
        <p class="crew-hint">0 turns waiting off. Choose fewer ticks than the check interval. Retry once when the selected crew finish hauling. Nothing is reserved while waiting. If the retry fails, the next scheduled check stays the same.</p>
        <label><input name="policy-enabled" data-policy-focus="enabled" type="checkbox" ${draft.enabled ? 'checked' : ''}>Enable future checks</label>
        <label><input name="policy-construction" data-policy-focus="construction" type="checkbox" ${draft.includeConstruction?'checked':''}>Include planned construction</label>
        <p class="crew-hint">Adds enabled construction-plan costs to the destination reserve. Local stock, available output, committed production and deliveries count toward the total.</p>
        ${buildWaitField('policy', draft)}
        <label><input name="policy-prepare-next" data-policy-focus="prepare-next" type="checkbox" ${draft.prepareNext ? 'checked' : ''}>Prepare next shipment while away</label>
        <p class="crew-hint">Home workshops can make flight supplies during this order’s trip. The next check still decides whether to send another shipment.</p>
        <label><input name="policy-maintain-reserve" data-policy-focus="maintain-reserve" type="checkbox" ${draft.maintainReserve ? 'checked' : ''}>Replenish home reserves</label>
        <p class="crew-hint">Use Supply flights to replenish air, food or fuel even between trips. Supply life support also replenishes air. For water, choose Supply workshops and flights at a home ice processor or water reclaimer. For each material, workshops aim for the highest “Keep at home” amount among orders using this option.</p>
        <label><input name="policy-protect-service-reserve" data-policy-focus="protect-service-reserve" type="checkbox" ${draft.protectServiceReserve ? 'checked' : ''}>Protect home reserves from flight costs</label>
        <p class="crew-hint">By default, “Keep at home” limits cargo only. Flight costs may use that stock. With protection on, booking waits until reachable stock covers the reserve plus remaining flight costs. This check does not lock supplies.</p>
        <label>Material<select name="policy-resource" data-policy-focus="resource">${RESOURCES.map(r => `<option value="${r}" ${draft.resource === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
        <label>${draft.includeConstruction?'Destination reserve':'Destination target'}<input name="policy-target" data-policy-focus="target" type="number" min="0" step="any" value="${esc(draft.target)}" required></label>
        <label>Keep at home<input name="policy-reserve" data-policy-focus="reserve" type="number" min="0" step="any" value="${esc(draft.reserve)}" required></label>
        <button type="submit" data-ui-action="supply.policy.resource.set" data-policy-focus="set-resource">Set target & reserve</button>
      </form>
      <ul data-policy-targets>${[...new Set([...Object.keys(draft.targets), ...Object.keys(draft.homeReserve)])].map(r => `<li>${esc(r)} · target ${draft.targets[r] || 0} · keep home ${draft.homeReserve[r] || 0}</li>`).join('') || (draft.includeConstruction?'<li>Construction only; no destination reserve.</li>':'<li>No targets selected.</li>')}</ul>
      <p class="crew-hint">Set a target to zero to remove it. Construction-only orders can leave all destination targets empty. You can keep a reserve even for materials you do not ship.</p>
      <details data-panel-key="policy-returns"><summary data-policy-focus="return-summary">Collect surplus for home · optional${Object.keys(returnPlan.targets).length ? ' · configured' : ''}</summary>
        <form class="production-form freight-form" data-policy-form="return">
          <label>Material<select name="policy-return-resource" data-policy-focus="return-resource">${RESOURCES.map(r => `<option value="${r}" ${(draft.returnResource || 'food') === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
          <label>Home stock target<input name="policy-return-target" data-policy-focus="return-target" type="number" min="0" step="any" value="${esc(draft.returnTarget ?? 1)}" required></label>
          <label>Keep at destination<input name="policy-return-reserve" data-policy-focus="return-reserve" type="number" min="0" step="any" value="${esc(draft.returnReserve ?? 0)}" required></label>
          <button type="submit" data-ui-action="supply.policy.return_resource.set" data-policy-focus="set-return-resource">Set home target & remote reserve</button>
        </form>
        <ul data-policy-return-targets>${[...new Set([...Object.keys(returnPlan.targets), ...Object.keys(returnPlan.reserve)])].map(r => `<li>${esc(r)} · home target ${returnPlan.targets[r] || 0} · keep destination ${returnPlan.reserve[r] || 0}</li>`).join('') || '<li>No home targets selected.</li>'}</ul>
        <p class="crew-hint">Set every home target to zero to turn off surplus collection. A home target can create a pickup-only trip with no outward cargo. Existing destination targets and construction needs are also protected; the larger minimum is kept. Future trips use existing goods and paid travel supplies.</p>
      </details>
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
