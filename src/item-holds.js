import { ITEM_RESOURCES, itemResource } from './item-lots.js';

// A pickup policy on the actual item, never on a copied claim or resource total.
export const itemWithdrawalAllowed = item => item?.withdrawalHold !== true;
export function withdrawableItemInventory(inventory) {
  if (!inventory) return inventory;
  const held = (inventory._items || []).filter(item => !itemWithdrawalAllowed(item));
  if (!held.length) return { ...inventory };
  const view = { ...inventory }, items = (inventory._items || []).filter(itemWithdrawalAllowed);
  if (items.length) view._items = items; else delete view._items;
  for (const resource of ITEM_RESOURCES) {
    const count = held.filter(item => itemResource(item) === resource).length;
    if (count) { view[resource] = Math.max(0, (inventory[resource] || 0) - count); if (!view[resource]) delete view[resource]; }
  }
  return view;
}

// Resolve every requested identity against the physical owner. Generic claims
// choose allowed identities in native order; exact claims never substitute.
export function planItemWithdrawal(inventory, request) {
  if (!inventory || !request) return null;
  const counts = ITEM_RESOURCES.map(resource => request[resource] === undefined ? 0 : request[resource]);
  if (counts.some(count => !Number.isSafeInteger(count) || count < 0)) return null;
  const total = counts.reduce((sum, count) => sum + count, 0), references = request._items;
  if (references !== undefined && (!Array.isArray(references) || references.length !== total || references.some(item => !item || typeof item.id !== 'string') || new Set(references.map(item => item.id)).size !== total)) return null;
  const available = (inventory._items || []).filter(itemWithdrawalAllowed), chosen = [];
  for (const [index, resource] of ITEM_RESOURCES.entries()) {
    const items = available.filter(item => itemResource(item) === resource && (references === undefined || references.some(reference => reference.id === item.id)));
    if (items.length < counts[index] || references !== undefined && items.length !== counts[index]) return null;
    chosen.push(...items.slice(0, counts[index]));
  }
  return { ...request, ...(total || references !== undefined ? { _items: chosen.map(item => ({ ...item })) } : {}) };
}
