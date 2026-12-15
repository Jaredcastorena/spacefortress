import { packagedAirStatus, packagedIceStatus, packagedWaterStatus } from './packaged-water.js';
import { KELVIN_ZERO } from './thermal-units.js';
import {TOOL_RECIPES,TOOL_MATERIALS,TOOL_KINDS} from './tool-data.js';
import { depotOreFilterDetails, oreDetails, refineryOre } from './ore-panels.js';
import { itemsDetails } from './possession-panels.js';
import { foodDetails, foodKindName, foodComposition } from './food-panels.js';
import { temperatureAt } from './thermal.js';
import { airMeterStatus } from './atmosphere.js';
import { airlockControlOwner } from './airlock-access.js';
import { DEPOT_CAPACITY, depotUsage, depotResourceUsage } from './storage.js';
import { BUILDINGS, RESOURCES } from './data.js';
import { OUTPUT_CAPACITY } from './industry.js';
import { quantity, resourceEntries } from './inventory.js';
import { recipeFor, productionEligibility, productionStandbyStatus, productionDaylightStatus, autoHeatStatus, surplusHeatStatus, heatStorageStatus } from './production.js';
import { constructionProductionDemand, constructionProductionSupported } from './construction-demand.js';
import { depotSupplySupported, lifeSupportSupplySupported, waterDispatchSupported, workshopWaterSupported } from './workshop-supplies.js';
import { dispatchDemand, dispatchSupported } from './dispatch-demand.js';
import { siteDefinition } from './region.js';
import { CROPS, MEAL_RECIPES, MILLING_RECIPES } from './food-data.js';
import { productionLinksDetails } from './production-links-panels.js';
import { productionConditionsDetails } from './production-conditions-panels.js';
import { createProductionPowerReserveDrafts, productionPowerReserveDetails } from './production-power-reserve-panels.js';
import { depotItemFilterDetails } from './depot-item-filter-panels.js';
import { depotFoodFilterDetails } from './depot-food-filter-panels.js';
import { depotHoldDetails } from './depot-hold-panels.js';
import { depotReserveDetails } from './depot-reserve-panels.js';
import { itemReclamationDetails } from './item-reclamation-panels.js';

export const inventoryText = items => resourceEntries(items).filter(([, n]) => n > 0).map(([r, n]) => `${Number(n.toFixed(2))} ${r === 'air' ? 'breathing mix' : r}`).join(', ') || 'Empty';
export function physicalInventoryText(items) {
  const parts = [inventoryText(items)];
  const phases = {solid: 'ice', mixed: 'ice and liquid', liquid: 'liquid'};
  for (const [name, state] of [['packaged water', packagedWaterStatus(items)], ['mined ice', packagedIceStatus(items)]]) {
    if (state) parts.push(`${name}: ${(state.kelvin - KELVIN_ZERO).toFixed(1)} °C (${phases[state.phase]})`);
  }
  const mix = packagedAirStatus(items);
  if (mix) parts.push(`breathing mix at ${(mix.kelvin - KELVIN_ZERO).toFixed(1)} °C`);
  return parts.join(' · ');
}
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const number=value=>Number(value.toFixed(3));
const amount = value => value > 0 && number(value) === 0 ? '&lt;0.001' : number(value);
const automaticOrder = mode => ['continuous', 'construction', 'dispatch'].includes(mode);
const waterOrder = mode => mode === 'water' || mode === 'waterDispatch';
const supplyLimitLabel = mode => mode === 'depotSupply' ? 'Extra to keep at depot' :
  waterOrder(mode) ? 'Extra water to keep' : mode === 'air' ? 'Extra air to keep' : 'Batch count / stock target';
