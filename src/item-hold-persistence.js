import { RESOURCES, RECIPES } from './data.js';
import { validCrewId } from './crew-identity.js';
import { validItemLots } from './item-lots.js';
import { validOreLots } from './ore-lots.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const array = value => Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && Reflect.ownKeys(value).length === value.length + 1 && Array.from({ length: value.length }, (_, i) => field(value, i)).every(d => d?.enumerable && Object.hasOwn(d, 'value'));
const values = value => array(value) ? Array.from({ length: value.length }, (_, i) => data(value, i)) : [];
const fail = reason => { throw new Error(`Invalid item withdrawal hold ${reason}.`); };
// The plural depot field belongs to its existing validator, not this policy.
const reserved = key => /^(?:item)?withdrawalhold(?!s$)/.test((typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase());
const itemKeys = item => data(item, 'kind') === undefined ? ['id', 'maker', 'style', 'quality', 'created'] : ['id', 'maker', 'kind', 'material', 'quality', 'condition', 'created'];

// This is only admission of the new field. Native inventory, unique identity,
// recipe, freight and crew validators remain responsible for the full save.
function permittedItems(s) {
  const permitted = new Map(), sites = data(s, 'sites'), crew = data(s, 'crew'), jobs = data(s, 'jobs');
  const put = (inventory, chain) => {
    const items = data(inventory, '_items');
    if (!record(inventory) || !array(items)) return;
    const copy = {};
    for (const key of Reflect.ownKeys(inventory)) {
      const d = field(inventory, key);
      if (!d.enumerable || !Object.hasOwn(d, 'value') || ![...RESOURCES, '_items', '_food', '_ore', '_waterHeat', '_iceHeat', '_airHeat'].includes(key)) return;
      if (RESOURCES.includes(key) && (!Number.isFinite(d.value) || d.value < 0)) return;
      copy[key] = d.value;
    }
    copy._items = [];
    for (const item of values(items)) {
      if (!record(item)) return;
      const keys = [...itemKeys(item), ...(field(item, 'withdrawalHold') ? ['withdrawalHold'] : [])], clean = {};
      if (Reflect.ownKeys(item).length !== keys.length) return;
      for (const key of keys) {
        const d = field(item, key);
        if (!d?.enumerable || !Object.hasOwn(d, 'value') || object(d.value)) return;
        clean[key] = d.value;
      }
      copy._items.push(clean);
    }
    if (!validOreLots(copy) || !validItemLots(copy, true)) return;
    for (const item of values(items)) permitted.set(item, [...chain, inventory, items, item]);
  };
  const siteInfo = new Map();
  if (record(sites)) for (const id of Reflect.ownKeys(sites)) {
    const site = data(sites, id), size = data(site, 'size'), tiles = data(site, 'tiles'), levels = data(site, 'levels');
    if (typeof id !== 'string' || !record(site) || data(site, 'id') !== id || !Number.isSafeInteger(size) || size < 1 || !array(tiles) || field(site, 'levels') && !array(levels)) continue;
    const floors = levels === undefined ? [0] : values(levels).map(level => data(level, 'z'));
    if (!floors.length || !floors.every(Number.isSafeInteger) || new Set(floors).size !== floors.length || tiles.length !== size * size * floors.length) continue;
    const position = p => record(p) && ['x', 'y', 'z'].every(k => Number.isSafeInteger(data(p, k))) && data(p, 'x') >= 0 && data(p, 'y') >= 0 && data(p, 'x') < size && data(p, 'y') < size && floors.includes(data(p, 'z'));
    siteInfo.set(id, { position });
    values(tiles).forEach((tile, index) => {
      if (!position(tile) || floors.indexOf(data(tile, 'z')) * size * size + data(tile, 'y') * size + data(tile, 'x') !== index || field(tile, 'site') && data(tile, 'site') !== id) return;
      const chain = [sites, site, tiles, tile];
      put(data(tile, 'drop'), chain);
      if (data(tile, 'building') === 'stockpile') put(data(tile, 'stock'), chain);
      if (data(tile, 'building') === 'dock') put(data(tile, 'imports'), chain);
      const sanitary = data(tile, 'sanitary'), machine = data(tile, 'machine');
      if (record(sanitary) && data(tile, 'building') === 'sanitary') put(data(sanitary, 'output'), [...chain, sanitary]);
      if (record(machine) && Object.hasOwn(RECIPES, data(tile, 'building'))) for (const key of ['input', 'output', 'batch']) put(data(machine, key), [...chain, machine]);
    });
  }
  const position = (site, p) => siteInfo.get(site)?.position(p) === true;
  for (const c of values(crew)) {
    if (!record(c) || !validCrewId(data(c, 'id')) || data(c, 'site') !== 'transit' && !position(data(c, 'site'), c)) continue;
    put(data(c, 'carry'), [crew, c]);
    const possessions = data(c, 'possessions');
    if (record(possessions)) put(data(possessions, 'inventory'), [crew, c, possessions]);
    const intent = data(c, 'intent'), type = data(intent, 'type'), destination = data(intent, 'destination'), mission = data(s, 'mission');
    if (!record(intent) || data(c, 'carry') || data(c, 'job') || !position(data(c, 'site'), data(intent, 'target'))) continue;
    const haul = type === 'haul' && ['stock', 'drop', 'output', 'imports'].includes(data(intent, 'source')) && ['stock', 'input'].includes(data(destination, 'kind')) && position(data(c, 'site'), data(destination, 'target'));
    const salvage = type === 'salvage' && data(mission, 'phase') === 'working' && data(mission, 'site') === data(c, 'site') && values(data(mission, 'returnCrew')).includes(data(c, 'id'));
    if (haul || salvage) put(data(intent, 'items'), [crew, c, intent]);
  }
  for (const job of values(jobs)) {
    if (!record(job) || !/^job-\d+$/.test(data(job, 'id')) || !position(data(job, 'site'), job)) continue;
    put(data(job, 'materials'), [jobs, job]);
    const sources = data(job, 'sources');
    for (const source of values(sources)) if (record(source) && (['stock', 'drop', 'imports', 'freight'].includes(data(source, 'kind')) || data(s, 'version') >= 101 && data(job, 'kind') === 'relocateItem' && data(source, 'kind') === 'output') && position(data(job, 'site'), source)) put(data(source, 'items'), [jobs, job, sources, source]);
  }
  const mission = data(s, 'mission'), shuttle = data(s, 'shuttle');
  if (record(mission) && siteInfo.has(data(mission, 'site')) && ['outbound', 'working', 'boarding', 'returning'].includes(data(mission, 'phase')) && array(data(mission, 'crew'))) put(data(mission, 'cargo'), [mission]);
  if (record(shuttle)) for (const key of ['supplies', 'freight']) put(data(shuttle, key), [shuttle]);
  return permitted;
}

export function validateOriginalItemHolds(s) {
  if (!record(s)) fail('save');
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), held = [];
  while (pending.length) {
    const value = pending.pop();
    if (!object(value) || seen.has(value)) continue;
    seen.add(value);
    for (let proto = Object.getPrototypeOf(value); proto; proto = Object.getPrototypeOf(proto)) {
      if (prototypes.has(proto)) break;
      if (Reflect.ownKeys(proto).some(reserved)) fail('inherited shadow');
      prototypes.add(proto);
    }
    for (const key of Reflect.ownKeys(value)) {
      const d = field(value, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 100) fail('legacy schema');
        if (key !== 'withdrawalHold' || !d.enumerable || !isData || d.value !== true) fail('field');
        held.push(value);
      }
      if (isData && object(d.value)) {
        references.set(d.value, (references.get(d.value) || 0) + 1);
        pending.push(d.value);
      }
    }
  }
  if (!held.length) return;
  if (references.has(s)) fail('shared owner');
  const permitted = permittedItems(s);
  for (const item of held) {
    const chain = permitted.get(item);
    if (!chain) fail('owner or metadata');
    if (chain.some(value => references.get(value) !== 1)) fail('shared owner');
  }
}
