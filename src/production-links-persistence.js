import { RECIPES } from './data.js';
import { cellKey, sameCell, tileAt } from './spatial.js';

const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exact = (value, fields) => record(value) && Reflect.ownKeys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
const linkKey = key => typeof key === 'string' && key.replace(/[^a-z]/gi, '').toLowerCase().startsWith('supplylinks');
const fail = part => { throw new Error(`Invalid production supply links ${part}.`); };

// Validate the original schema before migration or storage initialization can
// erase a misplaced field. Links keep physical addresses after a store is gone.
export function validateProductionLinks(s) {
  if (!record(s)) fail('owner');
  const owners = new Map();
  for (const site of Object.values(s.sites || {})) {
    if (!Array.isArray(site?.tiles)) continue;
    for (const tile of site.tiles) {
      if (!record(tile?.machine) || !Object.hasOwn(RECIPES, tile.building)) continue;
      if (tileAt(site, tile) !== tile) continue;
      if (owners.has(tile.machine)) fail('shared owner');
      owners.set(tile.machine, { site, tile });
    }
  }
  const pending = [s], seen = new WeakSet();
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      if (linkKey(key)) {
        if (!Number.isSafeInteger(s.version) || s.version < 92) fail('legacy schema');
        if (key !== 'supplyLinks' || !owners.has(value)) fail('owner or shadow');
        const links = value[key], { site, tile } = owners.get(value);
        if (!exact(links, ['inputs', 'outputs'])) fail('record');
        for (const side of ['inputs', 'outputs']) {
          const entries = links[side];
          if (entries === null) continue;
          if (!Array.isArray(entries) || Reflect.ownKeys(entries).length !== entries.length + 1) fail(`${side} list`);
          const addresses = new Set();
          for (let i = 0; i < entries.length; i++) {
            const entry = entries[i], fields = side === 'inputs' ? ['x', 'y', 'z', 'kind'] : ['x', 'y', 'z'];
            if (!Object.hasOwn(entries, i) || !exact(entry, fields)) fail(`${side} entry`);
            if (!['x', 'y', 'z'].every(key => Number.isSafeInteger(entry[key])) || !tileAt(site, entry) || sameCell(entry, tile)) fail(`${side} address`);
            if (side === 'inputs' && !['stock', 'imports'].includes(entry.kind)) fail('input kind');
            const address = cellKey(entry);
            if (addresses.has(address)) fail(`${side} duplicate`);
            addresses.add(address);
          }
        }
      }
      if (value[key] && typeof value[key] === 'object') pending.push(value[key]);
    }
  }
}