export function syncProductionOrderForm(form) {
  const mode=form?.elements?.['production-mode']?.value,limit=form?.elements?.['production-limit'];
  if(!limit)return;
  const automatic=automaticOrder(mode);
  limit.disabled=automatic;limit.required=!automatic;
  const label=limit.closest?.('label');if(label)label.hidden=automatic;
  const caption = label?.querySelector?.('[data-supply-limit]');
  if (caption) caption.textContent = supplyLimitLabel(mode);
}
function activeFlightRows(s, flight) {
  const { site, phase, required, aboard, committed, remaining } = flight.activeService;
  const stage = phase === 'loading' ? 'Loading at home' :
    s.departure?.stage === 'boarding' ? 'Boarding' : 'Preparing departure';
  return `<dt>Active flight</dt><dd>${esc(siteDefinition(s, site)?.name || site)} · ${stage}</dd>
    <dt>Departure supplies</dt><dd>${amount(required)}</dd><dt>Aboard</dt><dd>${amount(aboard)}</dd>
    <dt>Set aside for loading</dt><dd>${amount(committed)}</dd><dt>Still to source</dt><dd>${amount(remaining)}</dd>
    <dt>Extra to make for flight${flight.maintenance ? ' and reserve' : ''}</dt><dd>${amount(flight.missing)}</dd>`;
}
function nextTripRows(s, flight) {
  const { site, phase, returnFuel } = flight.nextTrip;
  const stage = {
    outbound: 'Outbound', unloading: 'Unloading at destination', loading_return: 'Loading return freight',
    building: 'Construction stop', returning: 'Returning', unloading_home: 'Unloading at home'
  }[phase];
  return `<dt>Next trip estimate</dt><dd>${esc(siteDefinition(s, site)?.name || site)}</dd>
    <dt>Current trip</dt><dd>${stage}</dd>${flight.resource === 'water' ? '' : `<dt>Fuel held for return</dt><dd>${amount(returnFuel)}</dd>`}`;
}
function flightRows(s, d, product) {
  if (!d?.policyId && !d?.maintenance) return '';
  let rows = d.nextTrip ? nextTripRows(s, d) : '';
  if (d.maintenance) {
    rows += `<dt>Home reserve target</dt><dd>${amount(d.maintenance.target)}</dd>`;
    if (d.reserve > d.maintenance.target) rows += `<dt>Keep for this shipment</dt><dd>${amount(d.reserve)}</dd>`;
    if (d.policyId) rows += `<dt>Flight and reserve</dt><dd>${amount(d.target)}</dd>`;
  } else if (!d.activeService) {
    rows += `<dt>Flight target</dt><dd>${amount(d.target)}${product ? ' ' + product : ''}</dd>`;
  }
  if (d.activeService) return rows + activeFlightRows(s, d);
  if (d.policyId && (product || d.resource === 'water')) {
    if (d.resource !== 'water') rows += `<dt>Departure supplies</dt><dd>${amount(d.service)}</dd>`;
    rows += `<dt>Cargo</dt><dd>${amount(d.cargo)}</dd>`;
    if (!d.maintenance) rows += `<dt>Home reserve</dt><dd>${amount(d.reserve)}</dd>`;
  }
  if (!product) rows += `<dt>Missing at dock</dt><dd>${amount(d.missing)}</dd>`;
  return rows;
}
function workshopSupplyDetails(s, t, demand) {
  const mode = t.machine.order.mode, air = mode === 'air', resource = air ? 'air' : 'water';
  const title = air ? 'Supply life support' : mode === 'waterDispatch' ? 'Supply workshops and flights' : 'Supply workshops';
  const hint = air ? 'Refill life support and cover any pending home flight.' : mode === 'waterDispatch'
    ? 'Supply local recipes, water cargo and requested home reserves.' : 'Supply the next local recipe inputs.';
  const { missing, requests, reserve, available, coverage } = demand;
  const route = demand.route;
  const linkedAir = air && route, outlet = linkedAir && t.machine.supplyLinks.outputs[0];
  const routeIssue = {missing_depot:'Depot missing', withdrawal_hold:'Withdrawals held',
    not_accepted:air ? 'Air refused' : 'Water refused', full:'No free space'}[route?.blocked];
  const summary = linkedAir && route.requests > 0 && routeIssue ? `Linked route blocked · ${routeIssue}`
    : missing > 0 ? `${amount(missing)} ${resource} to make` : air ? 'Air covered' : 'Water covered';
  const sources = [
    ['Stored', coverage.stock], ['Loose', coverage.loose], ['To storage', coverage.stockTransit],
    ['Finished output', coverage.output], ['Incoming freight', coverage.inbound, !!demand.flight?.nextTrip], ['Planned output', coverage.promised]
  ];
  return `<details data-panel-key="workshop-${resource}-${t.x}-${t.y}-${t.z ?? 0}" data-workshop-${resource}>
    <summary>${title} · ${summary}</summary>
    <dl><dt>${air ? 'Life support refills' : 'Unfilled inputs'}</dt><dd>${amount(requests)}</dd>
      ${flightRows(s, demand.flight)}
      ${linkedAir ? `<dt>Linked depot</dt><dd data-air-route="${esc(route.depot)}">Floor ${outlet.z ?? 0} · ${outlet.x} / ${outlet.y}</dd>` : ''}
      ${route ? `<dt>${air ? 'Linked refills' : 'Linked inputs'}</dt><dd>${amount(route.requests)}</dd>
        <dt>${air ? 'Air for pickup' : 'Free at linked depot'}</dt><dd>${amount(route.available)}</dd>
        <dt>On the way or planned</dt><dd>${amount(route.transit + route.output + route.promised)}</dd>
        ${route.minimumGap ? `<dt>${air ? 'Reserve and buffer gap' : 'Depot minimum gap'}</dt><dd>${amount(route.minimumGap)}</dd>` : ''}
        <dt>Linked route</dt><dd>${routeIssue || (route.missing ? amount(route.missing)+' to make' : air && !route.requests ? 'No refills requested' : 'Covered')}</dd>` : ''}
      <dt>Extra target</dt><dd>${amount(reserve)}</dd>
      <dt>${linkedAir ? 'Site target' : 'Total needed'}</dt><dd>${amount(demand.required)}</dd><dt>${linkedAir ? 'Site coverage' : 'Covered'}</dt><dd>${amount(available)}</dd>
      ${sources.filter(([, value, showZero]) => value > 0 || showZero).map(([label, value]) => `<dt>${label}</dt><dd>${amount(value)}</dd>`).join('')}
    </dl>${linkedAir ? '<p class="crew-hint">Scrubbers linked only to this depot cannot draw air from other stores counted in site coverage.</p>' : ''}
    <p class="crew-hint">${hint} Other jobs can still use the extra stock.</p>
  </details>`;
}
function depotSupplyDetails(t, d) {
  const link = t.machine.supplyLinks?.outputs?.[0];
  const unbound = d.blocked === 'choose_depot' || d.blocked === 'missing_depot';
  const issue = {
    choose_depot: 'Choose one output depot', missing_depot: 'Depot missing',
    withdrawal_hold: 'Withdrawals held', not_accepted: `Depot refuses ${d.resource}`, full: 'No free space'
  }[d.blocked];
  const hint = unbound ? 'In Supply routes, set Output destinations to Chosen stores only. Select one depot and apply the route.'
    : d.blocked === 'withdrawal_hold' ? `Release the ${d.resource} hold at this depot to resume refills.`
    : d.blocked === 'not_accepted' ? `Allow ${d.resource} deliveries at this depot.`
    : d.blocked === 'full' ? 'Check the depot’s storage space and delivery limit.'
    : 'Only machines that draw exclusively from this depot add input requests. Crew still need to haul the output.';
  const summary = issue || (d.missing > 0 ? `${amount(d.missing)} ${d.resource} to make` : 'Target covered');
  const expected = d.available + d.transit + d.output + d.promised;
  return `<details data-panel-key="depot-supply-${t.x}-${t.y}-${t.z ?? 0}" data-depot-supply>
    <summary>Refill a depot · ${summary}</summary>
    <dl>${d.depot && link ? `<dt>Output depot</dt><dd data-supply-depot="${esc(d.depot)}">Floor ${link.z ?? 0} · ${link.x} / ${link.y}</dd>` : ''}
      <dt>Extra ${d.resource}</dt><dd>${amount(d.extra)}</dd>
      ${unbound ? '' : `<dt>Locked minimum</dt><dd>${amount(d.minimum)}</dd>
      <dt>Crew buffer</dt><dd>${amount(d.crew)}</dd>
      <dt>Linked requests</dt><dd>${amount(d.requests)}</dd>
      <dt>Total target</dt><dd>${amount(d.required)}</dd>
      <dt>Stored after claims</dt><dd>${amount(d.available)}</dd>
      <dt>In transit</dt><dd>${amount(d.transit)}</dd>
      <dt>Finished output</dt><dd>${amount(d.output)}</dd>
      <dt>Planned output</dt><dd>${amount(d.promised)}</dd>
      <dt>Expected total</dt><dd>${amount(expected)}</dd>
      <dt>Shortfall</dt><dd>${amount(d.shortfall)}</dd>
      <dt>Space left</dt><dd>${amount(d.space)}</dd>
      <dt>To make now</dt><dd>${amount(d.missing)}</dd>`}
    </dl><p class="crew-hint">${hint}</p>
  </details>`;
}
function activeFlightSummary(d) {
  const { remaining, required, aboard } = d.activeService;
  if (d.missing > 0) return `${amount(d.missing)} ${esc(d.resource)} to make`;
  const product = { air:'Air', food:'Food', fuel:'Fuel' }[d.resource];
  if (aboard >= required) return `${product} aboard`;
  return remaining > 0 ? `${product} supply planned` : `${product} set aside`;
}
function dispatchDetails(s, t) {
  const d = dispatchDemand(s, t);
  const product = d.resource === 'air' ? 'breathing mix' : esc(d.resource);
  const need = d.missing > 0 ? `${amount(d.missing)} ${product} to make` : `${product} covered`;
  const summary = d.nextTrip ? `Next trip · ${need}` : d.maintenance ? `${d.policyId ? 'Flight and reserve' : 'Home reserve'} · ${need}` :
    d.activeService ? activeFlightSummary(d) : d.busy ? 'Shuttle busy' :
    !d.policyId ? `No request for ${product}` : need;
  const hint = !d.policyId && d.maintenance ? 'Home production aims for the highest requested reserve even between trips. Other jobs can use this stock.' :
    d.activeService ? 'Planned output can cover a shortage before haulers deliver it. Cargo is counted separately.' :
    d.nextTrip ? 'This estimate assumes an empty hold after unloading. Crew and supplies are checked again before booking.' :
    `When the shuttle is free, this workshop prepares for the largest single request for ${product} from enabled standing supply orders. Crew still need to load the shuttle.`;
  return `<details data-panel-key="flight-supply-${t.x}-${t.y}-${t.z ?? 0}" data-flight-supply>
    <summary>Supply flights · ${summary}</summary>
    ${d.policyId || d.maintenance ? `<dl>${flightRows(s, d, product)}
      <dt>Reachable</dt><dd>${amount(d.reachable)}</dd>
      <dt>In transit</dt><dd>${amount(d.transit)}</dd>
      ${d.nextTrip || d.maintenance?.inbound ? `<dt>Includes incoming freight</dt><dd>${amount(d.maintenance?.inbound ?? d.nextTrip.inbound)}</dd>` : ''}
      <dt>Planned output</dt><dd>${amount(d.promised)}</dd></dl>` : ''}
    <p class="crew-hint">${hint}</p>
  </details>`;
}
export function constructionProductionDetails(s,siteId,t) {
  if(!s||!siteId||!constructionProductionSupported(t)||t.machine?.order.mode!=='construction')return '';
  const demand=constructionProductionDemand(s,siteId),missing=inventoryText(demand.missing);
  return `<p class="crew-hint" data-construction-supply>${demand.plans.length?`For ${demand.plans.length} enabled construction ${demand.plans.length===1?'plan':'plans'}: ${esc(inventoryText(demand.demand))}. Remaining production: ${missing==='Empty'?'none':esc(missing)}.`:'No enabled construction plans need supplies.'}${demand.upstream.alloy>0?` Includes ${number(demand.upstream.alloy)} alloy for component production.`:''}</p>
    <p class="crew-hint">Counts local supplies, committed deliveries and batches. Blocked plans still count; workers and delivery routes are still required. Started batches finish when plans change.</p>`;
}
function recipeInput(recipe) {
  if(recipe.reclaim)return `${recipe.input.tools} ${TOOL_MATERIALS[recipe.material].name} tool`;
  if(recipe.repair)return `${recipe.input.tools} worn tool, ${inventoryText({...recipe.input,tools:0})}`;
  if(!recipe.foodKinds)return inventoryText(recipe.input);
  return [foodComposition(recipe.foodKinds),inventoryText({...recipe.input,food:0})].filter(v=>v!=='Empty').join(', ');
}
function recipeOutput(recipe) {
  if(recipe.repair)return `${recipe.output.tools} repaired tool (same item)`;
  if(recipe.toolKind)return `${recipe.output.tools} ${TOOL_MATERIALS[recipe.material].name} ${TOOL_KINDS[recipe.toolKind].name}`;
  return recipe.outputKind?`${recipe.output.food} ${foodKindName(recipe.outputKind)}`:inventoryText(recipe.output);
}
const recipeTier=recipe=>recipe.tier===undefined?'':` · tier ${recipe.tier}`;
const reclamationDetails=recipe=>`<p class="crew-hint" data-tool-reclamation="${esc(recipe.id)}">Permanently removes one supplied ${esc(TOOL_MATERIALS[recipe.material].name)} tool of either kind, at any quality or condition. Fixed return: ${esc(inventoryText(recipe.output))} · ${recipe.duration} work.</p>`;
function recipeDetails(t,s,siteId) {
  const choices=t.building==='farm'?CROPS:t.building==='galley'?MEAL_RECIPES:t.building==='grainMill'?MILLING_RECIPES:t.building==='toolbench'?TOOL_RECIPES:null;
  if(!choices){
    const recipe=recipeFor(t),requirements=[recipe.minSkill?`Production ${recipe.minSkill}`:null,BUILDINGS[t.building]?.demand?`${BUILDINGS[t.building].demand} kW power`:null,recipe.air?`breathable air above ${recipe.air}%`:null,recipe.temperature?`${recipe.temperature[0]}–${recipe.temperature[1]} °C`:null].filter(Boolean);
    return requirements.length?`<p class="crew-hint" data-production-requirements>Requires ${esc(requirements.join(' · '))}.</p>`:'';
  }
  const selected=recipeFor(t,'selected'),active=recipeFor(t),batch=quantity(t.machine.batch)>0;
  const eligibility=s&&siteId?productionEligibility(s,s.sites[siteId],t,selected.id):null;
  const label=t.building==='farm'?'Crop':'Recipe';
  const requirementsLabel=batch?(active.id===selected.id?'Current batch requirements':'Next batch requirements'):'Recipe requirements';
  return `<form class="production-form" data-recipe-form data-simulation-action="production.recipe"><label>${label}<select name="production-recipe" aria-label="${label}">${Object.values(choices).filter(r=>r.selectable!==false).map(r=>`<option value="${esc(r.id)}" ${r.id===selected.id?'selected':''}>${esc(r.name)}${r.reclaim?' · destroys tool':''}${recipeTier(r)} · Production ${r.minSkill}</option>`).join('')}</select></label><button type="submit">Apply ${label.toLowerCase()}</button></form><dl>${batch?`<dt>Current batch</dt><dd>${esc(active.name)} · finishes before a change</dd>`:''}<dt>${batch?'Next batch':'Selected '+label.toLowerCase()}</dt><dd>${esc(selected.name)}${recipeTier(selected)} · requires Production ${selected.minSkill}</dd></dl>${selected.reclaim?reclamationDetails(selected):''}${eligibility?`<p class="crew-hint" data-production-reason="${esc(eligibility.blockedCode||'ready')}">${esc(eligibility.message||'Qualified crew can operate this recipe.')}</p><dl aria-label="${requirementsLabel}">${eligibility.requirements.map(r=>`<dt>${esc(r.kind?foodKindName(r.kind):r.resource==='food'?'Unprepared food':r.resource==='tools'&&selected.reclaim?`${TOOL_MATERIALS[selected.material].name} tool`:r.resource==='tools'&&selected.repair?'Worn tool':r.resource)}</dt><dd>Needs ${number(r.required)} · ${number(r.delivered)} delivered · ${number(r.available)} available · ${number(r.missing)} missing</dd>`).join('')}</dl>`:''}<p class="crew-hint">Changes apply to the next batch. The current batch keeps its ingredients and work.</p>`;
}
function depotLimitsDetails(t, s, siteId) {
  return `<details data-panel-key="depot-limits"><summary>Delivery limits</summary>
    <p class="crew-hint">Blank uses the shared ${DEPOT_CAPACITY}-unit capacity. Zero stops new deliveries of that resource. Lowering a limit keeps existing stock and reservations.</p>
    ${RESOURCES.map(resource => {
      const usage = s ? depotResourceUsage(s, siteId, t, resource) : { stored: t.stock?.[resource] || 0, reserved: 0, incoming: 0, limit: t.storage.limits?.[resource] ?? null };
      const label = resource === 'air' ? 'Breathing mix' : resource;
      return `<form class="production-form" data-depot-limit-form data-resource="${resource}" data-simulation-action="depot.limit"><label>${label} limit<input name="depot-limit" aria-label="${label} delivery limit" type="number" min="0" max="${DEPOT_CAPACITY}" step="1" value="${usage.limit ?? ''}" placeholder="Shared capacity"></label><p class="crew-hint">Stored ${number(usage.stored)} · reserved ${number(usage.reserved)} · incoming ${number(usage.incoming)}</p><button type="submit">Apply limit</button></form>`;
    }).join('')}
  </details>`;
}
function autoHeatDetails(status, key, owner) {
  if (!status) return '';
  const { enabled, phase, message, heatRemaining, laborRemaining, ratedKW } = status;
  return `<details data-panel-key="production-auto-heat-${key}" data-production-auto-heat>
    <summary data-auto-heat-focus="summary">Automatic heating · ${enabled ? 'On' : 'Off'}</summary>
    <p data-auto-heat-phase="${esc(phase)}">${esc(message)}</p>
    <dl><dt>Work remaining</dt><dd>${amount(laborRemaining)}</dd>
      <dt>Heat remaining</dt><dd>${amount(heatRemaining)} kJ</dd></dl>
    <p class="crew-hint">An operator loads the ice and does the initial work. If ice is still cold, the processor can keep heating unattended on its normal ${number(ratedKW)} kW supply. An operator must return to release the water.</p>
    <button type="button" data-action="production-auto-heat" data-simulation-action="production.auto_heat" data-auto-heat-focus="toggle"
      ${owner} data-enabled="${!enabled}" aria-label="Automatic heating" aria-pressed="${enabled}">${enabled ? 'Disable' : 'Enable'} automatic heating</button>
  </details>`;
}

