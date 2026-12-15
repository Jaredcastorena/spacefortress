import { constructionMaterialDeliveries, constructionProductionDemand, constructionStockTransit } from './construction-demand.js';
import { RECIPES, RESOURCES } from './data.js';
import { fitAmount, ITEM_RESOURCES } from './item-lots.js';
import { addCounts, quantity, stores } from './inventory.js';
import { constructionResources, constructionSupplyLocations, reachableConstructionSupplyLocations } from './construction.js';
import { inventoryAt, availableInventory, availableItemInventory, incomingInventory, inventoryPosition, outgoingWithdrawalInventory, sameInventoryLocation } from './inventory-reservations.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { oreGrade } from './depot-ore-filters.js';
import { MINERALS } from './mineral-laws.js';
import { depotWithdrawalBudget, depotWithdrawalPermitted } from './depot-reserves.js';
import { withdrawableItemInventory, planItemWithdrawal } from './item-holds.js';
import { positionOf, tileAt } from './spatial.js';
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

function jobContents(s, job, target, matches, manifest) {
  // Every parcel moves between these owners. The requested job cost is never
  // another parcel, and recovery drops remain within the exact job's sources.
  const cargo = matches ? {} : target;
  let pure = true;
  function include(inventory) {
    addCounts(cargo, inventory);
    if (matches && !matches(inventory)) pure = false;
  }
  include(job.materials);
  for (const source of job.sources) include(source.items);
  for (const crew of s.crew) if (crew.delivery?.kind === 'job' && crew.delivery.job === job.id) include(crew.carry);
  if (!matches) return;
  // The job stages as one blend. Loading also mixes with anything already
  // aboard, but none of that older cargo is an extra inbound commitment.
  if (cargo.ore) {
    if (!pure || (job.kind === 'loadCargo' && !matches(s.shuttle?.freight))) cargo.ore = 0;
    else if (manifest || job.kind === 'loadCargo') cargo.ore = Math.min(cargo.ore, amount(manifest, 'ore'));
  }
  addCounts(target, cargo);
}

// Cargo and service stores have different owners. Loading jobs have already
// removed their parcels from free stock, even before the first pickup.
export function activeFlightService(s, resource) {
  const run = s.supplyRun, departure = s.departure;
  if (s.version < 141 || s.mission || !run ||
      !['loading', 'preparing'].includes(run.phase)) return null;
  const policy = s.supplyPolicies?.orders.find(p => p.enabled && p.runId === run.id && p.site === run.site);
  if (!policy) return null;

  // A policy edit changes future trips only. Before preflight the named
  // passengers' suit levels can change. Afterward use the actual loading
  // target, including any margin increases made during boarding.
  const crew = run.crewIds.map(id => s.crew.find(c => c.id === id));
  if (!crew.length || crew.some(c => !c || c.site !== 'surface' || c.health <= 0)) return null;
  if (departure && (run.phase !== 'preparing' || departure.site !== run.site ||
      departure.crew.length !== crew.length || crew.some((c,i) => departure.crew[i] !== c.id))) return null;
  const target = departure ? departure.target : departureTarget(s, run.site, crew);
  const loading = {};
  if (departure) {
    for (const job of s.jobs) {
      if (job.kind === 'loadShuttle' && job.site === 'surface') jobContents(s, job, loading);
    }
  }
  const required = amount(target, resource), aboard = amount(s.shuttle.supplies, resource);
  const committed = amount(loading, resource);
  return { policyId: policy.id, service: {
    runId: run.id, site: run.site, phase: run.phase, required, aboard, committed,
    remaining: remaining(required, aboard + committed),
  }};
}

