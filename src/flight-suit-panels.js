import { flightSuitQuote, SUIT_EXPOSURE_LIMIT, HOME_AIR_LIMIT } from './flight-suits.js';
import { flightSuitStatus, freightRequest } from './freight.js';
import { workPlacement } from './construction-placement.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const amount = n => n > 0 && n < .001 ? '&lt;0.001' : Number(n.toFixed(3));
const defaults = { first: '', second: '', exposure: '0', minimum: '0' };
const fields = panel => Object.fromEntries(Object.keys(defaults).map(key =>
  [key, panel.querySelector(`[name="flight-suit-${key}"]`)?.value ?? '']));

function planFor(s, draft) {
  const { first, second, exposure, minimum } = draft.flightSuits || defaults;
  if (!first || first === second) return { reason: 'Choose one or two different crew members at home.' };
  const exposureTicks = Number(exposure), homeAirMinimum = Number(minimum);
  if (!exposure.trim() || !Number.isSafeInteger(exposureTicks) || exposureTicks < 0 || exposureTicks > SUIT_EXPOSURE_LIMIT)
    return { reason: `Enter a whole number of ticks from 0 to ${SUIT_EXPOSURE_LIMIT}.` };
  if (!minimum.trim() || !Number.isFinite(homeAirMinimum) || homeAirMinimum < 0 || homeAirMinimum > HOME_AIR_LIMIT)
    return { reason: `Enter a home air minimum from 0 to ${HOME_AIR_LIMIT}.` };
  const suitPlan = { crewIds: second ? [first, second] : [first], exposureTicks, homeAirMinimum };
  const items = draft.items, air = flightSuitStatus(s, items, suitPlan);
  if (!air.ok) return { reason: air.message };
  const blocked = reason => ({ air, suitPlan, reason });
  if (!Object.keys(items).length) return blocked('Add cargo to the manifest first.');
  if (air.inProgress) return blocked('Finish or cancel the current shipment first.');
  if (air.shortfall > 0) return blocked('More air is needed to load both amounts and leave the home minimum.');
  const request = freightRequest(s, 'surface', 'loadCargo', items, true, suitPlan);
  if (!request.ok) return blocked(request.message);
  const { x, y } = request.terminal;
  const placement = workPlacement(s, 'surface', { x, y, z: 0 }, 'loadCargo');
  if (!placement.ok) return blocked(placement.message);
  const proposal = JSON.stringify([x, y, items, suitPlan, air.oxygen, air.target, air.topUp, air.homeAirAfter]);
  return { air, suitPlan, proposal };
}

function suitRows(s, crewIds, oxygen, projected) {
  return crewIds.map((id, i) => `<dt>${esc(s.crew.find(c => c.id === id)?.name || id)}</dt>
    <dd data-suit-oxygen="${esc(id)}">${amount(oxygen[i])}% → ${amount(projected[i])}%</dd>`).join('');
}

function preview(s, draft) {
  const { air, suitPlan, reason, proposal } = planFor(s, draft);
  return `${air ? `<p>Suit oxygen now → projected</p>
    <dl>${suitRows(s, suitPlan.crewIds, air.oxygen, air.projectedOxygen)}
      <dt>Service target</dt><dd data-suit-target>${amount(air.currentTarget)} → ${amount(air.target)}</dd>
      <dt>Service top-up</dt><dd>${amount(air.topUp)}</dd>
      <dt>Cargo air</dt><dd>${amount(air.cargoAir)}</dd>
      <dt>Home after pickup</dt><dd data-suit-home-after>${amount(air.homeAirAfter)}</dd>
      <dt>Shortfall with minimum</dt><dd data-suit-shortfall>${amount(air.shortfall)}</dd>
    </dl>` : ''}
    ${reason ? `<p class="crew-hint" data-suit-blocked>${esc(reason)}</p>` : ''}
    <button type="button" data-action="freight-load-suits" data-site="surface" data-simulation-action="freight.load"
      data-flight-suit-focus="load" data-suit-proposal="${esc(proposal || '')}" ${proposal ? '' : 'disabled'}>Load manifest with suit allowance</button>`;
}

export function flightSuitPanel(s, draft = {}) {
  const values = draft.flightSuits || defaults;
  const crew = s.crew.filter(c => c.health > 0 && c.site === 'surface');
  const options = selected => crew.map(c => `<option value="${esc(c.id)}"${c.id === selected ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  return `<details data-flight-suit data-panel-key="freight-surface-suits">
    <summary data-flight-suit-focus="summary">Plan for suit refills</summary>
    <p>Estimate suit use while cargo loads. Choose launch crew separately. This assumes continuous work on suits without room air or refills.</p>
    <div class="production-form" data-flight-suit-fields>
      <label>First crew member<select name="flight-suit-first"><option value="">Choose crew</option>${options(values.first)}</select></label>
      <label>Second crew member<select name="flight-suit-second"><option value="">None</option>${options(values.second)}</select></label>
      <label>Ticks on suit per person (0–${SUIT_EXPOSURE_LIMIT})<input type="number" name="flight-suit-exposure" min="0" max="${SUIT_EXPOSURE_LIMIT}" step="1" required value="${esc(values.exposure)}"></label>
      <label>Air to leave at home (0–${HOME_AIR_LIMIT})<input type="number" name="flight-suit-minimum" min="0" max="${HOME_AIR_LIMIT}" step="any" required value="${esc(values.minimum)}"></label>
    </div>
    <p class="crew-hint">The minimum checks reachable home air when ordering. Life support and other jobs can use that air later.</p>
    <div data-flight-suit-preview>${preview(s, draft)}</div>
  </details>`;
}

export function updateFlightSuitPanel(s, draft, panel) {
  draft.flightSuits = fields(panel);
  panel.querySelector('[data-flight-suit-preview]').innerHTML = preview(s, draft);
}

export function flightSuitOrder(s, draft, panel, button) {
  if (!panel?.open || !draft.flightSuits || button.disabled) return null;
  const live = fields(panel);
  if (Object.keys(live).some(key => live[key] !== draft.flightSuits[key])) return null;
  const { suitPlan, proposal } = planFor(s, draft);
  if (!proposal || button.dataset.suitProposal !== proposal) return null;
  return { items: { ...draft.items }, site: 'surface', topUpAir: true, suitPlan };
}

export function flightSuitSnapshotDetails(s, job) {
  if (!job?.flightSuitPlan) return '';
  const { crewIds, oxygen, exposureTicks, homeAirMinimum } = job.flightSuitPlan;
  const { target, projectedOxygen } = flightSuitQuote(oxygen, exposureTicks);
  return `<details data-flight-suit-snapshot data-panel-key="suit-order-${esc(job.id)}">
    <summary data-flight-suit-focus="snapshot">Suit plan at order · ${amount(target)} service air</summary>
    <p>${exposureTicks} ticks per person · ${amount(homeAirMinimum)} minimum home air at reservation</p>
    <p>Suit oxygen at order → projected</p><dl>${suitRows(s, crewIds, oxygen, projectedOxygen)}</dl>
  </details>`;
}
