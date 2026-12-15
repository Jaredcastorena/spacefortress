import { isResourceRelocation, resourceRelocationGoals, resourceRelocationOutputInventory } from './resource-relocation.js';
import { isItemRelocation, itemRelocationGoals, relocationOutputInventory } from './item-relocation.js';
import { constructionOutputInventory, constructionOutputAvailable, constructionOutputReturnInventory } from './construction-output.js';
import { fitAmount } from './item-lots.js';
import { crewPathToPosition } from './navigation.js';
import { tileAt, sameCell, horizontalNeighbors, tileEntityId } from './spatial.js';
import { shipmentPosition } from './shipment-locations.js';
import { advanceCrewRoutePositions as advanceCrewRoute } from './crew-traversal.js';
import { RESOURCES } from './data.js';
import { planFoodSelection } from './food-lots.js';
import { CARRY_CAPACITY, add, addCounts, extract, resourceEntries, contains, quantity, spill, syncResources } from './inventory.js';
import { availableInventory, availableItemInventory, outgoingWithdrawalInventory } from './inventory-reservations.js';
import { depotWithdrawalBudget, depotWithdrawalPermitted, allocateFoodWithdrawal } from './depot-reserves.js';
import { planItemWithdrawal } from './item-holds.js';
import { shuttleLocation } from './outposts.js';
import { emitEvent, emitItemMovement, emitInventoryMovement } from './telemetry.js';
import { jobSupplyAssistanceEnabled, jobSupplyStatus } from './job-supply.js';
import { availableForWork, workReadiness } from './crew.js';
import { crewHaulAreaStatus } from './crew-areas.js';
import { boardingDeparture } from './preflight.js';
import { returnCrewIds } from './expedition.js';

