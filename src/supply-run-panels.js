import { BUILDINGS, RESOURCES } from './data.js';
import { siteDefinition } from './region.js';
import { shuttlePresence } from './outposts.js';
import { expeditionCandidates, expeditionCrewLimits, expeditionCrewCountAllowed } from './expedition-readiness.js';
import { freightStatus } from './freight.js';
import { supplyRunStatus } from './supply-runs.js';
import { destinationPower } from './power.js';
import { nightPowerPlans } from './night-power.js';
import { inventoryText } from './industry-panels.js';
import { quantity } from './inventory.js';
import { discreteResource } from './item-lots.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const phases = { loading: 'Loading at home', preparing: 'Preparing departure', outbound: 'Flying to destination', unloading: 'Unloading at destination', loading_return: 'Loading return cargo at destination', building: 'Construction stop', returning: 'Returning home', unloading_home: 'Unloading return cargo at home', complete: 'Delivered · crew home', interrupted: 'Interrupted', cancelled: 'Automation cancelled' };
const phaseText = status => status.phase === 'complete' && status.returnFreight ? status.pickupTrip ? 'Collected · cargo home' : 'Delivered both ways · crew home' : phases[status.phase] || status.phase;
const number = value => String(Number(value || 0));
const units = n => n > 0 && n < .01 ? 'under 0.01' : String(Number(n.toFixed(2)));

export function createSupplyRunDrafts() {
  let owner = null, draft;
  return s => {
    if (owner !== s) { owner = s; draft = { site: '', crewIds: [], items: {}, resource: 'alloy', amount: 1 }; }
    return draft;
  };
}

function addManifestItem(draft, resource, rawAmount, returning) {
  const items = (returning ? draft.returnItems : draft.items) || {}, units = Number(rawAmount), total = (items[resource] || 0) + units;
  if (!RESOURCES.includes(resource) || !Number.isFinite(units) || units <= 0 || !Number.isFinite(total) || !Number.isFinite(quantity({ ...items, [resource]: total })) || (discreteResource(resource) && !Number.isSafeInteger(total))) return false;
  if (returning) { (draft.returnItems ||= {})[resource] = total; draft.returnResource = resource; draft.returnAmount = rawAmount; }
  else { (draft.items ||= {})[resource] = total; draft.resource = resource; draft.amount = rawAmount; }
  return true;
}

export const addSupplyRunItem = (draft, resource, rawAmount) => addManifestItem(draft, resource, rawAmount, false);
export const addSupplyRunReturnItem = (draft, resource, rawAmount) => addManifestItem(draft, resource, rawAmount, true);

export function validBuildWait(draft) {
  const ticks = Number(draft.buildWait ?? 0);
  return draft.buildWait !== '' && Number.isInteger(ticks) && ticks >= 0 && ticks <= 240;
}

export function buildWaitField(prefix, draft) {
  return `<label>Construction stop (ticks)<input name="${prefix}-build-wait" data-${prefix}-focus="build-wait" type="number" min="0" max="240" step="1" value="${esc(draft.buildWait ?? 0)}" required></label>
    <p class="crew-hint">0 skips the stop. After freight, crew can work for up to 240 ticks. They leave early if no builds or priority tank deliveries are ready. Recall can cancel unfinished work.</p>`;
}

export function canStartSupplyRun(s, draft) {
  return validBuildWait(draft) && draft.site !== 'surface' && !!s.sites[draft.site] &&
    shuttlePresence(s, draft.site).terminal?.condition > 0 &&
    expeditionCrewCountAllowed(s, draft.site, draft.crewIds?.length || 0) &&
    (quantity(draft.items || {}) > 0 || quantity(draft.returnItems || {}) > 0) && !freightStatus(s).blocked;
}

