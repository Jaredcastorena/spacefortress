import { MINERALS } from './mineral-laws.js';
import { oreLots, validOreLots } from './ore-lots.js';

// A cut from any pile has the same composition as the entire pile. Never
// select a fraction of one mineral out of an already blended inventory.
export const ORE_FILTERS = Object.freeze([...Object.keys(MINERALS), 'pooled', 'mixed']);
export const validDepotOreFilter = value => ORE_FILTERS.includes(value);

export function oreGrade(inventory) {
  const grades = Object.keys(oreLots(inventory));
  return grades.length > 1 ? 'mixed' : grades[0] ?? null;
}

export function acceptsOre(tile, inventory) {
  const rule = tile.storage?.oreFilter;
  return !inventory?.ore || rule === undefined || (validOreLots(inventory) && oreGrade(inventory) === rule);
}

export function depotOreFilterStatus(inventory, filter) {
  const grade = oreGrade(inventory);
  const amount = inventory?.ore ?? 0;
  const accepted = filter == null || grade === filter;
  return { rule: filter ?? null, grade, matching: accepted ? amount : 0, rejected: accepted ? 0 : amount };
}

// After a rule change, clear the old grade before adding new ore. Held or
// reserved material can keep this lane closed without blocking other goods.
export function acceptsOreDelivery(tile, inventory) {
  return !inventory?.ore || (acceptsOre(tile, inventory) && acceptsOre(tile, tile.stock));
}
