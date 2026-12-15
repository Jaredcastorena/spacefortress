import { MINERALS } from './mineral-laws.js';
import { extractionStatus } from './extraction.js';
import { siteWorkAllowed } from './construction.js';
import { workPlacement } from './construction-placement.js';
import { constructionExtractionDemand, constructionExtractionSummary } from './construction-extraction.js';
import { extractionStockDemand } from './extraction-stock.js';
import { tileAt, positionOf, sameCell, tileEntityId } from './spatial.js';
import { emitEvent } from './telemetry.js';

const records = s => s.extractionOrders?.orders || [];
const stopped = record => ['completed', 'depleted', 'source_changed'].includes(record.stopReason);
const reject = (code, message) => ({ ok: false, code, message });
const copy = value => structuredClone(value);
const counts = record => ({ requested: record.requested, remaining: record.remaining, completed: record.completed });
const context = record => ({ entity: record.id, order: record.id, site: `site:${record.site}`, target: tileEntityId(record.site, record.x, record.y, record.z) });
const associated = (record, job) => !!job && job.kind === 'mine' && job.site === record.site && sameCell(positionOf(job), positionOf(record));
const recordForJob = (s, job) => records(s).find(record => record.jobId === job?.id);

export function validExtractionStock(stock) {
  if (!stock || typeof stock !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(stock)) || Reflect.ownKeys(stock).length !== (Object.hasOwn(stock, 'mineral') ? 3 : 2)) return false;
  const fields = Object.getOwnPropertyDescriptors(stock);
  if (!['resource', 'target'].every(key => fields[key]?.enumerable && Object.hasOwn(fields[key], 'value'))) return false;
  if (fields.mineral && (!fields.mineral.enumerable || !Object.hasOwn(fields.mineral, 'value') ||
      stock.resource !== 'ore' || typeof fields.mineral.value !== 'string' || !Object.hasOwn(MINERALS, fields.mineral.value))) return false;
  return ['ore', 'ice'].includes(stock.resource) && Number.isSafeInteger(stock.target) && stock.target >= 1 && stock.target <= 1000;
}
export function stockExtractionSource(source, resource, mineral) {
  if (mineral !== undefined && source?.assay?.id !== mineral) return false;
  return source?.source === 'deposit' && source.kind === resource && ['ore', 'ice'].includes(resource) ||
    resource === 'ore' && source?.source === 'terrain' && ['ore', 'rock'].includes(source.kind);
}

