import { RESOURCES, SHUTTLE_FITS } from './data.js';
import { discreteResource } from './item-lots.js';
import { contains, quantity } from './inventory.js';
import { crewStartTicks } from './crew-identity.js';
import { routeDefinition } from './region.js';
import { expeditionCrewCountAllowed } from './expedition-readiness.js';

const FIELDS = ['id', 'site', 'crewIds', 'items', 'phase', 'createdAt', 'updatedAt', 'jobId', 'loadedAt', 'deliveredAt', 'returnedAt', 'reason'];
const PHASES = ['loading', 'preparing', 'outbound', 'unloading', 'loading_return', 'building', 'returning', 'unloading_home', 'complete', 'interrupted', 'cancelled'];
const REASONS = ['freight_cancelled', 'freight_short', 'freight_spoiled', 'manual_override', 'departure_cancelled', 'unexpected_trip', 'crew_unavailable', 'freight_missing', 'freight_changed', 'mission_missing', 'terminal_unavailable', 'safety_recall'];
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const object = value => value !== null && ['object', 'function'].includes(typeof value);
const descriptor = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const canonical = (value, key) => { const d = descriptor(value, key); return !!d?.enumerable && Object.hasOwn(d, 'value'); };
const data = (value, key) => canonical(value, key) ? descriptor(value, key).value : undefined;
const exact = (value, fields) => record(value) && Reflect.ownKeys(value).length === fields.length && fields.every(field => canonical(value, field));
const normalized = key => (typeof key === 'symbol' ? key.description || '' : String(key)).replace(/[^a-z]/gi, '').toLowerCase();
const returnField = key => normalized(key).startsWith('returnfreight');
const pickupField = key => normalized(key).startsWith('pickuptrip');
const reserveField = key => normalized(key).startsWith('returnreserve');
const returnPhase = value => typeof value === 'string' && ['loadingreturn', 'unloadinghome'].includes(normalized(value));
const buildingPhase = value => typeof value === 'string' && normalized(value) === 'building';
const integer = value => Number.isSafeInteger(value) && value >= 0;
const sequence = (value, prefix) => typeof value === 'string' && new RegExp(`^${prefix}-[1-9]\\d*$`).test(value) && Number.isSafeInteger(Number(value.slice(prefix.length + 1))) ? Number(value.slice(prefix.length + 1)) : null;
const sameCrew = (a, b) => Array.isArray(a) && a.length === b.length && a.every((id, index) => id === b[index]);
const sameItems = (a, b) => record(a) && RESOURCES.every(resource => Math.abs((a[resource] || 0) - (b[resource] || 0)) < 1e-8);

// Both admission walks see the same key. A policy can change or disappear
// after booking, so validate ownership without comparing the two durations.
export function buildWaitOwners(s, version, owner, key, property) {
  const registry = data(s, 'supplyPolicies'), orders = data(registry, 'orders');
  const run = owner === data(s, 'supplyRun');
  let policy = false;
  if (Array.isArray(orders)) {
    for (let i = 0; i < orders.length; i++) if (owner === data(orders, i)) { policy = true; break; }
  }
  const subject = policy ? 'supply policy' : run ? 'supply run' : 'supply run or supply policy';
  if (!Number.isSafeInteger(version) || version < 148) throw new Error(`Legacy save contains ${subject} construction stop.`);
  if (run === policy || !record(owner) || key !== 'buildWait' || !property.enumerable || !Object.hasOwn(property, 'value') ||
      !Number.isSafeInteger(property.value) || property.value < 1 || property.value > 240)
    throw new Error(`Invalid ${subject} construction stop owner, descriptor or duration.`);
  return run ? [owner] : [registry, orders, owner];
}

