import { productionPowerHeld, supportsProductionPowerReserve } from './production-power-reserve.js';
import { daylightStatus, isDay } from './daylight.js';
import { haulWithdrawalBudget } from './crew-buffer.js';
import { allocateFoodWithdrawal } from './depot-reserves.js';
import { outgoingWithdrawalInventory } from './inventory-reservations.js';
import { depotSupplyDemand, depotSupplySupported, lifeSupportSupplyDemand, lifeSupportSupplySupported, workshopWaterDemand, workshopWaterSupported, waterDispatchSupported } from './workshop-supplies.js';
import { dispatchDemand, dispatchSupported } from './dispatch-demand.js';
import { constructionProductionDemand, constructionProductionSupported } from './construction-demand.js';
import {TOOL_RECIPES,DEFAULT_TOOL_RECIPE,TOOL_MATERIALS,toolRecipeAcceptsItem} from './tool-data.js';
import { reclamationItemMatches, clearItemReclamation } from './item-reclamation.js';
import { oreProfile } from './ore-lots.js';
import { mineralBalance } from './mineral-laws.js';
import {finishToolBatch} from './tools.js';
import { sameCell, positionOf, tileAt, horizontalNeighbors, cellKey } from './spatial.js';
import { crewPathToPosition } from './navigation.js';
import { advanceCrewRoutePositions } from './crew-traversal.js';
import { rawFood, preparedFood, foodOfKind, foodLots, planFoodSelection, typedFood, validFoodLots } from './food-lots.js';
import { CROPS, MEAL_RECIPES, FOOD_KINDS, DEFAULT_CROP, DEFAULT_MEAL, MILLING_RECIPES, DEFAULT_MILLING } from './food-data.js';
import { cookMeal } from './meals.js';
import { usesRawFood, processRawFood } from './food-processing.js';
import { craftKeepsake } from './possessions.js';
import { emitEvent, roomEntityId, tileEntityId } from './telemetry.js';
import { cropRoomBlock } from './rooms.js';
import { temperatureAt } from './thermal.js';
import { RECIPES, BUILDINGS } from './data.js';
import { add, extract, contains, quantity, resourceEntries, spill, OUTPUT_CAPACITY, initializeStorage } from './inventory.js';
import { validItemLots } from './item-lots.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { withdrawableItemInventory } from './item-holds.js';
import { productionHaulAllowed } from './production-links.js';
import { hasOutgoingInventory } from './inventory-reservations.js';
import { breathable, refreshAtmosphere, roomAt } from './atmosphere.js';
import { workRate, gainExperience, remember, workReadiness } from './crew.js';
import { claimPowerWork } from './power-work.js';
import { packagedAir, packagedIceHeat, packagedWater } from './packaged-water.js';
import { GAS_HEAT_CAPACITY, GAS_REFERENCE_KELVIN, parcelHeat, roomHeatCapacity, roomKelvin } from './gas-thermal.js';
import { MELTING_KELVIN, WATER_REFERENCE_KELVIN, waterCapacity, parcelHeat as waterParcelHeat } from './water-thermal.js';
import { productionConditionsMet, productionConditionsStatus } from './production-conditions.js';

// The ordinary equipment heat calculation assigns the other 35% to the room.
const ICE_HEATING_FRACTION = .65;
export const SURPLUS_HEAT_RULES = Object.freeze({ maxKW: 3, heatFraction: ICE_HEATING_FRACTION });
// One standard two-ice batch. The insulated store is a heat sink, never
// an electrical source or a substitute for a powered operator.
export const HEAT_STORAGE_RULES = Object.freeze({
  capacityKJ: 160, maxKW: 3, maxReleaseKJ: 8, heatFraction: ICE_HEATING_FRACTION,
});

