import { crewBufferTarget, haulWithdrawalBudget } from './crew-buffer.js';
import { constructionMaterialDeliveries } from './construction-demand.js';
import { dispatchDemand } from './dispatch-demand.js';
import { inputBatchesWanted, promisedRecipe, recipeFor, staffed } from './production.js';
import { positionOf, sameCell, tileAt, tileEntityId } from './spatial.js';
import { availableInventory, outgoingWithdrawalInventory } from './inventory-reservations.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { acceptsResource, depotResourceUsage } from './storage.js';
import { activeFlightService, reachableSupplyCounts, siteSupplyCoverage } from './supply-stock.js';

export const WORKSHOP_WATER_RULES = Object.freeze({
  schema: 2, mode: 'water', homeFlightMode: 'waterDispatch', producers: Object.freeze(['iceProcessor', 'waterReclaimer']),
  maxReserve: 1000, resource: 'water', maxInputBatches: 2,
});
export const LIFE_SUPPORT_SUPPLY_RULES = Object.freeze({
  schema: 2, mode: 'air', producers: Object.freeze(['atmosphere']),
  maxReserve: 1000, resource: 'air', maxInputBatches: 2, includeHomeFlights: true,
});
export const workshopWaterSupported = tile => WORKSHOP_WATER_RULES.producers.includes(tile?.building);
export const waterDispatchSupported = (siteId, tile) => siteId === 'surface' && workshopWaterSupported(tile);
export const lifeSupportSupplySupported = tile => LIFE_SUPPORT_SUPPLY_RULES.producers.includes(tile?.building);
export const DEPOT_SUPPLY_RULES = Object.freeze({
  schema: 1, mode: 'depotSupply', maxReserve: 1000, outputDepots: 1,
  products: Object.freeze({ iceProcessor: 'water', waterReclaimer: 'water', atmosphere: 'air' }),
});
export const depotSupplySupported = tile => Object.hasOwn(DEPOT_SUPPLY_RULES.products, tile?.building);

function incomingByMachine(site, deliveries, resource) {
  const arriving = new Map();
  for (const { destination, items } of deliveries) {
    if (destination.kind !== 'input' || !items[resource]) continue;
    const target = tileAt(site, destination.target);
    arriving.set(target, (arriving.get(target) || 0) + items[resource]);
  }
  return arriving;
}

// An exclusive output and an exclusive input share a known intermediate
// store. Stock elsewhere cannot serve that input. With alternative stores
// the hauler still chooses a route, so leave those orders in the site pool.
function depotBlock(site, depot, resource) {
  if (depot?.building !== 'stockpile' || !depot.stock) return 'missing_depot';
  if (!depotWithdrawalAllowed(depot, 'stock', resource)) return 'withdrawal_hold';
  return acceptsResource(depot, resource, site) ? null : 'not_accepted';
}

function depotTransit(deliveries, link, resource) {
  let total = 0;
  for (const { destination, items } of deliveries)
    if (destination.kind === 'stock' && sameCell(destination.target, link)) total += items[resource] || 0;
  return total;
}

function exclusivelyLinked(links, outlet) {
  return links?.length === 1 && sameCell(links[0], outlet);
}

function dedicatedRoute(s, site, producer, deliveries, resource) {
  const outputs = producer.machine.supplyLinks?.outputs;
  if (outputs?.length !== 1) return null;
  const link = outputs[0], depot = tileAt(site, link);
  const route = { depot:tileEntityId(site.id, link.x, link.y, link.z), requests:0, available:0,
    minimumGap:0, transit:0, output:0, promised:0, missing:0, blocked:null };
  route.blocked = depotBlock(site, depot, resource);
  if (!route.blocked) {
    const claimed = outgoingWithdrawalInventory(s, site.id, link, 'stock', resource);
    const floor = (depot.storage.withdrawalReserves?.[resource] || 0) + crewBufferTarget(depot.crewBuffer || 0, resource);
    route.available = haulWithdrawalBudget(depot, 'stock', resource, depot.stock, claimed);
    route.minimumGap = Math.max(0, floor + claimed - (depot.stock[resource] || 0));
    route.transit = depotTransit(deliveries, link, resource);
  }
  return route;
}

