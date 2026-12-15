import { MINERALS, METAL_RECIPES } from './mineral-laws.js';

export const ORE_REFINING = Object.freeze({
  mixing: 'proportional', pooledHardness: 1, baseWork: METAL_RECIPES.refinery.duration,
  workPerHardness: 2, output: METAL_RECIPES.refinery.output,
});

const grades = [...Object.keys(MINERALS), 'pooled'];
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const positive = amount => Number.isFinite(amount) && amount > 0;
function dataField(owner, key) {
  const field = Object.getOwnPropertyDescriptor(owner, key);
  return field?.enumerable && Object.hasOwn(field, 'value') ? field.value : undefined;
}

// Counts remain authoritative. An absent assay denotes entirely pooled ore.
export function validOreLots(inventory) {
  if (!plain(inventory)) return false;
  const amount = 'ore' in inventory ? dataField(inventory, 'ore') : 0;
  if (!Number.isFinite(amount) || amount < 0) return false;
  if (!('_ore' in inventory)) return true;
  const lots = dataField(inventory, '_ore');
  if (!amount || !plain(lots)) return false;
  let previous = -1, total = 0, assayed = false;
  for (const key of Reflect.ownKeys(lots)) {
    const index = grades.indexOf(key), mass = dataField(lots, key);
    if (index <= previous || !positive(mass) || mass > amount) return false;
    previous = index;
    if (key !== 'pooled') assayed = true;
    total += mass;
  }
  // At most five positive terms, with rounding from proportional splits.
  return assayed && Math.abs(total - amount) <= 4 * Number.EPSILON * amount;
}

export function oreLots(inventory) {
  if (inventory == null) return {};
  if (!validOreLots(inventory)) throw new Error('Invalid ore composition.');
  if (inventory._ore) return { ...inventory._ore };
  return inventory.ore ? { pooled: inventory.ore } : {};
}

export function assayedOre(mineralId, amount) {
  if (typeof mineralId !== 'string' || !Object.hasOwn(MINERALS, mineralId) || !positive(amount)) {
    throw new Error('Invalid ore assay.');
  }
  return { ore: amount, _ore: { [mineralId]: amount } };
}

export function oreProfile(inventory) {
  const composition = oreLots(inventory), amount = inventory?.ore;
  if (!amount) return null;
  const {pooledHardness, baseWork, workPerHardness} = ORE_REFINING;
  let hardness = 0;
  for (const [grade, mass] of Object.entries(composition)) {
    hardness += (mass / amount) * (grade === 'pooled' ? pooledHardness : MINERALS[grade].hardness);
  }
  const work = baseWork + workPerHardness * (hardness - 1);
  return { amount, composition, hardness, work, efficiency: baseWork / work };
}

// Correct accumulated floating-point drift on the largest share so the
// smallest grades survive repeated transfers. Only ever edit a fresh map.
function packet(amount, lots) {
  if (!amount) return {};
  const keys = Object.keys(lots);
  if (keys.length === 1 && keys[0] === 'pooled') return { ore: amount };
  const largest = keys.reduce((a, b) => lots[a] >= lots[b] ? a : b);
  const total = keys.reduce((sum, key) => sum + lots[key], 0);
  lots[largest] += amount - total;
  const stock = { ore: amount, _ore: lots };
  return validOreLots(stock) ? stock : null;
}

export function mergeOre(inventory, incoming) {
  const stored = oreLots(inventory), added = oreLots(incoming);
  const amount = (inventory.ore || 0) + (incoming.ore || 0);
  if (!Number.isFinite(amount)) throw new Error('Invalid ore amount.');
  if (!inventory.ore || !incoming.ore) {
    if (!amount) return {};
    if (inventory._ore || incoming._ore) return { ore: amount, _ore: inventory.ore ? stored : added };
    return { ore: amount };
  }
  const mixed = {};
  for (const key of grades) {
    const mass = (stored[key] || 0) + (added[key] || 0);
    if (mass) mixed[key] = mass;
  }
  const result = packet(amount, mixed);
  if (!result) throw new Error('Invalid ore composition.');
  return result;
}

export function splitOre(inventory, amount) {
  if (!validOreLots(inventory) || !positive(amount) || amount > (inventory.ore || 0)) return null;
  const remaining = inventory.ore - amount;
  if (!inventory._ore) return [{ ore: amount }, remaining ? { ore: remaining } : {}];
  if (!remaining) return [{ ore: amount, _ore: { ...inventory._ore } }, {}];
  const smaller = Math.min(amount, remaining), small = {}, large = {};
  for (const [key, mass] of Object.entries(inventory._ore)) {
    // Compute the smaller share directly to avoid cancellation on near-empty stock.
    small[key] = (Math.max(mass, smaller) / inventory.ore) * Math.min(mass, smaller);
    large[key] = mass - small[key];
  }
  const moved = packet(amount, amount <= remaining ? small : large);
  const left = packet(remaining, amount <= remaining ? large : small);
  return moved && left ? [moved, left] : null;
}
