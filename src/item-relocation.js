import { itemOwners, itemResource } from './item-lots.js';
import { planItemWithdrawal } from './item-holds.js';
import { setItemHold } from './item-hold-actions.js';
import { availableInventory, availableItemInventory } from './inventory-reservations.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { depotWithdrawalPermitted } from './depot-reserves.js';
import { extract, quantity, spill, syncResources, OUTPUT_CAPACITY } from './inventory.js';
import { crewPathToPosition, passablePosition } from './navigation.js';
import { tileAt, tileEntityId, positionOf, sameCell } from './spatial.js';
import { stairJobClaims } from './vertical.js';
import { utilityJobClaims } from './utility-links.js';
import { siteWorkAllowed, cancelMaterials } from './construction.js';
import { emitEvent, emitItemMovement } from './telemetry.js';

export const isItemRelocation = job => job?.kind === 'relocateItem';
export const itemRelocationGoals = (site, job) => isItemRelocation(job) && site?.id === job.site && passablePosition(site, positionOf(job)) ? [positionOf(job)] : [];
const targetOf = job => ({ site: job.site, ...positionOf(job) });
const actualOwners = (s, id) => itemOwners(s).flatMap(owner => (owner.inventory._items || []).filter(item => item.id === id).map(item => ({ ...owner, item })));
const sourceKind = slot => slot === 'machine.output' ? 'output' : slot;
const outputAccepts = (tile, resource) => !!tile?.machine && tile.hp > 0 && (resource === 'tools' ? tile.building === 'toolbench' : resource === 'keepsakes' && tile.building === 'artisan');
// Refunds may return to the old output only while it can still own this family.
export function relocationOutputInventory(tile, items) {
  if (!quantity(items)) return null;
  return (items._items || []).length === quantity(items) && (items._items || []).every(item => outputAccepts(tile, itemResource(item))) && quantity(tile?.machine?.output) + quantity(items) <= OUTPUT_CAPACITY ? tile.machine.output : null;
}
export function itemRelocationStatus(s, job) {
  if (!isItemRelocation(job)) return null;
  const owned = actualOwners(s, job.relocationItem), current = owned.length === 1 ? owned[0].location : null;
  const carrier = current?.slot === 'carry' ? s.crew.find(c => c.id === current.entity && c.delivery?.kind === 'job' && c.delivery.job === job.id)?.id || null : null;
  const stage = current?.entity === job.id && current.slot === 'materials' ? 'staged' : current?.entity === job.id && current.slot.startsWith('sources.') ? 'reserved' : carrier ? 'carried' : 'missing';
  const destinationValid = itemRelocationGoals(s.sites[job.site], job).length > 0;
  return { item: job.relocationItem, target: targetOf(job), stage, owner: stage === 'missing' ? null : { ...current }, carrier, destinationValid, blockedReason: destinationValid ? job.blockedReason : 'Item destination is blocked; clear the cell' };
}
export function orderItemRelocation(s, itemId, siteId, x, y, z = 0) {
  const reject = message => ({ ok: false, message });
  const site = s.sites[siteId], target = { x, y, z };
  if (typeof itemId !== 'string' || !/^item-[1-9]\d*$/.test(itemId) || !site || ![x,y,z].every(Number.isSafeInteger) || !passablePosition(site, target)) return reject('Choose a clear, installed destination cell for this item.');
  if (!siteWorkAllowed(s, siteId)) return reject('Resume local field work before moving this item.');
  if (s.jobs.some(job => job.site === siteId && (stairJobClaims(job, target, site) || utilityJobClaims(job, target, site) || sameCell(job, target) && ['build','remove','mine'].includes(job.kind)))) return reject('Finish or cancel structural work at this destination first.');
  const owners = actualOwners(s, itemId);
  if (owners.length !== 1) return reject('This item has no unique physical owner.');
  const { item, inventory, location } = owners[0], kind = sourceKind(location.slot), resource = itemResource(item);
  if (!resource || !['stock','drop','imports','output'].includes(kind)) return reject('Put down or release this item from its current work first.');
  const tile = site.tiles.find(t => tileEntityId(siteId,t.x,t.y,t.z) === location.entity);
  if (!tile || kind === 'stock' && tile.building !== 'stockpile' || kind === 'imports' && tile.building !== 'dock' || kind === 'output' && !outputAccepts(tile, resource)) return reject('Choose public stock at this same site.');
  if (sameCell(tile, target)) return reject('Choose a different cell for this item.');
  if (!depotWithdrawalAllowed(tile, kind, resource)) return reject(kind === 'drop' ? 'Release the source ground-pile pickup hold first.' : 'Release the source depot pickup hold first.');
  const request = planItemWithdrawal(availableItemInventory(s, siteId, positionOf(tile), kind, inventory), { [resource]: 1, _items: [{ id: itemId }] });
  if (!request) return reject('Release this item’s pickup hold or existing claim first.');
  if (!depotWithdrawalPermitted(tile, kind, request, inventory) || availableInventory(s, siteId, positionOf(tile), kind, resource) < 1) return reject('Retain the source depot minimum before moving this item.');
  if (!s.crew.some(c => c.site === siteId && c.health > 0 && crewPathToPosition(s,site,c,[positionOf(tile)]) !== null && crewPathToPosition(s,site,{...c,...positionOf(tile)},[target]) !== null)) return reject('No local crew route connects this item to that cell.');
  const parcel = extract(inventory, request);
  if (!parcel) return reject('This item is no longer available.');
  if (kind === 'drop' && !quantity(tile.drop)) tile.drop = null;
  const job = { id: `job-${s.nextId++}`, site: siteId, x, y, z, kind: 'relocateItem', relocationItem: itemId, building: null, cost: { [resource]: 1 }, sources: [{ ...positionOf(tile), kind, items: parcel }], materials: {}, work: 2, remaining: 2, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  s.jobs.push(job); syncResources(s);
  const from = { ...location }, to = { entity: job.id, slot: 'sources.0' };
  emitItemMovement(s, parcel, null, from, to);
  emitEvent(s, 'item.relocation.ordered', { entity: itemId, item: itemId, job: job.id, from, to, target: targetOf(job) });
  emitEvent(s, 'job.created', { entity: job.id, kind: job.kind, target: tileEntityId(siteId,x,y,z), building: null, cost: job.cost });
  return { ok: true, job };
}
export function completeItemRelocation(s, crew, job) {
  const status = itemRelocationStatus(s, job);
  if (!status?.destinationValid || status.stage !== 'staged' || !sameCell(crew, job) || crew.site !== job.site || quantity(job.materials) !== 1) return { ok: false, message: status?.blockedReason || 'Waiting for the exact item at its destination' };
  const held = setItemHold(s, job.relocationItem, true); if (!held.ok) return held;
  const cargo = job.materials, from = status.owner, to = { entity: tileEntityId(job.site,job.x,job.y,job.z), slot: 'drop' };
  spill(tileAt(s.sites[job.site], positionOf(job)), cargo); job.materials = {};
  emitItemMovement(s, cargo, crew.id, from, to);
  emitEvent(s, 'item.relocation.completed', { entity: job.relocationItem, item: job.relocationItem, job: job.id, actor: crew.id, from, to, target: targetOf(job) });
  syncResources(s); return { ok: true };
}
export function relocationCancelled(s, job, automatic) {
  const from = itemRelocationStatus(s, job)?.owner;
  cancelMaterials(s, job);
  const owners = actualOwners(s, job.relocationItem), to = owners.length === 1 ? { ...owners[0].location } : null;
  emitEvent(s, 'item.relocation.cancelled', { entity: job.relocationItem, item: job.relocationItem, job: job.id, automatic, from, to, target: targetOf(job) });
}
