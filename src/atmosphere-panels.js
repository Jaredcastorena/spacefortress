import { roomPressure } from './room-pressure.js';
import { roomVaporStatus } from './water-vapor.js';
import { breathingStatus, doorOpen } from './atmosphere.js';
import { airlockControlOwner } from './airlock-access.js';
import { airlockOwnershipDetails } from './airlock-panels.js';

const breathingReasons={
  exterior:'No room atmosphere here. Use a suit or enter a breathable room.',
  smoke:'Smoke makes this room unsafe. Suppress the fire and clear smoke with filtering or exhaust.',
  low_pressure:'Pressure is too low. Deliver breathing mix to life support and isolate exterior leaks.',
  high_pressure:'Pressure is too high. Reduce gas input and vent excess gas.',
  low_oxygen:'Too little oxygen at this pressure. Stored breathing mix must reach life support; isolate exterior door losses.',
  high_oxygen:'Oxygen is too high at this pressure. Reduce oxygen input and vent excess gas.',
  high_co2:'Exhaled gas is too high. Run powered life support to recycle it; repair damaged equipment.'
};
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function atmosphereDetails(room) {
  const status=breathingStatus(room),reason=status.block?`<dt class="breathing-limit">Breathing limit</dt><dd class="breathing-limit" data-breathing-block="${esc(status.block)}">${esc(breathingReasons[status.block])}</dd>`:'';
  if (!room) return `<dt>Atmosphere</dt><dd>Exterior · suit required</dd>${reason}`;
  const range=`${(status.minimumOxygenPressure*100).toFixed(0)}–${(status.maximumOxygenPressure*100).toFixed(0)}%`;
  const vapor=roomVaporStatus(room),humidity=vapor.relativeHumidity===null?'Unavailable':`${(vapor.relativeHumidity*100).toFixed(1)}%`;
  return `<dt>Breathing</dt><dd>${status.breathable ? 'Breathable' : 'Suit required'}</dd><dt title="Gas quantity and room temperature determine pressure.">Pressure</dt><dd>${roomPressure(room).toFixed(1)}% of nominal</dd><dt>Oxygen concentration</dt><dd>${(room.oxygenFraction * 100).toFixed(1)}%</dd><dt>Oxygen at this pressure</dt><dd>${(status.oxygenPressure*100).toFixed(2)}% of nominal · safe range ${range}</dd>${reason}<dt>Exhaled gas (dry fraction)</dt><dd>${(room.co2Fraction * 100).toFixed(2)}%</dd><dt>Water vapor</dt><dd>${vapor.amount.toFixed(3)} units · ${(vapor.partialPressure*100).toFixed(2)}% nominal pressure</dd><dt>Relative humidity</dt><dd>${humidity}</dd><dt>Smoke</dt><dd>${((room.smoke||0)/room.volume).toFixed(3)} per tile</dd><dt>Compartment</dt><dd>${room.volume} tiles · ${room.sealed ? 'sealed' : 'open to exterior'}</dd>`;
}
const doorModes = [['auto', 'Automatic'], ['quick', 'Quick seal'], ['open', 'Hold open'], ['closed', 'Seal shut']];

export function doorDetails(t, tick, site=null) {
  if (t.building !== 'door') return '';
  const owner=site&&airlockControlOwner(site,t);
  const buttons=doorModes.map(([mode, label]) => {
    const selected=t.doorMode === mode;
    return `<button data-action="door"${owner?' disabled':''} data-door-mode="${mode}" aria-pressed="${selected}" class="${selected ? 'active' : ''}">${label}</button>`;
  }).join('');
  const hint=owner
    ? 'The controller owns this door’s interlock. Repair work remains available.'
    : 'Automatic doors stay open briefly after passage. Quick seal closes as soon as the doorway clears. Both let gas through while open. Idle crew step out of Quick seal doors when a safe hex is free. Seal shut blocks routes.';
  const status=doorOpen(t, tick) ? 'Open. Gas can flow.' : t.hp < 100 ? 'Shut.' : 'Shut. Atmosphere isolated.';
  return `<hr><div class="eyebrow">PRESSURE DOOR</div><p>${status}${t.hp < 100 ? ' Damaged seals may leak.' : ''}</p>
    ${airlockOwnershipDetails(site,t)}<div class="job-priority" style="flex-wrap:wrap">${buttons}</div><p class="crew-hint">${hint}</p>`;
}
