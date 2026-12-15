import { RESOURCES } from './data.js';
import { discreteResource } from './item-lots.js';
import { routeDefinition } from './region.js';
import { crewStartTicks } from './crew-identity.js';
import { expeditionCrewCountAllowed } from './expedition-readiness.js';
import { buildWaitOwners } from './supply-persistence.js';

const FIELDS = ['id', 'site', 'crewIds', 'targets', 'homeReserve', 'interval', 'enabled', 'nextTick', 'runId', 'lastRun', 'completed', 'createdAt', 'updatedAt'];
const LAST_FIELDS = ['id', 'phase', 'at', 'reason', 'deliveredAt', 'returnedAt'];
const REASONS = ['freight_cancelled', 'freight_short', 'freight_spoiled', 'manual_override', 'departure_cancelled', 'unexpected_trip', 'crew_unavailable', 'freight_missing', 'freight_changed', 'mission_missing', 'terminal_unavailable', 'safety_recall', 'run_missing'];
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const object = value => value !== null && ['object', 'function'].includes(typeof value);
const ownData = (value, key) => { const descriptor = object(value) ? Object.getOwnPropertyDescriptor(value, key) : null; return descriptor?.enumerable && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined; };
const canonical = (value, key) => { const d = object(value) ? Object.getOwnPropertyDescriptor(value, key) : null; return !!d?.enumerable && Object.hasOwn(d, 'value'); };
const normalized = key => (typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase();
const constructionField = key => normalized(key) === 'includeconstruction';
const haulField = key => /^(haulwait|haulpending|hauldeadline|haulretry)/.test(normalized(key));
const preparationField = key => normalized(key).startsWith('preparenext');
const maintenanceField = key => normalized(key).startsWith('maintainreserve');
// Only the standing order's opt-in is saved. The per-resource serviceReserve
// preview belongs to the current booking check.
const serviceReserveField = key => normalized(key).includes('servicereserve');
const returnField = key => ['returnplan', 'returnoutcome'].some(prefix => normalized(key).startsWith(prefix));
const reserveField = key => normalized(key).startsWith('returnreserve');
const exact = (value, fields) => record(value) && Reflect.ownKeys(value).length === fields.length && fields.every(field => canonical(value, field));
const integer = value => Number.isSafeInteger(value) && value >= 0;
const sequence = (value, prefix) => typeof value === 'string' && new RegExp(`^${prefix}-[1-9]\\d*$`).test(value) && Number.isSafeInteger(Number(value.slice(prefix.length + 1))) ? Number(value.slice(prefix.length + 1)) : null;
const counts = (value, positive, allowEmpty = false) => record(value) && (!positive || allowEmpty || Reflect.ownKeys(value).length > 0) && Reflect.ownKeys(value).every(key => RESOURCES.includes(key) && canonical(value, key) && Number.isFinite(value[key]) && (positive ? value[key] > 0 : value[key] >= 0) && (!discreteResource(key) || Number.isSafeInteger(value[key]))) && Number.isFinite(Object.values(value).reduce((sum, n) => sum + n, 0));

// Reject shadows before migration. This registry is root-owned and optional;
// legacy colonies must never acquire invented schedules or completed trips.
function checkOwners(s, version = ownData(s, 'version')) {
  const registry = ownData(s, 'supplyPolicies'), orders = ownData(registry, 'orders');
  const permitted = new Set(Array.isArray(orders) ? Array.from({ length: orders.length }, (_, index) => ownData(orders, index)) : []);
  const histories = new Set([...permitted].map(order => ownData(order, 'lastRun')));
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), flagged = new Set();
  const flagOrder = order => flagged.add(registry).add(orders).add(order);
  while (pending.length) {
    const value = pending.pop();
    if (!object(value) || seen.has(value)) continue;
    seen.add(value);
    for (let prototype = Object.getPrototypeOf(value); prototype; prototype = Object.getPrototypeOf(prototype)) {
      if (prototypes.has(prototype)) break;
      if (Reflect.ownKeys(prototype).some(key => normalized(key).startsWith('buildwait') || maintenanceField(key) || serviceReserveField(key) ||
          preparationField(key) || constructionField(key) || haulField(key) || returnField(key) || version < 116 && reserveField(key))) throw new Error('Invalid supply policy inherited state.');
      prototypes.add(prototype);
    }
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key), isData = Object.hasOwn(descriptor, 'value');
      if (typeof key === 'string' && /^supplypolic/i.test(key)) {
        if (ownData(s, 'version') < 91) throw new Error('Legacy save contains supply policy state.');
        if (value !== s || key !== 'supplyPolicies' || !descriptor.enumerable || !isData) throw new Error('Invalid supply policy owner or shadow.');
      }
      if (normalized(key).startsWith('buildwait')) {
        for (const owner of buildWaitOwners(s, version, value, key, descriptor)) flagged.add(owner);
      }
      if (maintenanceField(key)) {
        if (!Number.isSafeInteger(version) || version < 146) throw new Error('Legacy save contains supply policy reserve maintenance.');
        if (key !== 'maintainReserve' || !permitted.has(value) || !descriptor.enumerable || !isData || descriptor.value !== true)
          throw new Error('Invalid supply policy reserve maintenance flag.');
        flagOrder(value);
      }
      if (serviceReserveField(key)) {
        if (!Number.isSafeInteger(version) || version < 160) throw new Error('Legacy save contains supply policy service reserve protection.');
        if (key !== 'protectServiceReserve' || !permitted.has(value) || Object.getPrototypeOf(orders) !== Array.prototype ||
            !descriptor.enumerable || !isData || descriptor.value !== true)
          throw new Error('Invalid supply policy service reserve protection flag.');
        flagOrder(value);
      }
      if (preparationField(key)) {
        if (!Number.isSafeInteger(version) || version < 145) throw new Error('Legacy save contains supply policy preparation.');
        if (key !== 'prepareNext' || !permitted.has(value) || !descriptor.enumerable || !isData || descriptor.value !== true)
          throw new Error('Invalid supply policy preparation flag.');
        flagOrder(value);
      }
      if (haulField(key)) {
        if (!Number.isSafeInteger(version) || version < 143) throw new Error('Legacy save contains supply policy haul wait.');
        if (!permitted.has(value) || !descriptor.enumerable || !isData ||
            (key !== 'haulWait' && key !== 'haulPending')) throw new Error('Invalid supply policy haul wait owner or descriptor.');
        flagOrder(value);
      }
      if (constructionField(key)) {
        if (!Number.isSafeInteger(ownData(s, 'version')) || ownData(s, 'version') < 110) throw new Error('Legacy save contains supply policy construction flag.');
        if (key !== 'includeConstruction' || !permitted.has(value) || !descriptor.enumerable || !isData || descriptor.value !== true) throw new Error('Invalid supply policy construction flag owner or value.');
        flagOrder(value);
      }
      if (returnField(key) || version < 116 && reserveField(key)) {
        if (version < 116) throw new Error('Legacy save contains supply policy returns.');
        const permittedOwner = key === 'returnPlan' ? permitted.has(value) : key === 'returnOutcome' && histories.has(value);
        if (!permittedOwner || !descriptor.enumerable || !isData) throw new Error('Invalid supply policy return owner or descriptor.');
      }
      if (isData && object(descriptor.value)) { references.set(descriptor.value, (references.get(descriptor.value) || 0) + 1); pending.push(descriptor.value); }
    }
  }
  if (flagged.size && (references.has(s) || [...flagged].some(owner => references.get(owner) !== 1))) throw new Error('Invalid supply policy shared owner.');
  return references;
}