function surplusHeatDetails(status, key, owner) {
  if (!status) return '';
  const { enabled, maxKW, plannedKW, heatPerTick, reason, message } = status;
  const preview = plannedKW > 0
    ? `<p data-surplus-heat-preview>Next tick estimate · ${amount(plannedKW)} kW for +${amount(heatPerTick)} kJ of heat. Circuit protection may cut power.</p>`
    : enabled && message ? `<p data-surplus-heat-reason="${esc(reason)}">${esc(message)}</p>` : '';
  return `<details data-panel-key="production-surplus-heat-${key}" data-production-surplus-heat>
    <summary data-surplus-heat-focus="summary">Surplus heating · ${enabled ? 'On' : 'Off'}</summary>
    ${preview}
    <p class="crew-hint">Melt ice with up to ${number(maxKW)} kW left after other loads and battery charging. Crew start and finish each batch. Heating can continue while they’re away.</p>
    <button type="button" data-action="production-surplus-heat" data-simulation-action="production.surplus_heat" data-surplus-heat-focus="toggle"
      ${owner} data-enabled="${!enabled}" aria-label="Surplus heating" aria-pressed="${enabled}">${enabled ? 'Disable' : 'Enable'} surplus heating</button>
  </details>`;
}

function heatStorageDetails(status, key, owner) {
  if (!status) return '';
  const { enabled, storedKJ, capacityKJ, maxKW, plannedKW, heatPerTick, releaseKJ, maxReleaseKJ, reason, message } = status;
  const charge = enabled && plannedKW > 0 && !reason
    ? `<p data-heat-storage-preview>Estimated charge next tick · ${amount(plannedKW)} kW adds ${amount(heatPerTick)} kJ. Circuit protection may cut power.</p>`
    : enabled && message ? `<p data-heat-storage-reason="${esc(reason)}">${esc(message)}</p>` : '';
  return `<details data-panel-key="production-heat-storage-${key}" data-production-heat-storage>
    <summary data-heat-storage-focus="summary">Heat storage · ${enabled ? 'On' : 'Off'}</summary>
    <dl><dt>Stored heat</dt><dd>${amount(storedKJ)} / ${number(capacityKJ)} kJ</dd></dl>
    ${charge}
    ${releaseKJ > 0 ? `<p data-heat-storage-release>Estimated transfer to ice next tick · ${amount(releaseKJ)} kJ</p>` : ''}
    <p class="crew-hint">Charge between melts with up to ${number(maxKW)} kW left after batteries and surplus heating. Loaded ice draws up to ${amount(maxReleaseKJ)} kJ per tick, even in a blackout. Crew need power to finish the batch. Switching off preserves stored heat.</p>
    <button type="button" data-action="production-heat-storage" data-simulation-action="production.heat_storage" data-heat-storage-focus="toggle"
      ${owner} data-enabled="${!enabled}" aria-label="Heat storage" aria-pressed="${enabled}">${enabled ? 'Disable' : 'Enable'} heat storage</button>
  </details>`;
}

