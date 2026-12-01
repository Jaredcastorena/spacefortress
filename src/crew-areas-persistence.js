import { cellKey, sameCell, tileAt } from './spatial.js';
import { CREW_TRAFFIC_POLICIES } from './crew-traffic.js';

const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const dataField = (value, key) => {
  const field = Object.getOwnPropertyDescriptor(value, key);
  return !!field && Object.hasOwn(field, 'value') && field.enumerable;
};
const exact = (value, fields) => record(value) && Reflect.ownKeys(value).length === fields.length && fields.every(key => dataField(value, key));
const list = (value, maximum) => Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && value.length <= maximum &&
  Reflect.ownKeys(value).length === value.length + 1 && Array.from({ length: value.length }, (_, index) => dataField(value, index)).every(Boolean);
const normalizedKey = key => (typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase();
const fail = part => { throw new Error(`Invalid crew areas ${part}.`); };
const deferredReasons = ['away', 'transit', 'dead', 'airlock', 'fire', 'rescue', 'care', 'recovery', 'hygiene', 'medical', 'boarding', 'service_job'];

// Validate original ownership and shape before migrations can erase fields.
// Shelter phases are historical handling records, not assertions about present
// position, health or safety; those conditions may change between tick boundaries.
export function validateCrewAreas(s) {
  if (!record(s)) fail('owner');
  const crews = new Set(), crewIds = new Set(), duplicateCrews = new Set();
  if (dataField(s, 'crew') && Array.isArray(s.crew)) {
    for (let i = 0; i < s.crew.length; i++) {
      if (!dataField(s.crew, i)) continue;
      const crew = s.crew[i];
      if (!record(crew) || !dataField(crew, 'id') || typeof crew.id !== 'string' || !crew.id.length) continue;
      if (crews.has(crew) || crewIds.has(crew.id)) duplicateCrews.add(crew.id);
      crews.add(crew); crewIds.add(crew.id);
    }
  }
  const pending = [s], seen = new WeakSet(), policies = [], policyRecords = new Set(), trafficFields = [];
  let registry;
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      const field = Object.getOwnPropertyDescriptor(value, key), normalized = normalizedKey(key);
      if (normalized.startsWith('traffic') || normalized.startsWith('crewtraffic') || normalized.startsWith('areatraffic')) trafficFields.push({ owner: value, key, field });
      if (normalized.startsWith('crewareas') || normalized.startsWith('areapolicy')) {
        if (!Number.isSafeInteger(s.version) || s.version < 94) fail('legacy schema');
        if (!dataField(value, key)) fail('owner or shadow');
        if (key === 'crewAreas' && value === s) registry = field.value;
        else if (key === 'areaPolicy' && crews.has(value) && !duplicateCrews.has(value.id)) {
          if (policyRecords.has(field.value)) fail('shared policy owner');
          policyRecords.add(field.value); policies.push(field.value);
        } else fail('owner or shadow');
      }
      if (Object.hasOwn(field, 'value') && field.value && typeof field.value === 'object') pending.push(field.value);
    }
  }
  const ids = new Set(), areas = new Set();
  if (Object.hasOwn(s, 'crewAreas')) {
    if (!exact(registry, ['schema', 'areas']) || registry.schema !== 1 || !list(registry.areas, 32)) fail('registry');
    for (const area of registry.areas) {
      if (!record(area)) fail('area record');
      const hasTraffic = Object.hasOwn(area, 'traffic');
      if (hasTraffic && (!Number.isSafeInteger(s.version) || s.version < 95)) fail('legacy traffic schema');
      if (!exact(area, ['id', 'name', 'site', 'cells', ...(hasTraffic ? ['traffic'] : [])])) fail('area record');
      areas.add(area);
      const sequence = typeof area.id === 'string' && /^area-[1-9]\d*$/.test(area.id) ? Number(area.id.slice(5)) : NaN;
      if (!Number.isSafeInteger(sequence) || !Number.isSafeInteger(s.nextId) || sequence >= s.nextId || ids.has(area.id)) fail('area identity');
      ids.add(area.id);
      if (typeof area.name !== 'string' || area.name.length < 1 || area.name.length > 40 || area.name.trim() !== area.name || /[\u0000-\u001f\u007f-\u009f]/u.test(area.name)) fail('area name');
      if (typeof area.site !== 'string' || !record(s.sites) || !dataField(s.sites, area.site)) fail('area site');
      const site = s.sites[area.site];
      if (!record(site) || site.id !== area.site || !list(area.cells, 4096)) fail('area cells or site owner');
      const cells = new Set();
      for (const cell of area.cells) {
        if (!exact(cell, ['x', 'y', 'z']) || !['x', 'y', 'z'].every(key => Number.isSafeInteger(cell[key]))) fail('cell record');
        const tile = tileAt(site, cell);
        if (!record(tile) || !sameCell(tile, cell) || Object.hasOwn(tile, 'site') && tile.site !== site.id) fail('cell owner or deck');
        const key = cellKey(cell);
        if (cells.has(key)) fail('duplicate cell');
        cells.add(key);
      }
    }
  }
  for (const { owner, key, field } of trafficFields) {
    if (!Number.isSafeInteger(s.version) || s.version < 95) fail('legacy traffic schema');
    if (key !== 'traffic' || !areas.has(owner) || !dataField(owner, key)) fail('traffic owner or shadow');
    if (typeof field.value !== 'string' || !Object.hasOwn(CREW_TRAFFIC_POLICIES, field.value)) fail('traffic policy');
  }
  for (const policy of policies) {
    if (!exact(policy, ['workArea', 'shelterArea', 'sheltering', 'phase', 'reason'])) fail('policy record');
    if (![policy.workArea, policy.shelterArea].every(id => id === null || typeof id === 'string' && ids.has(id))) fail('policy reference');
    if (typeof policy.sheltering !== 'boolean') fail('policy shelter flag');
    if (!policy.sheltering) {
      if (policy.phase !== 'inactive' || policy.reason !== null) fail('inactive policy phase or reason');
      continue;
    }
    if (policy.shelterArea === null) fail('active policy reference');
    const valid = ['requested', 'moving', 'holding'].includes(policy.phase) ? policy.reason === null
      : policy.phase === 'blocked' ? ['no_safe_cells', 'no_route'].includes(policy.reason)
      : policy.phase === 'deferred' && deferredReasons.includes(policy.reason);
    if (!valid) fail('active policy phase or reason');
  }
}
