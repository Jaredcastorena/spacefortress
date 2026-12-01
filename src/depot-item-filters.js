import { ITEM_STYLES, itemResource } from './item-lots.js';
import { TOOL_KINDS, TOOL_MATERIALS } from './tool-data.js';

export const DEFAULT_DEPOT_ITEM_FILTERS = Object.freeze({
  tools: Object.freeze({ kinds: null, materials: null, minQuality: 1, maxQuality: 4, minCondition: 0, maxCondition: 100 }),
  keepsakes: Object.freeze({ styles: null, minQuality: 1, maxQuality: 4 }),
});
const definitions = { kinds: TOOL_KINDS, materials: TOOL_MATERIALS, styles: ITEM_STYLES };
const plain = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const data = descriptor => descriptor && Object.hasOwn(descriptor, 'value') && descriptor.enumerable;
function validList(value, allowed) {
  if (value === null) return true;
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value), keys = Reflect.ownKeys(descriptors);
  if (keys.length !== value.length + 1 || !keys.includes('length')) return false;
  const seen = new Set();
  for (let i = 0; i < value.length; i++) {
    const descriptor = descriptors[i];
    if (!data(descriptor) || typeof descriptor.value !== 'string' || !Object.hasOwn(allowed, descriptor.value) || seen.has(descriptor.value)) return false;
    seen.add(descriptor.value);
  }
  return true;
}
export function validDepotItemFilter(resource, filter) {
  if (!Object.hasOwn(DEFAULT_DEPOT_ITEM_FILTERS, resource)) return false;
  if (filter === null) return true;
  if (!plain(filter)) return false;
  const descriptors = Object.getOwnPropertyDescriptors(filter), keys = Object.keys(DEFAULT_DEPOT_ITEM_FILTERS[resource]);
  if (Reflect.ownKeys(descriptors).length !== keys.length || !keys.every(key => data(descriptors[key]))) return false;
  if (!keys.filter(key => Object.hasOwn(definitions, key)).every(key => validList(descriptors[key].value, definitions[key]))) return false;
  const { minQuality, maxQuality } = filter;
  if (![minQuality, maxQuality].every(value => Number.isSafeInteger(value) && value >= 1 && value <= 4) || minQuality > maxQuality) return false;
  return resource !== 'tools' || [filter.minCondition, filter.maxCondition].every(value => Number.isFinite(value) && value >= 0 && value <= 100) && filter.minCondition <= filter.maxCondition;
}
export function normalizeDepotItemFilter(resource, filter) {
  if (!validDepotItemFilter(resource, filter) || filter === null) return null;
  return Object.fromEntries(Object.keys(DEFAULT_DEPOT_ITEM_FILTERS[resource]).map(key => [key,
    Object.hasOwn(definitions, key) && filter[key] !== null ? Object.keys(definitions[key]).filter(value => filter[key].includes(value)) : filter[key],
  ]));
}
export function depotItemAllowed(tile, item) {
  const resource = itemResource(item);
  if (!resource) return false;
  const rule = tile?.storage?.itemFilters?.[resource];
  if (rule === undefined) return true;
  if (rule === null || !validDepotItemFilter(resource, rule) || !Number.isSafeInteger(item.quality) || item.quality < rule.minQuality || item.quality > rule.maxQuality) return false;
  return resource === 'tools'
    ? (rule.kinds === null || rule.kinds.includes(item.kind)) && (rule.materials === null || rule.materials.includes(item.material)) && Number.isFinite(item.condition) && item.condition >= rule.minCondition && item.condition <= rule.maxCondition
    : rule.styles === null || rule.styles.includes(item.style);
}
export function depotItemFilterStatus(tile) {
  const rules = {}, matching = { tools: 0, keepsakes: 0 }, rejected = { tools: 0, keepsakes: 0 };
  for (const resource of Object.keys(DEFAULT_DEPOT_ITEM_FILTERS)) rules[resource] = normalizeDepotItemFilter(resource, tile?.storage?.itemFilters?.[resource] ?? null);
  for (const item of tile?.stock?._items || []) {
    const resource = itemResource(item);
    if (resource) (depotItemAllowed(tile, item) ? matching : rejected)[resource]++;
  }
  return { rules, matching, rejected };
}
