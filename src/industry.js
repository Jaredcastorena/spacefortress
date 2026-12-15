import { usesRawFood } from './food-processing.js';
import { crewPathToPosition as crewPathTo } from './navigation.js';
import { advanceCrewRoutePositions as advanceCrewRoute } from './crew-traversal.js';
import { shipmentPosition } from './shipment-locations.js';
import { tileAt } from './spatial.js';
import { airlockControlOwner } from './airlock-access.js';
import { rawFood, foodOfKind, planFoodSelection, foodLots, foodLotSelected, lotQuantity } from './food-lots.js';
import { emitInventoryMovement, emitEvent, tileEntityId } from './telemetry.js';
import { fitAmount, itemResource, discreteResource } from './item-lots.js';
import { depotUsage, depotResourceUsage, acceptsResource, acceptsShipment, oreRouteAllowed, cancelDisallowedDepotOrePickup, cancelDisallowedDepotItemPickup, cancelDisallowedDepotFoodPickup, cancelHeldDepotPickup, cancelDisallowedDepotReservePickup } from './storage.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { haulWithdrawalBudget, haulWithdrawalPermitted, cancelBufferedPickup } from './crew-buffer.js';
import { allocateFoodWithdrawal } from './depot-reserves.js';
import { withdrawableItemInventory, planItemWithdrawal } from './item-holds.js';
import { cancelHeldItemPickup } from './item-hold-actions.js';
import { depotItemAllowed } from './depot-item-filters.js';
import { depotFoodHaulSelector } from './depot-food-filters.js';
import { selectiveDepotFoodFilter } from './food-filter-rules.js';
import { scheduleProduction, inputBatchesWanted, releaseOperationsAt, recipeFor } from './production.js';
import { refreshPower } from './power.js';
import { RECIPES } from './data.js';
import { add, extract, resourceEntries, contains, quantity, spill, CARRY_CAPACITY } from './inventory.js';
import { availableForWork, gainExperience } from './crew.js';
import { settlementSite } from './region.js';
import { boardingDeparture } from './preflight.js';
import { dueDebrisCover } from './debris-cover.js';
import { deliverMaterials, jobSupplyCandidate, assistJobSupplies } from './construction.js';
import { incomingInventory, hasOutgoingInventory, outgoingWithdrawalInventory, sameInventoryLocation } from './inventory-reservations.js';
import { productionHaulAllowed, cancelDisallowedProductionPickup } from './production-links.js';
import { cancelUnmetProductionPickup } from './production-conditions.js';
import { crewHaulAreaStatus, cancelCrewAreaPickup, shelterActiveHere } from './crew-areas.js';
import { reclamationItemMatches } from './item-reclamation.js';

