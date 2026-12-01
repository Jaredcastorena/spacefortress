import { RESOURCES } from './data.js';
import { discreteResource } from './item-lots.js';
import { contains, quantity } from './inventory.js';
import { routeDefinition } from './region.js';
import { shuttlePresence } from './outposts.js';
import { freightRequest } from './freight.js';
import { expeditionLaunchBlock, selectExpeditionCrew } from './expedition-readiness.js';
import { departureReadiness } from './preflight.js';
import { emitEvent } from './telemetry.js';

const active = run => !!run && !['complete', 'interrupted', 'cancelled'].includes(run.phase);
const reject = (code, message) => ({ ok: false, code, message });
const sameCrew = (left, right) => Array.isArray(left) && left.length === right.length && left.every((id, i) => id === right[i]);
const sameItems = (left, right) => RESOURCES.every(resource => Math.abs((left?.[resource] || 0) - (right[resource] || 0)) < 1e-8);
const matchingTrip = (run, trip) => !!trip && trip.site === run.site && sameCrew(trip.crew, run.crewIds) && (!trip.returnCrew || sameCrew(trip.returnCrew, run.crewIds)) && !trip.onward;
const eventTrip = (run, details) => details.site === `site:${run.site}` && sameCrew(details.crewIds, run.crewIds) && (!details.returnCrewIds || sameCrew(details.returnCrewIds, run.crewIds));
const livingCrew = (s, run) => run.crewIds.every(id => s.crew.some(c => c.id === id && c.health > 0));
const context = run => ({ entity: run.id, site: `site:${run.site}`, crewIds: [...run.crewIds], items: { ...run.items } });
function stage(s, next, event = 'supply.stage_changed', reason = null) {
  const run = s.supplyRun, previous = run.phase;
  run.phase = next; run.reason = reason; run.updatedAt = s.tick;
  emitEvent(s, event, { ...context(run), previous, next, reason, job: run.jobId, tick: s.tick });
}

// The record describes one order. Inventories and travel remain native owners.
export function startSupplyRun(s, site, crewIds, items, ops) {
  if (active(s.supplyRun)) return reject('supply_busy', 'Finish or cancel the current supply run.');
  if (typeof site !== 'string' || site === 'surface' || !Object.hasOwn(s.sites, site) || !routeDefinition(s, site)?.fuel)
    return reject('invalid_destination', 'Choose a known remote destination with an existing dock.');
  const terminal = shuttlePresence(s, site).terminal;
  if (!terminal || terminal.condition <= 0) return reject('terminal_unavailable', 'The destination needs an existing usable dock.');
  if (!Array.isArray(crewIds)) return reject('invalid_crew_selection', 'Select the crew for this supply run.');
  const crew = selectExpeditionCrew(s, crewIds, site);
  if (!crew.ok) return crew;
  if (!items || typeof items !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(items)) ||
      !Object.keys(items).length || !Object.entries(items).every(([resource, amount]) => RESOURCES.includes(resource) && Number.isFinite(amount) && amount > 0 && (!discreteResource(resource) || Number.isSafeInteger(amount))) || !Number.isFinite(quantity(items)))
    return reject('invalid_freight', 'Choose positive quantities of known resources.');
  const blocked = expeditionLaunchBlock(s, site);
  if (blocked) return reject(blocked.code, blocked.message);
  const request = freightRequest(s, 'surface', 'loadCargo', items);
  if (!request.ok) return request;
  // Native reservation is the final admission check. A rejection leaves the
  // previous outcome, IDs, inventories and crew untouched.
  const result = ops.loadFreight(s, items);
  if (!result.ok) return result;
  s.supplyRun = { id: `supply-${s.nextId++}`, site, crewIds: [...crewIds], items: { ...items }, phase: 'loading',
    createdAt: s.tick, updatedAt: s.tick, jobId: result.job.id, loadedAt: null, deliveredAt: null, returnedAt: null, reason: null };
  emitEvent(s, 'supply.started', { ...context(s.supplyRun), previous: null, next: 'loading', job: result.job.id, tick: s.tick });
  return { ok: true };
}