function machineRequest(s, site, t, resource, incoming) {
  if (!t.hp || !t.machine.enabled) return null;
  const recipe = recipeFor(t, 'selected');
  if (resource === 'water' ? !staffed(t) : !recipe?.lifeSupport) return null;
  const perBatch = recipe?.input[resource];
  if (!perBatch) return null;
  const batches = inputBatchesWanted(s, site, t);
  if (!batches) return null;
  const requested = perBatch * batches, delivered = t.machine.input[resource] || 0;
  let missing = Math.max(0, requested - delivered - incoming);
  // Match the refill threshold in industry.js, including partial deliveries.
  if (recipe.lifeSupport && missing < perBatch - 1e-9) missing = 0;
  return { id: tileEntityId(site.id, t.x, t.y, t.z), building: t.building,
    batches, requested, delivered, incoming, missing };
}

// A depot order replaces what people consume even between workshop requests.
// Count stored units before floors, then include those floors once in the target.
export function depotSupplyDemand(s, siteId, producer, ignorePending = null) {
  const site = s.sites[siteId], resource = DEPOT_SUPPLY_RULES.products[producer.building];
  const extra = producer.machine.order.limit, outputs = producer.machine.supplyLinks?.outputs;
  const result = { resource, depot: null, minimum: 0, crew: 0, extra, requests: 0, required: extra,
    available: 0, transit: 0, output: 0, promised: 0, space: 0, shortfall: extra, missing: 0, blocked: 'choose_depot' };
  if (outputs?.length !== 1) return result;
  const link = outputs[0], depot = tileAt(site, link);
  result.depot = tileEntityId(siteId, link.x, link.y, link.z);
  result.blocked = depotBlock(site, depot, resource);
  if (result.blocked === 'missing_depot') return result;
  const deliveries = constructionMaterialDeliveries(s, siteId, [resource]);
  const arriving = incomingByMachine(site, deliveries, resource);
  result.minimum = depot.storage.withdrawalReserves?.[resource] || 0;
  result.crew = crewBufferTarget(depot.crewBuffer || 0, resource);
  const claimed = outgoingWithdrawalInventory(s, siteId, link, 'stock', resource);
  result.available = Math.max(0, (depot.stock[resource] || 0) - claimed);
  result.transit = depotTransit(deliveries, link, resource);
  for (const t of site.tiles) {
    const links = t.machine?.supplyLinks;
    if (!links) continue;
    if (DEPOT_SUPPLY_RULES.products[t.building] === resource && exclusivelyLinked(links.outputs, link)) {
      result.output += availableInventory(s, siteId, positionOf(t), 'output', resource);
      result.promised += promisedRecipe(s, site, t, ignorePending)?.output[resource] || 0;
    }
    if (links.inputs?.[0]?.kind === 'stock' && exclusivelyLinked(links.inputs, link)) {
      result.requests += machineRequest(s, site, t, resource, arriving.get(t) || 0)?.missing || 0;
    }
  }
  result.required += result.minimum + result.crew + result.requests;
  const pending = result.output + result.promised;
  // Depot free space already accounts for deliveries with a destination.
  result.space = Math.max(0, depotResourceUsage(s, siteId, depot, resource).free - pending);
  const deficit = result.required - result.available - result.transit - pending;
  result.shortfall = deficit > 1e-9 ? deficit : 0;
  if (!result.blocked && result.shortfall && result.space <= 1e-9) result.blocked = 'full';
  if (!result.blocked) result.missing = Math.min(result.shortfall, result.space);
  return result;
}

// Reachable supply already excludes outgoing claims. Only the still-unclaimed
// demand can compete for it. This conditional estimate does not reserve air.
export function flightAirBudget(s) {
  const active = activeFlightService(s, 'air');
  if (!active) return null;
  const { required, aboard, committed, remaining } = active.service;
  const site = s.sites.surface, reachable = reachableSupplyCounts(s, site.id).air;
  const arriving = incomingByMachine(site, constructionMaterialDeliveries(s, site.id, ['air']), 'air');
  let lifeSupportIncoming = 0, lifeSupportMissing = 0;
  for (const t of site.tiles) {
    if (!t.machine || !recipeFor(t, 'selected')?.lifeSupport) continue;
    const incoming = arriving.get(t) || 0;
    lifeSupportIncoming += incoming;
    lifeSupportMissing += machineRequest(s, site, t, 'air', incoming)?.missing || 0;
  }
  const deficit = available => remaining - available > 1e-8 ? remaining - available : 0;
  return { required, aboard, committed, remaining, reachable, shortfall: deficit(reachable),
    lifeSupportIncoming, lifeSupportMissing,
    afterRefillShortfall: deficit(Math.max(0, reachable - lifeSupportMissing)) };
}

