import { CULTIVATION } from './flora-data.js';
import { gatheringEligibility, wateringEligibility, gatheringJobValid, cultivationJobValid } from './flora.js';
import { constructionSupplyPreview, siteWorkAllowed } from './construction.js';
import { workPlacement } from './construction-placement.js';
import { crewPathToPosition } from './navigation.js';
import { tileAt, positionOf, sameCell, horizontalNeighbors, tileEntityId } from './spatial.js';
import { emitEvent } from './telemetry.js';

const records = s => s.cultivationOrders?.orders || [];
const speciesAllowed = species => ['fungalcap', 'sunberry'].includes(species);
const copy = value => structuredClone(value);
const reject = (code, message) => ({ ok: false, code, message });
const sequence = (value, prefix) => typeof value === 'string' && new RegExp(`^${prefix}-[1-9]\\d*$`).test(value) && Number.isSafeInteger(Number(value.slice(prefix.length + 1))) ? Number(value.slice(prefix.length + 1)) : null;
const context = record => ({ entity: record.id, order: record.id, site: `site:${record.site}`, target: tileEntityId(record.site, record.x, record.y, record.z) });
const associated = (record, job) => !!job && ['gather', 'waterPlant'].includes(job.kind) && job.building === null && job.site === record.site &&
  sameCell(positionOf(job), positionOf(record)) && job.plantSpecies === record.species && job.plantGeneration === record.generation;
const recordForJob = (s, job) => records(s).find(record => record.jobId === job?.id);

function currentPlant(s, target, species) {
  const site = s.sites[target.site], tile = tileAt(site, positionOf(target)), patch = tile?.flora?.[species];
  if (!speciesAllowed(species) || patch?.origin !== 'cultivated') return null;
  const generation = sequence(patch.generation, 'job');
  if (generation === null || generation >= s.nextId) return null;
  const eligible = wateringEligibility(s, site, tile, species);
  // Fire is a temporary work blocker until the native flora update removes
  // the patch. Removed/covered/destroyed beds already lack a usable source.
  if (['missing_bed', 'terrain', 'building', 'planter_damaged'].includes(eligible.code)) return null;
  return patch;
}
const plantChanged = (s, record) => currentPlant(s, record, record.species)?.generation !== record.generation;

function stop(s, record, reason, { clearJob = false, automatic = undefined, detail = undefined } = {}) {
  const previous = copy(record), job = record.jobId;
  if (clearJob) record.jobId = null;
  record.enabled = false; record.stopReason = reason;
  if (previous.enabled === record.enabled && previous.stopReason === reason && previous.jobId === record.jobId) return;
  emitEvent(s, 'cultivation.order.stopped', { ...context(record), job, reason, previous, next: copy(record),
    ...(automatic === undefined ? {} : { automatic }), ...(detail ? { detail } : {}) });
}

export function cultivationOrderAt(s, site, x, y, z = 0) {
  return records(s).find(record => record.site === site && record.x === x && record.y === y && record.z === z) || null;
}

// Configuration pins an already-planted generation. It never plants a bed,
// adopts manual work, or changes an existing native reservation or priority.
export function configureCultivationOrder(s, site, x, y, species, water, harvest, priority = 3, z = 0) {
  if (typeof site !== 'string' || !Object.hasOwn(s.sites, site) || ![x, y, z].every(Number.isSafeInteger) || !tileAt(s.sites[site], { x, y, z }))
    return reject('invalid_cultivation_target', 'Choose an existing tile and floor for this cultivated bed.');
  if (!speciesAllowed(species) || typeof water !== 'boolean' || typeof harvest !== 'boolean' || !water && !harvest || ![1, 3, 5].includes(priority))
    return reject('invalid_cultivation_order', 'Choose a cultivated food species, watering or harvest, and a low, normal or high priority.');
  const target = { site, x, y, z }, patch = currentPlant(s, target, species), existing = cultivationOrderAt(s, site, x, y, z);
  if (!patch) return reject('cultivation_source_missing', 'Choose an existing cultivated fungalcap or sunberry bed.');
  if (existing?.jobId) {
    const job = s.jobs.find(job => job.id === existing.jobId);
    if (!associated(existing, job)) return reject('cultivation_job_missing', 'Let the order reconcile its missing or changed native job first.');
    if (existing.species !== species || existing.generation !== patch.generation)
      return reject('cultivation_source_changed', 'Finish or cancel the linked work before selecting a replacement bed.');
  }
  if (!existing && records(s).length >= 256 || !Number.isSafeInteger(s.nextId) || s.nextId < 1 || !existing && !Number.isSafeInteger(s.nextId + 1))
    return reject('cultivation_order_limit', 'Remove an automatic tending order before adding another.');
  const previous = existing ? copy(existing) : null;
  const record = existing || { id: `cultivation-order-${s.nextId++}`, ...target, species, generation: patch.generation,
    enabled: true, water, harvest, priority, jobId: null, stopReason: null };
  Object.assign(record, { species, generation: patch.generation, enabled: true, water, harvest, priority, stopReason: null });
  if (!existing) { s.cultivationOrders ??= { schema: 1, orders: [] }; s.cultivationOrders.orders.push(record); }
  emitEvent(s, 'cultivation.order.configured', { ...context(record), job: record.jobId, previous, next: copy(record) });
  return { ok: true, order: record.id };
}

