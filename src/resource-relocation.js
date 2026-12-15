import { RESOURCES, RECIPES } from './data.js';
import { CROPS, MEAL_RECIPES } from './food-data.js';
import { TOOL_RECIPES } from './tool-data.js';
import { SANITARY_CAPACITY } from './sanitation.js';
import { buffer } from './industry.js';
import { availableInventory } from './inventory-reservations.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { depotWithdrawalPermitted } from './depot-reserves.js';
import { setPileHold } from './storage.js';
import { extract, quantity, spill, syncResources, OUTPUT_CAPACITY } from './inventory.js';
import { crewPathToPosition, passablePosition } from './navigation.js';
import { tileAt, tileEntityId, positionOf, sameCell } from './spatial.js';
import { stairJobClaims } from './vertical.js';
import { utilityJobClaims } from './utility-links.js';
import { siteWorkAllowed, cancelMaterials } from './construction.js';
import { emitEvent, emitInventoryMovement } from './telemetry.js';

export const RESOURCE_MOVE_RESOURCES = RESOURCES.filter(resource => !['tools', 'keepsakes'].includes(resource));
export const isResourceRelocation = job => job?.kind === 'relocateResource';
export const resourceRelocationGoals = (site, job) => isResourceRelocation(job) && site?.id === job.site && passablePosition(site, positionOf(job)) ? [positionOf(job)] : [];
const targetOf = job => ({ site: job.site, ...positionOf(job) });
const kinds = ['stock', 'drop', 'imports', 'output'];
const labels = { stock: 'Depot stock', drop: 'Ground pile', imports: 'Dock imports', output: 'Producer output' };