export { CARRY_CAPACITY } from './inventory.js';
export { OUTPUT_CAPACITY } from './inventory.js';
const xy = shipmentPosition;
const recipeTools = (inventory,recipe,tile) => (inventory?._items || []).filter(item => reclamationItemMatches(tile,recipe,item));
const toolInput = (recipe,resource) => resource === 'tools' && (recipe.repair || recipe.reclaim);
// Tool claims only satisfy demand when the actual carried/source identities fit.
// Requested metadata is descriptive; extraction resolves every ID against its owner.
function incomingInput(s, siteId, destination, resource, recipe, exclude = null) {
  if (!toolInput(recipe,resource)) return incomingInventory(s,siteId,destination,resource,null,exclude);
  const target = tileAt(s.sites[siteId],destination.target);
  let count = 0;
  for (const c of s.crew) {
    if (c === exclude || c.site !== siteId || c.health <= 0) continue;
    const incoming = c.carry ? c.delivery : c.intent?.type === 'haul' ? c.intent.destination : null;
    if (incoming?.kind !== destination.kind || !sameInventoryLocation(siteId,incoming.target,destination.target)) continue;
    if (c.carry) { count += recipeTools(c.carry,recipe,target).length; continue; }
    const intent = c.intent, source = tileAt(s.sites[siteId],intent.target), inventory = buffer(source,intent.source);
    if (intent.recipeId && intent.recipeId !== recipe.id || !depotWithdrawalAllowed(source,intent.source,resource) || !haulWithdrawalPermitted(source,intent.source,intent.items,inventory) || !productionHaulAllowed(s,siteId,intent.target,intent.source,incoming)) continue;
    const request = inventory && planItemWithdrawal(inventory, intent.items);
    const actual = request && extract({...inventory},request);
    count += recipeTools(actual,recipe,target).length;
  }
  return count;
}
export function buffer(tile, kind) {
  if (!tile) return null;
  if (kind === 'stock') return tile.building === 'stockpile' ? tile.stock : null;
  if (kind === 'imports') return tile.building === 'dock' ? tile.imports : null;
  if (kind === 'drop') return tile.drop;
  if (kind === 'output' && tile.building === 'sanitary') return tile.sanitary?.output;
  return RECIPES[tile.building] ? tile.machine?.[kind] : null;
}
export function updateIndustry(s, roomAt, order) { scheduleProduction(s, order); }
export function setMachineEnabled(s, siteId, x, y, enabled,z=0) {
  const site = s.sites[siteId], t = tileAt(site,{x,y,z});
  if (!t?.machine || !RECIPES[t.building] || typeof enabled !== 'boolean') return { ok: false, message: 'Select a production machine.' };
  if (airlockControlOwner(site, t)) return { ok: false, code: 'airlock_controlled', message: 'This equipment is controlled by its airlock.' };
  t.machine.enabled = enabled; if (!enabled) releaseOperationsAt(s, siteId, x, y, z); t.machine.status = enabled ? 'Waiting to resume' : 'Paused by player'; refreshPower(s, site); return { ok: true };
}

export function setPriorityAir(s, siteId, x, y, amount, z=0) {
  const site=s.sites[siteId], t=site && tileAt(site,{x,y,z});
  if (t?.building!=='gasTank' || !t.machine || !Number.isInteger(amount) || amount<0 || amount>80)
    return {ok:false,code:'invalid_air_priority',message:'Choose a gas supply tank and 0 to 80 whole units.'};
  if (airlockControlOwner(site,t))
    return {ok:false,code:'airlock_controlled',message:'This equipment is controlled by its airlock.'};
  const previous=t.machine.priorityAir || 0;
  if (previous===amount) return {ok:true,remaining:amount};
  if (amount) t.machine.priorityAir=amount;
  else delete t.machine.priorityAir;
  emitEvent(s,'gas.priority.changed',{entity:tileEntityId(siteId,x,y,z),previous,remaining:amount});
  return {ok:true,remaining:amount};
}

function priorityTank(site,t) {
  return t.building==='gasTank' && t.machine?.priorityAir>0 && t.machine.enabled &&
    t.hp>0 && !t.fire && !airlockControlOwner(site,t);
}

function creditPriority(s,site,t,c,cargo) {
  if (t.building!=='gasTank' || !t.machine.priorityAir || !cargo.air) return;
  const previous=t.machine.priorityAir, left=previous-cargo.air;
  const remaining=left>1e-9 ? left : 0;
  if (remaining) t.machine.priorityAir=remaining;
  else delete t.machine.priorityAir;
  emitEvent(s,'gas.priority.delivered',{entity:tileEntityId(site.id,t.x,t.y,t.z),actor:c.id,
    previous,delivered:cargo.air,remaining,completed:!remaining});
}