// Keep the original version available: older policies acquire no return plan,
// reserve or history through migration. Data descriptors are inspected directly.
export function gateOriginalSupplyReturns(raw, version) {
  if (!Number.isSafeInteger(version) || version < 40) throw new Error('Invalid supply policy original version.');
  if (version >= 160) return;
  const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!record(s)) throw new Error('Invalid supply policy original save.');
  checkOwners(s, version);
}

function validateReturnOutcome(s, order, last, references, fail) {
  const outcome = last.returnOutcome, past = value => integer(value) && value <= s.tick;
  if (!exact(outcome, ['pickupArrivedAt', 'loadedAt', 'deliveredAt']) || [last, outcome].some(owner => references.get(owner) !== 1)) fail('return outcome record or owner');
  if (last.deliveredAt !== null && outcome.pickupArrivedAt !== null) fail('return outcome origin');
  const proof = [last.deliveredAt !== null ? last.deliveredAt : outcome.pickupArrivedAt, outcome.loadedAt, last.returnedAt, outcome.deliveredAt];
  let previous = order.createdAt, missing = false;
  for (const tick of proof) {
    if (tick === null) { missing = true; continue; }
    if (missing || !past(tick) || tick < previous || tick > last.at) fail('return outcome chronology');
    previous = tick;
  }
  if ((last.phase === 'complete') !== (outcome.deliveredAt !== null) || (last.phase === 'complete'
    ? last.reason !== null || outcome.deliveredAt !== last.at || order.completed < 1
    : last.phase === 'cancelled' ? last.reason !== 'player' : !REASONS.includes(last.reason))) fail('return outcome');
}