export const staffed = t => !!RECIPES[t.building] && !RECIPES[t.building].lifeSupport && !RECIPES[t.building].automatic;
export const newProductionOrder = () => ({ mode: 'continuous', limit: 0, remaining: 0, priority: 1 });
const recipeMachine = t => t.building === 'farm' || t.building === 'galley' || t.building === 'toolbench' || t.building === 'grainMill';
const recipesFor = t => t.building === 'farm' ? CROPS : t.building === 'galley' ? MEAL_RECIPES : t.building === 'toolbench' ? TOOL_RECIPES : t.building === 'grainMill' ? MILLING_RECIPES : null;
export function recipeFor(t, phase = 'active') {
  const registry = recipesFor(t);
  if (!registry) return RECIPES[t.building];
  const selected = t.machine?.recipeId || (t.building === 'farm' ? DEFAULT_CROP : t.building === 'toolbench' ? DEFAULT_TOOL_RECIPE : t.building === 'grainMill' ? DEFAULT_MILLING : DEFAULT_MEAL);
  const id = phase === 'active' && quantity(t.machine?.batch) ? t.machine.batchRecipeId || selected : selected;
  const recipe = Object.hasOwn(registry, id) ? registry[id] : undefined;
  return id === 'legacy_crop' && t.machine?.legacyCrop && phase === 'active' && recipe ? { ...recipe, input: { water: 1 } } : recipe;
}
const foodSelector = recipe => ({ rawOnly: true, ...(recipe.foodKinds ? { foodKinds: recipe.foodKinds } : {}) });
export function initializeProduction(s) {
  for (const c of s.crew) {
    c.skills.production ??= { level: c.role === 'Botanist' || c.role === 'Technician' ? 3 : c.role === 'Engineer' ? 2 : 0, xp: 0 };
    c.labors.production ??= true;
  }
  for (const site of Object.values(s.sites)) for (const t of site.tiles) if (staffed(t)) {
    initializeStorage(t); t.machine.order ??= newProductionOrder(); t.machine.completed ??= 0;
    if (s.version === 40 && recipeMachine(t) && quantity(t.machine.batch)) t.machine.batchRecipeId ??= t.building === 'farm' ? 'legacy_crop' : DEFAULT_MEAL;
  }
}
export const PRODUCTION_MODES = Object.freeze(['continuous', 'batches', 'stock', 'construction', 'dispatch', 'water', 'air', 'waterDispatch', 'depotSupply']);
const waterOrder = mode => mode === 'water' || mode === 'waterDispatch';
const operationAt = (s, site, t) => s.jobs.find(j => j.kind === 'operate' && j.site === site.id && sameCell(positionOf(j),positionOf(t)));
// A queued operation forecasts one batch. An existing batch replaces that
// promise. The scheduler excludes its own unstarted operation when rechecking.
export function promisedRecipe(s, site, t, ignorePending = null) {
  if (!staffed(t) || !(quantity(t.machine?.batch) || (t !== ignorePending && operationAt(s, site, t)))) return null;
  return recipeFor(t);
}
const outputResource = t => Object.keys(recipeFor(t, 'selected').output)[0];
const matchesProduct = (candidate, desired) => !desired || (desired.outputKind ? candidate?.outputKind === desired.outputKind : desired.toolKind ? candidate?.material === desired.material && candidate?.toolKind === desired.toolKind : desired.id && MEAL_RECIPES[desired.id] ? candidate?.id === desired.id : true);
function productAmount(inventory, resource, preparedOnly, recipe) {
  if(recipe&&!recipe.output?.[resource])return 0;
  if(resource==='tools'&&recipe?.toolKind)return (inventory?._items||[]).filter(i=>i.kind===recipe.toolKind&&i.material===recipe.material).length;
  if (recipe?.outputKind) return foodOfKind(inventory, recipe.outputKind);
  if (recipe?.id && MEAL_RECIPES[recipe.id]) return foodLots(inventory).reduce((n, lot) => n + (lot.meal && (lot.meal.recipeId || DEFAULT_MEAL) === recipe.id ? lot.amount : 0), 0);
  return preparedOnly ? preparedFood(inventory) : inventory?.[resource] || 0;
}
// Count available products once, including goods en route to storage and promised batch output.
// Ingredients and construction/shuttle reservations are already committed to another purpose.
export function projectedStock(s, site, resource, ignorePending = null, preparedOnly = false, recipe = null) {
  if(recipe&&!recipe.output?.[resource])return 0;
  let total = 0;
  const amount = inventory => productAmount(inventory, resource, preparedOnly, recipe);
  for (const t of site.tiles) {
    total += amount(t.stock) + amount(t.drop) + amount(t.machine?.output) + (t.building === 'dock' ? amount(t.imports) : 0);
    const active = !preparedOnly || t.building === 'galley' ? promisedRecipe(s, site, t, ignorePending) : null;
    if (active) {
      // Repair preserves an existing tool, so count its committed identity and
      // properties, never infer a new tool from the selected future recipe.
      if(active.repair){if(resource==='tools'&&quantity(t.machine?.batch))total+=amount(t.machine.batch);}
      else if (matchesProduct(active, recipe)) total += active.output[resource] || 0;
    }
  }
  for (const c of s.crew) if (c.site === site.id && c.carry && (!c.delivery || c.delivery.kind === 'stock')) total += amount(c.carry);
  return total;
}
export function inputBatchesWanted(s, site, t) {
  const recipe = recipeFor(t, 'selected'), m = t.machine;
  if (!recipe || !m?.enabled) return 0;
  if (recipe.lifeSupport && m.recycleOnly) return 0;
  if (!productionConditionsMet(s, site.id, t)) return 0;
  if (recipe.lifeSupport || recipe.automatic || m.order.mode === 'continuous') return 2;
  if (m.order.mode === 'batches') return Math.min(2, Math.max(0, m.order.remaining - (quantity(m.batch) ? 1 : 0)));
  if (m.order.mode === 'depotSupply') {
    const { missing, resource } = depotSupplyDemand(s, site.id, t, t);
    return Math.min(2, Math.ceil(missing / recipe.output[resource]));
  }
  if (m.order.mode === 'air') return Math.min(2, Math.ceil(lifeSupportSupplyDemand(s, site.id, t, t).missing / recipe.output.air));
  if (waterOrder(m.order.mode)) return Math.min(2, Math.ceil(workshopWaterDemand(s, site.id, t, t).missing / recipe.output.water));
  if (m.order.mode === 'dispatch') return Math.min(2, Math.ceil(dispatchDemand(s, t, t).missing / recipe.output[outputResource(t)]));
  if (m.order.mode === 'construction') return Math.min(2, Math.ceil(constructionProductionDemand(s, site.id, t).missing[outputResource(t)] / recipe.output[outputResource(t)]));
  const resource = outputResource(t);
  return Math.min(2, Math.max(0, Math.ceil((m.order.limit - projectedStock(s, site, resource, t, t.building==='galley', recipeMachine(t) ? recipe : null)) / recipe.output[resource])));
}
function wanted(s, site, t, depot = null) {
  const m = t.machine;
  if (quantity(m.batch)) return true; // Finish already committed ingredients under any revised order.
  if (m.order.mode === 'continuous') return true;
  if (m.order.mode === 'batches') return m.order.remaining > 0;
  if (m.order.mode === 'depotSupply') return (depot ?? depotSupplyDemand(s, site.id, t, t)).missing > 0;
  if (m.order.mode === 'air') return lifeSupportSupplyDemand(s, site.id, t, t).missing > 0;
  if (waterOrder(m.order.mode)) return workshopWaterDemand(s, site.id, t, t).missing > 0;
  if (m.order.mode === 'dispatch') return dispatchDemand(s, t, t).missing > 0;
  if (m.order.mode === 'construction') return constructionProductionDemand(s, site.id, t).missing[outputResource(t)] > 0;
  return projectedStock(s, site, outputResource(t), t, t.building==='galley', recipeMachine(t) ? recipeFor(t, 'selected') : null) < m.order.limit;
}
const eligibleOperators = (s, site, t, recipe) => s.crew.filter(c => c.site === site.id && c.health > 0 && c.labors?.production && (c.skills?.production?.level || 0) >= (recipe.minSkill || 0) && (positionOf(c).z === positionOf(t).z || crewPathToPosition(s,site,c,horizontalNeighbors(positionOf(t))) !== null));
function productionReason(s, site, t, recipe = recipeFor(t), checkLabor = true, ignorePower = false) {
  const block = (blockedCode, message) => ({ blockedCode, message });
  if (!staffed(t) || !t.machine) return block('unavailable', 'Workstation no longer exists');
  if (!recipe) return block('invalid_recipe', 'Choose a valid production recipe');
  const m = t.machine;
  if(t.fire)return block('fire', 'Fire at workstation');
  if (!m.enabled) return block('paused', 'Paused by player');
  if (m.daylightOnly && !isDay(s, site)) return block('daylight_only', 'Waiting for local sunrise');
  if (s.jobs.some(j => j.site === site.id && sameCell(positionOf(j),positionOf(t)) && !['operate', 'feed', 'hygiene'].includes(j.kind))) return block('reserved', 'Reserved for construction or service');
  if (!t.hp) return block('repair', 'Needs repair');
  if (productionPowerHeld(t)) return block('power_reserve', 'Holding battery reserve');
  const roomBlock = cropRoomBlock(s, site, t); if (roomBlock) return block('room', roomBlock);
  if (!quantity(m.batch) && !productionConditionsMet(s, site.id, t)) return block('production_conditions', 'Waiting for start conditions');
  const depot = m.order.mode === 'depotSupply' && !quantity(m.batch) ? depotSupplyDemand(s, site.id, t, t) : null;
  if (depot?.blocked) return block('depot_route', {
    choose_depot: 'Choose one output depot in Supply routes', missing_depot: 'Output depot missing',
    withdrawal_hold: 'Depot withdrawals held', not_accepted: 'Depot refuses this output', full: 'No space at output depot',
  }[depot.blocked]);
  if (!wanted(s, site, t, depot)) return block('order_complete', {
    depotSupply: 'Depot refill covered',
    batches: 'Requested batches complete', construction: 'Construction demand covered',
    dispatch: 'No unmet flight demand', water: 'Workshop water needs covered', waterDispatch: 'Workshop and flight water needs covered', air: 'No new breathing mix requested',
  }[m.order.mode] || 'Stock target met');
  // A sleeping machine should report what will wake it. A power preview
  // must never use its own allocation as a prerequisite for requesting power.
  const unpowered = !ignorePower && !t.powered;
  if (unpowered && !m.productionStandby) return block('power', 'No power');
  if (recipe.air && (!breathable(roomAt(site,t.x,t.y,t.z)) || (roomAt(site,t.x,t.y,t.z)?.air || 0) <= recipe.air)) return block('air', 'Needs breathable atmosphere');
  if (recipe.temperature) { const temp = temperatureAt(site,t.x,t.y,t.z); if (temp < recipe.temperature[0] || temp > recipe.temperature[1]) return block('temperature', `Needs ${recipe.temperature[0]}–${recipe.temperature[1]} °C`); }
  if (quantity(m.output) + quantity(recipe.output) > OUTPUT_CAPACITY) return block('output_full', 'Output full; needs hauling');
  if (checkLabor && !eligibleOperators(s, site, t, recipe).length) return block('no_qualified_operator', recipe.minSkill ? `Needs a local Production ${recipe.minSkill} operator with production labor enabled` : 'No local crew with production labor enabled');
  if (!quantity(m.batch) && usesRawFood(recipe) && planFoodSelection(m.input, recipe.input.food, foodSelector(recipe)) === null) {
    const missing = recipe.foodKinds && Object.entries(recipe.foodKinds).filter(([kind, n]) => foodOfKind(m.input, kind) + 1e-9 < n).map(([kind]) => FOOD_KINDS[kind].name);
    return block('ingredients', missing?.length ? `Waiting for ingredients: ${missing.join(', ')}` : 'Waiting for unprepared food delivery');
  }
  if(!quantity(m.batch)&&(recipe.repair||recipe.reclaim)&&!m.input._items?.some(i=>reclamationItemMatches(t,recipe,i)))return m.reclaimItem ? block('selected_tool',`Waiting for selected tool ${m.reclaimItem}`) : recipe.repair ? block('tool_condition','Waiting for a worn tool') : block('tool_material',`Waiting for ${recipe.material==='alloy'?'an':'a'} ${TOOL_MATERIALS[recipe.material].name.toLowerCase()} tool`);
  if (!quantity(m.batch) && !contains(m.input, recipe.input)) return block('inputs', `Waiting for input delivery: ${Object.entries(recipe.input).filter(([r, n]) => (m.input[r] || 0) < n).map(([r]) => r).join(', ')}`);
  return unpowered ? block('power', 'No power') : null;
}
export function productionDaylightStatus(s, site, t) {
  if (!supportsProductionPowerReserve(t)) return null;
  const clock = daylightStatus(s, site);
  if (!clock) return null;
  const { daylight, nextTransition, ticksUntilChange } = clock;
  const enabled = t.machine.daylightOnly === true;
  return { enabled, daylight, holding: enabled && !daylight,
    nextTransition, ticksUntilChange, ratedKW: BUILDINGS[t.building].demand };
}

