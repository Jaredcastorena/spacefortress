import { roomAtPosition } from './room-locations.js';
import { positionOf } from './spatial.js';
import { temperatureAt, thermalSafe } from './thermal.js';
import { climateBoostStatus } from './power.js';
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function thermalDetails(site, t) {
  const room = roomAtPosition(site,positionOf(t));
  return `<dt>Temperature</dt><dd>${temperatureAt(site,t.x,t.y,t.z).toFixed(1)} °C${room && !thermalSafe(room) ? ' · unsafe' : ''}</dd><dt>Exterior</dt><dd>${site.thermal.ambient} °C</dd>`;
}
function heatBoostDetails(site, t) {
  const boost = climateBoostStatus(site, t);
  if (!boost) return '';
  const { enabled, allocatedKW, limitKW, heatToSafe, reason } = boost;
  const z = t.z ?? 0;
  const units = n => n > 0 && n < .01 ? 'under 0.01' : Number(n.toFixed(2));
  return `<details data-panel-key="heat-boost-${esc(site.id)}-${t.x}-${t.y}-${z}" data-heat-boost>
    <summary data-heat-boost-focus="summary">Heat boost · ${enabled ? 'On' : 'Off'}</summary>
    <p data-heat-boost-status>${esc(reason)}</p>
    <dl><dt>Extra power preview</dt><dd data-heat-boost-preview>${units(allocatedKW)} / ${units(limitKW)} kW</dd>
      ${heatToSafe > 0 ? `<dt>Heat needed for 5 °C</dt><dd data-heat-shortfall>${units(heatToSafe)} heat units</dd>` : ''}</dl>
    <button type="button" data-action="heat-boost" data-simulation-action="climate.heat_boost"
      data-site="${esc(site.id)}" data-x="${t.x}" data-y="${t.y}" data-z="${z}" data-enabled="${!enabled}"
      data-heat-boost-focus="toggle" aria-pressed="${enabled}">Use spare power for heating</button>
    <p class="crew-hint">A powered unit in a sealed room can heat faster toward ${t.climate.target} °C. Other loads and battery charging come first. Boost uses spare generation only. It never drains batteries or speeds up cooling.</p>
  </details>`;
}

export function climateDetails(t, site = null) {
  if (t.building !== 'climate') return '';
  const c = t.climate;
  return `<hr><div class="eyebrow">CLIMATE CONTROL</div><p>${esc(c.status)}</p>
    <form class="production-form" data-climate-form><label>Target temperature (°C)<input name="climate-target" aria-label="Target temperature" type="number" required min="-20" max="35" step="1" value="${c.target}"></label><button type="submit">Apply temperature</button></form>
    <button data-action="climate-toggle" aria-pressed="${c.enabled}">${c.enabled ? 'Pause climate control' : 'Resume climate control'}</button>
    ${site ? heatBoostDetails(site, t) : ''}
    <p class="crew-hint">Base demand is 2 kW while enabled. Pausing releases that load. Damage reduces heating and cooling. Open doors and broken hulls lose heat faster. Targets below 5 °C preserve food. Keep cold stores separate from living rooms. Crops need 10–35 °C and crew recover best at 5–35 °C.</p>`;
}