export function setCultivationOrderEnabled(s, id, enabled) {
  const record = records(s).find(record => record.id === id);
  if (!record || typeof enabled !== 'boolean') return reject('cultivation_order_missing', 'Choose an existing tending order and whether to enable it.');
  if (enabled && plantChanged(s, record)) return reject('cultivation_source_changed', 'Reconfigure the order to select the replacement cultivated bed.');
  if (enabled && record.jobId && !associated(record, s.jobs.find(job => job.id === record.jobId)))
    return reject('cultivation_job_missing', 'Let the order reconcile its missing or changed native job first.');
  if (record.enabled === enabled) return { ok: true, order: record.id };
  const previous = copy(record); record.enabled = enabled; if (enabled) record.stopReason = null;
  emitEvent(s, 'cultivation.order.enabled', { ...context(record), job: record.jobId, previous, next: copy(record) });
  return { ok: true, order: record.id };
}

export function removeCultivationOrder(s, id) {
  const index = records(s).findIndex(record => record.id === id);
  if (index < 0) return reject('cultivation_order_missing', 'Choose an existing automatic tending order.');
  const [record] = s.cultivationOrders.orders.splice(index, 1);
  emitEvent(s, 'cultivation.order.removed', { ...context(record), job: record.jobId, previous: copy(record), next: null });
  return { ok: true, order: record.id };
}

function pendingWork(s, record) {
  const site = s.sites[record.site], target = positionOf(record), tile = tileAt(site, target), patch = tile.flora[record.species];
  const nextKind = record.harvest && patch.biomass >= 100 ? 'gather'
    : record.water && patch.moisture <= CULTIVATION.moistureCapacity - CULTIVATION.waterDose ? 'waterPlant' : null;
  if (!nextKind) return { state: 'growing', blockedReason: 'Waiting for growth or room for a full watering dose.', nextKind: null };
  const blocked = message => ({ state: 'blocked', blockedReason: message, nextKind });
  const eligible = (nextKind === 'gather' ? gatheringEligibility : wateringEligibility)(s, site, tile, record.species);
  if (!eligible.ok) return blocked(eligible.message);
  if (s.jobs.length >= 2000) return blocked('The colony has too many active work orders.');
  if (!siteWorkAllowed(s, record.site)) return blocked('Waiting for living crew with work access at this site.');
  const placement = workPlacement(s, record.site, target, nextKind, record.species);
  if (!placement.ok) return blocked(placement.message);
  if (!s.crew.some(crew => crew.site === record.site && crew.health > 0 && crewPathToPosition(s, site, crew, horizontalNeighbors(target)) !== null))
    return blocked('No crew can reach this cultivated bed.');
  if (nextKind === 'waterPlant' && !constructionSupplyPreview(s, record.site, record.x, record.y, { water: CULTIVATION.waterDose }, record.z).ready)
    return blocked('Not enough reachable, unreserved public water for a full watering dose.');
  return { state: 'queued', blockedReason: null, nextKind };
}

