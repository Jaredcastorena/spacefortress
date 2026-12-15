import { initializeBreakerTile } from './breakers.js';
import { initializePlumbingTile, waterNode } from './plumbing.js';
import { initializeGasTile, gasNode } from './gas-networks.js';
import { dryGasAmount } from './gas-species.js';
import { initializeLiquidTile } from './liquids.js';
import { ITEM_RESOURCES, itemResource, validItemLots, takeItemLots } from './item-lots.js';
import { foodLots, storeLots, takeFoodLots, planFoodSelection } from './food-lots.js';
import { DEFAULT_CROP, DEFAULT_MEAL, DEFAULT_MILLING } from './food-data.js';
import { DEFAULT_TOOL_RECIPE } from './tool-data.js';
import { RESOURCES, RECIPES } from './data.js';
import { shipmentPosition } from './shipment-locations.js';
import { PACKAGED_RESOURCES } from './packaged-water.js';
import { validOreLots, mergeOre, splitOre } from './ore-lots.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { depotWithdrawalBudget } from './depot-reserves.js';
import { withdrawableItemInventory, planItemWithdrawal } from './item-holds.js';
export const CARRY_CAPACITY = 6;
export const OUTPUT_CAPACITY = 12;

export const resourceEntries = inventory => Object.entries(inventory || {}).filter(([r]) => RESOURCES.includes(r));
export const quantity = inventory => resourceEntries(inventory).reduce((sum, [, n]) => sum + n, 0);
export const contains = (inventory, cost) => resourceEntries(cost).every(([r, n]) => (inventory[r] || 0) >= n);
export function addCounts(inventory, items) {
  for (const [r, n] of resourceEntries(items)) if (n > 0) inventory[r] = (inventory[r] || 0) + n;
  return inventory;
}
function setStockField(inventory, key, value) {
  if (value === undefined) delete inventory[key];
  else inventory[key] = value;
}
export function add(inventory, items) {
  const ore = 'ore' in items || '_ore' in items ? mergeOre(inventory, items) : null;
  if (!ore && !validOreLots(inventory)) throw new Error('Invalid ore composition.');
  const packages = [];
  for (const kind of PACKAGED_RESOURCES) {
    if (Object.hasOwn(items, kind.resource) || Object.hasOwn(items, kind.heatField)) {
      packages.push([kind, kind.merge(inventory, items)]);
    }
  }
  let discrete = null;
  if (ITEM_RESOURCES.some(resource => items[resource] !== undefined) || items._items !== undefined) {
    if (!validItemLots(items, true) || !validItemLots(inventory, true)) throw new Error('Physical items need matching identities.');
    discrete = [...(inventory._items || []), ...(items._items || []).map(item => ({...item}))];
    const merged = { ...inventory, _items: discrete };
    for (const resource of ITEM_RESOURCES) merged[resource] = (inventory[resource] || 0) + (items[resource] || 0);
    if (discrete.length && !validItemLots(merged, true)) throw new Error('Physical items need unique identities and whole counts.');
  }
  const lots = items.food ? [...foodLots(inventory), ...foodLots(items)] : null;
  addCounts(inventory, items);
  if (ore) setStockField(inventory, '_ore', ore._ore);
  for (const [kind, merged] of packages) setStockField(inventory, kind.heatField, merged[kind.heatField]);
  if (discrete?.length) inventory._items = discrete;
  if (lots) storeLots(inventory, lots);
  return inventory;
}
export function extract(inventory, items, selector = false) {
  // Depot deliveries hand us the carry itself to empty. A separate withdrawal
  // request may specify a count, never select grades from a mixed stock.
  if (items !== inventory && (!validOreLots(items) || '_ore' in items)) return null;
  if (!validOreLots(inventory)) return null;
  const ore = items.ore ? splitOre(inventory, items.ore) : null;
  if (items.ore && !ore) return null;
  if (!contains(inventory, items) || planFoodSelection(inventory, items.food || 0, selector) === null) return null;
  const packages = [];
  for (const kind of PACKAGED_RESOURCES) {
    if (!Object.hasOwn(items, kind.resource)) continue;
    const portions = kind.split(inventory, items[kind.resource]);
    if (!portions) return null;
    if (items[kind.resource] > 0) packages.push([kind, ...portions]);
  }
  // Plan every discrete family before changing any physical inventory or food lots.
  const counts = ITEM_RESOURCES.map(resource => items[resource] === undefined ? 0 : items[resource]), moved = [];
  if (counts.some(count => !Number.isSafeInteger(count) || count < 0)) return null;
  if (counts.some(Boolean) || items._items !== undefined) {
    if (!validItemLots(inventory, true)) return null;
    let requested = null;
    if (items._items !== undefined) {
      if (!Array.isArray(items._items) || items._items.some(item => !item || typeof item.id !== 'string')) return null;
      const ids = items._items.map(item => item.id);
      if (new Set(ids).size !== ids.length || ids.length !== counts.reduce((sum, count) => sum + count, 0)) return null;
      requested = (inventory._items || []).filter(item => ids.includes(item.id));
      if (requested.length !== ids.length) return null;
    }
    const planned = { ...inventory };
    for (const [index, resource] of ITEM_RESOURCES.entries()) {
      const selected = takeItemLots(planned, counts[index], requested?.filter(item => itemResource(item) === resource) ?? null, resource);
      if (!selected) return null;
      moved.push(...selected);
    }
    if (planned._items) inventory._items = planned._items; else delete inventory._items;
  }
  const result = moved.length ? { _items: moved } : {};
  if (ore) {
    Object.assign(result, ore[0]);
    setStockField(inventory, 'ore', ore[1].ore);
    setStockField(inventory, '_ore', ore[1]._ore);
  }
  if (items.food) storeLots(result, takeFoodLots(inventory, items.food, selector));
  for (const [kind, movedPacket, remaining] of packages) {
    Object.assign(result, movedPacket);
    setStockField(inventory, kind.resource, remaining[kind.resource]);
    setStockField(inventory, kind.heatField, remaining[kind.heatField]);
  }
  for (const [r, n] of resourceEntries(items)) {
    if (!n || Object.hasOwn(result, r)) continue; // Thermal parcels and ore already moved.
    result[r] = n;
    inventory[r] -= n;
    if (inventory[r] < 1e-10) delete inventory[r];
  }
  return result;
}
export const take = (inventory, items, selector = false) => extract(inventory, items, selector) !== null;
export function spill(tile, items) {
  if (items && !validOreLots(items)) throw new Error('Invalid ore composition.');
  if (quantity(items)) tile.drop = add(tile.drop || {}, items);
}
export function initializeStorage(tile) {
  initializeLiquidTile(tile); initializeGasTile(tile); initializePlumbingTile(tile); initializeBreakerTile(tile);
  if (tile.building === 'sanitary') tile.sanitary ??= { output: {} };
  if (tile.building === 'stockpile') {
    if (!tile.stock) tile.stock = {};
    if (!tile.storage) tile.storage = { accepted: [...RESOURCES], priority: 3, limits: {} };
  }
  if (RECIPES[tile.building] && !tile.machine) tile.machine = { input: {}, output: {}, batch: {}, progress: 0, enabled: true, status: 'Waiting for delivery', ...(!(RECIPES[tile.building].lifeSupport || RECIPES[tile.building].automatic) ? { order: { mode: 'continuous', limit: 0, remaining: 0, priority: 1 }, completed: 0 } : {}) };
  if (tile.machine && ['farm', 'galley', 'toolbench', 'grainMill'].includes(tile.building)) tile.machine.recipeId ??= tile.building === 'farm' ? DEFAULT_CROP : tile.building === 'galley' ? DEFAULT_MEAL : tile.building === 'grainMill' ? DEFAULT_MILLING : DEFAULT_TOOL_RECIPE;
}
export const stores = (s, siteId='surface') => s.sites[siteId].tiles.filter(t => t.building === 'stockpile' && t.stock);
export function syncResources(s) {
  s.resources = Object.fromEntries(RESOURCES.map(r => [r, 0]));
  for (const t of stores(s)) addCounts(s.resources, t.stock);
  return s.resources;
}
// Only unreserved depot stock is spendable. Other owners keep their own inventory.
export function reserve(s, cost, eligible = () => true, siteId = 'surface') {
  if (!validOreLots(cost) || '_ore' in cost) return null;
  const depots = stores(s,siteId).filter(eligible), planned = new Map(), sources = [];
  for (const [r, amount] of resourceEntries(cost)) {
    if (!Number.isFinite(amount) || amount < 0) return null;
    let left = amount;
    for (const t of depots) {
      if (!left) break;
      if (!depotWithdrawalAllowed(t, 'stock', r)) continue;
      const available = planned.get(t) ?? t.stock;
      if (!validOreLots(available)) return null;
      const n = Math.min(left, withdrawableItemInventory(available)[r] || 0, depotWithdrawalBudget(t, 'stock', r, available));
      if (!n) continue;
      const next = planned.get(t) ?? { ...available };
      const request = planItemWithdrawal(next, { [r]: n });
      const items = request && extract(next, request);
      if (!items) return null;
      planned.set(t, next);
      sources.push({ ...shipmentPosition(t), items });
      left -= n;
    }
    // Summed stock can cover an order exactly even when successive subtraction
    // leaves a rounding remainder (for example 0.05 - 0.03 - 0.02).
    if (left > 0 && depots.reduce((sum, tile) => sum + Math.min(withdrawableItemInventory(tile.stock)[r] || 0, depotWithdrawalBudget(tile, 'stock', r)), 0) < amount) return null;
  }
  for (const [tile, stock] of planned) {
    for (const key of Object.keys(tile.stock)) if (!Object.hasOwn(stock, key)) delete tile.stock[key];
    Object.assign(tile.stock, stock);
  }
  syncResources(s); return sources;
}
export const spend = (s, cost, eligible, siteId = 'surface') => reserve(s, cost, eligible, siteId) !== null;
export function totalResources(s) {
  const total = Object.fromEntries(RESOURCES.map(r => [r, 0]));
  for(const site of Object.values(s.sites))for(const room of site.rooms)total.water+=room.gas.vapor??0;
  for (const site of Object.values(s.sites)) for (const t of site.tiles) {
    total.water += (t.liquid || 0) + (waterNode(t)?.water || 0);
    for(const patch of Object.values(t.flora||{}))if(patch.origin==='cultivated')total.water+=patch.moisture;
    if(gasNode(t)){const node=gasNode(t);total.air+=dryGasAmount(node.gas);total.water+=(node.gas.vapor??0)+(node.condensate?.water??0);}
    addCounts(total, t.sanitary?.output || {});
    addCounts(total, t.drop || {}); addCounts(total, t.stock || {}); addCounts(total, t.imports || {});
    if (t.machine) for (const part of ['input', 'output', 'batch']) addCounts(total, t.machine[part]);
  }
  for (const c of s.crew) { addCounts(total, c.carry || {}); addCounts(total,c.possessions?.inventory||{}); total.waste += c.sanitation?.waste || 0; }
  for (const j of s.jobs) { addCounts(total, j.materials); for (const source of j.sources) addCounts(total, source.items); }
  if (s.mission) addCounts(total, s.mission.cargo);
  addCounts(total, s.shuttle?.supplies || {}); addCounts(total, s.shuttle?.freight || {});
  return total;
}