export function inboundSupplyCounts(s, siteId, mineral = undefined) {
  const total = counts(), counted = new Set(), run = s.supplyRun;
  const matches = mineral === undefined ? null : inventory => !amount(inventory, 'ore') ||
    (Object.hasOwn(MINERALS, mineral) && oreGrade(inventory) === mineral);
  function onboard(manifest) {
    const freight = s.shuttle.freight;
    for (const resource of RESOURCES) {
      if (resource === 'ore' && matches && !matches(freight)) continue;
      total[resource] += Math.min(amount(manifest, resource), amount(freight, resource));
    }
  }
  for (const job of s.jobs) if (job.site === siteId && job.kind === 'unloadCargo') {
    jobContents(s, job, total, matches, job.cost); counted.add(job.id);
  }
  if (siteId === 'surface' && active(run) && run.returnFreight) {
    if (run.phase === 'loading_return') {
      const job = s.jobs.find(job => job.id === run.jobId && job.kind === 'loadCargo' && job.site === run.site);
      if (job && !counted.has(job.id)) jobContents(s, job, total, matches, run.returnFreight.items);
    } else if (['returning', 'unloading_home'].includes(run.phase) && run.jobId === null) {
      onboard(run.returnFreight.items);
    }
    return total;
  }
  if (!active(run) || run.site !== siteId) return total;
  if (run.phase === 'loading') {
    const job = s.jobs.find(job => job.id === run.jobId && job.kind === 'loadCargo' && job.site === 'surface');
    if (job && !counted.has(job.id)) jobContents(s, job, total, matches, run.items);
  } else if (['preparing', 'outbound', 'unloading'].includes(run.phase) && run.jobId === null) {
    onboard(run.items);
  }
  return total;
}

// Shared by raw-stock extraction and workshop water orders. This is a
// site-wide forecast. The hauling and plumbing systems still check access.
export function siteSupplyCoverage(s, siteId, resource, deliveries, mineral) {
  deliveries ??= constructionMaterialDeliveries(s, siteId, [resource], !!mineral);
  // All ore in a depot will blend. Project every compatible arrival together:
  // two pure but unlike deliveries to an empty depot cover neither grade.
  const blending = new Set();
  if (mineral) {
    for (const { destination, items, grade } of deliveries) {
      if (destination.kind !== 'stock' || !(items.ore > 0)) continue;
      const depot = tileAt(s.sites[siteId], destination.target);
      if (grade !== mineral || (depot?.stock?.ore && oreGrade(depot.stock) !== mineral)) blending.add(depot);
    }
    deliveries = deliveries.filter(({ destination, grade }) => grade === mineral &&
      destination.kind === 'stock' && !blending.has(tileAt(s.sites[siteId], destination.target)));
  }
  const usable = (t, kind) => {
    if (mineral && ((kind === 'stock' && blending.has(t)) || oreGrade(inventoryAt(t, kind)) !== mineral)) return 0;
    return availableInventory(s, siteId, positionOf(t), kind, resource);
  };
  const coverage = { stock: 0, stockTransit: 0, output: 0, loose: 0, inbound: 0 };
  // Shared paid-work locations also include outputs; count those only in
  // their explicit quantity forecast below, independent of payment routes.
  for (const { t, kind } of constructionSupplyLocations(s, siteId)) if (kind !== 'output')
    coverage[kind === 'drop' ? 'loose' : 'stock'] += usable(t, kind);
  coverage.stockTransit = constructionStockTransit(s, siteId, deliveries, [resource])[resource];
  for (const tile of s.sites[siteId].tiles) if (RECIPES[tile.building] && tile.machine)
    coverage.output += usable(tile, 'output');
  coverage.inbound = amount(inboundSupplyCounts(s, siteId, mineral), resource);
  return coverage;
}

// Terminal-relative actual stock, with the same routes, resource/item holds
// and outgoing claims used by native freight reservation. Presence of the ship
// is deliberately separate: this preview is also used before departure.
export function reachableSupplyCounts(s, siteId) {
  const total = counts(), terminal = shuttlePresence(s, siteId).terminal;
  if (terminal) for (const { t, kind } of reachableConstructionSupplyLocations(s, siteId, terminal.x, terminal.y)) for (const resource of RESOURCES)
    total[resource] += availableInventory(s, siteId, shipmentPosition(t), kind, resource);
  return total;
}

function incomingSurplus(s, siteId, target, resource, physical, eligible = physical) {
  const claimed = outgoingWithdrawalInventory(s, siteId, shipmentPosition(target), 'stock', resource);
  const before = { [resource]: amount(target.stock, resource) };
  const currentEligible = ITEM_RESOURCES.includes(resource)
    ? amount(availableItemInventory(s, siteId, shipmentPosition(target), 'stock', target.stock), resource)
    : Math.max(0, before[resource] - claimed);
  return Math.min(currentEligible + eligible, depotWithdrawalBudget(target, 'stock', resource, { [resource]: before[resource] + physical }, claimed)) - Math.min(currentEligible, depotWithdrawalBudget(target, 'stock', resource, before, claimed));
}

