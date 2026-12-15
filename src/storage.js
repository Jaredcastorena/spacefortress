import { tileAt, tileEntityId } from './spatial.js';
import { roomAcceptsResource } from './rooms.js';
import { RESOURCES, DEPOT_CAPACITY } from './data.js';
import { quantity, resourceEntries, extract } from './inventory.js';
import { incomingInventory, inventoryAt, outgoingWithdrawalInventory, sameInventoryLocation } from './inventory-reservations.js';
import { emitEvent } from './telemetry.js';
import { itemResource, validItemLots } from './item-lots.js';
import { validDepotItemFilter, normalizeDepotItemFilter, depotItemAllowed } from './depot-item-filters.js';
import { validDepotFoodFilter, normalizeDepotFoodFilter, foodLotAllowed } from './food-filter-rules.js';
import { acceptsOre, acceptsOreDelivery, validDepotOreFilter } from './depot-ore-filters.js';
import { depotFoodHaulSelector } from './depot-food-filters.js';
import { foodLots, validFoodLots } from './food-lots.js';
import { normalizeDepotWithdrawalHolds, depotWithdrawalAllowed } from './depot-holds.js';
import { depotWithdrawalBudget, depotWithdrawalPermitted, DEPOT_RESERVE_RULES } from './depot-reserves.js';

