import { RECIPES, RESOURCES } from './data.js';
import { ITEM_RESOURCES } from './item-lots.js';
import { tileAt } from './spatial.js';

const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const dataField = (value, key) => {
  const field = Object.getOwnPropertyDescriptor(value, key);
  return !!field && Object.hasOwn(field, 'value') && field.enumerable;
};
const exact = (value, fields) => record(value) && Reflect.ownKeys(value).length === fields.length && fields.every(key => dataField(value, key));
const conditionKey = key => (typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase().startsWith('productionconditions');
const fail = part => { throw new Error(`Invalid production conditions ${part}.`); };

// Inspect the original save before migration can erase an unsupported field.
// Conditions belong only to actual staffed machines at declared physical cells.
export function validateProductionConditions(s) {
  if (!record(s)) fail('owner');
  const owners = new Set();
  for (const [id, site] of Object.entries(s.sites || {})) {
    if (!record(site) || site.id !== id || !Array.isArray(site.tiles)) continue;
    for (const tile of site.tiles) {
      if (!record(tile) || !record(tile.machine) || !Object.hasOwn(RECIPES, tile.building)) continue;
      const recipe = RECIPES[tile.building];
      if (recipe.automatic || recipe.lifeSupport || tileAt(site, tile) !== tile) continue;
      if (owners.has(tile.machine)) fail('shared owner');
      owners.add(tile.machine);
    }
  }
  const pending = [s], seen = new WeakSet();
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      const field = Object.getOwnPropertyDescriptor(value, key);
      if (conditionKey(key)) {
        if (!Number.isSafeInteger(s.version) || s.version < 93) fail('legacy schema');
        if (key !== 'productionConditions' || !owners.has(value) || !dataField(value, key)) fail('owner or shadow');
        const rules = field.value;
        if (!Array.isArray(rules) || Object.getPrototypeOf(rules) !== Array.prototype || rules.length > 8 || Reflect.ownKeys(rules).length !== rules.length + 1) fail('list');
        const pairs = new Set();
        for (let i = 0; i < rules.length; i++) {
          if (!dataField(rules, i) || !exact(rules[i], ['resource', 'operator', 'amount'])) fail('rule');
          const { resource, operator, amount } = rules[i];
          if (!RESOURCES.includes(resource) || !['at_least', 'below'].includes(operator) || !Number.isFinite(amount) || amount < 0 || amount > 1000000 || ITEM_RESOURCES.includes(resource) && !Number.isInteger(amount)) fail('rule value');
          const pair = `${resource}:${operator}`;
          if (pairs.has(pair)) fail('duplicate rule');
          pairs.add(pair);
        }
      }
      if (Object.hasOwn(field, 'value') && field.value && typeof field.value === 'object') pending.push(field.value);
    }
  }
}
