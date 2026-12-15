import { RESOURCES } from './data.js';
import { discreteResource } from './item-lots.js';
import { quantity } from './inventory.js';
import { routeDefinition } from './region.js';
import { expeditionCrewCountAllowed, expeditionCrewStatus } from './expedition-readiness.js';
import { shuttlePresence } from './outposts.js';
import { isFreightJob } from './freight.js';
import { supplyRunStatus } from './supply-runs.js';
import { supplyPolicyPreview } from './supply-stock.js';
import { emitEvent } from './telemetry.js';

const terminal = run => !run || ['complete', 'interrupted', 'cancelled'].includes(run.phase);
const reject = (code, message) => ({ ok: false, code, message });
const orders = s => s.supplyPolicies?.orders || [];
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const counts = (value, positive, allowEmpty = false) => record(value) && (!positive || allowEmpty || Reflect.ownKeys(value).length > 0) &&
  Reflect.ownKeys(value).every(key => RESOURCES.includes(key) && Number.isFinite(value[key]) && (positive ? value[key] > 0 : value[key] >= 0) && (!discreteResource(key) || Number.isSafeInteger(value[key]))) && Number.isFinite(Object.values(value).reduce((sum, n) => sum + n, 0));
const exact = (value, fields) => record(value) && Reflect.ownKeys(value).length === fields.length && fields.every(key => {
  const property = Object.getOwnPropertyDescriptor(value, key); return property?.enumerable && Object.hasOwn(property, 'value');
});
const returnCounts = (value, positive) => record(value) && (!positive || Reflect.ownKeys(value).length > 0) && Reflect.ownKeys(value).every(key => {
  const property = Object.getOwnPropertyDescriptor(value, key), amount = property?.value;
  return RESOURCES.includes(key) && property.enumerable && Object.hasOwn(property, 'value') && Number.isFinite(amount) && (positive ? amount > 0 : amount >= 0) && (!discreteResource(key) || Number.isSafeInteger(amount));
}) && Number.isFinite(Object.values(value).reduce((sum, n) => sum + n, 0));
export const supplyDispatchBusy = s => !terminal(s.supplyRun) || !!s.mission || !!s.departure || s.jobs.some(isFreightJob);
const context = order => ({ entity: order.id, site: `site:${order.site}` });

// While a selected hauler finishes a delivery the original cadence stays
// intact. No crew, parcels or shuttle capacity are held by this window.
const haulDeadline = order => order.updatedAt + order.haulWait;
const hasCargo = (s,order) => order.crewIds.some(id => s.crew.find(c => c.id === id)?.carry);
function waitingOnHaulers(s,order) {
  const statuses = order.crewIds.map(id => expeditionCrewStatus(s.crew.find(c => c.id === id),{s}));
  return statuses.some(c => c.blocked === 'carrying') &&
    statuses.every(c => c.eligible || c.blocked === 'carrying');
}

function closeHaulWait(s,order,reason) {
  if (!order.haulPending) return;
  const deadline = haulDeadline(order);
  delete order.haulPending;
  order.updatedAt = s.tick;
  emitEvent(s,'supply.policy.haul_wait.ended',{...context(order),reason,deadline,
    crewIds:[...order.crewIds],nextTick:order.nextTick,tick:s.tick});
}