export { DEPOT_CAPACITY } from './data.js';
// Named schema47 material-source/legacy-tile boundary. Missing z means zero.
const located = t => ({ ...t, z: t.z === undefined ? 0 : t.z });
export function depotUsage(s, siteId, t, exclude = null) {
  let reserved = 0, incoming = 0;
  for (const j of s.jobs) if (j.site === siteId) for (const source of j.sources) {
    if (source.kind === 'stock' && sameInventoryLocation(siteId, located(source), located(t))) reserved += quantity(source.items);
  }
  for (const c of s.crew) {
    if (c === exclude || c.site !== siteId || c.health <= 0) continue;
    const d = c.carry ? c.delivery : c.intent?.type === 'haul' ? c.intent.destination : null;
    if (d?.kind === 'stock' && sameInventoryLocation(siteId, d.target, located(t))) incoming += quantity(c.carry || c.intent.items);
  }
  const stored = quantity(t.stock), used = stored + reserved;
  return { stored, reserved, incoming, used, free: Math.max(0, DEPOT_CAPACITY - used - incoming) };
}
export function depotResourceUsage(s, siteId, t, resource, exclude = null) {
  let reserved = 0;
  for (const j of s.jobs) if (j.site === siteId) for (const source of j.sources) {
    if (source.kind === 'stock' && sameInventoryLocation(siteId, located(source), located(t))) reserved += source.items?.[resource] || 0;
  }
  const stored = t.stock?.[resource] || 0, used = stored + reserved;
  const incoming = incomingInventory(s, siteId, { kind: 'stock', target: located(t) }, resource, null, exclude);
  const limit = t.storage?.limits?.[resource] ?? null;
  const free = Math.min(depotUsage(s, siteId, t, exclude).free, limit === null ? Infinity : Math.max(0, limit - used - incoming));
  return { stored, reserved, incoming, used, limit, free };
}
export const acceptsResource = (t, r, site = null) => t.building === 'stockpile' && t.storage?.accepted.includes(r) && roomAcceptsResource(site, t, r);
function acceptsItemProperties(t, items) {
  if (['tools', 'keepsakes'].some(resource => t.storage?.itemFilters?.[resource] !== undefined && items?.[resource] > 0) && !validItemLots(items, true)) return false;
  return ['tools', 'keepsakes'].every(resource => {
    if (t.storage?.itemFilters?.[resource] === undefined || !(items?.[resource] > 0)) return true;
    const selected = items._items.filter(item => itemResource(item) === resource);
    return selected.every(item => depotItemAllowed(t, item));
  });
}
export function acceptsShipment(s, siteId, t, items, exclude = null) {
  return t?.building === 'stockpile' && acceptsOreDelivery(t, items) && acceptsItemProperties(t, items) && (!(items?.food > 0) || t.storage?.foodFilter === undefined || validFoodLots(items)) && foodLots(items).every(lot => foodLotAllowed(lot, t.storage?.foodFilter)) && resourceEntries(items).every(([r, n]) => acceptsResource(t, r, s.sites[siteId]) && n <= depotResourceUsage(s, siteId, t, r, exclude).free + 1e-9) && quantity(items) <= depotUsage(s, siteId, t, exclude).free + 1e-9;
}
export function cancelHeldDepotPickup(s, crew, reason = 'pickup_recheck') {
  const intent = crew.intent;
  if (crew.carry || crew.airlockTraversal || crew.rescue || !intent) return false;
  const claim = intent.type === 'salvage' ? { ...intent, source: 'drop' } : intent.type === 'haul' || intent.type === 'equipTool' ? intent : intent.type === 'leisure' ? intent.keepsake : null;
  if (!['stock', 'drop'].includes(claim?.source)) return false;
  const tile = tileAt(s.sites[crew.site], claim.target);
  const resources = ['haul', 'salvage'].includes(intent.type) ? resourceEntries(intent.items).filter(([, amount]) => amount > 0).map(([resource]) => resource)
    : [intent.type === 'equipTool' ? 'tools' : 'keepsakes'];
  const held = resources.filter(resource => !depotWithdrawalAllowed(tile, claim.source, resource));
  if (!held.length) return false;
  const source = { entity: tileEntityId(crew.site, tile.x, tile.y, tile.z ?? 0), x: tile.x, y: tile.y, z: tile.z ?? 0, kind: claim.source };
  for (const resource of held) emitEvent(s, claim.source === 'drop' ? 'pile.hold.pickup_cancelled' : 'depot.hold.pickup_cancelled', { entity: crew.id, actor: crew.id, site: `site:${crew.site}`, source, resource, reason });
  if (intent.type === 'leisure') delete intent.keepsake; else crew.intent = null;
  crew.activity = claim.source === 'drop' ? 'Ground pile held; pickup released' : 'Depot supply held; pickup released';
  return true;
}
export function setPileHold(s, siteId, x, y, resource, enabled, z = 0) {
  const tile = tileAt(s.sites[siteId], { x, y, z });
  if (!tile || ![x, y, z].every(Number.isSafeInteger) || !RESOURCES.includes(resource) || typeof enabled !== 'boolean') return { ok: false, message: 'Select an installed cell, a valid resource and whether to hold it.' };
  const before = normalizeDepotWithdrawalHolds(tile.pileHolds), values = new Set(before);
  if (values.has(resource) === enabled) return { ok: true };
  if (enabled) values.add(resource); else values.delete(resource);
  const after = RESOURCES.filter(value => values.has(value));
  if (after.length) tile.pileHolds = after; else delete tile.pileHolds;
  emitEvent(s, 'pile.hold.changed', { entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, resource, enabled, before, after });
  if (enabled) for (const crew of s.crew) {
    const intent = crew.intent, claim = intent?.type === 'salvage' ? { ...intent, source: 'drop' } : intent?.type === 'leisure' ? intent.keepsake : intent;
    if (crew.site === siteId && claim?.source === 'drop' && sameInventoryLocation(siteId, claim.target, located(tile))) cancelHeldDepotPickup(s, crew, 'hold_changed');
  }
  return { ok: true };
}
export function setDepotHold(s, siteId, x, y, resource, enabled, z = 0) {
  const tile = tileAt(s.sites[siteId], { x, y, z });
  if (tile?.building !== 'stockpile' || !tile.storage || !RESOURCES.includes(resource) || typeof enabled !== 'boolean') return { ok: false, message: 'Select a depot, a valid resource and whether to hold it.' };
  const before = normalizeDepotWithdrawalHolds(tile.storage.withdrawalHolds), values = new Set(before);
  if (values.has(resource) === enabled) { if (!before.length) delete tile.storage.withdrawalHolds; return { ok: true }; }
  if (enabled) values.add(resource); else values.delete(resource);
  const after = RESOURCES.filter(value => values.has(value));
  if (after.length) tile.storage.withdrawalHolds = [...after]; else delete tile.storage.withdrawalHolds;
  emitEvent(s, 'depot.hold.changed', { entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, resource, enabled, before, after });
  if (enabled) for (const crew of s.crew) {
    const claim = crew.intent?.type === 'haul' || crew.intent?.type === 'equipTool' ? crew.intent : crew.intent?.keepsake;
    if (crew.site === siteId && claim?.source === 'stock' && sameInventoryLocation(siteId, claim.target, located(tile))) cancelHeldDepotPickup(s, crew, 'hold_changed');
  }
  return { ok: true };
}
export function cancelDisallowedDepotReservePickup(s, crew, reason = 'reserve_changed') {
  const intent = crew.intent;
  if (crew.carry || crew.airlockTraversal || crew.rescue || !intent) return false;
  const claim = intent.type === 'haul' || intent.type === 'equipTool' ? intent : intent.type === 'leisure' ? intent.keepsake : null;
  if (claim?.source !== 'stock') return false;
  const tile = tileAt(s.sites[crew.site], claim.target), minimums = tile?.storage?.withdrawalReserves;
  if (tile?.building !== 'stockpile' || !minimums) return false;
  const items = intent.type === 'haul' ? intent.items : { [intent.type === 'equipTool' ? 'tools' : 'keepsakes']: 1 };
  const claims = Object.fromEntries(resourceEntries(items).map(([resource]) => [resource, outgoingWithdrawalInventory(s, crew.site, claim.target, 'stock', resource, crew)]));
  const checked = Object.fromEntries(resourceEntries(items).filter(([resource]) => minimums[resource] > 0));
  if (depotWithdrawalPermitted(tile, 'stock', checked, tile.stock, claims)) return false;
  const source = { entity: tileEntityId(crew.site, tile.x, tile.y, tile.z ?? 0), x: tile.x, y: tile.y, z: tile.z ?? 0, kind: 'stock' };
  emitEvent(s, 'depot.reserve.pickup_cancelled', { entity: crew.id, actor: crew.id, site: `site:${crew.site}`, source, items: { ...items }, reason });
  if (intent.type === 'leisure') delete intent.keepsake; else crew.intent = null;
  crew.activity = 'Depot minimum reserve; pickup released';
  return true;
}
export function setDepotReserve(s, siteId, x, y, resource, minimum, z = 0) {
  const tile = tileAt(s.sites?.[siteId], { x, y, z });
  if (tile?.building !== 'stockpile' || !tile.storage || !tile.stock || !RESOURCES.includes(resource) ||
      !Number.isFinite(minimum) || minimum < 0 || minimum > DEPOT_CAPACITY || DEPOT_RESERVE_RULES.integerResources.includes(resource) && !Number.isInteger(minimum)) {
    return { ok: false, code: 'depot_reserve', message: 'Choose a depot and a resource minimum from 0 to 320; tools and keepsakes require whole numbers.' };
  }
  const before = tile.storage.withdrawalReserves?.[resource] || 0;
  if (before === minimum) return { ok: true };
  const values = { ...tile.storage.withdrawalReserves };
  if (minimum === 0) delete values[resource]; else values[resource] = minimum;
  const after = Object.fromEntries(RESOURCES.filter(key => values[key] > 0).map(key => [key, values[key]]));
  if (Object.keys(after).length) tile.storage.withdrawalReserves = after; else delete tile.storage.withdrawalReserves;
  emitEvent(s, 'depot.reserve.changed', { entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, x, y, z, resource, before, after: minimum,
    stored: tile.stock[resource] || 0, withdrawable: depotWithdrawalBudget(tile, 'stock', resource) });
  if (minimum > before) for (const crew of s.crew) {
    const claim = crew.intent?.type === 'haul' || crew.intent?.type === 'equipTool' ? crew.intent : crew.intent?.keepsake;
    if (crew.site === siteId && claim?.source === 'stock' && sameInventoryLocation(siteId, claim.target, located(tile))) cancelDisallowedDepotReservePickup(s, crew);
  }
  return { ok: true };
}
// Ordinary hauling is the only operation subject to the incoming ore rule.
// A source can evacuate a rejected grade sideways or downhill. Once its rule
// accepts that grade again only higher-priority destinations can claim it.
export function oreRouteAllowed(site, source, kind, target, inventory) {
  return target?.building === 'stockpile' && acceptsResource(target, 'ore', site)
    && acceptsOreDelivery(target, inventory)
    && (kind !== 'stock' || target.storage.priority > source.storage.priority
      || !acceptsResource(source, 'ore', site) || !acceptsOre(source, inventory));
}

