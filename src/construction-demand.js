import { oreGrade, acceptsOreDelivery } from './depot-ore-filters.js';
import { RECIPES } from './data.js';
import { constructionSpec } from './materials.js';
import { constructionSupplyLocations } from './construction.js';
import { availableInventory, outgoingWithdrawalInventory } from './inventory-reservations.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { depotWithdrawalBudget, depotWithdrawalPermitted } from './depot-reserves.js';
import { productionHaulAllowed } from './production-links.js';
import { quantity } from './inventory.js';
import { positionOf, sameCell, tileAt } from './spatial.js';
import { inboundSupplyCounts } from './supply-stock.js';
import { recipeFor, staffed } from './production.js';

const resources = ['alloy', 'components'];
const counts = (selected = resources) => Object.fromEntries(selected.map(resource => [resource, 0]));
const amount = (inventory, resource) => Number.isFinite(inventory?.[resource]) ? Math.max(0, inventory[resource]) : 0;
export const constructionProductionSupported = tile => tile?.building === 'refinery' || tile?.building === 'fabricator';
const constructionFabricator = tile => tile?.building === 'fabricator' && tile.machine?.enabled && tile.machine.order?.mode === 'construction';
const operationAt = (s, site, tile) => s.jobs.some(job => job.kind === 'operate' && job.site === site && job.building === tile.building && sameCell(job, tile));
function pickupInventory(tile, kind) {
  if (kind === 'stock') return tile?.building === 'stockpile' ? tile.stock : null;
  if (kind === 'imports') return tile?.building === 'dock' ? tile.imports : null;
  if (kind === 'drop') return tile?.drop;
  if (kind === 'output' && RECIPES[tile?.building]) return tile.machine?.output;
  return null;
}
// Actual cargo replaces its old pickup intent. Uncollected claims are capped by
// their remaining physical source, so a stale request cannot invent a parcel.
export function constructionMaterialDeliveries(s, siteId, resources = ['alloy', 'components'], trackGrade = false) {
  const site = s.sites?.[siteId], used = new Map(), result = [];
  if (!site) return result;
  for (const crew of s.crew) {
    if (crew.site !== siteId || crew.health <= 0) continue;
    const carried = !!crew.carry, intent = crew.intent;
    const destination = carried ? crew.delivery : intent?.type === 'haul' ? intent.destination : null;
    if (!['stock', 'input'].includes(destination?.kind) || !tileAt(site, destination.target)) continue;
    const items = counts(resources);
    if (carried) for (const resource of resources) items[resource] = amount(crew.carry, resource);
    else {
      const source = tileAt(site, intent.target), inventory = pickupInventory(source, intent.source);
      if (!inventory || !productionHaulAllowed(s, siteId, intent.target, intent.source, destination)) continue;
      const key = `${intent.source}:${source.x}:${source.y}:${source.z}`, claimed = used.get(key) || counts(resources);
      if (intent.source === 'stock' && source.storage?.withdrawalReserves) {
        const others = Object.fromEntries(Object.keys(intent.items || {}).filter(resource => Number.isFinite(intent.items[resource])).map(resource => [resource, outgoingWithdrawalInventory(s, siteId, intent.target, intent.source, resource, crew)]));
        if (!depotWithdrawalPermitted(source, intent.source, intent.items, inventory, others)) continue;
      }
      for (const resource of resources) {
        items[resource] = Math.min(amount(intent.items, resource), depotWithdrawalBudget(source, intent.source, resource, inventory, claimed[resource]));
      }
      for (const resource of Object.keys(intent.items || {})) if (Number.isFinite(intent.items[resource])) claimed[resource] = (claimed[resource] || 0) + amount(intent.items, resource);
      used.set(key, claimed);
    }
    // A request holds counts only. Consult the actual source until pickup,
    // then use the carried parcel even if its original source has changed.
    let grade;
    if (trackGrade && items.ore > 0 && destination.kind === 'stock') {
      const parcel = carried ? crew.carry : pickupInventory(tileAt(site, intent.target), intent.source);
      const target = tileAt(site, destination.target);
      if (!acceptsOreDelivery(target, parcel)) continue;
      grade = oreGrade(parcel);
    }
    result.push({ ...(grade ? { grade } : {}), destination: { ...destination, target: Array.isArray(destination.target) ? [...destination.target] : { ...destination.target } }, items });
  }
  return result;
}