export function productionStandbyStatus(s, site, t) {
  if (!supportsProductionPowerReserve(t)) return null;
  const enabled = t.machine.productionStandby === true;
  // Staffing waits for an operation job, and a job needs power. Only the
  // physical and order checks may suppress the request for that first tick.
  const wait = enabled && t.machine.enabled && t.hp > 0 && !productionPowerHeld(t) &&
    (!t.machine.daylightOnly || isDay(s, site))
    ? productionReason(s, site, t, recipeFor(t), false, true) : null;
  return { enabled, holding: !!wait, reason: wait?.blockedCode ?? null,
    message: wait?.message ?? null, ratedKW: BUILDINGS[t.building].demand };
}

// Only a batch physically loaded by an operator is a thermal sink. Power
// allocation handles the ordinary 3 kW request before considering this one.
export function surplusHeatRequest(s, site, t) {
  if (t.building !== 'iceProcessor' || !t.machine?.surplusHeat || !t.machine.batch?.ice ||
      productionReason(s,site,t,recipeFor(t),false,true)) return 0;
  const batch = t.machine.batch;
  const missing = batch.ice * MELTING_KELVIN - packagedIceHeat(batch);
  return Math.max(0, Math.min(SURPLUS_HEAT_RULES.maxKW, missing / ICE_HEATING_FRACTION));
}

export function surplusHeatStatus(site,t) {
  if (t?.building !== 'iceProcessor' || !t.machine) return null;
  const {maxKW} = SURPLUS_HEAT_RULES, enabled = t.machine.surplusHeat === true;
  const status = (reason,message,plannedKW=0) => ({enabled,maxKW,plannedKW,
    heatPerTick:plannedKW * ICE_HEATING_FRACTION,reason,message});
  if (!enabled) return status(null,null);
  if (!t.machine.enabled) return status('paused','Paused by player');
  if (!t.hp || t.fire) return status('unavailable','Processor unavailable');
  if (productionPowerHeld(t)) return status('power_reserve','Holding battery reserve');
  const batch = t.machine.batch;
  if (!batch.ice) return status('batch','Waiting for an operator to load ice');
  if (packagedIceHeat(batch) >= batch.ice * MELTING_KELVIN) return status('melted','Melt complete. Waiting for the operator.');
  if (!t.powered) return status('power',t.powerStatus || 'Processor has no power');
  const entity = tileEntityId(site.id,t.x,t.y,positionOf(t).z);
  const circuit = site.circuits.find(c => c.id === t.circuit);
  const kw = circuit?.iceHeaters?.find(load => load.entity === entity)?.kw;
  return kw ? status(null,null,kw) : status('waiting','Waiting for a ready processor and excess generation');
}

function storageBlock(t,s,site) {
  if (!t.machine.heatStorage) return 'off';
  if (!t.machine.enabled) return 'paused';
  if (!t.hp || t.fire) return 'unavailable';
  if (t.machine.daylightOnly && !isDay(s, site)) return 'daylight_only';
  if (productionPowerHeld(t)) return 'power_reserve';
  if (s?.jobs.some(j => j.site === site.id && sameCell(positionOf(j),positionOf(t)) &&
      !['operate','feed','hygiene'].includes(j.kind))) return 'service';
  return null;
}

function coldLoad(t) {
  const batch = t.machine.batch;
  return batch.ice ? Math.max(0,batch.ice * MELTING_KELVIN - packagedIceHeat(batch)) : 0;
}

// Labor and heat can finish on different ticks. Until the final operator
// unloads it, all the ice and its heat still belong to the committed batch.
const preparedIce = t => t?.building === 'iceProcessor' && t.machine?.batch?.ice > 0 &&
  t.machine.progress === RECIPES.iceProcessor.duration;
const automaticWait = t => t?.machine?.autoHeat && preparedIce(t) && coldLoad(t) > 0;

