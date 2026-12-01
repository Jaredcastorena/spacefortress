import { TRADE, contactTrader } from './trade.js';
import { interruptSupplyRun } from './supply-runs.js';
import { configureSupplyPolicy, setSupplyPolicyEnabled, removeSupplyPolicy } from './supply-policies.js';
import { SUPPLY_RESOURCE_ORDER } from './supply-stock.js';
import { setProductionLinks } from './production-links.js';
import { setProductionConditions } from './production-conditions.js';
import { createCrewArea, renameCrewArea, paintCrewArea, fillCrewAreaRoom, removeCrewArea, assignCrewAreas, setCrewShelter, setCrewAreaTraffic } from './crew-areas.js';
import { WORLD_BIOMES } from './world-generation.js';
import { SATELLITE_COST, SATELLITE_WORK } from './satellites.js';
import {MATERIALS,STRUCTURAL_BUILDINGS} from './material-data.js';
import {structuralBuilding} from './materials.js';
import {siteDefinitions,siteDefinition,outpostSiteIds} from './region.js';
import {TOOL_RECIPES,TOOL_MATERIALS,TOOL_KINDS} from './tool-data.js';
import {equipTool,releaseTool,cancelToolPickup} from './tools.js';
import {discreteResource} from './item-lots.js';
import { setItemHold } from './item-hold-actions.js';
import { orderItemRelocation } from './item-relocation.js';
import { orderItemReclamation, cancelItemReclamation } from './item-reclamation.js';
import { tileAt } from './spatial.js';
import { FLORA, CULTIVATION } from './flora-data.js';
import { CROPS, MEAL_RECIPES, FOOD_KINDS } from './food-data.js';
import { LIVESTOCK, VETERINARY } from './livestock-data.js';
import { ANIMAL_TRAITS } from './animal-traits.js';
import { BUTCHERY, reconcileCarcasses } from './animal-carcasses.js';
import { GRID, DIRECTIONS } from './geometry.js';
import { FUSE_DIRECTIONS, FUSE_RATINGS, setFuse } from './fuses.js';
import { FUSE_REPLACEMENT_COST, FUSE_REPLACEMENT_WORK } from './power-protection.js';
import { BREAKER_DIRECTIONS, BREAKER_MODES, BREAKER_RATINGS, BREAKER_OVERLOAD_TICKS, setBreaker, resetBreaker } from './breakers.js';
import { PLUMBING, WATER_DIRECTIONS, setWaterValve, setWaterPump, setWaterIntake, setWaterOutlet } from './plumbing.js';
import { GAS_NETWORK, GAS_DIRECTIONS, setGasValve, setGasDevice, setGasExtractor } from './gas-networks.js';
import { LIQUID, setTank } from './liquids.js';
import { REACTOR, setReactor, resetReactor, setRadiator } from './reactors.js';
import { FIRE, setFireResponse } from './fire.js';
import { TRANSPORT_WORK, TRANSPORT_STEP } from './animal-transport.js';
import { setBreeding, BREEDING } from './breeding.js';
import { setPastureGate } from './pastures.js';
import { ICE_SEAM_CAPACITY, ICE_EXTRACTION_AMOUNT } from './water.js';
import { setPossessionCollection, releasePossession } from './possessions.js';
import { ITEM_STYLES } from './item-lots.js';
import * as sim from './simulation.js';
import { BUILDINGS, RESOURCES, RECIPES, SHUTTLE_FITS } from './data.js';
import { LABORS } from './crew.js';
import { setRoomDesignation, ROOM_ROLES } from './rooms.js';
import { setBunkOwner } from './housing.js';
import { setClimate } from './thermal.js';
import { DEPOT_CAPACITY, setDepotAccepted, setDepotPriority, setDepotLimit, setDepotItemFilter, setDepotFoodFilter, setDepotHold } from './storage.js';
import { setProductionOrder, setProductionPriority, setProductionRecipe } from './production.js';
import { setMachineEnabled } from './industry.js';
import { setStairHatch } from './vertical.js';
import { setDoorMode, refreshAtmosphere } from './atmosphere.js';
import { releaseSuitOxygen } from './suit-supply.js';
import { RECRUITMENT, contactRecruits, respondToRecruit } from './population.js';
import { MAX_CREW } from './crew-identity.js';
import { configureAirlock, enableAirlock, requestAirlock, cancelAirlock, releaseAirlock, unbindAirlock } from './airlocks.js';
import { setCargoAccepted, resumeExpedition, setReturnCrew } from './expedition.js';
import { OUTPOST_SITES, setOutpostResidents } from './outposts.js';
import { OUTPOST_RESERVES } from './outpost-readiness.js';
import { setAutoService } from './maintenance.js';
import { setCableEnabled, setPowerPriority } from './power.js';
import { setLifePolicy, LIFE_POLICIES } from './crew-life.js';
import { beginAction, endAction, observe, recordingStatus, startRecording, stopRecording, exportRecording } from './telemetry.js';

