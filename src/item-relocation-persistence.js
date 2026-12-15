import { validCrewId } from './crew-identity.js';
import { validItemLots, itemResource } from './item-lots.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const array = value => Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && Reflect.ownKeys(value).length === value.length + 1 && Array.from({ length: value.length }, (_, i) => field(value, i)).every(d => d?.enumerable && Object.hasOwn(d, 'value'));
const values = value => array(value) ? Array.from({ length: value.length }, (_, i) => data(value, i)) : [];
const fail = reason => { throw new Error(`Invalid item relocation ${reason}.`); };
const reserved = key => /^(?:relocationitem|itemrelocation)/.test((typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase());
const JOB_KEYS = ['id', 'site', 'x', 'y', 'z', 'kind', 'building', 'cost', 'sources', 'materials', 'work', 'remaining', 'worker', 'priority', 'blockedReason', 'missingFood', 'foodSpoiled', 'relocationItem'];
function keys(value, required, optional = []) {
  if (!record(value) || required.some(key => !field(value, key)) || Reflect.ownKeys(value).some(key => ![...required, ...optional].includes(key))) fail('object fields');
  for (const key of Reflect.ownKeys(value)) {
    const d = field(value, key);
    if (!d.enumerable || !Object.hasOwn(d, 'value')) fail('field descriptor');
  }
}
function position(s, siteId, value) {
  const site = data(data(s, 'sites'), siteId), size = data(site, 'size'), levels = data(site, 'levels');
  const floors = levels === undefined ? [0] : values(levels).map(level => data(level, 'z'));
  return record(site) && data(site, 'id') === siteId && Number.isSafeInteger(size) && ['x', 'y', 'z'].every(key => Number.isSafeInteger(data(value, key))) && data(value, 'x') >= 0 && data(value, 'y') >= 0 && data(value, 'x') < size && data(value, 'y') < size && floors.includes(data(value, 'z'));
}
function validateJob(s, job, unique) {
  keys(job, JOB_KEYS);
  const jobId = data(job, 'id'), itemId = data(job, 'relocationItem'), siteId = data(job, 'site');
  if (typeof jobId !== 'string' || !/^job-\d+$/.test(jobId) || typeof itemId !== 'string' || !/^item-[1-9]\d*$/.test(itemId) || data(job, 'kind') !== 'relocateItem' || data(job, 'building') !== null || data(job, 'work') !== 2 || !Number.isFinite(data(job, 'remaining')) || data(job, 'remaining') < 0 || data(job, 'remaining') > 2 || ![1, 3, 5].includes(data(job, 'priority')) || data(job, 'missingFood') !== 0 || data(job, 'foodSpoiled') !== 0 || data(job, 'blockedReason') !== null && typeof data(job, 'blockedReason') !== 'string' || !position(s, siteId, job)) fail('job');
  // Destination passability can change while the exact reserved item is in
  // transit. Only its installed coordinates are structural save requirements.
  const crew = values(data(s, 'crew')), worker = data(job, 'worker');
  if (worker !== null && (!validCrewId(worker) || !crew.some(c => data(c, 'id') === worker && data(c, 'job') === jobId && data(c, 'site') === siteId))) fail('worker');
  const cost = data(job, 'cost'), resource = field(cost, 'tools') ? 'tools' : 'keepsakes';
  keys(cost, [resource]); if (data(cost, resource) !== 1) fail('cost');
  unique(job); unique(cost);
  let count = 0;
  const parcel = inventory => {
    keys(inventory, [], [resource, '_items']); unique(inventory);
    const items = data(inventory, '_items');
    if (items !== undefined) {
      if (!array(items)) fail('item list'); unique(items);
      for (const item of values(items)) {
        const required = resource === 'tools' ? ['id', 'maker', 'kind', 'material', 'quality', 'condition', 'created'] : ['id', 'maker', 'style', 'quality', 'created'];
        keys(item, required, ['withdrawalHold']); unique(item);
        if (data(item, 'id') !== itemId || itemResource(item) !== resource) fail('requested identity');
        count++;
      }
    }
    if (!validItemLots(inventory, true)) fail('physical parcel');
  };
  parcel(data(job, 'materials'));
  const sources = data(job, 'sources');
  if (!array(sources) || !sources.length) fail('sources'); unique(sources);
  for (const source of values(sources)) {
    keys(source, ['x', 'y', 'z', 'kind', 'items']); unique(source);
    if (!position(s, siteId, source) || !['stock', 'drop', 'imports', 'output'].includes(data(source, 'kind'))) fail('source');
    parcel(data(source, 'items'));
  }
  for (const c of crew) {
    const delivery = data(c, 'delivery');
    if (data(delivery, 'job') !== jobId) continue;
    if (!record(c) || !validCrewId(data(c, 'id')) || data(c, 'site') !== siteId || !position(s, siteId, c)) fail('carrier');
    keys(delivery, ['kind', 'target', 'job']);
    const target = data(delivery, 'target'); keys(target, ['x', 'y', 'z']);
    if (data(delivery, 'kind') !== 'job' || ['x', 'y', 'z'].some(key => data(target, key) !== data(job, key))) fail('delivery');
    unique(data(s, 'crew')); unique(c); unique(delivery); unique(target);
    parcel(data(c, 'carry'));
  }
  if (count !== 1) fail('exact physical item count');
}

// Preserve the original source vocabulary before migration raises the version.
// Inspect descriptors only; loading must not invoke user-supplied accessors.
export function validateOriginalConstructionOutputs(s, version = data(s, 'version')) {
  if (!record(s) || !Number.isSafeInteger(version) || version < 40) fail('construction output original version');
  if (version >= 129) return;
  const jobsField = field(s, 'jobs');
  if (!jobsField) return;
  if (!jobsField.enumerable || !Object.hasOwn(jobsField, 'value') || !array(jobsField.value)) fail('construction output jobs descriptor');
  for (const job of values(jobsField.value)) {
    if (!record(job)) fail('construction output job descriptor');
    const sourcesField = field(job, 'sources');
    if (!sourcesField) continue;
    if (!sourcesField.enumerable || !Object.hasOwn(sourcesField, 'value') || !array(sourcesField.value)) fail('construction output sources descriptor');
    for (const source of values(sourcesField.value)) {
      const kind = field(source, 'kind');
      if (!record(source) || !kind?.enumerable || !Object.hasOwn(kind, 'value')) fail('source descriptor');
      if (kind.value !== 'output') continue;
      const jobKind = data(job, 'kind');
      if (!(version >= 101 && jobKind === 'relocateItem' || version >= 103 && jobKind === 'relocateResource')) fail('output source owner');
    }
  }
}

// Guard original descriptors before migrations can normalize them. New item
// references may occur only on the actual job, with unaliased physical custody.
export function validateOriginalItemRelocations(s) {
  if (!record(s)) fail('save');
  const legacy = !Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 101;
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), marked = new Set();
  while (pending.length) {
    const value = pending.pop(); if (!object(value) || seen.has(value)) continue; seen.add(value);
    for (let proto = Object.getPrototypeOf(value); proto; proto = Object.getPrototypeOf(proto)) {
      if (prototypes.has(proto)) break;
      if (Reflect.ownKeys(proto).some(reserved) || field(proto, 'kind')?.value === 'relocateItem') fail('inherited shadow');
      prototypes.add(proto);
    }
    if (field(value, 'kind')?.value === 'relocateItem') { if (legacy) fail('legacy job'); marked.add(value); }
    for (const key of Reflect.ownKeys(value)) {
      const d = field(value, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (legacy) fail('legacy field');
        if (key !== 'relocationItem' || !d.enumerable || !isData) fail('field');
        marked.add(value);
      }
      if (isData && object(d.value)) { references.set(d.value, (references.get(d.value) || 0) + 1); pending.push(d.value); }
    }
  }
  const jobs = data(s, 'jobs');
  for (const job of values(jobs)) for (const source of values(data(job, 'sources'))) {
    const kind = field(source, 'kind');
    if (!kind?.enumerable || !Object.hasOwn(kind, 'value')) fail('source descriptor');
    const resourceMove = data(s, 'version') >= 103 && data(job, 'kind') === 'relocateResource';
    const constructionOutput = data(s, 'version') >= 129;
    if (field(source, 'kind')?.value === 'output' && (legacy || data(job, 'kind') !== 'relocateItem' && !resourceMove && !constructionOutput)) fail('output source owner');
  }
  if (!marked.size) return;
  if (!array(jobs) || references.has(s)) fail('job owner');
  const unique = value => { if (references.get(value) !== 1) fail('shared owner'); };
  unique(jobs);
  const requested = new Set();
  for (const job of marked) {
    if (!values(jobs).includes(job)) fail('misplaced field');
    validateJob(s, job, unique);
    if (requested.has(data(job, 'relocationItem'))) fail('duplicate request');
    requested.add(data(job, 'relocationItem'));
  }
}

export function validateItemRelocations(s) {
  validateOriginalItemRelocations(s);
}