export function cancelDisallowedDepotOrePickup(s, crew, reason = 'pickup_recheck') {
  const intent = crew.intent;
  if (crew.carry || crew.airlockTraversal || crew.rescue || intent?.type !== 'haul' || intent.destination?.kind !== 'stock' || !(intent.items?.ore > 0)) return false;
  const site = s.sites[crew.site], destination = tileAt(site, intent.destination.target), source = tileAt(site, intent.target);
  if (reason === 'pickup_recheck' && !destination?.storage?.oreFilter && !(intent.source === 'stock' && source?.storage?.oreFilter)) return false;
  const inventory = inventoryAt(source, intent.source);
  if (inventory?.ore && oreRouteAllowed(site, source, intent.source, destination, inventory)) return false;
  const endpoint = (target, kind) => ({ entity: tileEntityId(crew.site, target.x, target.y, target.z ?? 0), kind });
  emitEvent(s, 'depot.ore_filter.pickup_cancelled', { entity: crew.id, actor: crew.id, site: `site:${crew.site}`,
    source: endpoint(intent.target, intent.source), destination: endpoint(intent.destination.target, 'stock'), reason });
  crew.intent = null;
  crew.activity = 'Ore sorting changed, pickup released';
  return true;
}

export function setDepotOreFilter(s, siteId, x, y, filter, z = 0) {
  const tile = tileAt(s.sites[siteId], { x, y, z });
  if (tile?.building !== 'stockpile' || !tile.storage || (filter !== null && !validDepotOreFilter(filter))) return false;
  const before = tile.storage.oreFilter ?? null;
  if (before === filter) return true;
  if (filter === null) delete tile.storage.oreFilter;
  else tile.storage.oreFilter = filter;
  emitEvent(s, 'depot.ore_filter.changed', { entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, before, after: filter });
  for (const crew of s.crew) {
    const claim = crew.intent;
    if (crew.site !== siteId || claim?.destination?.kind !== 'stock') continue;
    if (sameInventoryLocation(siteId, claim.destination.target, located(tile)) ||
        (claim.source === 'stock' && sameInventoryLocation(siteId, claim.target, located(tile)))) {
      cancelDisallowedDepotOrePickup(s, crew, 'ore_filter_changed');
    }
  }
  return true;
}