const enumeration=values=>({type:'string',enum:values});
const integer=(minimum,maximum)=>({type:'integer',minimum,maximum});
const site={type:'string',entityType:'site'},xy={site,x:integer(0,1000),y:integer(0,1000)},enabled={type:'boolean'},crew={type:'string',entityType:'crew'},job={type:'string',entityType:'job'},priority={type:'integer',enum:[1,3,5]};
const inventoryRequest={type:'object',properties:Object.fromEntries(RESOURCES.map(resource=>[resource,{type:discreteResource(resource)?'integer':'number',exclusiveMinimum:0}])),minProperties:1,maxProperties:RESOURCES.length,additionalProperties:false};
const reserveRequest={type:'object',properties:Object.fromEntries(RESOURCES.map(resource=>[resource,{type:discreteResource(resource)?'integer':'number',minimum:0}])),maxProperties:RESOURCES.length,additionalProperties:false};
const linkPosition={x:integer(0,1000),y:integer(0,1000),z:integer(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER)};
const supplyLinkList=inputs=>({type:['array','null'],uniqueItems:true,items:{type:'object',properties:{...linkPosition,...(inputs?{kind:enumeration(['stock','imports'])}:{})},required:[...Object.keys(linkPosition),...(inputs?['kind']:[])],additionalProperties:false}});
const productionConditionList={type:'array',maxItems:8,uniqueItems:true,items:{type:'object',properties:{resource:enumeration(RESOURCES),operator:enumeration(['at_least','below']),amount:{type:'number',minimum:0,maximum:1000000}},required:['resource','operator','amount'],additionalProperties:false}};
const areaRef={type:['string','null']},areaName={type:'string',minLength:1,maxLength:40};
const areaCells={type:'array',minItems:1,maxItems:128,uniqueItems:true,items:{type:'object',properties:linkPosition,required:['x','y','z'],additionalProperties:false}};
const optional=schema=>({...schema,optional:true});
const itemFilterList=values=>({type:['array','null'],uniqueItems:true,maxItems:values.length,items:enumeration(values)});
const qualityRange={minQuality:integer(1,4),maxQuality:integer(1,4)};
const toolItemFilterFields={kinds:itemFilterList(Object.keys(TOOL_KINDS)),materials:itemFilterList(Object.keys(TOOL_MATERIALS)),...qualityRange,minCondition:{type:'number',minimum:0,maximum:100},maxCondition:{type:'number',minimum:0,maximum:100}};
const keepsakeItemFilterFields={styles:itemFilterList(Object.keys(ITEM_STYLES)),...qualityRange};
const exactItemRule=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const depotItemFilter={type:['object','null'],properties:{...toolItemFilterFields,...keepsakeItemFilterFields},additionalProperties:false,oneOf:[{type:'null'},exactItemRule(toolItemFilterFields),exactItemRule(keepsakeItemFilterFields)]};
const foodFilterFields={preparation:enumeration(['any','raw','prepared']),kinds:itemFilterList(Object.keys(FOOD_KINDS)),recipes:itemFilterList(Object.keys(MEAL_RECIPES)),...qualityRange,minFreshness:{type:'number',minimum:0,maximum:100}};
const depotFoodFilter={...exactItemRule(foodFilterFields),type:['object','null']};