// Configuration holds targets only. Freight jobs, travel and inventories keep
// their existing owners; editing a policy never edits an already-started run.
export function configureSupplyPolicy(s, site, crewIds, targets, homeReserve, interval, enabled, includeConstruction = false, returnPlan = undefined, haulWait = 0, prepareNext = false, maintainReserve = false, buildWait = 0, protectServiceReserve = false) {
  if (typeof protectServiceReserve !== 'boolean')
    return reject('invalid_service_reserve', 'Choose whether flight costs must leave home reserves intact at booking.');
  if (!Number.isInteger(buildWait) || buildWait < 0 || buildWait > 240)
    return reject('invalid_build_wait', 'Choose a construction stop from 0 to 240 whole ticks.');
  if (typeof maintainReserve !== 'boolean')
    return reject('invalid_maintain_reserve', 'Choose whether home workshops should replenish reserves.');
  if (typeof prepareNext !== 'boolean')
    return reject('invalid_prepare_next', 'Choose whether to prepare the next outbound shipment while away.');
  if (typeof includeConstruction !== 'boolean') return reject('invalid_supply_construction', 'Choose whether to include planned construction in this supply order.');
  if (typeof site !== 'string' || site === 'surface' || !Object.hasOwn(s.sites, site) || !routeDefinition(s, site)?.fuel)
    return reject('invalid_destination', 'Choose a known remote destination with an existing dock.');
  const dock = shuttlePresence(s, site).terminal;
  if (!dock || dock.condition <= 0) return reject('terminal_unavailable', 'The destination needs an existing usable dock.');
  if (!Array.isArray(crewIds) || Reflect.ownKeys(crewIds).length !== crewIds.length + 1 || !expeditionCrewCountAllowed(s, site, crewIds.length) || new Set(crewIds).size !== crewIds.length || !Array.from(crewIds).every(id => typeof id === 'string' && s.crew.some(c => c.id === id)))
    return reject('invalid_crew_selection', 'Choose distinct known crew members for this destination.');
  if (returnPlan !== undefined && (!exact(returnPlan, ['targets', 'reserve']) || !returnCounts(returnPlan.targets, true) || !returnCounts(returnPlan.reserve, false)))
    return reject('invalid_supply_returns', 'Choose positive home targets and nonnegative remote reserves for return supplies.');
  if (!counts(targets, true, includeConstruction || returnPlan !== undefined) || !counts(homeReserve, false)) return reject('invalid_supply_targets', 'Choose positive resource targets and nonnegative home reserves.');
  if (!Number.isSafeInteger(interval) || interval < 1 || interval > 86400 || typeof enabled !== 'boolean')
    return reject('invalid_supply_schedule', 'Choose an interval from 1 to 86400 ticks and whether the order is enabled.');
  if (!Number.isSafeInteger(haulWait) || haulWait < 0 || haulWait >= interval)
    return reject('invalid_haul_wait', 'Choose a whole number of ticks from zero to one less than the check interval.');
  const existing = orders(s).find(order => order.site === site), previous = existing ? structuredClone(existing) : null;
  const order = existing || { id: `supply-policy-${s.nextId++}`, site, runId: null, lastRun: null, completed: 0, createdAt: s.tick };
  closeHaulWait(s,order,'edited');
  if (haulWait) order.haulWait = haulWait; else delete order.haulWait;
  if (prepareNext) order.prepareNext = true; else delete order.prepareNext;
  if (buildWait) order.buildWait = buildWait; else delete order.buildWait;
  if (maintainReserve) order.maintainReserve = true; else delete order.maintainReserve;
  if (protectServiceReserve) order.protectServiceReserve = true; else delete order.protectServiceReserve;
  Object.assign(order, { crewIds: [...crewIds], targets: { ...targets }, homeReserve: { ...homeReserve }, interval, enabled, nextTick: s.tick, updatedAt: s.tick });
  if (includeConstruction) order.includeConstruction = true; else delete order.includeConstruction;
  if (returnPlan !== undefined) order.returnPlan = { targets: { ...returnPlan.targets }, reserve: { ...returnPlan.reserve } }; else delete order.returnPlan;
  if (!existing) { s.supplyPolicies ??= { schema: 1, orders: [] }; s.supplyPolicies.orders.push(order); }
  emitEvent(s, 'supply.policy.configured', { ...context(order), previous, next: structuredClone(order), tick: s.tick });
  return { ok: true, policy: order.id };
}

export function setSupplyPolicyEnabled(s, id, enabled) {
  const order = orders(s).find(order => order.id === id);
  if (!order) return reject('supply_policy_unavailable', 'Choose an existing standing supply order.');
  if (typeof enabled !== 'boolean') return reject('invalid_supply_schedule', 'Choose whether the order is enabled.');
  if (order.enabled === enabled) return { ok: true };
  const previous = order.enabled;
  closeHaulWait(s,order,'paused');
  order.enabled = enabled; order.updatedAt = s.tick;
  if (enabled) order.nextTick = s.tick;
  emitEvent(s, 'supply.policy.enabled', { ...context(order), previous, next: enabled, run: order.runId, tick: s.tick });
  return { ok: true };
}

export function removeSupplyPolicy(s, id) {
  const index = orders(s).findIndex(order => order.id === id);
  if (index < 0) return reject('supply_policy_unavailable', 'Choose an existing standing supply order.');
  const [order] = s.supplyPolicies.orders.splice(index, 1);
  const previous = structuredClone(order);
  closeHaulWait(s,order,'removed');
  emitEvent(s, 'supply.policy.removed', { ...context(order), previous, next: null, run: order.runId, tick: s.tick });
  return { ok: true };
}

function finish(s, order, run) {
  const previous = { runId: order.runId, enabled: order.enabled, completed: order.completed, nextTick: order.nextTick };
  order.lastRun = { id: order.runId, phase: run.phase, at: run.updatedAt, reason: run.reason, deliveredAt: run.deliveredAt, returnedAt: run.returnedAt };
  if (run.returnFreight) order.lastRun.returnOutcome = { pickupArrivedAt: run.pickupTrip?.arrivedAt ?? null, loadedAt: run.returnFreight.loadedAt, deliveredAt: run.returnFreight.deliveredAt };
  order.runId = null; order.updatedAt = s.tick; order.nextTick = s.tick + order.interval;
  if (run.phase === 'complete') order.completed++;
  else order.enabled = false;
  emitEvent(s, 'supply.policy.run_finished', { ...context(order), run: order.lastRun.id, outcome: structuredClone(order.lastRun), previous,
    next: { runId: null, enabled: order.enabled, completed: order.completed, nextTick: order.nextTick }, tick: s.tick });
}