function daylightWorkDetails(schedule, owner, ice) {
  if (!schedule) return '';
  const { enabled, daylight, holding, nextTransition, ticksUntilChange } = schedule;
  return `<p data-workshop-daylight>${daylight ? 'Local daylight' : 'Local night'} · ${esc(nextTransition)} in ${ticksUntilChange} ${ticksUntilChange === 1 ? 'tick' : 'ticks'}</p>
    <button type="button" data-action="production-daylight" data-simulation-action="production.daylight" data-standby-focus="daylight"
      ${owner} data-enabled="${!enabled}" aria-label="Daylight-only work" aria-pressed="${enabled}">Daylight only · ${enabled ? 'On' : 'Off'}</button>
    <p class="crew-hint">${holding ? 'Waiting for local sunrise. ' : ''}At night this setting pauses work and removes the ${number(schedule.ratedKW)} kW request. ${ice ? 'Ice heating and heat storage also stop. ' : ''}Paid batches wait. Deliveries continue. Daytime work still needs power.</p>`;
}
function productionPowerOptions(s, siteId, t, draft) {
  // Share the installed machine's identity, never the reserve settings.
  if (!draft || draft.state !== s || draft.site !== siteId || draft.siteOwner !== s.sites[siteId] ||
      draft.tile !== t || draft.machine !== t.machine || draft.building !== t.building) return '';
  const status = productionStandbyStatus(s, draft.siteOwner, t);
  if (!status) return '';
  const schedule = productionDaylightStatus(s, draft.siteOwner, t);
  const scheduleLabel = schedule?.holding ? ' · Night hold' : schedule?.enabled ? ' · Daylight only' : '';
  const { enabled, holding, reason, message, ratedKW } = status, z = t.z ?? 0;
  const key = `${esc(siteId)}-${t.x}-${t.y}-${z}`;
  const owner = `data-power-reserve-owner="${draft.owner}" data-site="${esc(siteId)}" data-x="${t.x}" data-y="${t.y}" data-z="${z}" data-building="${esc(t.building)}"`;
  return `<details data-panel-key="production-standby-${key}" data-production-standby>
    <summary data-standby-focus="summary">Auto standby · ${holding ? 'Waiting' : enabled ? 'On' : 'Off'}${scheduleLabel}</summary>
    ${holding ? `<p data-standby-reason="${esc(reason)}">No power requested · ${esc(message)}</p>` : ''}
    <p class="crew-hint">Suspend the ${number(ratedKW)} kW request while work is blocked. Deliveries continue. Power is requested again when ready, even if the crew are busy.</p>
    <button type="button" data-action="production-standby" data-simulation-action="production.standby" data-standby-focus="toggle"
      ${owner} data-enabled="${!enabled}" aria-label="Automatic standby" aria-pressed="${enabled}">${enabled ? 'Disable' : 'Enable'} standby</button>
    ${daylightWorkDetails(schedule, owner, t.building === 'iceProcessor')}
  </details>${autoHeatDetails(autoHeatStatus(s, draft.siteOwner, t), key, owner)}
  ${surplusHeatDetails(surplusHeatStatus(draft.siteOwner, t), key, owner)}
  ${heatStorageDetails(heatStorageStatus(draft.siteOwner, t, s), key, owner)}`;
}