function physicalStockTransit(s, siteId) {
  const total = counts(), arriving = new Map();
  for (const crew of s.crew) {
    if (crew.site !== siteId || crew.health <= 0 || !crew.carry || crew.delivery?.kind !== 'stock') continue;
    const target = tileAt(s.sites[siteId], inventoryPosition(siteId, crew.delivery.target));
    if (target?.building !== 'stockpile' || !target.stock) continue;
    const cargo = withdrawableItemInventory(crew.carry);
    const prior = arriving.get(target) || { physical: counts(), eligible: counts() };
    for (const resource of RESOURCES) {
      prior.physical[resource] += amount(crew.carry, resource);
      prior.eligible[resource] += amount(cargo, resource);
    }
    arriving.set(target, prior);
  }
  for (const [target, incoming] of arriving) for (const resource of RESOURCES) {
    if (target.storage?.withdrawalReserves?.[resource]) total[resource] += incomingSurplus(s, siteId, target, resource, incoming.physical[resource], incoming.eligible[resource]);
    else if (depotWithdrawalAllowed(target, 'stock', resource)) total[resource] += incoming.eligible[resource];
  }
  return total;
}

// Retain the native incoming preview unless a configured source floor makes
// the complete uncollected request unavailable. Cargo is already owned.
function incomingStock(s, siteId, target, resource) {
  let incoming = incomingInventory(s, siteId, { kind: 'stock', target: shipmentPosition(target) }, resource);
  let eligible = 0;
  for (const crew of s.crew) {
    const intent = crew.intent;
    const destination = crew.carry ? crew.delivery : intent?.type === 'haul' ? intent.destination : null;
    if (crew.site !== siteId || crew.health <= 0 || destination?.kind !== 'stock' || !sameInventoryLocation(siteId, destination.target, target)) continue;
    const source = !crew.carry && tileAt(s.sites[siteId], inventoryPosition(siteId, intent.target));
    if (source && intent.source === 'stock' && source.storage?.withdrawalReserves) {
      const claims = Object.fromEntries(RESOURCES.map(key => [key, outgoingWithdrawalInventory(s, siteId, intent.target, intent.source, key, crew)]));
      if (!depotWithdrawalPermitted(source, intent.source, intent.items, source.stock, claims)) { incoming -= amount(intent.items, resource); continue; }
    }
    if (target.storage?.withdrawalReserves?.[resource] && ITEM_RESOURCES.includes(resource)) {
      const inventory = crew.carry || (intent.source === 'output' ? source?.machine?.output || source?.sanitary?.output : source?.[intent.source]);
      const selection = crew.carry ? withdrawableItemInventory(inventory) : planItemWithdrawal(availableItemInventory(s, siteId, intent.target, intent.source, inventory, crew), intent.items);
      eligible += amount(selection, resource);
    } else eligible += amount(crew.carry || intent.items, resource);
  }
  if (!target.storage?.withdrawalReserves?.[resource]) return Math.max(0, incoming);
  return incomingSurplus(s, siteId, target, resource, Math.max(0, incoming), eligible);
}

export function packSupplyManifest(deficit, available, capacity) {
  const manifest = {}; let free = capacity;
  for (const resource of SUPPLY_RESOURCE_ORDER) {
    const n = fitAmount(resource, Math.min(deficit[resource], available[resource]), free);
    if (n > EPSILON) { manifest[resource] = n; free = Math.max(0, free - n); }
  }
  return manifest;
}

