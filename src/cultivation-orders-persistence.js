import { CULTIVATION, FLORA } from './flora-data.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const normalized = key => (typeof key === 'symbol' ? key.description || '' : String(key)).replace(/[^a-z]/gi, '').toLowerCase();
const reserved = key => normalized(key).includes('cultivationorder');
const sequence = (value, prefix) => typeof value === 'string' && new RegExp(`^${prefix}-[1-9]\\d*$`).test(value) && Number.isSafeInteger(Number(value.slice(prefix.length + 1))) ? Number(value.slice(prefix.length + 1)) : null;
const fail = detail => { throw new Error(`Invalid cultivation orders: ${detail}.`); };
const FIELDS = ['id', 'site', 'x', 'y', 'z', 'species', 'generation', 'enabled', 'water', 'harvest', 'priority', 'jobId', 'stopReason'];
const JOB_FIELDS = ['id', 'site', 'x', 'y', 'z', 'kind', 'building', 'cost', 'sources', 'materials', 'work', 'remaining', 'worker', 'priority', 'blockedReason', 'missingFood', 'foodSpoiled', 'plantSpecies', 'plantGeneration'];
function exact(value, expected) {
  if (!record(value) || Reflect.ownKeys(value).length !== expected.length) fail('record shape');
  for (const key of expected) { const d = field(value, key); if (!d?.enumerable || !Object.hasOwn(d, 'value')) fail('field descriptor'); }
}
function array(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || Reflect.ownKeys(value).length !== value.length + 1) fail('array');
  for (let i = 0; i < value.length; i++) { const d = field(value, i); if (!d?.enumerable || !Object.hasOwn(d, 'value')) fail('array element'); }
}
const values = value => Array.from({ length: value.length }, (_, index) => data(value, index));
function scan(s, version) {
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), marked = new Set();
  while (pending.length) {
    const value = pending.pop(); if (!object(value) || seen.has(value)) continue; seen.add(value);
    for (let prototype = Object.getPrototypeOf(value); object(prototype) && !prototypes.has(prototype); prototype = Object.getPrototypeOf(prototype)) {
      prototypes.add(prototype);
      if (Reflect.ownKeys(prototype).some(reserved) || typeof field(prototype, 'id')?.value === 'string' && reserved(field(prototype, 'id').value)) fail('inherited state');
    }
    if (typeof field(value, 'id')?.value === 'string' && reserved(field(value, 'id').value)) {
      if (!Number.isSafeInteger(version) || version < 118) fail('legacy record'); marked.add(value);
    }
    for (const key of Reflect.ownKeys(value)) {
      const d = field(value, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (!Number.isSafeInteger(version) || version < 118) fail('legacy field');
        if (value !== s || key !== 'cultivationOrders' || !d.enumerable || !isData) fail('registry owner or shadow');
      }
      if (isData && object(d.value)) { references.set(d.value, (references.get(d.value) || 0) + 1); pending.push(d.value); }
    }
  }
  return { references, marked };
}

// Must run against the original version before any save migration mutates state.
// An old colony receives neither future tending intent nor fabricated records.
export function gateOriginalCultivationOrders(raw, originalVersion) {
  if (!Number.isSafeInteger(originalVersion) || originalVersion < 40) fail('original version');
  if (originalVersion >= 118) return;
  const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!record(s)) fail('save'); scan(s, originalVersion);
}

