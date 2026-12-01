import { validDepotItemFilter } from './depot-item-filters.js';

const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const object = value => value !== null && ['object', 'function'].includes(typeof value);
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const descriptor = field(value, key); return descriptor?.enumerable && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined; };
const reserved = key => /^(itemfilters|depotitemfilters)/.test((typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase());
const fail = part => { throw new Error(`Invalid depot item filters ${part}.`); };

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
export function validateDepotItemFilters(s) {
  if (!record(s)) fail('owner');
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
      if (reserved(key)) {
        if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 96) fail('legacy schema');
        if (key !== 'itemFilters' || !owners.has(value) || !descriptor.enumerable || !isData) fail('owner or shadow');
        const rules = descriptor.value;
        if (!record(rules)) fail('policy');
        for (const resource of Reflect.ownKeys(rules)) {
          if (!['tools', 'keepsakes'].includes(resource) || !field(rules, resource)?.enumerable || !Object.hasOwn(field(rules, resource), 'value') || data(rules, resource) === null || !validDepotItemFilter(resource, data(rules, resource))) fail('rule');
        }
        policies.push({ owner: value, rules });
      }
      if (isData && object(descriptor.value)) {
        references.set(descriptor.value, (references.get(descriptor.value) || 0) + 1);
        pending.push(descriptor.value);
      }
    }
  }
  for (const { owner, rules } of policies) {
    const owned = [...owners.get(owner), rules, ...Object.values(rules)];
    for (const rule of Object.values(rules)) for (const value of Object.values(rule)) if (object(value)) owned.push(value);
    if (owned.some(value => references.get(value) !== 1)) fail('shared policy owner');
  }
}