// Use the normal pickup planner for both the stop preview and the assignment.
// One already-bound parcel is sufficient. Only the scheduler may claim a new
// intent, and the ordinary haul path still rechecks it before taking custody.
export function priorityAirWork(s,site,{crewIds,finishingJob,assign=false}={}) {
  if (!site || !settlementSite(site) || !site.tiles.some(t=>t.machine?.priorityAir)) return null;
  const crew=s.crew.filter(c=>c.site===site.id && c.health>0 && (!crewIds || crewIds.includes(c.id)));
  const describe=(c,t,phase)=>({crew:c.id,tank:tileEntityId(site.id,t.x,t.y,t.z),remaining:t.machine.priorityAir,phase});
  for (const c of crew) {
    const d=c.carry ? c.delivery : c.intent?.type==='haul' ? c.intent.destination : null;
    if (d?.kind!=='input' || !(c.carry || c.intent.items).air) continue;
    const t=tileAt(site,d.target);
    if (t && priorityTank(site,t)) return describe(c,t,c.carry?'delivery':'pickup');
  }
  let best=null;
  for (const c of crew) {
    // Freight emits its completion event while its worker still holds the job ID.
    const worker=finishingJob && c.job===finishingJob ? {...c,job:null} : c;
    if (!c.labors.hauling || !availableForWork(worker,s) || c.airlockTraversal || boardingDeparture(s,c) ||
        shelterActiveHere(s,c) || dueDebrisCover(s,site,c)) continue;
    const pickup=pickHaul(s,c,site,true);
    if (pickup && (!best || pickup.distance<best.distance)) best={...pickup,c};
  }
  if (!best) return null;
  const {c,intent}=best, t=tileAt(site,intent.destination.target);
  if (assign) {
    c.intent=intent;
    emitEvent(s,'gas.priority.assigned',{entity:tileEntityId(site.id,t.x,t.y,t.z),actor:c.id,
      source:tileEntityId(site.id,intent.target.x,intent.target.y,intent.target.z),amount:intent.items.air});
  }
  return describe(c,t,assign?'pickup':'ready');
}