const workCells = (j, site) => isResourceRelocation(j) ? resourceRelocationGoals(site, j) : isItemRelocation(j) ? itemRelocationGoals(site, j) : horizontalNeighbors(shipmentPosition(j));
export const materialsReady = j => isResourceRelocation(j) ? (j.cost[j.relocationResource] - (j.relocationResource === 'food' ? j.missingFood : 0) > 0 && j.sources.every(source => !quantity(source.items)) && (j.materials[j.relocationResource] || 0) > 0 && Math.abs((j.materials[j.relocationResource] || 0) - j.cost[j.relocationResource] + (j.relocationResource === 'food' ? j.missingFood : 0)) < 1e-8) : contains(j.materials, j.cost) && (!j.foodKinds || !!planFoodSelection(j.materials, j.cost.food || 0, { rawOnly: true, foodKinds: j.foodKinds }));
const sourceInventory = (t, kind) => kind === 'stock' ? t.building === 'stockpile' ? t.stock : null : kind === 'imports' ? t.building === 'dock' ? t.imports : null : kind === 'drop' ? t.drop : kind === 'output' ? constructionOutputInventory(t) : null;
// Work authority follows living people at the site, independently of which map
// is viewed or whether the shuttle is still visiting a resident's home.
export function siteWorkAllowed(s, siteId) {
  if (!s.sites[siteId]) return false;
  if (siteId === 'surface') return true;
  const locals = s.crew.filter(c => c.site === siteId && c.health > 0);
  if (s.outposts?.[siteId]?.established && locals.some(c => s.outposts[siteId].residents.includes(c.id))) return true;
  const mission = s.mission;
  return !!mission && mission.site === siteId && mission.phase === 'working' &&
    locals.some(c => mission.crew.includes(c.id) || mission.returnCrew?.includes(c.id));
}
export function constructionSupplyLocations(s, siteId = 'surface') {
  const site = s.sites[siteId]; if (!site) return [];
  // Depots remain preferred. Landed imports precede loose piles, so a local
  // bootstrap can build storage without ever consulting another site's stock.
  // Unrestricted producer output is the last physical payment source.
  return ['stock', 'imports', 'drop', 'output'].flatMap(kind => site.tiles.filter(t => quantity(sourceInventory(t, kind)) && (kind !== 'output' || constructionOutputAvailable(s, siteId, t))).map(t => ({ t, kind })));
}
function reservedFoodAllocation(s, siteId, sources, required) {
  if (!required || !sources.some(({ t, kind }) => kind === 'stock' && t.building === 'stockpile' && t.storage?.withdrawalReserves?.food > 0)) return null;
  return allocateFoodWithdrawal(sources.map(({ t, kind }) => ({
    capacity: depotWithdrawalBudget(t, kind, 'food', sourceInventory(t, kind), outgoingWithdrawalInventory(s, siteId, shipmentPosition(t), kind, 'food')),
    available: Object.fromEntries(Object.entries(required).map(([foodKind, needed]) => [foodKind,
      availableInventory(s, siteId, shipmentPosition(t), kind, 'food', null, { rawOnly: true, foodKinds: { [foodKind]: needed } })])),
  })), required);
}
export function constructionResources(s, siteId = 'surface', selector = false) {
  const total = Object.fromEntries(RESOURCES.map(r => [r, 0]));
  const kinds = selector?.foodKinds && Object.fromEntries(Object.keys(selector.foodKinds).map(kind => [kind, 0]));
  const sources = constructionSupplyLocations(s, siteId), foodAllocation = reservedFoodAllocation(s, siteId, sources, selector?.foodKinds);
  for (const { t, kind } of sources) for (const r of RESOURCES) {
    if (r === 'food' && kinds) {
      if (foodAllocation) continue;
      let budget = depotWithdrawalBudget(t, kind, r, sourceInventory(t, kind), outgoingWithdrawalInventory(s, siteId, shipmentPosition(t), kind, r));
      for (const foodKind of Object.keys(kinds)) {
        const requested = Math.max(0, selector.foodKinds[foodKind] - kinds[foodKind]);
        const picked = Math.min(budget, requested, availableInventory(s, siteId, { x: t.x, y: t.y, z: t.z === undefined ? 0 : t.z }, kind, r, null, { rawOnly: true, foodKinds: { [foodKind]: requested } }));
        kinds[foodKind] += picked; budget -= picked;
      }
    } else total[r] += availableInventory(s, siteId, { x: t.x, y: t.y, z: t.z === undefined ? 0 : t.z }, kind, r, null, r === 'food' ? selector : false);
  }
  if (kinds) total.food = foodAllocation ? foodAllocation.total : Object.entries(kinds).reduce((sum, [kind, n]) => sum + Math.min(n, selector.foodKinds[kind]), 0);
  return total;
}
// This is the same source-route filter used by native construction/freight
// reservations. It observes routes without reserving goods or moving workers.
export function reachableConstructionSupplyLocations(s, siteId, x, y, z = 0) {
  const site = s.sites[siteId];
  if (!site || !Number.isInteger(x) || !Number.isInteger(y) || !tileAt(site, { x, y, z })) return [];
  const goals = workCells({ x, y, z });
  return constructionSupplyLocations(s, siteId).filter(({ t }) => crewPathToPosition(s, site, shipmentPosition(t), [shipmentPosition(t)]) !== null && crewPathToPosition(s, site, shipmentPosition(t), goals) !== null);
}
function planConstructionSources(s, siteId, x, y, cost, selector = false, z = 0, sources = null, sourcePredicate = null) {
  if (!quantity(cost)) return [];
  const site = s.sites[siteId];
  if (!site || !Number.isInteger(x) || !Number.isInteger(y) || !tileAt(site,{x,y,z})) return null;
  if (selector?.foodKinds && Math.abs(Object.values(selector.foodKinds).reduce((sum, n) => sum + n, 0) - (cost.food || 0)) > 1e-9) return null;
  sources ??= reachableConstructionSupplyLocations(s, siteId, x, y, z);
  sources = sources.filter(({ t, kind }) => kind !== 'output' || constructionOutputAvailable(s, siteId, t));
  if(sourcePredicate)sources=sources.filter(({t,kind})=>sourcePredicate(t,kind,sourceInventory(t,kind)));
  const remaining = { ...cost }, remainingKinds = selector?.foodKinds && { ...selector.foodKinds }, planned = [];
  const foodAllocation = reservedFoodAllocation(s, siteId, sources, selector?.foodKinds);
  if (foodAllocation && !foodAllocation.complete) return null;
  // Preflight every source before extracting anything, including exact diets.
  for (const [index, { t, kind }] of sources.entries()) {
    const items = {}, selectedKinds = foodAllocation ? foodAllocation.allocations[index] : {};
    const source = sourceInventory(t, kind);
    const claims = Object.fromEntries(resourceEntries(remaining).map(([resource]) => [resource, outgoingWithdrawalInventory(s, siteId, shipmentPosition(t), kind, resource)]));
    let foodBudget = depotWithdrawalBudget(t, kind, 'food', source, claims.food || 0);
    for (const [r, amount] of resourceEntries(remaining)) {
      let n;
      if (r === 'food' && foodAllocation) n = foodAllocation.quantities[index];
      else if (r === 'food' && remainingKinds) {
        for (const [foodKind, needed] of Object.entries(remainingKinds)) {
          const picked = Math.min(foodBudget, availableInventory(s, siteId, { x: t.x, y: t.y, z: t.z === undefined ? 0 : t.z }, kind, r, null, { rawOnly: true, foodKinds: { [foodKind]: needed } }));
          if (picked > 0) { selectedKinds[foodKind] = picked; remainingKinds[foodKind] -= picked; foodBudget -= picked; }
        }
        n = Object.values(selectedKinds).reduce((sum, n) => sum + n, 0);
      } else n = Math.min(amount, availableInventory(s, siteId, { x: t.x, y: t.y, z: t.z === undefined ? 0 : t.z }, kind, r, null, r === 'food' ? selector : false));
      if (n > 0) { items[r] = n; remaining[r] -= n; }
    }
    if (quantity(items)) {
      if (!depotWithdrawalPermitted(t, kind, items, source, claims)) return null;
      const selected = planItemWithdrawal(availableItemInventory(s, siteId, shipmentPosition(t), kind, sourceInventory(t, kind)), items);
      if (!selected) return null;
      planned.push({ t, kind, items: selected, selector: remainingKinds ? { rawOnly: true, foodKinds: selectedKinds } : selector });
    }
  }
  if (foodAllocation) remaining.food = 0; // Every kind's residual demand was satisfied before planning payments.
  if (resourceEntries(remaining).some(([, n]) => n > 0)) return null;
  if (planned.some(({ t, kind, items, selector: selected }) => {
    const inventory = sourceInventory(t, kind), request = planItemWithdrawal(inventory, items);
    return !request || !extract({ ...inventory }, request, selected);
  })) return null;
  return planned;
}
// Detached availability and exact native admission, with no source extraction.
export function constructionSupplyPreview(s, siteId, x, y, cost, z = 0) {
  const sources=reachableConstructionSupplyLocations(s,siteId,x,y,z);
  const available=Object.fromEntries(Object.keys(cost).map(resource=>[resource,0]));
  for(const {t,kind} of sources)for(const resource of Object.keys(available))available[resource]+=availableInventory(s,siteId,shipmentPosition(t),kind,resource);
  return {available,ready:planConstructionSources(s,siteId,x,y,cost,false,z,sources)!==null};
}
export function reserveConstruction(s, siteId, x, y, cost, pathTo, selector = false, z = 0, sourcePredicate = null) {
  if (!quantity(cost)) return [];
  const planned=planConstructionSources(s,siteId,x,y,cost,selector,z,null,sourcePredicate);
  if(!planned)return null;
  const reserved = [];
  for (const { t, kind, items, selector: sourceSelector } of planned) {
    const shipment = extract(sourceInventory(t, kind), items, sourceSelector);
    reserved.push({ ...shipmentPosition(t), kind, items: shipment });
    if (kind === 'drop' && !quantity(t.drop)) t.drop = null;
  }
  syncResources(s); return reserved;
}
export function materialSource(j, c, site, pathTo) {
  if (!site || site.id !== j.site || c.site !== j.site) return null;
  return j.sources.find(source => quantity(source.items) && pathTo(site,c,[shipmentPosition(source)]) !== null && pathTo(site,(isItemRelocation(j)||isResourceRelocation(j))?{...c,...shipmentPosition(source)}:shipmentPosition(source),workCells(j, site)) !== null);
}
export function materialRoute(j, c, site, pathTo) {
  if (!site || site.id !== j.site || c.site !== j.site) return null;
  if (materialsReady(j)) return pathTo(site,c,workCells(j, site));
  const source=materialSource(j,c,site,pathTo);
  return source ? pathTo(site,c,[shipmentPosition(source)]) : null;
}
export function materialObstruction(j) {
  if (j.missingFood > 0 && !isResourceRelocation(j)) return 'Food spoiled; waiting for replacement food';
  return j.sources.some(source => quantity(source.items)) ? 'Reserved supplies are beyond a blocked route' : 'Waiting for materials in transit';
}
function supplyHelperReady(s, c, site) {
  return !!(jobSupplyAssistanceEnabled(s) && c && s.crew.includes(c) && site && s.sites[c.site] === site &&
    site.id === c.site && siteWorkAllowed(s, site.id) && c.labors?.hauling && availableForWork(c, s) &&
    !c.airlockTraversal && !boardingDeparture(s, c) &&
    !(s.mission?.phase === 'boarding' && returnCrewIds(s).includes(c.id)));
}
// Use the same packing order, load capacity and whole-item rule for both
// planning and physical extraction. Planning never touches item metadata.
function materialLoad(inventory) {
  const items = {};
  let room = CARRY_CAPACITY;
  for (const [r,n] of resourceEntries(inventory)) {
    if (room <= 0) break;
    const amount = fitAmount(r,n,room);
    if (amount > 0) { items[r] = amount; room -= amount; }
  }
  return items;
}