export function markIceReady(s, site, t, source) {
  if (!preparedIce(t) || coldLoad(t) || t.machine.iceAwaitingUnload) return;
  t.machine.iceAwaitingUnload = true;
  emitEvent(s, 'production.ice.ready', { entity: tileEntityId(site.id,t.x,t.y,positionOf(t).z),
    source, ice:t.machine.batch.ice, heat:packagedIceHeat(t.machine.batch) });
}

export function autoHeatStatus(s, site, t) {
  if (t?.building !== 'iceProcessor' || !t.machine) return null;
  const m = t.machine, enabled = m.autoHeat === true;
  const status = (phase, message) => ({ enabled, phase, message, heatRemaining: coldLoad(t),
    laborRemaining: RECIPES.iceProcessor.duration - m.progress, ratedKW: BUILDINGS.iceProcessor.demand });
  if (m.iceAwaitingUnload) return status('ready', 'Melt complete. An operator must unload the water.');
  if (!enabled) return status('off', 'An operator runs the heater.');
  if (!m.batch.ice) return status('loading', 'Waiting for an operator to load ice.');
  if (!preparedIce(t)) return status('labor', 'An operator must finish preparing the batch.');
  const block = productionReason(s, site, t, recipeFor(t), false);
  return block ? status('waiting', block.message) : status('heating', 'Heating without an operator.');
}

function releaseIceOperator(s, site, t, j) {
  const worker = s.crew.find(c => c.job === j.id);
  releaseOperation(s, j);
  if (worker) worker.activity = 'Ice processor heating automatically';
  t.machine.status = 'Heating without an operator';
  emitEvent(s, 'production.auto_heat.released', { entity: tileEntityId(site.id,t.x,t.y,positionOf(t).z),
    actor: worker?.id ?? null, job:j.id, heatRemaining:coldLoad(t) });
}

export function setAutoHeat(s, siteId, x, y, enabled, z=0) {
  const site = s.sites[siteId], t = site && tileAt(site, { x, y, z });
  if (t?.building !== 'iceProcessor' || !t.machine || typeof enabled !== 'boolean')
    return { ok:false, code:'auto_heat', message:'Select an installed ice processor.' };
  const previous = t.machine.autoHeat === true;
  if (previous === enabled) return { ok:true };
  if (enabled) t.machine.autoHeat = true;
  else delete t.machine.autoHeat;
  emitEvent(s, 'production.auto_heat.configured', { entity:tileEntityId(siteId,x,y,z), previous, enabled });
  const job = automaticWait(t) && operationAt(s, site, t);
  if (job) releaseIceOperator(s, site, t, job);
  return { ok:true };
}

// Charge an idle or already warm machine, including one on automatic
// standby. A cold load takes priority and prevents simultaneous charging.
export function heatStorageRequest(s,site,t) {
  if (t.building !== 'iceProcessor' || storageBlock(t,s,site) || coldLoad(t)) return 0;
  const {capacityKJ,maxKW,heatFraction} = HEAT_STORAGE_RULES;
  return Math.min(maxKW, (capacityKJ - (t.machine.iceStoredHeat ?? 0)) / heatFraction);
}

export function storedHeatRelease(s,site,t,directKW=0) {
  if (!t.machine?.iceStoredHeat || storageBlock(t,s,site)) return 0;
  return Math.min(t.machine.iceStoredHeat,HEAT_STORAGE_RULES.maxReleaseKJ,
    Math.max(0,coldLoad(t) - directKW * ICE_HEATING_FRACTION));
}

export function heatStorageStatus(site,t,s) {
  if (t?.building !== 'iceProcessor' || !t.machine) return null;
  const entity = tileEntityId(site.id,t.x,t.y,positionOf(t).z);
  const circuit = site.circuits.find(c => c.id === t.circuit);
  const kw = loads => loads?.find(load => load.entity === entity)?.kw ?? 0;
  const {capacityKJ,maxKW,maxReleaseKJ,heatFraction} = HEAT_STORAGE_RULES;
  const storedKJ = t.machine.iceStoredHeat ?? 0;
  const plannedKW = kw(circuit?.heatStores), releaseKJ = storedHeatRelease(s,site,t,kw(circuit?.iceHeaters));
  const reason = storageBlock(t,s,site) ?? (plannedKW || releaseKJ ? null :
    coldLoad(t) ? 'batch' : storedKJ >= capacityKJ ? 'full' : 'waiting');
  const message = {
    service:'Reserved for construction or service', daylight_only:'Waiting for local sunrise',
    off:'Heat storage is off', paused:'Paused by player', unavailable:'Processor unavailable',
    power_reserve:'Holding battery reserve', batch:'Waiting for the current batch to warm',
    full:'Heat store full', waiting:'Waiting for spare generation',
  }[reason] ?? null;
  return {enabled:t.machine.heatStorage === true,storedKJ,capacityKJ,maxKW,plannedKW,
    heatPerTick:plannedKW * heatFraction,releaseKJ,maxReleaseKJ,reason,message};
}

// An unstaffed queued operation still reserves its promised stock output. Skill
// is enforced when assigning/operating, while eligibility explains the wait.
// Withhold the operator job, not the electrical load. Standby and the two
// supplemental heat paths still consult the ordinary production blockers.
const operatorWait = t => automaticWait(t) ?
  { blockedCode:'auto_heat', message:'Heating without an operator' } : null;
export const productionBlock = (s, site, t) =>
  (productionReason(s, site, t, recipeFor(t), false) || operatorWait(t))?.message || null;
