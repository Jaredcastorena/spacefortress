import { RESOURCES, SHUTTLE_FITS } from './data.js';
import { discreteResource } from './item-lots.js';
import { contains, quantity } from './inventory.js';
import { crewStartTicks } from './crew-identity.js';
import { routeDefinition } from './region.js';
import { expeditionCrewCountAllowed } from './expedition-readiness.js';

const FIELDS = ['id', 'site', 'crewIds', 'items', 'phase', 'createdAt', 'updatedAt', 'jobId', 'loadedAt', 'deliveredAt', 'returnedAt', 'reason'];
const PHASES = ['loading', 'preparing', 'outbound', 'unloading', 'returning', 'complete', 'interrupted', 'cancelled'];
const REASONS = ['freight_cancelled', 'freight_short', 'freight_spoiled', 'manual_override', 'departure_cancelled', 'unexpected_trip', 'crew_unavailable', 'freight_missing', 'freight_changed', 'mission_missing', 'terminal_unavailable', 'safety_recall'];
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exact = (value, fields) => record(value) && Reflect.ownKeys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
const integer = value => Number.isSafeInteger(value) && value >= 0;
const sequence = (value, prefix) => typeof value === 'string' && new RegExp(`^${prefix}-[1-9]\\d*$`).test(value) && Number.isSafeInteger(Number(value.slice(prefix.length + 1))) ? Number(value.slice(prefix.length + 1)) : null;
const sameCrew = (a, b) => Array.isArray(a) && a.length === b.length && a.every((id, index) => id === b[index]);
const sameItems = (a, b) => record(a) && RESOURCES.every(resource => Math.abs((a[resource] || 0) - (b[resource] || 0)) < 1e-8);

function checkOwners(s) {
  const pending = [s], seen = new WeakSet();
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key === 'string' && /^supplyrun/i.test(key)) {
        if (s.version < 90) throw new Error('Legacy save contains supply run state.');
        if (value !== s || key !== 'supplyRun') throw new Error('Invalid supply run owner or shadow.');
      }
      if (value[key] && typeof value[key] === 'object') pending.push(value[key]);
    }
  }
}

// Admission is read-only. Old colonies gain no order, reservation or inventory.
// Terminal records describe history: later manual travel, deaths, refits and
// consumed imports must not turn a once-valid outcome into an unloadable save.
export function validateSupplyRun(s) {
  const fail = part => { throw new Error(`Invalid supply run ${part}.`); };
  if (!record(s)) fail('owner');
  checkOwners(s);
  if (!Object.hasOwn(s, 'supplyRun')) return;
  if (!Number.isInteger(s.version) || s.version < 90) fail('legacy state');
  const run = s.supplyRun, past = value => integer(value) && value <= s.tick;
  if (!exact(run, FIELDS) || !PHASES.includes(run.phase)) fail('record or phase');
  const id = sequence(run.id, 'supply'), jobId = run.jobId === null ? null : sequence(run.jobId, 'job');
  if (id === null || id >= s.nextId || run.jobId !== null && (jobId === null || jobId >= s.nextId || jobId === id)) fail('identity');
  if (typeof run.site !== 'string' || run.site === 'surface' || !Object.hasOwn(s.sites, run.site) || !routeDefinition(s, run.site)?.fuel) fail('destination');
  if (!Array.isArray(run.crewIds) || Reflect.ownKeys(run.crewIds).length !== run.crewIds.length + 1 || !expeditionCrewCountAllowed(s, run.site, run.crewIds.length) || new Set(run.crewIds).size !== run.crewIds.length) fail('crew');
  const starts = crewStartTicks(s), crew = run.crewIds.map(id => s.crew.find(person => person.id === id));
  if (crew.some(person => !person) || run.crewIds.some(id => !starts.has(id) || starts.get(id) > run.createdAt)) fail('crew identity or chronology');
  const terminal = ['complete', 'interrupted', 'cancelled'].includes(run.phase);
  const capacity = terminal ? Math.max(...Object.values(SHUTTLE_FITS).map(fit => fit.capacity)) : SHUTTLE_FITS[s.shuttle?.fit]?.capacity;
  if (!record(run.items) || !Reflect.ownKeys(run.items).length || !Reflect.ownKeys(run.items).every(resource => RESOURCES.includes(resource) && Number.isFinite(run.items[resource]) && run.items[resource] > 0 && (!discreteResource(resource) || Number.isSafeInteger(run.items[resource]))) || !Number.isFinite(quantity(run.items)) || !(quantity(run.items) <= capacity + 1e-8)) fail('manifest');
  if (!past(run.createdAt) || !past(run.updatedAt) || run.updatedAt < run.createdAt) fail('chronology');
  let previous = run.createdAt, missing = false;
  for (const key of ['loadedAt', 'deliveredAt', 'returnedAt']) {
    const tick = run[key];
    if (tick === null) { missing = true; continue; }
    if (missing || !past(tick) || tick < previous || tick > run.updatedAt) fail('proof chronology');
    previous = tick;
  }
  if ((run.phase === 'complete') !== (run.returnedAt !== null) || run.phase === 'loading' && (run.loadedAt !== null || run.updatedAt !== run.createdAt) || ['preparing', 'outbound', 'unloading', 'returning', 'complete'].includes(run.phase) && run.loadedAt === null || ['loading', 'preparing', 'outbound', 'unloading'].includes(run.phase) && run.deliveredAt !== null || ['returning', 'complete'].includes(run.phase) && run.deliveredAt === null) fail('phase proof');
  if (run.phase === 'preparing' && run.updatedAt !== run.loadedAt || run.phase === 'returning' && run.updatedAt !== run.deliveredAt || run.phase === 'complete' && run.updatedAt !== run.returnedAt) fail('transition chronology');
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
  } else if (!s.mission || s.departure || !({ outbound: ['outbound'], unloading: ['working'], returning: ['working', 'boarding', 'returning'] }[run.phase]).includes(s.mission.phase)) fail('mission phase');
  if (jobId !== null) {
    const job = s.jobs.find(job => job.id === run.jobId), loading = run.phase === 'loading';
    if (!job || job.kind !== (loading ? 'loadCargo' : 'unloadCargo') || job.site !== (loading ? 'surface' : run.site) || !sameItems(job.cost, run.items)) fail('freight ownership');
  } else if (['preparing', 'outbound', 'unloading'].includes(run.phase) && !contains(s.shuttle.freight, run.items)) fail('freight custody');
}
