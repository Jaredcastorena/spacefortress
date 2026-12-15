import { BUILDINGS } from './data.js';
import { MATERIALS } from './material-data.js';
import { constructionSpec, structuralBuilding } from './materials.js';
import { constructionPlacement, constructionWorkReady, requiresConstructionFloor } from './construction-placement.js';
import { constructionSupplyPreview } from './construction.js';
import { sameCell, tileAt, tileEntityId } from './spatial.js';
import { emitEvent } from './telemetry.js';

const records = s => s.constructionPlans?.plans || [];
const copy = value => structuredClone(value);
const reject = (code, message) => ({ ok: false, code, message });
const context = record => ({ entity: record.id, plan: record.id, site: `site:${record.site}`, target: tileEntityId(record.site, record.x, record.y, record.z) });
const workClaims = new Set(['work_reserved', 'stair_endpoint_reserved', 'riser_reserved']);

export function constructionPlansAt(s, site, x, y, z = 0) {
  return records(s).filter(record => record.site === site && record.x === x && record.y === y && record.z === z);
}
export function constructionPlanAt(s, site, x, y, z = 0) {
  return constructionPlansAt(s, site, x, y, z)[0] || null;
}
const floorJobAt = (s, site, target) => s.jobs.find(job => job.kind === 'build' && job.building === 'floor' && job.site === site && sameCell(job, target)) || null;
function foundationAt(s, site, target) {
  const plan = constructionPlansAt(s, site, target.x, target.y, target.z).find(record => record.building === 'floor') || null;
  const job = floorJobAt(s, site, target);
  return { plan, job, state: job ? 'active' : plan ? 'planned' : 'missing', material: job?.material ?? plan?.material ?? null };
}
// Only the exact paid floor job is absent in its projected completed state.
// Other work, source claims, staged goods and all physical terrain stay visible.
function placementAfterFloor(s, siteId, target, building, material, foundationMaterial = 'alloy') {
  const site = s.sites[siteId], tile = tileAt(site, target), floorJob = floorJobAt(s, siteId, target);
  const workState = floorJob ? { ...s, jobs: s.jobs.filter(job => job !== floorJob) } : s;
  const floor = constructionPlacement(workState, siteId, target.x, target.y, 'floor', target.z, floorJob?.material ?? foundationMaterial);
  if (!floor.ok) return floor;
  const projectedSite = { ...site, tiles: site.tiles.map(current => current === tile ? { ...tile, terrain: 'floor' } : current) };
  const projected = { ...workState, sites: { ...s.sites, [siteId]: projectedSite } };
  return constructionPlacement(projected, siteId, target.x, target.y, building, target.z, material);
}
const compatiblePlan = (existing, building) => existing.building === 'floor' && requiresConstructionFloor(building) || building === 'floor' && requiresConstructionFloor(existing.building);
function preparePlan(s, site, x, y, building, z = 0, material = undefined, priority = 3, foundation = undefined) {
  if (![1, 3, 5].includes(priority)) return reject('invalid_construction_priority', 'Choose a low, normal or high construction priority.');
  if (foundation !== undefined && (typeof foundation !== 'string' || !Object.hasOwn(MATERIALS, foundation) || !requiresConstructionFloor(building))) return reject('invalid_construction_foundation', 'Choose an alloy or composite floor for equipment that requires a habitat floor.');
  const target = {x, y, z}, tile = tileAt(s.sites[site], target), existing = constructionPlansAt(s, site, x, y, z);
  if (existing.some(record => !compatiblePlan(record, building))) return reject('construction_plan_exists', 'A construction plan already occupies this layer of the tile.');
  const needsFoundation = foundation !== undefined && tile?.terrain !== 'floor';
  const parent = needsFoundation ? foundationAt(s, site, target) : {plan: null, job: null, material: null};
  const placement = needsFoundation ? placementAfterFloor(s, site, target, building, material, parent.material ?? foundation) : constructionPlacement(s, site, x, y, building, z, material);
  if (!placement.ok) return placement;
  const addFloor = needsFoundation && !parent.plan && !parent.job, count = addFloor ? 2 : 1;
  if (records(s).length + count > 256) return reject('construction_plan_limit', 'Remove or start a pending plan before adding another.');
  if (!Number.isSafeInteger(s.nextId) || s.nextId < 1 || !Number.isSafeInteger(s.nextId + count)) return reject('construction_plan_limit', 'The construction plan counter cannot grow further.');
  const make = (offset, selectedBuilding, selectedMaterial) => ({ id: `construction-plan-${s.nextId + offset}`, site, x, y, z, building: selectedBuilding, material: selectedMaterial, priority, enabled: true });
  const foundationPlan = addFloor ? make(0, 'floor', foundation) : parent.plan;
  const plan = make(addFloor ? 1 : 0, building, placement.material), added = addFloor ? [foundationPlan, plan] : [plan];
  const created = added.map(record => record.id), kept = [parent.plan?.id, parent.job?.id].filter(Boolean);
  const foundationEvent = foundation === undefined ? null : {
    ...context(plan), foundationPlan: foundationPlan?.id ?? null, foundationJob: parent.job?.id ?? null,
    foundationMaterial: needsFoundation ? parent.job?.material ?? foundationPlan?.material ?? null : null,
    created: [...created], kept: [...kept],
  };
  return { ok:true, added, foundationEvent,
    result:{ ok:true, plan, foundationPlan, foundationJob:parent.job?.id ?? null, created, kept } };
}