function checkOwners(s, version = data(s, 'version')) {
  const run = data(s, 'supplyRun'), pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map();
  const stopOwners = new Set();
  while (pending.length) {
    const value = pending.pop();
    if (!object(value) || seen.has(value)) continue;
    seen.add(value);
    for (let prototype = Object.getPrototypeOf(value); object(prototype) && !prototypes.has(prototype); prototype = Object.getPrototypeOf(prototype)) {
      prototypes.add(prototype);
      if (Reflect.ownKeys(prototype).some(key => normalized(key).startsWith('buildwait'))) throw new Error('Invalid supply run or supply policy inherited construction stop.');
      if (Reflect.ownKeys(prototype).some(key => returnField(key) || pickupField(key) || reserveField(key) || /^supplyrun/i.test(normalized(key)) || normalized(key) === 'phase' && (returnPhase(descriptor(prototype, key)?.value) || buildingPhase(descriptor(prototype, key)?.value)))) throw new Error('Invalid supply run inherited state.');
    }
    for (const key of Reflect.ownKeys(value)) {
      const d = descriptor(value, key), isData = Object.hasOwn(d, 'value');
      const name = normalized(key);
      if (name.startsWith('buildwait')) {
        for (const owner of buildWaitOwners(s, version, value, key, d)) stopOwners.add(owner);
      }
      if (name === 'phase' && buildingPhase(d.value)) {
        if (version < 148) throw new Error('Legacy save contains supply run building phase.');
        if (value !== run || key !== 'phase' || !d.enumerable || !isData || d.value !== 'building') throw new Error('Invalid supply run building phase owner.');
      }
      if (/^supplyrun/i.test(name)) {
        if (data(s, 'version') < 90) throw new Error('Legacy save contains supply run state.');
        if (value !== s || key !== 'supplyRun' || !d.enumerable || !isData) throw new Error('Invalid supply run owner or shadow.');
      }
      if (returnField(key)) {
        if (version < 114) throw new Error('Legacy save contains supply run return freight.');
        if (value !== run || key !== 'returnFreight' || !d.enumerable || !isData) throw new Error('Invalid supply run return freight owner or descriptor.');
      }
      if (pickupField(key)) {
        if (version < 115) throw new Error('Legacy save contains supply run pickup trip.');
        if (value !== run || key !== 'pickupTrip' || !d.enumerable || !isData) throw new Error('Invalid supply run pickup trip owner or descriptor.');
      }
      if (reserveField(key)) {
        if (version < 116) throw new Error('Legacy save contains supply run return reserve.');
        if (value !== run || key !== 'returnReserve' || !d.enumerable || !isData) throw new Error('Invalid supply run return reserve owner or descriptor.');
      }
      if (name === 'phase' && returnPhase(d.value)) {
        if (version < 114) throw new Error('Legacy save contains supply run return phase.');
        if (value !== run || key !== 'phase' || !d.enumerable || !isData) throw new Error('Invalid supply run return phase owner.');
      }
      if (value === run && !isData) throw new Error('Invalid supply run descriptor.');
      if (isData && object(d.value)) {
        references.set(d.value, (references.get(d.value) || 0) + 1);
        pending.push(d.value);
      }
    }
  }
  if (stopOwners.size && (references.has(s) || [...stopOwners].some(owner => references.get(owner) !== 1))) throw new Error('Invalid supply run or supply policy shared construction stop owner.');
  return references;
}

// Call before any schema migration. This never creates return or pickup intent
// for an old order and inspects descriptors without invoking accessors.
export function gateOriginalReturnFreight(raw, version) {
  if (!Number.isSafeInteger(version) || version < 40) throw new Error('Invalid supply run original version.');
  if (version >= 148) return;
  const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!record(s)) throw new Error('Invalid supply run original save.');
  checkOwners(s, version);
}

function manifest(items, capacity) {
  return record(items) && Reflect.ownKeys(items).length > 0 && Reflect.ownKeys(items).every(resource => RESOURCES.includes(resource) && canonical(items, resource) && Number.isFinite(items[resource]) && items[resource] > 0 && (!discreteResource(resource) || Number.isSafeInteger(items[resource]))) && Number.isFinite(quantity(items)) && quantity(items) <= capacity + 1e-8;
}

// A construction stop begins at the final destination freight transition.
// Once boarding starts the mission can remain in transit beyond that limit.
function validateStop(s, run, start, fail) {
  if (run.phase === 'building') {
    if (!run.buildWait || start === null || run.updatedAt !== start || s.tick - start >= run.buildWait ||
        run.jobId !== null || run.returnedAt !== null) fail('construction stop chronology');
  } else if (run.phase === 'returning' && (start === null || run.updatedAt < start || run.updatedAt - start > (run.buildWait ?? 0))) {
    fail('return transition chronology');
  }
}

