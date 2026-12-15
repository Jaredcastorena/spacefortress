import { tileAt } from './spatial.js';
import { POWER_RESERVE_RULES, supportsProductionPowerReserve, productionPowerReserveStatus } from './production-power-reserve.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = value => Number(value.toFixed(2));
const snapshot = policy => JSON.stringify(policy ? [policy.pauseAt, policy.resumeAt] : null);
function resetFields(draft) {
  const policy = draft.machine.productionPowerReserve;
  draft.pauseAt = String(policy?.pauseAt ?? POWER_RESERVE_RULES.defaultPauseAt);
  draft.resumeAt = String(policy?.resumeAt ?? POWER_RESERVE_RULES.defaultResumeAt);
  draft.snapshot = snapshot(policy); draft.dirty = false;
}
function currentOwner(draft) {
  return !!draft && draft.state?.sites?.[draft.site] === draft.siteOwner &&
    tileAt(draft.siteOwner, {x:draft.tile.x, y:draft.tile.y, z:draft.tile.z ?? 0}) === draft.tile &&
    draft.tile.machine === draft.machine && draft.tile.building === draft.building && supportsProductionPowerReserve(draft.tile);
}

export function createProductionPowerReserveDrafts() {
  let ownerState = null, nextOwner = 0; const drafts = new Map();
  const current = (state, site, x, y, z = 0) => {
    if (ownerState !== state) { ownerState = state; drafts.clear(); }
    const key = `${site}:${x}:${y}:${z}`, siteOwner = state?.sites?.[site], tile = siteOwner && tileAt(siteOwner, {x,y,z});
    if (!supportsProductionPowerReserve(tile)) { drafts.delete(key); return null; }
    let draft = drafts.get(key);
    if (!draft || !currentOwner(draft) || draft.tile !== tile) {
      draft = {owner:++nextOwner, state, site, siteOwner, tile, machine:tile.machine, building:tile.building};
      resetFields(draft); drafts.set(key, draft);
    } else if (!draft.dirty && draft.snapshot !== snapshot(tile.machine.productionPowerReserve)) resetFields(draft);
    return draft;
  };
  return {current, reset(state,site,x,y,z=0) { const draft = current(state,site,x,y,z); if (draft) resetFields(draft); return draft; }};
}

export function productionPowerReserveControlMatches(control, draft, site, selected) {
  const data = control?.dataset;
  return !!data && currentOwner(draft) && !!selected && !selected.crew && draft.site === site &&
    data.powerReserveOwner === String(draft.owner) && data.site === site && data.building === draft.building &&
    data.x === String(selected.x) && data.y === String(selected.y) && data.z === String(selected.z ?? 0) &&
    selected.x === draft.tile.x && selected.y === draft.tile.y && (selected.z ?? 0) === (draft.tile.z ?? 0);
}

export function readProductionPowerReserveForm(form, draft) {
  const pauseAt = form?.elements?.['power-reserve-pause']?.value, resumeAt = form?.elements?.['power-reserve-resume']?.value;
  if (!currentOwner(draft) || typeof pauseAt !== 'string' || typeof resumeAt !== 'string') return false;
  draft.pauseAt = pauseAt; draft.resumeAt = resumeAt; draft.dirty = true; return true;
}

export function productionPowerReserveDraftValue(draft) {
  const pauseAt = Number(draft?.pauseAt), resumeAt = Number(draft?.resumeAt);
  if (!currentOwner(draft) || String(draft.pauseAt).trim() === '' || String(draft.resumeAt).trim() === '' ||
    !Number.isSafeInteger(pauseAt) || !Number.isSafeInteger(resumeAt) || pauseAt < POWER_RESERVE_RULES.minPercentage ||
    resumeAt > POWER_RESERVE_RULES.maxPercentage || pauseAt >= resumeAt)
    return {ok:false, message:'Use whole percentages from 0 to 100, with resume above pause.'};
  return {ok:true, pauseAt, resumeAt};
}

