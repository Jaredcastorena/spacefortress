import { siteDefinition, siteDefinitions, routeDefinition } from './region.js';
import { onwardRoute, onwardStatus } from './onward-travel.js';
import { inventoryText, physicalInventoryText } from './industry-panels.js';
import { dockAt } from './expedition.js';
import { passablePosition } from './navigation.js';
import { positionOf, tileAt } from './spatial.js';
import { sectorKitRequired, SECTOR_LANDING_KIT } from './sector-travel.js';
import { contains } from './inventory.js';
import { SHUTTLE_FITS } from './data.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const amount = value => Number(Number(value || 0).toFixed(2));
const stock = items => Object.values(items || {}).some(n => typeof n === 'number' && n > 0) ? esc(inventoryText(items)) : 'None';
const name = (s, id) => esc(siteDefinition(s, id)?.name || id);

function boardingDetails(s, status) {
  return `<ol data-onward-crew>${(status.crew || []).map(member => {
    const crew = s.crew.find(c => c.id === member.id);
    const position = member.atDock ? (member.ready ? 'At shuttle' : 'At shuttle · finishing boarding') : member.routeBlocked ? 'Route to shuttle blocked' : Number.isFinite(member.routeSteps) ? `${member.routeSteps} steps to shuttle` : 'Route not available';
    return `<li data-entity="${esc(member.id)}"><strong>${esc(crew?.name || member.id)}</strong> · ${esc(member.eligible ? position : member.reason || 'Not ready')}</li>`;
  }).join('')}</ol>`;
}

function routeDetails(s, from, to, pending) {
  const route = onwardRoute(s, from, to);
  if (!route) return '';
  const status = onwardStatus(s, to);
  const suppliesKnown = Object.hasOwn(status.cost || {}, 'fuel');
  return `<section data-onward-destination="${esc(to)}"><h3>${name(s, to)}</h3>
    <dl><dt>Direct travel</dt><dd>${amount(route.travel)}s · ${amount(route.fuel)} fuel</dd>
      ${suppliesKnown ? `<dt>Consumed at departure</dt><dd>${stock(status.cost)}</dd>
      <dt>Fuel kept for home recall</dt><dd>${amount(status.returnFuel)} fuel</dd>
      <dt>Total needed aboard</dt><dd>${stock(status.required)}</dd>
      <dt>Taken from loaded freight</dt><dd>${stock(status.fromFreight)}</dd>
      <dt>Still missing</dt><dd data-onward-missing>${stock(status.missing)}</dd>` : ''}</dl>
    ${status.kitReserved ? '<p class="crew-hint">Includes a first-landing kit. Arrival consumes it to prepare the destination.</p>' : ''}
    <p data-onward-status="${esc(status.code || 'ready')}">${esc(status.message || 'Supplies and selected passengers are ready.')}</p>
    ${pending ? `<p data-onward-boarding>${status.boardingReady ? 'All selected passengers are at the shuttle.' : 'Waiting for selected passengers to board.'}</p>${boardingDetails(s, status)}` : `<button data-action="onward" data-site="${esc(to)}" data-simulation-action="expedition.onward" data-onward-focus="destination:${esc(to)}" ${status.ok ? '' : 'disabled'}>Prepare direct travel →</button>`}
  </section>`;
}

export function onwardDetails(s, siteId) {
  const mission = s.mission;
  if (mission?.site === siteId && mission.phase === 'outbound' && mission.onward) {
    const destination = s.sites[siteId], firstLanding = mission.kitReserved && sectorKitRequired(s, siteId);
    const landing = firstLanding ? tileAt(destination, siteDefinition(s, siteId).landing) : dockAt(destination);
    const blocked = !landing || (firstLanding && landing.building) || !passablePosition(destination, positionOf(landing)) || (mission.kitReserved && !contains(s.shuttle.supplies, SECTOR_LANDING_KIT));
    const homeTime = routeDefinition(s, siteId).travel + SHUTTLE_FITS[mission.fit].travel;
    return `<p data-onward-flight>Direct travel · ${name(s, mission.onward.from)} → ${name(s, siteId)}</p><p class="crew-hint">Home recall takes ${homeTime}s and uses the ${amount(mission.returnFuel)} fuel reserved aboard.</p>${mission.remaining <= 1 && blocked ? '<p data-onward-arrival-blocked>Arrival held: the destination needs a usable landing dock and its reserved kit, if required. Recall the assigned team home or restore the landing site.</p>' : ''}`;
  }
  if (!mission || mission.site !== siteId || siteId === 'surface' || !['working', 'boarding'].includes(mission.phase)) return '';
  const pending = mission.onward, from = pending?.from || siteId;
  const destinations = pending ? [pending.to] : Object.keys(siteDefinitions(s)).filter(id => id !== 'surface' && id !== from && Object.hasOwn(s.sites, id));
  const routes = destinations.map(to => routeDetails(s, from, to, !!pending)).join('');
  return `<details data-panel-key="onward-${esc(siteId)}" data-onward><summary data-onward-focus="summary">Direct travel${pending ? ' · Boarding' : ''}</summary>
    ${pending ? `<p data-onward-route>${name(s, from)} → ${name(s, pending.to)}</p>` : '<p>Continue to another known destination with the assigned return passengers.</p>'}
    <p class="crew-hint">Choose passengers in the return manifest. Service stores are used first, then physically loaded freight. Local stock must be loaded before departure; the home-return fuel reserve stays aboard.</p>
    <dl><dt>Service stores aboard</dt><dd>${esc(physicalInventoryText(s.shuttle.supplies))}</dd><dt>Freight aboard</dt><dd>${esc(physicalInventoryText(s.shuttle.freight))}</dd></dl>
    ${routes || '<p>No other known destinations are available.</p>'}
    ${pending ? '<p class="crew-hint">Resume field work to cancel this route, or recall the assigned team home. Supplies are consumed only at actual departure.</p>' : mission.phase === 'boarding' ? '<p class="crew-hint">Resume field work before choosing another destination.</p>' : ''}
  </details>`;
}

export function restoreOnwardFocus(inspector, key) {
  if (!key) return;
  const controls = [...inspector.querySelectorAll('[data-onward-focus]')];
  const target = controls.find(control => control.dataset.onwardFocus === key && !control.disabled)
    || controls.find(control => control.dataset.onwardFocus === 'summary');
  target?.focus({ preventScroll: true });
}