function validateReturnRun(s, run, crew, jobId, terminal, capacity, references, fail) {
  const freight = run.returnFreight, pickup = Object.hasOwn(run, 'pickupTrip'), past = value => integer(value) && value <= s.tick;
  if (!exact(freight, ['items', 'loadedAt', 'deliveredAt']) || !manifest(freight.items, capacity)) fail('return freight record or manifest');
  if ([run, run.crewIds, run.items, freight, freight.items].some(owner => references.get(owner) !== 1)) fail('shared return freight owner');
  if (Object.hasOwn(run, 'returnReserve')) {
    const reserve = run.returnReserve;
    if (!record(reserve) || !Reflect.ownKeys(reserve).every(resource => RESOURCES.includes(resource) && canonical(reserve, resource) && Number.isFinite(reserve[resource]) && reserve[resource] >= 0 && (!discreteResource(resource) || Number.isSafeInteger(reserve[resource]))) || !Number.isFinite(quantity(reserve)) || references.get(reserve) !== 1) fail('return reserve');
  }
  if (pickup && (!exact(run.pickupTrip, ['arrivedAt']) || references.get(run.pickupTrip) !== 1 || run.loadedAt !== null || run.deliveredAt !== null || ['loading', 'unloading'].includes(run.phase))) fail('pickup trip record or outward proof');
  if (Object.getPrototypeOf(run.crewIds) !== Array.prototype || run.crewIds.some((_, index) => !canonical(run.crewIds, index))) fail('return crew descriptor');
  const proof = [...(pickup ? [run.pickupTrip.arrivedAt] : [run.loadedAt, run.deliveredAt]), freight.loadedAt, run.returnedAt, freight.deliveredAt];
  let previous = run.createdAt, missing = false;
  for (const tick of proof) {
    if (tick === null) { missing = true; continue; }
    if (missing || !past(tick) || tick < previous || tick > run.updatedAt) fail('return proof chronology');
    previous = tick;
  }
  const expected = (pickup
    ? { preparing: 0, outbound: 0, loading_return: 1, building: 2, returning: 2, unloading_home: 3, complete: 4 }
    : { loading: 0, preparing: 1, outbound: 1, unloading: 1, loading_return: 2, building: 3, returning: 3, unloading_home: 4, complete: 5 })[run.phase];
  if (expected !== undefined && proof.some((tick, index) => (tick !== null) !== (index < expected)) || (run.phase === 'complete') !== (freight.deliveredAt !== null)) fail('return phase proof');
  validateStop(s, run, freight.loadedAt, fail);
  const transition = { loading: run.createdAt, preparing: pickup ? run.createdAt : run.loadedAt, loading_return: pickup ? run.pickupTrip.arrivedAt : run.deliveredAt, unloading_home: run.returnedAt, complete: freight.deliveredAt };
  const admittedFreight = ['loading_return', 'unloading_home'].includes(run.phase) && jobId !== null;
  if (Object.hasOwn(transition, run.phase) && !admittedFreight && run.updatedAt !== transition[run.phase]) fail('return transition chronology');
  if (run.phase === 'cancelled' ? run.reason !== 'player' : run.phase === 'interrupted' ? !REASONS.includes(run.reason) : run.reason !== null) fail('reason');
  if (['freight_cancelled', 'freight_spoiled', 'freight_missing', 'freight_changed'].includes(run.reason) && jobId === null || run.reason === 'departure_cancelled' && (pickup ? run.pickupTrip.arrivedAt !== null : run.loadedAt === null || run.deliveredAt !== null) || !pickup && ['safety_recall', 'terminal_unavailable'].includes(run.reason) && run.loadedAt === null || run.reason === 'safety_recall' && freight.loadedAt !== null) fail('return interruption proof');
  const allocationInvalid = pickup
    ? jobId !== null && (jobId <= sequence(run.id, 'supply') || run.pickupTrip.arrivedAt === null)
    : run.loadedAt === null && (jobId === null || jobId >= sequence(run.id, 'supply')) || run.loadedAt !== null && jobId !== null && jobId <= sequence(run.id, 'supply');
  if (allocationInvalid || freight.loadedAt !== null && run.returnedAt === null && jobId !== null || ['preparing', 'outbound', 'returning', 'complete'].includes(run.phase) && jobId !== null) fail('return job chronology');
  if (run.returnedAt !== null && (!(s.stats?.returned >= 1) || run.returnedAt === s.tick && crew.some(person => person.health <= 0 || person.site !== 'surface'))) fail('return proof');
  if (terminal) return;
  if (crew.some(person => person.health <= 0)) fail('active crew');
  const matching = trip => record(trip) && trip.site === run.site && sameCrew(trip.crew, run.crewIds) && (!trip.returnCrew || sameCrew(trip.returnCrew, run.crewIds)) && !trip.onward;
  if (s.departure && (run.phase !== 'preparing' || !matching(s.departure)) || s.mission && !matching(s.mission)) fail('trip ownership');
  if (['loading', 'preparing', 'unloading_home'].includes(run.phase)) {
    if (s.mission || crew.some(person => person.site !== 'surface') || run.phase !== 'preparing' && s.departure) fail('home custody');
  } else if (!s.mission || s.departure || !({ outbound: ['outbound'], unloading: ['working'], loading_return: ['working'], building: ['working'], returning: ['working', 'boarding', 'returning'] }[run.phase] || []).includes(s.mission.phase)) fail('mission phase');
  const stage = {
    loading: { kind: 'loadCargo', site: 'surface', items: run.items },
    unloading: { kind: 'unloadCargo', site: run.site, items: run.items },
    loading_return: { kind: 'loadCargo', site: run.site, items: freight.items },
    unloading_home: { kind: 'unloadCargo', site: 'surface', items: freight.items },
  }[run.phase];
  if (jobId !== null) {
    const job = s.jobs.find(job => job.id === run.jobId);
    if (!stage || !job || job.kind !== stage.kind || job.site !== stage.site || !sameItems(job.cost, stage.items)) fail('return freight ownership');
  } else if (['preparing', 'outbound', 'unloading'].includes(run.phase) && !contains(s.shuttle.freight, run.items) || ['building', 'returning', 'unloading_home'].includes(run.phase) && !contains(s.shuttle.freight, freight.items)) fail('return freight custody');
}