// Arrivals first refill a destination's held minimum. Multiple parcels share
// one projected balance, so only their cumulative usable surplus is public.
export function constructionStockTransit(s, siteId, deliveries, resources = ['alloy', 'components']) {
  const site = s.sites?.[siteId], result = counts(resources), arriving = new Map();
  if (!site) return result;
  for (const { destination, items } of deliveries) {
    const target = tileAt(site, destination.target);
    if (destination.kind === 'stock' && target?.building === 'stockpile' && target.stock) {
      const prior = arriving.get(target) || counts(resources);
      for (const resource of resources) {
        const before = { [resource]: amount(target.stock, resource) + prior[resource] };
        const claimed = outgoingWithdrawalInventory(s, siteId, positionOf(target), 'stock', resource);
        if (target.storage?.withdrawalReserves?.[resource]) result[resource] += depotWithdrawalBudget(target, 'stock', resource, { [resource]: before[resource] + items[resource] }, claimed) - depotWithdrawalBudget(target, 'stock', resource, before, claimed);
        else if (depotWithdrawalAllowed(target, 'stock', resource)) result[resource] += items[resource];
        prior[resource] += items[resource];
      }
      arriving.set(target, prior);
    }
  }
  return result;
}

// A site budget, not a route or arrival promise. Every field is detached; native
// jobs and inventories remain the only owners of goods and production batches.
export function constructionProductionDemand(s, siteId, ignorePending = null) {
  const result = { plans: [], demand: counts(), stock: counts(), stockTransit: counts(), output: counts(), inbound: counts(), promised: counts(), available: counts(), componentInput: counts(), upstream: counts(), required: counts(), missing: counts() };
  if (typeof siteId !== 'string' || !Object.hasOwn(s.sites || {}, siteId)) return result;
  const site = s.sites[siteId];
  for (const plan of s.constructionPlans?.plans || []) if (plan.site === siteId && plan.enabled) {
    result.plans.push(plan.id);
    const cost = constructionSpec(plan.building, plan.material ?? undefined).cost;
    for (const resource of resources) result.demand[resource] += amount(cost, resource);
  }
  // Producer outputs are available to paid work too, but retain their own
  // forecast category below, including outputs restricted by haul links.
  for (const { t, kind } of constructionSupplyLocations(s, siteId)) if (kind !== 'output') for (const resource of resources)
    result.stock[resource] += availableInventory(s, siteId, positionOf(t), kind, resource);
  const incoming = constructionMaterialDeliveries(s, siteId), queuedBacking = new Map();
  result.stockTransit = constructionStockTransit(s, siteId, incoming);
  for (const tile of site.tiles) if (RECIPES[tile.building] && tile.machine) {
    const machine = tile.machine, recipe = recipeFor(tile);
    for (const resource of resources) result.output[resource] += availableInventory(s, siteId, positionOf(tile), 'output', resource);
    if (!staffed(tile) || !recipe) continue;
    const batch = quantity(machine.batch) > 0, queued = !batch && tile !== ignorePending && operationAt(s, siteId, tile);
    if (batch || queued) for (const resource of resources) result.promised[resource] += amount(recipe.output, resource);
    if (queued && tile.building === 'fabricator') queuedBacking.set(tile, recipe.input.alloy);
  }
  const inbound = inboundSupplyCounts(s, siteId);
  for (const resource of resources) {
    result.inbound[resource] = amount(inbound, resource);
    result.available[resource] = result.stock[resource] + result.stockTransit[resource] + result.output[resource] + result.inbound[resource] + result.promised[resource];
  }
  const fabricators = site.tiles.filter(constructionFabricator);
  for (const tile of fabricators) {
    const inTransit = incoming.filter(delivery => delivery.destination.kind === 'input' && sameCell(delivery.destination.target, tile)).reduce((sum, delivery) => sum + delivery.items.alloy, 0);
    result.componentInput.alloy += Math.max(0, amount(tile.machine.input, 'alloy') + inTransit - (queuedBacking.get(tile) || 0));
  }
  const componentMissing = Math.max(0, result.demand.components - result.available.components);
  if (fabricators.length) result.upstream.alloy = Math.max(0, Math.ceil(componentMissing / RECIPES.fabricator.output.components) * RECIPES.fabricator.input.alloy - result.componentInput.alloy);
  result.required.alloy = result.demand.alloy + result.upstream.alloy;
  result.required.components = result.demand.components;
  for (const resource of resources) result.missing[resource] = Math.max(0, result.required[resource] - result.available[resource]);
  return result;
}
