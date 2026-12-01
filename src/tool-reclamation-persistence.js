import { TOOL_RECIPES } from './tool-data.js';

const object = value => value !== null && typeof value === 'object';
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const descriptor = field(value, key); return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined; };
const fail = reason => { throw new Error(`Invalid tool reclamation ${reason}.`); };

// New recipe references and retained raw outputs must not be smuggled through
// an older schema's migration. Current machine/batch ownership is validated by
// the ordinary production and inventory validators after migration.
export function validateOriginalToolReclamation(s) {
  if (!object(s)) fail('save');
  const version = data(s, 'version'), legacy = !Number.isSafeInteger(version) || version < 99;
  const ids = new Set(Object.values(TOOL_RECIPES).filter(recipe => recipe.reclaim).map(recipe => recipe.id));
  const pending = [s], seen = new WeakSet();
  while (pending.length) {
    const value = pending.pop();
    if (!object(value) || seen.has(value)) continue;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = field(value, key), isData = Object.hasOwn(descriptor, 'value');
      if (key === 'recipeId' || key === 'batchRecipeId') {
        if (!isData || !descriptor.enumerable) fail('recipe descriptor');
        if (legacy && ids.has(descriptor.value)) fail('legacy recipe reference');
      }
      if (isData && object(descriptor.value)) pending.push(descriptor.value);
    }
    if (data(value, 'building') === 'toolbench') {
      const machine = data(value, 'machine'), outputField = field(machine, 'output');
      if (outputField && (!Object.hasOwn(outputField, 'value') || !outputField.enumerable)) fail('output descriptor');
      const output = data(machine, 'output');
      if (legacy && object(output) && ['alloy', 'components'].some(resource => field(output, resource))) fail('legacy raw output');
    }
  }
}
