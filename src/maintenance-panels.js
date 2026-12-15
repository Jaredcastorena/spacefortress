import {layerRepairAvailable,repairSpec} from './materials.js';
import { stairAt } from './vertical.js';
import { positionOf, sameCell } from './spatial.js';
import { BUILDINGS } from './data.js';
import { SERVICE_INTERVAL } from './maintenance.js';
const damageNames={waterPipe:'water pipe',pipe:'gas pipe',cable:'power cable',structure:'structure'};
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const supplies = (tile, layer) => Object.entries(repairSpec(tile,layer).cost).map(([r,n]) => `${n} ${r === 'components' && n === 1 ? 'component' : r}`).join(' · ');
function layerWork(tile) {
  const repairs = [], retrofits = [];
  for (const layer of ['floor','structure']) {
    if (!layerRepairAvailable(tile,layer)) continue;
    const bonded = !!tile.materials?.[layer], damaged = layer === 'structure' && tile.hp < 100;
    if (bonded && damaged) continue; // The standard structure repair restores both.
    const label = layer === 'floor' ? 'floor slab' : tile.building;
    const action = bonded ? 'Repair' : damaged ? 'Repair and bond' : 'Bond alloy';
    (bonded ? repairs : retrofits).push(`<button data-action="repair-layer" data-repair-layer="${layer}" data-simulation-action="job.order">${action} ${label} · ${supplies(tile,layer)}</button>`);
  }
  const options = retrofits.length ? `<details data-panel-key="alloy-bond"><summary>Bond existing alloy</summary>
    <p class="crew-hint">Bonded layers track temperature and can wear out during thermal cycles.</p>${retrofits.join('')}</details>` : '';
  return {repairs:repairs.join(''), options};
}
export function maintenanceDetails(s, site, t) {
  const m = t.maintenance, incident = site.incidents.find(i => sameCell(positionOf(i),positionOf(t)));
  const {repairs, options} = layerWork(t);
  if (!m && !incident && !repairs && (!t.building || t.hp >= 100)) return options;
  return `<hr><div class="eyebrow">CONDITION & SERVICE</div>
    ${m ? `<dl><dt>Operating time</dt><dd>${m.usage} / ${SERVICE_INTERVAL}s between services</dd><dt>Last serviced</dt><dd>${m.servicedAt === null ? 'Not yet serviced' : `Colony time ${m.servicedAt}s`}</dd></dl><p>${m.usage >= SERVICE_INTERVAL ? 'Service overdue. Continued operation wears equipment down.' : 'Service before the interval expires to prevent wear.'}</p><button data-action="auto-service" aria-pressed="${m.auto}">Automatic service: ${m.auto ? 'On' : 'Off'}</button>${m.blocked ? `<p>${esc(m.blocked)}</p>` : ''}${t.hp > 0 && m.usage > 0 ? '<button data-action="service">Service equipment · 1 alloy</button>' : ''}<p class="crew-hint">Engineers deliver supplies before servicing. Automatic service queues work when due or below 51% condition. Cancelling its order also turns automatic service off.</p>` : ''}
    ${t.building && t.hp < 100 ? `<button data-action="repair-structure">Repair structure · ${supplies(t)}</button>` : ''}
    ${repairs}${options}
    ${incident ? `<p>Last recorded damage: ${incident.cause === 'thermal_shock' ? 'thermal shock' : incident.cause === 'thermal_fatigue' ? 'thermal fatigue' : incident.cause === 'wear' ? 'overdue service' : incident.cause === 'fire' ? 'fire' : incident.cause === 'water' ? (incident.target === 'waterPipe' ? 'ice expansion' : 'wet cable short') : 'debris impact'} to ${damageNames[incident.target]||incident.target} at ${incident.tick}s (−${incident.amount.toFixed(incident.amount < 1 ? 2 : 0)} condition).</p>` : ''}`;
}
export function maintenanceOverview(s) {
  const failedSlab = t => !!t.layerThermal?.floor?.history.reason;
  const site = s.sites.surface, tiles = site.tiles.filter(t => failedSlab(t) || (t.verticalLink&&stairAt(site,t)?.lower.z===t.z&&stairAt(site,t).hp<75) || (t.building && t.hp < 75) || (t.cable && t.cable.hp < 100) || (t.pipe && t.pipe.hp < 100) || (t.waterPipe && t.waterPipe.hp < 100) || t.maintenance?.usage >= SERVICE_INTERVAL);
  tiles.sort((a, b) => (failedSlab(a) ? 0 : a.hp) - (failedSlab(b) ? 0 : b.hp) || a.y - b.y || a.x - b.x);
  return `<hr><div class="eyebrow">MAINTENANCE · ${tiles.length} NEED ATTENTION</div>${tiles.slice(0, 6).map(t => `<button data-action="inspect-maintenance" data-x="${t.x}" data-y="${t.y}" data-z="${t.z??0}">${esc(failedSlab(t) ? 'Failed floor slab' : ((t.verticalLink?'Stairwell':BUILDINGS[t.building]?.name) || (t.waterPipe?'Water pipe':t.pipe?'Gas pipe':'Power cable'))+(t.building&&t.waterPipe?.hp<100?' · water pipe damage':''))} · ${t.x}/${t.y} · floor ${t.z??0}</button>`).join('') || '<p>No overdue service or major damage.</p>'}${s.debris.target ? `<p>Debris impact forecast in ${s.debris.next - s.tick}s.</p><button data-action="inspect-maintenance" data-x="${s.debris.target.x}" data-y="${s.debris.target.y}" data-z="${s.debris.target.z??0}">Inspect forecast tile ${s.debris.target.x}/${s.debris.target.y} · floor ${s.debris.target.z??0}</button>` : ''}`;
}
