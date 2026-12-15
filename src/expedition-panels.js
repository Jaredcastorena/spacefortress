import { siteDefinition, siteKind } from './region.js';
import { expeditionCandidates, selectExpeditionCrew, expeditionLaunchBlock, expeditionCrewLimits } from './expedition-readiness.js';
import { RESOURCES, SHUTTLE_FITS } from './data.js';
import { preflightDetails, shipStores } from './preflight-panels.js';
import { quantity } from './inventory.js';
import { inventoryText, physicalInventoryText } from './industry-panels.js';
import { routeTime, routeFuel, reservedCargo } from './expedition.js';
import { onwardDetails } from './onward-panels.js';
import { debrisCoverStatus } from './debris-cover.js';
export const missionStatus = m => m.phase === 'boarding' ? `Assigned ${m.onward ? 'onward' : 'return'} passengers walking back to the shuttle` : m.phase === 'working' ? 'Shuttle on site; finish local work and select return passengers' : `${m.phase === 'outbound' ? 'Arriving' : 'Returning'} in ${m.remaining}s`;
export function shuttleDetails(s, t) {
  if (t.building !== 'shuttle') return '';
  return `${shipStores(s)}${preflightDetails(s)}<hr><div class="eyebrow">SHUTTLE FITTING</div><p>Installed: ${SHUTTLE_FITS[s.shuttle.fit].name}</p>${!s.flags.salvageReturned ? '<p>Return satellite components to design new fittings.</p>' : ''}${Object.entries(SHUTTLE_FITS).map(([id, fit]) => `<p><strong>${fit.name}</strong><br>${fit.description}</p><button data-action="refit" data-fit="${id}" ${s.mission || s.departure || s.shuttle.fit === id || s.jobs.some(j => ['refit','loadCargo','unloadCargo'].includes(j.kind)) || (id !== 'standard' && !s.flags.salvageReturned) ? 'disabled' : ''}>Install · ${inventoryText(fit.cost)}</button>`).join('')}<p class="crew-hint">Engineers deliver materials to the shuttle. Changing fittings consumes the listed materials; the previous fitting is replaced. Flights wait until work is finished.</p>`;
}
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function crewManifest(s,siteId,crewIds){
  const candidates=expeditionCandidates(s),chosen=selectExpeditionCrew(s,crewIds,siteId),limits=expeditionCrewLimits(s,siteId),block=expeditionLaunchBlock(s,siteId),active=s.departure||s.mission;
  if(s.departure?.site===siteId)return '';
  if(active)return `<hr><section data-expedition-manifest><div class="eyebrow">ARRIVAL TEAM</div><p>${active.crew.map(id=>esc(s.crew.find(c=>c.id===id)?.name||id)).join(' · ')}</p>${active.site!==siteId?`<p>The shuttle is committed to ${esc(siteDefinition(s, active.site).name)}.</p>`:''}<p class="crew-hint">${s.departure?'Cancel preparation to choose a different team.':'This is the arrival roster. Residence and return passengers are chosen separately at the destination.'}</p></section>`;
  return `<hr><section data-expedition-manifest><div class="eyebrow">EXPEDITION TEAM · ${crewIds.length} / ${limits.max} seats</div><ol data-expedition-selected>${crewIds.map(id=>{const c=s.crew.find(c=>c.id===id),status=candidates.find(p=>p.id===id);return `<li data-entity="${id}">${esc(c?.name||id)}${status&&!status.eligible?` — ${esc(status.reason)}`:''}</li>`;}).join('')||'<li>No crew selected</li>'}</ol><details data-expedition-roster><summary>${limits.min === 1 ? 'Choose one or two crew' : 'Choose two crew'}</summary><div class="crew-list">${candidates.map(status=>{const c=s.crew.find(c=>c.id===status.id),selected=crewIds.includes(c.id);return `<button class="crew-row" data-action="expedition-crew" data-ui-action="expedition.crew.select" data-crew="${c.id}" data-entity="${c.id}" aria-pressed="${selected}" ${!selected&&(!status.eligible||crewIds.length>=2)?'disabled':''}><span aria-hidden="true">${selected?'☑':'☐'}</span><span class="crew-text"><strong>${esc(c.name)}</strong><small>${esc(c.role)} · Extraction ${c.skills.mining.level}${c.labors.mining?'':' (off)'} · Hauling ${c.skills.hauling.level}${c.labors.hauling?'':' (off)'}</small><small>${esc(status.eligible?c.activity:status.reason)}</small></span></button>`;}).join('')}</div><p class="crew-hint">Uncheck a selected crew member to free a slot. Your choices stay selected if readiness changes. Extraction and hauling duties must be enabled to do those jobs in the field.</p>${limits.min === 1 ? '<p class="crew-hint">An established outpost can receive one crew member, leaving a return seat for a resident pickup. The trip still needs physical loading, fuel and life-support supplies.</p>' : ''}</details>${!chosen.ok?`<p data-expedition-selection-blocked>${esc(chosen.message)}</p>`:''}${block?`<p data-expedition-launch-blocked>${esc(block.message)}</p>`:''}<button data-action="launch" data-crew-ids="${esc(JSON.stringify(crewIds))}" class="primary" ${!chosen.ok||block?'disabled':''}>Prepare selected team →</button></section>`;
}
function coverRoute(visitor, enabled) {
  if (visitor.protected) return visitor.atDock ? 'At the dock' : 'On a sealed floor';
  if (visitor.routeSteps == null) return 'Exposed · no route to the dock';
  const steps = `${visitor.routeSteps} ${visitor.routeSteps === 1 ? 'step' : 'steps'} to dock`;
  if (visitor.coverIn == null) return steps;
  return `${steps} · cover check in ${visitor.coverIn}s${enabled ? '' : ' if enabled'}`;
}