export function validateSupplyPolicies(s) {
  const fail = part => { throw new Error(`Invalid supply policy ${part}.`); };
  if (!record(s)) fail('owner');
  const references = checkOwners(s);
  if (!Object.hasOwn(s, 'supplyPolicies')) return;
  const registry = s.supplyPolicies;
  if (!Number.isInteger(s.version) || s.version < 91 || !exact(registry, ['schema', 'orders']) || registry.schema !== 1 || !Array.isArray(registry.orders) || Reflect.ownKeys(registry.orders).length !== registry.orders.length + 1 || Array.from({ length: registry.orders.length }, (_, index) => index).some(index => !canonical(registry.orders, index))) fail('registry');
  const ids = new Set(), sites = new Set(), runs = new Set(), past = value => integer(value) && value <= s.tick, starts = crewStartTicks(s);
  let totalCompleted = 0;
  for (const order of registry.orders) {
    const returns = record(order) && Object.hasOwn(order, 'returnPlan');
    const fields = [...FIELDS, ...(record(order) && Object.hasOwn(order, 'includeConstruction') ? ['includeConstruction'] : []), ...(returns ? ['returnPlan'] : [])];
    const wait = record(order) && Object.hasOwn(order,'haulWait');
    const pending = record(order) && Object.hasOwn(order,'haulPending');
    if (record(order) && Object.hasOwn(order, 'prepareNext')) fields.push('prepareNext');
    if (record(order) && Object.hasOwn(order, 'maintainReserve')) fields.push('maintainReserve');
    if (record(order) && Object.hasOwn(order, 'protectServiceReserve')) fields.push('protectServiceReserve');
    if (record(order) && Object.hasOwn(order, 'buildWait')) fields.push('buildWait');
    if (wait) fields.push('haulWait');
    if (pending) fields.push('haulPending');
    if (!exact(order, fields)) fail('record');
    const id = sequence(order.id, 'supply-policy');
    if (id === null || id >= s.nextId || ids.has(order.id)) fail('identity');
    ids.add(order.id);
    if (typeof order.site !== 'string' || order.site === 'surface' || !Object.hasOwn(s.sites, order.site) || !routeDefinition(s, order.site)?.fuel || sites.has(order.site)) fail('destination');
    sites.add(order.site);
    if (!past(order.createdAt) || !past(order.updatedAt) || order.updatedAt < order.createdAt || !integer(order.nextTick) || order.nextTick > s.tick + 86400) fail('chronology');
    if (!Array.isArray(order.crewIds) || Reflect.ownKeys(order.crewIds).length !== order.crewIds.length + 1 || Array.from({ length: order.crewIds.length }, (_, index) => index).some(index => !canonical(order.crewIds, index)) || !expeditionCrewCountAllowed(s, order.site, order.crewIds.length) || new Set(order.crewIds).size !== order.crewIds.length || !Array.from(order.crewIds).every(id => s.crew.some(c => c.id === id) && starts.has(id) && starts.get(id) <= order.updatedAt)) fail('crew');
    if (!counts(order.targets, true, order.includeConstruction === true || returns) || !counts(order.homeReserve, false)) fail('targets');
    if (returns) {
      const plan = order.returnPlan;
      if (!exact(plan, ['targets', 'reserve']) || !counts(plan.targets, true) || !counts(plan.reserve, false)) fail('return plan');
      if ([registry, registry.orders, order, order.crewIds, order.targets, order.homeReserve, plan, plan.targets, plan.reserve].some(owner => references.get(owner) !== 1)) fail('shared return plan owner');
      if (Object.getPrototypeOf(registry.orders) !== Array.prototype || Object.getPrototypeOf(order.crewIds) !== Array.prototype || Array.from({ length: order.crewIds.length }, (_, index) => index).some(index => !canonical(order.crewIds, index))) fail('return plan array');
    }
    if (!Number.isSafeInteger(order.interval) || order.interval < 1 || order.interval > 86400 || typeof order.enabled !== 'boolean' || !integer(order.completed)) fail('schedule');
    if (wait && (!Number.isSafeInteger(order.haulWait) || order.haulWait < 1 ||
        order.haulWait >= order.interval)) fail('haul wait duration');
    if (pending && (!wait || order.haulPending !== true || !order.enabled || order.runId !== null ||
        order.nextTick !== order.updatedAt + order.interval || s.tick >= order.updatedAt + order.haulWait))
      fail('pending haul schedule');
    totalCompleted += order.completed;
    if (order.runId !== null) {
      const run = s.supplyRun, runId = sequence(order.runId, 'supply');
      if (runId === null || runId <= id || runId >= s.nextId || runs.has(order.runId) || !run || run.id !== order.runId || run.site !== order.site || ['complete', 'interrupted', 'cancelled'].includes(run.phase) || run.createdAt < order.createdAt) fail('active run');
      runs.add(order.runId);
    }
    const last = order.lastRun;
    if (last === null) { if (order.completed !== 0) fail('completion history'); continue; }
    const runId = sequence(ownData(last, 'id'), 'supply');
    const returnOutcome = record(last) && Object.hasOwn(last, 'returnOutcome');
    if (!exact(last, returnOutcome ? [...LAST_FIELDS, 'returnOutcome'] : LAST_FIELDS) || runId === null || runId <= id || runId >= s.nextId || runs.has(last.id) || last.id === order.runId || !['complete', 'interrupted', 'cancelled'].includes(last.phase)) fail('last run');
    runs.add(last.id);
    if (!past(last.at) || last.at < order.createdAt || last.at > order.updatedAt) fail('outcome chronology');
    if (returnOutcome) {
      if ([registry, registry.orders, order].some(owner => references.get(owner) !== 1)) fail('shared return outcome owner');
      validateReturnOutcome(s, order, last, references, fail);
    } else {
      if (last.deliveredAt !== null && (!past(last.deliveredAt) || last.deliveredAt < order.createdAt || last.deliveredAt > last.at) || last.returnedAt !== null && (!past(last.returnedAt) || last.deliveredAt === null || last.returnedAt < last.deliveredAt || last.returnedAt > last.at)) fail('outcome chronology');
      if (last.phase === 'complete' ? last.reason !== null || last.returnedAt !== last.at || order.completed < 1 : last.returnedAt !== null || (last.phase === 'cancelled' ? last.reason !== 'player' : !REASONS.includes(last.reason))) fail('outcome');
    }
    const run = s.supplyRun;
    if (order.runId && (runId >= sequence(order.runId, 'supply') || last.at > run.createdAt)) fail('run chronology');
    if (last.reason === 'run_missing' && (last.deliveredAt !== null || run?.id === last.id && (!['complete', 'interrupted', 'cancelled'].includes(run.phase) || last.at < run.updatedAt))) fail('missing run outcome');
    if (run?.id === last.id && last.reason !== 'run_missing' && (run.site !== order.site || last.phase !== run.phase || last.at !== run.updatedAt || last.reason !== run.reason || last.deliveredAt !== run.deliveredAt || last.returnedAt !== run.returnedAt)) fail('retained outcome');
    if (run?.id === last.id && last.reason !== 'run_missing' && (Object.hasOwn(run, 'returnFreight') !== returnOutcome || returnOutcome && (last.returnOutcome.pickupArrivedAt !== (run.pickupTrip?.arrivedAt ?? null) || last.returnOutcome.loadedAt !== run.returnFreight.loadedAt || last.returnOutcome.deliveredAt !== run.returnFreight.deliveredAt))) fail('retained return outcome');
  }
  if (!Number.isSafeInteger(totalCompleted) || totalCompleted > (s.stats?.returned || 0)) fail('completed count');
}