function installed(s, order, unique) {
  const sites = data(s, 'sites'), siteId = data(order, 'site'), site = data(sites, siteId), size = data(site, 'size');
  if (typeof siteId !== 'string' || !record(sites) || !record(site) || data(site, 'id') !== siteId || !Number.isSafeInteger(size) || size <= 0 || !['x', 'y', 'z'].every(key => Number.isSafeInteger(data(order, key))) || data(order, 'x') < 0 || data(order, 'y') < 0 || data(order, 'x') >= size || data(order, 'y') >= size) fail('target');
  const levels = data(site, 'levels'), tiles = data(site, 'tiles'); array(levels); array(tiles);
  if (values(levels).filter(level => data(level, 'z') === data(order, 'z')).length !== 1) fail('installed floor');
  const matches = values(tiles).filter(tile => ['x', 'y', 'z'].every(key => data(tile, key) === data(order, key)));
  if (matches.length !== 1 || !record(matches[0])) fail('installed tile');
  for (const owner of [sites, site, levels, tiles, matches[0]]) unique(owner);
}
function associatedJob(s, order, job, unique) {
  const kind = data(job, 'kind');
  if (!['gather', 'waterPlant'].includes(kind)) fail('associated job kind');
  exact(job, kind === 'gather' ? [...JOB_FIELDS, 'plantHarvests'] : JOB_FIELDS); unique(job);
  const work = kind === 'gather' ? FLORA[data(order, 'species')].work : CULTIVATION.waterWork, remaining = data(job, 'remaining');
  if (data(job, 'building') !== null || data(job, 'site') !== data(order, 'site') || !['x', 'y', 'z'].every(key => data(job, key) === data(order, key)) || data(job, 'plantSpecies') !== data(order, 'species') || data(job, 'plantGeneration') !== data(order, 'generation') || data(job, 'work') !== work || !Number.isFinite(remaining) || remaining < 0 || remaining > work || ![1, 3, 5].includes(data(job, 'priority')) || data(job, 'missingFood') !== 0 || data(job, 'foodSpoiled') !== 0 || data(job, 'blockedReason') !== null && typeof data(job, 'blockedReason') !== 'string') fail('associated job');
  const worker = data(job, 'worker');
  if (worker !== null && (!Array.isArray(data(s, 'crew')) || !values(data(s, 'crew')).some(c => data(c, 'id') === worker))) fail('worker');
  const cost = data(job, 'cost'), materials = data(job, 'materials'), sources = data(job, 'sources'); unique(cost); unique(materials); unique(sources); array(sources);
  if (kind === 'gather') {
    exact(cost, []); exact(materials, []);
    if (sources.length || !Number.isSafeInteger(data(job, 'plantHarvests')) || data(job, 'plantHarvests') < 0) fail('gathering cargo or cycle');
  } else {
    exact(cost, ['water']);
    if (data(cost, 'water') !== CULTIVATION.waterDose || !record(materials)) fail('watering cost');
    // Native save admission owns parcel/heat and carried-delivery accounting.
    // The policy never acquires or duplicates any of those resource owners.
  }
}

export function validateCultivationOrders(s) {
  if (!record(s)) fail('save');
  const { references, marked } = scan(s, data(s, 'version'));
  if (!field(s, 'cultivationOrders')) { if (marked.size) fail('misplaced record'); return; }
  if (references.has(s)) fail('root alias');
  const unique = value => { if (!object(value) || references.get(value) !== 1) fail('shared owner'); };
  const registry = data(s, 'cultivationOrders'); exact(registry, ['schema', 'orders']); unique(registry);
  const orders = data(registry, 'orders'); array(orders); unique(orders);
  const records = values(orders), nextId = data(s, 'nextId');
  if (data(registry, 'schema') !== 1 || orders.length > 256 || !Number.isSafeInteger(nextId) || nextId < 1) fail('registry');
  if ([...marked].some(value => !records.includes(value))) fail('misplaced record');
  const jobs = data(s, 'jobs'); array(jobs); unique(jobs);
  const nativeJobs = values(jobs), jobNumbers = new Set(nativeJobs.map(job => sequence(data(job, 'id'), 'job')));
  const ids = new Set(), generations = new Set(), targets = new Set(), usedJobs = new Set();
  for (const order of records) {
    exact(order, FIELDS); unique(order);
    const id = sequence(data(order, 'id'), 'cultivation-order'), generation = sequence(data(order, 'generation'), 'job');
    if (id === null || id >= nextId || ids.has(id) || jobNumbers.has(id) || generation === null || generation >= nextId || generation === id || generations.has(generation) || jobNumbers.has(generation)) fail('identity or generation');
    ids.add(id); generations.add(generation); installed(s, order, unique);
    const target = JSON.stringify(['site', 'x', 'y', 'z'].map(key => data(order, key))); if (targets.has(target)) fail('duplicate target'); targets.add(target);
    if (!['fungalcap', 'sunberry'].includes(data(order, 'species')) || !['enabled', 'water', 'harvest'].every(key => typeof data(order, key) === 'boolean') || !data(order, 'water') && !data(order, 'harvest') || ![1, 3, 5].includes(data(order, 'priority'))) fail('configuration');
    const reason = data(order, 'stopReason'), jobId = data(order, 'jobId');
    if (![null, 'plant_changed', 'job_cancelled'].includes(reason) || data(order, 'enabled') && reason !== null || reason === 'job_cancelled' && jobId !== null) fail('stopped state');
    if (jobId !== null) {
      const number = sequence(jobId, 'job');
      if (number === null || number <= Math.max(id, generation) || number >= nextId || usedJobs.has(jobId)) fail('job identity'); usedJobs.add(jobId);
      const matches = nativeJobs.filter(job => data(job, 'id') === jobId); if (matches.length !== 1) fail('job reference');
      associatedJob(s, order, matches[0], unique);
    }
  }
  if ([...ids].some(id => generations.has(id))) fail('counter collision');
  // No current-patch equality check: removed/replanted beds are valid saved
  // intent until the scheduler disables them and reconciles native work.
}