// Quantities are detached observations, not inventories or future production.
// Local stock covers the whole site; only home exportability promises the same
// source-route test that the native reservation will apply at dispatch time.
// Compute quantities independently of crew readiness and launch permission.
// Workshops comparing several destinations can share a single home route scan.
export function supplyPolicyBudget(s, policy, homeReachable, { afterReturn = false } = {}) {
  const result = { targets: counts(), productionCoverage: counts(), construction: null, localAvailable: counts(), localStockTransit: counts(), inboundFreight: counts(), effectiveStock: counts(),
    homeReachable: counts(), serviceGap: counts(), exportable: counts(), deficit: counts(), manifest: {}, free: 0, blocked: null, message: '' };
  if (policy?.returnPlan) result.returns = { targets: counts(), reserve: counts(), homeAvailable: counts(), homeStockTransit: counts(), homeInbound: counts(), homeEffective: counts(),
    remoteReachable: counts(), exportable: counts(), deficit: counts(), manifest: {}, free: 0 };
  if (policy?.protectServiceReserve) result.serviceReserve = {};
  const stop = (blocked, message) => Object.assign(result, { blocked, message });
  for (const resource of RESOURCES) result.targets[resource] = amount(policy?.targets, resource);
  const siteId = policy?.site;
  if (typeof siteId !== 'string' || siteId === 'surface' || !Object.hasOwn(s.sites, siteId) || !routeDefinition(s, siteId)?.fuel)
    return stop('invalid_destination', 'Choose a known remote destination with an existing dock.');
  result.localAvailable = constructionResources(s, siteId);
  for (const tile of stores(s, siteId)) for (const resource of RESOURCES)
    result.localStockTransit[resource] += incomingStock(s, siteId, tile, resource);
  result.inboundFreight = inboundSupplyCounts(s, siteId);
  if (policy.includeConstruction === true) {
    const budget = constructionProductionDemand(s, siteId);
    result.construction = { plans: [...budget.plans], demand: { ...budget.demand } };
    for (const resource of ['alloy', 'components']) {
      result.targets[resource] += budget.demand[resource];
      result.localAvailable[resource] = budget.stock[resource];
      result.localStockTransit[resource] = budget.stockTransit[resource];
      result.inboundFreight[resource] = budget.inbound[resource];
      result.productionCoverage[resource] = budget.output[resource] + budget.promised[resource];
    }
  }
  for (const resource of RESOURCES) {
    result.effectiveStock[resource] = result.localAvailable[resource] + result.localStockTransit[resource] + result.inboundFreight[resource] + result.productionCoverage[resource];
    result.deficit[resource] = remaining(result.targets[resource], result.effectiveStock[resource]);
  }
  result.homeReachable = homeReachable ?? reachableSupplyCounts(s, 'surface');
  const ids = Array.isArray(policy.crewIds) ? policy.crewIds : [], crew = ids.map(id => s.crew.find(c => c.id === id));
  if (crew.length && crew.every(Boolean)) {
    const target = departureTarget(s, siteId, crew);
    for (const resource of RESOURCES) {
      const held = afterReturn && resource === 'fuel' ? amount(s.mission, 'returnFuel') : 0;
      const available = Math.max(0, amount(s.shuttle.supplies, resource) - held);
      result.serviceGap[resource] = remaining(amount(target, resource), available);
    }
  }
  // Cargo already leaves both quantities at home. A service withdrawal can
  // still cross the floor even when the hold contains a different resource.
  for (const resource of RESOURCES) {
    const minimum = amount(policy.homeReserve, resource), service = result.serviceGap[resource];
    const reachable = result.homeReachable[resource], required = minimum + service;
    result.exportable[resource] = remaining(reachable, required);
    if (result.serviceReserve && service > 0 && minimum > 0)
      result.serviceReserve[resource] = { minimum, service, required, reachable, missing: remaining(required, reachable) };
  }
  // Only an advance production estimate assumes the current freight has
  // been unloaded. Actual bookings always use the free space right now.
  const hold = freightStatus(s);
  result.free = afterReturn ? hold.capacity : hold.free;
  result.manifest = packSupplyManifest(result.deficit, result.exportable, result.free);
  const returns = result.returns;
  if (returns) {
    returns.homeAvailable = { ...result.homeReachable };
    returns.homeStockTransit = physicalStockTransit(s, 'surface');
    returns.homeInbound = inboundSupplyCounts(s, 'surface');
    returns.remoteReachable = reachableSupplyCounts(s, siteId);
    returns.free = result.free;
    for (const resource of RESOURCES) {
      returns.targets[resource] = amount(policy.returnPlan.targets, resource);
      returns.reserve[resource] = Math.max(amount(policy.returnPlan.reserve, resource), result.targets[resource]);
      returns.homeEffective[resource] = returns.homeAvailable[resource] + returns.homeStockTransit[resource] + returns.homeInbound[resource];
      returns.deficit[resource] = remaining(returns.targets[resource], returns.homeEffective[resource]);
      returns.exportable[resource] = remaining(returns.remoteReachable[resource], returns.reserve[resource]);
    }
    returns.manifest = packSupplyManifest(returns.deficit, returns.exportable, returns.free);
  }
  const destination = shuttlePresence(s, siteId).terminal;
  if (!destination || destination.condition <= 0) return stop('terminal_unavailable', 'The destination needs an existing usable dock.');
  if (!quantity(result.deficit) && (!returns || !quantity(returns.deficit))) return stop('target_met', returns ? 'Home and destination supply targets are covered.' : policy.includeConstruction === true ? 'Available supplies, committed production and deliveries cover this target.' : 'Available supplies and committed deliveries cover this target.');
  if (result.free <= EPSILON) return stop('freight_capacity', 'The shuttle has no free hold capacity.');
  return result;
}

