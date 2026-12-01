import { RESOURCES } from './data.js';
import { fitAmount } from './item-lots.js';
import { addCounts, quantity, stores } from './inventory.js';
import { constructionResources, reachableConstructionSupplyLocations } from './construction.js';
import { availableInventory, incomingInventory } from './inventory-reservations.js';
import { freightRequest, freightStatus } from './freight.js';
import { shuttlePresence } from './outposts.js';
import { routeDefinition } from './region.js';
import { shipmentPosition } from './shipment-locations.js';
import { departureTarget } from './preflight.js';
import { expeditionLaunchBlock, selectExpeditionCrew } from './expedition-readiness.js';

export const SUPPLY_RESOURCE_ORDER = Object.freeze(['air', 'food', 'water', 'medicine', 'fuel', 'components', 'alloy', 'ice', 'ore', 'cells', 'tools', 'keepsakes', 'waste', 'fertilizer']);
const EPSILON = 1e-8;
const counts = () => Object.fromEntries(RESOURCES.map(resource => [resource, 0]));
const amount = (items, resource) => Number.isFinite(items?.[resource]) ? Math.max(0, items[resource]) : 0;
const active = run => !!run && !['complete', 'interrupted', 'cancelled'].includes(run.phase);
const remaining = (target, actual) => Math.max(0, target - actual) > EPSILON ? target - actual : 0;

function jobContents(s, job, target) {
  // Every parcel moves between these owners. The requested job cost is never
  // another parcel, and recovery drops remain within the exact job's sources.
  addCounts(target, job.materials);
  for (const source of job.sources) addCounts(target, source.items);
  for (const crew of s.crew) if (crew.delivery?.kind === 'job' && crew.delivery.job === job.id) addCounts(target, crew.carry || {});
}

function inboundCounts(s, siteId) {
  const total = counts(), counted = new Set();
  for (const job of s.jobs) if (job.site === siteId && job.kind === 'unloadCargo') {
    jobContents(s, job, total); counted.add(job.id);
  }
  const run = s.supplyRun;
  if (!active(run) || run.site !== siteId) return total;
  if (run.phase === 'loading') {
    const job = s.jobs.find(job => job.id === run.jobId && job.kind === 'loadCargo' && job.site === 'surface');
    if (job && !counted.has(job.id)) jobContents(s, job, total);
  } else if (['preparing', 'outbound', 'unloading'].includes(run.phase) && run.jobId === null) {
    for (const resource of RESOURCES) total[resource] += Math.min(amount(run.items, resource), amount(s.shuttle.freight, resource));
  }
  return total;
}

// Quantities are detached observations, not inventories or future production.
// Local stock covers the whole site; only home exportability promises the same
// source-route test that the native reservation will apply at dispatch time.
export function supplyPolicyPreview(s, policy) {
  const result = { localAvailable: counts(), localStockTransit: counts(), inboundFreight: counts(), effectiveStock: counts(),
    homeReachable: counts(), serviceGap: counts(), exportable: counts(), deficit: counts(), manifest: {}, free: 0, blocked: null, message: '' };
  const stop = (blocked, message) => Object.assign(result, { blocked, message });
  const siteId = policy?.site;
  if (typeof siteId !== 'string' || siteId === 'surface' || !Object.hasOwn(s.sites, siteId) || !routeDefinition(s, siteId)?.fuel)
    return stop('invalid_destination', 'Choose a known remote destination with an existing dock.');
  result.localAvailable = constructionResources(s, siteId);
  for (const tile of stores(s, siteId)) for (const resource of RESOURCES)
    result.localStockTransit[resource] += incomingInventory(s, siteId, { kind: 'stock', target: shipmentPosition(tile) }, resource);
  result.inboundFreight = inboundCounts(s, siteId);
  for (const resource of RESOURCES) {
    result.effectiveStock[resource] = result.localAvailable[resource] + result.localStockTransit[resource] + result.inboundFreight[resource];
    result.deficit[resource] = remaining(amount(policy.targets, resource), result.effectiveStock[resource]);
  }
  const home = shuttlePresence(s, 'surface').terminal;
  if (home) for (const { t, kind } of reachableConstructionSupplyLocations(s, 'surface', home.x, home.y)) for (const resource of RESOURCES)
    result.homeReachable[resource] += availableInventory(s, 'surface', shipmentPosition(t), kind, resource);
  const ids = Array.isArray(policy.crewIds) ? policy.crewIds : [], crew = ids.map(id => s.crew.find(c => c.id === id));
  if (crew.length && crew.every(Boolean)) {
    const target = departureTarget(s, siteId, crew);
    for (const resource of RESOURCES) result.serviceGap[resource] = remaining(amount(target, resource), amount(s.shuttle.supplies, resource));
  }
  for (const resource of RESOURCES)
    result.exportable[resource] = remaining(result.homeReachable[resource], amount(policy.homeReserve, resource) + result.serviceGap[resource]);
  result.free = freightStatus(s).free;
  let free = result.free;
  for (const resource of SUPPLY_RESOURCE_ORDER) {
    const n = fitAmount(resource, Math.min(result.deficit[resource], result.exportable[resource]), free);
    if (n > EPSILON) { result.manifest[resource] = n; free = Math.max(0, free - n); }
  }
  const destination = shuttlePresence(s, siteId).terminal;
  if (!destination || destination.condition <= 0) return stop('terminal_unavailable', 'The destination needs an existing usable dock.');
  if (!quantity(result.deficit)) return stop('target_met', 'Available supplies and committed deliveries cover this target.');
  if (result.free <= EPSILON) return stop('freight_capacity', 'The shuttle has no free hold capacity.');
  if (!quantity(result.manifest)) {
    const canSupply = RESOURCES.some(resource => Math.min(result.deficit[resource], result.exportable[resource]) > EPSILON);
    if (canSupply) return stop('freight_capacity', 'The remaining hold space cannot fit a whole cargo item.');
    return stop('home_reserve', 'No exportable supplies remain above home reserves and departure needs.');
  }
  // Cargo of one resource cannot fund a shortage of another departure supply.
  // Automatic orders require the entire current native service target to be
  // fundable before reserving their manifest; later crew needs may still change.
  const missingService = RESOURCES.filter(resource => result.serviceGap[resource] > result.homeReachable[resource] + EPSILON);
  if (missingService.length) return stop('departure_supplies', `Home stock cannot fund departure supplies: ${missingService.join(', ')}.`);
  if (!Array.isArray(policy.crewIds)) return stop('invalid_crew_selection', 'Select the crew for this supply order.');
  const selected = selectExpeditionCrew(s, policy.crewIds, siteId);
  if (!selected.ok) return stop(selected.code, selected.message);
  const blocked = expeditionLaunchBlock(s, siteId);
  if (blocked) return stop(blocked.code, blocked.message);
  const request = freightRequest(s, 'surface', 'loadCargo', result.manifest);
  if (!request.ok) return stop(request.code, request.message);
  result.message = 'Ready to load this finite supply manifest.';
  return result;
}