export function productionEligibility(s, site, t, recipeId) {
  const registry = recipesFor(t), recipe = recipeId === undefined ? recipeFor(t) : registry && Object.hasOwn(registry, recipeId) ? registry[recipeId] : undefined;
  const result = { recipeId: recipe?.id || recipeId || t.building, minSkill: recipe?.minSkill || 0, eligibleCrewIds: [], crewReadiness: [], availableCrewIds: [], requirements: [], blockedCode: null, message: null };
  if (!recipe || !t.machine) return { ...result, blockedCode: 'invalid_recipe', message: 'Choose a valid production recipe' };
  const minerals = mineralBalance(t.building, recipe, recipe === recipeFor(t) ? t.machine.batch : null);
  if (t.building === 'refinery') {
    const committed = !!t.machine.batch.ore;
    const profile = oreProfile(committed ? t.machine.batch : t.machine.input);
    if (profile) result.oreProfile = {
      ...profile, committed, laborRemaining: (recipe.duration - t.machine.progress) / profile.efficiency,
    };
  }
  if (minerals) result.minerals = {...minerals, ...(recipe.temperature ? {temperature:temperatureAt(site,t.x,t.y,t.z), range:recipe.temperature} : {})};
  if (t.machine.order?.mode === 'depotSupply' && depotSupplySupported(t)) result.depotSupply = depotSupplyDemand(s, site.id, t);
  if (t.machine.order?.mode === 'air' && lifeSupportSupplySupported(t)) result.lifeSupportSupply = lifeSupportSupplyDemand(s, site.id, t);
  if (waterOrder(t.machine.order?.mode) && workshopWaterSupported(t)) result.workshopWater = workshopWaterDemand(s, site.id, t);
  if (t.machine.order?.mode === 'dispatch' && dispatchSupported(site.id, t)) result.dispatchDemand = dispatchDemand(s, t);
  if (t.machine.order?.mode === 'construction' && constructionProductionSupported(t)) result.constructionDemand = constructionProductionDemand(s, site.id);
  if (t.building === 'iceProcessor' && t.machine.batch.ice) {
    const targetHeat = t.machine.batch.ice * MELTING_KELVIN;
    result.iceProcessing = { targetHeat, heatRemaining: Math.max(0, targetHeat - packagedIceHeat(t.machine.batch)),
      laborRemaining: recipe.duration - t.machine.progress, heatPerTick: BUILDINGS.iceProcessor.demand * ICE_HEATING_FRACTION };
  }
  const operators = eligibleOperators(s, site, t, recipe); result.eligibleCrewIds = operators.map(c => c.id);
  result.crewReadiness = operators.map(c => ({ id: c.id, ...workReadiness(c,s) }));
  result.availableCrewIds = result.crewReadiness.filter(c => c.available).map(c => c.id);
  const source = quantity(t.machine.batch) && recipeFor(t)?.id === recipe.id ? t.machine.batch : t.machine.input;
  const foodSources = recipe.foodKinds ? site.tiles.flatMap(tile => ['stock', 'imports'].filter(slot =>
    Object.keys(recipe.foodKinds).some(kind => foodOfKind(tile[slot], kind) > 0) && !hasOutgoingInventory(s, site.id, positionOf(tile), slot) &&
    depotWithdrawalAllowed(tile, slot, 'food') && productionHaulAllowed(s, site.id, positionOf(tile), slot, { kind: 'input', target: positionOf(t) }) &&
    (positionOf(tile).z === positionOf(t).z || crewPathToPosition(s, site, tile, [positionOf(t)]) !== null)).map(slot => ({ tile, slot }))) : [];
  const foodAllocation = foodSources.some(({ tile, slot }) => tile.crewBuffer || slot === 'stock' && tile.storage?.withdrawalReserves?.food > 0)
    ? allocateFoodWithdrawal(foodSources.map(({ tile, slot }) => ({
      capacity: haulWithdrawalBudget(tile, slot, 'food', tile[slot], outgoingWithdrawalInventory(s, site.id, positionOf(tile), slot, 'food')),
      available: Object.fromEntries(Object.keys(recipe.foodKinds).map(kind => [kind, foodOfKind(tile[slot], kind)])),
    })), Object.fromEntries(Object.entries(recipe.foodKinds).map(([kind, required]) => [kind, Math.max(0, required - foodOfKind(source, kind))]))) : null;
  const foodBudgets = new Map();
  const requirement = (resource, required, kind) => {
    const count = inv => resource === 'tools' && (recipe.repair || recipe.reclaim) ? (inv?._items || []).filter(item => reclamationItemMatches(t,recipe,item)).length : kind ? foodOfKind(inv, kind) : resource === 'food' && usesRawFood(recipe) ? rawFood(inv) : inv?.[resource] || 0;
    const delivered = count(source);
    let available = kind && foodAllocation ? foodAllocation.fulfilled[kind] || 0 : 0;
    for (const tile of kind && foodAllocation ? [] : site.tiles) {
      const stores = ['stock', 'imports'].filter(slot => count(withdrawableItemInventory(tile[slot])) > 0 && !hasOutgoingInventory(s, site.id, positionOf(tile), slot) && depotWithdrawalAllowed(tile,slot,resource) && productionHaulAllowed(s,site.id,positionOf(tile),slot,{kind:'input',target:positionOf(t)}));
      if (!stores.length) continue;
      if (positionOf(tile).z === positionOf(t).z || crewPathToPosition(s,site,tile,[positionOf(t)]) !== null) for (const slot of stores) {
        let budget = haulWithdrawalBudget(tile, slot, resource, tile[slot], outgoingWithdrawalInventory(s, site.id, positionOf(tile), slot, resource));
        const shared = kind && slot === 'stock' && tile.storage?.withdrawalReserves?.food > 0;
        if (shared && foodBudgets.has(tile)) budget = foodBudgets.get(tile);
        const n = Math.min(count(withdrawableItemInventory(tile[slot])), budget);
        if (shared) foodBudgets.set(tile, budget - Math.min(n, Math.max(0, required - delivered - available)));
        available += n;
      }
    }
    result.requirements.push({ resource, ...(kind ? { kind } : {}), required, delivered, available, missing: Math.max(0, required - delivered - available) });
  };
  for (const [resource, required] of Object.entries(recipe.input)) {
    if (resource === 'food' && recipe.foodKinds) for (const [kind, n] of Object.entries(recipe.foodKinds)) requirement(resource, n, kind);
    else requirement(resource, required);
  }
  const reason = automaticWait(t) ? productionReason(s, site, t, recipe, false) || operatorWait(t) :
    productionReason(s, site, t, recipe);
  if (reason) Object.assign(result, reason);
  else {
    const job = operationAt(s, site, t);
    if (operators.length && operators.every(c => c.job && c.job !== job?.id || c.intent)) Object.assign(result, { blockedCode: 'busy', message: 'Qualified production operators are busy' });
    else if (!result.availableCrewIds.length && !operators.some((c, i) => job?.worker === c.id && c.job === job.id && result.crewReadiness[i].blockers.every(blocker => blocker === 'assigned_job'))) {
      Object.assign(result, { blockedCode: 'operators_unavailable', message: 'Qualified production operators are not ready for work' });
    }
  }
  return result;
}
export function releaseOperation(s, j) {
  for (const c of s.crew) if (c.job === j.id) { c.job = null; c.activity = 'Production interrupted'; }
  s.jobs = s.jobs.filter(other => other.id !== j.id);
}
export function releaseOperationsAt(s, siteId, x, y,z=0) {
  for (const j of [...s.jobs]) if (j.kind === 'operate' && j.site === siteId && sameCell(positionOf(j),{x,y,z})) releaseOperation(s, j);
}
function recordConditionsBlock(s, site, tile, job) {
  if (tile?.building !== job.building || !tile?.machine?.productionConditions?.length || quantity(tile.machine.batch) ||
      productionReason(s, site, tile, recipeFor(tile), false)?.blockedCode !== 'production_conditions') return;
  emitEvent(s, 'production.conditions.blocked', { entity: tileEntityId(site.id, tile.x, tile.y, positionOf(tile).z),
    site: `site:${site.id}`, ...positionOf(tile), actor: job.worker || null, job: job.id,
    assessment: productionConditionsStatus(s, site.id, tile.x, tile.y, positionOf(tile).z) });
}
export function scheduleProduction(s, order) {
  for (const j of [...s.jobs]) if (j.kind === 'operate') {
    const site = s.sites[j.site], t = tileAt(site,positionOf(j));
    if (t.building !== j.building || productionBlock(s, site, t)) { recordConditionsBlock(s, site, t, j); releaseOperation(s, j); }
  }
  for (const site of Object.values(s.sites)) for (const t of site.tiles) if (staffed(t)) {
    initializeStorage(t); const m = t.machine, blocked = productionBlock(s, site, t);
    if (blocked) { m.status = blocked; continue; }
    let j = operationAt(s, site, t);
    if (!j) { const result = order(s, site.id, t.x, t.y, 'operate', t.building, positionOf(t).z); if (result.ok) j = result.job; else m.status = result.message; }
    if (j) m.status = j.worker ? 'Operator assigned' : j.blockedReason || 'Waiting for a production operator';
  }
}
// Recovered water enters at the existing reference energy because waste has no
// bound-water heat owner yet. Only the subsequent room/packet exchange is paid.
function packageProductionParcel(s, site, t, c, j, amount, resource = 'air') {
  const room = roomAt(site, t.x, t.y, positionOf(t).z);
  const referenceKelvin = resource === 'water' ? WATER_REFERENCE_KELVIN : GAS_REFERENCE_KELVIN;
  const heatFor = resource === 'water' ? waterParcelHeat : parcelHeat;
  const referenceHeat = heatFor(amount, referenceKelvin);
  let heat = referenceHeat;
  if (room) {
    const roomCapacity = roomHeatCapacity(room), packetCapacity = resource === 'water' ? waterCapacity(amount) : amount * GAS_HEAT_CAPACITY;
    // The sealed batch and its surroundings reach one common temperature. No gas crosses the seal.
    const ambient = roomKelvin(room);
    const finalKelvin = ambient + (referenceKelvin - ambient) * (packetCapacity / (roomCapacity + packetCapacity));
    heat = heatFor(amount, finalKelvin);
    const exchange = heat - referenceHeat;
    room.heat -= exchange;
    if (exchange > 0) site.thermal.packagingOut += exchange;
    if (exchange < 0) site.thermal.packagingIn -= exchange;
    if (exchange) refreshAtmosphere(site);
  }
  emitEvent(s, `production.${resource}.packaged`, {entity: tileEntityId(site.id,t.x,t.y,positionOf(t).z),
    actor: c.id, job: j.id, room: room ? roomEntityId(site.id, room) : null, amount, referenceHeat, heat, roomExchange: heat - referenceHeat});
  return resource === 'water' ? packagedWater(amount, heat) : packagedAir(amount, heat);
}