// The selected source can disappear while a different native source remains
// at the same cell. In particular, impact ore can expose underlying rock.
function sourceReason(s, record) {
  const tile = tileAt(s.sites[record.site], positionOf(record)), current = extractionStatus(tile);
  if (current?.source === record.source && current.kind === record.kind) return null;
  if (record.source === 'deposit' && tile?.deposit?.resource === record.kind && tile.deposit.remaining === 0 ||
      record.source === 'building' && tile && !tile.building ||
      record.source === 'terrain' && tile?.terrain === 'ground' && !tile.building) return 'depleted';
  return 'source_changed';
}
function stop(s, record, reason, job = null) {
  if (!record.enabled && record.stopReason === reason) return;
  const before = counts(record); record.enabled = false; record.stopReason = reason;
  emitEvent(s, 'extraction.order.stopped', { ...context(record), job, reason, before, after: counts(record) });
}
function missingJob(s, record) {
  const job = record.jobId, before = counts(record);
  record.jobId = null; record.enabled = false; record.stopReason = 'job_cancelled';
  emitEvent(s, 'extraction.order.cancelled', { ...context(record), job, automatic: true, reason: 'associated_job_missing_or_changed', before, after: counts(record) });
}
export function extractionOrderAt(s, site, x, y, z = 0) {
  return records(s).find(record => record.site === site && record.x === x && record.y === y && record.z === z) || null;
}
// Shared admission preview for single-cell and atomic area configuration.
// Return only detached values; no IDs, registry or events are allocated here.
export function preflightExtractionOrder(s, siteId, x, y, mode, count = undefined, priority = undefined, z = 0, stock = undefined) {
  if (typeof siteId !== 'string' || ![x, y, z].every(Number.isSafeInteger) || !['count', 'exhaust', 'construction', 'stock'].includes(mode) ||
      (mode === 'count' ? !Number.isSafeInteger(count) || count < 1 || count > 1000 : count !== undefined) ||
      (mode === 'stock' ? !validExtractionStock(stock) : stock !== undefined) ||
      priority !== undefined && ![1, 3, 5].includes(priority)) return reject('invalid_extraction_order', 'Choose an extraction mode, its required count or usable stock target, and a valid priority.');
  const site = s.sites[siteId], tile = tileAt(site, { x, y, z }), source = extractionStatus(tile, stock?.mineral ? site : undefined);
  if (!source) return reject('extraction_source_missing', 'Choose an installed cell with a current mineral, terrain or salvage source.');
  if (mode === 'construction' && !(source.source === 'deposit' && source.kind === 'ore' || source.source === 'terrain' && ['ore', 'rock'].includes(source.kind))) return reject('extraction_construction_source', 'Choose an ore deposit, ore terrain or rock for construction.');
  if (mode === 'stock' && !stockExtractionSource(source, stock.resource, stock.mineral)) return reject('extraction_stock_source', 'Choose a source matching the target resource and mineral.');
  const existing = extractionOrderAt(s, siteId, x, y, z);
  if (!existing && records(s).length >= 256) return reject('extraction_order_limit', 'Remove an extraction order before adding another.');
  if (existing?.jobId) {
    const job = s.jobs.find(job => job.id === existing.jobId);
    if (!associated(existing, job)) return reject('extraction_job_missing', 'The associated mining job changed or disappeared; let the order reconcile first.');
    if (source.source !== existing.source || source.kind !== existing.kind) return reject('extraction_source_changed', 'Finish or cancel the active mining job before selecting a different source.');
  }
  const remaining = mode === 'count' ? count : source.source === 'deposit' ? Math.ceil(source.remaining / source.output[source.kind]) : 1;
  const completed = existing?.completed || 0, requested = completed + remaining;
  if (!Number.isSafeInteger(requested) || !Number.isSafeInteger(s.nextId) || s.nextId < 1 || !existing && !Number.isSafeInteger(s.nextId + 1)) return reject('extraction_order_limit', 'The extraction order counters cannot grow further.');
  return { ok: true, remaining, completed, requested, source: source.source, kind: source.kind, priority: priority ?? existing?.priority ?? 3 };
}
export function configureExtractionOrder(s, siteId, x, y, mode, count = undefined, priority = undefined, z = 0, stock = undefined) {
  const plan = preflightExtractionOrder(s, siteId, x, y, mode, count, priority, z, stock);
  if (!plan.ok) return plan;
  const existing = extractionOrderAt(s, siteId, x, y, z), { remaining, completed, requested } = plan;
  const previous = existing ? copy(existing) : null;
  const record = existing || { id: `extraction-order-${s.nextId++}`, site: siteId, x, y, z, enabled: true, mode, requested, remaining, completed, source: plan.source, kind: plan.kind, priority: plan.priority, jobId: null, stopReason: null };
  Object.assign(record, { enabled: true, mode, requested, remaining, source: plan.source, kind: plan.kind, priority: plan.priority, stopReason: null });
  if (mode === 'stock') record.stock = copy(stock); else delete record.stock;
  if (!existing) { s.extractionOrders ??= { schema: 1, orders: [] }; s.extractionOrders.orders.push(record); }
  emitEvent(s, 'extraction.order.configured', { ...context(record), job: record.jobId, previous, next: copy(record), before: previous ? counts(previous) : null, after: counts(record) });
  return { ok: true, order: record.id };
}
export function setExtractionOrderEnabled(s, id, enabled) {
  const record = records(s).find(record => record.id === id);
  if (!record || typeof enabled !== 'boolean') return reject('extraction_order_missing', 'Choose an existing extraction order and whether to enable it.');
  if (enabled && (stopped(record) || !record.remaining || sourceReason(s, record))) return reject('extraction_reconfigure', 'Reconfigure a completed, depleted or changed source before restarting it.');
  if (enabled && record.jobId && !associated(record, s.jobs.find(job => job.id === record.jobId))) return reject('extraction_job_missing', 'The associated mining job changed or disappeared; let the order reconcile first.');
  if (record.enabled === enabled) return { ok: true };
  const previous = record.enabled, before = counts(record); record.enabled = enabled; record.stopReason = enabled ? null : 'paused';
  emitEvent(s, 'extraction.order.enabled', { ...context(record), job: record.jobId, previous, next: enabled, before, after: counts(record) });
  return { ok: true };
}
export function removeExtractionOrder(s, id) {
  const index = records(s).findIndex(record => record.id === id);
  if (index < 0) return reject('extraction_order_missing', 'Choose an existing extraction order.');
  const [record] = s.extractionOrders.orders.splice(index, 1);
  emitEvent(s, 'extraction.order.removed', { ...context(record), job: record.jobId, previous: copy(record), next: null, before: counts(record), after: null });
  return { ok: true };
}
// Keep the rotating slots for unrelated orders. Within one site and stock
// target, let the preferred idle sources compete first for a new shortage.
// This ranks sources only. The stock budget still changes after every job.
export function extractionSourcePlan(s) {
  const all = records(s), offset = all.length ? s.tick % all.length : 0;
  const ordered = all.slice(offset).concat(all.slice(0, offset));
  const groups = new Map(), byOrder = new Map();
  for (const [index, record] of ordered.entries()) {
    if (record.mode !== 'stock') continue;
    const { resource, target, mineral } = record.stock;
    const key = JSON.stringify([record.site, resource, target, mineral]);
    if (!groups.has(key)) groups.set(key, { members: [], slots: [], ready: [], active: 0, depleted: 0 });
    const group = groups.get(key), reason = sourceReason(s, record);
    group.members.push(record);
    if (record.stopReason === 'depleted' || reason === 'depleted') group.depleted++;
    if (record.jobId) {
      if (!reason && associated(record, s.jobs.find(j => j.id === record.jobId))) group.active++;
      continue;
    }
    if (reason || stopped(record) || !record.enabled || !record.remaining || s.jobs.length >= 2000 ||
        !siteWorkAllowed(s, record.site) || !workPlacement(s, record.site, positionOf(record), 'mine').ok) continue;
    group.slots.push(index);
    group.ready.push(record);
  }
  for (const { members, slots, ready, active, depleted } of groups.values()) {
    // Stable sort preserves the existing rotation on equal priority.
    ready.sort((a,b) => b.priority - a.priority);
    ready.forEach((record, i) => { ordered[slots[i]] = record; });
    const candidates = new Set(ready);
    const higher = new Map([1,3,5].map(p => [p, ready.filter(r => r.priority > p).length]));
    for (const record of members) byOrder.set(record, {
      selected: members.length, active, ready: ready.length, depleted,
      bestPriority: ready[0]?.priority ?? null, higherReady: higher.get(record.priority), candidate: candidates.has(record),
    });
  }
  return { ordered, byOrder };
}

