import { updateBiofilters } from './pest-control.js';
import { depotWithdrawalBudget } from './depot-reserves.js';
import { initializeSeasonCalendar, emitSeasonTransitions } from './planet-seasons.js';
import { validateOriginalSeasons, validateSeasons } from './season-persistence.js';
import { validateOriginalReactorReserves, validateReactorReserves } from './reactor-reserve-persistence.js';
import { validateOriginalJobSupplyAssistance, validateJobSupplyAssistance } from './job-supply-persistence.js';
import { initializeDaylightCalendar, emitDaylightTransitions } from './daylight.js';
import { validateOriginalCrewShifts, validateCrewShifts } from './crew-shift-persistence.js';
import { crewShiftSnapshot, emitCrewShiftTransitions, crewOffShift } from './crew-shifts.js';
import { validateOriginalCrewBuffers, validateCrewBuffers } from './crew-buffer-persistence.js';
import { validateOriginalDepotReserves, validateDepotReserves } from './depot-reserve-persistence.js';
import { updateProductionPowerReserves } from './production-power-reserve.js';
import { validateOriginalProductionPowerReserve, validateProductionPowerReserves } from './production-power-reserve-persistence.js';
import { validateOriginalDaylightCalendar, migrateDaylightCalendar, validateDaylightCalendar } from './daylight-persistence.js';
import { isResourceRelocation, resourceRelocationGoals, resourceRelocationStatus, completeResourceRelocation, resourceRelocationCancelled } from './resource-relocation.js';
import { validateResourceRelocations, normalizePileHolds } from './resource-relocation-persistence.js';
import { isItemRelocation, itemRelocationGoals, itemRelocationStatus, completeItemRelocation, relocationCancelled } from './item-relocation.js';
import { validateOriginalConstructionOutputs, validateOriginalItemRelocations, validateItemRelocations } from './item-relocation-persistence.js';
import { recordConstructionOutputReservations } from './construction-output.js';
import { validateOriginalItemReclamation, validateItemReclamation } from './item-reclamation-persistence.js';
import { initializeWaterVapor, updateWaterVapor, validateWaterVapor } from './water-vapor.js';
import { initializeGasWork, legacyGasWorkShadow, validateGasWork } from './gas-compression.js';
import { initializeGasHeat } from './gas-thermal.js';
import { sectorDefinition, sectorSiteId } from './sector-sites.js';
import { createSectorSite } from './sector-generation.js';
import { surveyedSectorStatus, sectorKitRequired, SECTOR_SAVE_HEADROOM } from './sector-travel.js';
import { expandedSiteLayout } from './world-generation.js';
import { seedNaturalLiquids, validateEnvironment } from './environment.js';
import { prepareSatelliteJob, completeSatelliteJob, validateSatellites } from './satellites.js';
import { MAX_SAVE_BYTES } from './data.js';
import { MAX_CREW, validCrewId } from './crew-identity.js';
import { physiologyStatus } from './crew-physiology.js';
import { gateOriginalPhysiology, migratePhysiology, validatePhysiology } from './crew-physiology-persistence.js';
import { onwardStatus, fundOnward } from './onward-travel.js';
import { validateOnward } from './onward-persistence.js';
import { gateOriginalReturnFreight, validateSupplyRun } from './supply-persistence.js';
import { gateOriginalSupplyReturns, validateSupplyPolicies } from './supply-policy-persistence.js';
import { updateExtractionOrders, extractionJobValid, completeExtractionOrder, cancelExtractionOrderJob } from './extraction-orders.js';
import { updateCultivationOrders, completeCultivationOrder, cancelCultivationOrderJob } from './cultivation-orders.js';
import { gateOriginalCultivationOrders, validateCultivationOrders } from './cultivation-orders-persistence.js';
import { validateOriginalGrainMilling } from './grain-milling-persistence.js';
import { usesRawFood } from './food-processing.js';
import { constructionPlacement, constructionWorkReady, workPlacement } from './construction-placement.js';
import { updateConstructionPlans } from './construction-plans.js';
import { validateConstructionPlans } from './construction-plans-persistence.js';
import { validateOriginalWaterRecovery } from './water-recovery-persistence.js';
import { validateOriginalHydration, migrateHydration, validateHydration } from './hydration-persistence.js';
import { HYDRATION, initializeHydration, decayHydration, drinkingGoals, drinkFromTile, hydrationSupplyAllowed, hydratePatient, hydrationCareReady, completeHydrating, prepareHydrationCare, reconcileHydrationCare } from './hydration.js';
import { validateExtractionOrders } from './extraction-orders-persistence.js';
import { validateProductionLinks } from './production-links-persistence.js';
import { validateProductionConditions } from './production-conditions-persistence.js';
import { validateCrewAreas } from './crew-areas-persistence.js';
import { validateDepotItemFilters } from './depot-filter-persistence.js';
import { validateDepotFoodAndOreFilters } from './depot-food-filter-persistence.js';
import { validateDepotWithdrawalHolds } from './depot-hold-persistence.js';
import { validateLayerThermal } from './layer-thermal-save.js';
import { validateOriginalMinerals } from './mineral-persistence.js';
import { validateOriginalToolReclamation } from './tool-reclamation-persistence.js';
import { validateOriginalItemHolds } from './item-hold-persistence.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { crewJobAreaStatus, prepareCrewAreaWork, releaseCrewAreaWork, shelterActiveHere } from './crew-areas.js';
import { syncCrewShelterLocation, deferCrewShelter, actCrewShelter } from './crew-shelter.js';
import { updateSupplyPolicies } from './supply-policies.js';
import { validateChronicle } from './chronicle.js';
import { startSupplyRun as beginSupplyRun, cancelSupplyRun as stopSupplyRun, updateSupplyRun, interruptSupplyRun } from './supply-runs.js';
import { prepareTradeJob, completeTradeJob, updateTrade, validateTrade } from './trade.js';
import { updatePopulation, validatePopulation } from './population.js';
import {MATERIALS} from './material-data.js';
import {structuralBuilding,repairSpec,layerRepairAvailable,resetLayerHistory,materialId,installMaterial,clearMaterial,dismantleRefund,rejectLegacyMaterials,validateMaterials} from './materials.js';
import {makeRegion,generatedLayout,siteDefinition,siteDefinitions,routeDefinition,siteKind,settlementSite,validateRegion,migrateRegion} from './region.js';
import {TOOL_RECIPES} from './tool-data.js';
import {workEffort,advanceToolPickup,clearToolPickup,validateToolPickups,rejectLegacyEquipment} from './tools.js';
import {riserKind,utilityAt,commissionUtility,utilityWorkReady,completeUtilityWork,configureUtility,validateUtilityState,validateUtilityJobs,UTILITY_WORK} from './utility-links.js';
import { walkingNeighbors, commissionStairwell, supportedFloor, stairAt, stairWorkBlock, completeStairWork, validateStairJobs, STAIR_WORK } from './vertical.js';
import { validateHazardLocations, migrateHazardLocations } from './hazard-locations.js';
import { validateRoomLocations, migrateRoomLocations, roomCellKey, roomCellPosition, validateDesignationLocations, migrateDesignationLocations } from './room-locations.js';
import { validateAirlockLocations, migrateAirlockLocations, airlockCells } from './airlock-locations.js';
import { validateAnimalLocations, migrateAnimalLocations } from './animal-locations.js';
import { validateCrewLocations, migrateCrewLocations, validCrewPosition } from './crew-locations.js';
import { positionOf, cellKey, horizontalNeighbors } from './spatial.js';
import { crewPathToPosition, animalPathToPosition, animalPassablePosition, passablePosition, pathToPosition } from './navigation.js';
import { stepAsideFromDoor } from './doorway-clearance.js';
import { debrisHazard, debrisProtection, dueDebrisCover, takeDebrisCover } from './debris-cover.js';
import { advanceCrewRoutePositions } from './crew-traversal.js';
import { FLORA, CULTIVATION } from './flora-data.js';
import { initializeFlora, initializeCultivation, updateFlora, floraId, floraBiomass, consumeLichen, lichenCutEligibility, lichenJobValid, validSavedLichenCut, completeLichenCut, gatheringEligibility, gatheringJobValid, completeGathering, plantingEligibility, wateringEligibility, cultivationJobValid, completePlanting, completeWatering, validateFlora, validateCultivation } from './flora.js';
import { initializeAnimalHealth, injureAnimal, updateAnimalHealth, animalTreatmentEligibility, animalTreatmentReady, completeAnimalTreatment, validateAnimalHealth } from './animal-health.js';
import { animalTraits, initializeAnimalTraits, validateAnimalTraits } from './animal-traits.js';
import { BUTCHERY, initializeAnimalDeaths, registerAnimalDeath, carcassPosition, dispatchEligibility, dispatchJobValid, butcheryEligibility, discardEligibility, dispatchJob, carcassJob, requestDispatch, requestButchery, requestDiscard, releaseCarcass, reconcileCarcasses, updateCarcasses, actCarcass, completeDispatch, completeCarcass, validateCarcasses } from './animal-carcasses.js';
import { immobile } from './mobility.js';
import { isLivestock, livestockDef, VETERINARY } from './livestock-data.js';
import { CROPS, MEAL_RECIPES, FOOD_KINDS, MILLING_RECIPES } from './food-data.js';
import { GRID, neighbors, distance, tileAt } from './geometry.js';
import { validateDeckState, migrateDeckZero } from './deck-state.js';
import { validateShipmentLocations, migrateShipmentLocations, validShipmentPosition } from './shipment-locations.js';
import { tileAt as shipmentTile, sameCell } from './spatial.js';
import { prepareAirlocks, gateAirlocks, reconcileAirlocks, cancelAirlock, invalidateAirlockPart } from './airlocks.js';
import { initializeAirlocks, validateAirlocks } from './airlock-persistence.js';
import { advanceCrewRoute, continueCrewTraversal } from './crew-traversal.js';
import { suitSupplyGoals, refillSuitFromSupply } from './suit-supply.js';
import { airlockControlOwner } from './airlock-access.js';
import { validateFreightState, validateOriginalRemoteFreight, validateOriginalFlightAir } from './freight-persistence.js';
import { isFreightJob, freightRequest, reserveFreight, freightOrdered, completeFreight, freightCancellation, freightWorkValid } from './freight.js';
import { expeditionLaunchBlock, selectExpeditionCrew, expeditionCrewCountAllowed } from './expedition-readiness.js';
import { validateBreakers } from './breakers.js';
import { validateFuses } from './fuses.js';
import { FUSE_REPLACEMENT_COST, FUSE_REPLACEMENT_WORK, isProtectionDevice } from './power-protection.js';
import { fuseReplacementReady, completeFuseReplacement, validateFuseWork, rejectLegacyFuses } from './fuse-work.js';
import { initializePlumbing, newWaterPipe, waterEquipment, flowPlumbing, operatePlumbing, removePlumbing, validatePlumbing } from './plumbing.js';
import { initializeGasNetworks, initializeGasExhaust, newPipe, gasEquipment, updateGasNetworks, removeGas, validateGasNetworks } from './gas-networks.js';
import { initializeLiquids, flowLiquids, pumpLiquids, validateLiquids } from './liquids.js';
import { initializeReactors, updateReactorCooling, releaseReactorHeat, validateReactors } from './reactors.js';
import { FIRE, initializeFire, updateFire, prepareFire, fireJobValid, extinguish, evadeFire, validateFire } from './fire.js';
import { transportJob, requestTransport, transportRoute, releaseTransport, reconcileTransport, heldForTransport, actTransport, completeTransport, validateTransport } from './animal-transport.js';
import { initializeBreeding, updateBreeding, validateBreeding, adult } from './breeding.js';
import { passable, pathTo, crewPathTo, animalPassable, animalPath } from './navigation.js';
export { passable, pathTo } from './navigation.js';
import { pastureSnapshot, recordPastureChanges, moveAnimal, validatePastures, pastureRegions } from './pastures.js';
import { initializeHusbandry, animalJob, animalJobValid, animalForJob, assignAnimal, animalPolicy, prepareHusbandry, completeAnimalJob, moveAssignedAnimal, animalCondition, validateHusbandry } from './husbandry.js';
import { openMeal, eatPortion, publicMealInventory, publicMealAvailable } from './meals.js';
import { initializeWater, validateWater } from './water.js';
import { extractionStatus, extractTile, reserveBlocksBuilding } from './extraction.js';
import { initializePossessions, validatePossessions, dropPossession } from './possessions.js';
import { validOreLots } from './ore-lots.js';
import { validItemLots, itemOwners } from './item-lots.js';
import { capture, emitEvent, emitItemMovement, tileEntityId, habitatSnapshot, recordHabitatChanges } from './telemetry.js';
import { initializeComfort, validateComfort, experienceComfort } from './comfort.js';
import { initializeHousing, reconcileHousing, validateHousing, gateOriginalHousing, bunkSite, bunkAccessible, ownsBunk, housingObstruction, rememberHousingSleep } from './housing.js';
import { initializeDesignations, validateDesignations, livingAllowed, roomBenefit } from './rooms.js';
import { initializeHygiene, hygienePatient, hygieneReady, completeHygiene, prepareHygiene, reconcileHygiene, validateHygiene, HYGIENE_WORK, HYGIENE_RETRY } from './hygiene.js';
import { initializeSanitation, digestPortion, dropSanitation, updateSanitation, useSanitation, validateSanitation } from './sanitation.js';
import { initializeFood, updateFood, validateFood, preserveOpenedMeal, dropOpenedMeals } from './spoilage.js';
import { validFoodLots, foodAge, foodOfKind, rawFood } from './food-lots.js';
import { initializeThermal, updateThermal, validateThermal, thermalSafe, thermalExposure } from './thermal.js';
import { initializeWaterThermal, MELTING_KELVIN } from './water-thermal.js';
import { validateStorage } from './storage.js';
import { initializeProduction, productionBlock, operateMachine, validateProduction, validateOriginalConstructionProduction, validateOriginalDispatchProduction, validateOriginalWorkshopSupplies, recipeFor } from './production.js';
import { closePowerWork } from './power-work.js';
import { releaseRescue, initializeNursing, prepareNursing, reconcileNursing, rescue, dependentCare, needsNursing, feedPatient, completeFeeding, validateNursing } from './nursing.js';
import { initializeMedicine, injure, prepareMedicine, treatmentPatient, treatmentReady, completeTreatment, medicalRest, validateMedicine } from './medicine.js';
import { VERSION, RESOURCES, BUILDINGS, SITES, CREW_NAMES, ROLES, RECIPES, SHUTTLE_FITS } from './data.js';
import { LABORS, initializeCrew, laborFor, airThreshold, availableForWork, workRate, gainExperience, remember, updateMorale } from './crew.js';

import { packagedIceHeat, validPackagedAir, validPackagedIce, validPackagedWater } from './packaged-water.js';
import { validSuitHeat } from './suit-thermal.js';
import { add, addCounts, extract, resourceEntries, take, spill, initializeStorage, stores, syncResources, spend, quantity } from './inventory.js';
import { updateIndustry, priorityAirWork, haul, spillStorage, CARRY_CAPACITY, OUTPUT_CAPACITY } from './industry.js';

import { siteWorkAllowed, reserveConstruction, materialsReady, materialRoute, materialObstruction, fetchMaterials, cancelMaterials, dropCarriedMaterials } from './construction.js';

import { settleQuickDoors, validatePressureDoors, updateRooms, roomAt, initializeAtmosphere, fillRoom, refreshAtmosphere, updateAtmosphere, breathable, breatheBatch, GASES, gasAmount, refreshRoom, SUIT_PER_POINT } from './atmosphere.js';
export { updateRooms, roomAt } from './atmosphere.js';

import { isDay, updatePower, refreshPower, refreshStandbyPower, initializePower, initializeElectrical, dismantleHeatStore, releaseBatteryEnergy, BATTERY_CAPACITY, CELL_CHARGE, CELL_INSTALL_WORK, validatePower } from './power.js';
import { initializeReliability, maintainable, completeService, recordOperation, updateDebris, updateHerdWarning, scheduleMaintenance, validateReliability } from './maintenance.js';
import { initializeShuttle, routeTime, routeFuel, haulSalvage, boardShuttle, returnWalk, dockAt, validateShuttle, returnCrewIds, returnCrewMembers, allReturnTravelersDead } from './expedition.js';
import { initializeOutpostState, validateOutpostState } from './outpost-persistence.js';
import { isResident, residentSite, shuttlePresence } from './outposts.js';
import { initializePreflight, planDeparture, loadingCost, updateDeparture, walkToDeparture, boardingDeparture, tryDeparture, spendReturnFuel, deployKit, validatePreflight } from './preflight.js';
import { initializeCrewLife, prepareDowntime, prepareCrewDowntime, leisure, updateCrewLife, validateCrewLife } from './crew-life.js';
export { isDay, updatePower } from './power.js';

export const key = (x, y) => `${x},${y}`;
export const at = tileAt;
export const inside = (site, x, y) => !!tileAt(site, x, y);
export { neighbors } from './geometry.js';

