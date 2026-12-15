import { RESOURCES, SHUTTLE_FITS } from './data.js';
import { discreteResource } from './item-lots.js';
import { contains, quantity } from './inventory.js';
import { routeDefinition } from './region.js';
import { shuttlePresence } from './outposts.js';
import { freightRequest, freightStatus } from './freight.js';
import { constructionSupplyPreview } from './construction.js';
import { priorityAirWork } from './industry.js';
import { constructionPlanStatus } from './construction-plans.js';
import { workPlacement } from './construction-placement.js';
import { crewPathToPosition } from './navigation.js';
import { horizontalNeighbors } from './spatial.js';
import { expeditionLaunchBlock, selectExpeditionCrew } from './expedition-readiness.js';
import { departureReadiness } from './preflight.js';
import { reachableSupplyCounts } from './supply-stock.js';
import { flightAirBudget } from './workshop-supplies.js';
import { emitEvent } from './telemetry.js';

const active = run => !!run && !['complete', 'interrupted', 'cancelled'].includes(run.phase);
const reject = (code, message) => ({ ok: false, code, message });
const sameCrew = (left, right) => Array.isArray(left) && left.length === right.length && left.every((id, i) => id === right[i]);
const sameItems = (left, right) => RESOURCES.every(resource => Math.abs((left?.[resource] || 0) - (right[resource] || 0)) < 1e-8);
const matchingTrip = (run, trip) => !!trip && trip.site === run.site && sameCrew(trip.crew, run.crewIds) && (!trip.returnCrew || sameCrew(trip.returnCrew, run.crewIds)) && !trip.onward;
const eventTrip = (run, details) => details.site === `site:${run.site}` && sameCrew(details.crewIds, run.crewIds) && (!details.returnCrewIds || sameCrew(details.returnCrewIds, run.crewIds));
const livingCrew = (s, run) => run.crewIds.every(id => s.crew.some(c => c.id === id && c.health > 0));
const context = run => ({ entity: run.id, site: `site:${run.site}`, crewIds: [...run.crewIds], items: { ...run.items },
  ...(run.buildWait ? { buildWait: run.buildWait } : {}),
  ...(run.returnFreight ? { returnFreight: structuredClone(run.returnFreight) } : {}),
  ...(run.returnReserve ? { returnReserve: { ...run.returnReserve } } : {}),
  ...(run.pickupTrip ? { pickupTrip: { ...run.pickupTrip } } : {}) });