// Count a parcel once, against its receiving input or as stock in transit.
// Its source already excludes that claim. In-pipe water counts only on
// delivery. Active batches have already paid for their ingredients.
function supplyDemand(s, siteId, producer, ignorePending, resource) {
  const site = s.sites[siteId], reserve = producer.machine.order.limit;
  const deliveries = constructionMaterialDeliveries(s, siteId, [resource]);
  const coverage = siteSupplyCoverage(s, siteId, resource, deliveries);
  const arriving = incomingByMachine(site, deliveries, resource), consumers = [];
  const route = resource === 'air' || producer.machine.order.mode === 'waterDispatch'
    ? dedicatedRoute(s, site, producer, deliveries, resource) : null;
  const outlet = route && producer.machine.supplyLinks.outputs[0];
  coverage.promised = 0;
  let requests = 0;
  for (const t of site.tiles) {
    if (!t.machine) continue;
    // Water can feed air processors, air can feed scrubbers. Producers never
    // ask themselves for inputs. A queued job and its batch share one yield.
    if (resource === 'water' ? workshopWaterSupported(t) : lifeSupportSupplySupported(t)) {
      const promised = promisedRecipe(s, site, t, ignorePending)?.output[resource] || 0;
      coverage.promised += promised;
      const outputs = t.machine.supplyLinks?.outputs;
      if (route && exclusivelyLinked(outputs, outlet)) {
        route.promised += promised;
        route.output += availableInventory(s, siteId, positionOf(t), 'output', resource);
      }
      continue;
    }
    const request = machineRequest(s, site, t, resource, arriving.get(t) || 0);
    if (request) {
      requests += request.missing;
      consumers.push(request);
      const inputs = t.machine.supplyLinks?.inputs;
      if (route && inputs?.[0]?.kind === 'stock' && exclusivelyLinked(inputs, outlet))
        route.requests += request.missing;
    }
  }

  const result = { reserve, requests, required: reserve + requests,
    available: Object.values(coverage).reduce((sum, n) => sum + n, 0), missing: 0, coverage, consumers };
  // A local water order does not participate in flight planning. The combined
  // order uses one budget even when the air processor also needs water.
  if (siteId === 'surface' && (resource === 'air' || producer.machine.order.mode === 'waterDispatch')) {
    result.flight = dispatchDemand(s, producer, ignorePending);
    result.required += result.flight.target;
  }
  if (route) {
    result.route = route;
    if (route.requests > 0 && !route.blocked) {
      const pending = route.output + route.promised;
      const deficit = route.requests + route.minimumGap - route.available - route.transit - pending;
      const space = depotResourceUsage(s, siteId, tileAt(site, outlet), resource).free - pending;
      if (deficit > 1e-9 && space <= 1e-9) route.blocked = 'full';
      else if (deficit > 1e-9) route.missing = Math.min(deficit, space);
    }
  }
  // A local pile may cover a habitat without being accessible at the dock.
  // Satisfy both constraints without adding the same flight shortfall twice.
  // The buffer can cover public reserves or a flight, but cannot supply
  // a machine. Keep both constraints without charging the same stock twice.
  let protectedStock = 0;
  if (requests > 0) for (const tile of site.tiles) if (tile.crewBuffer) {
    const kind = tile.building === 'dock' ? 'imports' : 'stock';
    const available = availableInventory(s, siteId, positionOf(tile), kind, resource);
    protectedStock += Math.min(available, crewBufferTarget(tile.crewBuffer, resource));
  }
  const gap = Math.max(result.required - result.available, requests + protectedStock - result.available,
    result.flight?.missing || 0, route?.missing || 0);
  if (gap > 1e-9) result.missing = gap;
  return result;
}

export const workshopWaterDemand = (s, siteId, producer, ignorePending = null) =>
  supplyDemand(s, siteId, producer, ignorePending, 'water');
export const lifeSupportSupplyDemand = (s, siteId, producer, ignorePending = null) =>
  supplyDemand(s, siteId, producer, ignorePending, 'air');