export function random(s) {
  let x = s.rng | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  s.rng = x >>> 0; return s.rng / 4294967296;
}
function createSite(id, size, kind=id) {
  return { id, kind, size, levels: [{ z: 0, name: 'Landing deck' }], verticalLinks: [], utilityLinks: [], air: 0, power: { output: 0, demand: 0, battery: 0, capacity: 0 }, rooms: [], explored: id === 'surface' || id === 'wreck', tiles: Array.from({ length: size * size }, (_, i) => ({ x: i % size, y: Math.floor(i / size), z: 0, terrain: id === 'surface' ? 'ground' : 'void', building: null, hp: 100, drop: null, variant: i % 4, powered: false, cable: null })) };
}
export function createGame(seed = 74219, {regionSchema=3} = {}) {
  const s = { version: VERSION, grid: GRID, seed, rng: seed || 1, tick: 0, nextId: 1, resources: { alloy: 36, ore: 0, components: 3, food: 24, water: 40, fuel: 14, cells: 0, air: 160, medicine: 4, waste: 0, fertilizer: 8, keepsakes: 0, ice: 0, tools: 0 }, sites: {}, crew: [], creatures: [], anomaly: null, jobs: [], log: [], mission: null, stats: { built: 0, mined: 0, returned: 0, solarCells: 0, trapped: 0 }, comet: { arrives: 180, leaves: 480 }, flags: {}, objectives: {} };
  const ground = s.sites.surface = createSite('surface', 26);
  for (const t of ground.tiles) {
    const edge = t.x < 4 || t.y < 3 || t.x > 20 || t.y > 20;
    t.variant = Math.floor(random(s) * 4);
    if (random(s) < (edge ? .36 : .08)) t.terrain = random(s) < .35 ? 'ore' : 'rock';
  }
  for (let y = 5; y <= 16; y++) for (let x = 5; x <= 18; x++) { const t = at(ground, x, y); t.terrain = 'ground'; }
  // Derive the hull from every edge of the usable floor cells. This also
  // encloses the staggered edges at odd and even columns without corner gaps.
  const habitat = ground.tiles.filter(t => t.x >= 7 && t.x <= 13 && t.y >= 7 && t.y <= 11);
  const interior = new Set(habitat.map(t => key(t.x, t.y)));
  for (const t of habitat) t.terrain = 'floor';
  for (const t of habitat) for (const [x, y] of neighbors(t.x, t.y)) {
    if (interior.has(key(x, y))) continue;
    const hull = at(ground, x, y); hull.terrain = 'floor'; hull.building = 'wall';
  }
  at(ground, 10, 12).building = 'door';
  const initial = [[7, 7, 'scrubber'], [9, 7, 'bunk'], [10, 7, 'bunk'], [11, 7, 'bunk'], [12, 7, 'bunk'], [13, 7, 'battery'], [7, 9, 'farm'], [8, 10, 'stockpile'], [13, 10, 'refinery'], [7, 14, 'solar'], [8, 14, 'solar'], [9, 14, 'solar'], [16, 11, 'shuttle']];
  for (const [x, y, b] of initial) at(ground, x, y).building = b;
  for (const [x, y] of [[4, 10], [4, 11], [3, 12], [17, 7], [18, 8], [19, 8]]) at(ground, x, y).terrain = 'ore';
  for (const t of ground.tiles) if (t.terrain === 'ground' && !t.building && t.variant === 2) t.lichen = 60;
  for (const [i, x, y] of [[0, 6, 16], [1, 8, 17], [2, 10, 18]]) { at(ground, x, y).terrain = 'ground'; at(ground, x, y).lichen = 90; s.creatures.push({ id: `grazer-${i}`, species: 'bristleback', site: 'surface', x, y, z: 0, health: 100, fed: 65, age: 0 }); }
  for (const [i, x, y] of [[0, 12, 18], [1, 14, 18]]) { const tile=at(ground,x,y);tile.terrain='ground';tile.building=null;s.creatures.push({id:`glazefoot-${i}`,species:'glazefoot',site:'surface',x,y,z:0,health:100,fed:65,age:0}); }
  s.crew = CREW_NAMES.map((name, i) => ({ id: `crew-${i}`, name, role: ROLES[i], color: ['#dfb06d', '#8dccc3', '#e89577', '#9cb778', '#a6a6de', '#df99ad', '#b4c0c8'][i], site: 'surface', x: 8 + i % 5, y: 9 + Math.floor(i / 5), z: 0, health: 100, hunger: 90, energy: 90, oxygen: 100, job: null, activity: 'Settling in', skill: 1 + (i % 3) * .25 }));
  s.crew.forEach(initializeCrew); initializeCrewLife(s); initializeMedicine(s); initializeNursing(s); initializeHydration(s);
  const wreck = s.sites.wreck = createSite('wreck', 18);
  // The exposed wreck and collector platform use joined hex disks; their
  // decks remain decompressed, with continuous routes from the fixed docks.
  for (const t of wreck.tiles) if (Math.min(distance([t.x,t.y],[6,8]), distance([t.x,t.y],[11,8])) <= 4) {
    t.terrain = 'deck';
    if ((t.y === 4 || t.x === 15) && t.x !== 8) t.building = 'wall';
  }
  for (const [x, y] of [[5, 6], [7, 7], [12, 6], [12, 10], [8, 10]]) at(wreck, x, y).building = 'salvage';
  at(wreck, 4, 11).building = 'dock';
  const comet = s.sites.comet = createSite('comet', 18);
  for (const t of comet.tiles) if (distance([t.x,t.y], [8,9]) <= 5) t.terrain = 'ice';
  at(comet, 5, 10).building = 'dock';
  for (const [x, y] of [[8, 7], [10, 8], [11, 10], [8, 11]]) at(comet, x, y).building = 'volatile';
  const solar = s.sites.solar = createSite('solar', 18);
  for (const t of solar.tiles) if (Math.min(distance([t.x,t.y],[6,9]), distance([t.x,t.y],[10,9])) <= 2) t.terrain = 'deck';
  at(solar, 5, 10).building = 'dock'; at(solar, 10, 8).building = 'collector';
  s.region=makeRegion(seed,false,regionSchema); initializeDaylightCalendar(s); initializeSeasonCalendar(s);
  for(const def of Object.values(s.region.sites))if(!Object.hasOwn(s.sites,def.id)){
    const site=s.sites[def.id]=createSite(def.id,def.size,def.kind),layout=generatedLayout(def);
    for(let i=0;i<site.tiles.length;i++)Object.assign(site.tiles[i],layout[i]);
  }
  if(s.region.schema===3)for(const def of Object.values(s.region.sites)){
    const site=s.sites[def.id];if(site.size===def.size)continue;
    const expanded=expandedSiteLayout(def,s.region.planets[def.planetId].world,site.tiles,site.size);
    site.size=def.size;site.tiles=expanded.tiles;
    for(const [i,animal] of expanded.wildlife.entries())s.creatures.push({id:`wild-${site.id}-${i}`,species:animal.species,site:site.id,x:animal.x,y:animal.y,z:0,health:100,fed:65,age:0});
  }
  log(s, 'Kepler’s Rest established. Seven crew. One small foothold.', 'good');
  log(s, 'Relay K-07 detected in near orbit. Its components could transform this colony.', 'discovery');
  updateRooms(ground); ground.rooms.forEach(r => fillRoom(r)); updateRooms(ground);
  for (const site of Object.values(s.sites)) { initializeAtmosphere(site); site.tiles.forEach(initializeStorage); initializePower(s, site, site.id === 'surface' ? 100 : 0); }
  initializeFlora(s,{seedEdibles:true});
  initializeReliability(s); initializeShuttle(s); initializePreflight(s); initializeThermal(s); initializeFood(s); initializeSanitation(s); initializeHygiene(s); initializeDesignations(s); initializeHousing(s); initializeComfort(s); initializePossessions(s); initializeWater(s); initializeHusbandry(s); initializeBreeding(s); initializeAnimalHealth(s); initializeFire(s); initializeReactors(s); initializeLiquids(s); initializeCultivation(s); initializeGasNetworks(s); initializePlumbing(s);
  initializeAnimalTraits(s); initializeAnimalDeaths(s); initializeProduction(s); initializeOutpostState(s); initializeAirlocks(s);
  if(s.region.schema===3)for(const site of Object.values(s.sites))seedNaturalLiquids(site);
  initializeWaterVapor(s);
  add(at(ground, 8, 10).stock, s.resources); syncResources(s);
  return s;
}
export function log(s, message, type = 'info') { s.log.unshift({ tick: s.tick, message, type }); s.log = s.log.slice(0, 60); }