function commitPlan(s, {added, foundationEvent, result}) {
  s.nextId += added.length;
  s.constructionPlans ??= { schema: 1, plans: [] };
  s.constructionPlans.plans.push(...added);
  for (const record of added) emitEvent(s, 'construction.plan.created', { ...context(record), before: null, after: copy(record) });
  if (foundationEvent) emitEvent(s, 'construction.foundation.planned', foundationEvent);
  return result;
}

export function createConstructionPlan(s, ...args) {
  const prepared = preparePlan(s, ...args);
  return prepared.ok ? commitPlan(s, prepared) : prepared;
}

// Use the same admission rules and ID sequence for a preview and a real group.
// No live plans or events are published until the last placement also fits.
export function constructionPlanGroup(s, site, placements, commit = false) {
  const plans = [...records(s)], staged = { ...s, constructionPlans:{ schema:1, plans } };
  const prepared = [], cost = {}, created = [];
  for (const { x, y, z, building, floor } of placements) {
    const next = preparePlan(staged, site, x, y, building, z, undefined, 3, floor ? 'alloy' : undefined);
    if (!next.ok) return next;
    prepared.push(next);
    plans.push(...next.added);
    staged.nextId += next.added.length;
    for (const record of next.added) {
      created.push(record.id);
      const spec = constructionSpec(record.building, record.material ?? undefined);
      for (const [item,n] of Object.entries(spec.cost)) cost[item] = (cost[item] ?? 0) + n;
    }
  }
  if (commit) for (const next of prepared) commitPlan(s, next);
  return { ok:true, created, cost };
}
export function setConstructionPlanEnabled(s, planId, enabled) {
  const plan = records(s).find(record => record.id === planId);
  if (!plan || typeof enabled !== 'boolean') return reject('construction_plan_missing', 'Choose an existing construction plan and whether to enable it.');
  if (plan.enabled === enabled) return { ok: true };
  const before = copy(plan); plan.enabled = enabled;
  emitEvent(s, 'construction.plan.enabled', { ...context(plan), before, after: copy(plan) });
  return { ok: true };
}
export function removeConstructionPlan(s, planId) {
  const index = records(s).findIndex(record => record.id === planId);
  if (index < 0) return reject('construction_plan_missing', 'Choose an existing construction plan.');
  const [plan] = s.constructionPlans.plans.splice(index, 1);
  emitEvent(s, 'construction.plan.removed', { ...context(plan), before: copy(plan), after: null });
  return { ok: true };
}
export function constructionPlanStatus(s, record) {
  if (!record) return null;
  const validBuilding = typeof record.building === 'string' && Object.hasOwn(BUILDINGS, record.building);
  const cost = validBuilding ? constructionSpec(record.building, record.material ?? undefined).cost : {};
  const supply = constructionSupplyPreview(s, record.site, record.x, record.y, cost, record.z);
  const tile = tileAt(s.sites[record.site], record), needsFoundation = requiresConstructionFloor(record.building) && tile?.terrain !== 'floor';
  const parent = needsFoundation ? foundationAt(s, record.site, record) : null;
  const foundation = parent ? { state: parent.state, plan: parent.plan?.id ?? null, job: parent.job?.id ?? null, material: parent.material } : null;
  const result = { ...copy(record), state: 'ready', blockedReason: null, code: null, cost: { ...cost }, available: { ...supply.available }, foundation };
  const blocked = (state, code, message) => Object.assign(result, { state, code, blockedReason: message });
  if (!record.enabled) return blocked('paused', 'construction_plan_paused', 'Construction plan paused.');
  if (s.jobs.length >= 2000) return blocked('waiting', 'construction_job_limit', 'The colony has too many active work orders.');
  const placement = needsFoundation ? placementAfterFloor(s, record.site, record, record.building, record.material ?? undefined, parent.material ?? 'alloy') : constructionPlacement(s, record.site, record.x, record.y, record.building, record.z, record.material ?? undefined);
  if (!placement.ok) return blocked(workClaims.has(placement.code) ? 'waiting' : 'blocked', placement.code || 'construction_blocked', placement.message);
  if (needsFoundation) return blocked('waiting', 'construction_floor_required', 'Waiting for a paid habitat floor before equipment construction.');
  const work = constructionWorkReady(s, record.site, record);
  if (!work.ok) return blocked('waiting', work.code, work.message);
  if (!supply.ready) return blocked('waiting', 'construction_supplies', 'Not enough reachable supplies in depots or loose piles.');
  return result;
}
// Plans own no paid work. A successful native admission is their only handoff;
// later job cancellation, completion or disappearance cannot recreate a plan.
export function updateConstructionPlans(s, { order }) {
  const all = [...records(s)];
  if (!all.length) return;
  let attempts = 0;
  const offset = s.tick % all.length;
  for (let i = 0; i < all.length && attempts < 4; i++) {
    const plan = all[(offset + i) % all.length];
    if (!plan.enabled) continue;
    if (s.jobs.length >= 2000) break;
    attempts++;
    const existingJobs = new Set(s.jobs.map(job => job.id));
    const result = order(s, plan.site, plan.x, plan.y, 'build', plan.building, plan.z, plan.material ?? undefined), job = result?.job;
    if (!result?.ok || !s.jobs.includes(job) || existingJobs.has(job.id) || job.kind !== 'build' || job.site !== plan.site || !sameCell(job, plan) || job.building !== plan.building ||
        (structuralBuilding(plan.building) ? job.material !== plan.material : job.material !== undefined)) continue;
    const index = records(s).indexOf(plan);
    if (index < 0) continue;
    job.priority = plan.priority;
    s.constructionPlans.plans.splice(index, 1);
    emitEvent(s, 'construction.plan.started', { ...context(plan), job: job.id, cost: { ...job.cost }, before: copy(plan), after: null });
  }
}
