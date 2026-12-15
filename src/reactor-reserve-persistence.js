const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const normalized = key => (typeof key === 'symbol' ? key.description || '' : String(key)).replace(/[^a-z]/gi, '').toLowerCase();
const reserved = key => normalized(key).includes('reactorreserve');
const fail = detail => { throw new Error(`Invalid reactor reserve: ${detail}.`); };
const FIELDS = ['schema', 'startAt', 'stopAt', 'running'];

// Inspect descriptors only: validation cannot execute accessors, lose hidden
// policies during serialization, or overlook shared physical owners.
function scan(s, legacy) {
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), policies = new Map();
  while (pending.length) {
    const owner = pending.pop(); if (!object(owner) || seen.has(owner)) continue; seen.add(owner);
    for (let prototype = Object.getPrototypeOf(owner); object(prototype) && !prototypes.has(prototype); prototype = Object.getPrototypeOf(prototype)) {
      prototypes.add(prototype);
      if (Reflect.ownKeys(prototype).some(reserved)) fail('inherited field');
    }
    for (const key of Reflect.ownKeys(owner)) {
      const d = field(owner, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (legacy) fail('legacy field');
        if (key !== 'reactorReserve' || !d.enumerable || !isData) fail('field descriptor or shadow');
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
    const selected = values(tiles).filter(tile => wanted.has(tile));
    if (!selected.length) continue;
    const length = field(levels, 'length')?.value;
    if (!Number.isSafeInteger(size) || size <= 0 || !array(levels) || !length || !Number.isSafeInteger(size * size * length) || field(tiles, 'length').value !== size * size * length) fail('site layout');
    const decks = values(levels).map(level => data(level, 'z'));
    if (!decks.every(Number.isSafeInteger) || new Set(decks).size !== decks.length) fail('declared floors');
    for (const tile of selected) {
      const x = data(tile, 'x'), y = data(tile, 'y'), z = data(tile, 'z'), deck = decks.indexOf(z), siteField = field(tile, 'site');
      if (!record(tile) || data(tile, 'building') !== 'reactor' || !record(data(tile, 'reactor'))) fail('installed reactor');
      if (siteField && (!siteField.enumerable || !Object.hasOwn(siteField, 'value') || siteField.value !== undefined && siteField.value !== id)) fail('physical site');
      if (![x, y, z].every(Number.isSafeInteger) || x < 0 || y < 0 || x >= size || y >= size || deck < 0 || data(tiles, deck * size * size + y * size + x) !== tile) fail('physical owner');
      if (owners.has(tile)) fail('shared reactor');
      owners.set(tile, [sites, site, levels, tiles, tile]);
    }
  }
  return owners;
}

export function validateOriginalReactorReserves(s, originalVersion = data(s, 'version')) {
  if (!record(s) || !Number.isSafeInteger(originalVersion) || originalVersion < 40) fail('original version');
  if (originalVersion <= 125) scan(s, true);
}

export function validateReactorReserves(s) {
  if (!record(s)) fail('save');
  const { references, policies } = scan(s, false);
  if (!policies.size) return;
  if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 126) fail('legacy schema');
  if (references.has(s)) fail('aliased root');
  const owners = installedOwners(s, policies);
  for (const [tile, policy] of policies) {
    const ancestry = owners.get(tile);
    if (!ancestry) fail('foreign owner');
    if (!record(policy) || Reflect.ownKeys(policy).length !== FIELDS.length || !FIELDS.every(key => {
      const d = field(policy, key); return d?.enumerable && Object.hasOwn(d, 'value');
    })) fail('policy fields');
    for (const value of [...ancestry, policy]) if (references.get(value) !== 1) fail('aliased ownership');
    const schema = data(policy, 'schema'), startAt = data(policy, 'startAt'), stopAt = data(policy, 'stopAt'), running = data(policy, 'running');
    if (schema !== 1 || !Number.isInteger(startAt) || !Number.isInteger(stopAt) || startAt < 0 || startAt >= stopAt || stopAt > 100 || typeof running !== 'boolean') fail('policy values');
  }
  // Running is the last committed latch, not a promise about present charge.
  // Admission preserves it, the power cache, fuel and heat without reassessment.
}
