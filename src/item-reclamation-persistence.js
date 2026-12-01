import { TOOL_KINDS, TOOL_RECIPES } from './tool-data.js';
import { validItemLots } from './item-lots.js';
import { RESOURCES } from './data.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const array = value => Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && Reflect.ownKeys(value).length === value.length + 1 && Array.from({ length: value.length }, (_, i) => field(value, i)).every(d => d?.enumerable && Object.hasOwn(d, 'value'));
const values = value => array(value) ? Array.from({ length: value.length }, (_, i) => data(value, i)) : [];
const reserved = key => /^(?:reclaimitem|itemreclamation)/.test((typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase());
const fail = reason => { throw new Error(`Invalid item reclamation ${reason}.`); };
function plain(value) {
  if (!record(value) || Reflect.ownKeys(value).some(key => { const d = field(value, key); return !d.enumerable || !Object.hasOwn(d, 'value'); })) fail('field descriptor');
}

// Read only descriptors here: this runs on the original save, before migration
// can discard a shadow field or turn an accessor into ordinary saved data.
function physicalOwners(s) {
  const machines = new Map(), items = new Map(), sites = data(s, 'sites');
  const put = (inventory, chain) => {
    const list = data(inventory, '_items');
    if (!record(inventory) || !field(inventory, '_items')) return;
    plain(inventory);
    if (!array(list)) fail('item list descriptor');
    for (const item of values(list)) {
      plain(item);
      const id = data(item, 'id');
      if (typeof id !== 'string') continue;
      const owners = items.get(id) || [];
      owners.push({ item, chain: [...chain, inventory, list, item] }); items.set(id, owners);
    }
  };
  if (record(sites)) for (const id of Reflect.ownKeys(sites)) {
    const site = data(sites, id), size = data(site, 'size'), tiles = data(site, 'tiles'), levels = data(site, 'levels');
    if (typeof id !== 'string' || !record(site) || data(site, 'id') !== id || !Number.isSafeInteger(size) || size < 1 || !array(tiles) || field(site, 'levels') && !array(levels)) continue;
    const floors = levels === undefined ? [0] : values(levels).map(level => data(level, 'z'));
    if (!floors.length || !floors.every(Number.isSafeInteger) || new Set(floors).size !== floors.length || tiles.length !== size * size * floors.length) continue;
    values(tiles).forEach((tile, index) => {
      const x = data(tile, 'x'), y = data(tile, 'y'), z = data(tile, 'z');
      if (!record(tile) || ![x, y, z].every(Number.isSafeInteger) || x < 0 || y < 0 || x >= size || y >= size || !floors.includes(z) || floors.indexOf(z) * size * size + y * size + x !== index || field(tile, 'site') && data(tile, 'site') !== id) return;
      const chain = [sites, site, tiles, tile], machine = data(tile, 'machine');
      for (const slot of ['stock', 'drop', 'imports']) put(data(tile, slot), chain);
      put(data(data(tile, 'sanitary'), 'output'), [...chain, data(tile, 'sanitary')]);
      if (record(machine)) {
        if (data(tile, 'building') === 'toolbench') machines.set(machine, [...chain, machine]);
        for (const slot of ['input', 'output', 'batch']) put(data(machine, slot), [...chain, machine]);
      }
    });
  }
  const crew = data(s, 'crew'), jobs = data(s, 'jobs');
  for (const c of values(crew)) {
    put(data(c, 'carry'), [crew, c]);
    put(data(data(c, 'possessions'), 'inventory'), [crew, c, data(c, 'possessions')]);
  }
  for (const job of values(jobs)) {
    put(data(job, 'materials'), [jobs, job]);
    const sources = data(job, 'sources');
    for (const source of values(sources)) put(data(source, 'items'), [jobs, job, sources, source]);
  }
  const mission = data(s, 'mission'), shuttle = data(s, 'shuttle');
  put(data(mission, 'cargo'), [mission]);
  for (const slot of ['supplies', 'freight']) put(data(shuttle, slot), [shuttle]);
  return { machines, items };
}

export function validateOriginalItemReclamation(s) {
  if (!record(s)) fail('save');
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), marked = new Set();
  while (pending.length) {
    const value = pending.pop(); if (!object(value) || seen.has(value)) continue; seen.add(value);
    for (let proto = Object.getPrototypeOf(value); proto; proto = Object.getPrototypeOf(proto)) {
      if (prototypes.has(proto)) break;
      if (Reflect.ownKeys(proto).some(reserved)) fail('inherited shadow');
      prototypes.add(proto);
    }
    for (const key of Reflect.ownKeys(value)) {
      const d = field(value, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 102) fail('legacy field');
        if (key !== 'reclaimItem' || !d.enumerable || !isData) fail('field');
        marked.add(value);
      }
      if (isData && object(d.value)) { references.set(d.value, (references.get(d.value) || 0) + 1); pending.push(d.value); }
    }
  }
  if (!marked.size) return;
  if (references.has(s)) fail('shared owner');
  const { machines, items } = physicalOwners(s), requested = new Set();
  const unique = value => { if (references.get(value) !== 1) fail('shared owner'); };
  for (const machine of marked) {
    const chain = machines.get(machine); if (!chain) fail('owner or misplaced field');
    chain.forEach(unique); plain(machine);
    const id = data(machine, 'reclaimItem'), nextId = data(s, 'nextItemId');
    if (typeof id !== 'string' || !/^item-[1-9]\d*$/.test(id) || !Number.isSafeInteger(nextId) || !Number.isSafeInteger(Number(id.slice(5))) || Number(id.slice(5)) >= nextId) fail('item identity');
    if (requested.has(id)) fail('duplicate target'); requested.add(id);
    const recipe = TOOL_RECIPES[data(machine, 'recipeId')], order = data(machine, 'order'), batch = data(machine, 'batch');
    plain(order); plain(batch); unique(order); unique(batch);
    const emptyBatch = Reflect.ownKeys(batch).every(key => RESOURCES.includes(key) && data(batch, key) === 0);
    if (!recipe?.reclaim || data(order, 'mode') !== 'batches' || data(order, 'limit') !== 1 || data(order, 'remaining') !== 1 || data(machine, 'progress') !== 0 || !emptyBatch || field(machine, 'batchRecipeId')) fail('pending one-batch configuration');
    // Public availability is deliberately not a save requirement. A consumer
    // can move, hold or consume this identity while the one-shot demand waits.
    for (const owner of items.get(id) || []) {
      owner.chain.forEach(unique); plain(owner.item);
      const copy = Object.fromEntries(Reflect.ownKeys(owner.item).map(key => [key, data(owner.item, key)]));
      if (!Object.hasOwn(TOOL_KINDS, data(owner.item, 'kind')) || data(owner.item, 'material') !== recipe.material || !validItemLots({ tools: 1, _items: [copy] }, true)) fail('target tool');
    }
  }
}

export function validateItemReclamation(s) {
  validateOriginalItemReclamation(s);
}
