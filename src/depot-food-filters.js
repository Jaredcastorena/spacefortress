import { usesRawFood } from './food-processing.js';
import { recipeFor } from './production.js';
import { foodLots } from './food-lots.js';
import { DEFAULT_DEPOT_FOOD_FILTER, foodLotAllowed, normalizeDepotFoodFilter, selectiveDepotFoodFilter } from './food-filter-rules.js';
import { roomAcceptsResource } from './rooms.js';

export function depotFoodFilterStatus(inventory, filter) {
  let matching = 0, rejected = 0;
  for (const lot of foodLots(inventory)) {
    if (foodLotAllowed(lot, filter)) matching += lot.amount; else rejected += lot.amount;
  }
  return { rule: normalizeDepotFoodFilter(filter ?? null), matching, rejected };
}

// Resolve current policies at every offer, claim projection and physical pickup.
// The intent stores quantities, never copied portions whose ages could go stale.
export function depotFoodHaulSelector(site, source, sourceKind, target, destinationKind, foodKinds, forcePolicy = false) {
  const base = foodKinds ? { rawOnly: true, foodKinds } : destinationKind === 'input' && !!target && usesRawFood(recipeFor(target, 'selected'));
  if (destinationKind !== 'stock') return base;
  const destinationFilter = target?.storage?.foodFilter;
  const sourceFilter = sourceKind === 'stock' ? source?.storage?.foodFilter : undefined;
  if (!forcePolicy && !selectiveDepotFoodFilter(destinationFilter) && !selectiveDepotFoodFilter(sourceFilter)) return base;
  const selector = typeof base === 'object' ? { ...base } : base ? { rawOnly: true } : {};
  if (selectiveDepotFoodFilter(destinationFilter)) selector.foodFilter = destinationFilter;
  const uphill = sourceKind !== 'stock' || target?.storage?.priority > source?.storage?.priority;
  const sourceAccepts = source?.building === 'stockpile' && source.storage?.accepted.includes('food') && roomAcceptsResource(site, source, 'food');
  if (!uphill && sourceAccepts) selector.rejectFoodFilter = sourceFilter ?? DEFAULT_DEPOT_FOOD_FILTER;
  return Object.keys(selector).length ? selector : false;
}