export function supplyPolicyPreview(s, policy) {
  const result = supplyPolicyBudget(s, policy);
  if (result.blocked) return result;
  const siteId = policy.site, returns = result.returns;
  const stop = (blocked, message) => Object.assign(result, { blocked, message });
  if (!quantity(result.manifest) && (!returns || !quantity(returns.manifest))) {
    const canSupply = RESOURCES.some(resource => Math.min(result.deficit[resource], result.exportable[resource]) > EPSILON || returns && Math.min(returns.deficit[resource], returns.exportable[resource]) > EPSILON);
    if (canSupply) return stop('freight_capacity', 'The remaining hold space cannot fit a whole cargo item.');
    if (returns && quantity(returns.deficit)) {
      const needed = RESOURCES.filter(resource => returns.deficit[resource] > EPSILON);
      if (needed.some(resource => returns.remoteReachable[resource] > EPSILON)) return stop('return_reserve', 'Remote supplies must remain above the protected destination reserve.');
      if (needed.some(resource => result.localAvailable[resource] > returns.remoteReachable[resource] + EPSILON)) return stop('return_access', 'Remote return supplies are beyond the dock loading routes.');
      return stop('return_stock', 'No available local stock can fill the return request.');
    }
    return stop('home_reserve', 'No exportable supplies remain above home reserves and departure needs.');
  }
  // Cargo of one resource cannot fund a shortage of another departure supply.
  // Automatic orders require the entire current native service target to be
  // fundable before reserving their manifest; later crew needs may still change.
  const missingService = RESOURCES.filter(resource => result.serviceGap[resource] > result.homeReachable[resource] + EPSILON);
  if (missingService.length) return stop('departure_supplies', `Home stock cannot fund departure supplies: ${missingService.join(', ')}.`);
  if (result.serviceReserve) {
    const short = RESOURCES.filter(resource => result.serviceReserve[resource]?.missing > 0);
    if (short.length) return stop('service_reserve', `Flight costs would leave too little at home. Replenish ${short.join(', ')} before booking.`);
  }
  if (!Array.isArray(policy.crewIds)) return stop('invalid_crew_selection', 'Select the crew for this supply order.');
  const selected = selectExpeditionCrew(s, policy.crewIds, siteId);
  if (!selected.ok) return stop(selected.code, selected.message);
  const blocked = expeditionLaunchBlock(s, siteId);
  if (blocked) return stop(blocked.code, blocked.message);
  if (quantity(result.manifest)) {
    const request = freightRequest(s, 'surface', 'loadCargo', result.manifest);
    if (!request.ok) return stop(request.code, request.message);
  } else {
    const freight = freightStatus(s, 'surface');
    if (freight.blocked) return stop(freight.blocked, 'Finish existing freight work and make the home shuttle available for pickup.');
  }
  result.message = returns && quantity(returns.manifest) ? quantity(result.manifest) ? 'Ready to deliver supplies and collect this finite return manifest.' : 'Ready to collect this finite return manifest.' : 'Ready to load this finite supply manifest.';
  return result;
}