export function cancelSupplyRun(s) {
  if (!active(s.supplyRun)) return reject('supply_unavailable', 'There is no active supply run to cancel.');
  stage(s, 'cancelled', 'supply.cancelled', 'player');
  return { ok: true };
}

export function interruptSupplyRun(s, reason) {
  if (active(s.supplyRun)) stage(s, 'interrupted', 'supply.interrupted', reason);
}

// Called by the unconditional semantic-event funnel, independently of recording.
// Proof is taken at actual custody/arrival transitions, never inferred from a
// vanished job, an empty hold, a stock delta, or an absent mission.
export function supplyRunEvent(s, id, details = {}) {
  const run = s.supplyRun;
  if (!active(run) || id.startsWith('supply.')) return;
  if (id === 'freight.cancelled' && details.entity === run.jobId) {
    interruptSupplyRun(s, 'freight_cancelled'); return;
  }
  if ((id === 'freight.loaded' || id === 'freight.unloaded') && details.entity === run.jobId) {
    const loading = id === 'freight.loaded', expected = loading ? 'surface' : run.site;
    if (run.phase !== (loading ? 'loading' : 'unloading') || details.site !== `site:${expected}` || !sameItems(details.cargo, run.items)) {
      interruptSupplyRun(s, 'freight_short'); return;
    }
    if (s.jobs.find(job => job.id === run.jobId)?.foodSpoiled > 0) { interruptSupplyRun(s, 'freight_spoiled'); return; }
    run.jobId = null;
    if (loading) { run.loadedAt = s.tick; stage(s, 'preparing'); }
    else { run.deliveredAt = s.tick; stage(s, 'returning', 'supply.delivered'); }
    return;
  }
  if (id === 'expedition.preparation.cancelled' && run.phase === 'preparing') {
    interruptSupplyRun(s, details.reason === 'player' ? 'manual_override' : 'departure_cancelled'); return;
  }
  if (id === 'expedition.preparation.started') {
    if (run.phase !== 'preparing' || !eventTrip(run, details)) interruptSupplyRun(s, 'unexpected_trip');
    return;
  }
  if (id === 'expedition.departed') {
    if (run.phase !== 'preparing' || !eventTrip(run, details)) interruptSupplyRun(s, 'unexpected_trip');
    else stage(s, 'outbound');
    return;
  }
  if (id === 'expedition.arrived') {
    if (run.phase !== 'outbound' || !eventTrip(run, details)) interruptSupplyRun(s, 'unexpected_trip');
    else stage(s, 'unloading');
    return;
  }
  if (id === 'expedition.recalled') {
    if (!eventTrip(run, details)) interruptSupplyRun(s, 'unexpected_trip');
    else if (run.deliveredAt === null) interruptSupplyRun(s, details.reason === 'safety_margin' ? 'safety_recall' : 'manual_override');
    return;
  }
  if (id === 'expedition.returned') {
    if (run.phase !== 'returning' || run.deliveredAt === null || !eventTrip(run, details)) { interruptSupplyRun(s, 'unexpected_trip'); return; }
    if (!livingCrew(s, run) || !run.crewIds.every(id => details.returned?.includes(id) && s.crew.some(c => c.id === id && c.site === 'surface'))) {
      interruptSupplyRun(s, 'crew_unavailable'); return;
    }
    run.returnedAt = s.tick;
    stage(s, 'complete', 'supply.completed'); return;
  }
  if (id.startsWith('expedition.onward.') || id === 'expedition.return_manifest.changed' || id === 'expedition.resumed') interruptSupplyRun(s, 'manual_override');
}