function debrisCoverDetails(cover) {
  if (!cover) return '';
  const { enabled, crew, site, nextPass } = cover;
  return `<details data-panel-key="debris-cover" data-debris-cover data-site="${esc(site)}">
    <summary data-debris-focus="summary">Debris cover · ${enabled ? 'On' : 'Off'}</summary>
    <p>At all debris sites, visitors assigned to the return flight head for the dock or wait on a sealed floor when cover is on. Residents keep their orders.</p>
    <button type="button" data-action="debris-cover" data-simulation-action="expedition.debris_cover" data-enabled="${!enabled}" aria-pressed="${enabled}" data-debris-focus="toggle">Automatic debris cover</button>
    <p class="crew-hint">Work may pause while construction deadlines keep counting down. Other duties or blocked routes can delay cover.</p>
    ${crew.length ? `<p>Route estimates · next pass at tick ${nextPass}</p>
      <dl>${crew.map(c => `<dt data-entity="${esc(c.id)}">${esc(c.name)}</dt><dd>${coverRoute(c, enabled)}</dd>`).join('')}</dl>` : ''}
  </details>`;
}

export function expeditionDetails(s, siteId, crewIds=expeditionCandidates(s).filter(c=>c.eligible).slice(0,2).map(c=>c.id)) {
  const m = s.mission?.site === siteId ? s.mission : null, def = siteDefinition(s, siteId), fit = SHUTTLE_FITS[m?.fit || s.shuttle.fit];
  const descriptions = { wreck: 'Recover components for industry and shuttle fittings. Debris threatens exposed crews.', comet: 'Harvest ice and fuel. Leave enough time to carry cargo and walk back before the approach window closes.', solar: 'Collectors produce charged cells at the platform. Haul them to the dock between solar squalls.' };
  const cover = debrisCoverStatus(s, siteId);
  const description = def.template ? def.sub : descriptions[siteKind(s.sites[siteId])] || def.sub;
  const travelerCount = m?.crew.length ?? (s.departure?.site === siteId ? s.departure.crew.length : crewIds.length);
  const loose = s.sites[siteId].tiles.reduce((n, t) => n + quantity(t.drop), 0);
  return `<div class="eyebrow">${m ? 'EXPEDITION' : 'FRONTIER OPPORTUNITY'}</div><h2>${esc(def.name)}</h2><p>${esc(description)}</p><dl>
    <dt>Fitting</dt><dd>${fit.name}</dd><dt>${m?.onward && m.phase === 'outbound' ? 'Direct transit duration' : 'Transit each way'}</dt><dd>${routeTime(s, siteId)}s</dd><dt>Home-route service supplies</dt><dd>${routeFuel(s, siteId)} fuel (both legs) · ${travelerCount} food for selected crew · breathing mix for refill and reserve</dd><dt>Hold capacity</dt><dd>${m?.capacity || fit.capacity} units</dd>
    ${siteId === 'solar' ? '<dt>Collector kit</dt><dd>6 alloy · 2 components</dd>' : ''}
    ${siteId === 'comet' ? `<dt>${s.tick < s.comet.arrives ? 'Arrives in' : 'Departs in'}</dt><dd>${Math.max(0, (s.tick < s.comet.arrives ? s.comet.arrives : s.comet.leaves) - s.tick)}s</dd>` : ''}
    ${cover ? `<dt>Next debris pass</dt><dd>${cover.ticksUntil}s</dd>` : ''}
    ${m ? `<dt>Status</dt><dd>${missionStatus(m)}</dd><dt>Salvage aboard</dt><dd>${physicalInventoryText(m.cargo)}</dd><dt>Freight aboard</dt><dd>${physicalInventoryText(s.shuttle.freight)}</dd><dt>Hold used / salvage claims</dt><dd>${quantity(m.cargo) + quantity(s.shuttle.freight)} / ${reservedCargo(s)} units</dd><dt>Assigned return team</dt><dd>${m.returnCrew.map(id=>esc(s.crew.find(c=>c.id===id)?.name || id)).join(' · ')}</dd><dt>Loose on site</dt><dd>${loose} units</dd>` : ''}</dl>
    ${debrisCoverDetails(cover)}
    ${preflightDetails(s, siteId)}${crewManifest(s,siteId,crewIds)}<details data-panel-key="salvage-policy"><summary>Salvage to collect</summary><div class="job-priority expedition-cargo">${RESOURCES.map(r => `<button data-action="cargo-policy" data-resource="${r}" aria-pressed="${s.shuttle.accepted.includes(r)}" class="${s.shuttle.accepted.includes(r) ? 'active' : ''}">${r}</button>`).join('')}</div><p class="crew-hint">Only enabled materials are picked up. Existing carried shipments stay reserved. Uncollected piles persist for another visit; return cargo still needs surface hauling.</p></details>
    ${onwardDetails(s, siteId)}${m?.phase === 'boarding' ? `<button data-action="resume-expedition">${m.onward ? 'Cancel direct travel and resume field work' : 'Resume field work'}</button><p class="crew-hint">Resume work to clear a blocked route. Automatic safety recall still applies.</p>` : ''}${m ? `<button data-action="recall" class="primary" ${m.phase === 'returning' || (m.phase === 'boarding' && !m.onward) ? 'disabled' : ''}>Recall assigned return team home →</button>` : ''}`;
}
