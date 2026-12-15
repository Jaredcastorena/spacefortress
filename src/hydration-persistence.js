import { HYDRATION } from './hydration.js';
import { validCrewId } from './crew-identity.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const keys = value => object(value) ? Reflect.ownKeys(value) : [];
const values = value => Array.isArray(value) ? Array.from({ length: value.length }, (_, index) => data(value, index)) : [];
const normalize = key => (typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase();
const reserved = key => ['hydration', 'hydrateretryat'].includes(normalize(key));
const fail = detail => { throw new Error(`Invalid hydration ${detail}.`); };
const canonical = (value, key) => { const d = field(value, key); return !!d?.enumerable && Object.hasOwn(d, 'value'); };
function array(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || keys(value).length !== value.length + 1 || values(value).some((_, index) => !canonical(value, index))) fail('array');
}
function exact(value, expected) {
  if (!record(value) || keys(value).length !== expected.length || expected.some(key => !canonical(value, key)) || keys(value).some(key => !expected.includes(key))) fail('fields');
}
function scan(s, legacy) {
  const crew = values(data(s, 'crew')), jobs = values(data(s, 'jobs'));
  const people = new Set(crew), medical = new Set(crew.map(c => data(c, 'medical'))), intents = new Set(crew.map(c => data(c, 'intent'))), work = new Set(jobs);
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map();
  while (pending.length) {
    const value = pending.pop(); if (!object(value) || seen.has(value)) continue; seen.add(value);
    for (let prototype = Object.getPrototypeOf(value); prototype; prototype = Object.getPrototypeOf(prototype)) {
      if (prototypes.has(prototype)) break;
      if (keys(prototype).some(reserved) || field(prototype, 'type')?.value === 'drink' || field(prototype, 'kind')?.value === 'hydrate') fail('inherited state');
      prototypes.add(prototype);
    }
    for (const key of keys(value)) {
      const d = field(value, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (legacy) fail('legacy field');
        const owner = key === 'hydration' ? people.has(value) : key === 'hydrateRetryAt' && medical.has(value);
        if (!owner || !d.enumerable || !isData) fail('field owner or descriptor');
      }
      if ((key === 'type' || key === 'kind') && !isData) fail('state discriminator descriptor');
      if (key === 'type' && d.value === 'drink' || key === 'kind' && d.value === 'hydrate') {
        if (legacy) fail('legacy work');
        if (!d.enumerable || (key === 'type' ? !intents.has(value) : !work.has(value))) fail('work owner');
      }
      if (isData && object(d.value)) { references.set(d.value, (references.get(d.value) || 0) + 1); pending.push(d.value); }
    }
  }
  return references;
}

export function validateOriginalHydration(s) {
  if (!record(s)) fail('save');
  if (Number.isSafeInteger(data(s, 'version')) && data(s, 'version') >= 112) return;
  scan(s, true);
}

// Call while the original schema is still available. Current saves never gain
// missing fields through this function; validation must reject those omissions.
export function migrateHydration(s) {
  if (!record(s)) fail('save');
  if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 40) fail('migration version');
  if (Number.isSafeInteger(data(s, 'version')) && data(s, 'version') >= 112) return;
  validateOriginalHydration(s);
  const crew = data(s, 'crew'); array(crew);
  for (const c of values(crew)) if (!record(c) || !record(data(c, 'medical'))) fail('migration owner');
  for (const c of values(crew)) { c.hydration = HYDRATION.initial; c.medical.hydrateRetryAt = 0; }
}

function position(s, siteId, target) {
  exact(target, ['x', 'y', 'z']);
  const sites = data(s, 'sites'), site = data(sites, siteId), size = data(site, 'size');
  if (!record(site) || data(site, 'id') !== siteId || !Number.isSafeInteger(size) || !['x', 'y', 'z'].every(key => Number.isSafeInteger(data(target, key))) || target.x < 0 || target.y < 0 || target.x >= size || target.y >= size) fail('drink target');
  const levels = data(site, 'levels'), tiles = data(site, 'tiles'); array(levels); array(tiles);
  if (values(levels).filter(level => data(level, 'z') === target.z).length !== 1 || values(tiles).filter(tile => ['x', 'y', 'z'].every(key => data(tile, key) === target[key])).length !== 1) fail('installed drink target');
}

export function validateHydration(s) {
  if (!record(s) || !Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 112 || !Number.isSafeInteger(data(s, 'tick')) || data(s, 'tick') < 0) fail('save');
  const crew = data(s, 'crew'), jobs = data(s, 'jobs'); array(crew); array(jobs);
  const references = scan(s, false), unique = value => { if (references.get(value) !== 1) fail('shared owner'); };
  if (references.has(s)) fail('root alias'); unique(crew); unique(jobs);
  const ids = new Set();
  for (const c of values(crew)) {
    const medical = data(c, 'medical'), hydration = data(c, 'hydration'), retry = data(medical, 'hydrateRetryAt');
    if (!record(c) || !validCrewId(data(c, 'id')) || ids.has(data(c, 'id')) || !record(medical) || !canonical(c, 'intent')) fail('crew owner');
    ids.add(c.id); unique(c); unique(medical);
    if (!Number.isFinite(hydration) || hydration < 0 || hydration > 100 || !Number.isSafeInteger(retry) || retry < 0 || retry > s.tick + HYDRATION.retry) fail('need or retry');
    const intent = data(c, 'intent');
    if (data(intent, 'type') === 'drink') {
      exact(intent, ['type', 'target']); unique(intent);
      if (data(c, 'site') === 'transit' || data(c, 'job') !== null) fail('drink owner');
      if (data(intent, 'target') !== null) { position(s, data(c, 'site'), intent.target); unique(intent.target); }
    }
  }
  const patients = new Set();
  for (const job of values(jobs).filter(value => data(value, 'kind') === 'hydrate')) {
    unique(job);
    const patient = values(crew).find(c => data(c, 'id') === data(job, 'patient')), worker = data(job, 'worker'), cost = data(job, 'cost');
    if (!record(job) || !patient || patients.has(patient.id) || data(patient, 'site') !== data(job, 'site') || worker === patient.id || worker !== null && !values(crew).some(c => data(c, 'id') === worker && data(c, 'site') === data(job, 'site')) || data(job, 'building') !== null || data(job, 'work') !== HYDRATION.careWork) fail('bedside order');
    exact(cost, ['water']); unique(cost);
    if (cost.water !== HYDRATION.portion) fail('bedside cost');
    patients.add(patient.id);
  }
}