function scrubberDetails(t, site, supplyLinks) {
  const m = t.machine, active = m.recycleOnly === true, z = t.z ?? 0;
  const siteId = site?.id, meter = site && airMeterStatus(site, t);
  const controlled = site && airlockControlOwner(site, t);
  const state = meter && ({
    off: 'Meter off', limited: 'Metered', bypass: 'Meter bypassed', suspended: 'Meter suspended'
  })[meter.meterState];
  return `<hr><div class="eyebrow">LIFE SUPPORT</div><p>${esc(m.status)}</p>
    <dl><dt>Make-up supply</dt><dd>${esc(physicalInventoryText(m.input))}</dd></dl>
    <button data-action="machine" aria-pressed="${m.enabled}">${m.enabled ? 'Pause life support' : 'Resume life support'}</button>
    ${siteId ? `<details data-panel-key="scrubber-${esc(siteId)}-${t.x}-${t.y}-${z}" data-scrubber-supply>
      <summary data-recycle-focus="summary">Breathing mix · ${active ? 'Recycle only' : meter?.meteredAir ? state : 'Refills allowed'}</summary>
      ${meter ? `<p data-air-meter-state="${meter.meterState}">${state} · Cap ${amount(meter.maxAirPerTick)} air per tick</p>
      <button type="button" data-action="meter-air" data-simulation-action="life_support.meter_air"
        data-site="${esc(siteId)}" data-x="${t.x}" data-y="${t.y}" data-z="${z}" data-enabled="${!meter.meteredAir}"
        data-recycle-focus="meter" ${controlled ? 'disabled ' : ''}aria-pressed="${meter.meteredAir}">Meter breathing mix · ${meter.meteredAir ? 'On' : 'Off'}</button>
      <p class="crew-hint">${controlled ? 'Controlled by the airlock.' : 'At full condition, metering caps fresh mix at 0.1 per tick if the room is breathable after recycling. Unsafe air restores the normal cap. Pressure and stock still limit use. Recycle only suspends metering.'}</p>` : ''}
      <button type="button" data-action="recycle-only" data-simulation-action="life_support.recycle_only"
        data-site="${esc(siteId)}" data-x="${t.x}" data-y="${t.y}" data-z="${z}" data-enabled="${!active}"
        data-recycle-focus="toggle" aria-pressed="${active}">Recycle only · ${active ? 'On' : 'Off'}</button>
      <p class="crew-hint">In recycle-only mode this scrubber stops requesting and using packaged breathing mix. Stored mix stays here. Accepted deliveries can finish.</p>
      <p class="crew-hint">When running, it still uses power to recycle CO₂ and filter smoke. Provide another source for leaks and suit refills. Falling pressure won’t switch refills back on.</p>
    </details>` : ''}
    ${supplyLinks}`;
}

