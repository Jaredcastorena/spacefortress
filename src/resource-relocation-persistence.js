import { RESOURCES } from './data.js';
import { validCrewId } from './crew-identity.js';
import { validFoodLots } from './food-lots.js';
import { validOreLots } from './ore-lots.js';
import { FOOD_KINDS } from './food-data.js';
import { PACKAGED_RESOURCES } from './packaged-water.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const array = value => Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && Reflect.ownKeys(value).length === value.length + 1 && Array.from({ length: value.length }, (_, i) => field(value, i)).every(d => d?.enumerable && Object.hasOwn(d, 'value'));
const values = value => array(value) ? Array.from({ length: value.length }, (_, i) => data(value, i)) : [];
const finite = value => Number.isFinite(value) && value >= 0;
const fail = reason => { throw new Error(`Invalid resource relocation ${reason}.`); };
const reserved = key => /^(?:relocationresource|resourcerelocation|pileholds|pilewithdrawalholds)/.test((typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase());
const JOB_KEYS = ['id', 'site', 'x', 'y', 'z', 'kind', 'building', 'cost', 'sources', 'materials', 'work', 'remaining', 'worker', 'priority', 'blockedReason', 'missingFood', 'foodSpoiled', 'relocationResource'];

function keys(value, required, optional = []) {
  if (!record(value) || required.some(key => !field(value, key)) || Reflect.ownKeys(value).some(key => ![...required, ...optional].includes(key))) fail('object fields');
  for (const key of Reflect.ownKeys(value)) {
    const d = field(value, key);
    if (!d.enumerable || !Object.hasOwn(d, 'value')) fail('field descriptor');
  }
}

// A policy or relocation coordinate must resolve to the actual installed tile,
// not a detached lookalike, an undeclared deck, or a shifted tiles-array entry.
function tileOwners(s) {
  const owners = new Map(), sites = data(s, 'sites');
  if (!record(sites)) return owners;
  for (const id of Reflect.ownKeys(sites)) {
    const site = data(sites, id), tiles = data(site, 'tiles'), size = data(site, 'size'), levels = data(site, 'levels');
    if (typeof id !== 'string' || !record(site) || data(site, 'id') !== id || !array(tiles) || !Number.isSafeInteger(size) || size <= 0 || !Number.isSafeInteger(size * size)) continue;
    if (field(site, 'levels') && !array(levels)) continue;
    const floors = levels === undefined ? [0] : values(levels).map(level => data(level, 'z'));
    if (!floors.length || floors.some(z => !Number.isSafeInteger(z)) || new Set(floors).size !== floors.length || tiles.length !== floors.length * size * size) continue;
    for (let i = 0; i < tiles.length; i++) {
      const tile = data(tiles, i), x = data(tile, 'x'), y = data(tile, 'y'), z = data(tile, 'z'), tileSite = data(tile, 'site');
      if (!record(tile) || ![x, y, z].every(Number.isSafeInteger) || x < 0 || y < 0 || x >= size || y >= size || !floors.includes(z) || floors.indexOf(z) * size * size + y * size + x !== i || field(tile, 'site') && tileSite !== id) continue;
      owners.set(tile, { id, x, y, z, chain: [sites, site, tiles, tile] });
    }
  }
  return owners;
}

function parcel(inventory, resource, unique) {
  const packaged = PACKAGED_RESOURCES.find(kind => kind.resource === resource);
  keys(inventory, [], [resource, ...(resource === 'food' ? ['_food'] : []), ...(resource === 'ore' ? ['_ore'] : []), ...(packaged ? [packaged.heatField] : [])]);
  unique(inventory);
  const amount = data(inventory, resource) ?? 0;
  if (!finite(amount) || field(inventory, resource) && data(inventory, resource) === undefined) fail('parcel amount');
  if (resource === 'ore') {
    if (!validOreLots(inventory)) fail('ore composition');
    if (field(inventory, '_ore')) unique(data(inventory, '_ore'));
  }
  if (resource === 'food') {
    const lots = data(inventory, '_food');
    if (field(inventory, '_food')) {
      if (!array(lots)) fail('food list'); unique(lots);
      for (const lot of values(lots)) {
        keys(lot, ['amount', 'age'], ['kind', 'meal']); unique(lot);
        if (!finite(data(lot, 'amount')) || !finite(data(lot, 'age')) || field(lot, 'kind') && typeof data(lot, 'kind') !== 'string') fail('food fields');
        if (field(lot, 'meal')) {
          const meal = data(lot, 'meal'); keys(meal, ['id', 'maker', 'quality', 'created'], ['recipeId', 'ingredients']); unique(meal);
          if (typeof data(meal, 'id') !== 'string' || typeof data(meal, 'maker') !== 'string' || !Number.isInteger(data(meal, 'quality')) || !Number.isSafeInteger(data(meal, 'created')) || field(meal, 'recipeId') && typeof data(meal, 'recipeId') !== 'string') fail('meal fields');
          if (field(meal, 'ingredients')) {
            const ingredients = data(meal, 'ingredients'); keys(ingredients, [], Object.keys(FOOD_KINDS)); unique(ingredients);
            if (Reflect.ownKeys(ingredients).some(kind => !Number.isFinite(data(ingredients, kind)) || data(ingredients, kind) <= 0)) fail('meal ingredients');
          }
        }
      }
    }
    if (!validFoodLots(inventory)) fail('food metadata');
  }
  if (packaged && !packaged.valid(inventory)) fail('packaged heat');
  return amount;
}

function validateJob(s, job, unique, position) {
  keys(job, JOB_KEYS); unique(job);
  const id = data(job, 'id'), siteId = data(job, 'site'), resource = data(job, 'relocationResource'), cost = data(job, 'cost');
  if (typeof id !== 'string' || !/^job-[1-9]\d*$/.test(id) || data(job, 'kind') !== 'relocateResource' || !RESOURCES.includes(resource) || ['tools', 'keepsakes'].includes(resource) || data(job, 'building') !== null || data(job, 'work') !== 2 || !finite(data(job, 'remaining')) || data(job, 'remaining') > 2 || ![1, 3, 5].includes(data(job, 'priority')) || data(job, 'blockedReason') !== null && typeof data(job, 'blockedReason') !== 'string') fail('job');
  position(siteId, job);
  keys(cost, [resource]); unique(cost);
  const requested = data(cost, resource), missing = data(job, 'missingFood'), spoiled = data(job, 'foodSpoiled');
  if (!Number.isFinite(requested) || requested <= 0 || !finite(missing) || !finite(spoiled) || (resource === 'food' ? missing !== spoiled || missing >= requested : missing !== 0 || spoiled !== 0)) fail('cost or food loss');
  const crew = values(data(s, 'crew')), worker = data(job, 'worker');
  if (worker !== null && (!validCrewId(worker) || !crew.some(c => data(c, 'id') === worker && data(c, 'job') === id && data(c, 'site') === siteId))) fail('worker');
  let owned = parcel(data(job, 'materials'), resource, unique);
  const sources = data(job, 'sources');
  if (!array(sources) || !sources.length) fail('sources'); unique(sources);
  for (const source of values(sources)) {
    keys(source, ['x', 'y', 'z', 'kind', 'items']); unique(source); position(siteId, source);
    if (!['stock', 'drop', 'imports', 'output'].includes(data(source, 'kind'))) fail('source');
    owned += parcel(data(source, 'items'), resource, unique);
  }
  for (const c of crew) {
    const delivery = data(c, 'delivery');
    if (data(delivery, 'job') !== id) continue;
    if (!record(c) || !validCrewId(data(c, 'id')) || data(c, 'site') !== siteId) fail('carrier');
    position(siteId, c); keys(delivery, ['kind', 'target', 'job']);
    const target = data(delivery, 'target'); keys(target, ['x', 'y', 'z']);
    if (data(delivery, 'kind') !== 'job' || ['x', 'y', 'z'].some(key => data(target, key) !== data(job, key))) fail('delivery');
    unique(data(s, 'crew')); unique(c); unique(delivery); unique(target);
    const carried = parcel(data(c, 'carry'), resource, unique);
    if (!(carried > 0)) fail('empty carrier');
    owned += carried;
  }
  // Match native fractional ownership rounding without allowing a wholly lost
  // order to remain active or accepting infinity through an overflowing sum.
  const tolerance = Math.max(Number.MIN_VALUE, (sources.length + crew.length + 2) * Number.EPSILON * Math.max(owned, missing, requested));
  if (!(owned > 0) || !Number.isFinite(owned) || Math.abs(owned + missing - requested) > tolerance) fail('conservation');
}

// Inspect descriptors in the original save before migration/normalization.
// Never evaluate supplied getters while searching for new-feature shadows.
export function validateResourceRelocations(s) {
  if (!record(s)) fail('save');
  const legacy = !Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 103;
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), marked = new Set(), policies = [];
  while (pending.length) {
    const value = pending.pop(); if (!object(value) || seen.has(value)) continue; seen.add(value);
    for (let proto = Object.getPrototypeOf(value); proto; proto = Object.getPrototypeOf(proto)) {
      if (prototypes.has(proto)) break;
      if (Reflect.ownKeys(proto).some(reserved) || field(proto, 'kind')?.value === 'relocateResource') fail('inherited shadow');
      prototypes.add(proto);
    }
    if (field(value, 'kind')?.value === 'relocateResource') { if (legacy) fail('legacy job'); marked.add(value); }
    for (const key of Reflect.ownKeys(value)) {
      const d = field(value, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (legacy) fail('legacy field');
        if (!d.enumerable || !isData) fail('field descriptor');
        if (key === 'relocationResource') marked.add(value);
        else if (key === 'pileHolds') policies.push({ owner: value, rule: d.value });
        else fail('field shadow');
      }
      if (isData && object(d.value)) { references.set(d.value, (references.get(d.value) || 0) + 1); pending.push(d.value); }
    }
  }
  if (!marked.size && !policies.length) return;
  if (references.has(s)) fail('save alias');
  const unique = value => { if (references.get(value) !== 1) fail('shared owner'); };
  const owners = tileOwners(s);
  const position = (siteId, value) => {
    const owner = [...owners.values()].find(t => t.id === siteId && ['x', 'y', 'z'].every(key => t[key] === data(value, key)));
    if (!owner) fail('installed position');
    owner.chain.forEach(unique);
  };
  for (const { owner, rule } of policies) {
    const tile = owners.get(owner);
    if (!tile || !array(rule) || values(rule).some(resource => typeof resource !== 'string' || !RESOURCES.includes(resource)) || new Set(values(rule)).size !== rule.length) fail('pile policy');
    tile.chain.forEach(unique); unique(rule);
  }
  const jobs = data(s, 'jobs');
  if (marked.size) {
    if (!array(jobs)) fail('job owner'); unique(jobs);
    const ids = new Set();
    for (const job of marked) {
      if (!values(jobs).includes(job)) fail('misplaced job');
      validateJob(s, job, unique, position);
      if (ids.has(data(job, 'id'))) fail('duplicate job'); ids.add(data(job, 'id'));
    }
  }
}

// Called only after original validation; missing policies stay absent and an
// empty rule does not leave a misleading persistent hold on an empty pile.
export function normalizePileHolds(s) {
  for (const site of Object.values(s.sites)) for (const tile of site.tiles) if (Object.hasOwn(tile, 'pileHolds')) {
    const policy = RESOURCES.filter(resource => tile.pileHolds.includes(resource));
    if (policy.length) tile.pileHolds = policy; else delete tile.pileHolds;
  }
}