const crewHome = (s, run) => livingCrew(s, run) && run.crewIds.every(id => s.crew.some(c => c.id === id && c.site === 'surface'));
const destinationProof = run => run.pickupTrip ? run.pickupTrip.arrivedAt !== null : run.deliveredAt !== null;
// Each freight stage has one native inventory owner and one exact manifest.
// This mapping also describes the persistence contract for active job custody.
function freightStage(run) {
  if (run.phase === 'loading') return { site: 'surface', kind: 'loadCargo', items: run.items };
  if (run.phase === 'unloading') return { site: run.site, kind: 'unloadCargo', items: run.items };
  if (run.phase === 'loading_return' && run.returnFreight) return { site: run.site, kind: 'loadCargo', items: run.returnFreight.items };
  if (run.phase === 'unloading_home' && run.returnFreight) return { site: 'surface', kind: 'unloadCargo', items: run.returnFreight.items };
  return null;
}
function validReturnManifest(items) {
  if (!items || typeof items !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(items))) return false;
  const keys = Reflect.ownKeys(items);
  return keys.length > 0 && keys.every(resource => {
    const property = Object.getOwnPropertyDescriptor(items, resource), amount = property?.value;
    return RESOURCES.includes(resource) && property.enumerable && Object.hasOwn(property, 'value') && Number.isFinite(amount) && amount > 0 && (!discreteResource(resource) || Number.isSafeInteger(amount));
  }) && Number.isFinite(quantity(items));
}
function validReturnReserve(items) {
  if (!items || typeof items !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(items))) return false;
  return Reflect.ownKeys(items).every(resource => {
    const property = Object.getOwnPropertyDescriptor(items, resource), amount = property?.value;
    return RESOURCES.includes(resource) && property.enumerable && Object.hasOwn(property, 'value') && Number.isFinite(amount) && amount >= 0 && (!discreteResource(resource) || Number.isSafeInteger(amount));
  }) && Number.isFinite(quantity(items));
}
function returnReserveBlock(s, run) {
  if (!run.returnReserve) return null;
  const stock = reachableSupplyCounts(s, run.site);
  return Object.entries(run.returnFreight.items).some(([resource, amount]) => stock[resource] - amount < (run.returnReserve[resource] || 0) - 1e-8)
    ? reject('return_reserve', 'Return loading would use supplies protected by the destination reserve.') : null;
}
// The status query uses the same route/hold/claim-aware source planner as native
// reservations. It never attempts an order or stores a transient blocker.
function pendingFreight(s, run) {
  if (run.phase === 'loading_return') { const blocked = returnReserveBlock(s, run); if (blocked) return blocked; }
  const expected = freightStage(run), request = freightRequest(s, expected.site, expected.kind, expected.items);
  if (!request.ok) return request;
  const target = { x: request.terminal.x, y: request.terminal.y, z: 0 };
  const placement = workPlacement(s, expected.site, target, expected.kind);
  if (!placement.ok) return { ...placement, code: placement.code || 'freight_work' };
  if (!s.crew.some(c => c.site === expected.site && c.health > 0 && crewPathToPosition(s, s.sites[expected.site], c, horizontalNeighbors(target)) !== null))
    return reject('freight_access', 'No crew can reach the freight terminal.');
  if (expected.kind === 'loadCargo' && !constructionSupplyPreview(s, expected.site, target.x, target.y, expected.items).ready)
    return reject('freight_stock', 'Not enough reachable return supplies in local depots, dock imports or loose piles.');
  return request;
}
// Only live work justifies staying. The estimate never claims a worker or stock.
function constructionWork(s, run, finishingJob) {
  const jobs = s.jobs.filter(j => j.site === run.site && j.kind === 'build').map(j => j.id);
  const plans = (s.constructionPlans?.plans || []).filter(p => p.site === run.site && p.enabled &&
    constructionPlanStatus(s, p).state === 'ready').map(p => p.id);
  const airHaul=priorityAirWork(s,s.sites[run.site],{crewIds:run.crewIds,finishingJob});
  return { jobs, plans, ...(airHaul ? {airHaul} : {}) };
}
function afterFreight(s, run, finishingJob) {
  if (!run.buildWait || s.mission?.phase !== 'working') return 'returning';
  const { jobs, plans, airHaul } = constructionWork(s, run, finishingJob);
  return jobs.length || plans.length || airHaul ? 'building' : 'returning';
}
function constructionStop(s, run, finishingJob) {
  const deadline = run.updatedAt + run.buildWait;
  return { deadline, remaining: Math.max(0, deadline - s.tick), ...constructionWork(s, run, finishingJob) };
}

function stage(s, next, event = 'supply.stage_changed', reason = null, stopReason = null, finishingJob = undefined) {
  const run = s.supplyRun, previous = run.phase;
  const start = run.updatedAt;
  run.phase = next; run.reason = reason; run.updatedAt = s.tick;
  emitEvent(s, event, { ...context(run), previous, next, reason, job: run.jobId, tick: s.tick });
  if (next === 'building') emitEvent(s, 'supply.construction.started', {
    ...context(run), ...constructionStop(s, run, finishingJob), tick:s.tick,
  });
  if (previous === 'building') emitEvent(s, 'supply.construction.ended', {
    ...context(run), startedAt:start, deadline:start + run.buildWait,
    tick:s.tick, reason:stopReason || reason, next,
  });
}