export function productionPowerReserveDetails(state, site, x, y, z = 0, draft = null) {
  const status = productionPowerReserveStatus(state,site,x,y,z);
  if (!status) return '';
  draft ||= createProductionPowerReserveDrafts().current(state,site,x,y,z);
  if (!currentOwner(draft) || draft.state !== state || draft.site !== site || draft.tile.x !== x || draft.tile.y !== y || (draft.tile.z ?? 0) !== z) return '';
  const attrs = `data-power-reserve-owner="${draft.owner}" data-site="${esc(site)}" data-x="${x}" data-y="${y}" data-z="${z}" data-building="${esc(draft.building)}"`;
  const stateLabel = !status.configured ? 'Not configured' : status.holding ? 'Holding · electrical demand and operating work paused' : 'Running · reserve permits work';
  return `<details data-panel-key="production-power-reserve-${esc(site)}-${x}-${y}-${z}" data-production-power-reserve><summary data-power-reserve-focus="summary">Battery reserve</summary>
    <p data-power-reserve-status="${!status.configured?'unconfigured':status.holding?'holding':'running'}">${stateLabel}</p>
    <dl><dt>Connected battery charge</dt><dd data-power-reserve-charge>${number(status.charge)} / ${number(status.capacity)} kJ${status.percentage === null ? '' : ` · ${number(status.percentage)}%`} · ${status.connectedBatteries} ${status.connectedBatteries === 1 ? 'bank' : 'banks'}</dd><dt>Circuit</dt><dd>${status.circuit === null ? 'Disconnected' : esc(status.circuit)}</dd>${status.configured ? `<dt>Applied thresholds</dt><dd>Pause at or below ${status.policy.pauseAt}% · resume at or above ${status.policy.resumeAt}%</dd>` : ''}</dl>
    ${status.capacity === 0 ? '<p class="crew-hint" data-power-reserve-no-battery>No connected usable battery bank. A configured reserve holds work.</p>' : ''}
    <form class="production-form" data-production-power-reserve-form data-simulation-action="production.power_reserve" ${attrs}>
      <label>Pause at or below (%)<input name="power-reserve-pause" data-power-reserve-focus="pause" aria-label="Pause battery percentage" type="number" min="0" max="99" step="1" value="${esc(draft.pauseAt)}" required></label>
      <label>Resume at or above (%)<input name="power-reserve-resume" data-power-reserve-focus="resume" aria-label="Resume battery percentage" type="number" min="1" max="100" step="1" value="${esc(draft.resumeAt)}" required></label>
      <button type="submit" data-power-reserve-focus="apply">${status.configured ? 'Apply battery reserve' : 'Configure battery reserve'}</button>
      ${draft.dirty ? '<p class="crew-hint" data-power-reserve-unsaved>Unsaved thresholds.</p>' : ''}
    </form>
    ${status.configured ? `<button type="button" data-action="production-power-reserve-clear" data-simulation-action="production.power_reserve.clear" data-power-reserve-focus="clear" ${attrs}>Remove battery reserve</button>` : ''}
    <p class="crew-hint">The manual production switch, recipe, order, paid ingredients and work progress are retained. Supply deliveries may continue. Running means this reserve permits work; ordinary production requirements still apply.</p>
    <p class="crew-hint">Only usable batteries on this workstation’s circuit count. No connected bank means hold. Between thresholds, the previous holding or running state is retained. Decisions use stored charge at the start of each tick, before charging or discharging; the charge shown here may differ from that decision. Applying thresholds assesses the current charge immediately.</p>
  </details>`;
}

export function restoreProductionPowerReserveFocus(inspector, key) {
  if (!key) return;
  const controls = [...inspector.querySelectorAll('[data-power-reserve-focus]')];
  const target = controls.find(control => control.dataset.powerReserveFocus === key && !control.disabled) || controls.find(control => control.dataset.powerReserveFocus === 'summary');
  if (target && (target.dataset.powerReserveFocus === 'summary' || !target.closest('details:not([open])'))) target.focus({preventScroll:true});
}