const entries=[];
function register(id,binding,description,parameters,run) {entries.push({id,binding,description,parameters,run});}
// Append the optional deck so existing positional player bindings keep their order.
function registerTile(id,binding,description,parameters,run) {
  register(id,binding,description+' Omitted z targets the landing deck.',{...parameters,z:optional(integer(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER))},run);
}
// Domain airlock commands take named arguments; player bindings retain the
// existing positional adapter and share the same strict public schema.
function registerAirlock(id,binding,description,parameters,run) {
  const located={...parameters,z:optional(integer(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER))};
  register(id,binding,description+' References use the controller floor; omitted z targets floor zero.',located,(s,...values)=>run(s,Object.fromEntries(Object.keys(located).map((key,i)=>[key,values[i]]))));
}
const airlockPoint={type:'array',items:integer(0,1000),minItems:2,maxItems:2};
registerAirlock('airlock.configure','configureAirlock','Bind an existing chamber, pressure doors and isolated gas network.',{...xy,chamber:airlockPoint,inner:airlockPoint,outer:airlockPoint,extractor:airlockPoint,pump:airlockPoint,reservoir:airlockPoint,vent:airlockPoint},configureAirlock);
registerAirlock('airlock.enable','enableAirlock','Pause or resume a configured pressure cycle.',{...xy,enabled},enableAirlock);
registerAirlock('airlock.request','requestAirlock','Queue one local traveler or attached rescue party.',{...xy,crew,direction:enumeration(['outward','inward'])},requestAirlock);
registerAirlock('airlock.cancel','cancelAirlock','Cancel a waiting request or safely return an admitted party.',{...xy,crew},cancelAirlock);
registerAirlock('airlock.release','releaseAirlock','Manually release one side with the opposite door physically sealed.',{...xy,side:enumeration(['inner','outer']),acceptAtmosphereLoss:{type:'boolean',enum:[true]}},releaseAirlock);
registerAirlock('airlock.unbind','unbindAirlock','Restore manual control of an idle, empty, closed airlock.',{...xy},unbindAirlock);
register('job.order','order','Designate physical work or recover finite deposits, terrain, crops and salvage on the selected floor. Materials and workers must still reach the target. Optional material applies to floor, wall and door construction; omitted z targets floor zero.',{...xy,kind:enumeration(['extinguish','build','mine','gather','plant','waterPlant','remove','repair','service','refit','unloadShuttle','repairPipe','removePipe','repairWaterPipe','removeWaterPipe','repairCable','removeCable','replaceFuse','launchSatellite','animalTreat','treat','feed','hygiene']),building:optional({type:['string','null'],description:'Building ID, edible plant species for planting, watering or gathering, shuttle fit ID, animal ID for treatment, or patient crew ID, depending on kind.'}),z:optional(integer(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER)),material:optional(enumeration(Object.keys(MATERIALS)))},sim.order);
register('utility.configure','setUtilityRiser','Enable or isolate a paid utility riser independently of stairs.',{site,connection:{type:'string'},enabled},sim.setUtilityRiser);
register('vertical.hatch','setStairHatch','Control an existing stairwell hatch; closing requires clear landings.',{site,connection:{type:'string'},mode:enumeration(['auto','open','closed'])},(s,siteId,connection,mode)=>{const result=setStairHatch(s,siteId,connection,mode);if(result.ok)refreshAtmosphere(s.sites[siteId]);return result;});
register('job.cancel','cancelJob','Cancel an existing order; preserve its located materials.',{job},(s,id)=>{if(!s.jobs.some(j=>j.id===id))return {ok:false,message:'Unknown job.'};sim.cancelJob(s,id);return {ok:true};});
register('trade.contact','contactTrader','Contact a merchant carrying finite cargo to the home pad.',{},contactTrader);
register('trade.order','orderTrade','Reserve payment for one purchase or export. Crew must deliver it and complete work at the landed merchant.',{offer:enumeration(Object.keys(TRADE.offers))},sim.orderTrade);
register('population.contact','contactRecruits','Contact one traveler. Requires a usable home shuttle pad, elapsed cooldown and room in the roster.',{},contactRecruits);
register('population.respond','respondToRecruit','Accept or decline the current offer. Acceptance schedules an arrival; no crew or supplies appear immediately.',{offer:{type:'string',pattern:'^recruit-[1-9][0-9]*$'},accept:{type:'boolean'}},respondToRecruit);
register('crew.suit.release','releaseSuitOxygen','Release finite suit oxygen into the current sealed room, spending the crew member’s breathing reserve.',{crew,points:integer(1,100)},releaseSuitOxygen);
register('crew.labor','setLabor','Enable or disable one work duty.',{crew,labor:enumeration(Object.keys(LABORS)),enabled},sim.setLabor);
register('job.priority','setJobPriority','Set assignment priority for a pending job.',{job,priority},sim.setJobPriority);
register('expedition.launch','launch','Plan supplied loading and boarding. Choose two crew, or one pilot for an already established wreck outpost; omitting crewIds still selects two.',{site,crewIds:optional({type:'array',items:crew,minItems:1,maxItems:2,uniqueItems:true})},sim.launch);
register('expedition.surveyed','launchSurveyedSector','Prepare a supplied expedition to a satellite-surveyed sector. First landings require a delivered kit of 6 alloy and 2 components; maps and native life persist after preparation.',{planetId:{type:'string',entityType:'planet'},x:integer(0,23),y:integer(0,11),crewIds:optional({type:'array',items:crew,minItems:1,maxItems:2,uniqueItems:true})},sim.launchSurveyedSector);
register('expedition.cancel_departure','cancelDeparture','Cancel preparation; loaded stores stay aboard.',{},sim.cancelDeparture);
register('expedition.onward','launchOnward','Plan direct travel from the current remote dock to another known site. Crew board before spending onboard supplies; retain fuel for home.',{site},sim.launchOnward);
register('expedition.recall','recall','Order expedition crew back to their shuttle.',{},sim.recall);
register('expedition.resume','resumeExpedition','Resume field work before return departure.',{},resumeExpedition);
register('expedition.return_crew','setReturnCrew','Choose one or two living passengers physically at the shuttle destination. Other arriving visitors must have a residence.',{crewIds:{type:'array',items:crew,minItems:1,maxItems:2,uniqueItems:true}},setReturnCrew);
register('expedition.cargo','setCargoAccepted','Choose resources accepted in the shuttle hold.',{resource:enumeration(RESOURCES),enabled},setCargoAccepted);
register('freight.load','loadFreight','Order workers to physically load specified local supplies into the surface shuttle hold.',{items:inventoryRequest},(s,items)=>sim.loadFreight(s,items));
register('freight.unload','unloadFreight','Order workers to unload specified freight, or all current freight, at the present shuttle berth.',{site,items:optional(inventoryRequest)},(s,siteId,items)=>sim.unloadFreight(s,siteId,items));
register('supply.start','startSupplyRun','Load a finite manifest, deliver it to an existing remote dock and return the selected crew home through normal physical transport.',{site,crewIds:{type:'array',items:crew,minItems:1,maxItems:2,uniqueItems:true},items:inventoryRequest},sim.startSupplyRun);
register('supply.cancel','cancelSupplyRun','Stop supply automation. Existing freight jobs, cargo and travel remain under manual control.',{},sim.cancelSupplyRun);
register('supply.policy.configure','configureSupplyPolicy','Maintain target stock at a remote site with finite physical supply trips. Changes affect future trips; preserve home reserves and normal departure supplies.',{site,crewIds:{type:'array',items:crew,minItems:1,maxItems:2,uniqueItems:true},targets:inventoryRequest,homeReserve:reserveRequest,interval:integer(1,86400),enabled},configureSupplyPolicy);
register('supply.policy.enable','setSupplyPolicyEnabled','Enable or pause future supply dispatches. A current trip continues.',{policy:{type:'string'},enabled},setSupplyPolicyEnabled);
register('supply.policy.remove','removeSupplyPolicy','Remove a standing supply order. A current trip continues under its existing controls.',{policy:{type:'string'}},removeSupplyPolicy);
register('outpost.residents','setOutpostResidents','Station named visitors in a ready habitat while retaining a living return passenger. Remote residents leave only on physical departure; remove surface or deceased entries here.',{site:{type:'string',entityType:'outpost'},crewIds:{type:'array',items:crew,minItems:0,maxItems:MAX_CREW,uniqueItems:true}},setOutpostResidents);
register('signal.resolve','resolveSignal','Investigate or isolate the current anomaly.',{investigate:enabled},sim.resolveSignal);
registerTile('satellite.launch','launchSatellite','Deliver physical components, alloy, a recovered power cell and fuel, then complete engineering work at a shuttle or dock to survey its planet.',{...xy},sim.launchSatellite);
register('power.discharge_cell','dischargeCell','Order haulers to install one stored power cell as 100 kJ in a surface battery. Omit coordinates to choose a reachable bank with room. Optional z defaults to deck zero. The cell stays reserved until the work finishes or is cancelled.',{x:optional({type:['integer','null'],minimum:0,maximum:1000}),y:optional({type:['integer','null'],minimum:0,maximum:1000}),z:optional(integer(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER))},sim.dischargeCell);
registerTile('housing.assign','setBunkOwner','Assign a bunk to one living crew member, or null for communal use.',{...xy,crew:{type:['string','null'],entityType:'crew'}},setBunkOwner);
registerTile('room.designate','setRoomDesignation','Set the purpose of the selected connected compartment.',{...xy,role:enumeration(Object.keys(ROOM_ROLES))},setRoomDesignation);
registerTile('gas.valve','setGasValve','Open or close a gas port; retain trapped gas.',{...xy,open:enabled},setGasValve);
registerTile('gas.device','setGasDevice','Enable or rotate a pump, or set a vent pressure target.',{...xy,enabled,direction:enumeration(Object.keys(GAS_DIRECTIONS)),target:integer(0,150)},setGasDevice);
registerTile('gas.extractor','setGasExtractor','Retain CO2 and smoke, or exhaust into storage down to a pressure target.',{...xy,enabled,mode:enumeration(['filter','exhaust']),target:integer(0,150)},setGasExtractor);
registerTile('plumbing.valve','setWaterValve','Open or close a water pipe or reservoir valve; retain its contents.',{...xy,open:enabled},setWaterValve);
registerTile('plumbing.pump','setWaterPump','Enable or rotate a directional water pump.',{...xy,enabled,direction:enumeration(Object.keys(WATER_DIRECTIONS))},setWaterPump);
registerTile('plumbing.intake','setWaterIntake','Configure water collection from an adjacent inventory or floor into a pipe or reservoir.',{...xy,enabled,direction:enumeration(Object.keys(WATER_DIRECTIONS)),mode:enumeration(['inventory','floor'])},setWaterIntake);
registerTile('plumbing.outlet','setWaterOutlet','Configure water delivery from a pipe or reservoir into an adjacent inventory or floor.',{...xy,enabled,direction:enumeration(Object.keys(WATER_DIRECTIONS)),mode:enumeration(['inventory','floor'])},setWaterOutlet);
registerTile('water.tank','setTank','Control tank refill assignments and floor drain valve.',{...xy,fill:enabled,drain:enabled},setTank);
registerTile('reactor.configure','setReactor','Set reactor output and enabled state; preserve an overheat latch.',{...xy,percent:integer(0,100),enabled},setReactor);
registerTile('reactor.reset','resetReactor','Reset a cooled, repaired reactor after overheat shutdown.',xy,resetReactor);
registerTile('radiator.configure','setRadiator','Enable or isolate passive reactor cooling.',{...xy,enabled},setRadiator);
registerTile('climate.configure','setClimate','Set a climate target and enabled state.',{...xy,target:{type:'number',minimum:-20,maximum:35},enabled},setClimate);
registerTile('depot.accept','setDepotAccepted','Change a depot filter without deleting stored supplies.',{...xy,resource:enumeration(RESOURCES),enabled},setDepotAccepted);
registerTile('depot.limit','setDepotLimit','Limit incoming units of one resource without removing existing supplies; null clears the individual cap.',{...xy,resource:enumeration(RESOURCES),limit:{type:['integer','null'],minimum:0,maximum:DEPOT_CAPACITY}},setDepotLimit);
register('item.hold','setItemHold','Hold one actual tool or keepsake from future public-stock pickups. Existing cargo, equipment and paid or delivered inputs continue, including committed reclamation. Releasing the hold allows normal pickup searches.',{item:{type:'string',entityType:'item'},enabled},setItemHold);
register('item.relocate','orderItemRelocation','Reserve one unheld, unclaimed public tool or keepsake for crew to carry to a chosen cell at the same site. Arrival holds its pickup. Existing job cancellation and priority controls apply; omitted z targets floor zero.',{item:{type:'string',entityType:'item'},...xy,z:optional(integer(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER))},orderItemRelocation);
register('item.reclaim','orderItemReclamation','Select one exact tool for one reclamation batch at a local workshop. Normal hauling and production rules apply. This future order does not reserve public stock; no other identity can substitute. A committed batch must finish before selecting another tool.',{item:{type:'string',entityType:'item'},...xy,z:optional(integer(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER))},orderItemReclamation);
registerTile('production.reclaim_cancel','cancelItemReclamation','Cancel pending exact-tool reclamation and stop future batches. Already carried or delivered supplies retain ownership; committed work cannot be undone.',{...xy},cancelItemReclamation);
registerTile('depot.item_filter','setDepotItemFilter','Set depot delivery rules for specific tool kinds/materials/quality/condition or keepsake styles/quality. Use the rule shape matching resource; null clears it. Lists are null for any or arrays for selected values, including empty for none. Existing stock and reserved work remain usable.',{...xy,resource:enumeration(['tools','keepsakes']),filter:depotItemFilter},setDepotItemFilter);
registerTile('depot.food_filter','setDepotFoodFilter','Set food delivery rules by raw or prepared food, ingredient kinds, meal recipes and quality, and minimum freshness. Lists are null for any or selected arrays including empty for none; null filter clears. Existing food remains usable.',{...xy,filter:depotFoodFilter},(s,site,x,y,filter,z)=>setDepotFoodFilter(s,site,x,y,filter,z)?{ok:true}:{ok:false,message:'Select a depot and a valid food delivery rule.'});
registerTile('depot.hold','setDepotHold','Hold or release one depot resource for future colony withdrawals. Deliveries and refunds remain allowed; already paid work and owned cargo keep their supplies.',{...xy,resource:enumeration(RESOURCES),enabled},setDepotHold);
registerTile('depot.priority','setDepotPriority','Set delivery priority for a depot.',{...xy,priority},setDepotPriority);
registerTile('production.recipe','setProductionRecipe','Select the next production recipe while finishing the committed batch.',{...xy,recipe:enumeration([...Object.keys(CROPS).filter(id=>id!=='legacy_crop'),...Object.keys(MEAL_RECIPES),...Object.keys(TOOL_RECIPES)])},setProductionRecipe);
registerTile('production.order','setProductionOrder','Set continuous production, fixed batches or a stock target.',{...xy,mode:enumeration(['continuous','batches','stock']),limit:integer(0,1000)},setProductionOrder);
registerTile('production.priority','setProductionPriority','Set priority for workstation operators and input delivery.',{...xy,priority},setProductionPriority);
registerTile('production.links','setProductionLinks','Route future industrial pickups through selected input stores and output depots. Null keeps unrestricted hauling; an empty list holds new pickups. Carried shipments retain native delivery rules.',{...xy,inputs:supplyLinkList(true),outputs:supplyLinkList(false)},setProductionLinks);
registerTile('production.conditions','setProductionConditions','Require all physical site-stock conditions before new staffed batches or input pickups. Empty conditions are unrestricted. Paid batches and carried deliveries continue; tools and keepsakes require whole-number thresholds.',{...xy,conditions:productionConditionList},setProductionConditions);
register('area.create','createCrewArea','Create an empty named crew area at an existing site. Areas designate work destinations and optional shelter cells; they do not create physical safety.',{site,name:areaName},createCrewArea);
register('area.rename','renameCrewArea','Rename a crew area without changing assignments or cells.',{area:{type:'string'},name:areaName},renameCrewArea);
register('area.paint','paintCrewArea','Add or remove up to 128 explicit hex cells on declared floors of this area’s site.',{area:{type:'string'},cells:areaCells,add:enabled},paintCrewArea);
register('area.room','fillCrewAreaRoom','Add or remove the actual compartment containing this position from the area. This changes designation only.',{area:{type:'string'},...linkPosition,add:enabled},fillCrewAreaRoom);
register('area.traffic','setCrewAreaTraffic','Set normal, preferred or avoided crew routes through an area. Preferences never grant access or change movement speed; autonomous animals keep their native routes.',{area:{type:'string'},traffic:enumeration(['normal','prefer','avoid'])},setCrewAreaTraffic);
register('area.remove','removeCrewArea','Remove a crew area and clear its assignments while preserving jobs and physical cargo.',{area:{type:'string'}},removeCrewArea);
register('crew.areas','assignCrewAreas','Assign work and shelter areas to a living crew member. Null clears an assignment. Work areas limit routine destinations; routes and survival can leave them.',{crew,workArea:areaRef,shelterArea:areaRef},assignCrewAreas);
register('crew.shelter','setCrewShelter','Call selected crew to their assigned shelter areas or cancel those orders. Crew walk normally, preserve priority care/travel and set down ordinary cargo at its actual position.',{crewIds:{type:'array',minItems:1,maxItems:64,uniqueItems:true,items:crew},enabled},setCrewShelter);
registerTile('production.enable','setMachineEnabled','Pause or resume a machine while retaining its inputs and batch.',{...xy,enabled},setMachineEnabled);
registerTile('maintenance.auto','setAutoService','Enable or disable automatic engineering service.',{...xy,enabled},setAutoService);
registerTile('power.priority','setPowerPriority','Set circuit load priority.',{...xy,priority},setPowerPriority);
register('power.breaker','setBreaker','Configure a physical breaker contact; direction, mode and rating changes require an open contact. Omitted z targets the landing deck. Overload protection defaults to 8 kW and trips after three consecutive excessive ticks.',{...xy,enabled,direction:enumeration(Object.keys(BREAKER_DIRECTIONS)),mode:enumeration(BREAKER_MODES),z:optional(integer(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER)),rating:optional({type:'integer',enum:BREAKER_RATINGS})},setBreaker);
register('power.fuse','setFuse','Configure a disposable fuse contact; open it before changing direction or rating. Overloads blow its cartridge immediately; replacement requires delivered alloy and engineering work. Omitted z targets the landing deck.',{...xy,enabled,direction:enumeration(Object.keys(FUSE_DIRECTIONS)),z:optional(integer(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER)),rating:{type:'integer',enum:FUSE_RATINGS}},setFuse);
registerTile('power.breaker.reset','resetBreaker','Reset an intact open breaker and leave its contact open.',xy,resetBreaker);
registerTile('power.cable','setCableEnabled','Connect or isolate a cable segment.',{...xy,enabled},setCableEnabled);
register('crew.routine','setLifePolicy','Set balanced, work-focused or off-duty routine.',{crew,policy:enumeration(Object.keys(LIFE_POLICIES))},setLifePolicy);
register('fire.response','setFireResponse','Enable or disable automatic supplied fire-response orders. Existing orders remain.',{site,enabled},setFireResponse);
registerTile('pasture.gate','setPastureGate','Latch a crew wicket to contain livestock, or hold it open for animal passage.',{...xy,mode:enumeration(['latched','open'])},setPastureGate);
registerTile('door.mode','setDoorMode','Set a pressure door to automatic, open or sealed.',{...xy,mode:enumeration(['auto','open','closed'])},setDoorMode);
register('crew.tools.equip','equipTool','Request physical pickup of a reachable local work tool; the crew member walks to it and claims its identity.',{crew,source:enumeration(['stock','drop','output']),item:{type:'string',pattern:'^item-[1-9][0-9]*$'}},equipTool);
register('crew.tools.cancel','cancelToolPickup','Cancel a pending tool pickup without moving its inventory.',{crew},cancelToolPickup);
register('crew.tools.release','releaseTool','Put the equipped work tool on the crew member’s actual floor.',{crew},releaseTool);
register('crew.possessions.collect','setPossessionCollection','Allow or stop physical keepsake collection during downtime.',{crew,enabled},setPossessionCollection);
register('crew.possessions.release','releasePossession','Put the owned keepsake down at this crew member’s local position.',{crew},releasePossession);
register('husbandry.assign','setAnimalPost','Assign one livestock animal to a reachable post, or release it with null coordinates.',{creature:{type:'string',entityType:'creature'},x:{type:['integer','null'],minimum:0,maximum:1000},y:{type:['integer','null'],minimum:0,maximum:1000},z:optional(integer(0,7))},sim.setAnimalPost);
register('husbandry.treat','setAnimalTreatment','Reserve one medicine and designate veterinary work at the animal’s assigned post.',{creature:{type:'string',entityType:'creature'}},sim.setAnimalTreatment);
register('husbandry.dispatch','dispatchAnimal','Order cancelable slaughter for meat at a tame adult animal’s post: 8 Husbandry work.',{creature:{type:'string',entityType:'creature'}},sim.dispatchAnimal);
register('husbandry.butcher','butcherAnimal','Retrieve one fresh carcass whole and butcher it at an unoccupied post: 20 Husbandry work.',{creature:{type:'string',entityType:'creature'},x:integer(0,1000),y:integer(0,1000),z:optional(integer(0,7))},sim.butcherAnimal);
register('husbandry.discard','discardAnimal','Dispose of one spoiled ground carcass: 4 Husbandry work and 0.25 located waste.',{creature:{type:'string',entityType:'creature'}},sim.discardAnimal);
register('husbandry.transport','transportAnimalToPost','Send a handler to physically escort a tame animal to a post.',{creature:{type:'string',entityType:'creature'},x:integer(0,1000),y:integer(0,1000),z:optional(integer(0,7))},sim.transportAnimalToPost);
register('husbandry.breed','setBreeding','Allow or stop new brood pairing. Existing broods continue when conditions permit.',{creature:{type:'string',entityType:'creature'},enabled},setBreeding);
register('husbandry.policy','setAnimalPolicy','Enable or pause automatic feeding/handling or curd collection.',{creature:{type:'string',entityType:'creature'},policy:enumeration(['care','harvest']),enabled},sim.setAnimalPolicy);
register('simulation.step','step','Advance 1–300 deterministic simulation ticks.',{ticks:integer(1,300)},(s,ticks)=>{sim.step(s,ticks);return {ok:true};});

