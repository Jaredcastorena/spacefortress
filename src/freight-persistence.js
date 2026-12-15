import {tileAt} from './spatial.js';
import { RESOURCES } from './data.js';
import { validFoodLots } from './food-lots.js';
import { validOreLots } from './ore-lots.js';
import { validPackagedAir, validPackagedIce, validPackagedWater } from './packaged-water.js';
import { validItemLots } from './item-lots.js';
import { shuttlePresence } from './outposts.js';
import { DEPARTURE_AIR_RESERVE } from './preflight.js';
import { validCrewId } from './crew-identity.js';
import { flightSuitQuote, HOME_AIR_LIMIT, SUIT_EXPOSURE_LIMIT } from './flight-suits.js';

export const FREIGHT_JOB_KINDS = Object.freeze(['loadCargo', 'unloadCargo']);
export const FREIGHT_SOURCE_KIND = 'freight';
export const FREIGHT_WORK = 3;

const JOB_FIELDS = Object.freeze([
  'id', 'site', 'x', 'y', 'z', 'kind', 'building', 'cost', 'sources',
  'materials', 'work', 'remaining', 'worker', 'priority', 'blockedReason',
  'missingFood', 'foodSpoiled',
]);
const FLIGHT_JOB_FIELDS = Object.freeze([...JOB_FIELDS, 'flightAir']);
const SUIT_JOB_FIELDS = Object.freeze([...FLIGHT_JOB_FIELDS, 'flightSuitPlan']);
const SUIT_PLAN_FIELDS = Object.freeze(['crewIds', 'oxygen', 'exposureTicks', 'homeAirMinimum']);
const SOURCE_FIELDS = Object.freeze(['x', 'y', 'z', 'kind', 'items']);
const record = value => value !== null && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exact = (value, fields) => record(value) && Object.keys(value).length === fields.length &&
  fields.every(field => Object.hasOwn(value, field));
const denseArray = value => Array.isArray(value) && Object.keys(value).length === value.length;
const amount = value => Number.isFinite(value) && value >= 0;
const inventory = value => validOreLots(value) && Object.entries(value).every(([resource, value]) =>
  resource === '_ore' || resource === '_food' || resource === '_items' || resource === '_waterHeat' || resource === '_iceHeat' || resource === '_airHeat' || RESOURCES.includes(resource) && amount(value)) &&
  validFoodLots(value) && validItemLots(value, true) && validPackagedWater(value) && validPackagedIce(value) && validPackagedAir(value);
const inventoryQuantity = value => RESOURCES.reduce((total, resource) => total + (value[resource] || 0), 0);
// A manifest asks for quantities. Only the physical sources establish grade.
export const requestedResources = value => record(value) && !('_ore' in value) && Object.keys(value).length > 0 &&
  Reflect.ownKeys(value).every(resource => {
    const field = Object.getOwnPropertyDescriptor(value, resource);
    return RESOURCES.includes(resource) && field.enumerable && Object.hasOwn(field, 'value') &&
      Number.isFinite(field.value) && field.value > 0 && (resource !== 'keepsakes' || Number.isInteger(field.value));
  });

function freightJob(job) {
  return record(job) && FREIGHT_JOB_KINDS.includes(job.kind);
}

// Old saves must never smuggle new owners through a version downgrade. This
// assertion is read-only and runs before any deliberate migration.
export function assertLegacyFreightState(state) {
  if (state?.version >= 38) return;
  if (state.departure?.crew?.length === 1 || state.mission?.crew?.length === 1) {
    throw new Error('A one-person outbound roster is not valid in this older save.');
  }
  if (!Array.isArray(state?.jobs)) return;
  for (const job of state.jobs) {
    if (freightJob(job) || Array.isArray(job?.sources) &&
        job.sources.some(source => source?.kind === FREIGHT_SOURCE_KIND)) {
      throw new Error('Freight work is not valid in this older save.');
    }
  }
}

// Schema 38 adds only freight job/source vocabulary. It does not initialize,
// normalize or grant any inventory, roster, resource, RNG or identity field.
export function migrateFreightState(state) {
  if (state?.version !== 37) return false;
  assertLegacyFreightState(state);
  state.version = 38;
  return true;
}

function terminalFor(state, job) {
  let presence;
  try {
    presence = shuttlePresence(state, job.site);
  } catch (error) {
    throw new Error('Invalid freight terminal state.', { cause: error });
  }
  if (!presence.usable || !presence.terminal || presence.terminal.x !== job.x || presence.terminal.y !== job.y) {
    throw new Error('Freight work must remain at the usable present shuttle terminal.');
  }
  if (job.site === 'surface') {
    if (state.mission != null || state.departure != null) throw new Error('Surface freight work requires an idle shuttle.');
  } else if (state.mission?.site !== job.site || state.mission.phase !== 'working' || state.departure != null) {
    throw new Error('Remote freight work requires a working expedition at that site.');
  }
  return presence.terminal;
}

