import { cellKey, sameCell, tileAt, tileEntityId } from './spatial.js';
import { roomAtPosition, roomCellPosition } from './room-locations.js';
import { emitEvent } from './telemetry.js';
import { CREW_TRAFFIC_POLICIES } from './crew-traffic.js';

const MAX_AREAS = 32, MAX_CELLS = 4096, MAX_PAINT = 128;
const serviceKinds = new Set(['treat', 'feed', 'hygiene', 'extinguish']);
const defaults = () => ({ workArea: null, shelterArea: null, sheltering: false, phase: 'inactive', reason: null });
const clone = value => structuredClone(value);
const reject = (code, message) => ({ ok: false, code, message });
const crewOf = (s, value) => s.crew?.find(c => typeof value === 'string' ? c.id === value : c === value);
const areaId = value => typeof value === 'string' ? value : value?.id;
const summary = area => area ? { id: area.id, name: area.name, site: area.site, cellCount: area.cells.length } : null;
const position = value => ({ x: value.x, y: value.y, z: value.z });
const validName = name => typeof name === 'string' && name.trim().length >= 1 && name.trim().length <= 40 && !/[\u0000-\u001f\u007f-\u009f]/u.test(name);
const dense = value => Array.isArray(value) && Object.keys(value).length === value.length && Array.from(value).every(entry => entry !== undefined);
const endpoint = (site, target, kind) => target ? { entity: tileEntityId(site, target.x, target.y, target.z), ...position(target), kind } : null;
const crewContext = c => ({ entity: c.id, actor: c.id, site: `site:${c.site}` });
export const crewAreaById = (s, id) => s.crewAreas?.areas.find(area => area.id === id) ?? null;

function validCells(site, cells, maximum) {
  if (!dense(cells) || cells.length > maximum) return false;
  const seen = new Set();
  for (const cell of cells) {
    if (!cell || typeof cell !== 'object' || Array.isArray(cell) || Object.keys(cell).length !== 3 ||
        !['x', 'y', 'z'].every(key => Object.hasOwn(cell, key) && Number.isSafeInteger(cell[key])) || !tileAt(site, cell)) return false;
    const key = cellKey(cell); if (seen.has(key)) return false; seen.add(key);
  }
  return true;
}

export function createCrewArea(s, site, name) {
  if (typeof site !== 'string' || !Object.hasOwn(s.sites, site)) return reject('area_site', 'Select an existing local site.');
  if (!validName(name)) return reject('area_name', 'Use a name of 1–40 characters without control characters.');
  if ((s.crewAreas?.areas.length || 0) >= MAX_AREAS) return reject('area_limit', 'At most 32 crew areas can be stored.');
  const area = { id: `area-${s.nextId++}`, name: name.trim(), site, cells: [] };
  s.crewAreas ??= { schema: 1, areas: [] }; s.crewAreas.areas.push(area);
  emitEvent(s, 'crew.area.created', { entity: area.id, area: area.id, site: `site:${site}`, previous: null, next: clone(area) });
  return { ok: true, areaId: area.id };
}

export function renameCrewArea(s, value, name) {
  const area = crewAreaById(s, areaId(value));
  if (!area) return reject('area_missing', 'Select an existing crew area.');
  if (!validName(name)) return reject('area_name', 'Use a name of 1–40 characters without control characters.');
  const previous = area.name, next = name.trim();
  if (previous === next) return { ok: true };
  area.name = next;
  emitEvent(s, 'crew.area.renamed', { entity: area.id, area: area.id, site: `site:${area.site}`, previous, next });
  return { ok: true };
}

export function setCrewAreaTraffic(s, value, traffic) {
  const area = crewAreaById(s, areaId(value));
  if (!area) return reject('area_missing', 'Select an existing crew area.');
  if (typeof traffic !== 'string' || !Object.hasOwn(CREW_TRAFFIC_POLICIES, traffic)) return reject('area_traffic', 'Choose normal, prefer or avoid traffic.');
  const before = area.traffic ?? 'normal';
  if (before === traffic) return { ok: true };
  if (traffic === 'normal') delete area.traffic;
  else area.traffic = traffic;
  emitEvent(s, 'crew.area.traffic_changed', { entity: area.id, area: area.id, site: `site:${area.site}`, before, after: traffic, cellCount: area.cells.length });
  return { ok: true };
}

function editCells(s, area, cells, add, maximum) {
  if (typeof add !== 'boolean' || !validCells(s.sites[area.site], cells, maximum)) return reject('area_cells', 'Use distinct actual cells with explicit x, y and z coordinates.');
  const edit = new Set(cells.map(cellKey)), existing = new Set(area.cells.map(cellKey));
  const changed = add ? cells.filter(cell => !existing.has(cellKey(cell))) : area.cells.filter(cell => edit.has(cellKey(cell)));
  const next = add ? [...area.cells, ...changed] : area.cells.filter(cell => !edit.has(cellKey(cell)));
  if (next.length > MAX_CELLS) return reject('area_cell_limit', 'An area may contain at most 4096 cells.');
  if (!changed.length) return { ok: true };
  area.cells = next.map(position);
  emitEvent(s, 'crew.area.painted', { entity: area.id, area: area.id, site: `site:${area.site}`, add, cells: changed.map(position), cellCount: area.cells.length });
  return { ok: true };
}