// A walking helper has no claim on cargo. When a loader can collect the
// last load on this very pass, let them take it straight to their workplace.
// A distant, busy, blocked or already processed loader never holds up a helper.
function loaderAtPickup(s, helper, site, j, source) {
  if (s.jobSupplyScope !== 'shuttle' || !j.worker) return false;
  const index = s.crew.findIndex(c => c.id === j.worker);
  if (index <= s.crew.indexOf(helper)) return false;
  const loader = s.crew[index];
  if (loader.job !== j.id || loader.site !== site.id || !loader.labors?.hauling ||
      !sameCell(shipmentPosition(loader), shipmentPosition(source)) ||
      loader.airlockTraversal || boardingDeparture(s, loader) ||
      workReadiness(loader, s).blockers.some(reason => reason !== 'assigned_job') ||
      !crewHaulAreaStatus(s, loader, site.id, { kind: 'job', target: shipmentPosition(j) }).allowed ||
      tileAt(site, shipmentPosition(j))?.fire) return false;
  return materialSource(j, loader, site, (current, from, goals) => crewPathToPosition(s, current, from, goals)) === source;
}

function loadRemains(source, earlierLoads) {
  if (!earlierLoads) return true;
  const left = Object.fromEntries(resourceEntries(source.items));
  for (let i=0; i<earlierLoads; i++) {
    const load = materialLoad(left);
    if (!quantity(load)) return false;
    for (const [r,n] of Object.entries(load)) left[r] -= n;
  }
  return quantity(materialLoad(left)) > 0;
}