export function constructionStopDetails(s, status) {
  if (!status.buildWait) return '';
  const stop = status.constructionStop;
  const ticks = n => `${esc(n)} ${n === 1 ? 'tick' : 'ticks'}`;
  const haul = stop?.airHaul;
  let delivery = '';
  if (haul) {
    const crew = s.crew.find(c => c.id === haul.crew);
    const [x, y, z = '0'] = haul.tank.slice(`tile:${status.site}:`.length).split(':');
    const phase = { ready: 'Ready to haul', pickup: 'Collecting mix', delivery: 'Delivering mix' }[haul.phase];
    delivery = `<dt>Priority air</dt><dd data-stop-air-haul>${esc(crew?.name || 'Hauler')} · ${phase} · Tank ${esc(x)}, ${esc(y)} · Z ${esc(z)} · ${units(haul.remaining)} ${haul.remaining === 1 ? 'unit' : 'units'} left</dd>`;
  }
  return `<dl data-supply-build-wait><dt>Construction stop</dt><dd>Up to ${ticks(status.buildWait)}</dd>
    ${stop ? `<dt>Time left</dt><dd>${ticks(stop.remaining)} · recall at tick ${esc(stop.deadline)}</dd>
    ${delivery}
    <dt>Ready plans</dt><dd>${stop.plans.map(esc).join(' · ') || 'None'}</dd>
    <dt>Build jobs</dt><dd>${stop.jobs.map(esc).join(' · ') || 'None'}</dd>` : ''}</dl>`;
}

export function flightAirDetails(budget) {
  if (!budget) return '';
  const { required, aboard, committed, remaining, reachable, shortfall, lifeSupportIncoming, lifeSupportMissing, afterRefillShortfall } = budget;
  const summary = shortfall > 0 ? `${units(shortfall)} short now` :
    afterRefillShortfall > 0 ? `${units(afterRefillShortfall)} short if life support refills` :
    remaining > 0 ? 'in reach' : committed > 0 ? 'loading' : 'aboard';
  const forecast = afterRefillShortfall > 0 ? `the flight could be ${units(afterRefillShortfall)} short` : 'enough remains for the flight';
  return `<details data-panel-key="supply-air" data-flight-air>
    <summary data-supply-focus="air-summary">Breathing mix · ${summary}</summary>
    <dl><dt>Flight needs</dt><dd>${units(required)}</dd><dt>Aboard</dt><dd>${units(aboard)}</dd>
      <dt>Set aside for loading</dt><dd>${units(committed)}</dd><dt>Still to source</dt><dd>${units(remaining)}</dd>
      <dt>In reach now</dt><dd>${units(reachable)}</dd><dt>Short now</dt><dd>${units(shortfall)}</dd>
      <dt>Life support</dt><dd>${units(lifeSupportIncoming)} claimed or in transit · ${units(lifeSupportMissing)} still needed</dd></dl>
    <p class="crew-hint">Stock in reach excludes holds and claims. Other jobs can still take it.${lifeSupportMissing > 0 && remaining > 0 ?
      ` If life support refills from this stock first, ${forecast}.` : ''}</p>
  </details>`;
}

const powerFocus = scope => scope.startsWith('policy-') ? 'data-policy-focus' : 'data-supply-focus';
const counted = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

function powerBuildOffer(plan, offer, siteId, key, focus) {
  const { placements, cost, fullCycle, chargeTicks } = offer;
  const sites = placements.map(p => `<dt>${esc(BUILDINGS[p.building].name)}${p.floor ? ' + floor' : ''}</dt><dd>${p.x}, ${p.y} · Z ${p.z}</dd>`).join('');
  const price = `<dt>Build cost</dt><dd>${cost.alloy} alloy${cost.components ? ` · ${counted(cost.components, 'component')}` : ''}</dd>`;
  const button = `<button type="button" data-action="supply-night-power" data-simulation-action="construction.power.plan" data-site="${esc(siteId)}" data-circuit="${esc(plan.circuit)}" data-proposal="${esc(offer.key)}" ${focus}="${key}-add">${fullCycle ? 'Plan full extension' : 'Add build plans'}</button>`;
  if (!fullCycle) return `<dl>${sites}${price}</dl>${button}`;
  const count = building => placements.filter(p => p.building === building).length;
  const quantities = [[count('solar'), 'array'], [count('battery'), 'bank'], [count('cable'), 'cable'], [placements.filter(p => p.floor).length, 'floor']]
    .filter(([n]) => n > 0).map(([n, noun]) => counted(n, noun)).join(' · ');
  return `<details data-panel-key="${key}" data-night-extension>
    <summary ${focus}="${key}">Full-cycle extension</summary>
    <dl><dt>New equipment</dt><dd>${quantities}</dd>${price}
      <dt>Charge from empty</dt><dd>${chargeTicks == null ? 'No estimate' : counted(chargeTicks, 'daylight tick')}</dd></dl>
    <p class="crew-hint">Charging to ${units(plan.requiredKJ)} kJ assumes steady demand and full solar output after construction. Damage and faults can delay charging.</p>
    <details data-panel-key="${key}-sites" data-extension-sites>
      <summary ${focus}="${key}-sites">Build sites · ${placements.length}</summary><dl>${sites}</dl>
    </details>
    ${button}
  </details>`;
}

