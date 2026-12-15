import { validDepotFoodFilter } from './food-filter-rules.js';
import { validDepotOreFilter } from './depot-ore-filters.js';

const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const object = value => value !== null && ['object', 'function'].includes(typeof value);
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const descriptor = field(value, key); return descriptor?.enumerable && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined; };
const filters = {
  food: { key: 'foodFilter', since: 97, valid: value => record(value) && validDepotFoodFilter(value) },
  ore: { key: 'oreFilter', since: 135, valid: validDepotOreFilter },
};
const reserved = key => /^(?:depot)?(food|ore)filter/.exec((typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase())?.[1];
const fail = (part, kind) => {
  const scope = kind ? `depot ${kind} filters` : 'depot food filters or depot ore filters';
  throw new Error(`Invalid ${scope} ${part}.`);
};

// Resolve physical storage owners using data descriptors only. Invalid or
// undeclared positions cannot acquire policy ownership before other save checks.
function storageOwners(s) {
  const owners = new Map(), sites = data(s, 'sites');
  if (!record(sites)) return owners;
  for (const id of Reflect.ownKeys(sites)) {
    const site = data(sites, id), tiles = data(site, 'tiles'), size = data(site, 'size');
    if (typeof id !== 'string' || !record(site) || data(site, 'id') !== id || !Array.isArray(tiles) || Object.getPrototypeOf(tiles) !== Array.prototype || !Number.isSafeInteger(size) || size <= 0 || !Number.isSafeInteger(size * size)) continue;
    const levels = data(site, 'levels');
    if (field(site, 'levels') && levels === undefined) continue;
    let floors = [0];
    if (levels !== undefined) {
      if (!Array.isArray(levels) || Object.getPrototypeOf(levels) !== Array.prototype || !levels.length) continue;
      floors = Array.from({ length: levels.length }, (_, i) => data(data(levels, i), 'z'));
      if (floors.some(z => !Number.isSafeInteger(z)) || new Set(floors).size !== floors.length) continue;
    }
    for (let index = 0; index < tiles.length; index++) {
      const tile = data(tiles, index);
      if (!record(tile) || data(tile, 'building') !== 'stockpile') continue;
      const storageField = field(tile, 'storage'), storage = data(tile, 'storage');
      if (storageField && (!storageField.enumerable || !Object.hasOwn(storageField, 'value'))) fail('storage descriptor');
      if (!record(storage)) continue;
      const x = data(tile, 'x'), y = data(tile, 'y'), z = data(tile, 'z'), floor = floors.indexOf(z), tileSite = data(tile, 'site');
      if (![x, y, z].every(Number.isSafeInteger) || x < 0 || y < 0 || x >= size || y >= size || floor < 0 || field(tile, 'site') && tileSite === undefined || tileSite !== undefined && tileSite !== id || floor * size * size + y * size + x !== index) continue;
      owners.set(storage, [sites, site, tiles, tile, storage]);
    }
  }
  return owners;
}

// Inspect the ORIGINAL save: old schemas must not smuggle policies through
// migration, and aliases must not make one policy serve multiple owners.
export function validateDepotFoodAndOreFilters(s) {
  if (!record(s)) fail('owner');
  const version = data(s, 'version');
  const owners = storageOwners(s), pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), policies = [];
  while (pending.length) {
    const value = pending.pop();
    if (!object(value) || seen.has(value)) continue;
    seen.add(value);
    for (let proto = Object.getPrototypeOf(value); proto; proto = Object.getPrototypeOf(proto)) {
      if (prototypes.has(proto)) break;
      if (Reflect.ownKeys(proto).some(reserved)) fail('inherited shadow');
      prototypes.add(proto);
    }
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = field(value, key), isData = Object.hasOwn(descriptor, 'value');
      const kind = reserved(key);
      if (kind) {
        const filter = filters[kind];
        if (!Number.isSafeInteger(version) || version < filter.since) fail('legacy schema', kind);
        if (key !== filter.key || !owners.has(value) || !descriptor.enumerable || !isData) fail('owner or shadow', kind);
        const rule = descriptor.value;
        if (!filter.valid(rule)) fail('rule', kind);
        policies.push({ owner: value, rule });
      }
      if (isData && object(descriptor.value)) {
        references.set(descriptor.value, (references.get(descriptor.value) || 0) + 1);
        pending.push(descriptor.value);
      }
    }
  }
  for (const { owner, rule } of policies) {
    const owned = [...owners.get(owner)];
    // Ore rules are primitive strings. Food rules and their lists also own references.
    if (object(rule)) {
      owned.push(rule);
      for (const key of Reflect.ownKeys(rule)) {
        const value = data(rule, key);
        if (object(value)) owned.push(value);
      }
    }
    if (owned.some(value => references.get(value) !== 1)) fail('shared policy owner');
  }
}
