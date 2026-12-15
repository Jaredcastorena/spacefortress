import { resourceEntries, addCounts, quantity } from './inventory.js';
import { tileAt } from './spatial.js';
import { shipmentPosition } from './shipment-locations.js';
import { emitEvent } from './telemetry.js';

export const JOB_SUPPLY_RULES = Object.freeze({ schema: 1, defaultEnabled: false, ephemeralPickupPlanning: true, ordinaryHaulingWinsTies: true });
export const JOB_SUPPLY_SCOPES = Object.freeze({
  all: 'All paid jobs', shuttle: 'Shuttle supplies and freight',
});
const shuttleKinds = new Set(['loadShuttle','loadCargo','unloadCargo']);
const paidKinds = new Set(['build', 'repair', 'repairCable', 'repairPipe', 'repairWaterPipe', 'service', 'replaceFuse', 'refit', 'loadShuttle', 'loadCargo', 'unloadCargo', 'chargeCell', 'launchSatellite', 'trade', 'plant', 'waterPlant', 'treat', 'feed', 'hydrate', 'hygiene', 'animalCare', 'animalTreat']);
export const jobSupplyAssistanceEnabled = s => s?.jobSupplyAssistance === true;

export const jobSupplyScope = s => s?.jobSupplyScope === 'shuttle' ? 'shuttle' : 'all';

export function setJobSupplyAssistance(s, enabled, scope='all') {
  if (typeof scope !== 'string' || !Object.hasOwn(JOB_SUPPLY_SCOPES,scope))
    return {ok:false,code:'invalid_supply_scope',message:'Choose all paid jobs or shuttle supplies and freight.'};
  if (typeof enabled !== 'boolean') return { ok: false, message: 'Supply assistance must be enabled or disabled.' };
  const previous = jobSupplyAssistanceEnabled(s);
  const previousScope = jobSupplyScope(s);
  const nextScope = enabled ? scope : 'all';
  if (previous === enabled && previousScope === nextScope) return { ok: true };
  if (nextScope === 'shuttle') s.jobSupplyScope = nextScope; else delete s.jobSupplyScope;
  if (enabled) s.jobSupplyAssistance = true; else delete s.jobSupplyAssistance;
  emitEvent(s, 'logistics.job_supplies.changed', { entity: 'colony', previous, next: enabled, previousScope, scope:nextScope });
  return { ok: true };
}

/** Physical custody only: a job's quoted cost is never another inventory. */
export function jobSupplyStatus(s, j) {
  const reserved = {}, inTransit = {}, staged = {}, carrierIds = [];
  for (const source of j?.sources || []) addCounts(reserved, source.items);
  for (const c of s.crew || []) if (j && c.delivery?.kind === 'job' && c.delivery.job === j.id && quantity(c.carry)) {
    addCounts(inTransit, c.carry); carrierIds.push(c.id);
  }
  addCounts(staged, j?.materials);
  const eligible = !!(j && s.jobs?.includes(j) && paidKinds.has(j.kind) && j.remaining > 0 &&
    (jobSupplyScope(s) === 'all' || shuttleKinds.has(j.kind)) &&
    tileAt(s.sites?.[j.site], shipmentPosition(j)) && resourceEntries(j.cost).some(([, n]) => n > 0) && quantity(reserved));
  return { enabled: jobSupplyAssistanceEnabled(s), eligible, reserved, inTransit, staged, carrierIds };
}

// Freight and flight service have separate inventories. Report the actual
// parcels for each active job, even after assistance has been switched off.
export function shuttleSupplyTeams(s,siteId) {
  return (s.jobs ?? []).filter(j => j.site === siteId && shuttleKinds.has(j.kind))
    .map(j => ({jobId:j.id,kind:j.kind,assignedId:j.worker ?? null,...jobSupplyStatus(s,j)}));
}
