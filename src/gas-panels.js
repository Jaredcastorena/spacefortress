import {waterPhase,waterKelvin} from './water-thermal.js';
import {KELVIN_ZERO} from './thermal-units.js';
import { gasAmount, GASES, roomAt } from './atmosphere.js';
import { GAS_DIRECTIONS, gasNode, gasCapacity, gasPayload, gasPressure, gasStatus } from './gas-networks.js';

import { airlockControlOwner } from './airlock-access.js';
import { airlockOwnershipDetails } from './airlock-panels.js';

const gasNames = { oxygen:'Oxygen', inert:'Inert gas', carbonDioxide:'Carbon dioxide', co2:'Carbon dioxide', vapor:'Water vapor' };
const directions={n:'N ↗',ne:'NE →',se:'SE ↘',s:'S ↙',sw:'SW ←',nw:'NW ↖'};

function priorityAirDetails(site, t, locked) {
  const remaining = t.machine.priorityAir ?? 0, z = t.z ?? 0;
  const units = remaining < 0.01 ? 'under 0.01' : Number(remaining.toFixed(2));
  const siteId = String(site.id).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  const waiting = locked ? 'Airlock control' : t.fire ? 'Fire at tank' : t.hp <= 0 ? 'Needs repair' :
    !t.machine.enabled ? 'Refill paused' : t.machine.input.air >= 20 ? 'Input buffer full' : '';
  return `<details data-panel-key="priority-air-${siteId}-${t.x}-${t.y}-${z}" data-priority-air>
    <summary data-priority-air-focus="summary">Priority delivery · ${remaining ? `${units} ${remaining === 1 ? 'unit' : 'units'} left` : 'Off'}</summary>
    ${waiting ? `<p data-priority-air-wait>${waiting}. Priority waits until the tank can accept deliveries.</p>` : ''}
    <form class="production-form" data-priority-air-form data-simulation-action="gas.prioritize_air"
      data-site="${siteId}" data-x="${t.x}" data-y="${t.y}" data-z="${z}" data-remaining="${remaining}">
      <label>Breathing mix to deliver<input type="number" name="priority-air-amount" min="1" max="80" step="1" value="60" required ${locked}></label>
      <button type="submit" data-priority-air-set ${locked}>${remaining ? 'Replace priority' : 'Set priority'}</button>
      <button type="submit" data-priority-air-clear formnovalidate ${locked || !remaining ? 'disabled' : ''}>Clear priority</button>
    </form>
    <p class="crew-hint">One available hauler per site can deliver before lower-priority builds. This one-time amount replaces the previous target and reserves no supplies.</p>
    <p class="crew-hint">Every delivery to this tank counts, including loads already underway. Clearing priority leaves current work and normal refills in place.</p>
  </details>`;
}

