const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d && Object.hasOwn(d, 'value') ? d.value : undefined; };
const normalized = value => (typeof value === 'symbol' ? value.description || '' : String(value)).replace(/[^a-z]/gi, '').toLowerCase();
const recipes = new Set(['millsiltgrain', 'flourflatbread', 'curdpastry']);
const recipeField = key => ['recipe', 'recipeid', 'batchrecipeid'].includes(normalized(key));
const foodField = key => ['kind', 'foodkind', 'outputkind'].includes(normalized(key));
const fail = part => { throw new Error(`Invalid grain milling ${part}.`); };
const futureRecipe = value => typeof value === 'string' && recipes.has(normalized(value));
const futureFood = value => typeof value === 'string' && normalized(value) === 'siltflour';

function selector(value, kinds) {
  if (!object(value)) return;
  const seen = new WeakSet();
  for (let owner = value; object(owner) && !seen.has(owner); owner = Object.getPrototypeOf(owner)) {
    seen.add(owner);
    for (const key of Reflect.ownKeys(owner)) {
      if (key === 'length') continue;
      const d = field(owner, key);
      if (kinds === 'counts' && normalized(key) === 'siltflour') fail('legacy flour claim');
      if (Object.hasOwn(d, 'value')) {
        if ((kinds === 'recipes' ? futureRecipe : futureFood)(d.value)) fail('legacy food selection');
      } else if (/^(0|[1-9]\d*)$/.test(String(key)) || kinds === 'counts' && owner !== Object.prototype) fail('selector descriptor');
    }
  }
}
function inspect(owner) {
  for (const key of Reflect.ownKeys(owner)) {
    const d = field(owner, key), name = normalized(key), isData = Object.hasOwn(d, 'value');
    if (name === 'building' || recipeField(key) || foodField(key) || ['foodkinds', 'ingredients', 'kinds', 'recipes'].includes(name)) {
      if (!isData || !d.enumerable) fail('legacy semantic descriptor');
      if (name === 'building' && typeof d.value === 'string' && normalized(d.value) === 'grainmill') fail('legacy building reference');
      if (recipeField(key) && futureRecipe(d.value)) fail('legacy recipe reference');
      if (foodField(key) && futureFood(d.value)) fail('legacy flour lot');
      if (name === 'foodkinds' || name === 'ingredients') selector(d.value, 'counts');
      if (name === 'kinds') selector(d.value, 'kinds');
      if (name === 'recipes') selector(d.value, 'recipes');
    }
  }
}

// Original-schema gate only. Current machinery, paid batches, cargo, food lot
// ages and recipe ownership remain under ordinary production/save admission.
// Inspect typed fields and selectors; names/descriptions/log prose are not state.
export function validateOriginalGrainMilling(s) {
  if (!record(s)) fail('save');
  const version = data(s, 'version');
  if (!Number.isSafeInteger(version) || version < 40) fail('original version');
  if (version >= 119) return;
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet();
  while (pending.length) {
    const value = pending.pop(); if (!object(value) || seen.has(value)) continue; seen.add(value); inspect(value);
    for (let prototype = Object.getPrototypeOf(value); object(prototype) && !prototypes.has(prototype); prototype = Object.getPrototypeOf(prototype)) {
      prototypes.add(prototype); inspect(prototype);
    }
    for (const key of Reflect.ownKeys(value)) {
      const d = field(value, key);
      if (Object.hasOwn(d, 'value') && object(d.value)) pending.push(d.value);
    }
  }
}
