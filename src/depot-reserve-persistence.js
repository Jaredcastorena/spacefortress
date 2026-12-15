import { DEPOT_CAPACITY, RESOURCES } from './data.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const normalized = key => (typeof key === 'symbol' ? key.description || '' : String(key)).replace(/[^a-z]/gi, '').toLowerCase();
const reserved = key => /withdrawalreserve|depotreserve/.test(normalized(key));
const fail = detail => { throw new Error(`Invalid depot withdrawal reserves: ${detail}.`); };

// Inspect semantic keys and reference identity without calling user accessors.
// Hidden or inherited aliases cannot silently disappear when JSON is written.
function scan(s, legacy) {
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), policies = new Map();
  while (pending.length) {
    const owner = pending.pop(); if (!object(owner) || seen.has(owner)) continue; seen.add(owner);
    for (let proto = Object.getPrototypeOf(owner); object(proto) && !prototypes.has(proto); proto = Object.getPrototypeOf(proto)) {
      prototypes.add(proto);
      if (Reflect.ownKeys(proto).some(reserved)) fail('inherited field');
    }
    for (const key of Reflect.ownKeys(owner)) {
      const d = field(owner, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (legacy) fail('legacy field');
        if (key !== 'withdrawalReserves' || !d.enumerable || !isData) fail('field descriptor or shadow');
        policies.set(owner, d.value);
      }
      if (isData && object(d.value)) { references.set(d.value, (references.get(d.value) || 0) + 1); pending.push(d.value); }
    }
  }
  return { references, policies };
}
function array(value) {
  const length = field(value, 'length')?.value;
  return Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && Number.isSafeInteger(length) && length >= 0 &&
    Reflect.ownKeys(value).length === length + 1 && Array.from({ length }, (_, i) => field(value, i)).every(d => d?.enumerable && Object.hasOwn(d, 'value'));
}
const values = value => Array.from({ length: field(value, 'length').value }, (_, i) => data(value, i));

function installedOwners(s, wanted) {
  const owners = new Map(), sites = data(s, 'sites');
  if (!record(sites)) return owners;
  for (const id of Reflect.ownKeys(sites)) {
    const site = data(sites, id), tiles = data(site, 'tiles'), levels = data(site, 'levels'), size = data(site, 'size');
    if (typeof id !== 'string' || !record(site) || data(site, 'id') !== id || !array(tiles)) continue;
    const selected = values(tiles).filter(tile => wanted.has(data(tile, 'storage')));
    if (!selected.length) continue;
    if (!Number.isSafeInteger(size) || size <= 0 || !array(levels) || !levels.length || !Number.isSafeInteger(size * size * levels.length) || tiles.length !== size * size * levels.length) fail('site layout');
    const decks = values(levels).map(level => data(level, 'z'));
    if (!decks.every(Number.isSafeInteger) || new Set(decks).size !== decks.length) fail('declared floors');
    for (const tile of selected) {
      const storage = data(tile, 'storage'), x = data(tile, 'x'), y = data(tile, 'y'), z = data(tile, 'z'), deck = decks.indexOf(z), tileSite = field(tile, 'site');
      if (!record(tile) || data(tile, 'building') !== 'stockpile' || !record(storage) || !record(data(tile, 'stock'))) fail('stockpile storage owner');
      if (tileSite && (!tileSite.enumerable || !Object.hasOwn(tileSite, 'value') || tileSite.value !== undefined && tileSite.value !== id)) fail('physical site');
      if (![x, y, z].every(Number.isSafeInteger) || x < 0 || y < 0 || x >= size || y >= size || deck < 0 || data(tiles, deck * size * size + y * size + x) !== tile) fail('physical owner');
      if (owners.has(storage)) fail('shared storage');
      owners.set(storage, [sites, site, levels, tiles, tile, storage]);
    }
  }
  return owners;
}

// The original-version gate runs before migration; absence stays absent. Read
// the default through its descriptor so a version getter is never evaluated.
export function validateOriginalDepotReserves(s, originalVersion = data(s, 'version')) {
  if (!record(s) || !Number.isSafeInteger(originalVersion) || originalVersion < 40) fail('original version');
  if (originalVersion <= 122) scan(s, true);
}

export function validateDepotReserves(s) {
  if (!record(s)) fail('save');
  const { references, policies } = scan(s, false);
  if (!policies.size) return;
  if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 123) fail('legacy schema');
  const owners = installedOwners(s, policies);
  for (const [storage, minimums] of policies) {
    const ancestry = owners.get(storage);
    if (!ancestry) fail('foreign owner');
    if (!record(minimums) || !Reflect.ownKeys(minimums).length) fail('resource map');
    for (const value of [...ancestry, minimums]) if (references.get(value) !== 1) fail('aliased ownership');
    for (const resource of Reflect.ownKeys(minimums)) {
      const d = field(minimums, resource);
      if (typeof resource !== 'string' || !RESOURCES.includes(resource) || !d.enumerable || !Object.hasOwn(d, 'value')) fail('resource descriptor');
      const minimum = d.value;
      if (!Number.isFinite(minimum) || minimum <= 0 || minimum > DEPOT_CAPACITY || ['tools', 'keepsakes'].includes(resource) && !Number.isInteger(minimum)) fail('resource minimum');
    }
  }
  // Minimums may exceed current physical stock after a loss or configuration.
  // Admission never fills, extracts, clips, normalizes or reassigns any parcel.
}
