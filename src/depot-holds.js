import { RESOURCES } from './data.js';

// Withdrawal policy belongs to an actual depot slot, never to cargo metadata.
export function validDepotWithdrawalHolds(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== value.length + 1) return false;
  const seen = new Set();
  for (let i = 0; i < value.length; i++) {
    const descriptor = descriptors[i];
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value') || typeof descriptor.value !== 'string' ||
        !RESOURCES.includes(descriptor.value) || seen.has(descriptor.value)) return false;
    seen.add(descriptor.value);
  }
  return true;
}

export function normalizeDepotWithdrawalHolds(value) {
  return validDepotWithdrawalHolds(value) ? RESOURCES.filter(resource => value.includes(resource)) : [];
}

export function depotResourceHeld(tile, resource) {
  return tile?.building === 'stockpile' && validDepotWithdrawalHolds(tile.storage?.withdrawalHolds) && tile.storage.withdrawalHolds.includes(resource);
}

export const pileResourceHeld = (tile, resource) => validDepotWithdrawalHolds(tile?.pileHolds) && tile.pileHolds.includes(resource);
export const depotWithdrawalAllowed = (tile, sourceKind, resource) => sourceKind === 'drop' ? !pileResourceHeld(tile, resource) : sourceKind !== 'stock' || !depotResourceHeld(tile, resource);

export function pileHoldStatus(tile) {
  const resources = normalizeDepotWithdrawalHolds(tile?.pileHolds);
  return { resources, quantities: Object.fromEntries(resources.map(resource => [resource, tile.drop?.[resource] || 0])) };
}

export function depotHoldStatus(tile) {
  const resources = tile?.building === 'stockpile' ? normalizeDepotWithdrawalHolds(tile.storage?.withdrawalHolds) : [];
  return { resources, quantities: Object.fromEntries(resources.map(resource => [resource, tile.stock?.[resource] || 0])) };
}