// Only the actual terminal run event establishes completion. An unrelated or
// repeated event cannot finalize another policy or increment its count twice.
export function supplyPolicyEvent(s, id, details = {}) {
  if (id.startsWith('supply.policy.')) return;
  const phase = ({ 'supply.completed': 'complete', 'supply.interrupted': 'interrupted', 'supply.cancelled': 'cancelled' })[id];
  if (!phase) return;
  const run = s.supplyRun;
  if (!run || run.phase !== phase || details.entity !== run.id) return;
  const order = orders(s).find(order => order.runId === run.id);
  if (order) finish(s, order, run);
}

export function updateSupplyPolicies(s, { startSupplyRun }) {
  for (const order of orders(s)) if (order.runId && (s.supplyRun?.id !== order.runId || terminal(s.supplyRun)))
    finish(s, order, { phase: 'interrupted', updatedAt: s.tick, reason: 'run_missing', deliveredAt: null, returnedAt: null });
  // A busy shuttle cannot promise the next slot. Consume at most one
  // retry, after the last handoff and before the next regular check.
  const due = [];
  if (!supplyDispatchBusy(s)) for (const order of orders(s)) {
    if (!order.enabled || order.runId) continue;
    if (order.haulPending && s.tick > haulDeadline(order)) closeHaulWait(s,order,'expired');
    if (order.haulPending ? !hasCargo(s,order) : order.nextTick <= s.tick) due.push(order);
  }
  const dueAt = order => order.haulPending ? order.updatedAt : order.nextTick;
  due.sort((a,b) => dueAt(a) - dueAt(b) || Number(a.id.slice(14)) - Number(b.id.slice(14)));
  for (const order of due) {
    const retry = order.haulPending === true;
    if (retry) closeHaulWait(s,order,'retry');
    else order.nextTick = s.tick + order.interval;
    order.updatedAt = s.tick;
    const preview = supplyPolicyPreview(s, order);
    const returns = preview.returns && quantity(preview.returns.manifest) > 0;
    const options = returns ? [{ ...preview.returns.manifest }, { ...preview.returns.reserve }] : [];
    if (order.buildWait) options[2] = order.buildWait;
    const result = preview.blocked ? reject(preview.blocked, preview.message)
      : startSupplyRun(s, order.site, [...order.crewIds], { ...preview.manifest }, ...options);
    if (result.ok) order.runId = s.supplyRun.id;
    else if (!retry && order.haulWait && preview.blocked === 'crew_unavailable' && waitingOnHaulers(s,order)) {
      order.haulPending = true;
      emitEvent(s,'supply.policy.haul_wait.started',{...context(order),deadline:haulDeadline(order),
        crewIds:[...order.crewIds],nextTick:order.nextTick,tick:s.tick});
    }
    emitEvent(s, 'supply.policy.checked', { ...context(order), ...(retry ? {haulRetry:true} : {}), run: order.runId, ok: result.ok, reason: result.code || null,
      message: result.message || '', manifest: { ...preview.manifest }, targets: { ...preview.targets }, construction: preview.construction ? structuredClone(preview.construction) : null,
      ...(preview.serviceReserve ? { serviceReserve: structuredClone(preview.serviceReserve) } : {}),
      ...(preview.returns ? { returns: structuredClone(preview.returns) } : {}), nextTick: order.nextTick, tick: s.tick });
    if (result.ok) break;
  }
  // A scheduled dispatch on another route may have won the last tick.
  for (const order of orders(s)) if (order.haulPending && s.tick >= haulDeadline(order))
    closeHaulWait(s,order,'expired');
}

export function supplyPolicyStatus(s) {
  return orders(s).map(order => {
    const active = !!order.runId && order.runId === s.supplyRun?.id && !terminal(s.supplyRun), preview = supplyPolicyPreview(s, order);
    const run = active ? supplyRunStatus(s, { includeAir: false }) : null;
    const blocked = active ? run.blocked : !order.enabled ? 'paused' : order.runId ? 'run_missing' : supplyDispatchBusy(s) ? 'supply_busy' : preview.blocked;
    const message = active ? `${run.message}${order.enabled ? '' : ' Future trips are paused.'}` : !order.enabled ? 'Future trips are paused.' : order.runId ? 'Associated run is unavailable; the order will stop.' : supplyDispatchBusy(s) ? 'Waiting for the shared shuttle and existing freight work.' : preview.message;
    if (order.haulPending) {
      const deadline = haulDeadline(order);
      const wait = hasCargo(s,order) ? 'Waiting for the selected crew to put cargo away.' : message;
      return { ...structuredClone(order), active, blocked, preview, haulDeadline:deadline,
        message:`${wait} One more check possible through tick ${deadline}.` };
    }
    return { ...structuredClone(order), active, blocked, message, preview };
  });
}