export function storageDetails(t, s = null, siteId = null, linksDraft = null, conditionsDraft = null, itemFilterDraft = null, foodFilterDraft = null, holdsDraft = null, reclamationDraft = null, powerReserveDraft = null, depotReserveDraft = null) {
  const temp = s ? temperatureAt(s.sites[siteId],t.x,t.y,t.z) : 20;
  if (t.building === 'stockpile') {
    const usage = s ? depotUsage(s, siteId, t) : { used: quantity(t.stock), reserved: 0, incoming: 0 };
    return `<hr><div class="eyebrow">DEPOT STORAGE</div><p>${esc(physicalInventoryText(t.stock))}</p>${oreDetails(t.stock, 'Depot ore')}${foodDetails(t.stock, temp)}${itemsDetails(t.stock,null,s?{state:s,site:siteId,tile:t,source:'stock'}:null)}
      <dl><dt>Occupied</dt><dd>${Number(usage.used.toFixed(2))} / ${DEPOT_CAPACITY} units</dd><dt>Reserved for jobs</dt><dd>${Number(usage.reserved.toFixed(2))}</dd><dt>On the way</dt><dd>${Number(usage.incoming.toFixed(2))}</dd></dl>
      <div class="eyebrow">ACCEPTED RESOURCES</div><div class="storage-filters">${RESOURCES.map(r => `<button data-action="depot-filter" data-resource="${r}" aria-pressed="${t.storage.accepted.includes(r)}" class="${t.storage.accepted.includes(r) ? 'active' : ''}">${r === 'air' ? 'Breathing mix' : r}</button>`).join('')}</div>
      <p class="crew-hint">Room purpose can further restrict deliveries. Rejected stock stays usable until hauled to another accepting depot. Full depots leave excess cargo on the ground. Reserved supplies occupy space until collected.</p>
      ${depotLimitsDetails(t, s, siteId)}
      ${depotOreFilterDetails(t, siteId)}
      ${depotItemFilterDetails(t, siteId, itemFilterDraft)}
      ${depotFoodFilterDetails(t, siteId, foodFilterDraft)}
      ${depotHoldDetails(t, siteId, holdsDraft)}
      ${depotReserveDetails(t, siteId, depotReserveDraft)}
      <div class="eyebrow">HAULING PRIORITY</div><div class="job-priority">${[[1, 'Low'], [3, 'Normal'], [5, 'Urgent']].map(([n, label]) => `<button data-action="depot-priority" data-priority="${n}" aria-pressed="${t.storage.priority === n}" class="${t.storage.priority === n ? 'active' : ''}">${label}</button>`).join('')}</div>
      <p class="crew-hint">Haulers prefer urgent destinations and restock higher-priority depots from lower-priority ones. Life-support deliveries are urgent; other machine deliveries follow their production priority. The resource bar counts available depot stock.</p>`;
  }
  const recipe = recipeFor(t), m = t.machine;
  if (!recipe || !m) return '';
  const supplyLinks = s && siteId ? productionLinksDetails(s, siteId, t.x, t.y, t.z ?? 0, linksDraft) : '';
  if (recipe.automatic) return supplyLinks;
  if (recipe.lifeSupport) return scrubberDetails(t, s?.sites[siteId], supplyLinks);
  const startConditions = s && siteId ? productionConditionsDetails(s, siteId, t.x, t.y, t.z ?? 0, conditionsDraft) : '';
  if (s && siteId) powerReserveDraft ??= createProductionPowerReserveDrafts().current(s, siteId, t.x, t.y, t.z ?? 0);
  const powerOptions = productionPowerOptions(s, siteId, t, powerReserveDraft);
  const powerReserve = s && siteId ? productionPowerReserveDetails(s, siteId, t.x, t.y, t.z ?? 0, powerReserveDraft) : '';
  const job = s?.jobs.find(j => j.kind === 'operate' && j.site === siteId && j.x === t.x && j.y === t.y && (j.z ?? 0) === (t.z ?? 0));
  const operator = s?.crew.find(c => c.id === job?.worker), o = m.order, selectedRecipe = recipeFor(t,'selected');
  const stockOrders = !selectedRecipe.repair && !selectedRecipe.reclaim, constructionOrders = constructionProductionSupported(t);
  const flightOrders = dispatchSupported(siteId, t), automaticLimit = automaticOrder(o.mode);
  const waterOrders = workshopWaterSupported(t), airOrders = lifeSupportSupplySupported(t), depotOrders = depotSupplySupported(t);
  const eligibility = s && siteId && (t.building === 'iceProcessor' || (waterOrders && waterOrder(o.mode)) ||
    (airOrders && o.mode === 'air') || (depotOrders && o.mode === 'depotSupply'))
    ? productionEligibility(s, s.sites[siteId], t) : null;
  const ice = eligibility?.iceProcessing;
  const refinery = t.building === 'refinery' ? refineryOre(m) : null;
  const millingRequirements = t.building === 'grainMill' ? [`Production ${selectedRecipe.minSkill}`, `${BUILDINGS[t.building].demand} kW power`, `breathable air at least ${selectedRecipe.air}%`, `${selectedRecipe.temperature[0]}–${selectedRecipe.temperature[1]} °C`] : null;
  return `<hr><div class="eyebrow">PRODUCTION</div><p>${esc(m.status)}</p>${recipeDetails(t,s,siteId)}${recipe.reclaim&&recipe.id!==selectedRecipe.id?reclamationDetails(recipe):''}<p data-production-yield>${esc(recipeInput(recipe))} → ${esc(recipeOutput(recipe))} · ${refinery?.work ?? `${recipe.duration} work`}</p>${s&&siteId?itemReclamationDetails(s,siteId,t,reclamationDraft):''}
    <dl><dt>Operator</dt><dd>${operator ? esc(operator.name) : "Unassigned"}</dd><dt>Completed batches</dt><dd>${m.completed}</dd>${o.mode === "batches" ? `<dt>Batches remaining</dt><dd>${o.remaining}</dd>` : ""}<dt>Input buffer</dt><dd>${esc(physicalInventoryText(m.input))}</dd><dt>Active batch</dt><dd>${esc(physicalInventoryText(m.batch))}</dd><dt>${refinery?.scaled ? 'Normalized progress' : 'Progress'}</dt><dd>${m.progress.toFixed(1)} / ${recipe.duration} ${refinery?.scaled ? 'points' : 'work'}</dd>${ice ? `<dt>Heat still needed to melt ice</dt><dd>${number(ice.heatRemaining)} kJ</dd>` : ''}<dt>Output (${quantity(m.output)} / ${OUTPUT_CAPACITY})</dt><dd>${esc(physicalInventoryText(m.output))}</dd></dl>
    ${refinery?.details ?? ''}
    ${t.building==='galley'?'<p class="crew-hint">Uses unprepared food only. Stock target counts prepared food; cooking preserves ingredient age. Quality benefits crew when eaten.</p>':''}
    ${millingRequirements?`<p class="crew-hint" data-production-requirements>Requires ${esc(millingRequirements.join(' · '))}.</p><p class="crew-hint" data-grain-milling>Uses ${esc(foodComposition(selectedRecipe.foodKinds))} as unprepared grain. Each ingredient lot keeps its amount and age; milling produces raw ${esc(foodKindName(selectedRecipe.outputKind))} without meal quality. Stock targets count only raw ${esc(foodKindName(selectedRecipe.outputKind))} and matching promised output on this site. Prepared meals and other food do not count. Workers must deliver real ingredients and haul out the flour.</p>`:''}
    ${m.legacyCrop ? '<p class="crew-hint">This crop was started before nutrient supplies were introduced. It finishes with its original water; the next crop needs fertilizer.</p>' : ''}
    ${foodDetails(m.input, temp, "Input food")}${foodDetails(m.batch, temp, "Batch ingredients")}${foodDetails(m.output, temp, "Output food")}${itemsDetails(m.input,'Input items')}${itemsDetails(m.batch,'Active batch items')}${itemsDetails(m.output,'Output items',s?{state:s,site:siteId,tile:t,source:'output'}:null)}
    <p class="crew-hint">Enable Production for operators and Hauling for deliveries. Skill and recovery affect throughput. Started batches keep their ingredients and work.</p>
    ${constructionProductionDetails(s,siteId,t)}
    ${eligibility?.workshopWater ? workshopSupplyDetails(s, t, eligibility.workshopWater) : ''}
    ${eligibility?.lifeSupportSupply ? workshopSupplyDetails(s, t, eligibility.lifeSupportSupply) : ''}
    ${eligibility?.depotSupply ? depotSupplyDetails(t, eligibility.depotSupply) : ''}
    ${s && flightOrders && o.mode === 'dispatch' ? dispatchDetails(s, t) : ''}
    <form class="production-form" data-production-form data-simulation-action="production.order">
      <label>Production order<select name="production-mode" aria-label="Production order">${[
        ['continuous', 'Continuous'], ['batches', 'Fixed batches'],
        ...(stockOrders ? [['stock', 'Stock target']] : []),
        ...(constructionOrders ? [['construction', 'Supply construction']] : []),
        ...(flightOrders ? [['dispatch', 'Supply flights']] : []),
        ...(waterOrders ? [['water', 'Supply workshops']] : []),
        ...(waterDispatchSupported(siteId, t) ? [['waterDispatch', 'Supply workshops and flights']] : []),
        ...(airOrders ? [['air', 'Supply life support']] : []),
        ...(depotOrders ? [['depotSupply', 'Refill a depot']] : [])
      ].map(([mode, name]) => `<option value="${mode}" ${o.mode === mode ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
      <label${automaticLimit?' hidden':''}>${waterOrders || airOrders ? `<span data-supply-limit>${supplyLimitLabel(o.mode)}</span>` : stockOrders?'Batch count / stock target':'Batch count'}<input name="production-limit"${waterOrders || airOrders ? '' : ` aria-label="${stockOrders?'Batch count or stock target':'Batch count'}"`} type="number"${automaticLimit?' disabled':' required'} min="0" max="1000" step="1" value="${o.limit}"></label>
      ${constructionOrders?'<p class="crew-hint">Supply construction makes missing materials for enabled local construction plans, including alloy needed by fabricators using this order.</p>':''}
      <p class="crew-hint">${selectedRecipe.reclaim?'Continuous permanently reclaims every matching supplied tool and ignores the amount. Fixed batches stop after their count; stock targets are unavailable. Source links and depot supply holds can restrict supplies.':selectedRecipe.repair?'Continuous repairs supplied worn tools and ignores the amount. Fixed batches stop after their count; stock targets are unavailable.':'Continuous ignores the amount. Stock targets count available products and promised output on this site.'} Existing batches finish when you change an order.</p><button type="submit">Apply order</button>
    </form><div class="job-priority" aria-label="Production priority">${[[1, 'Low'], [3, 'Normal'], [5, 'Urgent']].map(([n, label]) => `<button data-action="production-priority" data-priority="${n}" aria-pressed="${o.priority === n}" class="${o.priority === n ? 'active' : ''}" data-simulation-action="production.priority">${label}</button>`).join('')}</div><button data-action="machine" aria-pressed="${m.enabled}" data-simulation-action="production.enable">${m.enabled ? 'Pause production' : 'Resume production'}</button>${supplyLinks}${startConditions}${powerOptions}${powerReserve}`;
}