export function paintCrewArea(s, value, cells, add) {
  const area = crewAreaById(s, areaId(value));
  return area ? editCells(s, area, cells, add, MAX_PAINT) : reject('area_missing', 'Select an existing crew area.');
}

export function fillCrewAreaRoom(s, value, x, y, z, add) {
  const area = crewAreaById(s, areaId(value));
  if (!area) return reject('area_missing', 'Select an existing crew area.');
  const site = s.sites[area.site], target = { x, y, z };
  if (!tileAt(site, target)) return reject('area_cell', 'Select an actual cell on a declared floor.');
  const room = roomAtPosition(site, target);
  if (!room) return reject('area_room', 'Select a cell in an actual compartment.');
  return editCells(s, area, room.cells.map(key => roomCellPosition(room, key)), add, MAX_CELLS);
}

export function crewAreaStatus(s, value) {
  const policy = crewOf(s, value)?.areaPolicy ?? defaults();
  return { workArea: summary(crewAreaById(s, policy.workArea)), shelterArea: summary(crewAreaById(s, policy.shelterArea)),
    sheltering: policy.sheltering, phase: policy.phase, reason: policy.reason };
}

export function assignCrewAreas(s, value, workArea, shelterArea) {
  const c = crewOf(s, value);
  if (!c || c.health <= 0) return reject('area_crew', 'Select a living crew member.');
  if (![workArea, shelterArea].every(id => id === null || typeof id === 'string' && crewAreaById(s, id))) return reject('area_reference', 'Assignments must name existing areas or be cleared.');
  const previous = clone(c.areaPolicy ?? defaults()), next = { ...previous, workArea, shelterArea };
  if (shelterArea === null) { next.sheltering = false; next.phase = 'inactive'; next.reason = null; }
  else if (next.sheltering && shelterArea !== previous.shelterArea) { next.phase = 'requested'; next.reason = null; }
  const hadPolicy = !!c.areaPolicy;
  c.areaPolicy = next;
  if (!hadPolicy || JSON.stringify(previous) !== JSON.stringify(next)) emitEvent(s, 'crew.area.assigned', { ...crewContext(c), previous, next: clone(next) });
  if (previous.sheltering && !next.sheltering) emitEvent(s, 'crew.shelter.cancelled', { ...crewContext(c), area: previous.shelterArea, previous, next: clone(next), reason: 'assignment_cleared' });
  return { ok: true };
}

export function removeCrewArea(s, value) {
  const area = crewAreaById(s, areaId(value));
  if (!area) return reject('area_missing', 'Select an existing crew area.');
  const references = [];
  for (const c of s.crew) {
    const policy = c.areaPolicy;
    if (!policy || policy.workArea !== area.id && policy.shelterArea !== area.id) continue;
    const previous = clone(policy);
    if (policy.workArea === area.id) policy.workArea = null;
    if (policy.shelterArea === area.id) { policy.shelterArea = null; policy.sheltering = false; policy.phase = 'inactive'; policy.reason = null; }
    const next = clone(policy); references.push({ crew: c.id, previous, next });
    emitEvent(s, 'crew.area.assigned', { ...crewContext(c), previous, next, reason: 'area_removed', area: area.id });
    if (previous.sheltering && !policy.sheltering) emitEvent(s, 'crew.shelter.cancelled', { ...crewContext(c), area: area.id, previous, next, reason: 'area_removed' });
  }
  s.crewAreas.areas = s.crewAreas.areas.filter(candidate => candidate !== area);
  emitEvent(s, 'crew.area.removed', { entity: area.id, area: area.id, site: `site:${area.site}`, previous: clone(area), next: null, references });
  return { ok: true };
}

export function setCrewShelter(s, crewIds, enabled) {
  if (typeof enabled !== 'boolean' || !dense(crewIds) || crewIds.length < 1 || crewIds.length > 64 || new Set(crewIds).size !== crewIds.length ||
      !crewIds.every(id => typeof id === 'string' && crewOf(s, id)?.health > 0)) return reject('shelter_crew', 'Select 1–64 distinct living crew members.');
  const crew = crewIds.map(id => crewOf(s, id));
  if (enabled && crew.some(c => !crewAreaById(s, c.areaPolicy?.shelterArea))) return reject('shelter_area', 'Assign a shelter area to every selected crew member first.');
  for (const c of crew) {
    if (!enabled && !c.areaPolicy || c.areaPolicy?.sheltering === enabled) continue;
    const previous = clone(c.areaPolicy), policy = c.areaPolicy;
    policy.sheltering = enabled; policy.phase = enabled ? 'requested' : 'inactive'; policy.reason = null;
    emitEvent(s, enabled ? 'crew.shelter.ordered' : 'crew.shelter.cancelled', { ...crewContext(c), area: policy.shelterArea, previous, next: clone(policy) });
  }
  return { ok: true };
}

