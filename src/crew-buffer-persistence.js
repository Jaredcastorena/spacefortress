import { MAX_CREW } from './crew-identity.js';

const object = value => value !== null && (typeof value === 'object' || typeof value === 'function');
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => {
  const d = field(value, key);
  return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined;
};
const reserved = key => /crew(?:supply)?buffer/i.test((typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, ''));
const fail = detail => { throw new Error(`Invalid crew buffer: ${detail}.`); };

// One descriptor walk finds the settings and records each object's parent.
// Null marks a shared reference, including cycles and non-enumerable aliases.
function scan(s, version) {
  const parents = new WeakMap([[s, s]]), prototypes = new WeakSet(), pending = [s], owners = [];
  while (pending.length) {
    const owner = pending.pop();
    for (let p = Object.getPrototypeOf(owner); p && !prototypes.has(p); p = Object.getPrototypeOf(p)) {
      prototypes.add(p);
      if (Reflect.ownKeys(p).some(reserved)) fail('inherited field');
    }
    for (const key of Reflect.ownKeys(owner)) {
      const d = field(owner, key);
      if (reserved(key)) {
        if (!Number.isSafeInteger(version) || version < 154) fail('legacy field');
        if (key !== 'crewBuffer' || !d.enumerable || !Object.hasOwn(d, 'value')) fail('field descriptor or shadow');
        if (!Number.isSafeInteger(d.value) || d.value < 1 || d.value > MAX_CREW) fail('crew count');
        owners.push(owner);
      }
      if (!Object.hasOwn(d, 'value') || !object(d.value)) continue;
      if (parents.has(d.value)) parents.set(d.value, null);
      else { parents.set(d.value, owner); pending.push(d.value); }
    }
  }
  return { parents, owners };
}

function array(value) {
  return Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype &&
    Reflect.ownKeys(value).length === value.length + 1;
}

// Only sites with a buffer need their layout checked here. Deck identifiers
// need not be consecutive; array position determines the physical offset.
function layout(s, parents, tiles) {
  const site = parents.get(tiles), sites = data(s, 'sites'), id = data(site, 'id');
  if (parents.get(s) !== s || !record(sites) || parents.get(sites) !== s || !record(site) || parents.get(site) !== sites ||
      typeof id !== 'string' || !id || data(sites, id) !== site || !array(tiles) || data(site, 'tiles') !== tiles) fail('site owner');
  const size = data(site, 'size'), levels = data(site, 'levels');
  if (!Number.isSafeInteger(size) || size <= 0 || !array(levels) || !levels.length || parents.get(levels) !== site ||
      !Number.isSafeInteger(size * size * levels.length) || tiles.length !== size * size * levels.length) fail('site layout');
  const decks = new Map();
  for (let i = 0; i < levels.length; i++) {
    const level = data(levels, i), z = data(level, 'z');
    if (!record(level) || parents.get(level) !== levels || !Number.isSafeInteger(z) || decks.has(z)) fail('declared floors');
    decks.set(z, i);
  }
  return { id, size, decks };
}

export function validateOriginalCrewBuffers(s, originalVersion = data(s, 'version')) {
  if (!record(s) || !Number.isSafeInteger(originalVersion) || originalVersion < 40) fail('original version');
  if (originalVersion < 154) scan(s, originalVersion);
}

export function validateCrewBuffers(s) {
  if (!record(s)) fail('save');
  const { parents, owners } = scan(s, data(s, 'version')), layouts = new Map();
  for (const tile of owners) {
    const tiles = parents.get(tile);
    if (!record(tile) || !tiles) fail('shared or invalid tile');
    if (!layouts.has(tiles)) layouts.set(tiles, layout(s, parents, tiles));
    const { id, size, decks } = layouts.get(tiles);
    const x = data(tile, 'x'), y = data(tile, 'y'), z = data(tile, 'z');
    if (field(tile, 'site') && data(tile, 'site') !== id) fail('physical site');
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x >= size || y >= size ||
        !decks.has(z) || data(tiles, decks.get(z) * size * size + y * size + x) !== tile) fail('physical tile');
    const building = data(tile, 'building');
    if (building !== 'stockpile' && building !== 'dock') fail('source building');
    const depot = building === 'stockpile';
    if (field(tile, depot ? 'imports' : 'stock')) fail('ambiguous inventory');
    const inventory = data(tile, depot ? 'stock' : 'imports');
    if (!record(inventory) || parents.get(inventory) !== tile) fail('missing or shared inventory');
    if (field(tile, 'storage')) {
      const storage = data(tile, 'storage');
      if (!depot || !record(storage) || parents.get(storage) !== tile) fail('invalid storage owner');
    }
  }
}