export function nightPowerDetails(plan, siteId, scope) {
  if (!plan?.demandKW) return '';
  const key = `night-power-${esc(scope)}-${esc(plan.circuit)}`, focus = powerFocus(scope);
  const offer = plan.status === 'ready' ? plan.proposal : null;
  const extension = offer?.fullCycle ? offer : plan.expansion;
  const needed = [[plan.arraysNeeded, 'array'], [plan.banksNeeded, 'bank']]
    .filter(([count]) => count > 0).map(([count, label]) => counted(count, label)).join(' · ');
  return `<details data-panel-key="${key}" data-night-power>
    <summary ${focus}="${key}">Plan for a full night</summary>
    <p class="crew-hint">A full cycle at a steady ${units(plan.demandKW)} kW. Only exposed solar arrays count during daylight.</p>
    <dl><dt>Night need</dt><dd>${units(plan.requiredKJ)} kJ over ${plan.nightTicks} ticks</dd>
      <dt>Storage</dt><dd>${units(plan.capacityKJ)} kJ</dd>
      <dt>Storage gap</dt><dd>${units(plan.storageGapKJ)} kJ</dd>
      <dt>Daylight</dt><dd>${units(plan.solarKW)} kW for ${plan.daylightTicks} ticks</dd>
      <dt>Solar energy gap</dt><dd>${units(plan.harvestGapKJ)} kJ</dd>
      ${needed ? `<dt>Still needed</dt><dd>${needed}</dd>` : ''}</dl>
    <p>${esc(plan.message)}</p>
    ${offer && !offer.fullCycle && extension ? '<p class="crew-hint">Choose one group. Each price covers its own build sites.</p>' : ''}
    ${offer && !offer.fullCycle ? powerBuildOffer(plan, offer, siteId, key, focus) : ''}
    ${offer && extension ? powerBuildOffer(plan, extension, siteId, `${key}-extension`, focus) : ''}
    ${offer ? '<p class="crew-hint">A standing order that supplies construction can send materials. Crew must build the equipment and new banks start empty. Charging needs spare power.</p>' : ''}
  </details>`;
}

export function destinationPowerDetails(s, siteId, scope) {
  const power = destinationPower(s, siteId);
  if (!power) return '';
  const { daylight, ticksUntilChange, crewIds, circuits } = power;
  const plans = new Map(nightPowerPlans(s, siteId).map(plan => [plan.circuit, plan]));
  return `<details data-panel-key="destination-power-${esc(scope)}" data-destination-power>
    <summary ${powerFocus(scope)}="power:${esc(scope)}">Destination power</summary>
    <p>${daylight ? 'Daylight' : 'Night'} · ${ticksUntilChange} ${ticksUntilChange === 1 ? 'tick' : 'ticks'} to ${daylight ? 'sunset' : 'sunrise'} · Crew present ${crewIds.length}</p>
    ${circuits.map(c => {
      const limit = c.limit === 'rate' ? ' · Discharge rate too low' :
        c.limit === 'charge' ? ` · ${units(c.energyGapKJ)} kJ short` : '';
      const night = !c.nightTicks ? 'Sunrise next tick' : !c.demandKW ? 'No battery load' :
        `${c.covered} of ${c.nightTicks} ticks at ${units(c.demandKW)} kW${limit}`;
      return `<section data-destination-circuit="${esc(c.id)}">
        <strong>${esc(c.id.replace(/^circuit-/, 'Circuit '))}</strong>
        <dl><dt>Generation</dt><dd>${units(c.output)} kW</dd>
          <dt>Supplied / demand</dt><dd>${units(c.used)} / ${units(c.demand)} kW</dd>
          <dt>Stored / capacity</dt><dd>${units(c.battery)} / ${units(c.capacity)} kJ</dd>
          <dt>Charge preview</dt><dd>${units(c.charging)} kW</dd>
          <dt>Discharge preview</dt><dd>${units(c.discharging)} kW</dd>
          <dt>Night coverage</dt><dd>${night}</dd></dl>
        ${nightPowerDetails(plans.get(c.id), siteId, scope)}
      </section>`;
    }).join('')}
    <p class="crew-hint">Night coverage uses each circuit’s available batteries alone at the current load. Transfer previews show what could flow this tick.</p>
  </details>`;
}