export function canAfford(s, cost) { syncResources(s); return Object.entries(cost).every(([r, n]) => s.resources[r] >= n); }
const connectedTo = (s, target) => t => pathTo(s.sites.surface, t, [target]) !== null;
function canLeaveAfterStairRemoval(s,site,link){
 const without={...site,verticalLinks:site.verticalLinks.filter(other=>other.id!==link.id)};
 const ground=site.tiles.filter(t=>t.z===0&&passablePosition(without,positionOf(t))).map(positionOf);
 return s.crew.filter(c=>c.site===site.id&&c.health>0&&c.z>0).every(c=>crewPathToPosition(s,without,c,ground)!==null)&&s.creatures.filter(a=>a.site===site.id&&a.health>0&&a.z>0).every(a=>animalPathToPosition(without,a,ground)!==null||isLivestock(a)&&pathToPosition(without,a,ground)!==null);
}
export function order(s, siteId, x, y, kind, building = null, z = 0, material, repairLayer) {
  return placeOrder(s, siteId, x, y, kind, building, z, material, repairLayer);
}
function placeOrder(s, siteId, x, y, kind, building, z, material, repairLayer, freight) {
  const site = s.sites[siteId];
  const target={x,y,z},t=shipmentTile(site,target);
  if(material!==undefined&&(kind!=='build'||!structuralBuilding(building)||!Object.hasOwn(MATERIALS,material)))return {ok:false,code:'invalid_material',message:'Choose an alloy or composite habitat floor, hull wall or pressure door.'};
  if (!t) return { ok: false, message: 'Outside the map.' };
  if (repairLayer !== undefined && (kind !== 'repair' || building !== null || !layerRepairAvailable(t, repairLayer))) {
    return {ok:false, code:'invalid_repair_layer', message:'Choose a damaged floor, wall or door, or an unbonded layer of alloy.'};
  }
  if(kind==='cutLichen' && building!==null)return {ok:false,code:'invalid_cut',message:'Omit the building for lichen cutting.'};
  const utility=riserKind(building)&&kind!=='build'?utilityAt(site,target,riserKind(building)):null;
  if(riserKind(building)&&kind!=='build'&&!utility)return {ok:false,message:'Select an existing utility riser.'};
  const stair=repairLayer===undefined&&!riserKind(building)&&['repair','remove'].includes(kind)?stairAt(site,target):null;
  if(!stair&&building==='stairwell'&&kind!=='build')return {ok:false,message:'Select an existing stairwell.'};
  if(stair&&kind==='remove'&&!sameCell(target,stair.lower))return order(s,siteId,stair.lower.x,stair.lower.y,kind,null,stair.lower.z);
  if(z!==0&&(!['mine','plant','waterPlant','gather','cutLichen','extinguish','animalCare','animalHarvest','animalTreat','animalDispatch','animalButcher','animalDiscard','treat','feed','hydrate','hygiene','operate','build','remove','repair','repairCable','removeCable','service','repairPipe','removePipe','repairWaterPipe','removeWaterPipe','chargeCell','replaceFuse','launchSatellite'].includes(kind)))return {ok:false,code:'unsupported_deck_work',message:'This work type is not available on this deck yet.'};
  if (!siteWorkAllowed(s, siteId) && (s.mission?.site !== siteId || s.mission.phase !== 'working')) return { ok: false, message: 'Resume field work before assigning expedition orders.' };
  if(kind!=='build'){const ready=workPlacement(s,siteId,target,kind,building);if(!ready.ok)return ready;}
  let cost = {}, work = 5, flightAir, cargoManifest, foodKinds, gathering, cultivation, treatment, tradeOffer;
  if(utility){
    const ready=utilityWorkReady(s,site,utility,kind);if(!ready.ok)return ready;
    if(kind==='repair'&&utility.hp>=100)return {ok:false,message:'This riser does not need repair.'};
    cost={...UTILITY_WORK[kind].cost};work=UTILITY_WORK[kind].work;
  } else if(stair){
    if(kind==='repair'&&stair.hp>=100)return {ok:false,message:'This stairwell does not need repair.'};
    const ready=stairWorkBlock(s,site,stair,kind,null,link=>canLeaveAfterStairRemoval(s,site,link));if(!ready.ok)return ready;
    building='stairwell';cost={...STAIR_WORK[kind].cost};work=STAIR_WORK[kind].work;
  } else if(kind==='extinguish'){if(!t.fire)return {ok:false,message:'Select an active fire.'};cost={water:FIRE.suppressionWater};work=FIRE.suppressionWork;
  } else if (kind === 'build') {
    const placement=constructionPlacement(s,siteId,x,y,building,z,material);if(!placement.ok)return placement;
    cost=placement.cost;work=placement.work;

  } else if (dispatchJob({kind})||carcassJob({kind})) {
    const animal=s.creatures.find(a=>a.id===building),eligibility=kind==='animalDispatch'?dispatchEligibility(s,animal):kind==='animalButcher'?butcheryEligibility(s,animal,x,y,z,siteId):discardEligibility(s,animal);
    if(!eligibility.ok)return eligibility;
    if(kind==='animalDispatch'&&animal.site!==siteId)return {ok:false,code:'wrong_site',message:'Select the animal’s actual site.'};
    if(kind==='animalDispatch'&&(!sameCell(animal.husbandry.post,{x,y,z})))return {ok:false,code:'wrong_post',message:'Select the animal’s assigned post.'};
    if(kind==='animalDiscard'){const position=carcassPosition(s,animal);if(position?.site!==siteId||!sameCell(position,{x,y,z}))return {ok:false,code:'wrong_body_tile',message:'Select the actual body tile.'};}
    work=kind==='animalDispatch'?BUTCHERY.dispatchWork:kind==='animalButcher'?BUTCHERY.processWork:BUTCHERY.discardWork;
  } else if (kind === 'animalTreat') {
    const animal=s.creatures.find(a=>a.id===building);treatment=animalTreatmentEligibility(s,animal);
    if(!treatment.ok)return treatment;
    if(siteId!==animal.site||!sameCell(animal.husbandry.post,{x,y,z}))return {ok:false,message:'Select the animal’s assigned post.'};
    cost={medicine:VETERINARY.medicine};work=VETERINARY.work;
  } else if (['animalCare','animalHarvest'].includes(kind)) {
    const animal=s.creatures.find(a=>a.id===building);const proposed={kind,animal:building,site:siteId,x,y,z};
    if(s.jobs.some(j=>(j.animal===building||j.site===siteId&&sameCell(positionOf(j),target))&&!(kind==='animalCare'&&j.kind==='animalTreat'&&j.animal===building)))return {ok:false,message:'Finish or cancel conflicting animal work first.'};
    if(!animal||siteId!==animal.site||!animalJobValid(s,proposed))return {ok:false,message:'Animal care or collection is unavailable at this post.'};
    const def=livestockDef(animal);cost=kind==='animalCare'?{food:def.careFood}:{};work=kind==='animalCare'?def.careWork:def.harvestWork;
    if(kind==='animalCare'&&def.feedKinds)foodKinds={...def.feedKinds};
  } else if (kind === 'operate') {
    const blocked = productionBlock(s, site, t);
    if (blocked || s.jobs.some(j => j.kind === 'operate' && j.site === siteId && sameCell(positionOf(j),target))) return { ok: false, message: blocked || 'Operator already assigned.' };
    building = t.building; work = recipeFor(t).duration;
  } else if (kind === 'hygiene') {
    if (s.jobs.some(j => j.kind === 'hygiene' && j.patient === building)) return { ok: false, message: 'Hygiene already designated for this patient.' };
    if (!hygienePatient(s, { site: siteId, patient: building, x, y, z })) return { ok: false, message: 'No dependent patient awaiting hygiene here.' };
    work = HYGIENE_WORK;
  } else if (kind === 'hydrate') {
    if(s.jobs.some(j=>j.kind==='hydrate'&&j.patient===building))return {ok:false,message:'Water already designated for this patient.'};
    if(!hydratePatient(s,{site:siteId,patient:building,x,y,z}))return {ok:false,message:'No dependent patient awaiting water here.'};
    cost={water:HYDRATION.portion};work=HYDRATION.careWork;
  } else if (kind === 'feed') {
    if (!feedPatient(s, { site: siteId, patient: building, x, y, z })) return { ok: false, message: 'No patient waiting for a bedside meal here.' };
    cost = { food: 1 }; work = 8;
  } else if (kind === 'treat') {
    const patient = s.crew.find(c => c.id === building);
    if (!patient || patient.health <= 0 || patient.site !== siteId || !sameCell(patient.medical.bed,target) || t.building !== 'medicalCot' || t.hp <= 0 || !breathable(roomAt(site, x, y, z)) || patient.medical.injury - patient.medical.treated <= 1e-8) return { ok: false, message: 'No patient awaiting treatment at this cot.' };
    cost = { medicine: 1 }; work = 20;
  } else if (isFreightJob({kind})) {
    const request = freight ?? freightRequest(s, siteId, kind, building === null ? undefined : building);
    if (!request.ok) return request;
    if (request.terminal.x !== x || request.terminal.y !== y) return {ok:false,code:'freight_terminal',message:'Select the actual shuttle terminal.'};
    flightAir = request.flightAir;
    if (flightAir) cargoManifest = { ...building };
    cost = request.cost; work = request.work; building = null;
  } else if (kind === 'loadShuttle' || kind === 'unloadShuttle') {
    if (siteId !== 'surface' || t.building !== 'shuttle' || s.mission || (kind === 'loadShuttle' ? !s.departure : s.departure || !quantity(s.shuttle.supplies))) return { ok: false, message: 'Shuttle supply operation unavailable.' };
    cost = kind === 'loadShuttle' ? loadingCost(s) : {}; work = 3;
    if (kind === 'loadShuttle' && !quantity(cost)) return { ok: false, message: 'Missing supplies in depots or loose piles.' };
  } else if (kind === 'refit') {
    const fit = SHUTTLE_FITS[building];
    if (siteId !== 'surface' || t.building !== 'shuttle' || !fit || s.mission || s.departure || s.shuttle.fit === building) return { ok: false, message: 'Select an available shuttle and a different fitting.' };
    if (quantity(s.shuttle.freight)>fit.capacity+1e-8) return {ok:false,code:'freight_capacity',message:'Onboard freight exceeds the selected fitting’s hold capacity.'};
    if (building !== 'standard' && !s.flags.salvageReturned) return { ok: false, message: 'Return satellite components before designing shuttle fittings.' };
    cost = fit.cost; work = 12;
  } else if (kind === 'service') {
    if (!maintainable(t) || t.hp <= 0 || !t.maintenance?.usage) return { ok: false, message: 'Select used, functioning equipment; repair broken equipment first.' };
    cost = { alloy: 1 }; work = 5;
  } else if (kind === 'repairWaterPipe' || kind === 'removeWaterPipe') {
    if (!t.waterPipe || (kind === 'repairWaterPipe' && t.waterPipe.hp >= 100)) return {ok:false,message:'Select a water pipe that needs this work.'};
    building=null;
    if (kind === 'repairWaterPipe') cost={alloy:1}; work=3;
  } else if (kind === 'repairPipe' || kind === 'removePipe') {
    if (!t.pipe || (kind === 'repairPipe' && t.pipe.hp >= 100)) return {ok:false,message:'Select a gas pipe that needs this work.'};
    building=null;
    if (kind === 'repairPipe') cost={alloy:1}; work=3;
  } else if (kind === 'repairCable' || kind === 'removeCable') {
    if (!t.cable || (kind === 'repairCable' && t.cable.hp >= 100)) return { ok: false, message: 'Select a cable that needs this work.' };
    if (kind === 'repairCable') cost = { alloy: 1 };
    work = 3;
  } else if (kind === 'plant' || kind === 'waterPlant') {
    cultivation=(kind==='plant'?plantingEligibility:wateringEligibility)(s,site,t,building);
    if(!cultivation.ok)return {ok:false,code:cultivation.code,message:cultivation.message};
    cost={...cultivation.cost};work=cultivation.work;
    if(kind==='plant')foodKinds={[cultivation.foodKind]:cost.food};
  } else if (kind === 'cutLichen') {
    const cut = lichenCutEligibility(s,site,t);
    if (!cut.ok) return {ok:false,code:cut.code,message:cut.message};
    work = cut.work;
  } else if (kind === 'gather') {
    gathering=gatheringEligibility(s,site,t,building);
    if(!gathering.ok)return {ok:false,code:gathering.code,message:gathering.message};
    work=gathering.work;
  } else if (kind === 'mine') {
    const extraction=extractionStatus(t);if(!extraction)return {ok:false,code:'no_extractable_material',message:'Select an exposed reserve, rock, ore, satellite salvage, or comet volatiles.'};
    work=extraction.work;
  } else if (kind === 'trade') {
    tradeOffer = prepareTradeJob(s, site, t, building);
    if (!tradeOffer.ok) return tradeOffer;
    cost = { ...tradeOffer.cost }; work = tradeOffer.work;
  } else if (kind === 'launchSatellite') {
    const ready=prepareSatelliteJob(s,site,t);if(!ready.ok)return ready;
    building=null;cost={...ready.cost};work=ready.work;
  } else if (kind === 'replaceFuse') {
    const ready=fuseReplacementReady(t);if(!ready.ok)return ready;
    building=null;cost={...FUSE_REPLACEMENT_COST};work=FUSE_REPLACEMENT_WORK;
  } else if (kind === 'chargeCell') {
    if (t.building !== 'battery' || !(t.hp > 0)) return { ok: false, message: 'Select a healthy battery bank.' };
    if (BATTERY_CAPACITY - t.charge < CELL_CHARGE - 1e-9) return { ok: false, message: 'This bank needs 100 kJ of free capacity.' };
    cost = { cells: 1 }; work = CELL_INSTALL_WORK;
  } else if (kind === 'remove') {
    if (!t.building || ['shuttle', 'dock', 'collector', 'salvage', 'volatile'].includes(t.building)) return { ok: false, message: 'That structure cannot be dismantled.' };
  } else if (kind === 'repair') {
    if (repairLayer === undefined && (!t.building || t.hp >= 100)) return { ok: false, message: 'Select a damaged structure.' };
    const spec=repairSpec(t,repairLayer);cost=spec.cost;work=spec.work;
  } else return { ok: false, message: 'Unknown order.' };
  if(isProtectionDevice(t)&&['repair','remove'].includes(kind))building=null;
  const workers = s.crew.filter(c => c.site === siteId && c.health > 0);
  if(kind==='build'){const ready=constructionWorkReady(s,siteId,target);if(!ready.ok)return ready;}
  else if (!workers.some(c => crewPathToPosition(s, site, c, horizontalNeighbors(target)) !== null)) return { ok: false, message: 'No crew can reach that tile. Send an expedition or clear a route.' };
  const sources = kind === 'unloadCargo' ? reserveFreight(s, x, y, cost) : reserveConstruction(s, siteId, x, y, cost, (current,from,goals)=>crewPathTo(s,current,from,goals), foodKinds?{rawOnly:true,foodKinds}:false,z,kind==='hydrate'?hydrationSupplyAllowed:null);
  if (!sources) return { ok: false, message: 'Not enough reachable supplies for this order.' };
  const job = { id: `job-${s.nextId++}`, site: siteId, x, y, z, kind, building, cost, sources, materials: {}, work, remaining: work, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  if (flightAir) job.flightAir = flightAir;
  if (freight?.flightSuitPlan) job.flightSuitPlan = freight.flightSuitPlan;
  if (kind === 'trade') job.tradeVisit = tradeOffer.visitId;
  if(kind==='build'&&structuralBuilding(building))job.material=material??'alloy';
  if (repairLayer !== undefined) job.repairLayer = repairLayer;
  if (kind === 'repair' && !utility && !stair) {
    const installed = materialId(t, repairLayer ?? 'structure');
    if (installed !== null) job.material = installed;
  }
  if(utility)job.utilityConnection=utility.id;
  if(stair)job.connection=stair.id;
  if(foodKinds)job.foodKinds=foodKinds;
  if(kind==='animalTreat')job.dose=treatment.dose;
  if(kind==='cutLichen'){job.plantSpecies='lichen';job.plantGeneration='native';}
  if(kind==='gather'){job.plantSpecies=building;job.plantHarvests=gathering.harvests;job.plantGeneration=gathering.generation;job.building=null;}
  if(kind==='plant'||kind==='waterPlant'){job.plantSpecies=building;job.building=null;if(kind==='waterPlant')job.plantGeneration=cultivation.generation;}
  if(utility){
    const ready=utilityWorkReady(s,site,utility,kind);if(!ready.ok)return ready;
    if(kind==='repair'&&utility.hp>=100)return {ok:false,message:'This riser does not need repair.'};
    cost={...UTILITY_WORK[kind].cost};work=UTILITY_WORK[kind].work;
  } else if(stair){
    if(kind==='repair'&&stair.hp>=100)return {ok:false,message:'This stairwell does not need repair.'};
    const ready=stairWorkBlock(s,site,stair,kind,null,link=>canLeaveAfterStairRemoval(s,site,link));if(!ready.ok)return ready;
    building='stairwell';cost={...STAIR_WORK[kind].cost};work=STAIR_WORK[kind].work;
  } else if(kind==='extinguish'){job.building=null;job.fire=t.fire.id;job.priority=5;}
  if (animalJob(job)||dispatchJob(job)||carcassJob(job)) {job.animal=building;job.building=null;}
  if(carcassJob(job)){const animal=s.creatures.find(a=>a.id===job.animal);animal.death.reservedBy=job.id;if(kind==='animalButcher')job.phase='collect';}
  if (kind === 'operate') { job.remaining = work - t.machine.progress; job.priority = t.machine.order.priority; }
  if (['feed', 'hydrate', 'hygiene'].includes(kind)) { job.patient = building; job.building = null; job.priority = 5; }
  if (kind === 'treat') { job.patient = building; job.building = null; job.dose = Math.min(25, s.crew.find(c => c.id === building).medical.injury - s.crew.find(c => c.id === building).medical.treated); job.priority = 5; }
  if (kind === 'chargeCell') { job.building = null; job.priority = 5; }
  s.jobs.push(job); if (isFreightJob(job)) freightOrdered(s, job, cargoManifest); emitEvent(s,'job.created',{entity:job.id,target:tileEntityId(siteId,x,y,z),kind,building,cost,...(job.material?{material:job.material}:{}),...(repairLayer?{repairLayer}:{}),...(utility?{connection:utility.id}:{}),...(stair?{connection:stair.id}:{}),...(floraJob(job)?{plant:floraId(siteId,x,y,job.plantSpecies,z),plantSpecies:job.plantSpecies,...(job.plantHarvests!==undefined?{plantHarvests:job.plantHarvests}:{}),...(job.plantGeneration!==undefined?{plantGeneration:job.plantGeneration}:{})}:{})}); recordConstructionOutputReservations(s, job); return { ok: true, job };
}
export function loadFreight(s, items, siteId = 'surface', topUpAir = false, suitPlan = undefined) {
  const request = freightRequest(s, siteId, 'loadCargo', items, topUpAir, suitPlan);
  return request.ok ? placeOrder(s, siteId, request.terminal.x, request.terminal.y, 'loadCargo', items, 0, undefined, undefined, request) : request;
}
export function unloadFreight(s, siteId, items = undefined) {
  const request = freightRequest(s, siteId, 'unloadCargo', items);
  return request.ok ? order(s, siteId, request.terminal.x, request.terminal.y, 'unloadCargo', request.cost) : request;
}
const supplyRunOps = { loadFreight, unloadFreight, launch, recall };
const supplyPolicyOps = { startSupplyRun };
export function startSupplyRun(s, siteId, crewIds, items, returnItems = undefined, returnReserve = undefined, buildWait = 0) { return beginSupplyRun(s, siteId, crewIds, items, supplyRunOps, returnItems, returnReserve, buildWait); }
export function cancelSupplyRun(s) { return stopSupplyRun(s); }
export function cancelJob(s, id, automatic = false) {
  const j = s.jobs.find(j => j.id === id); if (!j) return;
  cancelExtractionOrderJob(s, j, automatic);
  cancelCultivationOrderJob(s, j, automatic);
  if(isFreightJob(j)) freightCancellation(s, j, automatic);
  if(transportJob(j)){releaseTransport(s,j,'cancelled');emitEvent(s,'animal.transport.cancelled',{entity:j.animal,job:j.id,automatic});}
  if(carcassJob(j))releaseCarcass(s,j,s.crew.find(c=>c.id===j.worker),'cancelled');
  emitEvent(s,'job.cancelled',{entity:j.id,kind:j.kind,automatic});
  if(j.kind==='extinguish'&&!automatic){const f=shipmentTile(s.sites[j.site],positionOf(j)).fire;if(f)f.retryAt=s.tick+FIRE.retry;}
  if (j.automaticMaintenance) { const m = shipmentTile(s.sites[j.site],positionOf(j)).maintenance; if (m) { m.auto = false; m.blocked = null; } }
  if (j.kind === 'operate' && !automatic) { const t = shipmentTile(s.sites[j.site],positionOf(j)); if (t.machine) { t.machine.enabled = false; t.machine.status = 'Paused by player'; refreshPower(s, s.sites[j.site]); } }
  if(animalJob(j)&&j.kind!=='animalTreat'&&!automatic){const a=animalForJob(s,j);if(a)a.husbandry.retryAt=s.tick+120;}
  if (j.kind === 'hygiene' && !automatic) { const p = s.crew.find(c => c.id === j.patient); if (p) p.sanitation.retryAt = s.tick + HYGIENE_RETRY; }
  if(j.kind==='hydrate'&&!automatic){const p=s.crew.find(c=>c.id===j.patient);if(p)p.medical.hydrateRetryAt=s.tick+HYDRATION.retry;}
  if (j.kind === 'feed' && !automatic) { const p = s.crew.find(c => c.id === j.patient); if (p) p.medical.feedRetryAt = s.tick + 120; }
  if (j.kind === 'treat') { const c = s.crew.find(c => c.id === j.patient); if (c) { if (!automatic) c.medical.retryAt = s.tick + 120; c.medical.bed = null; if (c.intent?.type === 'medical') c.intent = null; } }
  if (j.kind === 'loadShuttle') endDeparture(s,automatic?'loading_invalidated':'loading_cancelled');
  if (isResourceRelocation(j)) resourceRelocationCancelled(s, j, automatic); else if (isItemRelocation(j)) relocationCancelled(s, j, automatic); else cancelMaterials(s, j);
  for (const c of s.crew) if (c.job === id) { cancelCrewTraversal(s,c); c.job = null; c.activity = 'Order cancelled'; }
  s.jobs = s.jobs.filter(j => j.id !== id);
}
export function transportAnimalToPost(s,id,x,y,z=0){return requestTransport(s,id,x,y,cancelJob,z);}
export function setAnimalPost(s,id,x,y,z=0){return assignAnimal(s,id,x,y,animalPath,cancelJob,z);}
export function setAnimalTreatment(s,id){
  const animal=s.creatures.find(a=>a.id===id),eligibility=animalTreatmentEligibility(s,animal);
  if(!eligibility.ok)return eligibility;
  return order(s,animal.site,animal.husbandry.post.x,animal.husbandry.post.y,'animalTreat',id,animal.husbandry.post.z);
}
export function setAnimalPolicy(s,id,policy,enabled){return animalPolicy(s,id,policy,enabled,cancelJob);}
export function dispatchAnimal(s,id){return requestDispatch(s,id,order);}
export function butcherAnimal(s,id,x,y,z=0){const animal=s.creatures.find(a=>a.id===id);return requestButchery(s,id,x,y,order,z,carcassPosition(s,animal)?.site||animal?.site);}
export function discardAnimal(s,id){return requestDiscard(s,id,order);}
export function setLabor(s, crewId, labor, enabled) {
  const c = s.crew.find(c => c.id === crewId);
  if (!c || !Object.hasOwn(LABORS, labor) || typeof enabled !== 'boolean') return { ok: false, message: 'Invalid labor assignment.' };
  c.labors[labor] = enabled;
  const j = s.jobs.find(j => j.id === c.job);
  if (!enabled && j && laborFor(j) === labor) release(s, c);
  if (!enabled && labor === 'hauling' && c.intent?.type === 'haul') c.intent = null;
  return { ok: true };
}
export function setJobPriority(s, id, priority) {
  const job = s.jobs.find(j => j.id === id);
  if (!job || ![1, 3, 5].includes(priority)) return { ok: false, message: 'Invalid work priority.' };
  job.priority = priority; if (job.kind === 'operate') shipmentTile(s.sites[job.site],positionOf(job)).machine.order.priority = priority; return { ok: true };
}
const floraJob = j => ['cutLichen','gather','plant','waterPlant'].includes(j.kind);
const floraWorkValid = (s,j) => j.kind==='cutLichen'?lichenJobValid(s,j):j.kind==='gather'?gatheringJobValid(s,j):cultivationJobValid(s,j);
function reconcileExtractionJobs(s) {
  for(const j of [...s.jobs])if(j.kind==='mine'&&(!extractionJobValid(s,j)||!extractionStatus(shipmentTile(s.sites[j.site],positionOf(j)))))cancelJob(s,j.id,true);
}
function reconcileFloraJobs(s) {
  for(const j of [...s.jobs])if(floraJob(j)&&!floraWorkValid(s,j))cancelJob(s,j.id,true);
}
function assignJobs(s) {
  const checkedAir=new Set();
  const returning = new Set(s.mission?.phase === 'boarding' ? returnCrewIds(s) : []);
  const queued = s.jobs.filter(j => !j.worker).sort((a, b) => b.priority - a.priority || (({ feed: 2, hydrate: 2, animalCare: 2, hygiene: 1 })[b.kind] || 0) - (({ feed: 2, hydrate: 2, animalCare: 2, hygiene: 1 })[a.kind] || 0) || Number(a.id.split('-')[1]) - Number(b.id.split('-')[1]));
  for (const j of queued) {
    if(j.kind==='animalTreat'&&s.jobs.some(other=>other.kind==='animalCare'&&other.animal===j.animal)){j.blockedReason='Waiting for animal feeding';continue;}
    const labor = laborFor(j), site = s.sites[j.site];
    // Leave assigned workers and the urgent queue intact. Make at most one
    // additional air pickup per site before distributing ordinary builds.
    if (j.kind==='build' && j.priority<5 && !checkedAir.has(site.id)) {
      checkedAir.add(site.id);
      priorityAirWork(s,site,{assign:true,crewIds:returning.size ? s.crew.filter(c=>!returning.has(c.id)).map(c=>c.id) : undefined});
    }
    if (isResourceRelocation(j) && !resourceRelocationGoals(site,j).length) { j.blockedReason=resourceRelocationStatus(s,j).blockedReason; continue; }
    if (isItemRelocation(j) && !itemRelocationGoals(site,j).length) { j.blockedReason=itemRelocationStatus(s,j).blockedReason; continue; }
    const minSkill=j.kind==='operate'?(recipeFor(shipmentTile(site,positionOf(j)))?.minSkill||0):0;
    const enabled = s.crew.filter(c => c.site === j.site && c.health > 0 && c.labors[labor] && (c.skills[labor]?.level||0)>=minSkill);
    const admitted = enabled.filter(c => crewJobAreaStatus(s, c, j).allowed);
    const free = admitted.filter(c => availableForWork(c,s) && !c.airlockTraversal && c.id !== j.patient && !boardingDeparture(s, c) && !returning.has(c.id));
    const body=carcassJob(j)&&j.phase==='collect'?carcassPosition(s,s.creatures.find(a=>a.id===j.animal)):null;
    const candidates = free.map(c => ({ c, path: body?crewPathToPosition(s,site,c,[positionOf(body)]):transportJob(j)?transportRoute(s,j,c):materialRoute(j, c, site, (current,from,goals)=>crewPathToPosition(s,current,from,goals)) })).filter(a => a.path !== null);
    candidates.sort((a, b) => (workRate(b.c, labor) * 12 + (b.c.favoriteLabor === labor ? 3 : 0) - b.path.length * .25) - (workRate(a.c, labor) * 12 + (a.c.favoriteLabor === labor ? 3 : 0) - a.path.length * .25) || a.c.id.localeCompare(b.c.id));
    if (candidates.length) { const c = candidates[0].c; j.worker = c.id; c.job = j.id; j.blockedReason = null; }
    else j.blockedReason = !enabled.length ? (minSkill?`No local Production ${minSkill} operator`:`No crew assigned to ${LABORS[labor].toLowerCase()}`) : !admitted.length ? 'Available labor is restricted by work areas or shelter orders' : !free.length ? 'Assigned crew are occupied or recovering' : !materialsReady(j) ? materialObstruction(j) : 'No reachable work position';
  }
}
function finish(s, c, j) {
  const site = s.sites[j.site], tile = shipmentTile(site,positionOf(j));
  if(isResourceRelocation(j)){const result=completeResourceRelocation(s,c,j);if(!result.ok){j.remaining=1;j.blockedReason=result.message;return;}}
  else if(isItemRelocation(j)){const result=completeItemRelocation(s,c,j);if(!result.ok){j.remaining=1;j.blockedReason=result.message;return;}}
  else if(j.utilityConnection){const result=completeUtilityWork(s,site,j);if(!result.ok){j.remaining=1;j.blockedReason=result.message;return;}if(result.refund)spill(tile,result.refund);}
  else if (j.connection) {
    const result=completeStairWork(s,site,j,link=>canLeaveAfterStairRemoval(s,site,link));
    if(!result.ok){j.remaining=1;j.blockedReason=result.message;return;}
    if(result.refund)spill(tile,result.refund);
  } else if (j.kind === 'build') {
    if((j.building==='fuseBox'&&(tile.terrain!=='floor'||tile.building||tile.cable))||(j.building==='cable'&&isProtectionDevice(tile))){cancelJob(s,j.id,true);return;}
    if (['wall','fence','pastureGate'].includes(j.building) && [...s.crew,...s.creatures].some(other => other.site === j.site && sameCell(positionOf(other),positionOf(j)) && other.health > 0)) { j.remaining = 1; j.blockedReason='Waiting for occupied boundary tile'; return; }
    if(!riserKind(j.building)&&!['cable','waterPipe'].includes(j.building))invalidateAirlockPart(s,site,tile,j.building==='gasPipe'?'pipe':'building','part_replaced');
    if(j.building==='floor'&&j.z>0&&!supportedFloor(site,positionOf(j))){j.remaining=1;j.blockedReason='Waiting for support below';return;}
    if(riserKind(j.building)){const result=commissionUtility(s,site,j);if(!result.ok){j.remaining=1;j.blockedReason=result.message;return;}}
    else if(j.building==='stairwell'){const result=commissionStairwell(s,site,j);if(!result.ok){j.remaining=1;j.blockedReason=result.message;return;}}
    else if (j.building === 'waterPipe') tile.waterPipe=newWaterPipe();
    else if (j.building === 'gasPipe') tile.pipe=newPipe();
    else if (j.building === 'cable') tile.cable = { hp: 100, enabled: true };
    else { if (j.building === 'floor') tile.terrain = 'floor'; else tile.building = j.building; tile.hp = 100; if(j.building==='pastureGate')tile.gateMode='latched'; initializeStorage(tile); initializeElectrical(tile); if(j.building==='airlockController')initializeAirlocks(s); }
    if(structuralBuilding(j.building)){
      const layer=j.building==='floor'?'floor':'structure',material=j.material??'alloy';
      installMaterial(tile,layer,material);
      emitEvent(s,'construction.material.installed',{entity:tileEntityId(j.site,j.x,j.y,j.z),actor:c.id,job:j.id,layer,material,cost:{...j.cost}});
    }
    s.stats.built++; log(s, `${c.name.split(' ')[0]} completed ${BUILDINGS[j.building].name.toLowerCase()}.`, 'good');
  } else if(j.kind==='plant'||j.kind==='waterPlant'){
    if(!(j.kind==='plant'?completePlanting:completeWatering)(s,c,j).ok){cancelJob(s,j.id,true);return;}
    completeCultivationOrder(s,j);
  } else if(j.kind==='cutLichen'){
    if(!completeLichenCut(s,c,j)){cancelJob(s,j.id,true);return;}
  } else if(j.kind==='gather'){
    if(!completeGathering(s,c,j).ok){cancelJob(s,j.id,true);return;}
    completeCultivationOrder(s,j);
  } else if (j.kind === 'mine') {
    if(!extractionJobValid(s,j)){cancelJob(s,j.id,true);return;}
    const result=extractTile(tile,site);if(!result){cancelJob(s,j.id,true);return;}
    spill(tile,result.output);
    completeExtractionOrder(s,j,result);
    const extractedIce = result.iceHeat === undefined ? {} : {iceHeat: result.iceHeat, iceKelvin: result.iceKelvin};
    emitEvent(s,'resource.extracted',{entity:tileEntityId(j.site,j.x,j.y,j.z),actor:c.id,job:j.id,output:Object.fromEntries(resourceEntries(result.output)),source:result.source,kind:result.kind,...(result.assay ? {mineral:result.assay.id,formula:result.assay.formula} : {}),...extractedIce,...(result.remaining!==undefined?{remaining:result.remaining}:{})});
    if(result.remaining===0)emitEvent(s,'deposit.depleted',{entity:tileEntityId(j.site,j.x,j.y,j.z),actor:c.id,resource:result.kind});
    s.stats.mined++; log(s, j.site === 'surface' ? 'Material extracted. Crew will haul it to a cargo depot.' : 'Salvage extracted. Crew must carry it to the shuttle dock.', 'good');
  } else if(j.kind==='extinguish'){extinguish(s,site,tile,'suppressed',c.id,j.id);
  } else if(transportJob(j)){if(!completeTransport(s,c,j)){cancelJob(s,j.id);return;}
  } else if(dispatchJob(j)){if(!completeDispatch(s,c,j)){j.remaining=Math.min(1,j.work);j.blockedReason='Waiting for safe slaughter conditions';return;}
  } else if(carcassJob(j)){if(!completeCarcass(s,c,j)){cancelJob(s,j.id,true);return;}
  } else if(j.kind==='animalTreat'){if(!completeAnimalTreatment(s,c,j)){j.remaining=Math.min(1,j.work);j.blockedReason='Waiting for safe animal treatment conditions';return;}
  } else if(animalJob(j)){if(!completeAnimalJob(s,c,j)){j.remaining=Math.min(1,j.work);j.blockedReason='Waiting for compatible animal feed';return;}
  } else if (j.kind === 'hygiene') { completeHygiene(s, j, c);
  } else if(j.kind==='hydrate'){if(!completeHydrating(s,j,c)){j.remaining=Math.min(1,j.work);j.blockedReason='Waiting for patient and drinkable water';return;}
  } else if (j.kind === 'feed') { completeFeeding(s, j);
  } else if (j.kind === 'treat') { completeTreatment(s, j); log(s, `${c.name.split(' ')[0]} completed medical treatment.`, 'good');
  } else if (isFreightJob(j)) {
    if (!completeFreight(s, c, j)) { j.remaining = 1; j.blockedReason = 'Freight terminal unavailable or hold full'; return; }
  } else if (j.kind === 'loadShuttle') {
    const previous={...s.shuttle.supplies};add(s.shuttle.supplies, j.materials);
    emitEvent(s,'shuttle.supplies.loaded',{entity:'colony',site:'site:surface',destination:s.departure?`site:${s.departure.site}`:null,crewIds:[...(s.departure?.crew||[])],actor:c.id,job:j.id,target:tileEntityId(j.site,j.x,j.y,j.z),from:{entity:j.id,slot:'materials'},to:{entity:'colony',slot:'shuttle.supplies'},cargo:j.materials,previous,next:s.shuttle.supplies,tick:s.tick,reason:'loading_work_completed'});
  } else if (j.kind === 'unloadShuttle') {
    const cargo=s.shuttle.supplies;spill(tile,cargo);s.shuttle.supplies={};
    emitEvent(s,'shuttle.supplies.unloaded',{entity:'colony',site:'site:surface',crewIds:[],actor:c.id,job:j.id,target:tileEntityId(j.site,j.x,j.y,j.z),from:{entity:'colony',slot:'shuttle.supplies'},to:{entity:tileEntityId(j.site,j.x,j.y,j.z),slot:'drop'},cargo,previous:cargo,next:{},tick:s.tick,reason:'unloading_work_completed'});
  } else if (j.kind === 'refit') {
    const previous=s.shuttle.fit;s.shuttle.fit=j.building;
    emitEvent(s,'shuttle.refit.completed',{entity:'colony',site:'site:surface',crewIds:[],actor:c.id,job:j.id,target:tileEntityId(j.site,j.x,j.y,j.z),previous,next:j.building,cost:j.cost,capabilities:{capacity:SHUTTLE_FITS[j.building].capacity,travel:SHUTTLE_FITS[j.building].travel,fuel:SHUTTLE_FITS[j.building].fuel,damage:SHUTTLE_FITS[j.building].damage},tick:s.tick,reason:'supplied_work_completed'});
    log(s, `${SHUTTLE_FITS[j.building].name} installed on the shuttle.`, 'good');
  } else if (j.kind === 'remove') { const airlockContext=airlockControlOwner(site,tile,'building'); invalidateAirlockPart(s,site,tile,'building'); const refund=dismantleRefund(tile),material=materialId(tile,'structure');spill(tile,refund);if(material!==null)emitEvent(s,'construction.material.removed',{entity:tileEntityId(j.site,j.x,j.y,j.z),actor:c.id,job:j.id,layer:'structure',material,refund:{...refund}});clearMaterial(tile,'structure'); dismantleHeatStore(s,site,tile); spillStorage(tile); if(gasEquipment(tile))removeGas(s,site,tile,false,airlockContext); if(waterEquipment(tile))removePlumbing(s,site,tile,shipmentTile(site,positionOf(c))); releaseReactorHeat(s,site,tile); delete tile.radiator; delete tile.tank; if (tile.building === 'battery') { releaseBatteryEnergy(site, tile); delete tile.charge; } delete tile.protection; delete tile.powerPriority; delete tile.maintenance; delete tile.climate; delete tile.gateMode; if (tile.building === 'door') { delete tile.doorMode; delete tile.doorUntil; } tile.building = null; }
  else if (j.kind === 'repair' && (j.repairLayer || materialId(tile,'structure') !== null)) {
    const layer = j.repairLayer ?? 'structure', material = materialId(tile,layer);
    if (!material || (j.material && material !== j.material)) { cancelJob(s,j.id,true); return; }
    const event = {entity:tileEntityId(j.site,j.x,j.y,j.z),actor:c.id,job:j.id,layer,material,cost:{...j.cost}};
    if (layer === 'structure') completeService(s,tile);
    if (j.repairLayer && !tile.materials?.[layer]) {
      installMaterial(tile,layer,material);
      emitEvent(s,'construction.material.installed',{...event,retrofit:true});
    } else {
      const reset = resetLayerHistory(tile,layer);
      if (reset) emitEvent(s,'construction.material.thermal.repaired',{...event,...reset});
    }
  }
  else if (j.kind === 'repair' || j.kind === 'service') { if((tile.building==='fence'||tile.building==='pastureGate'&&tile.gateMode==='latched')&&[...s.crew,...s.creatures].some(a=>a.site===j.site&&a.health>0&&sameCell(positionOf(a),positionOf(j))&&(isLivestock(a)||!a.species&&tile.building==='fence'))){j.remaining=1;j.blockedReason='Waiting for occupied boundary tile';return;} completeService(s, tile); }
  else if (j.kind === 'repairWaterPipe') { tile.waterPipe.hp=100; }
  else if (j.kind === 'removeWaterPipe') { const recovery=shipmentTile(site,positionOf(c)); removePlumbing(s,site,tile,recovery,true); spill(recovery,{alloy:.5}); }
  else if (j.kind === 'repairPipe') { tile.pipe.hp=100; }
  else if (j.kind === 'removePipe') { const airlockContext=airlockControlOwner(site,tile,'pipe'); invalidateAirlockPart(s,site,tile,'pipe'); removeGas(s,site,tile,true,airlockContext); spill(tile,{alloy:.5}); }
  else if (j.kind === 'repairCable') { tile.cable.hp = 100; }
  else if (j.kind === 'removeCable') { spill(tile, { alloy: .5 }); tile.cable = null; }
  else if (j.kind === 'trade') {
    if (!completeTradeJob(s, c, j)) { cancelJob(s, j.id, true); return; }
  }
  else if (j.kind === 'launchSatellite') {
    if(!completeSatelliteJob(s,c,j)){cancelJob(s,j.id,true);return;}
  }
  else if (j.kind === 'replaceFuse') {
    if(!completeFuseReplacement(s,c,j,tile)){cancelJob(s,j.id,true);return;}
    refreshPower(s,site);
  }
  else if (j.kind === 'chargeCell') {
    if (tile.building !== 'battery' || !(tile.hp > 0) || BATTERY_CAPACITY - tile.charge < CELL_CHARGE - 1e-9) { cancelJob(s, j.id, true); return; }
    const previous = tile.charge;
    tile.charge += CELL_CHARGE; site.energy.injected += CELL_CHARGE; refreshPower(s, site);
    emitEvent(s,'power.cell.installed',{entity:tileEntityId(j.site,j.x,j.y,j.z),site:`site:${j.site}`,actor:c.id,job:j.id,cells:1,energy:CELL_CHARGE,previous,next:tile.charge});
  }
  emitEvent(s,'job.completed',{entity:j.id,actor:c.id,target:tileEntityId(j.site,j.x,j.y,j.z),kind:j.kind,building:j.building,...(j.material?{material:j.material}:{}),...(j.repairLayer?{repairLayer:j.repairLayer}:{})});
  remember(s, c, 'finished-work', c.favoriteLabor === laborFor(j) ? 'Satisfied by work I enjoy.' : 'Finished useful work for the colony.', c.favoriteLabor === laborFor(j) ? 5 : 2);
  s.jobs = s.jobs.filter(job => job.id !== j.id); c.job = null; c.activity = 'Work complete'; updateRooms(site);
}
function move(s, c, site, goals) { return advanceCrewRoute(s,c,site,goals).status; }
function cancelCrewTraversal(s,c) {
  const traversal=c.airlockTraversal;if(!traversal)return;
  const [,site,x,y,z='0']=traversal.controller.split(':');
  cancelAirlock(s,{site,x:Number(x),y:Number(y),z:Number(z),crew:c.id});
}
function release(s, c, reason='interrupted') { clearToolPickup(s,c,c.health<=0?'death':reason);cancelCrewTraversal(s,c); const job = s.jobs.find(j => j.id === c.job); if (job) {if(c.health<=0)reason='worker_died';else if(immobile(c))reason='immobile';releaseCarcass(s,job,c,reason);releaseTransport(s,job);job.worker = null;} c.job = null; }
function setDownBlockedRecoveryCargo(s, c, site, kind) {
  if (!c.carry || !quantity(c.carry)) return;
  const job = c.delivery?.kind === 'job' && s.jobs.find(j => j.id === c.delivery.job && j.site === c.site);
  const cargo = structuredClone(c.carry), from = { entity: c.id, slot: 'carry' };
  const to = job ? { entity: job.id, slot: `sources.${job.sources.length}` } : { entity: tileEntityId(site.id,c.x,c.y,c.z), slot: 'drop' };
  // An interrupted reservation stays reserved at this physical location. Other
  // parcels become a local pile another available hauler can collect.
  dropCarriedMaterials(s,c);
  emitItemMovement(s,cargo,c.id,from,to);
  emitEvent(s,'crew.recovery.cargo_set_down',{entity:c.id,site:`site:${site.id}`,tile:tileEntityId(site.id,c.x,c.y,c.z),kind,reason:'recovery_blocked',cargo,from,to});
}
function hydrationBoarding(s,c) { return boardingDeparture(s,c)||s.mission?.phase==='boarding'&&!!s.mission.onward&&c.site===s.mission.site&&returnCrewIds(s).includes(c.id); }
function hydrationRecoveryNeeded(s,c) { return c.intent?.type==='drink'||c.hydration<(hydrationBoarding(s,c)?HYDRATION.boarding:HYDRATION.seek); }
function recover(s, c, site) {
  // Emergencies may interrupt recovery, but normal work cannot.
  const personalClaim=c.intent?.keepsake?.id;
  const criticalAir = c.oxygen < airThreshold(c);
  if (criticalAir && c.intent?.type !== 'air') { preserveOpenedMeal(c); release(s, c); c.intent = { type: 'air', target: null }; }
  else if (c.intent?.type === 'air' && c.oxygen >= 90) { c.intent = null; remember(s, c, 'safe-air', 'Reached breathable shelter.', 4); }
  if (!criticalAir && Math.abs(c.thermalStress) >= 45 && c.intent?.type !== 'temperature' && !(c.intent?.type === 'meal' && c.intent.servings > 0)) { release(s, c); c.intent = { type: 'temperature', target: null }; }
  if(!criticalAir&&Math.abs(c.thermalStress)<45&&c.hydration<HYDRATION.critical&&c.intent?.type!=='drink'&&!needsNursing(s,c)){preserveOpenedMeal(c);release(s,c);c.intent={type:'drink',target:null};}
  if (!criticalAir && Math.abs(c.thermalStress) < 45 && c.intent?.type !== 'drink' && c.hunger < 10 && !c.medical.servings && c.intent?.type !== 'meal') { release(s, c); c.intent = { type: 'meal', target: null, servings: 0 }; }
  if (!c.intent || ['haul', 'leisure', 'medical', 'equipTool'].includes(c.intent.type)) {
    if(hydrationRecoveryNeeded(s,c)){release(s,c);c.intent={type:'drink',target:null};}
    else if (!c.medical.servings && c.hunger < (boardingDeparture(s, c) ? 40 : 35)) { release(s, c); c.intent = { type: 'meal', target: null, servings: 0 }; }
    else if (c.energy < (boardingDeparture(s, c) ? 40 : 25)) { release(s, c); c.intent = { type: 'rest', target: null }; }
  }
  if(personalClaim&&c.intent?.keepsake?.id!==personalClaim)emitEvent(s,'item.pickup.cancelled',{entity:personalClaim,actor:c.id,reason:'recovery'});
  const intent = c.intent;
  if (!intent || ['haul', 'leisure', 'medical', 'equipTool'].includes(intent.type)) return false;
  if (intent.type === 'air') {
    remember(s, c, 'air-scare', 'Nearly ran out of suit air.', -12);
    const targets = site.rooms.filter(breathable).flatMap(r => r.cells.map(k => roomCellPosition(r,k)));
    let result = advanceCrewRoutePositions(s,c,site,targets).status, supplied = false;
    if (result === 'blocked') {
      result = advanceCrewRoutePositions(s, c, site, suitSupplyGoals(site)).status;
      supplied = result !== 'blocked';
      if (result === 'arrived' && refillSuitFromSupply(s, site, c, shipmentTile(site,positionOf(c))) && c.oxygen >= 90) {
        c.intent = null; remember(s, c, 'safe-air', 'Replenished suit air from stored breathing mix.', 4);
      }
    }
    if (result === 'blocked') setDownBlockedRecoveryCargo(s, c, site, intent.type);
    c.activity = result === 'blocked' ? 'No reachable breathable shelter' : result === 'arrived' ? 'Replenishing suit air' : supplied ? 'Seeking suit air supplies' : 'Seeking breathable air';
    return true;
  }
  if (intent.type === 'temperature') {
    if (Math.abs(c.thermalStress) <= 10 && thermalSafe(roomAt(site,c.x,c.y,c.z))) { c.intent = null; remember(s, c, 'thermal-recovery', 'Recovered in a temperate compartment.', 4); return false; }
    const targets = site.rooms.filter(r => breathable(r) && thermalSafe(r)).flatMap(r => r.cells.map(k => roomCellPosition(r,k)));
    const result = advanceCrewRoutePositions(s,c,site,targets).status; if(result==='blocked')setDownBlockedRecoveryCargo(s,c,site,intent.type); c.activity = result === 'blocked' ? 'No reachable temperate shelter' : result === 'arrived' ? 'Recovering from temperature exposure' : 'Seeking temperate shelter';
    return true;
  }
  if(intent.type==='drink'){
    if(c.hydration>=HYDRATION.recovered){c.intent=null;return false;}
    const goals=drinkingGoals(s,c,site),route=goals.length?crewPathToPosition(s,site,c,goals):null;
    intent.target=route===null?null:route.length?route.at(-1):positionOf(c);
    const result=intent.target?advanceCrewRoutePositions(s,c,site,[intent.target]).status:'blocked';
    const consumed=result==='arrived'&&drinkFromTile(s,c,site,shipmentTile(site,positionOf(c)));
    if(result==='blocked')setDownBlockedRecoveryCargo(s,c,site,'drink');
    c.activity=consumed?'Drinking water':result==='blocked'?'Waiting for reachable drinking water':'Seeking drinking water';
    if(c.hydration>=HYDRATION.recovered)c.intent=null;
    return true;
  }
  if (intent.type === 'meal') {
    if (intent.servings > 0) {
      c.activity = 'Eating a meal'; c.hunger = Math.min(100, c.hunger + 10); intent.servings--; digestPortion(c); eatPortion(s,c,intent);
      if (intent.servings === 0) { c.intent = null; remember(s, c, 'good-meal', 'Had a proper meal.', 5); }
      return true;
    }
    const mealAvailable = (t, slot) => publicMealAvailable(s, site.id, t, slot, c);
    const foodStores = site.tiles.filter(t => ['stock', 'imports', 'drop'].some(slot => mealAvailable(t, slot))).map(positionOf);
    const carriedMeal = !['job','shuttle'].includes(c.delivery?.kind) && (c.carry?.food || 0) >= 1;
    const result = carriedMeal ? 'arrived' : advanceCrewRoutePositions(s, c, site, foodStores).status;
    const tile = shipmentTile(site,positionOf(c)), slot = carriedMeal ? null : ['stock', 'imports', 'drop'].find(kind => mealAvailable(tile, kind));
    const food = carriedMeal ? c.carry : slot ? publicMealInventory(tile, slot) : null;
    const ration = result === 'arrived' && food ? extract(food, { food: 1 }) : null;
    if (ration) {
      openMeal(s,c,intent,ration);
      if (tile.drop && !quantity(tile.drop)) tile.drop = null;
      if (c.carry && !quantity(c.carry)) { c.carry = null; c.delivery = null; } intent.servings = 8; c.activity = 'Taking a ration'; }
    else { if(!foodStores.length || result==='blocked')setDownBlockedRecoveryCargo(s,c,site,intent.type); c.activity = !foodStores.length ? 'Waiting for food' : result === 'blocked' ? 'Food store unreachable' : 'Getting a meal'; if (!foodStores.length || result === 'blocked') remember(s, c, 'missed-meal', 'Could not get a meal.', -8); }
    return true;
  }
  if (intent.type === 'rest') {
    if (c.energy >= 85) { c.intent = null; remember(s, c, 'rested', 'Woke up rested in a bunk.', 6); return false; }
    const claimed = new Set(s.crew.filter(other => other.id !== c.id && other.site === c.site && other.health > 0 && other.intent?.type === 'rest' && other.intent.target).map(other => cellKey(other.intent.target)));
    const valid = p => { const t = shipmentTile(site,p), room = t && roomAt(site,p.x,p.y,p.z); return t?.building === 'bunk' && t.hp > 0 && bunkAccessible(s,c,site,p.x,p.y,p.z) && livingAllowed(site,p.x,p.y,p.z) && breathable(room) && thermalSafe(room) && !claimed.has(cellKey(p)); };
    if (intent.target && !valid(intent.target)) intent.target = null;
    if (!intent.target) {
      if (c.site === bunkSite(c) && c.housing.bunk && housingObstruction(s,c,(current,from,goals)=>crewPathTo(s,current,from,goals))) remember(s,c,'housing-displaced','Could not use my assigned bunk; had to find another place to rest.',-6);
      const options = site.tiles.filter(t => valid(positionOf(t))).map(t => ({ t, path: crewPathToPosition(s,site,c,[positionOf(t)]) })).filter(v => v.path !== null).sort((a, b) => Number(ownsBunk(c,site.id,b.t.x,b.t.y,b.t.z)) - Number(ownsBunk(c,site.id,a.t.x,a.t.y,a.t.z)) || Number(roomBenefit(s, site, b.t, 'quarters')) - Number(roomBenefit(s, site, a.t, 'quarters')) || a.path.length - b.path.length);
      if (options.length) intent.target = positionOf(options[0].t);
    }
    if (intent.target) {
      const result = advanceCrewRoutePositions(s, c, site, [intent.target]).status;
      c.activity = result === 'arrived' ? 'Sleeping until rested' : 'Going to a reserved bunk';
      if (result === 'arrived') { c.energy = Math.min(100, c.energy + (roomBenefit(s, site, positionOf(c), 'quarters') ? 1.05 : .85)); rememberHousingSleep(s,c,site); experienceComfort(s,c,site); }
      if (result === 'blocked') { setDownBlockedRecoveryCargo(s,c,site,intent.type); intent.target = null; c.activity = 'Bunk route blocked'; }
    } else {
      remember(s, c, 'no-bunk', 'Could not find an available safe bunk.', -8);
      if (c.energy >= 50) { c.intent = null; remember(s, c, 'poor-sleep', 'Slept poorly on the floor.', -6); return false; }
      if (livingAllowed(site, c.x, c.y, c.z) && breathable(roomAt(site,c.x,c.y,c.z)) && thermalSafe(roomAt(site,c.x,c.y,c.z))) { c.energy = Math.min(100, c.energy + .18); c.activity = 'Resting on the floor; needs a bunk'; }
      else {
        const goals = site.rooms.filter(r => breathable(r) && thermalSafe(r)).flatMap(r => r.cells.map(k => roomCellPosition(r,k))).filter(({x,y,z}) => livingAllowed(site,x,y,z));
        const result = advanceCrewRoutePositions(s,c,site,goals).status; if(result==='blocked')setDownBlockedRecoveryCargo(s,c,site,intent.type); c.activity = result === 'blocked' ? 'Waiting for a safe, available bunk' : 'Seeking a living area for rest';
      }
    }
    return true;
  }
  return false;
}
function finishCrewDeath(s,c) {
  dropPossession(s,c); dropOpenedMeals(s,c); dropSanitation(s,c); release(s,c); c.intent=null; dropCarriedMaterials(s,c); c.activity='Deceased';
  if (!s.chronicle?.deaths?.[c.id]) emitEvent(s,'crew.death.recorded',{entity:c.id,actor:c.id,site:`site:${c.site}`,tile:tileEntityId(c.site,c.x,c.y,c.z),reason:'death_recognized',tick:s.tick});
  log(s,`${c.name} has died.`,'danger');
}
function act(s, c, air, approaches) {
  syncCrewShelterLocation(s, c);
  if (c.health <= 0) { if (c.site !== 'transit' && c.activity !== 'Deceased') finishCrewDeath(s,c); return; }
  if (c.site === 'transit') return;
  const plannedPath=(current,from,goals)=>crewPathTo(s,current,from,goals);
  const site = s.sites[c.site], room = roomAt(site,c.x,c.y,c.z);
  updateMorale(s, c);
  decayHydration(s,c);
  c.hunger = Math.max(0, c.hunger - physiologyStatus(c).rates.hungerPerTick); c.energy = Math.max(0, c.energy - (c.job ? .065 : .03));
  const thermalDamage = thermalExposure(c, site, !breathable(room));
  if (thermalDamage) injure(s, c, thermalDamage, c.thermalStress < 0 ? 'cold exposure' : 'heat exposure');
  if (c.medical.servings > 0) { c.hunger = Math.min(100, c.hunger + 10); c.medical.servings--; digestPortion(c); eatPortion(s,c,c.medical); }
  const flame=shipmentTile(site,positionOf(c)).fire;if(flame){injure(s,c,.2+flame.intensity*.01,'fire exposure');emitEvent(s,'fire.exposure',{entity:flame.id,actor:c.id,target:tileEntityId(c.site,c.x,c.y,c.z)});}
  if (air.unmetOxygen > 0 || c.hunger <= 0 || c.hydration <= 0) injure(s, c, .5, air.unmetOxygen > 0 ? 'oxygen deprivation' : c.hunger <= 0 ? 'starvation' : 'dehydration');
  else if (breathable(room) && thermalSafe(room) && room.air > 60 && c.hunger > 40 && c.hydration > 40) c.health = Math.min(100 - c.medical.injury, c.health + .03);
  if (c.health <= 0) { finishCrewDeath(s,c); return; }
  const traversal=continueCrewTraversal(s,c,site);
  if(traversal&&traversal.status!=='blocked'){
    c.activity=traversal.status==='waiting_airlock'?'Waiting for airlock cycle':'Crossing airlock';
    deferCrewShelter(s, c, 'airlock');
    return;
  }
  if(evadeFire(s,c,site,plannedPath,release)){deferCrewShelter(s,c,'fire');return;}
  if (rescue(s, c, site, plannedPath)) {deferCrewShelter(s,c,'rescue');return;}
  if (dependentCare(s, c, site, plannedPath, release)) {deferCrewShelter(s,c,'care');return;}
  // Returning workers finish or set down local parcels before seeking shelter;
  // otherwise a cancelled load in vacuum could prevent physical boarding forever.
  if(hydrationBoarding(s,c)&&hydrationRecoveryNeeded(s,c)&&recover(s,c,site)){deferCrewShelter(s,c,'recovery');return;}
  if (s.mission?.phase === 'boarding' && c.site === s.mission.site && returnCrewIds(s).includes(c.id) && c.carry && c.delivery?.kind !== 'shuttle' && haul(s,c,site,plannedPath)) {deferCrewShelter(s,c,'boarding');return;}
  if (c.site !== 'surface' && s.mission?.phase === 'boarding' && boardShuttle(s, c, site, plannedPath)) {deferCrewShelter(s,c,'boarding');return;}
  const sheltering = shelterActiveHere(s,c) && !boardingDeparture(s,c) && !(s.mission?.phase==='boarding' && c.site===s.mission.site && returnCrewIds(s).includes(c.id));
  if(c.hydration<HYDRATION.critical&&recover(s,c,site)){deferCrewShelter(s,c,'recovery');return;}
  const cover = !sheltering && dueDebrisCover(s, site, c);
  if (!sheltering && !cover && c.site !== 'surface' && (c.carry || c.intent?.type === 'salvage' && !crewOffShift(s,c)) && haulSalvage(s, c, site, plannedPath)) return;
  if ((settlementSite(site)||hydrationRecoveryNeeded(s,c)) && recover(s, c, site)) {deferCrewShelter(s,c,'recovery');return;}
  if (useSanitation(s, c, site, plannedPath, release)) {deferCrewShelter(s,c,'hygiene');return;}
  if (cover) { takeDebrisCover(s, site, c, cover); return; }
  if (sheltering) {
    if (medicalRest(s,c,site,plannedPath)) {deferCrewShelter(s,c,'medical');return;}
    if (actCrewShelter(s,c,site,release)) return;
  }
  if (c.carry && haul(s, c, site, plannedPath)) return;
  if (medicalRest(s, c, site, plannedPath)) {deferCrewShelter(s,c,'medical');return;}
  if (boardingDeparture(s, c)) { deferCrewShelter(s,c,'boarding');if (c.intent?.type === 'leisure') c.intent = null; walkToDeparture(s, c, plannedPath); return; }
  // Recovery can finish during act, after the tick's initial duty preparation.
  // Recheck before any new pickup or work while retaining earlier custody paths.
  if (crewOffShift(s,c)) {
    prepareCrewDowntime(s,c,release);
    if (!leisure(s,c,site,plannedPath)) c.activity = 'Off duty until the next local shift';
    return;
  }
  if(advanceToolPickup(s,c))return;
  if (leisure(s, c, site, plannedPath)) return;
  const j = s.jobs.find(j => j.id === c.job);
  if (j) {
    if (releaseCrewAreaWork(s,c,j,release)) return;
    const labor = laborFor(j);
    if(floraJob(j)&&!floraWorkValid(s,j)){cancelJob(s,j.id,true);return;}
    if(j.kind==='extinguish'&&!fireJobValid(s,j)){cancelJob(s,j.id,true);return;}
    if(j.kind!=='extinguish'&&shipmentTile(site,positionOf(j)).fire){release(s,c);j.blockedReason='Waiting for fire suppression';return;}
    if(animalJob(j)&&!animalJobValid(s,j)){cancelJob(s,j.id,true);return;}
    if(dispatchJob(j)&&!dispatchJobValid(s,j)){cancelJob(s,j.id,true);return;}
    if (j.kind === 'hygiene' && !hygienePatient(s, j)) { cancelJob(s, j.id, true); return; }
    if(j.kind==='hydrate'&&!hydratePatient(s,j)){cancelJob(s,j.id,true);return;}
    if (j.kind === 'feed' && !feedPatient(s, j)) { cancelJob(s, j.id, true); return; }
    if (j.kind === 'treat' && !treatmentPatient(s, j)) { cancelJob(s, j.id); return; }
    if (!c.labors[labor]) { release(s, c); return; }
    if(carcassJob(j)){if(actCarcass(s,c,j,(state,crew,site,goals)=>advanceCrewRoutePositions(state,crew,site,goals).status,release))finish(s,c,j);return;}
    if(transportJob(j)){if(actTransport(s,c,j,release))finish(s,c,j);return;}
    if (j.kind === 'operate') { operateMachine(s, c, j, site, plannedPath); return; }
    if(j.kind==='animalTreat'&&s.jobs.some(other=>other.kind==='animalCare'&&other.animal===j.animal)){release(s,c);c.activity=j.blockedReason='Waiting for animal feeding';return;}
    if(j.kind==='build'&&reserveBlocksBuilding(shipmentTile(site,positionOf(j)),j.building)){c.activity=j.blockedReason='Clear the mineral reserve before construction';return;}
    if (isResourceRelocation(j) && !resourceRelocationGoals(site,j).length) { c.activity=j.blockedReason=resourceRelocationStatus(s,j).blockedReason; return; }
    if (isItemRelocation(j) && !itemRelocationGoals(site,j).length) { c.activity=j.blockedReason=itemRelocationStatus(s,j).blockedReason; return; }
    if (!materialsReady(j)) { fetchMaterials(s, c, j, site, plannedPath); return; }
    c.activity = isResourceRelocation(j)?'Placing selected supplies on hold':isItemRelocation(j)?'Placing selected item on hold':j.kind==='trade'?'Exchanging cargo with merchant':j.kind==='launchSatellite'?'Preparing a survey satellite':j.kind==='replaceFuse'?'Replacing a spent fuse':j.kind==='chargeCell'?'Installing a power cell':dispatchJob(j)?'Slaughtering livestock for meat':j.kind==='plant'?`Planting ${FLORA[j.plantSpecies].name.toLowerCase()}`:j.kind==='waterPlant'?`Watering ${FLORA[j.plantSpecies].name.toLowerCase()}`:j.kind==='cutLichen'?'Cutting lichen for recycling':j.kind==='gather'?`Gathering ${FLORA[j.plantSpecies].name.toLowerCase()}`:j.kind==='extinguish'?'Suppressing a fire':animalJob(j) ? (j.kind==='animalTreat'?'Treating animal injuries':j.kind==='animalCare'?`Feeding and handling ${livestockDef(animalForJob(s,j)).name.toLowerCase()}`:`Collecting ${livestockDef(animalForJob(s,j)).productName.toLowerCase()}`) : j.kind === 'hydrate' ? 'Providing bedside water' : j.kind === 'hygiene' ? 'Providing bedside hygiene' : j.kind === 'feed' ? 'Serving a bedside meal' : j.kind === 'treat' ? 'Treating injuries' : j.kind === 'loadCargo' ? 'Loading freight' : j.kind === 'unloadCargo' ? 'Unloading freight' : j.kind === 'loadShuttle' ? 'Loading shuttle stores' : j.kind === 'unloadShuttle' ? 'Unloading shuttle stores' : j.kind === 'refit' ? `Installing ${SHUTTLE_FITS[j.building].name.toLowerCase()}` : j.kind === 'build' ? `Building ${BUILDINGS[j.building].name.toLowerCase()}` : j.kind === 'mine' ? 'Extracting material' : `${j.kind === 'service' ? 'Servicing' : ['repair', 'repairCable'].includes(j.kind) ? 'Repairing' : 'Dismantling'} ${j.kind.endsWith('Cable') ? 'cable' : 'structure'}`;
    const result = advanceCrewRoutePositions(s,c,site,isResourceRelocation(j)?resourceRelocationGoals(site,j):isItemRelocation(j)?itemRelocationGoals(site,j):horizontalNeighbors(positionOf(j))).status;
    if(result==='arrived'&&animalJob(j)){const a=animalForJob(s,j);if(!sameCell(positionOf(a),positionOf(j))){c.activity=j.blockedReason='Waiting for animal at the post';return;}}
    if(result==='arrived'&&dispatchJob(j)){const a=s.creatures.find(a=>a.id===j.animal);if(!sameCell(positionOf(a),positionOf(j))){c.activity=j.blockedReason='Waiting for animal at the post';return;}}
    if(result==='arrived'&&j.kind==='animalTreat'&&!animalTreatmentReady(s,j)){c.activity=j.blockedReason='Waiting for safe animal treatment conditions';return;}
    if(result==='arrived'&&j.kind==='hydrate'&&!hydrationCareReady(s,j,c)){c.activity=j.blockedReason='Waiting for patient and drinkable water';return;}
    if (result === 'arrived' && j.kind === 'hygiene' && !hygieneReady(s, j, c)) { c.activity = j.blockedReason = 'Waiting for patient and safe hygiene conditions'; return; }
    if (result === 'arrived' && j.kind === 'treat' && !treatmentReady(s, j, c)) { c.activity = j.blockedReason = 'Waiting for patient and safe treatment conditions'; return; }
    if (result === 'arrived') { j.blockedReason = null; const effort = workEffort(s,c,j,workRate(c,labor)); j.remaining -= effort; gainExperience(c, labor, effort); if (j.remaining <= 0) finish(s, c, j); }
    if (result === 'waiting_airlock') { c.activity='Waiting for airlock cycle'; j.blockedReason='Waiting for airlock cycle'; }
    if (result === 'blocked') { release(s, c); c.activity = 'Route blocked'; }
    return;
  }
  c.job = null;
  if (settlementSite(site) && haul(s, c, site, plannedPath, approaches)) return;
  if (c.site !== 'surface' && haulSalvage(s, c, site, plannedPath)) return;
  if (stepAsideFromDoor(s, site, c)) return;
  c.activity = c.site === 'surface' ? 'Available for assigned work' : 'Awaiting expedition orders';
}
export function launchSurveyedSector(s, planetId, x, y, crewIds = undefined) {
  const status = surveyedSectorStatus(s, planetId, x, y);
  if (!status.ok) return status;
  if (status.known) return launch(s, status.siteId, crewIds);
  const entry = { planetId, x, y }, id = sectorSiteId(planetId, x, y);
  const selected = selectExpeditionCrew(s, crewIds, id);
  if (!selected.ok) return selected;
  const generated = createSectorSite(s, sectorDefinition(s, entry));
  if (s.creatures.length + generated.creatures.length > 100) return { ok: false, code: 'wildlife_capacity', message: 'The colony wildlife registry is full. This sector has not been created.' };
  const candidate = { ...s, sectorSites: { ...(s.sectorSites || {}), [id]: entry }, sites: { ...s.sites, [id]: generated.site }, creatures: [...s.creatures, ...generated.creatures], outposts: { ...s.outposts, [id]: { established: false, residents: [] } } };
  if (new TextEncoder().encode(serialize(candidate)).byteLength > MAX_SAVE_BYTES - SECTOR_SAVE_HEADROOM) return { ok: false, code: 'sector_storage_capacity', message: 'This sector would exceed the colony save budget. Existing maps are unchanged.' };
  const previous = { sites: s.sites, creatures: s.creatures, outposts: s.outposts, sectorSites: s.sectorSites }, hadRegistry = Object.hasOwn(s, 'sectorSites');
  s.sites = candidate.sites; s.creatures = candidate.creatures; s.outposts = candidate.outposts; s.sectorSites = candidate.sectorSites;
  const result = launch(s, id, selected.crewIds);
  if (!result.ok) {
    Object.assign(s, previous); if (!hadRegistry) delete s.sectorSites;
    return result;
  }
  emitEvent(s, 'world.sector.prepared', { entity: `site:${id}`, planet: `planet:${planetId}`, sector: { x, y }, route: `route-${id}`, wildlife: generated.creatures.map(a => a.id), reason: 'expedition_planned', tick: s.tick });
  return { ...result, site: id };
}
export function launch(s, siteId, crewIds = undefined) {
  const blocked=expeditionLaunchBlock(s,siteId);if(blocked)return {ok:false,message:blocked.message,code:blocked.code};
  const selected=selectExpeditionCrew(s,crewIds,siteId);if(!selected.ok)return selected;
  planDeparture(s, siteId, selected.crew); updateDeparture(s, order, release);
  log(s, `Preparing expedition to ${siteDefinition(s,siteId).name}. Load supplies, then board.`, 'info'); return { ok: true };
}
function endDeparture(s,reason) {
  const d=s.departure;if(!d)return;
  s.departure=null;
  emitEvent(s,'expedition.preparation.cancelled',{entity:'colony',site:`site:${d.site}`,crewIds:[...d.crew],previous:d.stage,next:null,from:{entity:'colony',slot:'departure'},to:null,target:tileEntityId('surface',16,11),supplies:s.shuttle.supplies,requested:d.target,reason,tick:s.tick});
}
export function cancelDeparture(s) {
  if (!s.departure) return { ok: false, message: 'No departure preparation to cancel.' };
  endDeparture(s,'player');
  for (const j of [...s.jobs].filter(j => j.kind === 'loadShuttle')) cancelJob(s, j.id);
  return { ok: true };
}
function missionEvent(s,event,m,previous,next,details={}) {
  emitEvent(s,event,{entity:'colony',site:`site:${m.site}`,route:m.onward ? `onward-${m.onward.from}-${m.onward.to}` : routeDefinition(s,m.site)?.id,crewIds:[...m.crew],returnCrewIds:[...m.returnCrew],previous,next,cargo:m.cargo,tick:s.tick,...details});
}
export function launchOnward(s, siteId) {
  const ready = onwardStatus(s, siteId);
  if (!ready.ok) return ready;
  if (s.mission.phase !== 'working') return {ok:false,code:'already_boarding',message:'Finish or cancel the current departure.'};
  s.mission.onward = {from: s.mission.site, to: siteId};
  const result = recall(s, 'onward');
  if (!result.ok) delete s.mission.onward;
  return result;
}
export function recall(s,reason='player') {
  const m = s.mission;
  if (m?.phase === 'boarding' && m.onward) {
    const cancelled = m.onward;
    delete m.onward;
    missionEvent(s,'expedition.onward.cancelled',m,'boarding','boarding',{reason:'home_recall',route:`onward-${cancelled.from}-${cancelled.to}`,from:`site:${cancelled.from}`,to:'site:surface'});
    return {ok:true};
  }
  if (!m || ['returning', 'boarding'].includes(m.phase)) return { ok: false, message: 'No expedition to recall.' };
  const previous=m.phase;
  const travelers=returnCrewMembers(s),ids=returnCrewIds(s);
  if(!ids.length||travelers.length!==ids.length)return {ok:false,message:'Return passengers are unavailable.'};
  // Verify and spend an outbound turn-back's reserved fuel before changing
  // crew jobs or plans; rejected recall must not partly cancel an expedition.
  if(previous==='outbound'&&!spendReturnFuel(s))return {ok:false,message:'Return fuel unavailable.'};
  // Preserve the initiating safety reason before recall cancels terminal work.
  if (reason === 'safety_margin' && s.supplyRun?.site === m.site &&
      ((!s.supplyRun.pickupTrip && s.supplyRun.deliveredAt === null) || s.supplyRun.returnFreight?.loadedAt === null)) interruptSupplyRun(s, 'safety_recall');
  if (reason !== 'onward') delete m.onward;
  const travelerJobs=new Set(travelers.map(c=>c.job).filter(Boolean));
  const residentsRemain=s.crew.some(c=>c.health>0&&c.site===m.site&&!ids.includes(c.id)&&isResident(s,c.id,m.site));
  for (const c of travelers) { preserveOpenedMeal(c); release(s, c); c.intent = null; c.activity = 'Returning to shuttle'; }
  for (const j of [...s.jobs].filter(j => j.site === m.site && (!residentsRemain || travelerJobs.has(j.id) || isFreightJob(j)))) cancelJob(s, j.id);
  if (previous === 'outbound') { m.phase = 'returning'; m.remaining = routeTime(s, m.site); }
  else { m.phase = 'boarding'; m.remaining = 0; }
  missionEvent(s,reason === 'onward' ? 'expedition.onward.planned' : 'expedition.recalled',m,previous,m.phase,{reason,remaining:m.remaining,from:`site:${m.site}`,to:`site:${m.onward?.to || 'surface'}`});
  log(s, m.onward ? `Preparing direct travel to ${siteDefinition(s,m.onward.to).name}. Crew must reach the dock.` : 'Expedition recalled. Crew must reach the dock; uncollected salvage stays on site.'); return { ok: true };
}
function updateFieldHazards(s, m) {
  const dock = dockAt(s.sites[m.site]);
  const crew = s.crew.filter(c => returnCrewIds(s).includes(c.id) && c.site===m.site && c.health > 0 && (!dock || c.x !== dock.x || c.y !== dock.y));
  if (m.site === 'solar') {
    const storm = s.tick % 120 >= 90;
    m.heat = Math.max(0, Math.min(100, m.heat + (storm ? 2 : -.7)));
    if (m.phase === 'working' && !storm && s.tick % 15 === 0) spill(at(s.sites.solar, 10, 8), { cells: 1 });
    if (storm && s.tick % 10 === 0) { crew.forEach(c => injure(s, c, 3 * SHUTTLE_FITS[m.fit].damage, 'solar exposure')); log(s, 'Solar squall. Collectors retracted; crew sheltering.', 'danger'); }
  }

}
function updateWreckHazards(s) {
  for(const site of Object.values(s.sites)) {
    if(siteKind(site)!=='wreck')continue;
    const definition=siteDefinition(s,site.id),hazard=debrisHazard(s,site);
    if(s.tick%hazard.period!==0)continue;
    const presence=shuttlePresence(s,site.id);let exposed=0;
    for(const c of s.crew.filter(c=>c.site===site.id&&c.health>0)) {
      const cover = debrisProtection(site, presence, c);
      if (cover) {
        if (s.debrisCover) emitEvent(s,'wreck.debris.sheltered',{entity:c.id,site:'site:'+site.id,
          target:tileEntityId(site.id,c.x,c.y,c.z),reason:cover,pass:s.tick});
        continue;
      }
      const shield=presence.present&&returnCrewIds(s).includes(c.id)?SHUTTLE_FITS[s.mission.fit].damage:1,damage=hazard.damage*shield;
      injure(s,c,damage,'debris impact');exposed++;
      emitEvent(s,'wreck.debris.exposure',{entity:c.id,site:`site:${site.id}`,target:tileEntityId(site.id,c.x,c.y,c.z),damage,reason:'outside_shelter'});
    }
    if(exposed)log(s,`Debris impact at ${definition.name}. Exposed crew need shelter.`,'danger');
  }
}
function localRecoveryAvailable(s, c) {
  if(c.site==='surface'||!settlementSite(s.sites[c.site]))return false;
  const site=s.sites[c.site];
  const safeRooms = site.rooms.filter(r => breathable(r) && thermalSafe(r));
  const goals = safeRooms.flatMap(r => r.cells.map(k => roomCellPosition(r,k)));
  if (!goals.length || crewPathToPosition(s,site,c,goals) === null) return false;
  if (c.hunger < 25) {
    const food = site.tiles.filter(t => depotWithdrawalBudget(t,'stock','food') >= 1 || depotWithdrawalAllowed(t,'drop','food') && (t.drop?.food || 0) >= 1 || t.building === 'dock' && t.hp > 0 && (t.imports?.food || 0) >= 1).map(positionOf);
    if (!food.length || crewPathToPosition(s,site,c,food) === null) return false;
  }
  if(c.hydration<25&&!drinkingGoals(s,c,site).length)return false;
  return true;
}
function updateMission(s) {
  const m = s.mission; if (!m) return;
  if (['working', 'boarding'].includes(m.phase)) {
    updateFieldHazards(s, m);
    for (const c of returnCrewMembers(s).filter(c => c.health <= 0 && c.site !== 'transit')) { dropOpenedMeals(s,c); release(s, c); c.intent = null; if (c.carry) dropCarriedMaterials(s, c); }
  }
  if (m.phase === 'boarding') {
    const site = s.sites[m.site], dock = dockAt(site), ids=returnCrewIds(s), passengers=returnCrewMembers(s), crew=passengers.filter(c=>c.health>0);
    if (!ids.length || passengers.length!==ids.length || (!crew.length&&!allReturnTravelersDead(s)) || !dock || s.jobs.some(isFreightJob) || crew.some(c => c.site!==m.site || !sameCell(positionOf(c),positionOf(dock)) || c.carry || c.rescue || c.airlockTraversal)) return;
    const onward = m.onward ? fundOnward(s, m.onward.to) : null;
    if (onward ? !onward.ok : !spendReturnFuel(s)) return;
    for (const helper of s.crew) if (crew.some(c => c.id === helper.rescue?.patient)) releaseRescue(s,helper,'patient_boarded');
    for (const c of crew) {
      preserveOpenedMeal(c); release(s, c); c.intent = null; c.medical.bed = null;
      if(isResident(s,c.id,m.site)){
        const outpost=s.outposts[m.site],previous=[...outpost.residents];
        outpost.residents=outpost.residents.filter(id=>id!==c.id);
        emitEvent(s,'outpost.residence.removed',{entity:c.id,site:`site:${m.site}`,previous,next:[...outpost.residents],reason:onward ? 'onward_boarded' : 'return_boarded',tick:s.tick});
      }
      c.site = 'transit'; c.activity = 'Returning to colony';
    }
    if (onward) {
      m.site = m.onward.to; m.crew = [...ids]; m.returnCrew = [...ids];
      m.returnFuel = onward.returnFuel; m.kitReserved = onward.kitReserved;
      m.collector = false; m.heat = 0; m.phase = 'outbound'; m.remaining = onward.route.travel;
      for (const c of crew) c.activity = `In transit to ${siteDefinition(s,m.site).name}`;
      missionEvent(s,'expedition.onward.departed',m,'boarding','outbound',{
        route: onward.route.id, from: tileEntityId(site.id,dock.x,dock.y,positionOf(dock).z), to: `site:${m.site}`,
        consumed: onward.cost, fromFreight: onward.fromFreight, suitRefills: onward.suitRefills, airHeat: onward.airHeat,
        aboard: crew.map(c=>c.id), remaining: m.remaining, returnFuel: m.returnFuel});
      log(s, `Shuttle departed directly for ${siteDefinition(s,m.site).name}.`);
      return;
    }
    m.phase = 'returning'; m.remaining = routeTime(s, m.site);
    missionEvent(s,'expedition.return.departed',m,'boarding','returning',{reason:'team_boarded',from:tileEntityId(site.id,dock.x,dock.y),to:'site:surface',aboard:crew.map(c=>c.id),remaining:m.remaining});
    log(s, 'Team aboard. Shuttle returning with loaded cargo.'); return;
  }
  if (m.phase !== 'working') {
    if (--m.remaining > 0) return;
    if (m.phase === 'outbound') {
      const onwardFrom = m.onward?.from;
      const destination = s.sites[m.site], sector = Object.hasOwn(s.sectorSites || {}, m.site);
      // Conditions can change after departure. Keep the paid flight and its
      // home reserve and solar kit intact until the actual dock is usable.
      // A first sector landing creates its dock by deploying the reserved kit.
      const firstLanding = onwardFrom && sectorKitRequired(s,m.site);
      const existingDock = onwardFrom && !firstLanding ? dockAt(destination) : null;
      const approach = firstLanding ? siteDefinition(s,m.site).landing : existingDock && positionOf(existingDock);
      if (onwardFrom && (!approach || !passablePosition(destination,approach))) { m.remaining = 1; return; }
      if (m.kitReserved && deployKit(s) === false) { m.remaining = 1; return; }
      const dock = sector || onwardFrom ? dockAt(destination) : null;
      delete m.onward;
      m.phase = 'working'; s.sites[m.site].explored = true;
      const landing = dock ? positionOf(dock) : sector ? siteDefinition(s,m.site).landing : null;
      const adjacent = landing && horizontalNeighbors(landing).find(p => passablePosition(destination,p));
      m.crew.forEach((id, i) => { const c = s.crew.find(c => c.id === id); c.site = m.site; if (landing) Object.assign(c, i && adjacent ? adjacent : landing); else { c.x = siteKind(destination) === 'wreck' ? 4 + i : 5 + i; c.y = 10; c.z = 0; } c.activity = 'Expedition ready'; });
      missionEvent(s,onwardFrom ? 'expedition.onward.arrived' : 'expedition.arrived',m,'outbound','working',{reason:'outbound_transit_completed',...(onwardFrom ? {route:`onward-${onwardFrom}-${m.site}`} : {}),from:`site:${onwardFrom || 'surface'}`,to:`site:${m.site}`,positions:m.crew.map(id=>{const c=s.crew.find(c=>c.id===id);return {entity:id,tile:tileEntityId(c.site,c.x,c.y,positionOf(c).z)};}),collector:m.collector});
      log(s, `Arrived at ${siteDefinition(s,m.site).name}. ${m.site === 'solar' ? 'Collectors deployed.' : 'Designate material for salvage.'}`, 'discovery');
    } else {
      const returned=[];
      for (const c of returnCrewMembers(s)) { if (c.site !== 'transit') continue; c.site = 'surface'; c.x = 10; c.y = 11; c.z=0; c.activity = 'Returned from expedition'; returned.push(c.id); }
      spill(at(s.sites.surface, 16, 11), m.cargo);
      if (m.cargo.components&&!s.flags.salvageReturned) {
        s.flags.salvageReturned=true;
        missionEvent(s,'expedition.upgrade.unlocked',m,false,true,{reason:'components_returned',unlock:'salvageReturned',destination:'site:solar',target:tileEntityId('surface',16,11),components:m.cargo.components});
      }
      if (m.cargo.components && !s.flags.tibblesIntroduced) {
        s.flags.tibblesIntroduced = true;
        const pestId = `tibble-${s.nextId++}`;
        s.creatures.push({ id: pestId, species: 'tibble', site: 'surface', x: 8, y: 10, z: 0, health: 100, fed: 30, age: 0 });
        emitEvent(s,'pest.arrived',{entity:pestId,target:tileEntityId('surface',8,10),origin:'site:'+m.site});
        log(s, 'A pale seed-mite crawled out of the recovered cargo. Food stores are at risk. Build a biofilter trap near the depot.', 'danger');
      }
      s.stats.returned++; s.stats.solarCells += m.cargo.cells || 0;
      s.mission=null;
      missionEvent(s,'expedition.returned',m,'returning',null,{reason:'return_transit_completed',from:{entity:'colony',slot:'mission.cargo'},to:{entity:tileEntityId('surface',16,11),slot:'drop'},returned,remainingAtSite:m.crew.filter(id=>s.crew.find(c=>c.id===id).site===m.site)});
      log(s, `Expedition home. Awaiting unloading: ${resourceEntries(m.cargo).map(([r, n]) => `${n} ${r}`).join(', ') || 'no cargo'}.`, 'good');
    }
    return;
  }
  const crew = returnCrewMembers(s);
  if (crew.some(c => c.health < 40 || (c.oxygen < airThreshold(c) || c.energy < 25 || c.hunger < 25 || c.hydration < 25) && !localRecoveryAvailable(s,c)) || (m.site === 'comet' && s.tick + routeTime(s, 'comet') + returnWalk(s, (current,from,goals)=>crewPathTo(s,current,from,goals)) + 5 >= s.comet.leaves)) { log(s, 'Automatic recall: expedition safety margin reached.', 'danger'); recall(s,'safety_margin'); return; }

}
function homeHabitatRoom(site, room) {
  if (!room || !room.cells.some(cell => {
    const [x, y] = cell.split(',').map(Number);
    return ['scrubber', 'farm', 'bunk'].includes(at(site, x, y).building);
  })) return false;
  // Bound cycling chambers deliberately use suits. Require the complete room
  // match so a damaged chamber that merges into a habitat cannot hide a warning.
  return !site.tiles.some(t => t.building === 'airlockController' && t.airlock?.binding
    && t.airlock.chamberCells.length === room.cells.length && airlockCells(room).every(cell => t.airlock.chamberCells.includes(cell)));
}
export function step(s, ticks = 1) {
  for (let n = 0; n < ticks; n++) {
    reconcileCarcasses(s,cancelJob);capture(s, 'external');
    const pastureBefore=pastureSnapshot(s), habitatBefore=habitatSnapshot(s);
    let shiftBefore = crewShiftSnapshot(s);
    s.tick++; emitSeasonTransitions(s, s.tick - 1); emitDaylightTransitions(s, s.tick - 1); updateTrade(s, cancelJob); updatePopulation(s); reconcileHousing(s); const site = s.sites.surface; updateDebris(s); flowPlumbing(s); flowLiquids(s);
    shiftBefore = emitCrewShiftTransitions(s, shiftBefore);
    prepareAirlocks(s);
    updateProductionPowerReserves(s);
    const operating = Object.values(s.sites).map(current => [current, updatePower(s, current)]);
    gateAirlocks(s);
    pumpLiquids(s); operatePlumbing(s); updateGasNetworks(s); updateAtmosphere(s); updateThermal(s); updateWaterVapor(s); updateReactorCooling(s); updateFire(s); reconcileAirlocks(s); prepareFire(s,order,cancelJob); updateCarcasses(s);updateFood(s, (current,from,goals)=>crewPathTo(s,current,from,goals)); updateSanitation(s);
    for (const job of [...s.jobs].filter(isFreightJob)) if (!freightWorkValid(s,job)) cancelJob(s,job.id,true);
    for (const [current, equipment] of operating) recordOperation(s, current, equipment);
    scheduleMaintenance(s, order);
    updateIndustry(s, roomAt, order);
    updateDeparture(s, order, release);
    prepareMedicine(s, order, cancelJob, release, (current,from,goals)=>crewPathTo(s,current,from,goals));
    prepareNursing(s, order, cancelJob, release, (current,from,goals)=>crewPathTo(s,current,from,goals));
    prepareHydrationCare(s,order,cancelJob,release);
    prepareHygiene(s, order, cancelJob, release);
    reconcileTransport(s,cancelJob);reconcileCarcasses(s,cancelJob);
    prepareHusbandry(s,order,cancelJob);
    prepareDowntime(s, release);
    reconcileFloraJobs(s);reconcileExtractionJobs(s);
    prepareCrewAreaWork(s, release);
    updateExtractionOrders(s, {order, cancelJob});
    updateCultivationOrders(s, {order, cancelJob});
    updateConstructionPlans(s, {order});
    assignJobs(s);
    const breathing = new Map();
    let habitatSuitAssistance = false;
    for (const current of Object.values(s.sites)) for (const [id, allocation] of breatheBatch(current, s.crew)) {
      breathing.set(id, allocation);
      if (current === site && (allocation.suitOxygen > 0 || allocation.unmetOxygen > 0)) {
        const c = s.crew.find(member => member.id === id);
        if (homeHabitatRoom(site, roomAt(site,c.x,c.y,c.z))) habitatSuitAssistance = true;
      }
      if (allocation.suitOxygen > 0 || allocation.refillOxygen > 0 || allocation.unmetOxygen > 0)
        emitEvent(s, 'crew.air.allocated', { entity: id, actor: id, site: `site:${current.id}`, ...allocation });
    }
    // No saved reservations. Only shuttle-only teams use this walking
    // limit, preserving the behavior of existing global assistance.
    const approaches = s.jobSupplyScope === 'shuttle' ? new Map() : null;
    for (const c of s.crew) {
      const scheduledRest = !!c.intent?.shiftRest;
      act(s, c, breathing.get(c.id), approaches);
      if (scheduledRest && !c.intent?.shiftRest) emitEvent(s, 'crew.shift.rest_finished', {
        entity: c.id, actor: c.id, site: `site:${c.site}`, reason: 'activity_changed', nextIntent: c.intent?.type ?? null });
    }
    for (const [current] of operating) closePowerWork(s, current);
    reconcileAirlocks(s);
    updateWreckHazards(s); updateMission(s);
    reconcileNursing(s, cancelJob); reconcileHygiene(s, cancelJob); reconcileHydrationCare(s,cancelJob);
    updateDeparture(s, order, release); tryDeparture(s, log);
    reconcileTransport(s,cancelJob);
    updateEcology(s);reconcileCarcasses(s,cancelJob);
    reconcileFloraJobs(s);reconcileExtractionJobs(s);
    reconcileTransport(s,cancelJob);
    prepareHusbandry(s,order,cancelJob);
    prepareFire(s,order,cancelJob);
    updateCrewLife(s); reconcileHousing(s); reconcileAirlocks(s);
    updateHerdWarning(s);
    for (const current of Object.values(s.sites)) {
      settleQuickDoors(s, current);
      refreshAtmosphere(current);
      refreshPower(s, current);
    }
    const unsafe = site.rooms.some(r => homeHabitatRoom(site, r) && !breathable(r));
    const airWarning = unsafe || habitatSuitAssistance;
    if (airWarning !== !!s.flags.airWarning) {
      s.flags.airWarning = airWarning;
      log(s, unsafe ? 'Habitat air is unsafe. Crew are using suits; check pressure, exhaled gas, seals, and life support.'
        : habitatSuitAssistance ? 'Habitat air reserves are low. Crew need suit oxygen to breathe; check breathing mix and life support.'
        : 'Habitat air supply supports breathing again.', airWarning ? 'danger' : 'good');
    }
    const thermalDanger = site.rooms.some(r => !thermalSafe(r) && r.cells.some(k => { const [x, y] = k.split(',').map(Number); return ['bunk', 'farm', 'medicalCot'].includes(at(site, x, y).building); }));
    if (thermalDanger !== !!s.flags.thermalWarning) { s.flags.thermalWarning = thermalDanger; log(s, thermalDanger ? 'Habitat temperature is unsafe. Check climate units, power and hull seals.' : 'Habitat temperature is safe again.', thermalDanger ? 'danger' : 'good'); }
    updateSupplyRun(s, supplyRunOps);
    updateSupplyPolicies(s, supplyPolicyOps);
    refreshStandbyPower(s);
    syncResources(s);
    if (s.tick === 95) { s.anomaly = { id: 'dead-channel', title: 'The voice on channel zero', description: 'An obsolete rescue beacon is repeating your landing clearance. The recording is dated eleven years from now. A narrow-band echo might reveal a supply cache—or something could be listening.', resolved: false }; log(s, 'Unregistered transmission on a dead rescue frequency. Review the signal in colony status.', 'discovery'); }
    if (s.tick === s.comet.arrives) { s.sites.comet.explored = true; log(s, 'The Wayfarer enters range. A brief window to harvest ice and volatiles.', 'discovery'); }
    if (s.tick === s.comet.leaves) { log(s, 'The Wayfarer is leaving this region. Next pass is being calculated.'); s.comet = { arrives: s.tick + 400, leaves: s.tick + 700 }; }
    if (s.tick % 300 === 220) log(s, 'Nightfall. Solar arrays offline; habitat draws on battery reserves.');
    if (s.tick % 300 === 0) log(s, 'Sunrise. Solar generation restored.', 'good');
    s.objectives = { build: s.stats.built > 0, extract: s.stats.mined > 0, salvage: !!s.flags.salvageReturned, advanced: site.tiles.some(t => t.building === 'advanced'), solar: s.stats.solarCells > 0 };
    recordPastureChanges(s,pastureBefore); recordHabitatChanges(s,habitatBefore);
    emitCrewShiftTransitions(s, shiftBefore);
    capture(s, 'simulation.tick');
  }
}
function updateEcology(s) {
  const pastureMaps = new Map(), positions=new Map(s.creatures.map(a=>[a.id,positionOf(a)]));
  for (const creature of [...s.creatures]) {
    if(creature.health<=0){if(isLivestock(creature))registerAnimalDeath(s,creature,'unknown');continue;}
    const site=s.sites[creature.site];
    if(!pastureMaps.has(site.id))pastureMaps.set(site.id,pastureRegions(site));
    const pastures=pastureMaps.get(site.id);
    const region=pastures.byCell.get(cellKey(positionOf(creature))),post=creature.husbandry?.post;
    const roamPasture=!!region?.enclosed&&!!post&&pastures.byCell.get(cellKey(post))===region;
    const def=livestockDef(creature);
    const traits=animalTraits(creature);
    creature.age++; creature.fed = Math.max(0, creature.fed - (traits?(adult(creature)?traits.metabolism:traits.juvenileMetabolism):.015));
    if(def){updateAnimalHealth(s,creature);if(creature.health<=0)continue;}
    const flame=shipmentTile(site,positionOf(creature)).fire;
    if(flame){const damage=.2+flame.intensity*.01;if(def)injureAnimal(s,creature,damage,'fire');else creature.health=Math.max(0,creature.health-damage);emitEvent(s,'fire.exposure',{entity:flame.id,actor:creature.id,target:tileEntityId(creature.site,creature.x,creature.y,creature.z)});if(creature.health<=0){if(!def)emitEvent(s,'animal.died',{entity:creature.id,cause:'fire'});}else {const route=animalPathToPosition(site,creature,horizontalNeighbors(positionOf(creature)));if(route?.length)moveAnimal(s,creature,route[0],'fire_escape');}continue;}
    if(def){animalCondition(s,creature);if(creature.health<=0)continue;if(heldForTransport(s,creature))continue;if(moveAssignedAnimal(s,creature,animalPath,roamPasture))continue;}
    if (s.tick % (def?.movementTicks || 5) !== 0) continue;
    if (def) {
      const tile = shipmentTile(site,positionOf(creature));
      if (def.grazesLichen && floraBiomass(tile) > 0) { const bite=adult(creature)?5:2.5,eaten=consumeLichen(s,site,tile,bite,creature.id);creature.fed=Math.min(100,creature.fed+4*eaten/bite);if(eaten>0)emitEvent(s,'animal.grazed',{entity:creature.id,target:tileEntityId(site.id,tile.x,tile.y,tile.z),plant:floraId(site.id,tile.x,tile.y,'lichen',tile.z),lichen:eaten}); }
      else { const choices = walkingNeighbors(site,positionOf(creature)).filter(p => animalPassablePosition(site,p) && ['ground','floor'].includes(shipmentTile(site,p).terrain) && (!shipmentTile(site,p).building || ['fence','pastureGate','husbandryPost'].includes(shipmentTile(site,p).building)) && (roamPasture || !creature.husbandry.post || (creature.husbandry.post.z===p.z&&distance([p.x,p.y],[creature.husbandry.post.x,creature.husbandry.post.y])<=2))); if (choices.length) { if(def.grazesLichen)choices.sort((a, b) => floraBiomass(shipmentTile(site,b)) - floraBiomass(shipmentTile(site,a))); moveAnimal(s,creature,choices[Math.floor(random(s) * Math.min(2, choices.length))],def.grazesLichen?'grazing':'wandering'); } }
    } else if (creature.species === 'tibble') {
      const foodTiles = site.tiles.filter(t => (t.stock?.food || 0) >= 1 || (t.machine?.output.food || 0) >= 1 || (t.drop?.food || 0) >= 1);
      const p = animalPathToPosition(site, creature, foodTiles.map(positionOf));
      if (p?.length) moveAnimal(s,creature,p[0],'food');
      if (p?.length === 0 && s.tick % 30 === 0) {
        const here = shipmentTile(site,positionOf(creature));
        const food = [here.stock, here.machine?.output, here.drop].find(v => (v?.food || 0) >= 1);
        if (!food || !take(food, { food: 1 })) continue;
        if (here.drop && !quantity(here.drop)) here.drop = null;
        creature.fed = Math.min(100, creature.fed + 25);
        const t = shipmentTile(site,positionOf(creature)); if (t.building === 'farm') t.hp = Math.max(0, t.hp - 5);
        emitEvent(s,'pest.fed',{entity:creature.id,target:tileEntityId(site.id,creature.x,creature.y,creature.z),food:1});
        log(s, 'Tibbles consumed a ration from the colony’s biomass supply.', 'danger');
      }
      if (creature.fed >= 70 && creature.age >= 60 && s.creatures.filter(c => c.species === 'tibble').length < 12) { creature.fed -= 40; creature.age = 0; const child={ ...creature, id: `tibble-${s.nextId++}`, fed: 20, age: 0 };s.creatures.push(child);emitEvent(s,'pest.born',{entity:child.id,parent:creature.id,target:tileEntityId(site.id,child.x,child.y,child.z)}); log(s, 'A tibble clutch has hatched. Contain the infestation before it grows.', 'danger'); }
    }
  }
  updateBreeding(s,positions);
  updateBiofilters(s, log);
  updateFlora(s);
}
export function resolveSignal(s, investigate) {
  if (!s.anomaly || s.anomaly.resolved) return { ok: false, message: 'No unresolved signal.' };
  if (investigate && !spend(s, { components: 1 }, connectedTo(s, [16, 11]))) return { ok: false, message: 'Decoding requires 1 component.' };
  s.anomaly.resolved = true;
  if (investigate) { spill(at(s.sites.surface, 16, 11), { fuel: 3 }); for (const c of s.crew) c.energy = Math.max(0, c.energy - 8); log(s, 'The signal led to a buried fuel cache. Now it repeats the names of your crew. Nobody slept well. (3 fuel awaiting haul, crew energy −8)', 'discovery'); }
  else log(s, 'Channel zero isolated. For a moment, the receiver continued speaking without power.');
  return { ok: true };
}
export function dischargeCell(s, x = null, y = null, z = 0, siteId = 'surface') {
  if (z == null) z = 0;
  if ((x == null) !== (y == null)) return { ok: false, message: 'Provide both bank coordinates, or neither.' };
  const site = s.sites[siteId];
  if (!site) return { ok: false, message: 'Select an existing colony site.' };
  const banks = site.tiles.filter(t => t.building === 'battery' && t.hp > 0 && (x == null || (t.x === x && t.y === y && t.z === z)));
  const open = banks.filter(t => BATTERY_CAPACITY - t.charge >= CELL_CHARGE - 1e-9 && !s.jobs.some(j => j.kind === 'chargeCell' && j.site === site.id && sameCell(positionOf(j), positionOf(t))));
  open.sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
  if (!open.length) return { ok: false, message: x == null ? 'Need 100 kJ of free capacity in a healthy battery bank.' : 'Select a healthy battery bank with 100 kJ free.' };
  let failure = { ok: false, message: 'Need a stored power cell and a crew route to the bank.' };
  for (const bank of open) {
    const result = order(s, site.id, bank.x, bank.y, 'chargeCell', null, bank.z);
    if (result.ok) return result;
    failure = result;
    if (x != null) break;
  }
  return failure;
}
export function orderTrade(s, offer) {
  const landing = s.trade?.visitor?.landing;
  if (!landing) return { ok: false, code: 'visitor_unavailable', message: 'Wait for a merchant to land.' };
  return order(s, 'surface', landing.x, landing.y, 'trade', offer, landing.z);
}
export function launchSatellite(s,siteId,x,y,z=0){return order(s,siteId,x,y,'launchSatellite',null,z);}
export function serialize(s) { return JSON.stringify(s); }
function legacyMeatShadow(value){
  if(!value||typeof value!=='object')return false;
  if(['bristlemeat','glazemeat'].includes(value.kind)||['bristlecap_braise','sunberry_glaze_roast'].includes(value.recipeId)||['bristlecap_braise','sunberry_glaze_roast'].includes(value.batchRecipeId))return true;
  return Object.values(value).some(legacyMeatShadow);
}
// Only physical inventories may own ore composition or parcel heat.
// Check the decoded objects so even a shadow written with an escaped JSON key is rejected.
function validateParcelOwners(s) {
  const pending = [s];
  let owners, ledgers;
  while (pending.length) {
    const value = pending.pop();
    const water = Object.hasOwn(value, '_waterHeat'), ice = Object.hasOwn(value, '_iceHeat'), air = Object.hasOwn(value, '_airHeat');
    const ore = Object.hasOwn(value, '_ore');
    if (water || ice || air || ore) {
      if (ore && s.version < 134) throw new Error('Legacy save contains ore composition.');
      if (water && s.version < 83) throw new Error('Legacy save contains packaged water heat.');
      if (ice && s.version < 84) throw new Error('Legacy save contains packaged ice heat.');
      if (air && s.version < 85) throw new Error('Legacy save contains packaged air heat.');
      owners ??= new Set(itemOwners(s).map(owner => owner.inventory));
      if (ore && (!owners.has(value) || !validOreLots(value))) throw new Error('Invalid ore composition or inventory owner.');
      if (water && (!owners.has(value) || !validPackagedWater(value))) throw new Error('Invalid packaged water heat or inventory owner.');
      if (ice && (!owners.has(value) || !validPackagedIce(value))) throw new Error('Invalid packaged ice heat or inventory owner.');
      if (air && (!owners.has(value) || !validPackagedAir(value))) throw new Error('Invalid packaged air heat or inventory owner.');
    }
    if (Object.hasOwn(value, 'suitHeat')) {
      if (s.version < 85) throw new Error('Legacy save contains suit heat.');
      if (!s.crew.includes(value) || !validSuitHeat(value)) throw new Error('Invalid suit heat or oxygen owner.');
    }
    if (Object.hasOwn(value, 'packagingIn') || Object.hasOwn(value, 'packagingOut')) {
      if (s.version < 85) throw new Error('Legacy save contains thermal packaging history.');
      ledgers ??= new Set(Object.values(s.sites).map(site => site.thermal));
      if (!ledgers.has(value)) throw new Error('Invalid thermal packaging ledger owner.');
    }
    for (const key in value) {
      const child = value[key];
      if (child && typeof child === 'object') pending.push(child);
    }
  }
}
export function deserialize(text) {
  if (text.length > MAX_SAVE_BYTES) throw new Error('Save is too large.');
  const s = JSON.parse(text),legacySolarModel=s?.version<59, legacyRoomPressure=s?.version<75,legacyGasHeat=s?.version<78,legacyWaterHeat=s?.version<79,legacyWaterPhases=s?.version<80,legacyWaterVapor=s?.version<81,legacyCompression=s?.version<82;
  if (Number.isInteger(s?.version) && s.version >= 1 && s.version <= 39) throw new Error('Legacy square-grid saves (schemas 1–39) cannot be loaded into the hex colony. Export the original save and use the preserved square version to continue it.');
  if (!Number.isInteger(s?.version) || s.version < 40 || s.version > VERSION || s.grid !== GRID) throw new Error(`Unsupported save topology: schemas 40–${VERSION} require grid hex-odd-q-v1.`);
  if ( !Number.isSafeInteger(s.tick) || s.tick < 0 || !Number.isInteger(s.rng) || !Number.isSafeInteger(s.nextId)) throw new Error('Unsupported or invalid save.');
  if (!s.sites || !Array.isArray(s.crew) || s.crew.length < 7 || s.crew.length > MAX_CREW || (s.version < 72 && s.crew.length !== 7) || !Array.isArray(s.jobs) || !Array.isArray(s.log) || !s.stats || !s.comet || !s.flags || !s.objectives) throw new Error('Incomplete save.');
  validateLayerThermal(s, s.version);
  if (s.version < 137 && Object.values(s.sites).some(site =>
    Array.isArray(site?.incidents) && site.incidents.some(i => ['thermal_shock', 'thermal_fatigue'].includes(i?.cause)))) {
    throw new Error('Unexpected thermal fracture in legacy incident history.');
  }
  validateOriginalMinerals(s);
  const originalVersion = s.version;
  if(originalVersion<153 && s.jobs.some(j=>j?.kind==='cutLichen'))throw new Error('Legacy save contains a lichen cutting order.');
  validateOriginalJobSupplyAssistance(s, originalVersion);
  validateOriginalConstructionOutputs(s, originalVersion);
  validateOriginalReactorReserves(s, originalVersion);
  validateOriginalSeasons(s, originalVersion);
  validateOriginalCrewShifts(s, originalVersion);
  validateOriginalDepotReserves(s, originalVersion);
  validateOriginalCrewBuffers(s, originalVersion);
  validateOriginalProductionPowerReserve(s, originalVersion);
  validateOriginalDaylightCalendar(s, originalVersion);
  validateOriginalGrainMilling(s);
  gateOriginalCultivationOrders(s, s.version);
  gateOriginalHousing(s, s.version);
  gateOriginalPhysiology(s, originalVersion);
  gateOriginalReturnFreight(s, s.version);
  gateOriginalSupplyReturns(s, s.version);
  validateOriginalHydration(s);migrateHydration(s);
  const legacyIce = s.version < 84;
  validateTrade(s);
  validateOnward(s);
  validateSupplyRun(s);
  validateOriginalRemoteFreight(s);
  validateOriginalFlightAir(s, originalVersion);
  if (s.version < 105 && s.jobs.some(j => j?.kind === 'chargeCell' && j.site !== 'surface')) throw new Error('Remote power-cell installation is not valid in this older save.');
  validateSupplyPolicies(s);
  validateExtractionOrders(s); validateCultivationOrders(s);
  validateConstructionPlans(s);
  validateProductionLinks(s);
  validateOriginalWaterRecovery(s);
  validateOriginalConstructionProduction(s);
  validateOriginalDispatchProduction(s);
  validateOriginalWorkshopSupplies(s);
  validateProductionConditions(s);
  validateCrewAreas(s);
  validateDepotItemFilters(s);
  validateDepotFoodAndOreFilters(s);
  validateDepotWithdrawalHolds(s);
  validateOriginalToolReclamation(s);
  validateOriginalItemHolds(s);
  validateResourceRelocations(s);
  normalizePileHolds(s);
  validateOriginalItemRelocations(s);
  validateOriginalItemReclamation(s);
  validateChronicle(s);
  const legacyPackaging = s.version < 85;
  validateParcelOwners(s);
  if(legacyCompression&&legacyGasWorkShadow(s))throw new Error('Legacy save contains gas compression state.');
  if(s.version<76&&(s.region?.schema===3||Object.hasOwn(s,'satellites')||s.jobs.some(j=>j.kind==='launchSatellite')||Object.values(s.sites).some(site=>Object.hasOwn(site.liquids||{},'initial')||site.tiles?.some(t=>['biome','temperatureOffset','basin','initialWater'].some(k=>Object.hasOwn(t,k))))))throw new Error('Legacy procedural environment or satellite state.');
  if(s.version<77&&(Object.hasOwn(s,'sectorSites')||(Array.isArray(s.creatures)&&s.creatures.some(c=>c&&Object.hasOwn(c,'site')&&c.site!=='surface'))))throw new Error('Legacy sector or off-site wildlife state.');
  if(legacyGasHeat&&Object.values(s.sites).some(site=>site.rooms?.some(r=>Object.hasOwn(r,'gasThermal'))||['gasInitial','gasLoaded','gasVented'].some(k=>Object.hasOwn(site.thermal||{},k))||site.tiles?.some(t=>[t.pipe,t.gasStore].some(n=>n&&Object.hasOwn(n,'heat')))))throw new Error('Legacy save contains gas thermal state.');
  if(legacyWaterHeat&&Object.values(s.sites).some(site=>['waterInitial','waterLoaded','waterRemoved'].some(k=>Object.hasOwn(site.thermal||{},k))||site.tiles?.some(t=>Object.hasOwn(t,'liquidHeat')||[t.waterPipe,t.waterStore].some(n=>n&&Object.hasOwn(n,'heat')))))throw new Error('Legacy save contains water thermal state.');
  if(legacyWaterVapor&&Object.values(s.sites).some(site=>Object.hasOwn(site,'vapor')||site.tiles?.some(t=>[t.pipe,t.gasStore].some(n=>n&&(Object.hasOwn(n,'condensate')||Object.hasOwn(n.gas||{},'vapor'))))||[...(site.rooms||[]).map(r=>r.gas),site.atmosphere?.vented,site.atmosphere?.injected,...['loaded','extracted','delivered','vented'].map(k=>site.gasNetwork?.[k])].some(g=>g&&Object.hasOwn(g,'vapor'))))throw new Error('Legacy save contains water vapor state.');
  if(s.version<72&&Object.hasOwn(s,'population'))throw new Error('Legacy population state.');
  migrateDaylightCalendar(s, originalVersion);
  migratePhysiology(s, originalVersion);
  if(s.version<64&&s.resources){if((s.resources.tools||0)!==0)throw new Error('Legacy tools.');s.resources.tools=0;}
  for (const r of RESOURCES) if (!Number.isFinite(s.resources?.[r]) || s.resources[r] < 0) throw new Error('Invalid resources.');
  if(s.version<65&&Object.values(s.sites).some(site=>!['surface','comet'].includes(site.id)&&site.tiles?.some(t=>t.deposit?.resource==='ice')))throw new Error('Legacy ice reserve site.');
  if(s.version<68&&Object.hasOwn(s,'region')&&s.region?.schema!==1)throw new Error('Legacy planetary region schema.');
  if(s.version>=65)validateRegion(s);
  validateDaylightCalendar(s);
  validateSeasons(s);
  validateReactorReserves(s);
  validateJobSupplyAssistance(s);
  for (const id of Object.keys(siteDefinitions(s))) {
    const site = s.sites[id], size = s.version>=65 ? siteDefinition(s,id).size : id === 'surface' ? 26 : 18;
    if (site?.id !== id || site.size !== size || site.tiles?.length !== size ** 2 * (s.version>=55?site.levels?.length:1) || !Array.isArray(site.rooms) || !site.power) throw new Error('Invalid site.');
    site.tiles.forEach((t, i) => { if (t.x !== i % size || t.y !== Math.floor((i % (size*size)) / size) || !['ground', 'rock', 'ore', 'floor', 'deck', 'ice', 'void'].includes(t.terrain) || (t.building && !BUILDINGS[t.building] && !['shuttle', 'dock', 'salvage', 'volatile', 'collector'].includes(t.building)) || !Number.isFinite(t.hp)) throw new Error('Invalid tile.'); });
  }
  if(s.version<69&&(Object.values(s.sites).some(site=>site.tiles.some(t=>t.building==='fuelSynthesizer'))||s.jobs.some(j=>j.building==='fuelSynthesizer')))throw new Error('Legacy fuel synthesizer or job.');
  if(s.version<70&&s.jobs.some(j=>j.kind==='chargeCell'))throw new Error('Legacy power-cell installation job.');
  if(s.version<74)rejectLegacyFuses(s);
  if(s.version<73&&Object.values(s.sites).some(site=>site.tiles.some(t=>t.protection&&(Object.hasOwn(t.protection,'overload')||['overload','wet_fault_and_overload'].includes(t.protection.mode)||t.protection.cause==='overload'))))throw new Error('Legacy breaker overload state.');
  if(s.version<71)for(const site of Object.values(s.sites))for(const t of site.tiles){
    if(t.storage&&Object.hasOwn(t.storage,'limits'))throw new Error('Legacy depot delivery limits.');
    if(t.building==='stockpile'&&t.storage&&typeof t.storage==='object'&&!Array.isArray(t.storage))t.storage.limits={};
  }
  if(s.version<67)rejectLegacyEquipment(s);
  if(s.version<66)rejectLegacyMaterials(s);
  if(s.version<65)migrateRegion(s);
  validateUtilityState(s);
  validateDeckState(s, { legacy: s.version <= 46 });
  validateShipmentLocations(s, { legacy: s.version <= 47 });
  validateCrewLocations(s, { legacy: s.version <= 48 });
  validateAnimalLocations(s, { legacy: s.version <= 49 });
  validateAirlockLocations(s, { legacy: s.version <= 50 });
  validateRoomLocations(s, { legacy: s.version <= 51 });
  validateHazardLocations(s, { legacy: s.version <= 52 });
  validateDesignationLocations(s, { legacy: s.version <= 53 });
  if(s.version<64&&(Object.values(s.sites).some(site=>site.tiles.some(t=>t.building==='toolbench'))||s.jobs.some(j=>j.building==='toolbench')||s.crew.some(c=>c.intent?.type==='equipTool')||itemOwners(s).some(({inventory})=>(inventory.tools||0)>0||inventory._items?.some(i=>i.kind!==undefined))))throw new Error('Legacy tools or workshop.');
  if(s.version<63&&(Object.values(s.sites).some(site=>site.tiles.some(t=>t.deposit?.resource==='ore'))||s.jobs.some(j=>j.kind==='mine'&&(j.z??0)!==0)))throw new Error('Legacy impact ore or upper extraction job.');
  if(s.version<62&&(Object.values(s.sites).some(site=>site.tiles.some(t=>t.building==='planter'))||s.jobs.some(j=>j.building==='planter'||(j.z??0)!==0&&['plant','waterPlant','gather'].includes(j.kind))))throw new Error('Legacy planter or upper cultivation job.');
  if(s.version<61&&s.jobs.some(j=>(j.z??0)!==0&&(j.kind==='extinguish'||j.automaticMaintenance)))throw new Error('Legacy upper hazard response job.');
  if(s.version<=45&&(s.creatures?.some(a=>['death','body','carcass'].some(k=>Object.hasOwn(a,k)))||s.jobs.some(j=>dispatchJob(j)||carcassJob(j))))throw new Error('Legacy livestock death or body shadow.');
  if(s.version<=45&&legacyMeatShadow(s))throw new Error('Legacy meat or butchery recipe shadow.');
  if(s.version<=44&&Array.isArray(s.creatures)&&s.creatures.some(a=>Object.hasOwn(a,'genetics')||a.lifecycle?.brood&&Object.hasOwn(a.lifecycle.brood,'inheritance')))throw new Error('Legacy livestock genetics shadow.');
  if(s.version===40){initializeProduction(s);s.version=41;}
  if(s.version===41){initializeFlora(s);s.version=42;}
  if(s.version===42){initializeAnimalHealth(s);s.version=43;}
  if(s.version===43){
    if(s.jobs.some(j=>j.kind==='plant'||j.kind==='waterPlant'))throw new Error('Legacy cultivation order.');
    if(s.jobs.some(j=>Object.hasOwn(j,'plantGeneration')))throw new Error('Legacy plant generation shadow.');
    initializeCultivation(s,{legacy:true});
    for(const j of s.jobs)if(j.kind==='gather')j.plantGeneration='native';
    s.version=44;
  }
  if(s.version===44){initializeAnimalTraits(s,{legacy:true});s.version=45;}
  if(s.version===45){initializeAnimalDeaths(s,{legacy:true});s.version=46;}
  if(s.version===46){migrateDeckZero(s);s.version=47;}
  if(s.version===47){migrateShipmentLocations(s);s.version=48;}
  if(s.version===48){migrateCrewLocations(s);s.version=49;}
  if(s.version===49){migrateAnimalLocations(s);s.version=50;}
  if(s.version===50){migrateAirlockLocations(s);s.version=51;}
  if(s.version===51){migrateRoomLocations(s);s.version=52;}
  if(s.version===52){migrateHazardLocations(s);s.version=53;}
  if(s.version===53){migrateDesignationLocations(s);s.version=54;}
  if(s.version===54)s.version=55;
  if(s.version===55)s.version=56;
  if(s.version===56){for(const site of Object.values(s.sites))site.utilityLinks=[];s.version=VERSION;}
  if(s.version===57)s.version=VERSION;
  if(s.version===58)s.version=VERSION;
  if(s.version===59)s.version=VERSION;
  if(s.version===60)s.version=VERSION;
  if(s.version===61)s.version=VERSION;
  if(s.version===62)s.version=VERSION;
  if(s.version===63)s.version=VERSION;
  if(s.version===64)s.version=VERSION;
  if(s.version===65)s.version=VERSION;
  if(s.version===66)s.version=VERSION;
  if(s.version===67)s.version=VERSION;
  if(s.version===68)s.version=69;
  if(s.version===69)s.version=VERSION;
  if(s.version===70)s.version=VERSION;
  if(s.version===71)s.version=VERSION;
  if(s.version===72)s.version=VERSION;
  if(s.version===73)s.version=VERSION;
  if(s.version>=74 && s.version<VERSION)s.version=VERSION;
  if(legacyWaterVapor)initializeWaterVapor(s);
  const ids = new Set();
  for (const c of s.crew) {
    if (ids.has(c.id) || typeof c.name !== 'string' || c.name.length > 80 || !(c.site==='transit'||Object.hasOwn(s.sites,c.site)) || ![c.health, c.oxygen, c.energy, c.hunger, c.skill].every(Number.isFinite) || !Number.isInteger(c.x) || !Number.isInteger(c.y) || (c.site !== 'transit' && !inside(s.sites[c.site], c.x, c.y))) throw new Error('Invalid crew.');
    ids.add(c.id);
  }
  if (s.mission && (!siteDefinition(s,s.mission.site)?.fuel || !['outbound', 'working', 'boarding', 'returning'].includes(s.mission.phase) || !Array.isArray(s.mission.crew) || !expeditionCrewCountAllowed(s,s.mission.site,s.mission.crew.length) || new Set(s.mission.crew).size !== s.mission.crew.length || !s.mission.crew.every(id => ids.has(id)) || !Number.isFinite(s.mission.remaining) || !s.mission.cargo)) throw new Error('Invalid expedition.');
  const amount = v => Number.isFinite(v) && v >= 0;
  const percent = v => amount(v) && v <= 100;
  const inventory = v => v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([r, n]) => r === '_food' || r === '_items' || r === '_waterHeat' || r === '_iceHeat' || r === '_airHeat' || r === '_ore' || (RESOURCES.includes(r) && amount(n))) && validOreLots(v) && validFoodLots(v) && validItemLots(v) && validPackagedWater(v) && validPackagedIce(v) && validPackagedAir(v);
  validateOutpostState(s);
  if (!Number.isSafeInteger(s.comet.arrives) || !Number.isSafeInteger(s.comet.leaves) || s.comet.leaves <= s.comet.arrives || !Object.values(s.stats).every(amount)) throw new Error('Invalid simulation counters.');
  for (const site of Object.values(s.sites)) {
    if (!Object.hasOwn(siteDefinitions(s),site.id) || !Object.values(site.power).every(amount) || !percent(site.air)) throw new Error('Invalid environment.');
    const gasValid = gas => gas && typeof gas === 'object' && !Array.isArray(gas) && Object.keys(gas).length === GASES.length && GASES.every(k => amount(gas[k]));
    const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-8;
    const atmosphere = site.atmosphere;
    if (!atmosphere || atmosphere.tick !== s.tick || !gasValid(atmosphere.vented) || !gasValid(atmosphere.injected) || !amount(atmosphere.breathed) || !amount(atmosphere.refilled)) throw new Error('Invalid atmosphere history.');
    for (const room of site.rooms) if (!Array.isArray(room.cells) || !percent(room.air) || typeof room.sealed !== 'boolean' || !room.cells.every(k => typeof k === 'string' && /^\d+,\d+$/.test(k) && inside(site, ...k.split(',').map(Number)))) throw new Error('Invalid room.');
    const occupied = new Set();
    for (const r of site.rooms) {
      if (!r.cells.length || r.volume !== r.cells.length || !gasValid(r.gas) || !Number.isFinite(gasAmount(r.gas))) throw new Error('Invalid room gas or volume.');
      for (const k of r.cells) { if (occupied.has(roomCellKey(r,k))) throw new Error('Overlapping room volumes.'); occupied.add(roomCellKey(r,k)); }
      const derived = { ...r, ...(legacyRoomPressure?{heat:undefined}:{}) }; refreshRoom(derived);
      if (!['pressure', 'oxygenFraction', 'co2Fraction', 'air'].every(k => close(r[k], derived[k]))) throw new Error('Room readings do not match stored gas and heat.');
    }
    validatePressureDoors(s,site,originalVersion);
    const topology = { ...site, thermal: { ...site.thermal }, rooms: [], atmosphere: { ...atmosphere, vented: { ...atmosphere.vented } } }; updateRooms(topology);
    const signature = r => `${r.z}:`+[...r.cells].sort().join(';');
    const expected = new Map(topology.rooms.map(r => [signature(r), r]));
    if (expected.size !== site.rooms.length || site.rooms.some(r => { const match = expected.get(signature(r)); return !match || match.sealed !== r.sealed || !close(match.leakArea, r.leakArea); })) throw new Error('Compartment topology does not match the habitat.');
    const volume = site.rooms.reduce((n, r) => n + r.volume, 0);
    if (site.air !== (volume ? Math.round(site.rooms.reduce((n, r) => n + r.air * r.volume, 0) / volume) : 0)) throw new Error('Habitat air display does not match the rooms.');
    for (const t of site.tiles) if (!percent(t.hp) || !Number.isInteger(t.variant) || t.variant < 0 || t.variant > 3 || (t.drop !== null && !inventory(t.drop))) throw new Error('Invalid tile state.');
    for (const t of site.tiles) {
      if (t.building === 'stockpile' ? !inventory(t.stock) : t.stock !== undefined) throw new Error('Invalid depot inventory.');
      const recipe = recipeFor(t), selected=recipeFor(t,'selected'), m = t.machine;
      if (!RECIPES[t.building]) { if (m !== undefined) throw new Error('Inventory attached to a missing machine.'); continue; }
      if(!recipe||!selected)throw new Error('Invalid production recipe.');
      if (!m || !inventory(m.input) || !inventory(m.output) || !inventory(m.batch) || typeof m.enabled !== 'boolean' || typeof m.status !== 'string' || m.status.length > 120 || !Number.isFinite(m.progress) || m.progress < 0 || m.progress > recipe.duration) throw new Error('Invalid machine state.');
      const preparedIce = !legacyIce && t.building === 'iceProcessor' && m.batch.ice > 0 && m.progress === recipe.duration;
      const readyIce = preparedIce && packagedIceHeat(m.batch) >= m.batch.ice * MELTING_KELVIN;
      if ((m.progress === recipe.duration && !preparedIce) || readyIce !== (m.iceAwaitingUnload === true))
        throw new Error('Invalid completed machine progress.');
      if (resourceEntries(m.input).some(([r, n]) => !selected.input[r] || n > selected.input[r] * 2) || resourceEntries(m.output).some(([r]) => t.building === 'toolbench' ? !Object.values(TOOL_RECIPES).some(candidate => candidate.output[r]) : !recipe.output[r]) || quantity(m.output) > OUTPUT_CAPACITY) throw new Error('Invalid machine buffers.');
      if (m.legacyCrop !== undefined && (m.legacyCrop !== true || t.building !== 'farm' || m.batch.water !== 1 || resourceEntries(m.batch).some(([r, n]) => r !== 'water' && n))) throw new Error('Invalid legacy crop.');
      const batchInput = m.legacyCrop ? { water: 1 } : recipe.input;
      if (quantity(m.batch) ? RESOURCES.some(r => (m.batch[r] || 0) !== (batchInput[r] || 0)) : m.progress !== 0) throw new Error('Invalid production batch.');
      if (quantity(m.batch)&&recipe.foodKinds&&Object.entries(recipe.foodKinds).some(([kind,n])=>Math.abs(foodOfKind(m.batch,kind)-n)>1e-8))throw new Error('Invalid production ingredients.');
      if(quantity(m.batch)&&usesRawFood(recipe)&&Math.abs(rawFood(m.batch)-(m.batch.food||0))>1e-8)throw new Error('Prepared food cannot be a raw ingredient.');
      if ((recipe.lifeSupport || recipe.automatic) && quantity(m.batch)) throw new Error('Life support does not hold a production batch.');
    }
  }
  for (const c of s.crew) if (!validCrewId(c.id) || ![c.health, c.oxygen, c.energy, c.hunger].every(percent) || c.skill <= 0 || c.skill > 10 || !/^#[0-9a-fA-F]{6}$/.test(c.color) || (c.carry && !inventory(c.carry))) throw new Error('Invalid crew state.');
  const claimedBeds = new Set();
  const orbitalDelivery = (d, c) => d?.kind === 'shuttle' && returnCrewIds(s).includes(c.id) && c.site === s.mission?.site && ['working', 'boarding'].includes(s.mission.phase) && validShipmentPosition(s.sites[c.site],d.target) && shipmentTile(s.sites[c.site],d.target).building === 'dock';
  const deliveryValid = (d,siteId) => d && ['stock', 'input', 'job'].includes(d.kind) && validShipmentPosition(s.sites[siteId],d.target) && (d.kind !== 'job' || (typeof d.job === 'string' && s.jobs.some(j => j.id === d.job && j.site === siteId && sameCell(j,d.target))));
  const validKinds=(kinds,total)=>kinds&&typeof kinds==='object'&&!Array.isArray(kinds)&&Object.keys(kinds).length>0&&Object.entries(kinds).every(([kind,n])=>Object.hasOwn(FOOD_KINDS,kind)&&Number.isFinite(n)&&n>0)&&Math.abs(Object.values(kinds).reduce((n,v)=>n+v,0)-total)<1e-8;
  const validDeliveryRecipe=(delivery,siteId)=>{
    if(delivery?.recipeId===undefined)return true;
    if(delivery.kind!=='input'||!validShipmentPosition(s.sites[siteId],delivery.target))return false;
    // A destination may have been dismantled since pickup; hauling recovers the physical cargo.
    return delivery.recipeId!=='legacy_crop'&&(Object.hasOwn(CROPS,delivery.recipeId)||Object.hasOwn(MEAL_RECIPES,delivery.recipeId)||Object.hasOwn(MILLING_RECIPES,delivery.recipeId)||Object.hasOwn(TOOL_RECIPES,delivery.recipeId));
  };
  for (const c of s.crew) {
    if(c.delivery&&!validDeliveryRecipe(c.delivery,c.site))throw new Error('Invalid shipment recipe.');
    if ((c.carry && (c.site==='transit' || quantity(c.carry) > CARRY_CAPACITY || (c.delivery != null && !deliveryValid(c.delivery,c.site) && !orbitalDelivery(c.delivery,c)))) || (!c.carry && c.delivery != null)) throw new Error('Invalid carried shipment.');
    if (!c.skills || !c.labors || !Object.keys(LABORS).every(id => typeof c.labors[id] === 'boolean' && Number.isInteger(c.skills[id]?.level) && c.skills[id].level >= 0 && c.skills[id].level <= 10 && amount(c.skills[id].xp) && c.skills[id].xp <= 170) || !percent(c.morale) || !Object.hasOwn(LABORS, c.favoriteLabor) || !['steady', 'cautious', 'driven', 'social'].includes(c.temperament)) throw new Error('Invalid crew capabilities.');
    if (!Array.isArray(c.memories) || c.memories.length > 8 || !c.memories.every(m => amount(m.tick) && m.tick <= s.tick && typeof m.kind === 'string' && typeof m.text === 'string' && m.text.length < 300 && Number.isFinite(m.mood) && Math.abs(m.mood) <= 100)) throw new Error('Invalid crew memories.');
    if (c.intent !== null) {
      const intent = c.intent;
      if (intent.type === 'salvage') {
        if (c.carry || c.job || !returnCrewIds(s).includes(c.id) || s.mission?.phase !== 'working' || c.site !== s.mission.site || !validShipmentPosition(s.sites[c.site],intent.target) || !inventory(intent.items) || quantity(intent.items) <= 0 || quantity(intent.items) > CARRY_CAPACITY) throw new Error('Invalid salvage pickup.');
        continue;
      }
      if (!intent || !['air', 'rest', 'meal', 'drink', 'haul', 'leisure', 'medical', 'temperature', 'sanitation', 'equipTool'].includes(intent.type) || c.site === 'transit' || c.job || (intent.target !== null && !(intent.type === 'haul' ? validShipmentPosition(s.sites[c.site],intent.target) : validCrewPosition(s.sites[c.site],intent.target))) || (intent.type === 'haul' && !intent.target) || (intent.type === 'meal' && (!Number.isInteger(intent.servings) || intent.servings < 0 || intent.servings > 8))) throw new Error('Invalid crew intention.');
      if(intent.type==='haul'&&(!validDeliveryRecipe(intent.destination,c.site)||(intent.recipeId!==undefined&&intent.recipeId!==intent.destination?.recipeId)||(intent.foodKinds!==undefined&&!validKinds(intent.foodKinds,intent.items?.food||0))))throw new Error('Invalid food pickup claim.');
      if(intent.type==='haul'&&intent.foodKinds!==undefined){
        const recipe=Object.hasOwn(MEAL_RECIPES,intent.recipeId)?MEAL_RECIPES[intent.recipeId]:Object.hasOwn(MILLING_RECIPES,intent.recipeId)?MILLING_RECIPES[intent.recipeId]:null;
        if(!recipe||intent.destination.kind!=='input'||intent.items.food>recipe.input.food*2+1e-8||recipe.foodKinds&&Object.entries(intent.foodKinds).some(([kind,n])=>!recipe.foodKinds[kind]||n>recipe.foodKinds[kind]*2+1e-8))throw new Error('Pickup ingredients do not match the claimed recipe.');
      }
      if (intent.type === 'rest' && intent.target) { const k = `${c.site}/${cellKey(intent.target)}`; if (claimedBeds.has(k)) throw new Error('Bunk reserved twice.'); claimedBeds.add(k); }
      if (intent.type === 'haul' && (c.carry || !['stock', 'drop', 'output', 'imports'].includes(intent.source) || !inventory(intent.items) || quantity(intent.items) <= 0 || quantity(intent.items) > CARRY_CAPACITY || !deliveryValid(intent.destination,c.site) || intent.destination.kind === 'job')) throw new Error('Invalid pickup reservation.');
    }
  }
  validateUtilityJobs(s);
  validateStairJobs(s);
  const jobs = new Set(); const reserved = new Map();
  if (s.jobs.length > 2000) throw new Error('Too many orders.');
  for (const j of s.jobs) {
    if (![1, 3, 5].includes(j.priority) || (j.blockedReason !== null && typeof j.blockedReason !== 'string')) throw new Error('Invalid job priority.');
    if (typeof j.id !== 'string' || !/^job-\d+$/.test(j.id) || jobs.has(j.id) || !s.sites[j.site] || !Number.isInteger(j.x) || !Number.isInteger(j.y) || !inside(s.sites[j.site], j.x, j.y) || !['build', 'mine', 'gather', 'cutLichen', 'plant', 'waterPlant', 'remove', 'repair', 'service', 'refit', 'loadShuttle', 'unloadShuttle', 'loadCargo', 'unloadCargo', 'repairWaterPipe', 'removeWaterPipe', 'repairPipe', 'removePipe', 'repairCable', 'removeCable', 'treat', 'feed', 'hydrate', 'hygiene', 'operate', 'animalDispatch','animalButcher','animalDiscard','animalCare', 'animalHarvest', 'animalTreat', 'animalLead', 'extinguish', 'chargeCell', 'replaceFuse', 'launchSatellite', 'trade', 'relocateItem', 'relocateResource'].includes(j.kind) || !inventory(j.cost) || !amount(j.remaining) || !amount(j.work) || j.work === 0 || j.remaining > j.work || (j.kind === 'build' && !BUILDINGS[j.building]) || (j.worker && !ids.has(j.worker))) throw new Error('Invalid work order.');
    const k = (isItemRelocation(j) || isResourceRelocation(j)) ? `relocation/${j.id}` : ['feed', 'hydrate', 'hygiene'].includes(j.kind) ? `${j.kind}/${j.patient}` : `${['operate','extinguish'].includes(j.kind) ? j.kind+'/' : ''}${j.site}/${cellKey(positionOf(j))}`;
    const claims=reserved.get(k)||[],prior=claims[0];
    if(claims.length&&!(claims.length===1&&prior.animal===j.animal&&['animalCare','animalTreat'].includes(j.kind)&&['animalCare','animalTreat'].includes(prior.kind)&&prior.kind!==j.kind))throw new Error('Duplicate tile reservation.');
    reserved.set(k,[...claims,j]);jobs.add(j.id);
    if (j.worker && !s.crew.some(c=>c.id===j.worker&&c.job===j.id&&c.site===j.site)) throw new Error('Invalid worker reservation.');
    if (!inventory(j.materials) || !Array.isArray(j.sources) || !j.sources.every(source => validShipmentPosition(s.sites[j.site],{x:source.x,y:source.y,z:source.z}) && (source.kind === 'output' ? (s.version >= 129 || isItemRelocation(j) || isResourceRelocation(j)) : ['stock', 'drop', 'imports', 'freight'].includes(source.kind)) && inventory(source.items))) throw new Error('Invalid material reservation.');
    const ingredients=j.kind==='animalCare'?livestockDef(s.creatures.find(c=>c.id===j.animal))?.feedKinds:j.kind==='plant'&&Object.hasOwn(FLORA,j.plantSpecies)&&FLORA[j.plantSpecies].foodKind?{[FLORA[j.plantSpecies].foodKind]:CULTIVATION.plantFood}:null;
    if(ingredients?(!validKinds(j.foodKinds,j.cost.food||0)||Object.keys(j.foodKinds).length!==Object.keys(ingredients).length||Object.entries(ingredients).some(([kind,n])=>j.foodKinds[kind]!==n)):j.foodKinds!==undefined)throw new Error('Invalid typed ingredient reservation.');
    if(ingredients){
      const parcels=[j.materials,...j.sources.map(source=>source.items),...s.crew.filter(c=>c.delivery?.kind==='job'&&c.delivery.job===j.id).map(c=>c.carry)];
      if(parcels.some(inv=>Math.abs(Object.keys(ingredients).reduce((n,kind)=>n+foodOfKind(inv,kind),0)-(inv?.food||0))>1e-8)||Object.entries(ingredients).some(([kind,n])=>parcels.reduce((total,inv)=>total+foodOfKind(inv,kind),0)>n+1e-8))throw new Error('Reserved food contains incompatible ingredients.');
    }
    if(j.kind==='chargeCell'&&(j.building!==null||Object.keys(j.cost).length!==1||j.cost.cells!==1||j.work!==CELL_INSTALL_WORK||j.missingFood!==0||j.foodSpoiled!==0))throw new Error('Invalid paid power-cell installation.');
    if(j.kind==='build'&&j.building==='stairwell'){const def=BUILDINGS.stairwell;if(j.work!==def.work||Object.keys(j.cost).length!==Object.keys(def.cost).length||Object.entries(def.cost).some(([r,n])=>j.cost[r]!==n))throw new Error('Invalid paid stairwell order.');}
    if(j.kind==='operate'&&j.worker){const c=s.crew.find(c=>c.id===j.worker),recipe=recipeFor(shipmentTile(s.sites[j.site],positionOf(j)));if((c.skills.production?.level||0)<(recipe?.minSkill||0))throw new Error('Production operator lacks recipe skill.');}
    if(j.kind==='cutLichen'){
      if(!validSavedLichenCut(s,j))throw new Error('Invalid lichen cutting order.');
    }else if(j.kind==='gather'){
      if(!Object.hasOwn(FLORA,j.plantSpecies)||!FLORA[j.plantSpecies].foodKind||!Number.isSafeInteger(j.plantHarvests)||j.plantHarvests<0||j.building!==null||j.work!==FLORA[j.plantSpecies].work||Object.keys(j.cost).length||Object.keys(j.materials).length||j.sources.length||j.missingFood!==0||j.foodSpoiled!==0||!gatheringJobValid(s,j))throw new Error('Invalid gathering order.');
    }else if(j.kind==='plant'||j.kind==='waterPlant'){
      const resource=j.kind==='plant'?'food':'water',cost=j.kind==='plant'?CULTIVATION.plantFood:CULTIVATION.waterDose,work=j.kind==='plant'?CULTIVATION.plantWork:CULTIVATION.waterWork;
      if(j.building!==null||j.plantHarvests!==undefined||Object.keys(j.cost).length!==1||j.cost[resource]!==cost||j.work!==work||!cultivationJobValid(s,j)||(j.kind==='plant'?j.plantGeneration!==undefined:j.foodKinds!==undefined||j.missingFood!==0||j.foodSpoiled!==0))throw new Error('Invalid cultivation order.');
    }else if(j.plantSpecies!==undefined||j.plantHarvests!==undefined||j.plantGeneration!==undefined)throw new Error('Plant reservation on unrelated work.');
    const reservedItems = { ...j.materials }; j.sources.forEach(source => addCounts(reservedItems, source.items));
    for (const c of s.crew) if (c.delivery?.kind === 'job' && c.delivery.job === j.id) addCounts(reservedItems, c.carry);
    if (j.remaining < j.work && !materialsReady(j) && !(j.foodSpoiled > 0 && RESOURCES.filter(r => r !== 'food').every(r => (j.materials[r] || 0) >= (j.cost[r] || 0)))) throw new Error('Work performed without delivered materials.');
    if (RESOURCES.some(r => Math.abs((reservedItems[r] || 0) + (r === 'food' ? j.missingFood : 0) - (j.cost[r] || 0)) > 1e-8)) throw new Error('Material reservation does not match order.');
  }
  validateResourceRelocations(s);
  validateItemRelocations(s);
  validateItemReclamation(s);
  validateMaterials(s);
  for (const c of s.crew) if (c.job && (!jobs.has(c.job) || s.jobs.find(j => j.id === c.job)?.worker !== c.id)) throw new Error('Invalid job assignment.');
  if (s.mission) {
    if (!inventory(s.mission.cargo) || !amount(s.mission.remaining) || !percent(s.mission.heat)) throw new Error('Invalid expedition cargo.');
    const expected = ['working', 'boarding'].includes(s.mission.phase) ? s.mission.site : 'transit';
    if (!s.mission.crew.every(id => {const c=s.crew.find(c=>c.id===id);return c.health<=0 || c.site===expected || s.mission.phase==='returning'&&!returnCrewIds(s).includes(id)&&c.site===s.mission.site&&isResident(s,id,s.mission.site);})) throw new Error('Expedition crew are in the wrong location.');
  }
  for (const c of s.crew) {
    const resident=residentSite(s,c.id);
    if(resident&&c.health>0&&c.site!==resident)throw new Error('Outpost resident is in the wrong location.');
    if(c.site!=='surface'&&c.health>0&&!resident){
      const active=s.mission&&(s.mission.phase==='returning'?returnCrewIds(s):s.mission.crew).includes(c.id);
      if(!active)throw new Error('Crew are stranded outside an expedition.');
    }
  }
  if (!Array.isArray(s.creatures) || s.creatures.length > 100 || !s.creatures.every(c => c && typeof c.id === 'string' && (isLivestock(c)||c.species==='tibble') && settlementSite(s.sites[c.site]) && Number.isInteger(c.x) && Number.isInteger(c.y) && inside(s.sites[c.site], c.x, c.y) && percent(c.health) && percent(c.fed) && amount(c.age))) throw new Error('Invalid wildlife.');
  if (s.anomaly !== null && (typeof s.anomaly.title !== 'string' || typeof s.anomaly.description !== 'string' || typeof s.anomaly.resolved !== 'boolean')) throw new Error('Invalid signal.');
  if (s.log.length > 60 || !s.log.every(e => amount(e.tick) && typeof e.message === 'string' && e.message.length < 4000)) throw new Error('Invalid event log.');
  validateAnimalHealth(s); validateFlora(s); validateCultivation(s); validateAirlocks(s); validateFreightState(s); validateBreakers(s); validateFuses(s); validateFuseWork(s); validateSatellites(s); validateEnvironment(s); validatePlumbing(s,{legacyHeat:legacyWaterHeat}); validateGasNetworks(s,{legacyHeat:legacyGasHeat}); validateLiquids(s); validateWaterVapor(s); validateReactors(s); validateFire(s); validateTransport(s); validateHusbandry(s); validateBreeding(s); validateAnimalTraits(s); validateCarcasses(s); validatePastures(s); validateWater(s); validateHousing(s); validateComfort(s); validatePossessions(s);validateToolPickups(s); validateDesignations(s); validateHygiene(s); validateSanitation(s); validateFood(s); validateThermal(s,{legacyHeat:legacyGasHeat,legacyWaterHeat,legacyCompression,legacyPackaging}); validateStorage(s); validateDepotReserves(s); validateCrewBuffers(s); validateProduction(s); validateProductionPowerReserves(s); validateMedicine(s); validateNursing(s); validateHydration(s); validateCrewLife(s); validateCrewShifts(s); validateShuttle(s); validatePreflight(s);
  validateReliability(s); validatePopulation(s); validatePhysiology(s); validateExtractionOrders(s); validateCultivationOrders(s); validateConstructionPlans(s);
  // Validate the saved standby and heater previews under their own rules
  // before a new flight forecast can change the surface power requests.
  const legacyService = originalVersion >= 138 && originalVersion < 141 &&
    ['loading', 'preparing'].includes(s.supplyRun?.phase) &&
    s.sites.surface.tiles.some(t => t.machine?.productionStandby || t.machine?.surplusHeat);
  const powerState = legacySolarModel ? {...s,version:58} : legacyWaterPhases ? {...s,version:79} :
    legacyService ? {...s,version:originalVersion} : s;
  for (const site of Object.values(s.sites)) validatePower(powerState,site);
  if (legacyService) {
    refreshPower(s,s.sites.surface,false);
    validatePower(s,s.sites.surface);
  }
  const recorded = s.resources; syncResources(s);
  if (RESOURCES.some(r => Math.abs(recorded[r] - s.resources[r]) > 1e-9)) throw new Error('Depot totals do not match stored materials.');
  if(legacyGasHeat)initializeGasHeat(s,{legacy:true});
  if(legacyWaterHeat)initializeWaterThermal(s);
  if(legacyWaterPhases)for(const site of Object.values(s.sites)){refreshPower(s,site,false);validatePower(s,site);}
  if(legacyRoomPressure||legacyGasHeat)for(const site of Object.values(s.sites))refreshAtmosphere(site);
  // Admit the historical heat balance before adding the new neutral ledger.
  if(legacyCompression)for(const site of Object.values(s.sites))initializeGasWork(site);
  validateGasWork(s);
  if (legacyPackaging) for (const site of Object.values(s.sites)) {
    site.thermal.packagingIn = 0;
    site.thermal.packagingOut = 0;
  }
  if (legacyPackaging) validateThermal(s);
  if (legacyGasHeat || legacyWaterHeat || legacyCompression) { validateGasNetworks(s); validatePlumbing(s); }
  return s;
}

export function setUtilityRiser(s,siteId,connection,enabled){
 const result=configureUtility(s,siteId,connection,enabled);if(result.ok)refreshPower(s,s.sites[siteId]);return result;
}