function supplyRoute(s, c, site, j, sourceIndex, approaches) {
  const source = j.sources[sourceIndex], pickup = source && shipmentPosition(source), goals = workCells(j, site);
  if (!source || !quantity(source.items) || !crewHaulAreaStatus(s, c, site.id, { kind: 'job', target: shipmentPosition(j) }).allowed) return null;
  const walking = sameCell(shipmentPosition(c), pickup) ? 0 : approaches?.get(source) ?? 0;
  if (!loadRemains(source, walking + Number(loaderAtPickup(s, c, site, j, source)))) return null;
  const path = crewPathToPosition(s, site, c, [pickup]), deliveryPath = crewPathToPosition(s, site, { ...c, ...pickup }, goals);
  if (path === null || deliveryPath === null) return null;
  return { jobId: j.id, sourceIndex, pickup, delivery: { kind: 'job', job: j.id, target: shipmentPosition(j) }, goals,
    path, deliveryPath, priority: j.priority, distance: path.length + deliveryPath.length };
}
/** No saved promise: every empty-handed approach is planned again next tick. */
export function jobSupplyCandidate(s, c, site, approaches) {
  if (!supplyHelperReady(s, c, site)) return null;
  const candidates = [];
  for (let jobIndex = 0; jobIndex < s.jobs.length; jobIndex++) {
    const j = s.jobs[jobIndex];
    if (j.site !== site.id || !jobSupplyStatus(s, j).eligible || materialsReady(j)) continue;
    for (let sourceIndex = 0; sourceIndex < j.sources.length; sourceIndex++) {
      const candidate = supplyRoute(s, c, site, j, sourceIndex, approaches);
      if (candidate) candidates.push({ ...candidate, jobIndex });
    }
  }
  candidates.sort((a, b) => b.priority - a.priority || a.jobIndex - b.jobIndex || a.distance - b.distance || a.sourceIndex - b.sourceIndex);
  return candidates.length ? structuredClone(candidates[0]) : null;
}
export function assistJobSupplies(s, c, site, candidate, approaches) {
  if (!candidate || !supplyHelperReady(s, c, site)) return false;
  const j = s.jobs.find(job => job.id === candidate.jobId && job.site === site.id);
  if (!j || !jobSupplyStatus(s, j).eligible || materialsReady(j)) return false;
  const route = supplyRoute(s, c, site, j, candidate.sourceIndex, approaches);
  if (!route || !sameCell(route.pickup, candidate.pickup)) return false;
  c.activity = 'Collecting paid job supplies';
  if (route.path.length) {
    const movement = advanceCrewRoute(s, c, site, [route.pickup]);
    if (approaches && movement.status !== 'blocked') {
      const source = j.sources[candidate.sourceIndex];
      const walking = (approaches.get(source) ?? 0) + 1;
      approaches.set(source,walking);
      emitEvent(s,'job.supply.approach',{entity:j.id,job:j.id,actor:c.id,site:`site:${site.id}`,
        sourceIndex:candidate.sourceIndex,walking,remaining:quantity(source.items),movement:movement.status});
    }
    return true;
  }
  return pickupMaterials(s, c, j, site, j.sources[candidate.sourceIndex]);
}
// Material collection is part of a builder's/repairer's duty, even with general hauling disabled.
export function fetchMaterials(s, c, j, site, pathTo) {
  const source = materialSource(j, c, site, (current, from, goals) => crewPathToPosition(s, current, from, goals));
  if (!source) { j.blockedReason = materialObstruction(j); c.activity = j.blockedReason; j.worker = null; c.job = null; return; }
  j.blockedReason = null; c.activity = isResourceRelocation(j) ? 'Collecting selected supplies' : isItemRelocation(j) ? 'Collecting selected item' : j.kind === 'trade' ? 'Collecting merchant payment' : j.kind === 'feed' ? 'Collecting a patient ration' : j.kind === 'treat' ? 'Collecting medicine' : j.kind === 'loadShuttle' ? 'Collecting shuttle supplies' : ['loadCargo', 'unloadCargo'].includes(j.kind) ? 'Collecting freight shipment' : 'Collecting construction supplies';
  const path = crewPathToPosition(s, site, c, [shipmentPosition(source)]);
  if (path.length) { advanceCrewRoute(s, c, site, [path.at(-1)]); return; }
  pickupMaterials(s, c, j, site, source);
}
function pickupMaterials(s, c, j, site, source) {
  if (c.carry || !source || !quantity(source.items) || !sameCell(shipmentPosition(c), shipmentPosition(source))) return false;
  const items = materialLoad(source.items);
  if (!quantity(items)) return false;
  const sourceIndex = j.sources.indexOf(source);
  const cargo = extract(source.items, items); if (!quantity(cargo)) return false;
  c.carry = cargo; c.delivery = { kind: 'job', target: shipmentPosition(j), job: j.id };
  if (isResourceRelocation(j)) {
    const from = { entity: j.id, slot: `sources.${sourceIndex}` }, to = { entity: c.id, slot: 'carry' };
    emitInventoryMovement(s, c.carry, c.id, from, to);
    emitEvent(s, 'resource.relocation.picked_up', { entity: j.id, job: j.id, actor: c.id, resource: j.relocationResource, amount: c.carry[j.relocationResource], cargo: c.carry, from, to, target: { site: j.site, ...shipmentPosition(j) } });
  }
  if (!isResourceRelocation(j) && !isItemRelocation(j)) {
    const from = { entity: j.id, slot: `sources.${sourceIndex}` }, to = { entity: c.id, slot: 'carry' };
    emitInventoryMovement(s, cargo, c.id, from, to);
    emitEvent(s, 'job.supply.picked_up', { entity: j.id, job: j.id, actor: c.id, site: `site:${site.id}`, sourceIndex,
      role: j.worker === c.id ? 'assigned' : 'helper', sourceRemaining: quantity(source.items),
      cargo: structuredClone(cargo), from, to });
  }
  if ((isItemRelocation(j) || ['loadCargo', 'unloadCargo'].includes(j.kind)) && quantity(c.carry)) {
    const from = { entity: j.id, slot: `sources.${sourceIndex}` }, to = { entity: c.id, slot: 'carry' };
    if (isItemRelocation(j)) emitItemMovement(s, c.carry, c.id, from, to);
    emitEvent(s, isItemRelocation(j) ? 'item.relocation.picked_up' : 'freight.picked_up', { entity: j.id, job: j.id, actor: c.id, site: `site:${site.id}`,
      ...(isItemRelocation(j) ? { item: j.relocationItem, target: { site: j.site, ...shipmentPosition(j) } } : {}), cargo: c.carry, from, to, reason: 'source_collected' });
  }
  return true;
}
export function deliverMaterials(s, c, site, pathTo) {
  const j = s.jobs.find(j => j.id === c.delivery?.job && j.site === c.site);
  if (!j) { c.delivery = null; return false; }
  if (!site || site.id !== c.site) return false;
  const path = crewPathToPosition(s, site, c, workCells(j, site));
  const purpose = isResourceRelocation(j) ? 'Resource relocation' : isItemRelocation(j) ? 'Item relocation' : j.kind === 'trade' ? 'Trade' : ['treat', 'animalTreat', 'feed'].includes(j.kind) ? 'Medical' : ['loadShuttle', 'loadCargo', 'unloadCargo'].includes(j.kind) ? 'Shuttle' : 'Construction';
  c.activity = path === null ? `${purpose} delivery route blocked; holding supplies` : `Delivering ${purpose.toLowerCase()} supplies`;
  if (path === null) { if (c.job === j.id) j.blockedReason = `${purpose} delivery route blocked`; return true; }
  if (path.length) { advanceCrewRoute(s, c, site, [path.at(-1)]); return true; }
  const cargo = c.carry;
  add(j.materials, cargo); c.carry = null; c.delivery = null; j.blockedReason = null;
  if (isResourceRelocation(j)) {
    const from = { entity: c.id, slot: 'carry' }, to = { entity: j.id, slot: 'materials' };
    emitInventoryMovement(s, cargo, c.id, from, to);
    emitEvent(s, 'resource.relocation.staged', { entity: j.id, job: j.id, actor: c.id, resource: j.relocationResource, amount: cargo[j.relocationResource], cargo, from, to, target: { site: j.site, ...shipmentPosition(j) } });
  }
  if (!isResourceRelocation(j) && !isItemRelocation(j)) {
    const from = { entity: c.id, slot: 'carry' }, to = { entity: j.id, slot: 'materials' };
    emitInventoryMovement(s, cargo, c.id, from, to);
    emitEvent(s, 'job.supply.staged', { entity: j.id, job: j.id, actor: c.id, site: `site:${site.id}`, cargo: structuredClone(cargo), from, to });
  }
  if ((isItemRelocation(j) || ['loadCargo', 'unloadCargo'].includes(j.kind)) && quantity(cargo)) {
    const from = { entity: c.id, slot: 'carry' }, to = { entity: j.id, slot: 'materials' };
    if (isItemRelocation(j)) emitItemMovement(s, cargo, c.id, from, to);
    emitEvent(s, isItemRelocation(j) ? 'item.relocation.staged' : 'freight.delivered', { entity: j.id, job: j.id, actor: c.id, site: `site:${site.id}`,
      ...(isItemRelocation(j) ? { item: j.relocationItem, target: { site: j.site, ...shipmentPosition(j) } } : {}), cargo, from, to, reason: 'materials_staged' });
  }
  return true;
}
export function cancelMaterials(s, j) {
  const site = s.sites[j.site];
  const open = t => t && !['void', 'rock'].includes(t.terrain) && t.building !== 'wall';
  const target = tileAt(site, shipmentPosition(j));
  const staging = open(target) ? target : horizontalNeighbors(shipmentPosition(j)).map(p => tileAt(site, p)).find(open) || target;
  for (const [index, source] of j.sources.entries()) {
    const items = source.items; source.items = {};
    const tile = tileAt(site, source);
    const ordinaryOutput = source.kind === 'output' && !isResourceRelocation(j) && !isItemRelocation(j);
    const inventory = source.kind === 'freight' ? shuttleLocation(s) === j.site ? s.shuttle.freight : null : source.kind === 'output' && isResourceRelocation(j) ? resourceRelocationOutputInventory(tile, items) : source.kind === 'output' && isItemRelocation(j) ? relocationOutputInventory(tile, items) : ordinaryOutput ? constructionOutputReturnInventory(tile, items) : tile && sourceInventory(tile, source.kind);
    const returnedTile = open(tile) ? tile : staging;
    if (inventory) add(inventory, items);
    else spill(returnedTile, items);
    if (ordinaryOutput && quantity(items)) {
      const from = { entity: j.id, slot: `sources.${index}` }, to = inventory
        ? { entity: tileEntityId(j.site, tile.x, tile.y, tile.z), slot: tile.building === 'sanitary' ? 'sanitary.output' : 'machine.output' }
        : { entity: tileEntityId(j.site, returnedTile.x, returnedTile.y, returnedTile.z), slot: 'drop' };
      emitInventoryMovement(s, items, null, from, to);
      emitEvent(s, 'construction.output.released', { entity: j.id, job: j.id, site: `site:${j.site}`, sourceIndex: index,
        source: { site: j.site, ...shipmentPosition(source), kind: 'output' }, cargo: structuredClone(items), from, to, reason: inventory ? 'returned_to_output' : 'staged_in_pile' });
    }
  }
  const materials = j.materials; j.materials = {};
  spill(staging, materials);
  // A cancelled shipment stays with its carrier and is returned through ordinary hauling.
  for (const c of s.crew) if (c.delivery?.kind === 'job' && c.delivery.job === j.id) c.delivery = null;
  syncResources(s);
}
export function dropCarriedMaterials(s, c) {
  const j = c.delivery?.kind === 'job' && s.jobs.find(j => j.id === c.delivery.job && j.site === c.site);
  if (j) j.sources.push({ ...shipmentPosition(c), kind: 'drop', items: { ...c.carry } });
  else spill(tileAt(s.sites[c.site], shipmentPosition(c)), c.carry || {});
  c.carry = null; c.delivery = null;
}
export function reservedAt(s, siteId, x, y, z = 0) {
  const total = {};
  for (const j of s.jobs.filter(j => j.site === siteId)) {
    for (const source of j.sources) if (sameCell(source, {x,y,z})) addCounts(total, source.items);
    if (sameCell(shipmentPosition(j), {x,y,z})) addCounts(total, j.materials);
  }
  return total;
}
