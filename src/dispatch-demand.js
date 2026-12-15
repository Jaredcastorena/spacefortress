import { constructionMaterialDeliveries, constructionStockTransit } from './construction-demand.js';
import { quantity } from './inventory.js';
import { promisedRecipe } from './production.js';
import { supplyDispatchBusy } from './supply-policies.js';
import { activeFlightService, inboundSupplyCounts, packSupplyManifest, reachableSupplyCounts, supplyPolicyBudget } from './supply-stock.js';

const products = new Map([['atmosphere', 'air'], ['farm', 'food'], ['fuelSynthesizer', 'fuel']]);
export const dispatchSupported = (siteId, tile) => siteId === 'surface' && products.has(tile?.building);
// Water is a combined workshop order, separate from the flight-only mode.
const productFor = tile => tile.machine?.order?.mode === 'waterDispatch' ? 'water' : products.get(tile.building);

// Predict one load in the shuttle's usual packing order. Only products with
// participating workshops can displace other cargo in this hypothetical load.
function projectedLoad(preview, planned) {
  const available = { ...preview.exportable };
  for (const resource of planned) available[resource] = preview.deficit[resource];
  return packSupplyManifest(preview.deficit, available, preview.free);
}

// The shuttle is still occupied. Only its own standing order can ask home
// workshops to prepare a follow-up delivery. The trip in progress keeps its
// original crew, cargo and fuel, even if the player edits the next order.
function followUpOrder(s) {
  const run = s.supplyRun;
  if (!run || !['outbound', 'unloading', 'loading_return', 'building', 'returning', 'unloading_home'].includes(run.phase)) return null;
  if (run.phase !== 'unloading_home' && s.mission?.site !== run.site) return null;
  const policy = s.supplyPolicies?.orders.find(p => p.prepareNext && p.enabled && p.runId === run.id && p.site === run.site);
  if (!policy || !policy.crewIds.every(id => s.crew.some(c => c.id === id && c.health > 0))) return null;
  return policy;
}

// An order can motivate production before its next dispatch check. It grants
// no claim on ingredients, finished goods, crew, or space on the shuttle.
export function dispatchDemand(s, tile, ignorePending = null) {
  const resource = productFor(tile);
  const result = { resource, policyId: null, service: 0, cargo: 0, reserve: 0, target: 0,
    reachable: 0, transit: 0, promised: 0, missing: 0, busy: supplyDispatchBusy(s) };
  const policies = s.supplyPolicies?.orders ?? [];
  const next = result.busy ? followUpOrder(s) : null;
  const orders = next ? [next] : result.busy ? [] : policies.filter(p => p.enabled && !p.runId);
  // The same stock can cover every home minimum. Keep that common target
  // alive after a delivery, independently of whether another trip is due.
  for (const p of policies) {
    if (!p.enabled || !p.maintainReserve || !(p.homeReserve[resource] > result.reserve)) continue;
    result.target = result.reserve = p.homeReserve[resource];
    result.maintenance = { policyId: p.id, target: result.reserve, inbound: 0 };
  }
  if (result.busy && !next) {
    // Water goes in the cargo hold. The booking has already paid for it.
    const active = resource === 'water' ? null : activeFlightService(s, resource);
    if (active) {
      result.policyId = active.policyId;
      result.activeService = active.service;
      result.service = active.service.remaining;
      result.target += result.service;
    } else if (!result.maintenance) return result;
  } else if (!orders.length && !result.maintenance) return result;

  const home = s.sites.surface, planned = new Set([resource]);
  for (const t of home.tiles) {
    if (t.machine?.enabled && ['dispatch', 'air', 'waterDispatch'].includes(t.machine.order?.mode)) planned.add(productFor(t));
    if (t.machine) result.promised += promisedRecipe(s, home, t, ignorePending)?.output?.[resource] || 0;
  }
  // Stock claims already reduce reachable quantities. Follow the same parcel
  // from its source through pickup, crediting only surplus above depot floors.
  const deliveries = constructionMaterialDeliveries(s, 'surface', [resource]);
  result.transit = constructionStockTransit(s, 'surface', deliveries, [resource])[resource];
  const reachable = reachableSupplyCounts(s, 'surface');
  result.reachable = reachable[resource];
  for (const policy of orders) {
    const preview = supplyPolicyBudget(s, policy, reachable, { afterReturn: !!next });
    if (preview.blocked) continue;
    const load = projectedLoad(preview, planned);
    if (!quantity(load) && (next || !quantity(preview.returns?.manifest || {}))) continue;
    const cargo = load[resource] || 0, service = preview.serviceGap[resource];
    const routeReserve = cargo > 0 ? policy.homeReserve[resource] : preview.serviceReserve?.[resource]?.minimum;
    const reserve = Math.max(result.maintenance?.target ?? 0, routeReserve ?? 0);
    // One shuttle, one departure. A shared home reserve is never summed.
    const target = service + cargo + reserve;
    if (target > result.target) Object.assign(result, { policyId: policy.id, service, cargo, reserve, target });
  }
  if (result.maintenance || (next && result.policyId)) {
    const inbound = inboundSupplyCounts(s, 'surface')[resource];
    result.transit += inbound;
    if (result.maintenance) result.maintenance.inbound = inbound;
    if (next && result.policyId) result.nextTrip = { runId: s.supplyRun.id, site: next.site, phase: s.supplyRun.phase,
      returnFuel: s.mission?.returnFuel ?? 0, inbound };
  }
  const missing = result.target - result.reachable - result.transit - result.promised;
  if (missing > 1e-8) result.missing = missing;
  return result;
}