export function cultivationOrderStatus(s, record) {
  if (!record || !records(s).includes(record)) return null;
  const job = record.jobId && s.jobs.find(job => job.id === record.jobId);
  let status;
  if (plantChanged(s, record)) status = { state: 'plant_changed', blockedReason: 'The selected cultivated bed changed; reconfigure to select its replacement.', nextKind: null };
  else if (record.jobId && !associated(record, job)) status = { state: 'blocked', blockedReason: 'The linked tending job is missing or changed.', nextKind: null };
  else if (job) status = { state: 'active', blockedReason: job.blockedReason || (!record.enabled ? 'Native work continues; future tending is paused.' : null), nextKind: job.kind };
  else if (!record.enabled) status = { state: 'paused', blockedReason: record.stopReason === 'job_cancelled' ? 'The tending job was cancelled; enable the order to resume.' : 'Automatic tending is paused.', nextKind: null };
  else status = pendingWork(s, record);
  return { ...copy(record), ...status };
}

export function updateCultivationOrders(s, { order, cancelJob }) {
  const all = records(s);
  for (const record of all) {
    const changed = plantChanged(s, record);
    if (record.jobId) {
      const job = s.jobs.find(job => job.id === record.jobId);
      if (!associated(record, job)) stop(s, record, changed ? 'plant_changed' : 'job_cancelled', { clearJob: true, automatic: true, detail: 'associated_job_missing_or_changed' });
      else if (changed) {
        cancelJob(s, job.id, true);
        // Native cancellation normally calls our hook. A caller that only
        // removes invalid native work still cannot leave a success-like gap.
        if (record.jobId === job.id) stop(s, record, 'plant_changed', { clearJob: !s.jobs.includes(job), automatic: true });
      }
    }
    if (!record.jobId && changed) stop(s, record, 'plant_changed');
  }
  if (!all.length) return;
  let attempts = 0;
  const offset = s.tick % all.length;
  for (let i = 0; i < all.length && attempts < 4; i++) {
    const record = all[(offset + i) % all.length];
    if (!record.enabled || record.jobId || plantChanged(s, record)) continue;
    // Route and supply previews spend the same bounded budget as admission.
    attempts++;
    const ready = pendingWork(s, record);
    if (ready.state !== 'queued') continue;
    if (s.jobs.length >= 2000) break;
    const prior = new Set(s.jobs.map(job => job.id));
    const result = order(s, record.site, record.x, record.y, ready.nextKind, record.species, record.z), job = result?.job;
    const id = sequence(job?.id, 'job');
    if (!result?.ok || !associated(record, job) || job.kind !== ready.nextKind || !s.jobs.includes(job) || prior.has(job.id) || id === null || id >= s.nextId ||
        id <= sequence(record.id, 'cultivation-order') || id <= sequence(record.generation, 'job') ||
        !(job.kind === 'gather' ? gatheringJobValid(s, job) : cultivationJobValid(s, job))) continue;
    const previous = copy(record); job.priority = record.priority; record.jobId = job.id;
    emitEvent(s, 'cultivation.order.scheduled', { ...context(record), job: job.id, kind: job.kind, previous, next: copy(record) });
  }
}

// The simulation calls this only after the corresponding native flora commit
// succeeds. A disappeared job alone never reports completed tending.
export function completeCultivationOrder(s, job) {
  const record = recordForJob(s, job);
  if (!record || !associated(record, job)) return;
  const previous = copy(record); record.jobId = null;
  emitEvent(s, 'cultivation.order.completed', { ...context(record), job: job.id, kind: job.kind, previous, next: copy(record) });
  if (plantChanged(s, record)) stop(s, record, 'plant_changed');
}

export function cancelCultivationOrderJob(s, job, automatic) {
  const record = recordForJob(s, job);
  if (!record) return;
  if (plantChanged(s, record)) stop(s, record, 'plant_changed', { clearJob: true, automatic });
  else if (!automatic) stop(s, record, 'job_cancelled', { clearJob: true, automatic: false });
  else {
    const previous = copy(record); record.jobId = null;
    emitEvent(s, 'cultivation.order.stopped', { ...context(record), job: job.id, automatic: true, reason: 'native_invalidated', previous, next: copy(record) });
  }
}