function pickHaul(s, c, site, priorityOnly=false) {
  const depots = priorityOnly ? [] : site.tiles.filter(t => t.building === 'stockpile');
  const claimed = (t, kind) => s.crew.some(other => {
    if (other === c || other.site !== c.site) return false;
    const pickup = other.intent?.type === 'equipTool' ? other.intent : other.intent?.keepsake;
    return pickup?.source === kind && sameInventoryLocation(c.site, pickup.target, t);
  }) || hasOutgoingInventory(s, c.site, t, kind, c);
  const candidates = [];
  const offer = (t, kind, items, destination, priority, purpose, foodKinds = undefined) => {
    if (!quantity(items) || !haulWithdrawalPermitted(t, kind, items) || !crewHaulAreaStatus(s, c, site.id, destination).allowed || !productionHaulAllowed(s, c.site, xy(t), kind, destination)) return;
    const pickup = crewPathTo(s, site, c, [xy(t)]), delivery = crewPathTo(s, site, t, [destination.target]);
    if (pickup === null || delivery === null) return;
    candidates.push({ priority, purpose, distance: pickup.length + delivery.length, intent: { type: 'haul', target: xy(t), source: kind, items, destination, ...(destination.recipeId ? { recipeId: destination.recipeId } : {}), ...(foodKinds ? { foodKinds } : {}) } });
  };
  // Claims reserve space before pickup. Transfers only move uphill in priority, or evacuate rejected goods.
  if (!priorityOnly) for (const t of site.tiles) for (const kind of ['drop', 'output', 'stock', 'imports']) {
    const inventory = withdrawableItemInventory(buffer(t, kind)); if (!quantity(inventory) || claimed(t, kind)) continue;
    for (const depot of depots) {
      if (depot === t && kind === 'stock') continue;
      let room = Math.min(CARRY_CAPACITY, depotUsage(s, c.site, depot).free), identitySpecific = false; const items = {}, selectedItems = [];
      for (const [r, n] of resourceEntries(inventory)) {
        if (!depotWithdrawalAllowed(t, kind, r) || !acceptsResource(depot, r, site)) continue;
        const uphill = kind !== 'stock' || depot.storage.priority > t.storage.priority, sourceAccepts = kind === 'stock' && acceptsResource(t, r, site);
        const filtered = discreteResource(r) && (depot.storage.itemFilters?.[r] !== undefined || kind === 'stock' && t.storage.itemFilters?.[r] !== undefined);
        const filteredFood = r === 'food' && (selectiveDepotFoodFilter(depot.storage.foodFilter) || kind === 'stock' && selectiveDepotFoodFilter(t.storage.foodFilter));
        if (r === 'ore') {
          if (!oreRouteAllowed(site, t, kind, depot, inventory)) continue;
        } else if (!filtered && !filteredFood && !uphill && sourceAccepts) continue;
        const available = discreteResource(r) ? (inventory._items || []).filter(item => itemResource(item) === r && (!filtered || depotItemAllowed(depot, item) && (uphill || !sourceAccepts || !depotItemAllowed(t, item)))) : [];
        const selector = filteredFood && depotFoodHaulSelector(site, t, kind, depot, 'stock');
        const offered = filteredFood ? lotQuantity(foodLots(inventory).filter(lot => foodLotSelected(lot, selector))) : filtered ? Math.min(n, available.length) : n;
        const picked = fitAmount(r, offered, Math.min(room, depotResourceUsage(s, c.site, depot, r).free, haulWithdrawalBudget(t, kind, r)));
        if (picked > 0) {
          items[r] = picked;
          if (discreteResource(r)) selectedItems.push(...available.slice(0, picked).map(item => ({ ...item })));
          if (discreteResource(r)) identitySpecific = true;
        }
        room -= picked;
      }
      if (identitySpecific) items._items = selectedItems;
      offer(t, kind, items, { kind: 'stock', target: xy(depot) }, depot.storage.priority, 1);
    }
  }
  for (const t of site.tiles) {
    const priority=priorityTank(site,t);
    if (priorityOnly && !priority) continue;
    const recipe = recipeFor(t, 'selected'), m = t.machine;
    if (!recipe || !m?.enabled || !t.hp) continue;
    const destination = { kind: 'input', target: xy(t), ...(recipe.id ? { recipeId: recipe.id } : {}) };
    const claimDestination = { ...destination, target: t };
    const batches = inputBatchesWanted(s, site, t);
    for (const [r, n] of Object.entries(recipe.input)) {
      const delivered = toolInput(recipe,r) ? recipeTools(m.input,recipe,t).length : r === 'food' && usesRawFood(recipe) ? rawFood(m.input) : m.input[r] || 0;
      const incoming = incomingInput(s, c.site, claimDestination, r, recipe);
      const needed = Math.min(n * batches - delivered - incoming, toolInput(recipe,r) ? n * 2 - (m.input[r] || 0) - incoming : Infinity);
      const neededKinds = r === 'food' && recipe.foodKinds && Object.fromEntries(Object.entries(recipe.foodKinds).map(([kind, amount]) => [kind, Math.max(0, amount * batches - foodOfKind(m.input, kind) - incomingInventory(s, c.site, claimDestination, r, kind))]));
      // Continuous consumers refill by recipe-sized deficits, rather than reserving
      // the shared source for every tiny consumption. Partial finite sources still qualify.
      if (neededKinds ? !Object.values(neededKinds).some(n => n > 1e-9) : needed <= 1e-9 || ((recipe.automatic || recipe.lifeSupport) && needed < n - 1e-9)) continue;
      let foodSources = [], foodAllocation = null;
      if (neededKinds && site.tiles.some(tile => tile.crewBuffer || tile.building === 'stockpile' && tile.storage?.withdrawalReserves?.food > 0)) {
        // Allocate against the same routes, links, custody and source exclusivity
        // used by offer(). Planning cannot spend a flexible source on buffer
        // ingredients while another kind still blocks the nearest unpaid batch.
        foodSources = site.tiles.flatMap(source => ['stock', 'imports'].flatMap(kind => {
          const inventory = withdrawableItemInventory(buffer(source, kind));
          if (!(inventory?.food > 0) || claimed(source, kind) || !depotWithdrawalAllowed(source, kind, 'food') ||
              !crewHaulAreaStatus(s, c, site.id, destination).allowed || !productionHaulAllowed(s, c.site, xy(source), kind, destination) ||
              crewPathTo(s, site, c, [xy(source)]) === null || crewPathTo(s, site, source, [destination.target]) === null) return [];
          return [{ source, kind, inventory }];
        }));
        if (foodSources.some(({ source, kind }) => source.crewBuffer || kind === 'stock' && source.storage?.withdrawalReserves?.food > 0)) {
          let nextKinds = neededKinds;
          for (let batch = 1; batch <= batches; batch++) {
            const deficits = Object.fromEntries(Object.entries(recipe.foodKinds).map(([foodKind, amount]) => [foodKind,
              Math.max(0, amount * batch - foodOfKind(m.input, foodKind) - incomingInventory(s, c.site, claimDestination, 'food', foodKind))]));
            if (Object.values(deficits).some(amount => amount > 1e-9)) { nextKinds = deficits; break; }
          }
          foodAllocation = allocateFoodWithdrawal(foodSources.map(({ source, kind, inventory }) => ({
            capacity: Math.min(CARRY_CAPACITY, haulWithdrawalBudget(source, kind, 'food')),
            available: Object.fromEntries(Object.keys(nextKinds).map(foodKind => [foodKind, foodOfKind(inventory, foodKind)])),
          })), nextKinds);
        }
      }
      for (const source of site.tiles) for (const kind of ['stock', 'imports']) {
        const inventory = withdrawableItemInventory(buffer(source, kind));
        if (!depotWithdrawalAllowed(source, kind, r) || (inventory?.[r] || 0) <= 0 || claimed(source, kind)) continue;
        let picked, foodKinds, selectedItems;
        if (foodAllocation) {
          const index = foodSources.findIndex(row => row.source === source && row.kind === kind);
          if (index < 0) continue;
          foodKinds = foodAllocation.allocations[index]; picked = foodAllocation.quantities[index];
        } else if (neededKinds) {
          foodKinds = {}; let room = Math.min(CARRY_CAPACITY, haulWithdrawalBudget(source, kind, r));
          for (const [foodKind, amount] of Object.entries(neededKinds)) {
            const n = Math.min(amount, foodOfKind(inventory, foodKind), room);
            if (n > 1e-9) { foodKinds[foodKind] = n; room -= n; }
          }
          picked = Object.values(foodKinds).reduce((sum, n) => sum + n, 0);
        } else {
          const available = toolInput(recipe,r) ? recipeTools(inventory,recipe,t).length : usesRawFood(recipe) && r === 'food' ? rawFood(inventory) : inventory[r];
          picked = fitAmount(r, available, Math.min(needed, CARRY_CAPACITY, haulWithdrawalBudget(source, kind, r)));
          if (toolInput(recipe,r)) selectedItems = recipeTools(inventory,recipe,t).slice(0, picked).map(item => ({...item}));
          if (usesRawFood(recipe) && r === 'food' && picked > 0) foodKinds = kindsIn(planFoodSelection(inventory, picked, true));
        }
        offer(source, kind, { [r]: picked, ...(selectedItems?.length ? { _items: selectedItems } : {}) }, destination, recipe.lifeSupport || recipe.automatic ? 5 : m.order.priority, priority ? -1 : 0, foodKinds);
      }
    }
  }
  candidates.sort((a, b) => b.priority - a.priority || a.purpose - b.purpose || a.distance - b.distance);
  return candidates[0] || null;
}
const kindsIn = lots => (lots || []).reduce((kinds, lot) => { const kind = lot.kind || 'ration'; kinds[kind] = (kinds[kind] || 0) + lot.amount; return kinds; }, {});
// Delivered cargo is physical: after a selection switch, keep only portions
// useful to the new recipe and return the remainder through ordinary hauling.
function inputShipment(s, c, site, tile, cargo) {
  const recipe = recipeFor(tile, 'selected'), store = tile.machine?.input;
  if (!recipe || !store || !tile.hp) return null;
  const destination = { kind: 'input', target: xy(tile), ...(recipe.id ? { recipeId: recipe.id } : {}) };
  const claimDestination = { ...destination, target: tile };
  const items = {}, foodKinds = {};
  for (const [r, n] of resourceEntries(cargo)) {
    if (!recipe.input[r]) continue;
    let picked;
    if (r === 'food' && recipe.foodKinds) {
      for (const [kind, amount] of Object.entries(recipe.foodKinds)) {
        const room = amount * 2 - foodOfKind(store, kind) - incomingInventory(s, c.site, claimDestination, r, kind, c);
        const take = Math.min(foodOfKind(cargo, kind), Math.max(0, room));
        if (take > 1e-9) foodKinds[kind] = take;
      }
      picked = Object.values(foodKinds).reduce((sum, n) => sum + n, 0);
    } else {
      const raw = r === 'food' && usesRawFood(recipe);
      const room = recipe.input[r] * 2 - (raw ? rawFood(store) : store[r] || 0) - incomingInput(s, c.site, claimDestination, r, recipe, c);
      const available = toolInput(recipe,r) ? recipeTools(cargo,recipe,tile).length : raw ? rawFood(cargo) : n;
      picked = fitAmount(r, available, Math.max(0, room));
      if (toolInput(recipe,r) && picked > 0) items._items = recipeTools(cargo,recipe,tile).slice(0, picked).map(item => ({...item}));
    }
    if (picked > 1e-9) items[r] = picked;
  }
  if (!quantity(items)) return null;
  return { items, selector: items.food && usesRawFood(recipe) ? recipe.foodKinds ? { rawOnly: true, foodKinds } : true : false };
}
function move(s, c, site, target) { return advanceCrewRoute(s, c, site, [target]).status; }
export function haul(s, c, site, pathTo, approaches) {
  if (c.carry) {
    if (c.delivery?.kind === 'job' && deliverMaterials(s, c, site, pathTo)) return true;
    let d = c.delivery;
    const destinationAccepts = d => {
      if (!d) return false;
      const tile = tileAt(site, d.target), store = buffer(tile, d.kind);
      if (!store) return false;
      return d.kind === 'stock' ? acceptsShipment(s, c.site, tile, c.carry, c) : d.kind === 'input' && !!inputShipment(s, c, site, tile, c.carry);
    };
    // A dismantled machine/depot releases the delivery; keep the cargo and find storage.
    if (!destinationAccepts(d) || crewPathTo(s, site, c, [d.target]) === null) {
      const depot = site.tiles.filter(t => acceptsShipment(s, c.site, t, c.carry, c) && crewPathTo(s, site, c, [xy(t)]) !== null).sort((a, b) => b.storage.priority - a.storage.priority)[0];
      c.delivery = d = depot ? { kind: 'stock', target: xy(depot) } : null;
    }
    if (!d) {
      emitInventoryMovement(s,c.carry,c.id,{entity:c.id,slot:'carry'},{entity:tileEntityId(site.id,c.x,c.y,c.z),slot:'drop'});
      spill(tileAt(site, xy(c)), c.carry); c.carry = null; c.delivery = null; c.intent = null; c.activity = 'Set cargo down; no accepting depot with space';
      return true;
    }
    const result = move(s, c, site, d.target, pathTo);
    c.activity = result === 'blocked' ? 'Delivery route blocked; holding cargo' : d.kind === 'input' ? 'Delivering machine inputs' : 'Hauling to cargo depot';
    if (result === 'arrived') {
      const tile = tileAt(site, d.target), selection = d.kind === 'input' ? inputShipment(s, c, site, tile, c.carry) : { items: c.carry, selector: false };
      const cargo = selection && extract(c.carry, selection.items, selection.selector);
      if (cargo) {
        emitInventoryMovement(s,cargo,c.id,{entity:c.id,slot:'carry'},{entity:tileEntityId(site.id,d.target.x,d.target.y,d.target.z),slot:d.kind==='input'?'machine.input':d.kind});
        add(buffer(tile, d.kind), cargo);
        if (d.kind==='input') creditPriority(s,site,tile,c,cargo);
      }
      if (!quantity(c.carry)) c.carry = null;
      c.delivery = null; c.intent = null;
      gainExperience(c, 'hauling', 4);
    }
    return true;
  }
  if (cancelCrewAreaPickup(s, c)) return true;
  if (!c.labors.hauling) return false;
  if (!c.intent) {
    const normal = pickHaul(s, c, site), assistance = jobSupplyCandidate(s, c, site, approaches);
    if (assistance && (!normal || assistance.priority > normal.priority) && assistJobSupplies(s, c, site, assistance, approaches)) return true;
    c.intent = normal?.intent || null;
  }
  if (c.intent?.type !== 'haul') return false;
  if (cancelHeldItemPickup(s, c)) return true;
  if (cancelHeldDepotPickup(s, c)) return true;
  if (cancelBufferedPickup(s, c)) return true;
  if (cancelDisallowedProductionPickup(s, c, 'pickup_recheck')) return true;
  if (cancelUnmetProductionPickup(s, c, 'pickup_recheck')) return true;
  if (cancelDisallowedDepotOrePickup(s, c)) return true;
  if (cancelDisallowedDepotFoodPickup(s, c, 'pickup_recheck')) return true;
  if (cancelDisallowedDepotItemPickup(s, c, 'pickup_recheck')) return true;
  const intent = c.intent, source = tileAt(site, intent.target), items = buffer(source, intent.source);
  if (!items || !contains(items, intent.items) || !buffer(tileAt(site, intent.destination.target), intent.destination.kind)) { c.intent = null; return true; }
  const target = tileAt(site, intent.destination.target), recipe = intent.destination.kind === 'input' && recipeFor(target, 'selected');
  const selector = depotFoodHaulSelector(site, source, intent.source, target, intent.destination.kind, intent.foodKinds);
  const request = planItemWithdrawal(items, intent.items), shipment = request && extract({ ...items }, request, selector);
  if (!shipment) { c.intent = null; return true; }
  if (intent.destination.kind === 'stock' && !acceptsShipment(s, c.site, target, shipment, c)) { c.intent = null; return true; }
  if (intent.destination.kind === 'input') {
    if (!recipe || intent.recipeId && intent.recipeId !== recipe.id || recipe.foodKinds && intent.items.food && !intent.foodKinds) { c.intent = null; return true; }
    const selected = inputShipment(s, c, site, target, shipment);
    if (!selected || resourceEntries(intent.items).some(([r, n]) => (selected.items[r] || 0) + 1e-9 < n)) { c.intent = null; return true; }
  }
  const result = move(s, c, site, intent.target, pathTo); c.activity = 'Collecting reserved shipment';
  if (result === 'arrived') {
    if (cancelHeldItemPickup(s, c)) return true;
    if (resourceEntries(intent.items).some(([resource, amount]) => amount > 0 && !depotWithdrawalAllowed(source, intent.source, resource))) { cancelHeldDepotPickup(s, c); return true; }
    if (cancelDisallowedDepotReservePickup(s, c, 'pickup_recheck')) return true;
    if (cancelBufferedPickup(s, c)) return true;
    const claims = Object.fromEntries(resourceEntries(intent.items).map(([resource]) => [resource, outgoingWithdrawalInventory(s, site.id, intent.target, intent.source, resource, c)]));
    if (!haulWithdrawalPermitted(source, intent.source, intent.items, items, claims)) { c.intent = null; return true; }
    const pickup = planItemWithdrawal(items, request);
    c.carry = pickup && extract(items, pickup, selector);
    if (!c.carry) { c.intent = null; return true; }
    emitInventoryMovement(s,c.carry,c.id,{entity:tileEntityId(site.id,intent.target.x,intent.target.y,intent.target.z),slot:intent.source==='output'?(source.building==='sanitary'?'sanitary.output':'machine.output'):intent.source},{entity:c.id,slot:'carry'}); c.delivery = intent.destination; c.intent = null;
    if (intent.source === 'drop' && !quantity(source.drop)) source.drop = null;
  } else if (result === 'blocked') { c.intent = null; c.activity = 'Pickup route blocked'; }
  return true;
}
export function spillStorage(t) {
  spill(t, t.sanitary?.output || {}); delete t.sanitary;
  spill(t, t.stock || {});
  if (t.machine) for (const kind of ['input', 'output', 'batch']) spill(t, t.machine[kind]);
  delete t.stock; delete t.storage; delete t.crewBuffer; delete t.machine;
}