function validateSources(state, job, terminal) {
  if (!denseArray(job.sources)) throw new Error('Invalid freight material sources.');
  const allowed = job.kind === 'loadCargo'
    ? new Set(job.site === 'surface' ? ['stock', 'drop'] : ['stock', 'imports', 'drop'])
    : new Set([FREIGHT_SOURCE_KIND, 'stock', 'imports', 'drop']);
  if (state.version >= 129) allowed.add('output');
  const site = state.sites?.[job.site];
  for (const source of job.sources) {
    if (!exact(source, SOURCE_FIELDS) || !tileAt(site,{x:source.x,y:source.y,z:source.z}) || !Number.isInteger(source.x) || !Number.isInteger(source.y) ||
        source.x < 0 || source.y < 0 || source.x >= site.size || source.y >= site.size ||
        !allowed.has(source.kind) || !inventory(source.items) || !Number.isFinite(inventoryQuantity(source.items))) {
      throw new Error('Invalid freight material source.');
    }
    if (source.kind === FREIGHT_SOURCE_KIND &&
        (job.kind !== 'unloadCargo' || source.x !== terminal.x || source.y !== terminal.y || source.z !== (terminal.z??0))) {
      throw new Error('Reserved shuttle freight must belong to the unload terminal.');
    }
    if (job.kind === 'loadCargo' && source.kind === 'imports' &&
        (source.x !== terminal.x || source.y !== terminal.y || source.z !== (terminal.z ?? 0))) {
      throw new Error('Remote freight imports must belong to the loading dock.');
    }
  }
}

// Generic work-order, carried-delivery and total-capacity checks remain in the
// central loader. This validator owns the stricter freight-only vocabulary and
// permits physical recovery sources created by death or food replacement.
// Loading at a remote dock is new in104. Check the original schema before
// migration so a downgraded order cannot acquire the new meaning.
export function validateOriginalRemoteFreight(state) {
  if (state?.version < 104 && Array.isArray(state.jobs) &&
      state.jobs.some(job => job?.kind === 'loadCargo' && job.site !== 'surface')) {
    throw new Error('Remote freight loading is not valid in this older save.');
  }
}

const flightField = key => /flightair|topupair|airtopup|flightsuit|suitplan|suitairplan/i.test(
  (typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, ''));
const invalidFlight = detail => { throw new Error(`Invalid flight air reservation for freight: ${detail}.`); };
function readField(owner, key) {
  const d = Object.getOwnPropertyDescriptor(owner, key);
  if (!d && !(key in owner)) return undefined;
  if (!d?.enumerable || !Object.hasOwn(d, 'value')) invalidFlight('non-data field');
  return d.value;
}

function plannedAirTarget(state, job, parents) {
  const plan = readField(job, 'flightSuitPlan');
  if (!record(plan) || Object.getPrototypeOf(plan) !== Object.prototype || parents.get(plan) !== job ||
      Reflect.ownKeys(plan).length !== SUIT_PLAN_FIELDS.length ||
      SUIT_PLAN_FIELDS.some(key => readField(plan, key) === undefined)) invalidFlight('invalid suit plan');
  const { crewIds, oxygen, exposureTicks, homeAirMinimum } = plan;
  if (!Number.isSafeInteger(exposureTicks) || exposureTicks < 0 || exposureTicks > SUIT_EXPOSURE_LIMIT ||
      !amount(homeAirMinimum) || homeAirMinimum > HOME_AIR_LIMIT) invalidFlight('invalid suit plan bounds');
  for (const list of [crewIds, oxygen]) {
    if (!Array.isArray(list) || Object.getPrototypeOf(list) !== Array.prototype || parents.get(list) !== plan ||
        list.length < 1 || list.length > 2 || Reflect.ownKeys(list).length !== list.length + 1) {
      invalidFlight('invalid suit plan array');
    }
  }
  const crew = readField(state, 'crew'), seen = new Set();
  if (!Array.isArray(crew) || crewIds.length !== oxygen.length) invalidFlight('invalid suit plan roster');
  // The crew array uses stable crew-N identities. Health, location and suit
  // levels can change while the shipment is waiting for a hauler.
  for (let i = 0; i < crewIds.length; i++) {
    const id = readField(crewIds, i), points = readField(oxygen, i);
    if (!validCrewId(id) || seen.has(id) || !amount(points) || points > 100) invalidFlight('invalid suit plan entry');
    const person = readField(crew, Number(id.slice(5)));
    if (!record(person) || readField(person, 'id') !== id) invalidFlight('unknown suit plan crew');
    seen.add(id);
  }
  return flightSuitQuote(oxygen, exposureTicks).target;
}

