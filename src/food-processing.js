import { FOOD_KINDS, MEAL_RECIPES } from './food-data.js';
import { foodLots, planFoodSelection, storeLots, validFoodLots } from './food-lots.js';

// Meals already declare raw ingredient kinds. Explicit processing recipes use
// the same physical selection rules without acquiring cooked-meal metadata.
export const usesRawFood = recipe => !!recipe && (recipe.foodProcessing === true || Object.hasOwn(MEAL_RECIPES, recipe.id));

export function processRawFood(ingredients, recipe) {
  if (!recipe?.foodProcessing || !Object.hasOwn(FOOD_KINDS, recipe.outputKind) || !ingredients || !validFoodLots(ingredients) ||
      recipe.input.food !== recipe.output.food || ingredients.food !== recipe.input.food ||
      Object.keys(ingredients).some(key => !['food', '_food'].includes(key)) ||
      foodLots(ingredients).some(lot => lot.meal || !recipe.foodKinds?.[lot.kind || 'ration'])) {
    throw new Error('Invalid raw food processing batch.');
  }
  const lots = planFoodSelection(ingredients, recipe.input.food, { rawOnly: true, foodKinds: recipe.foodKinds });
  if (lots === null) throw new Error('Invalid raw food processing batch.');
  const output = { food: recipe.output.food };
  storeLots(output, lots.map(lot => ({ kind: recipe.outputKind, amount: lot.amount, age: lot.age })));
  return output;
}
