import { CREW_SPECIES_IDS, initializePhysiology } from './crew-physiology.js';
import { validCrewId } from './crew-identity.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const descriptor = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const canonical = (value, key) => { const d = descriptor(value, key); return !!d?.enumerable && Object.hasOwn(d, 'value'); };
const data = (value, key) => canonical(value, key) ? descriptor(value, key).value : undefined;
const keys = value => object(value) ? Reflect.ownKeys(value) : [];
const normalized = key => (typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase();
const reserved = key => ['speciesid', 'needsprofile'].includes(normalized(key));
const fail = detail => { throw new Error(`Invalid crew physiology ${detail}.`); };
const versionValid = version => Number.isSafeInteger(version) && version >= 40;

function people(s) {
  if (!record(s) || !canonical(s, 'crew')) fail('save');
  const crew = data(s, 'crew');
  if (!Array.isArray(crew) || Object.getPrototypeOf(crew) !== Array.prototype || keys(crew).length !== crew.length + 1) fail('crew array');
  const ids = new Set(), owners = [];
  for (let index = 0; index < crew.length; index++) {
    const c = data(crew, index), id = data(c, 'id');
    if (!record(c) || !validCrewId(id) || ids.has(id)) fail('crew identity');
    ids.add(id); owners.push(c);
  }
  let population, offer;
  if (descriptor(s, 'population')) {
    population = data(s, 'population');
    if (!record(population) || !canonical(population, 'offer')) fail('population owner');
    offer = data(population, 'offer');
    if (offer !== null && !record(offer)) fail('offer owner');
    if (offer) owners.push(offer);
  }
  return { crew, population, offer, owners };
}

// Inspect data descriptors and prototypes without invoking untrusted getters.
// Neither arrays nor unrelated inventories/history may smuggle identity fields.
function scan(s, legacy, owners = new Set()) {
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map();
  while (pending.length) {
    const value = pending.pop();
    if (!object(value) || seen.has(value)) continue;
    seen.add(value);
    for (let prototype = Object.getPrototypeOf(value); object(prototype) && !prototypes.has(prototype); prototype = Object.getPrototypeOf(prototype)) {
      prototypes.add(prototype);
      if (keys(prototype).some(reserved)) fail('inherited field');
    }
    for (const key of keys(value)) {
      const d = descriptor(value, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (legacy) fail('legacy field');
        if (!['speciesId', 'needsProfile'].includes(key) || !owners.has(value) || !d.enumerable || !isData) fail('field owner or descriptor');
      }
      if (isData && object(d.value)) {
        references.set(d.value, (references.get(d.value) || 0) + 1);
        pending.push(d.value);
      }
    }
  }
  return references;
}

export function gateOriginalPhysiology(raw, version) {
  if (!versionValid(version)) fail('original version');
  if (version >= 113) return;
  const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!record(s)) fail('original save');
  scan(s, true);
}

export function migratePhysiology(s, version) {
  if (!versionValid(version)) fail('original version');
  if (version >= 113) return;
  gateOriginalPhysiology(s, version);
  const { crew, population, offer, owners } = people(s), references = scan(s, true);
  if (references.has(s) || [crew, population, ...owners].filter(Boolean).some(owner => references.get(owner) !== 1) || owners.some(owner => !Object.isExtensible(owner))) fail('migration owner');
  // Preflight every owner before adding either field; migration never resets needs.
  for (const c of crew) initializePhysiology(c, Number(c.id.slice(5)), { legacy: true });
  if (offer) initializePhysiology(offer, crew.length, { legacy: true });
}

export function validatePhysiology(s) {
  if (!versionValid(data(s, 'version')) || data(s, 'version') < 113) fail('current version');
  const { crew, population, owners } = people(s), references = scan(s, false, new Set(owners));
  if (references.has(s) || [crew, population, ...owners].filter(Boolean).some(owner => references.get(owner) !== 1)) fail('shared owner');
  for (const owner of owners) {
    if (!CREW_SPECIES_IDS.includes(data(owner, 'speciesId')) || !['native', 'legacy'].includes(data(owner, 'needsProfile'))) fail('identity or needs profile');
  }
}
