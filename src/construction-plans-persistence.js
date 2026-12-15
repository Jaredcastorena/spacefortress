import { BUILDINGS } from './data.js';
import { MATERIALS } from './material-data.js';
import { structuralBuilding } from './materials.js';
import { requiresConstructionFloor } from './construction-placement.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const descriptor = field(value, key); return descriptor?.enumerable && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined; };
const values = value => Array.from({ length: value.length }, (_, index) => data(value, index));
const fail = detail => { throw new Error(`Invalid construction plans: ${detail}.`); };
const reserved = key => String(key).toLowerCase().replace(/[^a-z]/g, '').includes('constructionplan');
const FIELDS = ['id', 'site', 'x', 'y', 'z', 'building', 'material', 'priority', 'enabled'];

function exact(value, keys) {
  if (!record(value) || Reflect.ownKeys(value).length !== keys.length) fail('object fields');
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = field(value, key);
    if (!keys.includes(key) || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) fail('field descriptor');
  }
}

function array(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || Reflect.ownKeys(value).length !== value.length + 1) fail('array');
  for (let index = 0; index < value.length; index++) {
    const descriptor = field(value, index);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail('array element');
  }
}

function installed(s, plan, unique) {
  const sites = data(s, 'sites'), siteId = data(plan, 'site'), site = data(sites, siteId), size = data(site, 'size');
  const levels = data(site, 'levels'), tiles = data(site, 'tiles');
  if (typeof siteId !== 'string' || !record(sites) || !record(site) || data(site, 'id') !== siteId || !Number.isSafeInteger(size) || size <= 0 || !['x', 'y', 'z'].every(key => Number.isSafeInteger(data(plan, key))) || data(plan, 'x') < 0 || data(plan, 'y') < 0 || data(plan, 'x') >= size || data(plan, 'y') >= size) fail('target');
  array(levels); array(tiles);
  const floors = values(levels).filter(level => data(level, 'z') === data(plan, 'z'));
  if (floors.length !== 1 || !record(floors[0])) fail('installed floor');
  const targets = values(tiles).filter(tile => ['x', 'y', 'z'].every(key => data(tile, key) === data(plan, key)));
  if (targets.length !== 1 || !record(targets[0])) fail('installed tile');
  for (const owner of [sites, site, levels, floors[0], tiles, targets[0]]) unique(owner);
}

// Validate intent and address only. Current placement, supplies and access may
// legitimately change while a plan waits; native admission checks them later.
export function validateConstructionPlans(s) {
  if (!record(s)) fail('save');
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), marked = new Set();
  let registry;
  while (pending.length) {
    const value = pending.pop();
    if (!object(value) || seen.has(value)) continue;
    seen.add(value);
    for (let prototype = Object.getPrototypeOf(value); prototype; prototype = Object.getPrototypeOf(prototype)) {
      if (prototypes.has(prototype)) break;
      if (Reflect.ownKeys(prototype).some(reserved) || typeof field(prototype, 'id')?.value === 'string' && reserved(field(prototype, 'id').value)) fail('inherited shadow');
      prototypes.add(prototype);
    }
    if (typeof field(value, 'id')?.value === 'string' && reserved(field(value, 'id').value)) {
      if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 107) fail('legacy record');
      marked.add(value);
    }
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = field(value, key), isData = Object.hasOwn(descriptor, 'value');
      if (reserved(key)) {
        if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 107) fail('legacy field');
        if (value !== s || key !== 'constructionPlans' || !descriptor.enumerable || !isData) fail('registry owner or shadow');
        registry = descriptor.value;
      }
      if (isData && object(descriptor.value)) {
        references.set(descriptor.value, (references.get(descriptor.value) || 0) + 1);
        pending.push(descriptor.value);
      }
    }
  }
  if (!field(s, 'constructionPlans')) { if (marked.size) fail('misplaced record'); return; }
  if (references.has(s)) fail('root alias');
  const unique = value => { if (references.get(value) !== 1) fail('shared owner'); };
  exact(registry, ['schema', 'plans']); unique(registry);
  const plans = data(registry, 'plans'); array(plans); unique(plans);
  const entries = values(plans);
  if ([...marked].some(value => !entries.includes(value))) fail('misplaced record');
  if (data(registry, 'schema') !== 1 || plans.length > 256 || !Number.isSafeInteger(data(s, 'nextId')) || data(s, 'nextId') < 1) fail('registry');
  const ids = new Set(), targets = new Map();
  for (const plan of entries) {
    exact(plan, FIELDS); unique(plan);
    const id = data(plan, 'id'), sequence = typeof id === 'string' && /^construction-plan-[1-9]\d*$/.test(id) ? Number(id.slice('construction-plan-'.length)) : NaN;
    if (!Number.isSafeInteger(sequence) || sequence >= data(s, 'nextId') || ids.has(id)) fail('identity');
    ids.add(id); installed(s, plan, unique);
    const target = JSON.stringify(['site', 'x', 'y', 'z'].map(key => data(plan, key)));
    const building = data(plan, 'building'), material = data(plan, 'material');
    const knownMaterial = typeof material === 'string' && Object.hasOwn(MATERIALS, material)
      && (data(s, 'version') >= 133 || ['alloy', 'composite'].includes(material));
    if (typeof building !== 'string' || !Object.hasOwn(BUILDINGS, building) || (structuralBuilding(building) ? !knownMaterial : material !== null) || ![1, 3, 5].includes(data(plan, 'priority')) || typeof data(plan, 'enabled') !== 'boolean') fail('configuration');
    const existing = targets.get(target);
    if (existing && (data(s, 'version') < 108 || existing.length !== 1 || !(building === 'floor' && requiresConstructionFloor(existing[0]) || existing[0] === 'floor' && requiresConstructionFloor(building)))) fail('duplicate target');
    if (existing) existing.push(building); else targets.set(target, [building]);
  }
}
