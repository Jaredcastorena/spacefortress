import { pestControl } from './pest-control.js';
import { oreProfile, oreLots } from './ore-lots.js';
import { seasonStatus } from './planet-seasons.js';
import { reactorReserveStatus } from './reactor-reserve.js';
import { constructionExtractionDemand } from './construction-extraction.js';
import { jobSupplyAssistanceEnabled, jobSupplyStatus, jobSupplyScope } from './job-supply.js';
import { climateStatus } from './planet-climate.js';
import { daylightStatus } from './daylight.js';
import { assignedBunk, bunkSite, housingObstruction } from './housing.js';
import { hydrationStatus } from './hydration.js';
import { physiologyStatus } from './crew-physiology.js';
import { debrisCoverStatus } from './debris-cover.js';
import { cabinPlan } from './cabin.js';
import { gasFeedPlans } from './gas-feed.js';
import { nightPowerPlans } from './night-power.js';
import { constructionPlanStatus } from './construction-plans.js';
import { isResourceRelocation, resourceRelocationStatus, resourceRelocationSources } from './resource-relocation.js';
import { suitGasStatus } from './suit-thermal.js';
import { packagedAirHeat, packagedAirStatus, packagedIceHeat, packagedIceStatus, packagedWaterHeat, packagedWaterStatus } from './packaged-water.js';
import {waterKelvin,waterPhase} from './water-thermal.js';
import {KELVIN_ZERO} from './thermal-units.js';
import {roomHeatCapacity} from './gas-thermal.js';
import {roomVaporStatus} from './water-vapor.js';
import { onwardRoute, onwardStatus } from './onward-travel.js';
import { supplyRunEvent, supplyRunStatus } from './supply-runs.js';
import { supplyPolicyEvent, supplyPolicyStatus } from './supply-policies.js';
import { extractionOrderStatus, extractionSourcePlan } from './extraction-orders.js';
import { cultivationOrderStatus } from './cultivation-orders.js';
import { productionLinksStatus } from './production-links.js';
import { crewBufferStatus } from './crew-buffer.js';
import { depotReserveStatus } from './depot-reserves.js';
import { productionPowerReserveStatus } from './production-power-reserve.js';
import { productionConditionsStatus } from './production-conditions.js';
import { crewAreaStatus } from './crew-areas.js';
import { shelterStatus } from './crew-shelter.js';
import { crewTrafficIndex } from './crew-traffic.js';
import { depotItemFilterStatus } from './depot-item-filters.js';
import { depotOreFilterStatus } from './depot-ore-filters.js';
import { depotFoodFilterStatus } from './depot-food-filters.js';
import { depotHoldStatus, pileHoldStatus } from './depot-holds.js';
import { recordChronicle, chronicleStatus } from './chronicle.js';
import { tradeStatus, TRADE } from './trade.js';
import { populationStatus } from './population.js';
import {materialStatus} from './materials.js';
import { outpostSiteIds, planetDefinitions, siteDefinition } from './region.js';
import { planetSurveyStatus } from './satellites.js';
import {jobToolStatus} from './tools.js';
import { incomingInventory } from './inventory-reservations.js';
import { tileEntityId, cellKey } from './spatial.js';
import {extractionStatus} from './extraction.js';
import {solarStatus} from './solar.js';
import { floraStatus, plantingEligibility, wateringEligibility } from './flora.js';
import { FLORA } from './flora-data.js';
import { productionEligibility, productionDaylightStatus, productionStandbyStatus, autoHeatStatus, surplusHeatStatus, heatStorageStatus } from './production.js';
import { animalHealthStatus } from './animal-health.js';
import { animalTraits } from './animal-traits.js';
import { carcassPosition, carcassStatus, dispatchEligibility, butcheryEligibility, discardEligibility } from './animal-carcasses.js';
import { livestockDef } from './livestock-data.js';
import { expeditionCrewStatus, expeditionCandidates, expeditionLaunchBlock, expeditionCrewLimits } from './expedition-readiness.js';
import { returnCrewIds } from './expedition.js';
import { residentIds, shuttleLocation, shuttlePresence } from './outposts.js';
import { outpostReadiness } from './outpost-readiness.js';
import { freightStatus, flightAirStatus } from './freight.js';
import { departureReadiness } from './preflight.js';
import { plumbingStatus } from './plumbing.js';
import { batteryCoverage, protectionConditions, climateBoostStatus } from './power.js';
import { gasStatus } from './gas-networks.js';
import { reactorTemperature, radiatorTargets, radiatorBlock } from './reactors.js';
import { transportStatus } from './animal-transport.js';
import { breedingStatus } from './breeding.js';
import { pastureRegions, animalPasture } from './pastures.js';
import { husbandryStatus } from './husbandry.js';
import { pathTo } from './simulation.js';
import { foodLots } from './food-lots.js';
import { waterSupply } from './water.js';
import { itemOwners } from './item-lots.js';
import { isItemRelocation, itemRelocationStatus } from './item-relocation.js';
import { itemReclamationStatus } from './item-reclamation.js';
import { roomComfort } from './comfort.js';
import { roomStatus } from './rooms.js';
import { roomAt, breathable, breathingStatus, airMeterStatus } from './atmosphere.js';
import { temperature } from './thermal.js';
import { airlockStatus, airlockControlOwner } from './airlock-access.js';
import { crewShiftStatus } from './crew-shifts.js';
import { workReadiness } from './crew.js';
import { suitReleaseStatus } from './suit-release-status.js';
import { resourceEntries } from './inventory.js';
import { RESOURCES } from './data.js';
import { depotUsage, depotResourceUsage } from './storage.js';
// Local, opt-in recordings. WeakMap ownership keeps instrumentation out of game saves/RNG.
export const TELEMETRY_VERSION = 108;
const sessions = new WeakMap();
const clone = value => JSON.parse(JSON.stringify(value));
export { tileEntityId } from './spatial.js';
export const roomEntityId = (site,r) => {
  const anchor=[...r.cells].sort((a,b)=>{const [ax,ay]=a.split(',').map(Number),[bx,by]=b.split(',').map(Number);return ay-by||ax-bx;})[0];
  return `room:${site}:${anchor}${r.z?`:${r.z}`:''}`;
};
export function observe(s) {
  const {sites,crew,jobs,creatures,crewAreas,extractionOrders,cultivationOrders,constructionPlans,...colony}=s;
  const selectedCrewIds=[...(s.departure?.crew||s.mission?.crew||[])],destination=s.departure?.site||s.mission?.site||null;
  const returningCrewIds=returnCrewIds(s),residences=new Map();
  const outposts=Object.fromEntries(outpostSiteIds(s).map(siteId=>{
    const residents=residentIds(s,siteId);
    for(const id of residents)residences.set(id,`site:${siteId}`);
    return [siteId,{established:s.outposts?.[siteId]?.established??false,residents}];
  }));
  const onwardPlan=s.mission?.onward;
  const onward=onwardPlan?{...onwardPlan,phase:s.mission.phase,...(s.mission.phase==='boarding'?onwardStatus(s,onwardPlan.to):{route:onwardRoute(s,onwardPlan.from,onwardPlan.to),remaining:s.mission.remaining})}:null;
  const expedition={selectedCrewIds,returnCrewIds:returningCrewIds,destination:destination?`site:${destination}`:null,crewLimits:destination?expeditionCrewLimits(s,destination):null,phase:s.departure?.stage||s.mission?.phase||'idle',preparing:!!s.departure,remaining:s.mission?.remaining||0,candidates:expeditionCandidates(s),departure:departureReadiness(s),onward};
  const {entries:chronicleEntries,...chronicle}=chronicleStatus(s,{limit:0});
  const population=populationStatus(s);
  if(population.offer)population.offer={...population.offer,physiology:physiologyStatus(population.offer)};
  const entities={colony:{type:'colony',...colony,derived:{...(colony.derived||{}),jobSupplyAssistance:jobSupplyAssistanceEnabled(s),jobSupplyScope:jobSupplyScope(s),expedition,chronicle,supplyRun:supplyRunStatus(s),supplyPolicies:supplyPolicyStatus(s),trade:tradeStatus(s),population,shuttle:{location:shuttleLocation(s)}}}};
  const constructionByTile=new Map();
  if(constructionPlans){
    entities.colony.constructionPlans={schema:constructionPlans.schema,planIds:constructionPlans.plans.map(plan=>plan.id)};
    for(const plan of constructionPlans.plans){
      const {state,blockedReason,code,cost,available,foundation}=constructionPlanStatus(s,plan);
      entities[plan.id]={type:'construction_plan',...plan,derived:{state,blockedReason,code,cost,available,foundation}};
      const target=tileEntityId(plan.site,plan.x,plan.y,plan.z);
      if(!constructionByTile.has(target))constructionByTile.set(target,[]);
      constructionByTile.get(target).push(plan.id);
    }
  }
  const cultivationByTile=new Map(),cultivationByJob=new Map();
  if(cultivationOrders){
    entities.colony.cultivationOrders={schema:cultivationOrders.schema,orderIds:cultivationOrders.orders.map(record=>record.id)};
    for(const record of cultivationOrders.orders){
      const {state,blockedReason,nextKind}=cultivationOrderStatus(s,record);
      entities[record.id]={type:'cultivation_order',...record,derived:{state,blockedReason,nextKind}};
      cultivationByTile.set(tileEntityId(record.site,record.x,record.y,record.z),record.id);
      if(record.jobId)cultivationByJob.set(record.jobId,record.id);
    }
  }
  const extractionByTile=new Map(),extractionByJob=new Map(),constructionExtractionBySite=new Map();
  if(extractionOrders){
    const sourcePlan = extractionSourcePlan(s);
    entities.colony.extractionOrders={schema:extractionOrders.schema,orderIds:extractionOrders.orders.map(record=>record.id)};
    for(const record of extractionOrders.orders){
      if(record.mode==='construction'&&!constructionExtractionBySite.has(record.site))constructionExtractionBySite.set(record.site,constructionExtractionDemand(s,record.site));
      const {state,blockedReason,constructionDemand,stockDemand,stockSources}=extractionOrderStatus(s,record,constructionExtractionBySite.get(record.site),sourcePlan);
      entities[record.id]={type:'extraction_order',...record,derived:{state,blockedReason,...(constructionDemand?{constructionDemand}:{}),...(stockDemand?{stockDemand,stockSources}:{})}};
      extractionByTile.set(tileEntityId(record.site,record.x,record.y,record.z),record.id);
      if(record.jobId)extractionByJob.set(record.jobId,record.id);
    }
  }
  if (crewAreas) {
    entities.colony.crewAreas={schema:crewAreas.schema,areaIds:crewAreas.areas.map(area=>area.id)};
    for (const area of crewAreas.areas) entities[area.id]={type:'crew_area',...area};
  }
  entities[`faction:${TRADE.faction.id}`] = {type: 'faction', ...TRADE.faction, reputation: s.trade?.reputation ?? 0};
  if (s.trade?.visitor) entities[s.trade.visitor.id] = {type: 'merchant', faction: `faction:${TRADE.faction.id}`, ...s.trade.visitor};
  for(const planet of Object.values(planetDefinitions(s)))entities[`planet:${planet.id}`]={type:'planet',...planet,derived:{survey:planetSurveyStatus(s,planet.id)}};
  for(const site of Object.values(sites)) {
    const {tiles,rooms,...environment}=site;
    const trafficIndex=crewTrafficIndex(s,site.id);
    const daylight=daylightStatus(s,site);
    const coverage=batteryCoverage(s,site,daylight);
    const debrisCover=debrisCoverStatus(s,site.id);
    const pestStatus=pestControl(s,site.id);
    const gasFeeds=gasFeedPlans(s,site.id), cabin=cabinPlan(s,site.id);
    const nightPower=nightPowerPlans(s,site.id,daylight,coverage);
    const launchBlocked=expeditionLaunchBlock(s,site.id);
    // Destination gates are distinct from selected-crew, supplies and route readiness.
    const onwardDestination=site.id!=='surface'&&s.mission&&['working','boarding'].includes(s.mission.phase)?onwardStatus(s,site.id):null;
    entities[`site:${site.id}`]={type:'site',...environment,definition:siteDefinition(s,site.id),waterSupply:waterSupply(s,site.id),derived:{...(environment.derived||{}),...(constructionExtractionBySite.has(site.id)?{constructionExtraction:constructionExtractionBySite.get(site.id)}:{}),daylight,batteryCoverage:coverage,...(nightPower.length?{nightPower}:{}),...(pestStatus?{pestControl:pestStatus}:{}),...(cabin?{cabin}:{}),...(gasFeeds.length?{gasFeeds}:{}),...(debrisCover?{debrisCover}:{}),season:seasonStatus(s,site),climate:climateStatus(s,site),expedition:{selected:destination===site.id,launchBlocked,crewLimits:expeditionCrewLimits(s,site.id),onward:onwardDestination},shuttle:shuttlePresence(s,site.id),freight:freightStatus(s,site.id),...(site.id==='surface'?{flightAir:flightAirStatus(s)}:{}),outpost:outposts[site.id]||null,habitat:outposts[site.id]?outpostReadiness(s,site.id,outposts[site.id].residents):null}};
    for(const t of tiles) {
      const crewTraffic=trafficIndex.get(cellKey(t))||null;
      const gas=(t.pipe||t.gasStore||t.gasDevice)?gasStatus(site,t):null;
      const plumbing=(t.waterPipe||t.waterStore||t.waterDevice)?plumbingStatus(s,site,t):null;
      const electrical=t.protection?protectionConditions(s,site,t):null,solar=solarStatus(s,site,t),extraction=extractionStatus(t,site);
      const previousDerived=t.reactor?{reactorTemperature:reactorTemperature(site,t),...(gas?{gasNetwork:gas}:{})}:t.radiator?{blocked:radiatorBlock(site,t),targets:radiatorTargets(site,t).map(r=>tileEntityId(site.id,r.x,r.y)),...(gas?{gasNetwork:gas}:{})}:gas;
      // Preserve established reactor/radiator and gas shapes. Independent
      // network diagnostics never overwrite another system's derived status.
      const airlock=t.building==='airlockController'?airlockStatus(s,site,t):null;
      const ownership={building:airlockControlOwner(site,t,'building'),pipe:airlockControlOwner(site,t,'pipe')};
      const owned=ownership.building||ownership.pipe;
      const crewBuffer=t.crewBuffer?crewBufferStatus(s,site.id,t):null;
      const climateBoost=climateBoostStatus(site,t);
      const airPriority=t.building==='gasTank' && t.machine ? {
        remaining:t.machine.priorityAir || 0,
        storedAir:t.machine.input.air || 0,
        incomingAir:incomingInventory(s,site.id,{kind:'input',target:t},'air'),
        available:!!(t.machine.enabled && t.hp>0 && !t.fire && !ownership.building),
      } : null;
      const lifeSupport=t.building==='scrubber' && t.machine ? {
        ...airMeterStatus(site,t),
        recycleOnly:t.machine.recycleOnly === true,
        makeUpEnabled:t.machine.enabled && !t.machine.recycleOnly,
        operating:!!(t.machine.enabled && t.powered && t.hp>0 && !t.fire && roomAt(site,t.x,t.y,t.z??0)),
        storedAir:t.machine.input.air || 0,
        incomingAir:incomingInventory(s,site.id,{kind:'input',target:t},'air'),
      } : null;
      const production=t.machine?productionEligibility(s,site,t):null;
      const productionLinks=t.machine?productionLinksStatus(s,site.id,t.x,t.y,t.z??0):null;
      const depotReserves=t.storage?.withdrawalReserves?depotReserveStatus(t):null;
      const productionPowerReserve=t.machine?.productionPowerReserve?productionPowerReserveStatus(s,site.id,t.x,t.y,t.z??0):null;
      const productionDaylight=t.machine?.daylightOnly?productionDaylightStatus(s,site,t):null;
      const productionStandby=t.machine?productionStandbyStatus(s,site,t):null;
      const autoHeat=t.machine?.autoHeat || t.machine?.iceAwaitingUnload ? autoHeatStatus(s,site,t) : null;
      const surplusHeat=surplusHeatStatus(site,t);
      const heatStorage=heatStorageStatus(site,t,s);
      const reactorReserve=t.reactorReserve?reactorReserveStatus(s,site.id,t.x,t.y,t.z??0):null;
      const productionConditions=t.machine?productionConditionsStatus(s,site.id,t.x,t.y,t.z??0):null;
      const itemReclamation=t.building==='toolbench'&&t.machine?itemReclamationStatus(s,site.id,t.x,t.y,t.z??0):null;
      const flora=t.flora?floraStatus(s,site,t):null;
      const cultivation=t.terrain==='ground'||t.building==='planter'||flora?Object.fromEntries(Object.values(FLORA).filter(def=>def.foodKind).map(def=>[def.id,{planting:plantingEligibility(s,site,t,def.id),watering:wateringEligibility(s,site,t,def.id)}])):null;
      const materials=materialStatus(t),hasMaterials=Object.keys(materials).length>0;
      const depot=t.building==='stockpile'?{...depotUsage(s,site.id,t),resources:Object.fromEntries(RESOURCES.map(resource=>[resource,depotResourceUsage(s,site.id,t,resource)]))}:null;
      const depotItemFilters=t.storage?.itemFilters?depotItemFilterStatus(t):null;
      const depotOreFilter=t.storage?.oreFilter?depotOreFilterStatus(t.stock,t.storage.oreFilter):null;
      const depotFoodFilter=t.storage?.foodFilter?depotFoodFilterStatus(t.stock,t.storage.foodFilter):null;
      const depotHolds=t.storage?.withdrawalHolds?depotHoldStatus(t):null;
      const pileHolds=t.pileHolds?.length?pileHoldStatus(t):null;
      const resourceSources=t.stock||t.drop||t.imports||t.machine?.output||t.sanitary?.output||pileHolds?resourceRelocationSources(s,site.id,t.x,t.y,t.z??0):[];
      const water=t.liquid>0?{...waterPhase(t,{floor:true}),temperature:waterKelvin(t,{floor:true})-KELVIN_ZERO,heat:t.liquidHeat}:null;
      const constructionPlans=constructionByTile.get(tileEntityId(site.id,t.x,t.y,t.z));
      const constructionPlan=constructionPlans?.[0];
      const extractionOrder=extractionByTile.get(tileEntityId(site.id,t.x,t.y,t.z));
      const cultivationOrder=cultivationByTile.get(tileEntityId(site.id,t.x,t.y,t.z));
      const derived=crewBuffer||climateBoost||airPriority||lifeSupport||constructionPlan||extractionOrder||cultivationOrder||pileHolds||resourceSources.length||depotHolds||depotReserves||depotOreFilter||depotFoodFilter||depotItemFilters||crewTraffic||water||depot||hasMaterials||extraction||solar||plumbing||electrical||airlock||owned||production||productionLinks||productionConditions||autoHeat||surplusHeat||heatStorage||productionDaylight||productionStandby||productionPowerReserve||reactorReserve||itemReclamation||flora||cultivation?{...previousDerived,...(crewBuffer?{crewBuffer}:{}),...(climateBoost?{climateBoost}:{}),...(airPriority?{airPriority}:{}),...(lifeSupport?{lifeSupport}:{}),...(constructionPlan?{constructionPlan,constructionPlans:[...constructionPlans]}:{}),...(extractionOrder?{extractionOrder}:{}),...(cultivationOrder?{cultivationOrder}:{}),...(pileHolds?{pileHolds}:{}),...(resourceSources.length?{resourceSources}:{}),...(depotHolds?{depotHolds}:{}),...(depotReserves?{depotReserves}:{}),...(depotOreFilter?{depotOreFilter}:{}),...(depotFoodFilter?{depotFoodFilter}:{}),...(depotItemFilters?{depotItemFilters}:{}),...(crewTraffic?{crewTraffic}:{}),...(water?{water}:{}),...(depot?{depot}:{}),...(hasMaterials?{materials}:{}),...(extraction?{extraction}:{}),...(solar?{solar}:{}),...(flora?{flora}:{}),...(cultivation?{cultivation}:{}),...(production?{production}:{}),...(productionLinks?{productionLinks}:{}),...(productionConditions?{productionConditions}:{}),...(autoHeat?{autoHeat}:{}),...(surplusHeat?{surplusHeat}:{}),...(heatStorage?{heatStorage}:{}),...(productionDaylight?{productionDaylight}:{}),...(productionStandby?{productionStandby}:{}),...(productionPowerReserve?{productionPowerReserve}:{}),...(reactorReserve?{reactorReserve}:{}),...(itemReclamation?{itemReclamation}:{}),...(plumbing?{plumbing}:{}),...(electrical?{electrical}:{}),...(airlock?{airlock}:{}),...(owned?{airlockOwnership:ownership}:{})}:previousDerived;
      entities[tileEntityId(site.id,t.x,t.y,t.z)]={type:'tile',site:site.id,...t,...(derived?{derived}:{})};
    }
    for(const r of rooms) {
      entities[roomEntityId(site.id,r)]={type:'room',site:site.id,...r,derived:{purpose:roomStatus(s,site,r),comfort:roomComfort(s,site,r),temperature:temperature(r),heatCapacity:roomHeatCapacity(r),vapor:roomVaporStatus(r),breathable:breathable(r),breathing:breathingStatus(r)}};
    }
  }
  for(const site of Object.values(sites))for(const t of site.tiles)if(t.fire)entities[t.fire.id]={type:'fire',...t.fire,tile:tileEntityId(site.id,t.x,t.y,t.z)};
  for(const c of crew) {const site=sites[c.site];entities[c.id]={type:'crew',...c,derived:{physiology:physiologyStatus(c),hydration:hydrationStatus(c),suitGas:suitGasStatus(c),tool:jobToolStatus(s,c,c.job && jobs.find(j=>j.id===c.job)),work:workReadiness(c,s),workShift:crewShiftStatus(s,c),crewAreas:crewAreaStatus(s,c),shelter:shelterStatus(s,c),suitRelease:suitReleaseStatus(s,c.id),expedition:{...expeditionCrewStatus(c,{s}),selected:selectedCrewIds.includes(c.id),selectedForReturn:returningCrewIds.includes(c.id)},residence:residences.get(c.id)||null,currentComfort:site?roomComfort(s,site,roomAt(site,c.x,c.y,c.z),c):null,assignedBunk:assignedBunk(c),housingObstruction:housingObstruction(s,c),homeComfort:c.housing.bunk?roomComfort(s,sites[bunkSite(c)],roomAt(sites[bunkSite(c)],c.housing.bunk.x,c.housing.bunk.y,c.housing.bunk.z),c):null}};}
  for(const j of jobs) {
    const extractionOrder=extractionByJob.get(j.id),cultivationOrder=cultivationByJob.get(j.id);
    const derived=isResourceRelocation(j)?{resourceRelocation:resourceRelocationStatus(s,j)}:isItemRelocation(j)?{relocation:itemRelocationStatus(s,j)}:extractionOrder?{extractionOrder}:cultivationOrder?{cultivationOrder}:null;
    entities[j.id]={type:'job',...j,derived:{...derived,supplies:jobSupplyStatus(s,j)}};
  }
  const pastures=new Map(),butcherPosts=new Map();
  for(const site of Object.values(sites)) {
    const regions=pastureRegions(site);pastures.set(site.id,regions);
    for(const r of regions.regions)if(r.enclosed)entities[r.id]={type:'pasture',site:site.id,...r};
    butcherPosts.set(site.id,site.tiles.filter(t=>t.building==='husbandryPost'&&t.hp>0));
  }
  for(const c of creatures) {
    const regions=pastures.get(c.site),bodySite=carcassPosition(s,c)?.site||c.site;
    entities[c.id]={type:'creature',...c,...(c.husbandry?{derived:{carcass:carcassStatus(s,c),dispatch:dispatchEligibility(s,c),discard:discardEligibility(s,c),butchery:c.death?(butcherPosts.get(bodySite)||[]).map(t=>({target:tileEntityId(bodySite,t.x,t.y,t.z),...butcheryEligibility(s,c,t.x,t.y,t.z,bodySite)})):[],traits:animalTraits(c),inheritance:c.lifecycle?.brood?.inheritance||null,health:animalHealthStatus(s,c),diet:livestockDef(c)?.feedKinds||null,productKind:livestockDef(c)?.productKind||null,husbandryStatus:husbandryStatus(s,c,pathTo),pasture:animalPasture(s,c,regions),breeding:breedingStatus(s,c,regions),transport:transportStatus(s,c)}}:{})};
  }
  for(const c of creatures){const position=carcassPosition(s,c);if(position)entities[`carcass:${c.id}`]={type:'carcass',animal:c.id,...c.death,...position};}
  for(const c of creatures)if(c.lifecycle?.brood){const brood=c.lifecycle.brood;entities[brood.id]={type:'brood',...brood,carrier:c.id,site:c.site};}
  const inventoryOwners = itemOwners(s);
  for (const {inventory, location} of inventoryOwners) {
    for (const item of inventory._items || []) {
      const publicSource = ['stock', 'drop', 'imports', 'machine.output', 'sanitary.output'].includes(location.slot);
      entities[item.id] = {type:'item', ...item, location, ...(item.withdrawalHold === true ? {derived:{pickupHold:{held:true,publicSource,blocksPickup:publicSource}}} : {})};
    }
    const entity = entities[location.entity];
    if (inventory.water) (entity.packagedWater ??= {})[location.slot] = packagedWaterStatus(inventory);
    if (inventory.air) (entity.packagedAir ??= {})[location.slot] = packagedAirStatus(inventory);
    if (inventory.ore) (entity.oreProfiles ??= {})[location.slot] = oreProfile(inventory);
    if (inventory.ice) (entity.packagedIce ??= {})[location.slot] = packagedIceStatus(inventory);
  }
  // Opened rations can still share a prepared batch with stored food.
  for(const c of crew){if(c.medical.openedFood)inventoryOwners.push({inventory:c.medical.openedFood,location:{entity:c.id,slot:'medical.openedFood'}});if(c.intent?.type==='meal'&&c.intent.openedFood)inventoryOwners.push({inventory:c.intent.openedFood,location:{entity:c.id,slot:'intent.openedFood'}});}
  for(const owner of inventoryOwners)for(const lot of foodLots(owner.inventory))if(lot.meal){const m=lot.meal;const entry=entities[m.id]??={type:'meal_batch',...m,locations:[],food:0};entry.locations.push({...owner.location,amount:lot.amount,age:lot.age});entry.food+=lot.amount;}
  return clone({schemaVersion:TELEMETRY_VERSION,grid:s.grid,tick:s.tick,entities});
}
export function systemFor(type,path) {
  if (type==='tile' && (path[0]==='crewBuffer' || path[0]==='derived' && path[1]==='crewBuffer')) return 'crew_buffer';
  if (type==='tile' && path[0]==='derived' && path[1]==='flora') return 'flora';
  if (type==='tile' && (path[0]==='climate' && path[1]==='heatBoost' ||
      path[0]==='derived' && path[1]==='climateBoost')) return 'climate_boost';
  if (type==='tile' && (path[0]==='machine' && path[1]==='priorityAir' ||
      path[0]==='derived' && path[1]==='airPriority')) return 'gas_priority';
  if (type === 'tile' && (path[0] === 'machine' && (path[1] === 'recycleOnly' || path[1] === 'meteredAir') ||
      path[0] === 'derived' && path[1] === 'lifeSupport')) return 'life_support';
  if (type === 'site' && path[0] === 'derived' && path[1] === 'pestControl') return 'pest_control';
  if (type === 'site' && path[0] === 'derived' && path[1] === 'cabin') return 'cabin_planning';
  if (type === 'site' && path[0] === 'derived' && path[1] === 'gasFeeds') return 'gas_planning';
  if (type === 'colony' && path[0] === 'debrisCover' ||
      type === 'site' && path[0] === 'derived' && path[1] === 'debrisCover') return 'debris_cover';
  if (type === 'site' && path[0] === 'derived' && path[1] === 'nightPower') return 'power_planning';
  if (type === 'site' && path[0] === 'derived' && path[1] === 'batteryCoverage') return 'power';
  const root=path[0];
  if (type === 'site' && root === 'derived' && path[1] === 'flightAir' || type === 'job' && (root === 'flightAir' || root === 'flightSuitPlan')) return 'flight_service';
  if (type === 'tile' && (root === 'layerThermal' ||
      root === 'derived' && path[1] === 'materials' && path[3] === 'thermal')) return 'material_thermal';
  if (type === 'job' && root === 'repairLayer') return 'material_thermal';
  if (root === 'oreProfiles' || path.includes('_ore') || path.includes('oreProfile')) return 'ore_composition';
  if(type==='colony'&&(['jobSupplyAssistance','jobSupplyScope'].includes(root)||root==='derived'&&['jobSupplyAssistance','jobSupplyScope'].includes(path[1]))||type==='job'&&root==='derived'&&path[1]==='supplies')return 'job_supplies';
  if(type==='crew'&&(['speciesId','needsProfile'].includes(root)||root==='derived'&&path[1]==='physiology'))return 'crew_physiology';
  if(type==='colony'&&(root==='population'||root==='derived'&&path[1]==='population'))return 'population';
  if(type==='construction_plan'||root==='constructionPlans'||type==='tile'&&root==='derived'&&['constructionPlan','constructionPlans'].includes(path[1]))return 'construction_plans';
  if(type==='extraction_order'||root==='extractionOrders'||(['tile','job'].includes(type)&&root==='derived'&&path[1]==='extractionOrder'))return 'extraction_orders';
  if(type==='cultivation_order'||root==='cultivationOrders'||(['tile','job'].includes(type)&&root==='derived'&&path[1]==='cultivationOrder'))return 'cultivation_orders';
  if (type === 'job' && (root === 'relocationResource' || root === 'derived' && path[1] === 'resourceRelocation') || type === 'tile' && root === 'derived' && path[1] === 'resourceSources') return 'resource_relocation';
  if (type === 'tile' && (root === 'pileHolds' || root === 'derived' && path[1] === 'pileHolds')) return 'pile_withdrawal_holds';
  if (type === 'job' && (root === 'relocationItem' || root === 'derived' && path[1] === 'relocation')) return 'item_relocation';
  if (type === 'site' && root === 'derived' && path[1] === 'constructionExtraction') return 'construction_extraction';
  if (type === 'tile' && (root === 'reactorReserve' || root === 'derived' && path[1] === 'reactorReserve')) return 'reactor_reserve';
  if (root === 'seasonCalendar' || type === 'site' && root === 'derived' && path[1] === 'season') return 'planetary_seasons';
  if (type === 'crew' && (root === 'workShift' || root === 'intent' && path[1] === 'shiftRest' || root === 'derived' && path[1] === 'workShift')) return 'crew_work_shift';
  if (type === 'tile' && (root === 'machine' && path[1] === 'reclaimItem' || root === 'derived' && path[1] === 'itemReclamation')) return 'item_reclamation';
  if (type === 'item' && (root === 'withdrawalHold' || root === 'derived' && path[1] === 'pickupHold')) return 'item_withdrawal_holds';
  if (type === 'tile' && (root === 'storage' && path[1] === 'withdrawalHolds' || root === 'derived' && path[1] === 'depotHolds')) return 'depot_withdrawal_holds';
  if (type === 'tile' && (root === 'storage' && path[1] === 'oreFilter' || root === 'derived' && path[1] === 'depotOreFilter')) return 'depot_ore_filter';
  if (type === 'tile' && (root === 'storage' && path[1] === 'foodFilter' || root === 'derived' && path[1] === 'depotFoodFilter')) return 'depot_food_filter';
  if (type === 'tile' && (root === 'storage' && path[1] === 'itemFilters' || root === 'derived' && path[1] === 'depotItemFilters')) return 'depot_item_filters';
  if (type === 'tile' && root === 'derived' && path[1] === 'crewTraffic') return 'crew_traffic';
  if (type === 'crew_area' || root === 'crewAreas' || root === 'areaPolicy' || type === 'crew' && root === 'derived' && ['crewAreas','shelter'].includes(path[1])) return 'crew_areas';
  if (type === 'tile' && root === 'derived' && path[1] === 'production' && path.includes('maintenance')) return 'home_reserve_production';
  if (type === 'tile' && root === 'derived' && path[1] === 'production' && path.includes('nextTrip')) return 'flight_preparation';
  if (type === 'tile' && root === 'derived' && path[1] === 'production' && path[2] === 'workshopWater' && path[3] === 'flight') return 'water_dispatch';
  if (type === 'tile' && root === 'derived' && path[1] === 'production' && path[2] === 'workshopWater' && path[3] === 'route') return 'workshop_water_route';
  if (type === 'tile' && root === 'derived' && path[1] === 'production' && path[2] === 'lifeSupportSupply' && path[3] === 'route') return 'life_support_route';
  if (type === 'tile' && root === 'derived' && path[1] === 'production' && path[2] === 'depotSupply') return 'depot_supply';
  if (type === 'tile' && root === 'derived' && path[1] === 'production' && path.includes('activeService')) return 'flight_service';
  if (type === 'colony' && root === 'derived' && path[1] === 'supplyRun' && path[2] === 'constructionStop') return 'supply_construction';
  if (type === 'colony' && root === 'derived' && path[1] === 'supplyRun' && path[2] === 'airBudget') return 'flight_service';
  if (root === 'supplyRun' || root === 'derived' && path[1] === 'supplyRun') return 'supply_runs';
  if (root === 'supplyPolicies' || root === 'derived' && path[1] === 'supplyPolicies') return 'supply_policies';
  if (type === 'tile' && (root === 'machine' && path[1] === 'supplyLinks' || root === 'derived' && path[1] === 'productionLinks')) return 'production_links';
  if (type === 'tile' && (root === 'storage' && path[1] === 'withdrawalReserves' || root === 'derived' && path[1] === 'depotReserves')) return 'depot_withdrawal_reserves';
  if (type === 'tile' && (root === 'machine' && path[1] === 'productionPowerReserve' || root === 'derived' && path[1] === 'productionPowerReserve')) return 'production_power_reserve';
  if (type === 'tile' && (root === 'machine' && path[1] === 'daylightOnly' || root === 'derived' && path[1] === 'productionDaylight')) return 'production_daylight';
  if (type === 'tile' && (root === 'machine' || root === 'derived') && path[1] === 'productionStandby') return 'production_standby';
  if (type === 'tile' && (root === 'machine' || root === 'derived') && ['autoHeat','iceAwaitingUnload'].includes(path[1])) return 'auto_heat';
  if (type === 'tile' && (root === 'machine' || root === 'derived') && path[1] === 'surplusHeat') return 'surplus_heat';
  if (type === 'tile' && (root === 'machine' || root === 'derived') && ['heatStorage','iceStoredHeat'].includes(path[1])) return 'heat_storage';
  if (type === 'tile' && (root === 'machine' && path[1] === 'productionConditions' || root === 'derived' && path[1] === 'productionConditions')) return 'production_conditions';
  if (type === 'faction' || type === 'merchant' || root === 'trade' || root === 'tradeVisit' || root === 'derived' && path[1] === 'trade') return 'trade';
  if (root === 'packagedAir' || path.at(-1) === '_airHeat' || root === 'suitHeat' ||
      root === 'derived' && path[1] === 'suitGas' || root === 'thermal' && ['packagingIn','packagingOut'].includes(path[1])) return 'gas_heat';
  if (root === 'packagedIce' || path.at(-1) === '_iceHeat') return 'ice_processing';
  if (root === 'packagedWater' || path.at(-1) === '_waterHeat') return 'packaged_water';
  if(type==='site'&&(root==='gasWork'||root==='thermal'&&path[1]==='compression'))return 'gas_compression';
  if(root==='airlock'||root==='airlockOwner'||root==='airlockTraversal'||root==='pipe'&&path[1]==='airlockOwner')return 'airlocks';
  if(type==='tile'&&root==='derived'&&path[1]==='solar')return 'power';
  if(type==='tile'&&root==='derived'&&path[1]==='extraction')return 'geology';
  if(type==='planet'||type==='colony'&&['satellites','sectorSites'].includes(root)||type==='site'&&root==='definition')return 'planetary_survey';
  if(type==='tile'&&['biome','temperatureOffset'].includes(root))return 'environment';
  if(type==='tile'&&root==='basin')return 'water';
  if(root==='derived')return 'derived_conditions';
  if(type==='colony'&&root==='shuttle'&&path[1]==='freight')return 'inventory';
  if(type==='item')return 'possessions';
  if(type==='fire')return 'fire';
  if(type==='carcass')return 'animal_carcasses';
  if(type==='brood')return root==='inheritance'?'animal_genetics':'breeding';
  if(type==='pasture')return 'pastures';
  if(type==='meal_batch')return 'food';
  if(type==='crew')return ({possessions:'possessions',memories:'memory',relationships:'relationships',housing:'housing',medical:'medicine',sanitation:'sanitation',life:'crew_life',intent:'intent',carry:'inventory',delivery:'logistics',skills:'skills',labors:'labor',thermalStress:'temperature',health:'health',oxygen:'atmosphere',energy:'needs',hunger:'needs',hydration:'needs',morale:'morale',x:'movement',y:'movement',site:'movement'})[root] || 'crew';
  if(type==='tile')return ({materials:'construction',flora:'flora',protection:'power',waterPipe:'plumbing',waterStore:'plumbing',waterDevice:'plumbing',pipe:'gas_networks',gasStore:'gas_networks',gasDevice:'gas_networks',liquid:'liquids',liquidHeat:'temperature',tank:'liquids',wetShort:'power',reactor:'power',radiator:'temperature',fire:'fire',fireFault:'fire',deposit:'geology',stock:'inventory',drop:'inventory',imports:'inventory',machine:'production',building:'construction',hp:'condition',cable:'power',charge:'power',powered:'power',powerPriority:'power',circuit:'power',powerStatus:'power',maintenance:'maintenance',sanitary:'sanitation',climate:'temperature',gateMode:'pastures',doorMode:'doors',doorUntil:'doors'})[root] || 'terrain';
  if(type==='room')return root==='smoke'?'fire':root==='heat'?'temperature':root==='cells'||root==='volume'?'room_topology':'atmosphere';
  if(type==='job')return 'jobs';
  if(type==='creature')return root==='death'?'animal_carcasses':root==='genetics'||root==='lifecycle'&&path[1]==='brood'&&path[2]==='inheritance'?'animal_genetics':root==='condition'?'animal_health':'wildlife';
  return ({cultivation:'flora',plumbing:'plumbing',gasNetwork:'gas_networks',vapor:'water_phase',liquids:'liquids',reactorLedger:'power',fireSafety:'fire',waterSupply:'water',outposts:'outposts',mission:'expedition',departure:'departure',shuttle:'shuttle',resources:'inventory',anomaly:'anomaly',comet:'orbit',debris:'hazards',designations:'room_purpose',thermal:'temperature',power:'power',circuits:'power',energy:'power',atmosphere:'atmosphere',foodSpoiled:'food',log:'narrative',objectives:'objectives'})[root] || 'state';
}
export function changesBetween(before,after) {
  const changes=[];
  function walk(entity,type,a,b,path=[]) {
    if(JSON.stringify(a)===JSON.stringify(b))return;
    if(a && b && typeof a==='object' && typeof b==='object' && !Array.isArray(a) && !Array.isArray(b)) {
      for(const key of new Set([...Object.keys(a),...Object.keys(b)]))walk(entity,type,a[key],b[key],[...path,key]);
    } else changes.push({entity,system:systemFor(type,path),path,op:b===undefined?'remove':a===undefined?'add':'replace',...(a===undefined?{}:{previous:a}),...(b===undefined?{}:{value:b})});
  }
  for(const id of new Set([...Object.keys(before.entities),...Object.keys(after.entities)]))walk(id,after.entities[id]?.type||before.entities[id].type,before.entities[id],after.entities[id]);
  return changes;
}
export function startRecording(s,{maxRecords=2000,maxBytes=16_000_000}={}) {
  if(!Number.isInteger(maxRecords)||maxRecords<2||maxRecords>100000||!Number.isInteger(maxBytes)||maxBytes<1_000_000||maxBytes>128_000_000)throw new Error('Invalid recording limits.');
  const initial=observe(s),header={kind:'header',schemaVersion:TELEMETRY_VERSION,gameVersion:s.version,grid:s.grid,seed:s.seed,initialState:clone(s),observation:initial};
  const bytes=new TextEncoder().encode(JSON.stringify(header)).length;
  const session={header,last:initial,records:[],bytes,maxBytes,maxRecords,active:bytes<maxBytes,reason:bytes>=maxBytes?'byte_limit':null,command:null};
  sessions.set(s,session);return recordingStatus(s);
}
export function stopRecording(s) {const r=sessions.get(s);if(r){capture(s,'external');r.active=false;r.reason ||= 'stopped';}return recordingStatus(s);}
export function recordingStatus(s) {const r=sessions.get(s);return r?{active:r.active,records:r.records.length,bytes:r.bytes,reason:r.reason,maxRecords:r.maxRecords,maxBytes:r.maxBytes}:{active:false,records:0,bytes:0,reason:'not_started'};}
// Snapshot only the measured gate transitions worth naming, not every drifting
// number. The simulation calls these around a committed tick; observe stays pure.
export function habitatSnapshot(s) {
  if(!sessions.get(s)?.active)return null;
  return Object.fromEntries(outpostSiteIds(s).map(siteId=>{
    const crewIds=residentIds(s,siteId),status=outpostReadiness(s,siteId,crewIds);
    return [siteId,{crewIds,ready:status.ready,blockers:[...new Set(status.blockers.map(block=>block.code))].sort()}];
  }));
}
export function recordHabitatChanges(s,before) {
  if(!before||!sessions.get(s)?.active)return;
  const after=habitatSnapshot(s);
  for(const siteId of outpostSiteIds(s))if(JSON.stringify(before[siteId])!==JSON.stringify(after[siteId])) {
    emitEvent(s,'outpost.habitat.changed',{entity:`site:${siteId}`,site:`site:${siteId}`,previous:before[siteId],next:after[siteId],reason:'measured_conditions_changed',tick:s.tick});
  }
}
function append(s,record,after) {
  const r=sessions.get(s);if(!r?.active)return null;
  const entry={sequence:r.records.length+1,tick:s.tick,...record},bytes=new TextEncoder().encode(JSON.stringify(entry)).length;
  if(r.records.length>=r.maxRecords||r.bytes+bytes>r.maxBytes){r.active=false;r.reason=r.records.length>=r.maxRecords?'record_limit':'byte_limit';return null;}
  r.records.push(entry);r.bytes+=bytes;if(after)r.last=after;return entry.sequence;
}
// Quantities describe a committed transfer; item.moved retains individual identities.
export function emitInventoryMovement(s, inventory, actor, from, to) {
  if (!sessions.get(s)?.active) return;
  const resources = Object.fromEntries(resourceEntries(inventory).filter(([, amount]) => Number.isFinite(amount) && amount > 0));
  if (Object.keys(resources).length) {
    const thermal = {};
    if (resources.water) thermal.waterHeat = packagedWaterHeat(inventory);
    if (resources.air) thermal.airHeat = packagedAirHeat(inventory);
    if (resources.ice) thermal.iceHeat = packagedIceHeat(inventory);
    emitEvent(s, 'inventory.transferred', {entity: actor ?? to.entity, actor, from, to, resources, ...(resources.ore ? {oreComposition:oreLots(inventory)} : {}), ...thermal});
  }
  emitItemMovement(s, inventory, actor, from, to);
}
export function emitItemMovement(s,inventory,actor,from,to) { for(const item of inventory?._items||[])emitEvent(s,'item.moved',{entity:item.id,actor,from,to}); }
export function emitEvent(s,id,details={}) {
  // The durable chronicle is simulation state. It observes these milestones
  // whether or not the separate, optional training recorder is running.
  const entry=recordChronicle(s,id,details),r=sessions.get(s);
  if(r?.active)append(s,{kind:'event',command:r.command,event:{id,...clone(details),...(entry?{chronicle:entry.id}:{})},changes:[]});
  supplyRunEvent(s,id,details);
  supplyPolicyEvent(s,id,details);
}
export function capture(s,kind='external',extra={}) {
  const r=sessions.get(s);if(!r?.active)return;
  const after=observe(s),changes=changesBetween(r.last,after);
  if(kind==='external'&&!changes.length)return;
  return append(s,{kind,fromTick:r.last.tick,command:r.command,...extra,changes},after);
}
export function beginAction(s,id,args,source) {
  const r=sessions.get(s);if(!r?.active)return;
  capture(s,'external');r.command=append(s,{kind:'action.requested',action:{id,args:clone(args),source},changes:[]});
}
export function endAction(s,result) {const r=sessions.get(s);if(!r)return;capture(s,'action.result',{result:clone(result)});r.command=null;}
export function exportRecording(s) {
  const r=sessions.get(s);if(!r)throw new Error('No recording has been started.');
  capture(s,'external');
  return [...[r.header],...r.records,{kind:'footer',schemaVersion:TELEMETRY_VERSION,...recordingStatus(s),throughTick:r.last.tick,lastSequence:r.records.length}].map(row=>JSON.stringify(row)).join('\n')+'\n';
}