export function gasDetails(site,t) {
  const node=gasNode(t),device=t.gasDevice;
  if(!node&&!device)return '';
  const status=gasStatus(site,t),condition=t.pipe?t.pipe.hp:t.hp;
  const nodeLocked=airlockControlOwner(site,t,t.pipe?'pipe':'building')?'disabled':'',deviceLocked=airlockControlOwner(site,t)?'disabled':'';
  let html=`<hr><section data-gas-panel><div class="eyebrow">GAS NETWORK</div><p data-gas-status>${status.status}</p>${airlockOwnershipDetails(site,t,t.pipe?'pipe':'building')}`;
  if(node){
    const amount=gasAmount(node.gas),condensate=node.condensate,phase=condensate?waterPhase(condensate):null;
    const waterDetails=phase?.total>0?` · ${phase.liquid.toFixed(3)} liquid / ${phase.ice.toFixed(3)} ice · ${(waterKelvin(condensate)-KELVIN_ZERO).toFixed(1)}°C`:'';
    html+=`<dl><dt>Stored load</dt><dd data-gas-amount>${(gasPayload(t)+(node.condensate?.water||0)).toFixed(3)} / ${gasCapacity(t)} units</dd><dt>Retained condensate</dt><dd data-gas-condensate>${(node.condensate?.water||0).toFixed(3)} water units${waterDetails}</dd><dt>Retained smoke</dt><dd data-gas-smoke>${(node.smoke||0).toFixed(3)} units</dd><dt>Gas pressure</dt><dd data-gas-pressure>${gasPressure(t).toFixed(1)}% nominal</dd><dt>Gas temperature</dt><dd data-gas-temperature>${status.temperature===null?'Empty':`${status.temperature.toFixed(1)}°C`}</dd><dt>${t.pipe?'Pipe':'Equipment'} condition</dt><dd>${condition.toFixed(1)}%</dd><dt>Port valve</dt><dd>${node.open?'Open':'Closed — ports isolated'}</dd></dl><button data-action="gas-valve" ${nodeLocked} aria-pressed="${node.open}">${node.open?'Close gas valve':'Open gas valve'}</button><details data-gas-composition><summary>Gas mixture</summary><dl>${GASES.map(k=>`<dt>${gasNames[k]||k}</dt><dd>${node.gas[k].toFixed(3)} units${amount?` · ${(node.gas[k]/amount*100).toFixed(1)}%`:''}</dd>`).join('')}</dl><p class="crew-hint">Smoke and retained condensate use storage capacity alongside gas. Condensate also reduces the volume available to gas. Pressure reflects gas quantity and temperature; smoke carries no heat or pressure.</p></details>`;
  }
  if(t.pipe)html+=`${t.pipe.hp<100?'<button data-action="repairPipe">Repair pipe · 1 alloy</button>':''}<button data-action="removePipe">Dismantle pipe</button><p class="crew-hint">Adjacent pipes, tanks, reservoirs, vents and extractors exchange their contents. Closing the valve isolates this segment from its neighbors; it does not seal damage. Pipes can cross beneath hull walls and coexist with cables. Damage below 50% leaks; dismantling releases the remaining gas and smoke, and spills retained condensate onto available floor.</p>`;
  if(t.building==='gasTank')html+=`<dl><dt>Delivered breathing mix</dt><dd>${(t.machine.input.air||0).toFixed(2)} / 20 units</dd><dt>Refilling</dt><dd>${t.machine.status}</dd></dl><button data-action="machine" ${deviceLocked} aria-pressed="${t.machine.enabled}">${t.machine.enabled?'Pause gas tank refill':'Enable gas tank refill'}</button><p class="crew-hint">Haulers bring existing breathing mix. New tanks start empty. Up to 2 units per tick enter the tank from its delivered supply. Pausing refill leaves stored gas connected until you close the valve.</p>${priorityAirDetails(site, t, deviceLocked)}`;
  if(t.building==='gasReservoir')html+='<p class="crew-hint">This passive reservoir starts empty and holds up to 80 units shared by gas, smoke and retained condensate. It receives whatever enters its pipe route and needs no power. Close its valve to trap the contents. Dirty gas returned through a supply vent contaminates the room.</p>';
  if(t.building==='gasPump')html+=`<dl><dt>Condition</dt><dd>${condition.toFixed(1)}%</dd><dt>Inlet → outlet</dt><dd>${directions[device.direction]}</dd></dl><div class="job-priority" aria-label="Gas pump outlet direction">${Object.keys(GAS_DIRECTIONS).map(direction=>`<button data-action="gas-direction" ${deviceLocked} data-direction="${direction}" aria-pressed="${direction===device.direction}">${directions[direction]}</button>`).join('')}</div><button data-action="gas-toggle" ${deviceLocked} aria-pressed="${device.enabled}">${device.enabled?'Disable gas pump':'Enable gas pump'}</button><p class="crew-hint">The arrow points toward the outlet. Put an inlet pipe or tank behind the pump and an outlet pipe or vent ahead. Side neighbors do not connect. Wired power moves up to 2 units per tick, scaled by condition. Higher outlet pressure can reduce flow. Compression warms the outgoing gas; the motor warms its room.</p>`;
  if(t.building==='gasVent'){
    const room=roomAt(site,t.x,t.y,t.z);
    html+=`<dl><dt>Room pressure</dt><dd>${room?`${room.pressure.toFixed(1)}% nominal`:'Outside habitat'}</dd></dl><form class="production-form" data-gas-form><label>Vent target (% nominal)<input ${deviceLocked} name="gas-target" aria-label="Vent target pressure" type="number" required min="0" max="150" step="1" value="${device.target}"></label><button type="submit" ${deviceLocked}>Apply vent target</button></form><button data-action="gas-toggle" ${deviceLocked} aria-pressed="${device.enabled}">${device.enabled?'Disable supply vent':'Enable supply vent'}</button><p class="crew-hint">Powered supply releases stored pipe gas into this compartment until its pressure reaches the target. The target accounts for incoming gas and motor heat. It does not remove excess gas or clean the mixture; a powered motor can still warm the room when flow stops.</p>`;
  }
  if(t.building==='gasExtractor'){
    const room=roomAt(site,t.x,t.y,t.z),filter=device.mode==='filter';
    html+=`<dl><dt>Room pressure</dt><dd>${room?`${room.pressure.toFixed(1)}% nominal`:'Outside habitat'}</dd><dt>Extraction mode</dt><dd>${filter?'Filter CO₂ and smoke':'Exhaust room mixture'}</dd></dl><div class="job-priority" aria-label="Gas extractor mode"><button data-action="gas-extractor-mode" ${deviceLocked} data-mode="filter" aria-pressed="${filter}">Filter</button><button data-action="gas-extractor-mode" ${deviceLocked} data-mode="exhaust" aria-pressed="${!filter}">Exhaust</button></div>${filter?'':`<form class="production-form" data-gas-form data-gas-extractor-form><label>Exhaust target (% nominal)<input ${deviceLocked} name="gas-target" aria-label="Exhaust target pressure" type="number" required min="0" max="150" step="1" value="${device.target}"></label><button type="submit" ${deviceLocked}>Apply exhaust target</button></form>`}<button data-action="gas-extractor-toggle" ${deviceLocked} aria-pressed="${device.enabled}">${device.enabled?'Disable gas extractor':'Enable gas extractor'}</button><p class="crew-hint">${filter?'Filter mode takes only carbon dioxide and smoke, leaving oxygen and inert gas in the room.':'Exhaust mode takes the room mixture until gas pressure reaches the target.'} Captured material stays in this device and its connected pipes. Power is required; extraction stops when storage is full and can slow against higher stored pressure. Spent power warms the captured gas and the surroundings. Route the outlet through a pump into a reservoir to keep collecting.</p>`;
  }
  html+='<p class="crew-hint">Supply: tank → pump → pipe → vent. Collection: extractor → pipe → pump → reservoir. Use Gas view to trace routes and Power view to wire powered devices.</p></section>';
  return html;
}