// A changed recipe does not invalidate an older output of the same producer.
function outputFamily(tile, resource) {
  if (tile?.building === 'sanitary') return resource === 'waste';
  const registry = tile?.building === 'farm' ? CROPS : tile?.building === 'galley' ? MEAL_RECIPES : tile?.building === 'toolbench' ? TOOL_RECIPES : {};
  return [RECIPES[tile?.building], ...Object.values(registry)].some(recipe => (recipe?.output?.[resource] || 0) > 0);
}
export function resourceRelocationOutputInventory(tile, items) {
  if (!tile || !(tile.hp > 0) || !quantity(items)) return null;
  const inventory = buffer(tile, 'output'), capacity = tile.building === 'sanitary' ? SANITARY_CAPACITY : OUTPUT_CAPACITY;
  return inventory && Object.keys(items).filter(key => RESOURCES.includes(key)).every(resource => RESOURCE_MOVE_RESOURCES.includes(resource) && outputFamily(tile, resource)) && quantity(inventory) + quantity(items) <= capacity + 1e-9 ? inventory : null;
}
export function resourceRelocationSources(s, siteId, x, y, z = 0) {
  const tile = tileAt(s.sites[siteId], { x, y, z });
  if (!tile) return [];
  return kinds.flatMap(kind => {
    const inventory = buffer(tile, kind);
    if (!inventory && !(kind === 'drop' && tile.pileHolds?.length)) return [];
    const resources = RESOURCE_MOVE_RESOURCES.map(resource => ({ resource, stored: inventory?.[resource] || 0, available: availableInventory(s, siteId, positionOf(tile), kind, resource), held: !depotWithdrawalAllowed(tile, kind, resource) })).filter(row => row.stored > 0 || row.held);
    return resources.length ? [{ kind, label: labels[kind], resources }] : [];
  });
}
export function resourceRelocationStatus(s, job) {
  if (!isResourceRelocation(job)) return null;
  const resource = job.relocationResource;
  const sources = job.sources.map((source, index) => ({ index, ...positionOf(source), kind: source.kind, amount: source.items?.[resource] || 0 }));
  const carriers = s.crew.filter(c => c.delivery?.kind === 'job' && c.delivery.job === job.id).map(c => ({ crew: c.id, amount: c.carry?.[resource] || 0 }));
  const destinationValid = resourceRelocationGoals(s.sites[job.site], job).length > 0;
  return { resource, requested: job.cost[resource], reserved: sources.reduce((n, source) => n + source.amount, 0), carried: carriers.reduce((n, carrier) => n + carrier.amount, 0), staged: job.materials[resource] || 0, lost: resource === 'food' ? job.missingFood : 0, target: targetOf(job), sources, carriers, destinationValid, blockedReason: destinationValid ? job.blockedReason : 'Resource destination is blocked; clear the cell' };
}
export function orderResourceRelocation(s, siteId, source, resource, amount, x, y, z = 0) {
  const reject = message => ({ ok: false, message }), site = s.sites[siteId], target = { x, y, z };
  if (!site || !source || typeof source !== 'object' || '_ore' in source || !kinds.includes(source.kind) || ![source.x, source.y, source.z ?? 0, x, y, z].every(Number.isSafeInteger) || !RESOURCE_MOVE_RESOURCES.includes(resource) || !Number.isFinite(amount) || amount <= 0 || !passablePosition(site, target)) return reject('Choose public supplies, a positive quantity and a clear installed destination cell.');
  const tile = tileAt(site, { x: source.x, y: source.y, z: source.z ?? 0 }), inventory = buffer(tile, source.kind);
  if (!tile || !inventory || sameCell(tile, target)) return reject('Choose an actual public source and a different destination at this site.');
  if (!siteWorkAllowed(s, siteId)) return reject('Resume local field work before moving these supplies.');
  if (s.jobs.some(job => job.site === siteId && (stairJobClaims(job, target, site) || utilityJobClaims(job, target, site) || sameCell(job, target) && ['build', 'remove', 'mine'].includes(job.kind)))) return reject('Finish or cancel structural work at this destination first.');
  if (!depotWithdrawalAllowed(tile, source.kind, resource)) return reject(source.kind === 'drop' ? 'Release the source ground-pile pickup hold first.' : 'Release the source depot pickup hold first.');
  if (amount > availableInventory(s, siteId, positionOf(tile), source.kind, resource)) return reject('This quantity is held, claimed or no longer available.');
  if (!depotWithdrawalPermitted(tile, source.kind, { [resource]: amount }, inventory)) return reject('This quantity is retained by the source depot minimum.');
  if (!s.crew.some(c => c.site === siteId && c.health > 0 && crewPathToPosition(s, site, c, [positionOf(tile)]) !== null && crewPathToPosition(s, site, { ...c, ...positionOf(tile) }, [target]) !== null)) return reject('No local crew route connects these supplies to that cell.');
  const parcel = extract(inventory, { [resource]: amount });
  if (!parcel) return reject('These supplies are no longer available.');
  if (source.kind === 'drop' && !quantity(tile.drop)) tile.drop = null;
  const job = { id: `job-${s.nextId++}`, site: siteId, x, y, z, kind: 'relocateResource', relocationResource: resource, building: null, cost: { [resource]: amount }, sources: [{ ...positionOf(tile), kind: source.kind, items: parcel }], materials: {}, work: 2, remaining: 2, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  s.jobs.push(job); syncResources(s);
  const from = { entity: tileEntityId(siteId, tile.x, tile.y, tile.z), slot: source.kind === 'output' ? tile.building === 'sanitary' ? 'sanitary.output' : 'machine.output' : source.kind }, to = { entity: job.id, slot: 'sources.0' };
  emitInventoryMovement(s, parcel, null, from, to);
  emitEvent(s, 'resource.relocation.ordered', { entity: job.id, job: job.id, resource, requested: amount, cargo: parcel, from, to, target: targetOf(job) });
  emitEvent(s, 'job.created', { entity: job.id, kind: job.kind, target: tileEntityId(siteId, x, y, z), building: null, cost: job.cost });
  return { ok: true, job };
}
export function completeResourceRelocation(s, crew, job) {
  const status = resourceRelocationStatus(s, job), surviving = status && status.requested - status.lost;
  if (!status?.destinationValid || surviving <= 0 || status.reserved !== 0 || status.carried !== 0 || status.staged <= 0 || Math.abs(status.staged - surviving) > 1e-8 || !sameCell(crew, job) || crew.site !== job.site) return { ok: false, message: status?.blockedReason || 'Waiting for surviving supplies at their destination' };
  const held = setPileHold(s, job.site, job.x, job.y, job.relocationResource, true, job.z); if (!held.ok) return held;
  const cargo = job.materials, from = { entity: job.id, slot: 'materials' }, to = { entity: tileEntityId(job.site, job.x, job.y, job.z), slot: 'drop' };
  spill(tileAt(s.sites[job.site], positionOf(job)), cargo); job.materials = {};
  emitInventoryMovement(s, cargo, crew.id, from, to);
  emitEvent(s, 'resource.relocation.completed', { entity: job.id, job: job.id, actor: crew.id, resource: status.resource, requested: status.requested, delivered: status.staged, lost: status.lost, cargo, from, to, target: targetOf(job) });
  syncResources(s); return { ok: true };
}
export function resourceRelocationCancelled(s, job, automatic) {
  const status = resourceRelocationStatus(s, job);
  cancelMaterials(s, job);
  emitEvent(s, 'resource.relocation.cancelled', { entity: job.id, job: job.id, automatic, resource: status.resource, requested: status.requested, lost: status.lost, reserved: status.reserved, carried: status.carried, staged: status.staged, target: targetOf(job), reason: status.lost > 0 && status.reserved + status.carried + status.staged === 0 ? 'all_food_spoiled' : 'cancelled' });
}
