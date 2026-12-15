import { LATTICES } from './mineral-laws.js';

// Tool edges and installed structures share the same bonded lattice.
function properties({name, speed, wear, layers, shifts, conductivity, damageMultiplier}) {
  const extraCost = Object.freeze(layers ? {components: layers} : {});
  return Object.freeze({
    name, tool: Object.freeze({speed, wear}),
    structure: Object.freeze({
      extraCost, workMultiplier: 1 + shifts / 8, conductivity, damageMultiplier,
      repairCost: Object.freeze({alloy: 1, ...extraCost}), repairWork: 5 + 3 * layers,
    }),
  });
}
export const MATERIALS = Object.freeze(Object.fromEntries(
  Object.entries(LATTICES).map(([id, lattice]) => [id, properties(lattice)])
));
export const STRUCTURAL_BUILDINGS = Object.freeze(['floor','wall','door']);
export const DEFAULT_MATERIAL = 'alloy';
export const SOLID_FLOOR_CONDUCTANCE = .015;