export function shelterActiveHere(s, c) {
  return !!(c && c.health > 0 && c.site !== 'transit' && s.sites?.[c.site] && c.areaPolicy?.sheltering && crewAreaById(s, c.areaPolicy.shelterArea)?.site === c.site);
}

export function crewWorkAreaStatus(s, c, siteId, target) {
  const id = c?.areaPolicy?.workArea;
  if (id === undefined || id === null) return { allowed: true, area: null, reason: null };
  const area = crewAreaById(s, id), allowed = !!(area && area.site === siteId && area.cells.some(cell => sameCell(cell, target)));
  return { allowed, area: summary(area), reason: allowed ? null : 'outside_work_area' };
}

export function crewJobAreaStatus(s, c, job, existing = false) {
  if (shelterActiveHere(s, c) && !(existing && serviceKinds.has(job.kind))) return { allowed: false, area: summary(crewAreaById(s, c.areaPolicy.shelterArea)), reason: 'shelter_order' };
  if (serviceKinds.has(job.kind)) return { allowed: true, area: null, reason: null };
  return crewWorkAreaStatus(s, c, job.site, job);
}

export function crewHaulAreaStatus(s, c, siteId, destination) {
  if (shelterActiveHere(s, c)) return { allowed: false, area: summary(crewAreaById(s, c.areaPolicy.shelterArea)), reason: 'shelter_order' };
  return crewWorkAreaStatus(s, c, siteId, destination?.target ?? destination);
}

export function cancelCrewAreaPickup(s, c, destinationOverride = null) {
  const intent = c.intent;
  if (c.carry || c.airlockTraversal || c.rescue || !['haul', 'salvage'].includes(intent?.type)) return false;
  const dock = intent.type === 'salvage' ? s.sites?.[c.site]?.tiles.find(tile => tile.building === 'dock' && tile.hp > 0) : null;
  const destination = destinationOverride ?? (intent.type === 'haul' ? intent.destination : dock ? { kind: 'shuttle', target: position(dock) } : null);
  const status = crewHaulAreaStatus(s, c, c.site, destination);
  if (status.allowed) return false;
  c.intent = null;
  emitEvent(s, 'crew.area.pickup_released', { ...crewContext(c), source: endpoint(c.site, intent.target, intent.type === 'salvage' ? 'drop' : intent.source),
    destination: endpoint(c.site, destination?.target ?? destination, destination?.kind ?? (intent.type === 'salvage' ? 'shuttle' : null)), reason: status.reason, area: status.area?.id ?? null });
  return true;
}

export function releaseCrewAreaWork(s, c, job, release) {
  if (!job || c.carry || c.airlockTraversal || c.rescue) return false;
  const status = crewJobAreaStatus(s, c, job, true);
  if (status.allowed) return false;
  release(s, c, 'area_changed');
  emitEvent(s, 'crew.area.work_released', { ...crewContext(c), job: job.id, destination: endpoint(job.site, job, 'job'), reason: status.reason, area: status.area?.id ?? null });
  return true;
}

export function prepareCrewAreaWork(s, release) {
  for (const c of s.crew) if (c.job) releaseCrewAreaWork(s, c, s.jobs.find(job => job.id === c.job), release);
}

export function setCrewShelterPhase(s, c, phase, reason = null) {
  const policy = c.areaPolicy;
  if (!policy?.sheltering || policy.phase === phase && policy.reason === reason) return false;
  const ordinary = ['requested', 'moving', 'holding'].includes(phase) && reason === null;
  const blocked = phase === 'blocked' && ['no_safe_cells', 'no_route'].includes(reason);
  const deferred = phase === 'deferred' && ['away', 'transit', 'dead', 'airlock', 'fire', 'rescue', 'care', 'recovery', 'hygiene', 'medical', 'boarding', 'service_job'].includes(reason);
  if (!ordinary && !blocked && !deferred) return false;
  const previous = { phase: policy.phase, reason: policy.reason };
  policy.phase = phase; policy.reason = reason;
  const physical = c.site !== 'transit' && tileAt(s.sites?.[c.site], c);
  emitEvent(s, 'crew.shelter.state_changed', { ...crewContext(c), area: policy.shelterArea, position: physical ? position(c) : null,
    tile: physical ? tileEntityId(c.site, c.x, c.y, c.z) : null, previous, next: { phase, reason } });
  return true;
}