// The record describes one order. Inventories and travel remain native owners.
export function startSupplyRun(s, site, crewIds, items, ops, returnItems = undefined, returnReserve = undefined, buildWait = 0) {
  if (!Number.isInteger(buildWait) || buildWait < 0 || buildWait > 240)
    return reject('invalid_build_wait', 'Choose a construction stop from 0 to 240 whole ticks.');
  if (active(s.supplyRun)) return reject('supply_busy', 'Finish or cancel the current supply run.');
  if (typeof site !== 'string' || site === 'surface' || !Object.hasOwn(s.sites, site) || !routeDefinition(s, site)?.fuel)
    return reject('invalid_destination', 'Choose a known remote destination with an existing dock.');
  const terminal = shuttlePresence(s, site).terminal;
  if (!terminal || terminal.condition <= 0) return reject('terminal_unavailable', 'The destination needs an existing usable dock.');
  if (!Array.isArray(crewIds)) return reject('invalid_crew_selection', 'Select the crew for this supply run.');
  const crew = selectExpeditionCrew(s, crewIds, site);
  if (!crew.ok) return crew;
  const pickup = !!items && typeof items === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(items)) && Reflect.ownKeys(items).length === 0;
  if (pickup ? returnItems === undefined : !items || typeof items !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(items)) ||
      !Object.keys(items).length || !Object.entries(items).every(([resource, amount]) => RESOURCES.includes(resource) && Number.isFinite(amount) && amount > 0 && (!discreteResource(resource) || Number.isSafeInteger(amount))) || !Number.isFinite(quantity(items)))
    return reject('invalid_freight', 'Choose positive quantities of known resources.');
  if (returnItems !== undefined) {
    if (!validReturnManifest(returnItems)) return reject('invalid_freight', 'Choose positive return quantities of known resources.');
    if (quantity(returnItems) > SHUTTLE_FITS[s.shuttle.fit].capacity + 1e-8) return reject('freight_capacity', 'The requested return freight exceeds the shuttle hold.');
  }
  if (returnReserve !== undefined && (returnItems === undefined || !validReturnReserve(returnReserve)))
    return reject('invalid_return_reserve', 'Choose nonnegative known-resource reserves together with return freight.');
  const blocked = expeditionLaunchBlock(s, site);
  if (blocked) return reject(blocked.code, blocked.message);
  let jobId = null;
  if (pickup) {
    const freight = freightStatus(s, 'surface');
    if (freight.blocked) return reject(freight.blocked === 'freight_pending' ? 'freight_pending' : 'freight_unavailable', freight.blocked === 'freight_pending' ? 'Finish or cancel the existing freight order.' : 'Pickup departures need the idle shuttle at a usable home terminal.');
  } else {
    const request = freightRequest(s, 'surface', 'loadCargo', items);
    if (!request.ok) return request;
    // Native reservation is the final admission check. A rejection leaves the
    // previous outcome, IDs, inventories and crew untouched.
    const result = ops.loadFreight(s, items);
    if (!result.ok) return result;
    jobId = result.job.id;
  }
  const phase = pickup ? 'preparing' : 'loading';
  s.supplyRun = { id: `supply-${s.nextId++}`, site, crewIds: [...crewIds], items: { ...items }, phase,
    createdAt: s.tick, updatedAt: s.tick, jobId, loadedAt: null, deliveredAt: null, returnedAt: null, reason: null };
  if (returnItems !== undefined) s.supplyRun.returnFreight = { items: { ...returnItems }, loadedAt: null, deliveredAt: null };
  if (returnReserve !== undefined) s.supplyRun.returnReserve = { ...returnReserve };
  if (pickup) s.supplyRun.pickupTrip = { arrivedAt: null };
  if (buildWait) s.supplyRun.buildWait = buildWait;
  emitEvent(s, 'supply.started', { ...context(s.supplyRun), previous: null, next: phase, job: jobId, tick: s.tick });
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
    const expected = freightStage(run), kind = id === 'freight.loaded' ? 'loadCargo' : 'unloadCargo';
    if (!expected || kind !== expected.kind || details.site !== `site:${expected.site}` || !sameItems(details.cargo, expected.items)) {
      interruptSupplyRun(s, 'freight_short'); return;
    }
    if (s.jobs.find(job => job.id === run.jobId)?.foodSpoiled > 0) { interruptSupplyRun(s, 'freight_spoiled'); return; }
    if (run.phase === 'unloading_home' && (!crewHome(s, run) || s.mission || s.departure)) { interruptSupplyRun(s, 'crew_unavailable'); return; }
    run.jobId = null;
    if (run.phase === 'loading') { run.loadedAt = s.tick; stage(s, 'preparing'); }
    else if (run.phase === 'unloading') { run.deliveredAt = s.tick; stage(s, run.returnFreight ? 'loading_return' : afterFreight(s, run, details.entity), 'supply.delivered', null, null, details.entity); }
    else if (run.phase === 'loading_return') { run.returnFreight.loadedAt = s.tick; stage(s, afterFreight(s, run, details.entity), 'supply.return_loaded', null, null, details.entity); }
    else { run.returnFreight.deliveredAt = s.tick; stage(s, 'complete', 'supply.completed'); }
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
    else if (run.pickupTrip) { run.pickupTrip.arrivedAt = s.tick; stage(s, 'loading_return', 'supply.pickup_arrived'); }
    else stage(s, 'unloading');
    return;
  }
  if (id === 'expedition.recalled') {
    if (!eventTrip(run, details)) interruptSupplyRun(s, 'unexpected_trip');
    else if (!destinationProof(run) || run.returnFreight?.loadedAt === null) interruptSupplyRun(s, details.reason === 'safety_margin' ? 'safety_recall' : 'manual_override');
    else if (run.phase === 'building') stage(s, 'returning', 'supply.stage_changed', null, details.reason);
    return;
  }
  if (id === 'expedition.returned') {
    if (run.phase !== 'returning' || !destinationProof(run) || run.returnFreight?.loadedAt === null || !eventTrip(run, details)) { interruptSupplyRun(s, 'unexpected_trip'); return; }
    if (!livingCrew(s, run) || !run.crewIds.every(id => details.returned?.includes(id) && s.crew.some(c => c.id === id && c.site === 'surface'))) {
      interruptSupplyRun(s, 'crew_unavailable'); return;
    }
    run.returnedAt = s.tick;
    if (run.returnFreight && !contains(s.shuttle.freight, run.returnFreight.items)) { interruptSupplyRun(s, 'freight_short'); return; }
    stage(s, run.returnFreight ? 'unloading_home' : 'complete', run.returnFreight ? 'supply.stage_changed' : 'supply.completed'); return;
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
    const expected = freightStage(run);
    if (!expected || job.site !== expected.site || job.kind !== expected.kind || !sameItems(job.cost, expected.items)) { interruptSupplyRun(s, 'freight_changed'); return; }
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
  // A real home arrival has already cleared the mission. Its final physical
  // unload must be handled before the remote stages require a mission owner.
  if (run.phase === 'unloading_home') {
    if (s.mission || s.departure) { interruptSupplyRun(s, 'unexpected_trip'); return; }
    if (!crewHome(s, run)) { interruptSupplyRun(s, 'crew_unavailable'); return; }
    if (run.jobId !== null) return;
    if (!contains(s.shuttle.freight, run.returnFreight.items)) { interruptSupplyRun(s, 'freight_short'); return; }
    if (!shuttlePresence(s, 'surface').usable) { interruptSupplyRun(s, 'terminal_unavailable'); return; }
    const result = ops.unloadFreight(s, 'surface', { ...run.returnFreight.items });
    if (result.ok) { run.jobId = result.job.id; run.updatedAt = s.tick; }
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
  if (run.phase === 'building') {
    if (s.mission.phase !== 'working') { interruptSupplyRun(s, 'unexpected_trip'); return; }
    if (run.returnFreight && !contains(s.shuttle.freight, run.returnFreight.items)) { interruptSupplyRun(s, 'freight_short'); return; }
    const stop = constructionStop(s, run);
    const work = stop.jobs.length || stop.plans.length || stop.airHaul;
    if (work && stop.remaining > 0) return;
    stage(s, 'returning', 'supply.stage_changed', null, work ? 'deadline' : 'work_clear');
  }
  if (run.phase === 'returning') {
    if (run.returnFreight && !contains(s.shuttle.freight, run.returnFreight.items)) { interruptSupplyRun(s, 'freight_short'); return; }
    if (s.mission.phase === 'working') ops.recall(s);
    else if (!['boarding', 'returning'].includes(s.mission.phase)) interruptSupplyRun(s, 'unexpected_trip');
    return;
  }
  if (run.phase === 'loading_return') {
    if (s.mission.phase !== 'working') { interruptSupplyRun(s, 'unexpected_trip'); return; }
    if (run.jobId !== null) return;
    if (!shuttlePresence(s, run.site).usable) { interruptSupplyRun(s, 'terminal_unavailable'); return; }
    if (returnReserveBlock(s, run)) return;
    const result = ops.loadFreight(s, { ...run.returnFreight.items }, run.site);
    if (result.ok) { run.jobId = result.job.id; run.updatedAt = s.tick; }
  }
}

export function supplyRunStatus(s, { includeAir = true } = {}) {
  const run = s.supplyRun;
  if (!run) return null;
  const status = { ...structuredClone(run), active: active(run), blocked: null, message: '' };
  if (!status.active) {
    status.blocked = run.reason;
    status.message = run.phase === 'complete' ? run.pickupTrip ? 'Pickup freight unloaded at home and selected crew returned.' : run.returnFreight ? 'Supplies delivered, selected crew returned and return freight unloaded at home.' : 'Supplies delivered and selected crew returned home.' : run.phase === 'cancelled' ? 'Automation stopped. Existing freight work and travel remain available for manual control.' : `Supply run interrupted: ${(run.reason || 'unknown').replaceAll('_', ' ')}.`;
    return status;
  }
  if (includeAir) {
    const budget = flightAirBudget(s);
    if (budget) status.airBudget = budget;
  }
  const job = s.jobs.find(job => job.id === run.jobId);
  if (job) {
    status.blocked = job.blockedReason ? 'freight_work' : null;
    status.message = job.blockedReason || ({ loading: 'Workers are loading the selected supplies.', unloading: 'Workers are delivering supplies into the destination dock.', loading_return: 'Workers are loading the requested return supplies.', unloading_home: 'Workers are unloading the return freight at home.' }[run.phase]);
  } else if (run.phase === 'preparing') {
    if (s.departure) {
      const ready = departureReadiness(s); status.blocked = ready.blocked; status.message = ready.reason;
    } else {
      const blocked = expeditionLaunchBlock(s, run.site), selection = selectExpeditionCrew(s, run.crewIds, run.site);
      status.blocked = blocked?.code || (!selection.ok ? selection.code : null);
      status.message = blocked?.message || (!selection.ok ? selection.message : run.pickupTrip ? 'Preparing departure to collect remote supplies.' : 'Freight loaded; preparing the supplied departure.');
    }
  } else if (run.phase === 'outbound') status.message = 'Shuttle traveling to the destination.';
  else if (run.phase === 'unloading') {
    const presence = shuttlePresence(s, run.site);
    status.blocked = presence.blocked;
    status.message = presence.usable ? 'Arrived; waiting to start dock unloading.' : 'Destination freight terminal unavailable.';
  } else if (run.phase === 'loading_return' || run.phase === 'unloading_home') {
    const request = pendingFreight(s, run);
    status.blocked = request.ok ? null : request.code;
    status.message = request.ok ? run.phase === 'loading_return' ? run.pickupTrip ? 'Arrived for pickup; waiting to load the requested supplies.' : 'Supplies delivered; waiting to start return loading.' : 'Crew returned; waiting to unload the return freight at home.' : request.message;
  } else if (run.phase === 'building') {
    status.constructionStop = constructionStop(s, run);
    status.message = status.constructionStop.airHaul ?
      'Crew can deliver priority air until work clears or the stop ends.' :
      'Freight work finished. The crew can build until work clears or the stop ends.';
  } else if (run.phase === 'returning') {
    status.blocked = s.mission?.phase === 'boarding' ? 'return_boarding' : null;
    status.message = s.mission?.phase === 'returning' ? run.returnFreight ? 'Return freight loaded; shuttle returning home.' : 'Supplies delivered; shuttle returning home.' : run.returnFreight ? 'Return freight loaded; waiting for crew to board for home.' : 'Supplies delivered; waiting for crew to board for home.';
  } else status.message = 'Waiting for freight work.';
  return status;
}