// Track the path to the single reservation without invoking getters. A null
// parent marks shared ownership, including aliases through hidden properties.
function flightAirOwner(state, version) {
  const parents = new WeakMap([[state, state]]), prototypes = new WeakSet(), pending = [state];
  let job, suitOwner;
  while (pending.length) {
    const owner = pending.pop();
    for (let p = Object.getPrototypeOf(owner); p && !prototypes.has(p); p = Object.getPrototypeOf(p)) {
      prototypes.add(p);
      if (Reflect.ownKeys(p).some(flightField)) invalidFlight('inherited field');
    }
    for (const key of Reflect.ownKeys(owner)) {
      const d = Object.getOwnPropertyDescriptor(owner, key);
      if (flightField(key)) {
        if (!Number.isSafeInteger(version) || version < 155) invalidFlight('legacy field');
        if (!d.enumerable || !Object.hasOwn(d, 'value')) invalidFlight('field descriptor');
        if (key === 'flightSuitPlan') {
          if (version < 156 || suitOwner) invalidFlight('legacy or duplicate suit plan');
          suitOwner = owner;
        } else {
          if (job || key !== 'flightAir' || !Number.isFinite(d.value) || d.value <= 0) {
            invalidFlight('duplicate, shadow or invalid amount');
          }
          job = owner;
        }
      }
      if (!d.value || (typeof d.value !== 'object' && typeof d.value !== 'function')) continue;
      if (parents.has(d.value)) parents.set(d.value, null);
      else { parents.set(d.value, owner); pending.push(d.value); }
    }
  }
  if (suitOwner && suitOwner !== job) invalidFlight('suit plan without matching reservation');
  if (!job) return;

  const jobs = readField(state, 'jobs');
  if (!record(state) || parents.get(state) !== state || !Array.isArray(jobs) || parents.get(jobs) !== state ||
      Object.getPrototypeOf(jobs) !== Array.prototype || Reflect.ownKeys(jobs).length !== jobs.length + 1 ||
      !record(job) || parents.get(job) !== jobs) {
    invalidFlight('not a unique job');
  }
  for (let i = 0; i < jobs.length; i++) {
    if (!Object.hasOwn(jobs, i) || !readField(jobs, i)) invalidFlight('invalid jobs array');
  }
  const fields = suitOwner ? SUIT_JOB_FIELDS : FLIGHT_JOB_FIELDS;
  if (Reflect.ownKeys(job).length !== fields.length ||
      fields.some(key => readField(job, key) === undefined)) invalidFlight('invalid job shape');
  if (readField(job, 'kind') !== 'loadCargo' || readField(job, 'site') !== 'surface' ||
      readField(state, 'mission') !== null || readField(state, 'departure') !== null) invalidFlight('requires idle home loading');
  const run = readField(state, 'supplyRun');
  if (run && (!record(run) || readField(run, 'jobId') === readField(job, 'id'))) invalidFlight('supply run ownership');

  const shuttle = readField(state, 'shuttle'), cost = readField(job, 'cost');
  if (!record(shuttle) || parents.get(shuttle) !== state || parents.get(cost) !== job ||
      !requestedResources(cost)) invalidFlight('invalid shuttle or order');
  const supplies = readField(shuttle, 'supplies');
  if (!record(supplies) || parents.get(supplies) !== shuttle) invalidFlight('invalid service stores');
  const aboard = 'air' in supplies ? readField(supplies, 'air') : 0;
  const target = suitOwner ? plannedAirTarget(state, job, parents) : DEPARTURE_AIR_RESERVE;
  if (!amount(aboard) || job.flightAir !== target - aboard) invalidFlight('incorrect shortfall');
  if (!Object.hasOwn(cost, 'air') || cost.air < job.flightAir ||
      (cost.air === job.flightAir && Object.keys(cost).length === 1)) invalidFlight('missing service air or cargo');
  return job;
}

// Older schemas cannot gain a reservation through migration. Current saves
// receive the same descriptor walk once, alongside the other freight checks.
export function validateOriginalFlightAir(state, originalVersion = readField(state, 'version')) {
  if (!Number.isSafeInteger(originalVersion) || originalVersion < 156) flightAirOwner(state, originalVersion);
}

export function validateFreightState(state) {
  const flightJob = state && flightAirOwner(state, readField(state, 'version'));
  if (!Array.isArray(state?.jobs)) return;
  validateOriginalRemoteFreight(state);
  const jobs = state.jobs.filter(freightJob);
  if (jobs.length > 1) throw new Error('Only one shuttle freight order may exist at a time.');
  for (const job of state.jobs) {
    if (!freightJob(job)) {
      if (Array.isArray(job?.sources) && job.sources.some(source => source?.kind === FREIGHT_SOURCE_KIND)) {
        throw new Error('Invalid freight reservation: reserved shuttle freight belongs only to an unload order.');
      }
      continue;
    }
    if ((job !== flightJob && !exact(job, JOB_FIELDS)) || job.z !== 0 || job.building !== null || job.work !== FREIGHT_WORK ||
        !amount(job.remaining) || job.remaining > FREIGHT_WORK || !requestedResources(job.cost) ||
        !inventory(job.materials)) {
      throw new Error('Invalid freight work order.');
    }
    const terminal = terminalFor(state, job);
    validateSources(state, job, terminal);
  }
}
