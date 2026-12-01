import { FOOD_KINDS, MEAL_RECIPES, FOOD_LIFETIME } from './food-data.js';

export const DEFAULT_DEPOT_FOOD_FILTER = Object.freeze({ preparation: 'any', kinds: null, recipes: null, minQuality: 1, maxQuality: 4, minFreshness: 0 });
const plain = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const data = descriptor => descriptor && Object.hasOwn(descriptor, 'value') && descriptor.enumerable;
function validList(value, definitions) {
  if (value === null) return true;
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value), keys = Reflect.ownKeys(descriptors), seen = new Set();
  if (keys.length !== value.length + 1 || !keys.includes('length')) return false;
  for (let i = 0; i < value.length; i++) {
    const descriptor = descriptors[i];
    if (!data(descriptor) || typeof descriptor.value !== 'string' || !Object.hasOwn(definitions, descriptor.value) || seen.has(descriptor.value)) return false;
    seen.add(descriptor.value);
  }
  return true;
}
export function validDepotFoodFilter(filter) {
  if (filter === null) return true;
  if (!plain(filter)) return false;
  const descriptors = Object.getOwnPropertyDescriptors(filter), keys = Object.keys(DEFAULT_DEPOT_FOOD_FILTER);
  if (Reflect.ownKeys(descriptors).length !== keys.length || !keys.every(key => data(descriptors[key]))) return false;
  if (!validList(filter.kinds, FOOD_KINDS) || !validList(filter.recipes, MEAL_RECIPES) || filter.kinds !== null && filter.kinds === filter.recipes) return false;
  return ['any', 'raw', 'prepared'].includes(filter.preparation) && [filter.minQuality, filter.maxQuality].every(n => Number.isSafeInteger(n) && n >= 1 && n <= 4) && filter.minQuality <= filter.maxQuality && Number.isFinite(filter.minFreshness) && filter.minFreshness >= 0 && filter.minFreshness <= 100;
}
export function normalizeDepotFoodFilter(filter) {
  if (filter === null || !validDepotFoodFilter(filter)) return null;
  return { preparation: filter.preparation, kinds: filter.kinds === null ? null : Object.keys(FOOD_KINDS).filter(kind => filter.kinds.includes(kind)), recipes: filter.recipes === null ? null : Object.keys(MEAL_RECIPES).filter(recipe => filter.recipes.includes(recipe)), minQuality: filter.minQuality, maxQuality: filter.maxQuality, minFreshness: filter.minFreshness };
}
export function selectiveDepotFoodFilter(filter) {
  return filter !== undefined && filter !== null && JSON.stringify(normalizeDepotFoodFilter(filter)) !== JSON.stringify(DEFAULT_DEPOT_FOOD_FILTER);
}
export function foodLotAllowed(lot, filter) {
  if (filter === undefined || filter === null) return true;
  if (!validDepotFoodFilter(filter) || !lot || !Number.isFinite(lot.age) || 100 * (1 - lot.age / FOOD_LIFETIME) < filter.minFreshness) return false;
  if (lot.meal) return filter.preparation !== 'raw' && (filter.recipes === null || filter.recipes.includes(lot.meal.recipeId)) && lot.meal.quality >= filter.minQuality && lot.meal.quality <= filter.maxQuality;
  return filter.preparation !== 'prepared' && (filter.kinds === null || filter.kinds.includes(lot.kind || 'ration'));
}