export function extractionOrderStatus(s, record, budget = undefined, sourcePlan = undefined) {
  if (!record || !records(s).includes(record)) return null;
  const constructionDemand = record.mode === 'construction' ? constructionExtractionSummary(budget ?? constructionExtractionDemand(s, record.site)) : null;
  const stockDemand = record.mode === 'stock' ? extractionStockDemand(s, record.site, record.stock) : null;
  const stockSources = stockDemand ? (sourcePlan ?? extractionSourcePlan(s)).byOrder.get(record) : null;
  let state, blockedReason = null;
  const job = record.jobId && s.jobs.find(job => job.id === record.jobId), reason = sourceReason(s, record);
  if (record.jobId && !associated(record, job)) { state = 'blocked'; blockedReason = 'Associated mining job is missing or changed'; }
  else if (stopped(record)) state = record.stopReason;
  else if (reason) state = reason;
  else if (job) { state = 'active'; blockedReason = job.blockedReason || (!record.enabled ? 'Active work continues; future batches are paused' : null); }
  else if (!record.remaining) state = 'completed';
  else if (!record.enabled) { state = 'paused'; blockedReason = record.stopReason === 'job_cancelled' ? 'Mining was cancelled; future batches are paused' : 'Future batches are paused'; }
  else if (!siteWorkAllowed(s, record.site)) { state = 'blocked'; blockedReason = 'Resume local field work before scheduling extraction'; }
  else if (s.jobs.length >= 2000) { state = 'blocked'; blockedReason = 'The colony has too many active work orders'; }
  else if (s.jobs.some(job => job.site === record.site && sameCell(job, record) && job.kind === 'mine')) { state = 'blocked'; blockedReason = 'An independent mining job already occupies this cell'; }
  else if (tileAt(s.sites[record.site], positionOf(record))?.fire) { state = 'blocked'; blockedReason = 'Waiting for fire suppression'; }
  else if (constructionDemand && !constructionDemand.refineries) { state = 'blocked'; blockedReason = 'Enable a refinery in construction mode'; }
  else if (constructionDemand && constructionDemand.oreMissing <= 0) { state = 'waiting_construction'; blockedReason = 'Construction ore demand is covered'; }
  else if (stockDemand && stockDemand.missing <= 0) { state = 'waiting_stock'; blockedReason = 'Usable stock target is covered'; }
  else state = 'queued';
  if (state === 'depleted') blockedReason = 'The selected source is exhausted';
  if (state === 'source_changed') blockedReason = 'The selected source changed; reconfigure to select the new source';
  return { ...copy(record), state, blockedReason, ...(constructionDemand ? { constructionDemand } : {}), ...(stockDemand ? { stockDemand, stockSources } : {}) };
}
export function extractionJobValid(s, job) {
  const record = recordForJob(s, job);
  return !record || associated(record, job) && !sourceReason(s, record);
}
export function updateExtractionOrders(s, { order, cancelJob }) {
  const all = records(s);
  for (const record of all) {
    if (record.jobId) {
      const job = s.jobs.find(job => job.id === record.jobId);
      if (!associated(record, job)) missingJob(s, record);
      else if (sourceReason(s, record)) cancelJob(s, job.id, true);
    }
    if (!record.jobId && !stopped(record)) {
      const reason = sourceReason(s, record);
      if (reason) stop(s, record, reason);
      else if (!record.remaining) stop(s, record, 'completed');
    }
  }
  if (!all.length) return;
  let attempts = 0;
  const { ordered, byOrder } = extractionSourcePlan(s);
  for (const record of ordered) {
    if (attempts >= 4 || s.jobs.length >= 2000) break;
    if (!record.enabled || record.jobId || !record.remaining || sourceReason(s, record)) continue;
    const sources = byOrder.get(record);
    if (sources && !sources.candidate) continue;
    // Each admitted job is now a physical mining promise. Recompute for the
    // next selected cell so a single pass cannot schedule the same demand twice.
    const constructionDemand = record.mode === 'construction' ? constructionExtractionSummary(constructionExtractionDemand(s, record.site)) : null;
    if (constructionDemand && (!constructionDemand.refineries || constructionDemand.oreMissing <= 0)) continue;
    const stockDemand = record.mode === 'stock' ? extractionStockDemand(s, record.site, record.stock) : null;
    if (stockDemand && stockDemand.missing <= 0) continue;
    attempts++;
    const result = order(s, record.site, record.x, record.y, 'mine', null, record.z), job = result?.job;
    if (!result?.ok || !associated(record, job) || !s.jobs.includes(job)) continue;
    job.priority = record.priority; record.jobId = job.id;
    emitEvent(s, 'extraction.order.scheduled', {
      ...context(record), job: job.id, before: counts(record), after: counts(record),
      ...(constructionDemand ? { constructionDemand } : {}),
      ...(stockDemand ? { stockDemand, stockSelection: {
        priority: record.priority, readyAtStart: sources.ready, higherAtStart: sources.higherReady,
      } } : {}),
    });
  }
}
export function completeExtractionOrder(s, job, result) {
  const record = recordForJob(s, job);
  if (record && associated(record, job) && record.remaining > 0 && result?.source === record.source && result.kind === record.kind) {
    const before = counts(record); record.remaining--; record.completed++; record.jobId = null;
    emitEvent(s, 'extraction.order.completed', { ...context(record), job: job.id, output: copy(result.output), before, after: counts(record) });
    const reason = sourceReason(s, record);
    if (reason || !record.remaining) stop(s, record, reason || 'completed', job.id);
  }
  // A manual mine can finish or replace a paused policy's selected source.
  // It never contributes to that policy's completed batch counter.
  for (const other of records(s)) if (!other.jobId && !stopped(other) && other.site === job.site && sameCell(other, job)) {
    const reason = sourceReason(s, other); if (reason) stop(s, other, reason, job.id);
  }
}
export function cancelExtractionOrderJob(s, job, automatic) {
  const record = recordForJob(s, job); if (!record) return;
  const before = counts(record), reason = sourceReason(s, record); record.jobId = null;
  if (reason) stop(s, record, reason, job.id);
  else if (!automatic) { record.enabled = false; record.stopReason = 'job_cancelled'; }
  emitEvent(s, 'extraction.order.cancelled', { ...context(record), job: job.id, automatic, reason: reason || (automatic ? 'native_invalidated' : 'player'), before, after: counts(record) });
}
