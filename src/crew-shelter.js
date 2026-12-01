import { crewAreaById, crewAreaStatus, shelterActiveHere, setCrewShelterPhase, cancelCrewAreaPickup } from './crew-areas.js';
import { roomAt, breathable } from './atmosphere.js';
import { thermalSafe } from './thermal.js';
import { passablePosition, crewPathToPosition } from './navigation.js';
import { advanceCrewRoutePositions } from './crew-traversal.js';
import { dropCarriedMaterials } from './construction.js';
import { quantity } from './inventory.js';
import { clearToolPickup } from './tools.js';
import { immobile } from './mobility.js';
import { positionOf, sameCell, tileAt } from './spatial.js';
import { emitEvent, emitInventoryMovement, tileEntityId } from './telemetry.js';

const serviceJobs = new Set(['treat', 'feed', 'hygiene', 'extinguish']);
const recoveryIntents = new Set(['air', 'rest', 'meal', 'temperature']);
const crewOf = (s, crew) => typeof crew === 'string' ? s.crew.find(c => c.id === crew) : crew;

function locationReason(s, c) {
  if (!c?.areaPolicy?.sheltering) return null;
  if (c.health <= 0) return 'dead';
  if (c.site === 'transit') return 'transit';
  const area = crewAreaById(s, c.areaPolicy.shelterArea);
  return area?.site === c.site && s.sites[c.site] ? null : 'away';
}

/** Location changes do not manufacture arrival or clear a pending shelter call. */
export function syncCrewShelterLocation(s, c) {
  const reason = locationReason(s, c);
  if (reason) setCrewShelterPhase(s, c, 'deferred', reason);
}

export function deferCrewShelter(s, c, reason) {
  if (!c?.areaPolicy?.sheltering) return;
  setCrewShelterPhase(s, c, 'deferred', locationReason(s, c) || reason);
}

function safeTargets(s, c) {
  if (!shelterActiveHere(s, c)) return [];
  const area = crewAreaById(s, c.areaPolicy.shelterArea), site = s.sites[c.site];
  return (area?.cells || []).filter(p => {
    if (!passablePosition(site, p) || tileAt(site, p)?.fire) return false;
    const room = roomAt(site, p.x, p.y, p.z);
    return breathable(room) && thermalSafe(room);
  });
}

/** A detached current-condition preview; a safe destination is no endurance claim. */
export function shelterStatus(s, crew) {
  const c = crewOf(s, crew), policy = c?.areaPolicy;
  if (!policy) return { active: false, area: null, phase: 'inactive', reason: null, safeCells: 0, atSafeCell: false, routeAvailable: false };
  const status = crewAreaStatus(s, c);
  const targets = policy.sheltering ? safeTargets(s, c) : [];
  const atSafeCell = targets.some(p => sameCell(p, c));
  const routeAvailable = atSafeCell || targets.length > 0 && crewPathToPosition(s, s.sites[c.site], c, targets) !== null;
  return { active: policy.sheltering, area: status.shelterArea, phase: status.phase, reason: status.reason,
    safeCells: targets.length, atSafeCell, routeAvailable };
}

function releaseIntent(s, c) {
  cancelCrewAreaPickup(s, c);
  clearToolPickup(s, c, 'shelter_order');
  if (c.intent?.type !== 'leisure') return;
  const intent = structuredClone(c.intent);
  if (intent.keepsake) emitEvent(s, 'item.pickup.cancelled', { entity: intent.keepsake.id, actor: c.id, reason: 'shelter_order' });
  c.intent = null;
  emitEvent(s, 'crew.shelter.intent_released', { entity: c.id, actor: c.id, site: `site:${c.site}`,
    tile: tileEntityId(c.site, c.x, c.y, c.z), area: c.areaPolicy.shelterArea, intent, reason: 'shelter_order' });
}

function setDownCargo(s, c) {
  if (!c.carry || !quantity(c.carry)) return;
  const job = c.delivery?.kind === 'job' && s.jobs.find(j => j.id === c.delivery.job && j.site === c.site);
  const cargo = structuredClone(c.carry), from = { entity: c.id, slot: 'carry' };
  const tile = tileEntityId(c.site, c.x, c.y, c.z);
  const to = job ? { entity: job.id, slot: `sources.${job.sources.length}` } : { entity: tile, slot: 'drop' };
  dropCarriedMaterials(s, c);
  emitInventoryMovement(s, cargo, c.id, from, to);
  emitEvent(s, 'crew.shelter.cargo_set_down', { entity: c.id, actor: c.id, site: `site:${c.site}`,
    tile, area: c.areaPolicy.shelterArea, reason: 'shelter_order', cargo, from, to });
}

/** Called after native traversal, emergency care, boarding and personal recovery.
 * No shelter intent is created: the policy holds the order between normal ticks. */
export function actCrewShelter(s, c, site, release) {
  syncCrewShelterLocation(s, c);
  if (!shelterActiveHere(s, c) || site?.id !== c.site) return false;
  // These guards also keep direct callers from replacing physical care custody.
  const carried = s.crew.some(helper => helper.rescue?.carrying && helper.rescue.patient === c.id);
  const reason = c.airlockTraversal ? 'airlock' : c.rescue ? 'rescue' : immobile(c) || carried ? 'care' :
    recoveryIntents.has(c.intent?.type) ? 'recovery' : c.intent?.type === 'sanitation' ? 'hygiene' :
      c.intent?.type === 'medical' ? 'medical' : null;
  if (reason) { deferCrewShelter(s, c, reason); return false; }
  const job = s.jobs.find(j => j.id === c.job);
  if (job && serviceJobs.has(job.kind)) { deferCrewShelter(s, c, 'service_job'); return false; }
  if (job) release(s, c, 'shelter_order');
  releaseIntent(s, c);
  setDownCargo(s, c);
  const targets = safeTargets(s, c);
  if (!targets.length) {
    setCrewShelterPhase(s, c, 'blocked', 'no_safe_cells'); c.activity = 'Shelter area has no safe cells'; return true;
  }
  if (targets.some(p => sameCell(p, c))) {
    setCrewShelterPhase(s, c, 'holding'); c.activity = 'Holding in shelter area'; return true;
  }
  const route = crewPathToPosition(s, site, c, targets);
  if (route === null) {
    setCrewShelterPhase(s, c, 'blocked', 'no_route'); c.activity = 'Shelter area is unreachable'; return true;
  }
  const movement = advanceCrewRoutePositions(s, c, site, [route.at(-1)]);
  if (movement.status === 'blocked') {
    setCrewShelterPhase(s, c, 'blocked', 'no_route'); c.activity = 'Shelter route is blocked';
  } else if (targets.some(p => sameCell(p, positionOf(c)))) {
    setCrewShelterPhase(s, c, 'holding'); c.activity = 'Holding in shelter area';
  } else {
    setCrewShelterPhase(s, c, 'moving');
    c.activity = movement.status === 'waiting_airlock' ? 'Waiting for shelter airlock cycle' : 'Moving to shelter area';
  }
  return true;
}