export function actionCatalog(s) {
 const catalog=JSON.parse(JSON.stringify(entries.map(({run,binding,parameters,...entry})=>({...entry,parameters:{type:'object',properties:parameters,required:Object.keys(parameters).filter(k=>!parameters[k].optional),additionalProperties:false}}))));
 for(const entry of catalog)for(const schema of Object.values(entry.parameters.properties)) {
  if(schema.entityType==='site')schema.enum=Object.keys(siteDefinitions(s));
  if(schema.entityType==='outpost')schema.enum=s?outpostSiteIds(s):[...OUTPOST_SITES];
 }
 return catalog;
}
function invalidValue(s,v,schema,key) {
  if(v===undefined&&schema.optional)return null;
  const types=[schema.type].flat();
  if(!types.some(type=>type==='null'?v===null:type==='array'?Array.isArray(v):type==='object'?v!==null&&typeof v==='object'&&!Array.isArray(v):type==='integer'?Number.isInteger(v):type==='number'?Number.isFinite(v):typeof v===type))return `Invalid ${key}.`;
  if(schema.enum&&!schema.enum.includes(v))return `Unsupported ${key}.`;
  if(v!==null&&((schema.minimum!==undefined&&v<schema.minimum)||(schema.maximum!==undefined&&v>schema.maximum)))return `${key} out of range.`;
  if(v!==null&&((schema.exclusiveMinimum!==undefined&&v<=schema.exclusiveMinimum)||(schema.exclusiveMaximum!==undefined&&v>=schema.exclusiveMaximum)))return `${key} out of range.`;
  if(Array.isArray(v)) {
    if((schema.minItems!==undefined&&v.length<schema.minItems)||(schema.maxItems!==undefined&&v.length>schema.maxItems))return `Invalid ${key} length.`;
    if(schema.uniqueItems&&new Set(v.map(item=>JSON.stringify(item))).size!==v.length)return `Duplicate ${key} items.`;
    if(schema.items)for(let i=0;i<v.length;i++){const error=invalidValue(s,v[i],schema.items,`${key}[${i}]`);if(error)return error;}
  }
  if(v!==null&&typeof v==='object'&&!Array.isArray(v)&&schema.properties) {
    if(Object.getPrototypeOf(v)!==Object.prototype)return `Invalid ${key} object.`;
    const keys=Object.keys(v);
    if((schema.minProperties!==undefined&&keys.length<schema.minProperties)||(schema.maxProperties!==undefined&&keys.length>schema.maxProperties))return `Invalid ${key} size.`;
    if(schema.additionalProperties===false&&keys.some(name=>!Object.hasOwn(schema.properties,name)))return `Unknown ${key} field.`;
    for(const name of schema.required||[])if(!Object.hasOwn(v,name))return `Missing ${key}.${name}.`;
    for(const name of keys)if(Object.hasOwn(schema.properties,name)) {
      const error=invalidValue(s,v[name],schema.properties[name],`${key}.${name}`);if(error)return error;
    }
  }
  if(v!==null&&schema.entityType==='site'&&!siteDefinition(s,v))return 'Unknown site.';
  if(v!==null&&schema.entityType==='outpost'&&!outpostSiteIds(s).includes(v))return 'Unknown settlement site.';
  if(v!==null&&schema.entityType==='crew'&&!s.crew.some(c=>c.id===v))return 'Unknown crew member.';
  if(schema.entityType==='creature'&&!s.creatures.some(c=>c.id===v))return 'Unknown creature.';
  if(schema.entityType==='job'&&!s.jobs.some(j=>j.id===v))return 'Unknown job.';
  return null;
}
function invalid(s,definition,args) {
  if(!args||typeof args!=='object'||Array.isArray(args))return 'Arguments must be an object.';
  if(Object.keys(args).some(k=>!Object.hasOwn(definition.parameters,k)))return 'Unknown argument.';
  for(const [key,schema] of Object.entries(definition.parameters)) {
    const error=invalidValue(s,args[key],schema,key);if(error)return error;
  }
  if(Object.hasOwn(args,'x')&&args.x!==null&&args.y!==undefined&&args.y!==null) {
    const coordinateSite=definition.id==='area.room'?s.crewAreas?.areas?.find(area=>area.id===args.area)?.site:args.site||'surface';
    const current=s.sites[coordinateSite];if(!current||!sim.inside(current,args.x,args.y))return 'Tile is outside this site.';
    if(Object.hasOwn(definition.parameters,'z')&&!tileAt(current,{x:args.x,y:args.y,z:args.z===undefined?0:args.z}))return 'Tile is outside the declared decks of this site.';
  }
  if(definition.id==='job.order') {
    if(args.material!==undefined&&(args.kind!=='build'||!structuralBuilding(args.building)))return 'Material applies only to floor, wall and door construction.';
    if(args.kind==='animalTreat'&&!s.creatures.some(c=>c.id===args.building))return 'Unknown animal patient.';
    if(['gather','plant','waterPlant'].includes(args.kind)&&(!Object.hasOwn(FLORA,args.building)||!FLORA[args.building].foodKind))return 'Choose an edible plant species.';
    if(args.kind==='build'&&!Object.hasOwn(BUILDINGS,args.building))return 'Unknown building.';
    if(args.kind==='refit'&&!Object.hasOwn(SHUTTLE_FITS,args.building))return 'Unknown shuttle fit.';
    if(['treat','feed','hygiene'].includes(args.kind)&&!s.crew.some(c=>c.id===args.building))return 'Unknown patient.';
  }
  if(definition.id==='power.discharge_cell' && ((args.x==null)!==(args.y==null)))return 'Provide both bank coordinates, or neither.';
  return null;
}
export function executeAction(s,id,args={},source='agent') {
  // Reject non-JSON/cyclic/oversized requests before recording or touching game state.
  let request;try{const text=JSON.stringify(args);if(!text||text.length>8192)throw new Error();request=JSON.parse(text);}catch{return {ok:false,message:'Arguments must be small JSON data.'};}
  const definition=entries.find(e=>e.id===id);
  if(typeof id!=='string'||id.length>100||!['player','agent','test'].includes(source))return {ok:false,message:'Invalid action identity or source.'};
  beginAction(s,id,request,source);
  // Validate caller fields before JSON cloning can discard an undefined
  // unknown key or coerce a non-finite resource quantity to null.
  const error=definition?invalid(s,definition,args):'Unknown action.';
  const supplyJob=s.supplyRun?.jobId;
  let result;
  if(error)result={ok:false,message:error};
  else { try { const output=definition.run(s,...Object.keys(definition.parameters).map(k=>request[k]));result=output?.ok===undefined?{ok:true}:output; } catch(error) { endAction(s,{ok:false,message:error.message,exception:true});throw error; } }
  if(result.ok){
    const shipOverride=['expedition.launch','expedition.surveyed','expedition.cancel_departure','expedition.onward','expedition.recall','expedition.resume','expedition.return_crew','freight.load','freight.unload'].includes(id);
    if(shipOverride || id==='job.cancel' && request.job===supplyJob)interruptSupplyRun(s,'manual_override');
    reconcileCarcasses(s,sim.cancelJob);
  }
  const response={...result,...(!error&&!result.ok&&typeof result.code==='string'?{reason:result.code}:{}),code:error?(definition?'invalid_arguments':'unknown_action'):result.ok?'applied':'simulation_rejected',...(result.job?{job:result.job.id}:{})};
  endAction(s,response);return response;
}
// UI and agents use the same dispatcher and validators; internal autonomous jobs stay simulation-owned.
export function controlBindings(getState,source='player') {
  return Object.fromEntries(entries.filter(e=>e.binding!=='step').map(e=>[e.binding,(_state,...values)=>executeAction(getState(),e.id,Object.fromEntries(Object.keys(e.parameters).map((k,i)=>[k,values[i]]).filter(([,v])=>v!==undefined)),source)]));
}
export function createAgentInterface(getState,beforeAction=()=>{},afterAction=()=>{}) {
  return Object.freeze({version:1,definitions:()=>JSON.parse(JSON.stringify({supplyPolicies:{resourceOrder:SUPPLY_RESOURCE_ORDER},trade:TRADE,recruitment:RECRUITMENT,satellite:{cost:SATELLITE_COST,work:SATELLITE_WORK},worldBiomes:WORLD_BIOMES,grid:GRID,directions:DIRECTIONS,gasNetworks:GAS_NETWORK,gasDirections:GAS_DIRECTIONS,plumbing:PLUMBING,waterDirections:WATER_DIRECTIONS,breakerDirections:BREAKER_DIRECTIONS,breakerModes:BREAKER_MODES,breakerRatings:BREAKER_RATINGS,breakerOverloadTicks:BREAKER_OVERLOAD_TICKS,fuseDirections:FUSE_DIRECTIONS,fuseRatings:FUSE_RATINGS,fuseReplacement:{cost:FUSE_REPLACEMENT_COST,work:FUSE_REPLACEMENT_WORK},liquids:LIQUID,reactor:REACTOR,fire:FIRE,animalTransport:{work:TRANSPORT_WORK,stepInterval:TRANSPORT_STEP,tameOnly:true},breeding:BREEDING,livestock:LIVESTOCK,animalTraits:ANIMAL_TRAITS,veterinary:VETERINARY,butchery:BUTCHERY,flora:FLORA,cultivation:CULTIVATION,foodKinds:FOOD_KINDS,crops:CROPS,mealRecipes:MEAL_RECIPES,toolRecipes:TOOL_RECIPES,toolMaterials:TOOL_MATERIALS,toolKinds:TOOL_KINDS,buildings:BUILDINGS,materials:MATERIALS,structuralMaterials:{buildings:STRUCTURAL_BUILDINGS},recipes:RECIPES,resources:RESOURCES,shuttleFits:SHUTTLE_FITS,sites:siteDefinitions(getState()),region:getState().region,outposts:{sites:outpostSiteIds(getState()),commissioningReserves:OUTPOST_RESERVES},itemStyles:ITEM_STYLES,extraction:{ice:{capacity:ICE_SEAM_CAPACITY,perOrder:ICE_EXTRACTION_AMOUNT}}})),actions:()=>actionCatalog(getState()),observe:()=>observe(getState()),act:(id,args={})=>{beforeAction();try{return executeAction(getState(),id,args,'agent');}finally{afterAction();}},recording:Object.freeze({status:()=>recordingStatus(getState()),start:options=>startRecording(getState(),options),stop:()=>stopRecording(getState()),export:()=>exportRecording(getState())})});
}