export function cancelDisallowedDepotFoodPickup(s, crew, reason = 'food_filter_changed', forcePolicy = false) {
  const intent = crew.intent;
  if (crew.carry || crew.airlockTraversal || crew.rescue || intent?.type !== 'haul' || intent.destination?.kind !== 'stock' || !(intent.items?.food > 0)) return false;
  const site = s.sites[crew.site], destination = tileAt(site, intent.destination.target), source = tileAt(site, intent.target);
  const selector = depotFoodHaulSelector(site, source, intent.source, destination, intent.destination.kind, intent.foodKinds, forcePolicy);
  if (!forcePolicy && selector?.foodFilter === undefined && selector?.rejectFoodFilter === undefined) return false;
  const inventory = intent.source === 'output' ? source?.building === 'sanitary' ? source.sanitary?.output : source?.machine?.output : source?.[intent.source];
  const shipment = inventory && extract({ ...inventory }, intent.items, selector);
  if (shipment && destination?.building === 'stockpile' && acceptsResource(destination, 'food', site) && foodLots(shipment).every(lot => foodLotAllowed(lot, destination.storage?.foodFilter))) return false;
  const endpoint = (target, kind) => ({ entity: tileEntityId(crew.site, target.x, target.y, target.z ?? 0), x: target.x, y: target.y, z: target.z ?? 0, kind });
  emitEvent(s, 'depot.food_filter.pickup_cancelled', { entity: crew.id, actor: crew.id, site: `site:${crew.site}`, source: endpoint(intent.target, intent.source), destination: endpoint(intent.destination.target, intent.destination.kind), reason });
  crew.intent = null; crew.activity = 'Depot food sorting changed; pickup released';
  return true;
}
export function setDepotFoodFilter(s, siteId, x, y, filter, z = 0) {
  const tile = tileAt(s.sites[siteId], { x, y, z });
  if (tile?.building !== 'stockpile' || !tile.storage || !validDepotFoodFilter(filter)) return false;
  const before = normalizeDepotFoodFilter(tile.storage.foodFilter ?? null), after = normalizeDepotFoodFilter(filter);
  if (JSON.stringify(before) === JSON.stringify(after)) return true;
  if (after === null) delete tile.storage.foodFilter; else tile.storage.foodFilter = after;
  emitEvent(s, 'depot.food_filter.changed', { entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, before, after: normalizeDepotFoodFilter(after) });
  for (const crew of s.crew) if (crew.site === siteId && crew.intent?.destination?.kind === 'stock' && (sameInventoryLocation(siteId, crew.intent.destination.target, located(tile)) || crew.intent.source === 'stock' && sameInventoryLocation(siteId, crew.intent.target, located(tile)))) cancelDisallowedDepotFoodPickup(s, crew, 'food_filter_changed', true);
  return true;
}
export function cancelDisallowedDepotItemPickup(s, crew, reason = 'item_filter_changed') {
  const intent = crew.intent;
  if (crew.carry || crew.airlockTraversal || crew.rescue || intent?.type !== 'haul' || intent.destination?.kind !== 'stock') return false;
  const site = s.sites[crew.site], destination = tileAt(site, intent.destination.target);
  const source = tileAt(site, intent.target);
  const filtered = ['tools', 'keepsakes'].some(resource => (destination?.storage?.itemFilters?.[resource] !== undefined || intent.source === 'stock' && source?.storage?.itemFilters?.[resource] !== undefined) && intent.items?.[resource] > 0);
  if (!filtered && !(intent.source === 'stock' && intent.items?._items)) return false;
  const inventory = intent.source === 'output' ? source?.building === 'sanitary' ? source.sanitary?.output : source?.machine?.output : source?.[intent.source];
  const selector = depotFoodHaulSelector(site, source, intent.source, destination, intent.destination.kind, intent.foodKinds);
  const shipment = inventory && extract({ ...inventory }, intent.items, selector);
  // Re-evaluate evacuation against the actual item, including a source rule
  // removed while this identity-specific pickup was still in flight.
  const downhillAccepted = shipment && intent.source === 'stock' && destination?.storage && source?.storage && destination.storage.priority <= source.storage.priority &&
    (shipment._items || []).some(item => acceptsResource(source, itemResource(item), site) && depotItemAllowed(source, item));
  if (shipment && destination && acceptsItemProperties(destination, shipment) && !downhillAccepted) return false;
  const endpoint = (target, kind) => ({ entity: tileEntityId(crew.site, target.x, target.y, target.z ?? 0), x: target.x, y: target.y, z: target.z ?? 0, kind });
  emitEvent(s, 'depot.item_filter.pickup_cancelled', { entity: crew.id, actor: crew.id, site: `site:${crew.site}`,
    source: endpoint(intent.target, intent.source), destination: endpoint(intent.destination.target, intent.destination.kind), reason });
  crew.intent = null;
  crew.activity = 'Depot item sorting changed; pickup released';
  return true;
}
export function setDepotItemFilter(s, siteId, x, y, resource, filter, z = 0) {
  const tile = tileAt(s.sites[siteId], { x, y, z });
  if (tile?.building !== 'stockpile' || !tile.storage || !validDepotItemFilter(resource, filter)) return { ok: false, message: 'Select a depot and a valid tool or keepsake delivery rule.' };
  const before = normalizeDepotItemFilter(resource, tile.storage.itemFilters?.[resource] ?? null), after = normalizeDepotItemFilter(resource, filter);
  if (JSON.stringify(before) === JSON.stringify(after)) return { ok: true };
  if (after === null) {
    delete tile.storage.itemFilters[resource];
    if (!Object.keys(tile.storage.itemFilters).length) delete tile.storage.itemFilters;
  } else {
    tile.storage.itemFilters ??= {};
    tile.storage.itemFilters[resource] = after;
  }
  emitEvent(s, 'depot.item_filter.changed', { entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, resource, before, after: normalizeDepotItemFilter(resource, after) });
  for (const crew of s.crew) if (crew.site === siteId && crew.intent?.destination?.kind === 'stock' && sameInventoryLocation(siteId, crew.intent.destination.target, located(tile))) cancelDisallowedDepotItemPickup(s, crew);
  return { ok: true };
}
export function setDepotAccepted(s, siteId, x, y, resource, accepted,z=0) {
  const t = tileAt(s.sites[siteId],{x,y,z});
  if (t?.building !== 'stockpile' || !RESOURCES.includes(resource) || typeof accepted !== 'boolean') return { ok: false, message: 'Select a depot and a valid resource.' };
  const values = new Set(t.storage.accepted); if (accepted) values.add(resource); else values.delete(resource);
  t.storage.accepted = RESOURCES.filter(r => values.has(r));
  return { ok: true };
}
export function setDepotPriority(s, siteId, x, y, priority,z=0) {
  const t = tileAt(s.sites[siteId],{x,y,z});
  if (t?.building !== 'stockpile' || ![1, 3, 5].includes(priority)) return { ok: false, message: 'Select a depot and a valid hauling priority.' };
  t.storage.priority = priority; return { ok: true };
}
const validLimit = limit => Number.isSafeInteger(limit) && limit >= 0 && limit <= DEPOT_CAPACITY;
export function setDepotLimit(s, siteId, x, y, resource, limit, z = 0) {
  const t = tileAt(s.sites[siteId], { x, y, z });
  if (t?.building !== 'stockpile' || !t.storage || !RESOURCES.includes(resource) || limit !== null && !validLimit(limit)) return { ok: false, message: 'Select a depot, a valid resource and a whole delivery limit from 0 to 320, or clear the limit.' };
  const previous = t.storage.limits?.[resource] ?? null;
  if (previous === limit) return { ok: true };
  t.storage.limits ??= {};
  if (limit === null) delete t.storage.limits[resource]; else t.storage.limits[resource] = limit;
  emitEvent(s, 'depot.limit.changed', { entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, resource, previous, limit });
  return { ok: true };
}
export function validateStorage(s) {
  for (const site of Object.values(s.sites)) for (const t of site.tiles) {
    if (t.building !== 'stockpile') { if (t.storage !== undefined) throw new Error('Storage policy attached to a missing depot.'); continue; }
    const policy = t.storage;
    if (!policy || ![1, 3, 5].includes(policy.priority) || !Array.isArray(policy.accepted) || new Set(policy.accepted).size !== policy.accepted.length || !policy.accepted.every(r => RESOURCES.includes(r))) throw new Error('Invalid depot policy.');
    if (s.version < 71) {
      if (Object.hasOwn(policy, 'limits')) throw new Error('Depot limits are not supported by this save version.');
    } else {
      const limits = policy.limits;
      if (!limits || typeof limits !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(limits)) || Object.entries(limits).some(([resource, limit]) => !RESOURCES.includes(resource) || !validLimit(limit))) throw new Error('Invalid depot delivery limits.');
    }
    // Legacy depots may already exceed capacity. Never discard their goods; new deliveries wait for space.
  }
}