// Admission is read-only. Old colonies gain no order, reservation or inventory.
// Terminal records describe history: later manual travel, deaths, refits and
// consumed imports must not turn a once-valid outcome into an unloadable save.
export function validateSupplyRun(s) {
  const fail = part => { throw new Error(`Invalid supply run ${part}.`); };
  if (!record(s)) fail('owner');
  const references = checkOwners(s);
  if (!Object.hasOwn(s, 'supplyRun')) return;
  if (!Number.isInteger(s.version) || s.version < 90) fail('legacy state');
  const run = s.supplyRun, past = value => integer(value) && value <= s.tick;
  const returningFreight = Object.hasOwn(run || {}, 'returnFreight'), pickup = Object.hasOwn(run || {}, 'pickupTrip'), reserve = Object.hasOwn(run || {}, 'returnReserve');
  const hasStop = Object.hasOwn(run || {}, 'buildWait');
  if (!exact(run, [...FIELDS, ...(returningFreight ? ['returnFreight'] : []), ...(pickup ? ['pickupTrip'] : []), ...(reserve ? ['returnReserve'] : []), ...(hasStop ? ['buildWait'] : [])]) || !PHASES.includes(run.phase) || (pickup || reserve) && !returningFreight || !returningFreight && ['loading_return', 'unloading_home'].includes(run.phase)) fail('record or phase');
  const id = sequence(run.id, 'supply'), jobId = run.jobId === null ? null : sequence(run.jobId, 'job');
  if (id === null || id >= s.nextId || run.jobId !== null && (jobId === null || jobId >= s.nextId || jobId === id)) fail('identity');
  if (typeof run.site !== 'string' || run.site === 'surface' || !Object.hasOwn(s.sites, run.site) || !routeDefinition(s, run.site)?.fuel) fail('destination');
  if (!Array.isArray(run.crewIds) || Reflect.ownKeys(run.crewIds).length !== run.crewIds.length + 1 || returningFreight && (Object.getPrototypeOf(run.crewIds) !== Array.prototype || Array.from({ length: run.crewIds.length }, (_, index) => index).some(index => !canonical(run.crewIds, index))) || !expeditionCrewCountAllowed(s, run.site, run.crewIds.length) || new Set(run.crewIds).size !== run.crewIds.length) fail('crew');
  const starts = crewStartTicks(s), crew = run.crewIds.map(id => s.crew.find(person => person.id === id));
  if (crew.some(person => !person) || run.crewIds.some(id => !starts.has(id) || starts.get(id) > run.createdAt)) fail('crew identity or chronology');
  const terminal = ['complete', 'interrupted', 'cancelled'].includes(run.phase);
  const capacity = terminal ? Math.max(...Object.values(SHUTTLE_FITS).map(fit => fit.capacity)) : SHUTTLE_FITS[s.shuttle?.fit]?.capacity;
  if (pickup ? !exact(run.items, []) : !manifest(run.items, capacity)) fail('manifest');
  if (!past(run.createdAt) || !past(run.updatedAt) || run.updatedAt < run.createdAt) fail('chronology');
  if (returningFreight) return validateReturnRun(s, run, crew, jobId, terminal, capacity, references, fail);
  let previous = run.createdAt, missing = false;
  for (const key of ['loadedAt', 'deliveredAt', 'returnedAt']) {
    const tick = run[key];
    if (tick === null) { missing = true; continue; }
    if (missing || !past(tick) || tick < previous || tick > run.updatedAt) fail('proof chronology');
    previous = tick;
  }
  if ((run.phase === 'complete') !== (run.returnedAt !== null) || run.phase === 'loading' && (run.loadedAt !== null || run.updatedAt !== run.createdAt) || ['preparing', 'outbound', 'unloading', 'returning', 'complete'].includes(run.phase) && run.loadedAt === null || ['loading', 'preparing', 'outbound', 'unloading'].includes(run.phase) && run.deliveredAt !== null || ['returning', 'complete'].includes(run.phase) && run.deliveredAt === null) fail('phase proof');
  validateStop(s, run, run.deliveredAt, fail);
  if (run.phase === 'preparing' && run.updatedAt !== run.loadedAt || run.phase === 'complete' && run.updatedAt !== run.returnedAt) fail('transition chronology');
  if (run.phase === 'cancelled' ? run.reason !== 'player' : run.phase === 'interrupted' ? !REASONS.includes(run.reason) : run.reason !== null) fail('reason');
  if (['freight_cancelled', 'freight_spoiled', 'freight_missing', 'freight_changed'].includes(run.reason) && jobId === null || ['departure_cancelled', 'safety_recall', 'terminal_unavailable'].includes(run.reason) && (run.loadedAt === null || run.deliveredAt !== null)) fail('interruption proof');
  if (run.loadedAt === null && (jobId === null || jobId >= id) || run.loadedAt !== null && jobId !== null && jobId <= id || run.deliveredAt !== null && jobId !== null || ['preparing', 'outbound', 'returning', 'complete'].includes(run.phase) && jobId !== null) fail('job chronology');
  if (run.phase === 'complete') {
    if (!(s.stats?.returned >= 1) || run.returnedAt === s.tick && crew.some(person => person.health <= 0 || person.site !== 'surface')) fail('return proof');
  }
  if (terminal) return;
  if (crew.some(person => person.health <= 0)) fail('active crew');
  const matching = trip => record(trip) && trip.site === run.site && sameCrew(trip.crew, run.crewIds) && (!trip.returnCrew || sameCrew(trip.returnCrew, run.crewIds)) && !trip.onward;
  if (s.departure && (run.phase !== 'preparing' || !matching(s.departure)) || s.mission && !matching(s.mission)) fail('trip ownership');
  if (['loading', 'preparing'].includes(run.phase)) {
    if (s.mission || crew.some(person => person.site !== 'surface') || run.phase === 'loading' && s.departure) fail('home custody');
  } else if (!s.mission || s.departure || !({ outbound: ['outbound'], unloading: ['working'], building: ['working'], returning: ['working', 'boarding', 'returning'] }[run.phase]).includes(s.mission.phase)) fail('mission phase');
  if (jobId !== null) {
    const job = s.jobs.find(job => job.id === run.jobId), loading = run.phase === 'loading';
    if (!job || job.kind !== (loading ? 'loadCargo' : 'unloadCargo') || job.site !== (loading ? 'surface' : run.site) || !sameItems(job.cost, run.items)) fail('freight ownership');
  } else if (['preparing', 'outbound', 'unloading'].includes(run.phase) && !contains(s.shuttle.freight, run.items)) fail('freight custody');
}