export function supplyRunDetails(s, siteId = 'surface', draft = {}) {
  const status = supplyRunStatus(s);
  if (siteId !== 'surface' && status?.site !== siteId) return '';
  const report = status ? `<section data-supply-run-id="${esc(status.id)}" data-supply-phase="${esc(status.phase)}">
    <p><strong>${esc(phaseText(status))}</strong> · ${esc(siteDefinition(s, status.site)?.name || status.site)}</p>
    <dl><dt>Selected crew</dt><dd>${status.crewIds.map(id => esc(s.crew.find(c => c.id === id)?.name || id)).join(' · ')}</dd>${status.pickupTrip ? '<dt>Trip purpose</dt><dd>Collect remote goods · no outward cargo</dd>' : `<dt>Requested delivery</dt><dd>${esc(inventoryText(status.items))}</dd>`}
    ${status.pickupTrip?.arrivedAt != null ? `<dt>Pickup arrival confirmed</dt><dd>Tick ${status.pickupTrip.arrivedAt}</dd>` : ''}
    ${status.returnFreight ? `<dt>Requested return cargo</dt><dd>${esc(inventoryText(status.returnFreight.items))}</dd>` : ''}
    ${status.deliveredAt != null ? `<dt>Delivery confirmed</dt><dd>Tick ${status.deliveredAt}</dd>` : ''}${status.returnFreight?.loadedAt != null ? `<dt>Return cargo loaded</dt><dd>Tick ${status.returnFreight.loadedAt}</dd>` : ''}${status.returnedAt != null ? `<dt>${status.returnFreight ? 'Crew home confirmed' : 'Return confirmed'}</dt><dd>Tick ${status.returnedAt}</dd>` : ''}${status.returnFreight?.deliveredAt != null ? `<dt>Return delivery confirmed</dt><dd>Tick ${status.returnFreight.deliveredAt}</dd>` : ''}</dl>
    ${constructionStopDetails(s, status)}
    ${status.message ? `<p ${status.blocked ? 'data-supply-blocked' : 'data-supply-message'}>${esc(status.message)}</p>` : ''}
    ${flightAirDetails(status.airBudget)}
    ${destinationPowerDetails(s, status.site, `run-${status.id}`)}
    ${status.active ? '<button data-action="supply-cancel" data-simulation-action="supply.cancel" data-supply-focus="cancel">Stop automation</button><p class="crew-hint">Stops this order. Current hauling, cargo and travel remain in place for manual control.</p>' : ''}
  </section>` : '';
  let editor = '';
  if (siteId === 'surface' && !status?.active) {
    const destinations = Object.keys(s.sites).filter(id => id !== 'surface' && shuttlePresence(s, id).terminal?.condition > 0);
    const selected = draft.crewIds || [], items = draft.items || {}, returnItems = draft.returnItems || {}, limits = expeditionCrewLimits(s, draft.site), candidates = expeditionCandidates(s);
    const pickupOnly = quantity(items) === 0 && quantity(returnItems) > 0;
    const canStart = canStartSupplyRun(s, draft);
    editor = `<form class="production-form freight-form" data-supply-form>
      <label>Destination<select name="supply-site" data-supply-focus="destination"><option value="">Choose an existing dock</option>${destinations.map(id => `<option value="${esc(id)}" ${draft.site === id ? 'selected' : ''}>${esc(siteDefinition(s, id)?.name || id)}</option>`).join('')}</select></label>
      ${buildWaitField('supply', draft)}
      <label>Material<select name="supply-resource" data-supply-focus="resource">${RESOURCES.map(r => `<option value="${r}" ${r === (draft.resource || 'alloy') ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
      <label>Units<input name="supply-amount" data-supply-focus="amount" type="number" min="0" step="any" value="${esc(draft.amount ?? 1)}" required></label>
      <button type="submit" data-ui-action="supply.manifest.add" data-supply-focus="add">Add to delivery</button>
    </form>
    <ul class="freight-manifest" data-supply-manifest>${Object.entries(items).map(([resource, units]) => `<li><span>${esc(resource)} · ${number(units)}</span><button data-action="supply-draft-remove" data-ui-action="supply.manifest.remove" data-resource="${esc(resource)}" data-supply-focus="remove:${esc(resource)}" aria-label="Remove ${esc(resource)} from delivery">×</button></li>`).join('') || '<li>No materials selected.</li>'}</ul>
    <details data-panel-key="supply-return"><summary data-supply-focus="return-summary">Return cargo · optional${quantity(returnItems) > 0 ? ` · ${number(quantity(returnItems))} units` : ''}</summary>
      <form class="production-form freight-form" data-supply-form="return">
        <label>Material<select name="supply-resource" data-supply-focus="return-resource">${RESOURCES.map(r => `<option value="${r}" ${r === (draft.returnResource || 'alloy') ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
        <label>Units<input name="supply-amount" data-supply-focus="return-amount" type="number" min="0" step="any" value="${esc(draft.returnAmount ?? 1)}" required></label>
        <button type="submit" data-ui-action="supply.return_manifest.add" data-supply-focus="return-add">Add to return cargo</button>
      </form>
      <ul class="freight-manifest" data-supply-return-manifest>${Object.entries(returnItems).map(([resource, units]) => `<li><span>${esc(resource)} · ${number(units)}</span><button data-action="supply-return-draft-remove" data-ui-action="supply.return_manifest.remove" data-resource="${esc(resource)}" data-supply-focus="return-remove:${esc(resource)}" aria-label="Remove ${esc(resource)} from return cargo">×</button></li>`).join('') || '<li>No return cargo selected.</li>'}</ul>
      <p class="crew-hint">Crew load these goods at the destination and unload them at home. Leave outward cargo empty for a pickup-only trip. The destination must have usable stock. Draft quantities do not reserve goods.</p>
    </details>
    <details data-panel-key="supply-crew"><summary data-supply-focus="crew-summary">Choose ${limits.min === 1 ? 'one or two crew' : 'two crew'} · ${selected.length} selected</summary><div class="supply-run-crew">${candidates.map(candidate => {
      const crew = s.crew.find(c => c.id === candidate.id), chosen = selected.includes(crew.id);
      return `<button class="crew-row" data-action="supply-crew" data-ui-action="supply.crew.select" data-crew="${esc(crew.id)}" data-supply-focus="crew:${esc(crew.id)}" aria-pressed="${chosen}" ${!chosen && (!candidate.eligible || selected.length >= limits.max) ? 'disabled' : ''}><span aria-hidden="true">${chosen ? '☑' : '☐'}</span><span class="crew-text"><strong>${esc(crew.name)}</strong><small>${esc(candidate.eligible ? crew.role : candidate.reason)}</small></span></button>`;
    }).join('')}</div></details>
    <button data-action="supply-start" data-simulation-action="supply.start" data-supply-focus="start" ${canStart ? '' : 'disabled'}>${pickupOnly ? `Start pickup trip · ${number(quantity(returnItems))} units home` : `Start supply run · ${number(quantity(items))} units${quantity(returnItems) > 0 ? ` out · ${number(quantity(returnItems))} units back` : ''}`}</button>
    <p class="crew-hint">${pickupOnly ? 'Travel to collect the requested goods without an outward delivery.' : `One delivery from home, then the selected crew return${quantity(returnItems) > 0 ? ' with the requested return cargo' : ''}.`} Crew haul the manifest and prepare paid travel supplies. Draft quantities do not reserve goods.</p>${!destinations.length ? '<p>No usable remote dock is known.</p>' : ''}`;
  }
  return `<details data-panel-key="supply-run" data-supply-run><summary data-supply-focus="summary">Supply run${status ? ` · ${esc(phaseText(status))}` : ''}</summary>${report}${editor}</details>`;
}

export function restoreSupplyRunFocus(inspector, key) {
  if (!key) return;
  const controls = [...inspector.querySelectorAll('[data-supply-focus]')];
  const target = controls.find(control => control.dataset.supplyFocus === key && !control.disabled) || controls.find(control => control.dataset.supplyFocus === 'summary');
  target?.focus({ preventScroll: true });
}
