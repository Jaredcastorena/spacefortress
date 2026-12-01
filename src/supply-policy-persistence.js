import { RESOURCES } from './data.js';
import { discreteResource } from './item-lots.js';
import { routeDefinition } from './region.js';
import { crewStartTicks } from './crew-identity.js';
import { expeditionCrewCountAllowed } from './expedition-readiness.js';

const FIELDS = ['id', 'site', 'crewIds', 'targets', 'homeReserve', 'interval', 'enabled', 'nextTick', 'runId', 'lastRun', 'completed', 'createdAt', 'updatedAt'];
const LAST_FIELDS = ['id', 'phase', 'at', 'reason', 'deliveredAt', 'returnedAt'];
const REASONS = ['freight_cancelled', 'freight_short', 'freight_spoiled', 'manual_override', 'departure_cancelled', 'unexpected_trip', 'crew_unavailable', 'freight_missing', 'freight_changed', 'mission_missing', 'terminal_unavailable', 'safety_recall', 'run_missing'];
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exact = (value, fields) => record(value) && Reflect.ownKeys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
const integer = value => Number.isSafeInteger(value) && value >= 0;
const sequence = (value, prefix) => typeof value === 'string' && new RegExp(`^${prefix}-[1-9]\\d*$`).test(value) && Number.isSafeInteger(Number(value.slice(prefix.length + 1))) ? Number(value.slice(prefix.length + 1)) : null;
const counts = (value, positive) => record(value) && (!positive || Reflect.ownKeys(value).length > 0) && Reflect.ownKeys(value).every(key => RESOURCES.includes(key) && Number.isFinite(value[key]) && (positive ? value[key] > 0 : value[key] >= 0) && (!discreteResource(key) || Number.isSafeInteger(value[key]))) && Number.isFinite(Object.values(value).reduce((sum, n) => sum + n, 0));

// Reject shadows before migration. This registry is root-owned and optional;
// legacy colonies must never acquire invented schedules or completed trips.
function checkOwners(s) {
  const pending = [s], seen = new WeakSet();
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key === 'string' && /^supplypolic/i.test(key)) {
        if (s.version < 91) throw new Error('Legacy save contains supply policy state.');
        if (value !== s || key !== 'supplyPolicies') throw new Error('Invalid supply policy owner or shadow.');
      }
      if (value[key] && typeof value[key] === 'object') pending.push(value[key]);
    }
  }
}

export function validateSupplyPolicies(s) {
  const fail = part => { throw new Error(`Invalid supply policy ${part}.`); };
  if (!record(s)) fail('owner');
  checkOwners(s);
  if (!Object.hasOwn(s, 'supplyPolicies')) return;
  const registry = s.supplyPolicies;
  if (!Number.isInteger(s.version) || s.version < 91 || !exact(registry, ['schema', 'orders']) || registry.schema !== 1 || !Array.isArray(registry.orders) || Reflect.ownKeys(registry.orders).length !== registry.orders.length + 1) fail('registry');
  const ids = new Set(), sites = new Set(), runs = new Set(), past = value => integer(value) && value <= s.tick, starts = crewStartTicks(s);
  let totalCompleted = 0;
  for (const order of registry.orders) {
    if (!exact(order, FIELDS)) fail('record');
    const id = sequence(order.id, 'supply-policy');
    if (id === null || id >= s.nextId || ids.has(order.id)) fail('identity');
    ids.add(order.id);
    if (typeof order.site !== 'string' || order.site === 'surface' || !Object.hasOwn(s.sites, order.site) || !routeDefinition(s, order.site)?.fuel || sites.has(order.site)) fail('destination');
    sites.add(order.site);
    if (!past(order.createdAt) || !past(order.updatedAt) || order.updatedAt < order.createdAt || !integer(order.nextTick) || order.nextTick > s.tick + 86400) fail('chronology');
    if (!Array.isArray(order.crewIds) || Reflect.ownKeys(order.crewIds).length !== order.crewIds.length + 1 || !expeditionCrewCountAllowed(s, order.site, order.crewIds.length) || new Set(order.crewIds).size !== order.crewIds.length || !Array.from(order.crewIds).every(id => s.crew.some(c => c.id === id) && starts.has(id) && starts.get(id) <= order.updatedAt)) fail('crew');
    if (!counts(order.targets, true) || !counts(order.homeReserve, false)) fail('targets');
    if (!Number.isSafeInteger(order.interval) || order.interval < 1 || order.interval > 86400 || typeof order.enabled !== 'boolean' || !integer(order.completed)) fail('schedule');
    totalCompleted += order.completed;
    if (order.runId !== null) {
      const run = s.supplyRun, runId = sequence(order.runId, 'supply');
      if (runId === null || runId <= id || runId >= s.nextId || runs.has(order.runId) || !run || run.id !== order.runId || run.site !== order.site || ['complete', 'interrupted', 'cancelled'].includes(run.phase) || run.createdAt < order.createdAt) fail('active run');
      runs.add(order.runId);
    }
    const last = order.lastRun;
    if (last === null) { if (order.completed !== 0) fail('completion history'); continue; }
    const runId = sequence(last?.id, 'supply');
    if (!exact(last, LAST_FIELDS) || runId === null || runId <= id || runId >= s.nextId || runs.has(last.id) || last.id === order.runId || !['complete', 'interrupted', 'cancelled'].includes(last.phase)) fail('last run');
    runs.add(last.id);
    if (!past(last.at) || last.at < order.createdAt || last.at > order.updatedAt || last.deliveredAt !== null && (!past(last.deliveredAt) || last.deliveredAt < order.createdAt || last.deliveredAt > last.at) || last.returnedAt !== null && (!past(last.returnedAt) || last.deliveredAt === null || last.returnedAt < last.deliveredAt || last.returnedAt > last.at)) fail('outcome chronology');
    if (last.phase === 'complete' ? last.reason !== null || last.returnedAt !== last.at || order.completed < 1 : last.returnedAt !== null || (last.phase === 'cancelled' ? last.reason !== 'player' : !REASONS.includes(last.reason))) fail('outcome');
    const run = s.supplyRun;
    if (order.runId && (runId >= sequence(order.runId, 'supply') || last.at > run.createdAt)) fail('run chronology');
    if (last.reason === 'run_missing' && (last.deliveredAt !== null || run?.id === last.id && (!['complete', 'interrupted', 'cancelled'].includes(run.phase) || last.at < run.updatedAt))) fail('missing run outcome');
    if (run?.id === last.id && last.reason !== 'run_missing' && (run.site !== order.site || last.phase !== run.phase || last.at !== run.updatedAt || last.reason !== run.reason || last.deliveredAt !== run.deliveredAt || last.returnedAt !== run.returnedAt)) fail('retained outcome');
  }
  if (!Number.isSafeInteger(totalCompleted) || totalCompleted > (s.stats?.returned || 0)) fail('completed count');
}