export function updateSupplyRun(s, ops) {
  const run = s.supplyRun;
  if (!active(run)) return;
  if (!livingCrew(s, run)) { interruptSupplyRun(s, 'crew_unavailable'); return; }
  if (s.mission && !matchingTrip(run, s.mission) || s.departure && !matchingTrip(run, s.departure)) { interruptSupplyRun(s, 'unexpected_trip'); return; }
  if (run.jobId !== null) {
    const job = s.jobs.find(job => job.id === run.jobId);
    if (!job) { interruptSupplyRun(s, 'freight_missing'); return; }
    if (job.foodSpoiled > 0) { interruptSupplyRun(s, 'freight_spoiled'); return; }
    if (job.site !== (run.phase === 'loading' ? 'surface' : run.site) || job.kind !== (run.phase === 'loading' ? 'loadCargo' : 'unloadCargo') || !sameItems(job.cost, run.items)) { interruptSupplyRun(s, 'freight_changed'); return; }
  }
  if (run.phase === 'loading') {
    if (s.mission || s.departure) interruptSupplyRun(s, 'unexpected_trip');
    return;
  }
  if (run.phase === 'preparing') {
    if (!contains(s.shuttle.freight, run.items)) { interruptSupplyRun(s, 'freight_short'); return; }
    if (s.mission) { interruptSupplyRun(s, 'unexpected_trip'); return; }
    if (!s.departure) ops.launch(s, run.site, [...run.crewIds]);
    return;
  }
  if (!s.mission) { interruptSupplyRun(s, 'mission_missing'); return; }
  if (run.phase === 'outbound') {
    if (s.mission.phase !== 'outbound') interruptSupplyRun(s, 'unexpected_trip');
    else if (!contains(s.shuttle.freight, run.items)) interruptSupplyRun(s, 'freight_short');
    return;
  }
  if (run.phase === 'unloading') {
    if (s.mission.phase !== 'working') { interruptSupplyRun(s, 'unexpected_trip'); return; }
    if (run.jobId !== null) return;
    if (!contains(s.shuttle.freight, run.items)) { interruptSupplyRun(s, 'freight_short'); return; }
    if (!shuttlePresence(s, run.site).usable) { interruptSupplyRun(s, 'terminal_unavailable'); return; }
    const result = ops.unloadFreight(s, run.site, { ...run.items });
    if (result.ok) { run.jobId = result.job.id; run.updatedAt = s.tick; }
    return;
  }
  if (run.phase === 'returning') {
    if (s.mission.phase === 'working') ops.recall(s);
    else if (!['boarding', 'returning'].includes(s.mission.phase)) interruptSupplyRun(s, 'unexpected_trip');
  }
}

export function supplyRunStatus(s) {
  const run = s.supplyRun;
  if (!run) return null;
  const status = { ...structuredClone(run), active: active(run), blocked: null, message: '' };
  if (!status.active) {
    status.blocked = run.reason;
    status.message = run.phase === 'complete' ? 'Supplies delivered and selected crew returned home.' : run.phase === 'cancelled' ? 'Automation stopped. Existing freight work and travel remain available for manual control.' : `Supply run interrupted: ${(run.reason || 'unknown').replaceAll('_', ' ')}.`;
    return status;
  }
  const job = s.jobs.find(job => job.id === run.jobId);
  if (job) {
    status.blocked = job.blockedReason ? 'freight_work' : null;
    status.message = job.blockedReason || (run.phase === 'loading' ? 'Workers are loading the selected supplies.' : 'Workers are delivering supplies into the destination dock.');
  } else if (run.phase === 'preparing') {
    if (s.departure) {
      const ready = departureReadiness(s); status.blocked = ready.blocked; status.message = ready.reason;
    } else {
      const blocked = expeditionLaunchBlock(s, run.site), selection = selectExpeditionCrew(s, run.crewIds, run.site);
      status.blocked = blocked?.code || (!selection.ok ? selection.code : null);
      status.message = blocked?.message || (!selection.ok ? selection.message : 'Freight loaded; preparing the supplied departure.');
    }
  } else if (run.phase === 'outbound') status.message = 'Shuttle traveling to the destination.';
  else if (run.phase === 'unloading') {
    const presence = shuttlePresence(s, run.site);
    status.blocked = presence.blocked;
    status.message = presence.usable ? 'Arrived; waiting to start dock unloading.' : 'Destination freight terminal unavailable.';
  } else if (run.phase === 'returning') {
    status.blocked = s.mission?.phase === 'boarding' ? 'return_boarding' : null;
    status.message = s.mission?.phase === 'returning' ? 'Supplies delivered; shuttle returning home.' : 'Supplies delivered; waiting for crew to board for home.';
  } else status.message = 'Waiting for freight work.';
  return status;
}