export function operateMachine(s, c, j, site, pathTo) {
  const t = tileAt(site,positionOf(j)), m = t.machine, blocked = productionBlock(s, site, t);
  if (blocked || t.building !== j.building) { if (m) m.status = blocked || 'Workstation replaced'; recordConditionsBlock(s, site, t, j); releaseOperation(s, j); return; }
  const recipe = recipeFor(t);
  if (!eligibleOperators(s, site, t, recipe).includes(c)) { c.job = null; j.worker = null; j.blockedReason = m.status = `Needs a Production ${recipe.minSkill || 0} operator`; return; }
  const goals = horizontalNeighbors(positionOf(t)), route = crewPathToPosition(s, site, c, goals);
  if (route === null) { c.job = null; j.worker = null; j.blockedReason = m.status = c.activity = 'Workstation route blocked'; return; }
  if (route.length) { advanceCrewRoutePositions(s, c, site, [route.at(-1)]); c.activity = `Going to ${BUILDINGS[t.building].name.toLowerCase()}`; return; }
  const melting = t.building === 'iceProcessor';
  // A delivery and power preview can wake a station after this tick's
  // allocation. It can only spend electricity actually assigned to it.
  const needsGrant = melting || m.productionStandby || m.daylightOnly;
  const allocated = needsGrant ? claimPowerWork(s, site, t) : 0;
  if (needsGrant && !allocated) return;
  if (!quantity(m.batch)) {
    const conditions = m.productionConditions?.length ? productionConditionsStatus(s, site.id, t.x, t.y, positionOf(t).z) : null;
    const request=recipe.repair||recipe.reclaim?{...recipe.input,_items:[m.input._items?.find(i=>reclamationItemMatches(t,recipe,i))]}:recipe.input;
    const batch = extract(m.input, request, usesRawFood(recipe) ? foodSelector(recipe) : false); if (!batch) return;
    m.batch = batch; if (recipeMachine(t)) m.batchRecipeId = recipe.id;
    if (m.reclaimItem) {
      emitEvent(s,'production.reclamation.committed',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),item:m.reclaimItem,recipe:recipe.id,from:{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),slot:'machine.input'}});
      delete m.reclaimItem;
    }
    m.progress = 0;
    emitEvent(s,'production.batch.started',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),actor:c.id,job:j.id,recipe:t.building,...(recipe.id ? { recipeId: recipe.id } : {}),input:batch,...(conditions ? { conditions } : {})});
  }
  // Job work is normalized to recipe units. Only the committed feed
  // affects this stroke, even if another shipment changes the waiting blend.
  const feed = t.building === 'refinery' ? oreProfile(m.batch) : null;
  const efficiency = feed?.efficiency ?? 1;
  const progress = Math.min(recipe.duration - m.progress, workRate(c, 'production') * efficiency);
  m.progress += progress;
  j.remaining = Math.max(0, recipe.duration - m.progress);
  gainExperience(c, 'production', progress / efficiency);
  c.activity = `Operating ${BUILDINGS[t.building].name.toLowerCase()}`; m.status = 'Processing with operator'; j.blockedReason = null;
  if (melting) {
    const heatBefore = packagedIceHeat(m.batch), targetHeat = m.batch.ice * MELTING_KELVIN;
    if (heatBefore < targetHeat) {
      const heatAfter = Math.min(targetHeat, heatBefore + allocated * ICE_HEATING_FRACTION);
      m.batch._iceHeat = heatAfter;
      emitEvent(s, 'production.ice.heated', { entity: tileEntityId(site.id,t.x,t.y,positionOf(t).z),
        actor: c.id, job: j.id, allocated, heatAdded: heatAfter - heatBefore, heatBefore, heatAfter, targetHeat });
      if (heatAfter < targetHeat) {
        if (automaticWait(t)) { releaseIceOperator(s,site,t,j); return; }
        m.status = `Heating ice with operator · ${(targetHeat - heatAfter).toFixed(1)} kJ remaining`;
        return;
      }
    }
  }
  if (j.remaining < 1e-9) {
    const output = melting ? packagedWater(m.batch.ice, packagedIceHeat(m.batch)) : t.building === 'waterReclaimer' ? packageProductionParcel(s, site, t, c, j, recipe.output.water, 'water') : t.building === 'galley' ? cookMeal(s,c,j,m.batch,recipe.id) : recipe.foodProcessing ? processRawFood(m.batch,recipe) : t.building === 'farm' ? recipe.id === 'legacy_crop' ? { ...recipe.output } : typedFood(recipe.outputKind, recipe.output.food) : t.building === 'artisan' ? craftKeepsake(s,c) : t.building === 'toolbench' ? finishToolBatch(s,c,recipe,m.batch) : recipe.output;
    add(m.output, t.building === 'atmosphere' ? packageProductionParcel(s, site, t, c, j, output.air) : output);
    if (recipe.foodProcessing) emitEvent(s, 'production.food.processed', { entity: tileEntityId(site.id,t.x,t.y,positionOf(t).z), workstation: tileEntityId(site.id,t.x,t.y,positionOf(t).z), actor: c.id, job: j.id, recipeId: recipe.id, input: structuredClone(m.batch), output: structuredClone(output) });
    const minerals = mineralBalance(t.building, recipe, m.batch);
    if (minerals) emitEvent(s, 'production.minerals.converted', {
      entity: tileEntityId(site.id,t.x,t.y,positionOf(t).z), actor:c.id, job:j.id,
      recipe: recipe.id ?? t.building, ...minerals, ...(feed ? {oreProfile:feed} : {}),
    });
    m.batch = {}; delete m.legacyCrop; delete m.batchRecipeId; delete m.iceAwaitingUnload; m.progress = 0; m.completed++;
    if (m.order.mode === 'batches') m.order.remaining = Math.max(0, m.order.remaining - 1);
    m.status = 'Batch complete; output awaiting haul';
    emitEvent(s,'production.batch.completed',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),actor:c.id,job:j.id,recipe:t.building,...(recipe.id ? { recipeId: recipe.id } : {}),output});
    remember(s, c, 'production-work', 'Completed a production batch for the colony.', 3); releaseOperation(s, j); c.activity = 'Production batch complete';
  }
}
export function setProductionRecipe(s, siteId, x, y, recipeId,z=0) {
  const site = s.sites[siteId], t = tileAt(site,{x,y,z}), registry = t && recipesFor(t);
  if (!registry || !t.machine || !Object.hasOwn(registry, recipeId) || registry[recipeId].selectable === false) return { ok: false, message: 'Choose an available production recipe.' };
  const m = t.machine, recipe = registry[recipeId];
  if((recipe.repair||recipe.reclaim)&&m.order.mode==='stock')return {ok:false,message:`Use a batch or continuous order for tool ${recipe.reclaim?'reclamation':'repair'}.`};
  if (m.recipeId === recipeId) { clearItemReclamation(s,siteId,t,'recipe_changed'); return { ok: true }; }
  const previous = m.recipeId;
  // Keep compatible waiting stock up to the next recipe's two-batch buffer.
  // Everything else is still physical inventory and can be hauled from here.
  const retained = {}, kinds = {};
  for (const [resource, n] of Object.entries(recipe.input)) {
    if (resource === 'food' && recipe.foodKinds) {
      for (const [kind, required] of Object.entries(recipe.foodKinds)) {
        const amount = Math.min(foodOfKind(m.input, kind), required * 2);
        if (amount > 0) kinds[kind] = amount;
      }
      const amount = Object.values(kinds).reduce((sum, n) => sum + n, 0); if (amount) retained.food = amount;
    } else if (resource === 'tools' && (recipe.repair || recipe.reclaim)) {
      const items = (m.input._items || []).filter(item => toolRecipeAcceptsItem(recipe,item)).slice(0,n*2);
      if (items.length) { retained.tools = items.length; retained._items = items; }
    } else {
      const amount = Math.min(resource === 'food' ? rawFood(m.input) : m.input[resource] || 0, n * 2);
      if (amount) retained[resource] = amount;
    }
  }
  const waiting = {...m.input}, keep = extract(waiting, retained, retained.food ? { rawOnly: true, ...(recipe.foodKinds ? { foodKinds: kinds } : {}) } : false);
  if (!keep) return { ok: false, message: 'Waiting inputs changed; retry recipe selection.' };
  clearItemReclamation(s,siteId,t,'recipe_changed');
  spill(t, waiting); m.input = keep; m.recipeId = recipeId;
  for (const c of s.crew) {
    const intent = c.intent, target = intent?.destination;
    if (c.site === siteId && !c.carry && intent?.type === 'haul' && target?.kind === 'input' && sameCell(target.target, {x,y,z})) c.intent = null;
  }
  if (!quantity(m.batch)) releaseOperationsAt(s, siteId, x, y, z);
  m.status = quantity(m.batch) ? 'Recipe selected; finishing current batch' : 'Recipe selected; waiting for ingredients';
  emitEvent(s, 'production.recipe.selected', { entity: tileEntityId(siteId,x,y,z), previous, recipeId, batchRecipeId: m.batchRecipeId || null });
  return { ok: true };
}
export function setProductionOrder(s, siteId, x, y, mode, limit,z=0) {
  const site = s.sites[siteId], t = tileAt(site,{x,y,z});
  if (!t || !staffed(t) || !t.machine || !PRODUCTION_MODES.includes(mode) || !Number.isInteger(limit) || limit < 0 || limit > 1000) return { ok: false, message: 'Choose a valid production order and a whole-number amount from 0 to 1000.' };
  if (mode === 'air' && !lifeSupportSupplySupported(t)) return { ok: false, code: 'air_production_owner', message: 'Supply life support from an atmosphere processor.' };
  if (mode === 'depotSupply' && !depotSupplySupported(t)) return { ok: false, code: 'depot_supply_owner', message: 'Refill a depot from an ice processor, water reclaimer or atmosphere processor.' };
  if (mode === 'waterDispatch' && !waterDispatchSupported(siteId, t)) return { ok: false, code: 'water_dispatch_owner', message: 'Supply workshop and flight water from a home ice processor or water reclaimer.' };
  if (mode === 'water' && !workshopWaterSupported(t)) return { ok: false, code: 'water_production_owner', message: 'Supply workshop water from an ice processor or water reclaimer.' };
  if (mode === 'dispatch' && (!dispatchSupported(siteId, t) || limit !== 0)) return { ok: false, code: 'dispatch_production_owner', message: 'Supply flights from a home atmosphere processor, farm or fuel synthesizer with a zero fixed limit.' };
  if (mode === 'construction' && (!constructionProductionSupported(t) || limit !== 0)) return {ok:false,code:'construction_production_owner',message:'Supply construction from a refinery or fabricator with a zero fixed limit.'};
  const selected=recipeFor(t,'selected');
  if(mode==='stock'&&(selected.repair||selected.reclaim))return {ok:false,message:`Use a batch or continuous order for tool ${selected.reclaim?'reclamation':'repair'}.`};
  const m = t.machine, before = {...t.machine.order}; clearItemReclamation(s,siteId,t,'order_changed'); m.order = { mode, limit: ['continuous','construction','dispatch'].includes(mode) ? 0 : limit, remaining: mode === 'batches' ? limit : 0, priority: m.order.priority };
  if (!wanted(s, site, t)) releaseOperationsAt(s, siteId, x, y, z);
  m.status = quantity(m.batch) ? 'Order changed; retaining current batch' : 'Production order updated';
  emitEvent(s,'production.order.configured',{entity:tileEntityId(siteId,x,y,z),site:`site:${siteId}`,before,after:{...m.order}}); return { ok: true };
}
export function setProductionPriority(s, siteId, x, y, priority,z=0) {
  const site = s.sites[siteId], t = tileAt(site,{x,y,z});
  if (!t || !staffed(t) || !t.machine || ![1, 3, 5].includes(priority)) return { ok: false, message: 'Choose a workstation and a valid work priority.' };
  t.machine.order.priority = priority; const j = operationAt(s, site, t); if (j) j.priority = priority; return { ok: true };
}
export function validateOriginalWorkshopSupplies(s) {
  if (s.version < 157 && Object.values(s.sites || {}).some(site => Array.isArray(site?.tiles) && site.tiles.some(t => t?.machine?.order?.mode === 'depotSupply')))
    throw new Error('Depot refill production is not valid in this older save.');
  if (s.version < 147 && Object.values(s.sites || {}).some(site => Array.isArray(site?.tiles) && site.tiles.some(t => t?.machine?.order?.mode === 'waterDispatch')))
    throw new Error('Workshop and flight water production is not valid in this older save.');
  if (s.version < 132 && Object.values(s.sites || {}).some(site => Array.isArray(site?.tiles) && site.tiles.some(t => ['water', 'air'].includes(t?.machine?.order?.mode))))
    throw new Error('Workshop supply production is not valid in this older save.');
}
export function validateOriginalDispatchProduction(s) {
  if (s.version < 131 && Object.values(s.sites || {}).some(site => Array.isArray(site?.tiles) && site.tiles.some(t => t?.machine?.order?.mode === 'dispatch')))
    throw new Error('Flight production is not valid in this older save.');
}
export function validateOriginalConstructionProduction(s) {
  if (s.version <= 108 && Object.values(s.sites || {}).some(site => Array.isArray(site?.tiles) && site.tiles.some(tile => tile?.machine?.order?.mode === 'construction'))) throw new Error('Construction production is not valid in this older save.');
}
export function validateProduction(s) {
  const seen = new Set();
  for (const site of Object.values(s.sites)) for (const t of site.tiles) {
    if (t.machine?.order?.mode === 'depotSupply' && !depotSupplySupported(t)) throw new Error('Depot refill production needs a water or atmosphere processor.');
    if (t.machine?.order?.mode === 'air' && !lifeSupportSupplySupported(t)) throw new Error('Life support production needs an atmosphere processor.');
    if (t.machine?.order?.mode === 'waterDispatch' && !waterDispatchSupported(site.id, t)) throw new Error('Workshop and flight water production needs a home ice processor or water reclaimer.');
    if (t.machine?.order?.mode === 'water' && !workshopWaterSupported(t)) throw new Error('Workshop water production needs an ice processor or water reclaimer.');
    if (t.machine?.order?.mode === 'dispatch' && !dispatchSupported(site.id, t)) throw new Error('Flight production needs a home atmosphere processor, farm or fuel synthesizer.');
    if (t.machine?.order?.mode === 'construction' && !constructionProductionSupported(t)) throw new Error('Construction production requires a refinery or fabricator.');
    if (!staffed(t)) continue;
    const m = t.machine, o = m.order;
    if(t.building==='galley'&&(preparedFood(m.input)>0||preparedFood(m.batch)>0||rawFood(m.output)>0))throw new Error('Invalid galley food state.');
    if (recipeMachine(t)) {
      const registry = recipesFor(t), selected = registry[m.recipeId];
      if (typeof m.recipeId !== 'string' || !Object.hasOwn(registry, m.recipeId) || selected.selectable === false) throw new Error('Invalid selected production recipe.');
      if (quantity(m.batch) ? typeof m.batchRecipeId !== 'string' || !Object.hasOwn(registry, m.batchRecipeId) : m.batchRecipeId !== undefined) throw new Error('Invalid committed production recipe.');
      if (usesRawFood(selected)) {
        if (preparedFood(m.input) > 0 || preparedFood(m.batch) > 0) throw new Error('Invalid raw recipe ingredients.');
        if (selected.foodKinds && foodLots(m.input).some(lot => !selected.foodKinds[lot.kind || 'ration']) || selected.foodKinds && Object.entries(selected.foodKinds).some(([kind, n]) => foodOfKind(m.input, kind) > n * 2 + 1e-9)) throw new Error('Invalid selected recipe ingredients.');
        if (quantity(m.batch) && planFoodSelection(m.batch, recipeFor(t).input.food, foodSelector(recipeFor(t))) === null) throw new Error('Invalid committed recipe ingredients.');
      }
    } else if (m.recipeId !== undefined || m.batchRecipeId !== undefined) throw new Error('Recipe selection on unsupported machine.');
    const selected=recipeFor(t,'selected'),active=recipeFor(t);
    if (selected.foodProcessing) {
      if ([m.input,m.batch,m.output].some(inv => !validFoodLots(inv)) || foodLots(m.output).some(lot => lot.meal || lot.kind !== selected.outputKind) || resourceEntries(m.output).some(([r]) => !Object.hasOwn(selected.output, r))) throw new Error('Invalid processed food output.');
      if (quantity(m.batch)) processRawFood(m.batch, active);
    }
    if((selected.repair||selected.reclaim)&&o?.mode==='stock')throw new Error(`Invalid ${selected.reclaim?'reclamation':'repair'} stock target.`);
    if((active.repair||active.reclaim)&&quantity(m.batch)&&(!validItemLots(m.batch,true)||m.batch.tools!==1||m.batch._items?.length!==1||!toolRecipeAcceptsItem(active,m.batch._items[0])||Object.entries(active.input).some(([r,n])=>m.batch[r]!==n)||resourceEntries(m.batch).some(([r,n])=>active.input[r]!==n)))throw new Error(`Invalid committed tool ${active.reclaim?'reclamation':'repair'}.`);
    if (!o || !PRODUCTION_MODES.includes(o.mode) || !Number.isInteger(o.limit) || o.limit < 0 || o.limit > 1000 || !Number.isInteger(o.remaining) || o.remaining < 0 || o.remaining > o.limit || (o.mode !== 'batches' && o.remaining !== 0) || (['continuous','construction','dispatch'].includes(o.mode) && o.limit !== 0) || ![1, 3, 5].includes(o.priority) || !Number.isSafeInteger(m.completed) || m.completed < 0) throw new Error('Invalid production order.');
  }
  for (const j of s.jobs.filter(j => j.kind === 'operate')) {
    const site = s.sites[j.site], t = tileAt(site,positionOf(j)), key = `${j.site}/${cellKey(positionOf(j))}`;
    if (!staffed(t) || t.building !== j.building || seen.has(key) || quantity(j.cost) || quantity(j.materials) || j.sources.length || j.work !== recipeFor(t).duration || Math.abs(j.remaining - (j.work - t.machine.progress)) > 1e-7 || j.priority !== t.machine.order.priority) throw new Error('Invalid production assignment.');
    seen.add(key);
  }
}
