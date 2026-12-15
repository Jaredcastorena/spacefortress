import { JOB_SUPPLY_SCOPES, jobSupplyAssistanceEnabled, jobSupplyScope } from './job-supply.js';

export function jobSupplyDetails(s) {
  if (!s) return '';
  const enabled = jobSupplyAssistanceEnabled(s);
  const scope = jobSupplyScope(s);
  return `<details data-panel-key="job-supplies" data-job-supply-panel><summary data-job-supply-focus="summary">Logistics</summary>
    <h3>Paid-job supply assistance</h3>
    <p data-job-supply-status="${enabled ? 'enabled' : 'disabled'}">${enabled ? 'Enabled' : 'Off by default'}${scope === 'shuttle' ? ' for shuttle jobs only' : ''} · Global policy, applies to all sites.</p>
    <form class="production-form" data-job-supply-form data-simulation-action="logistics.assistance">
      <label><input name="enabled" data-job-supply-focus="enabled" type="checkbox" ${enabled ? 'checked' : ''}>Let available haulers deliver paid job supplies</label>
      <label>Jobs to help
        <select name="scope" data-job-supply-focus="scope">
          ${Object.entries(JOB_SUPPLY_SCOPES).map(([key, label]) => `<option value="${key}"${key === scope ? ' selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
      <p class="crew-hint">Shuttle jobs cover departure supplies, freight loading and freight unloading.</p>
      <button type="submit" data-job-supply-focus="apply">Apply supply assistance</button>
    </form>
    <p class="crew-hint">Helpers collect supplies already paid for by jobs. The assigned worker performs the actual work. Helpers follow the job’s priority and normal hauling wins ties.</p>
    <p class="crew-hint">Turning assistance off prevents new pickups. Cargo already carried stays with its carrier for delivery or recovery.</p>
  </details>`;
}

export function jobSupplyFormAction(panel, actions) {
  const field = typeof panel?.elements?.namedItem === 'function' ? panel.elements.namedItem('enabled') : null;
  if (panel?.tagName !== 'FORM' || panel.dataset?.jobSupplyForm !== '' || panel.dataset?.simulationAction !== 'logistics.assistance' ||
      field?.form !== panel || field?.name !== 'enabled' || field?.type !== 'checkbox' || field.disabled ||
      typeof field.checked !== 'boolean' || typeof actions?.setJobSupplyAssistance !== 'function') {
    return { ok: false, code: 'invalid_job_supply_control', message: 'Use the current supply assistance checkbox and try again.' };
  }
  const scope = panel.elements.namedItem('scope');
  if (scope == null) return actions.setJobSupplyAssistance(field.checked);
  if (scope.form !== panel || scope.name !== 'scope' || scope.type !== 'select-one' || scope.disabled ||
      typeof scope.value !== 'string' || !Object.hasOwn(JOB_SUPPLY_SCOPES, scope.value)) {
    return { ok: false, code: 'invalid_job_supply_control', message: 'Choose which jobs to help and try again.' };
  }
  return actions.setJobSupplyAssistance(field.checked, scope.value);
}

export function restoreJobSupplyFocus(inspector, key) {
  if (!key) return;
  const controls = [...inspector.querySelectorAll('[data-job-supply-focus]')];
  const target = controls.find(control => control.dataset.jobSupplyFocus === key && !control.disabled) || controls.find(control => control.dataset.jobSupplyFocus === 'summary');
  if (target && (target.dataset.jobSupplyFocus === 'summary' || !target.closest('details:not([open])'))) target.focus({ preventScroll: true });
}
