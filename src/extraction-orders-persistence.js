import { assayOre } from './mineral-laws.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const values = value => object(value) ? Reflect.ownKeys(value).filter(key => key !== 'length').map(key => data(value, key)) : [];
const integer = value => Number.isSafeInteger(value) && value >= 0;
const fail = detail => { throw new Error(`Invalid extraction orders: ${detail}.`); };
const sequence = (value, prefix) => typeof value === 'string' && new RegExp(`^${prefix}-[1-9]\\d*$`).test(value) && Number.isSafeInteger(Number(value.slice(prefix.length + 1))) ? Number(value.slice(prefix.length + 1)) : null;
const reserved = key => String(key).toLowerCase().replace(/[^a-z]/g, '').includes('extractionorder');
const FIELDS = ['id', 'site', 'x', 'y', 'z', 'enabled', 'mode', 'requested', 'remaining', 'completed', 'source', 'kind', 'priority', 'jobId', 'stopReason'];
const JOB_FIELDS = ['id', 'site', 'x', 'y', 'z', 'kind', 'building', 'cost', 'sources', 'materials', 'work', 'remaining', 'worker', 'priority', 'blockedReason', 'missingFood', 'foodSpoiled'];
function exact(value, keys) {
  if (!record(value) || Reflect.ownKeys(value).length !== keys.length || keys.some(key => !field(value, key))) fail('object fields');
  for (const key of Reflect.ownKeys(value)) { const d = field(value, key); if (!keys.includes(key) || !d.enumerable || !Object.hasOwn(d, 'value')) fail('field descriptor'); }
}
function array(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || Reflect.ownKeys(value).length !== value.length + 1) fail('array');
  for (let i = 0; i < value.length; i++) { const d = field(value, i); if (!d?.enumerable || !Object.hasOwn(d, 'value')) fail('array element'); }
}
function installed(s, order, unique) {
  const sites = data(s, 'sites'), siteId = data(order, 'site'), site = data(sites, siteId), size = data(site, 'size'), levels = data(site, 'levels'), tiles = data(site, 'tiles');
  if (typeof siteId !== 'string' || !record(sites) || !record(site) || data(site, 'id') !== siteId || !Number.isSafeInteger(size) || size <= 0 || !['x', 'y', 'z'].every(key => Number.isSafeInteger(data(order, key))) || data(order, 'x') < 0 || data(order, 'y') < 0 || data(order, 'x') >= size || data(order, 'y') >= size) fail('target');
  array(levels); array(tiles);
  if (values(levels).filter(level => data(level, 'z') === data(order, 'z')).length !== 1) fail('installed floor');
  const matches = values(tiles).filter(tile => ['x', 'y', 'z'].every(key => data(tile, key) === data(order, key)));
  if (matches.length !== 1 || !record(matches[0])) fail('installed tile');
  for (const owner of [sites, site, levels, tiles, matches[0]]) unique(owner);
}
function validateJob(s, order, job, unique) {
  exact(job, JOB_FIELDS); unique(job);
  const work = data(order, 'kind') === 'salvage' ? 12 : 7, remaining = data(job, 'remaining');
  if (data(job, 'kind') !== 'mine' || data(job, 'building') !== null || data(job, 'site') !== data(order, 'site') || !['x', 'y', 'z'].every(key => data(job, key) === data(order, key)) || data(job, 'work') !== work || !Number.isFinite(remaining) || remaining < 0 || remaining > work || ![1, 3, 5].includes(data(job, 'priority')) || data(job, 'missingFood') !== 0 || data(job, 'foodSpoiled') !== 0 || data(job, 'blockedReason') !== null && typeof data(job, 'blockedReason') !== 'string') fail('associated mine job');
  const worker = data(job, 'worker'); if (worker !== null && (typeof worker !== 'string' || !/^crew-\d+$/.test(worker))) fail('worker');
  for (const key of ['cost', 'materials']) { exact(data(job, key), []); unique(data(job, key)); }
  const sources = data(job, 'sources'); array(sources); unique(sources); if (sources.length) fail('mining cargo');
}
export function validateExtractionOrders(s) {
  if (!record(s)) fail('save');
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), marked = new Set();
  let registry;
  while (pending.length) {
    const value = pending.pop(); if (!object(value) || seen.has(value)) continue; seen.add(value);
    for (let prototype = Object.getPrototypeOf(value); prototype; prototype = Object.getPrototypeOf(prototype)) {
      if (prototypes.has(prototype)) break;
      if (Reflect.ownKeys(prototype).some(reserved) || typeof field(prototype, 'id')?.value === 'string' && field(prototype, 'id').value.startsWith('extraction-order-')) fail('inherited shadow'); prototypes.add(prototype);
    }
    if (typeof field(value, 'id')?.value === 'string' && field(value, 'id').value.startsWith('extraction-order-')) {
      if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 106) fail('legacy record'); marked.add(value);
    }
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = field(value, key), isData = Object.hasOwn(descriptor, 'value');
      if (reserved(key)) {
        if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 106) fail('legacy field');
        if (value !== s || key !== 'extractionOrders' || !descriptor.enumerable || !isData) fail('registry owner or shadow');
        registry = descriptor.value;
      }
      if (isData && object(descriptor.value)) { references.set(descriptor.value, (references.get(descriptor.value) || 0) + 1); pending.push(descriptor.value); }
    }
  }
  if (!field(s, 'extractionOrders')) { if (marked.size) fail('misplaced record'); return; }
  if (references.has(s)) fail('root alias');
  const unique = value => { if (references.get(value) !== 1) fail('shared owner'); };
  exact(registry, ['schema', 'orders']); unique(registry);
  const orders = data(registry, 'orders'); array(orders); unique(orders);
  if ([...marked].some(value => !values(orders).includes(value))) fail('misplaced record');
  if (data(registry, 'schema') !== 1 || orders.length > 256 || !Number.isSafeInteger(data(s, 'nextId')) || data(s, 'nextId') < 1) fail('registry');
  const ids = new Set(), targets = new Set(), usedJobs = new Set();
  for (const order of values(orders)) {
    const mode = data(order, 'mode');
    if (data(s, 'version') < 128 && (mode === 'stock' || field(order, 'stock'))) fail('stock policy in legacy save');
    exact(order, mode === 'stock' ? [...FIELDS, 'stock'] : FIELDS); unique(order);
    const id = sequence(data(order, 'id'), 'extraction-order'), source = data(order, 'source'), kind = data(order, 'kind');
    if (id === null || id >= data(s, 'nextId') || ids.has(id)) fail('identity'); ids.add(id);
    installed(s, order, unique);
    const target = JSON.stringify(['site', 'x', 'y', 'z'].map(key => data(order, key))); if (targets.has(target)) fail('duplicate target'); targets.add(target);
    if (!(source === 'deposit' && ['ice', 'ore'].includes(kind) || source === 'terrain' && ['rock', 'ore'].includes(kind) || source === 'building' && ['salvage', 'volatile'].includes(kind))) fail('selected source');
    const requested = data(order, 'requested'), remaining = data(order, 'remaining'), completed = data(order, 'completed'), enabled = data(order, 'enabled'), reason = data(order, 'stopReason'), jobId = data(order, 'jobId');
    const ceiling = source === 'deposit' ? kind === 'ice' ? 2 : 4 : 1;
    // This validator runs on the original version before migration as well as
    // the current save. Admission depends on the captured source, so a depleted
    // or replaced tile can still retain its order until native reconciliation.
    if (mode === 'construction' && (data(s, 'version') < 127 || !(source === 'deposit' && kind === 'ore' || source === 'terrain' && ['ore', 'rock'].includes(kind)))) fail('construction mode');
    if (mode === 'stock') {
      const stock = data(order, 'stock'), selective = field(stock, 'mineral') !== undefined;
      if (selective && data(s, 'version') < 136) fail('stock mineral in legacy save');
      exact(stock, selective ? ['resource', 'target', 'mineral'] : ['resource', 'target']); unique(stock);
      const resource = data(stock, 'resource'), target = data(stock, 'target');
      if (!Number.isSafeInteger(target) || target < 1 || target > 1000 || !(source === 'deposit' && ['ore', 'ice'].includes(kind) && resource === kind || source === 'terrain' && ['ore', 'rock'].includes(kind) && resource === 'ore')) fail('stock policy');
      // A later impact or depletion can change the live tile. The order retains
      // the original source and its validated coordinates even after it stops.
      if (selective && (resource !== 'ore' || data(stock, 'mineral') !== assayOre(data(order, 'site'), order, source).id)) fail('stock mineral');
    }
    if (!['count', 'exhaust', 'construction', 'stock'].includes(mode) || ![requested, remaining, completed].every(integer) || requested < 1 || !Number.isSafeInteger(completed + remaining) || requested !== completed + remaining || remaining > (mode === 'count' ? 1000 : ceiling) || ![1, 3, 5].includes(data(order, 'priority')) || typeof enabled !== 'boolean') fail('counters or configuration');
    if (![null, 'paused', 'completed', 'depleted', 'source_changed', 'job_cancelled'].includes(reason) || enabled && (!remaining || reason !== null) || !enabled && reason === null || reason === 'completed' && remaining !== 0 || !remaining && !['completed', 'depleted', 'source_changed'].includes(reason) || jobId !== null && ['completed', 'depleted', 'source_changed', 'job_cancelled'].includes(reason)) fail('stopped state');
    if (jobId !== null) {
      const sequenceId = sequence(jobId, 'job'), jobs = data(s, 'jobs'); array(jobs); unique(jobs);
      if (sequenceId === null || sequenceId <= id || sequenceId >= data(s, 'nextId') || usedJobs.has(jobId)) fail('job identity'); usedJobs.add(jobId);
      const matches = values(jobs).filter(job => data(job, 'id') === jobId); if (matches.length !== 1) fail('job reference');
      validateJob(s, order, matches[0], unique);
    }
  }
}
