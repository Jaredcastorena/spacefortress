import { isProtectionDevice } from './power-protection.js';
import { BUILDINGS } from './data.js';
import {solarExposure} from './solar.js';
import { batteryCoverage, electrical, BATTERY_CAPACITY } from './power.js';

function nightEstimate(s,site,circuit) {
  if (!s || !circuit?.demand) return '';
  const status = batteryCoverage(s,site).find(item => item.circuit === circuit.id);
  if (!status) return '';
  const {covered,nightTicks,energyGapKJ,limit} = status;
  if (!nightTicks) return '<p data-battery-coverage>Sunrise next tick</p>';
  const warning = limit === 'rate' ? ' Bank discharge rate limits delivery.'
    : limit === 'charge' ? ` Short by ${Number(energyGapKJ.toFixed(2))} kJ.` : '';
  return `<p data-battery-coverage><strong>Night coverage · ${covered} of ${nightTicks} ticks</strong></p>
    <p class="crew-hint">Battery power alone at the current load, using available charge now.${warning}</p>`;
}

export function powerDetails(site, t, s = null) {
  if (isProtectionDevice(t) || (!t.cable && !electrical(t))) return '';
  const circuit = site.circuits.find(c => c.id === t.circuit),sunlight=t.building==='solar'?solarExposure(site,t):null;
  return `<hr><div class="eyebrow">ELECTRICAL CIRCUIT</div>${t.powerStatus ? `<p>${t.powerStatus}</p>` : ''}
    ${sunlight?`<dl><dt>Sunlight path</dt><dd>${sunlight.exposed?'Clear above':`Blocked at floor ${sunlight.blockedBy.z}`}</dd></dl><p class="crew-hint">Generation needs daylight and open space above the panel.</p>`:''}
    ${circuit ? `<dl><dt>Generation / load</dt><dd>${circuit.output.toFixed(1)} / ${Number(circuit.demand.toFixed(2))} kW</dd><dt>Delivered</dt><dd>${Number(circuit.used.toFixed(2))} kW</dd><dt>Stored on circuit</dt><dd>${circuit.battery.toFixed(1)} / ${circuit.capacity} kJ</dd><dt>Unused generation</dt><dd>${circuit.curtailed.toFixed(1)} kW</dd></dl>` : ''}
    ${circuit?.iceHeaters ? `<p class="crew-hint">Surplus ice heating uses ${Number(circuit.iceHeaters.reduce((n,h)=>n+h.kw,0).toFixed(2))} kW of this load. It switches off on battery power.</p>` : ''}
    ${circuit?.heatStores?.length ? `<p class="crew-hint" data-heat-storage-load>Heat storage uses ${Number(circuit.heatStores.reduce((n,h)=>n+h.kw,0).toFixed(2))} kW of this load after battery charging and surplus ice heating.</p>` : ''}
    ${nightEstimate(s,site,circuit)}
    ${BUILDINGS[t.building]?.demand ? `<p>Power priority</p><div class="job-priority">${[[1, 'Low'], [3, 'Normal'], [5, 'Critical']].map(([priority, label]) => `<button data-action="power-priority" data-priority="${priority}" aria-pressed="${t.powerPriority === priority}" class="${t.powerPriority === priority ? 'active' : ''}">${label}</button>`).join('')}</div>` : ''}
    ${t.building === 'battery' ? `<p>This bank: ${t.charge.toFixed(1)} / ${BATTERY_CAPACITY} kJ</p><button data-action="bank-cell" data-site="${site.id}" data-x="${t.x}" data-y="${t.y}" data-z="${t.z??0}" ${t.hp <= 0 || BATTERY_CAPACITY - t.charge < 100 ? 'disabled' : ''}>Load power cell · 100 kJ</button><p class="crew-hint">Haulers carry one stored cell here and install 100 kJ. The cell returns if the work is cancelled or the bank cannot accept it.</p>` : ''}
    ${t.cable ? `<p>Cable: ${t.cable.hp.toFixed(0)}% · ${t.cable.enabled ? 'connected' : 'switched off'}</p><button data-action="cable-toggle" ${t.cable.hp <= 0 ? 'disabled' : ''}>${t.cable.enabled ? 'Disconnect' : 'Connect'} cable</button>${t.cable.hp < 100 ? '<button data-action="repairCable">Repair cable · 1 alloy</button>' : ''}<button data-action="removeCable">Dismantle cable</button>` : ''}
    <p class="crew-hint">Adjacent terminals and cables share power. Isolated circuits keep their own reserves. New batteries start empty.</p>`;
}
