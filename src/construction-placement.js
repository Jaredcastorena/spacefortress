import { BUILDINGS } from './data.js';
import { MATERIALS } from './material-data.js';
import { structuralBuilding, constructionSpec } from './materials.js';
import { settlementSite } from './region.js';
import { tileAt, sameCell, positionOf, horizontalNeighbors } from './spatial.js';
import { riserKind, riserPlacement, utilityJobClaims } from './utility-links.js';
import { stairPlacement, stairJobClaims, supportedFloor } from './vertical.js';
import { passablePosition, crewPathToPosition } from './navigation.js';
import { isProtectionDevice } from './power-protection.js';
import { gasEquipment } from './gas-networks.js';
import { waterEquipment } from './plumbing.js';
import { reserveBlocksBuilding } from './extraction.js';
import { quantity } from './inventory.js';
import { reservedAt, siteWorkAllowed } from './construction.js';

const floorEquipment = new Set(['grainMill','waterReclaimer','toolbench','planter','airlockController','breaker','fuseBox','waterReservoir','waterPump','waterIntake','waterOutlet','gasTank','gasVent','gasExtractor','gasReservoir','waterTank','bilgePump','reactor', 'galley', 'iceProcessor', 'artisan', 'sculpture', 'holo', 'sanitary', 'medicalCot', 'medlab', 'commons', 'bunk', 'farm', 'recycler', 'scrubber', 'refinery', 'fabricator', 'atmosphere', 'battery']);
export const requiresConstructionFloor = building => floorEquipment.has(building);

// Shared native work claims, without reserving cells for unpaid plans.
export function workPlacement(s, siteId, target, kind, building = null) {
  const site=s.sites[siteId],t=tileAt(site,target);
  if (s.jobs.some(j => j.site === siteId && sameCell(positionOf(j),target) && (kind==='extinguish'?j.kind==='extinguish':['feed', 'hydrate', 'hygiene'].includes(kind) ? j.kind === kind && j.patient === building : !['feed', 'hydrate', 'hygiene', 'operate', 'animalCare', 'animalHarvest', 'animalTreat', 'animalLead', 'extinguish'].includes(j.kind)))) return { ok: false, ...(kind==='build'?{code:'work_reserved'}:{}), message: 'Work already designated here.' };
  if(s.jobs.some(j=>j.site===siteId&&stairJobClaims(j,target,site)))return {ok:false,code:'stair_endpoint_reserved',message:'Finish or cancel the stairwell claiming this landing.'};
  if(s.jobs.some(j=>j.site===siteId&&utilityJobClaims(j,target,site)))return {ok:false,code:'riser_reserved',message:'Finish or cancel the riser work claiming this endpoint.'};
  if(t.verticalLink&&kind==='build'&&!riserKind(building)&&!['cable','gasPipe','waterPipe'].includes(building))return {ok:false,code:'stair_landing',message:'Keep the stair landing clear.'};
  if(t.fire&&kind!=='extinguish')return {ok:false,message:'Suppress the fire before working on this tile.'};
  return {ok:true};
}

// Placement is independent of current workers, field authority and supplies.
export function constructionPlacement(s, siteId, x, y, building, z = 0, material = undefined) {
  if(typeof siteId!=='string'||![x,y,z].every(Number.isSafeInteger))return {ok:false,code:'invalid_construction_target',message:'Choose an installed construction tile.'};
  if(material!==undefined&&(!structuralBuilding(building)||!Object.hasOwn(MATERIALS,material)))return {ok:false,code:'invalid_material',message:'Choose an alloy or composite habitat floor, hull wall or pressure door.'};
  const site=s.sites[siteId],target={x,y,z},t=tileAt(site,target);
  if(!t)return {ok:false,code:'invalid_construction_target',message:'Outside the map.'};
  if(typeof building!=='string'||!Object.hasOwn(BUILDINGS,building))return {ok:false,code:'unknown_structure',message:'Unknown structure.'};
  const ready=workPlacement(s,siteId,target,'build',building);if(!ready.ok)return ready;
    if (!settlementSite(site)) return { ok: false, message: 'Construction requires a settlement-capable site.' };
    if(riserKind(building)){const ready=riserPlacement(s,site,target,building);if(!ready.ok)return ready;}
    if(building==='stairwell'){const placement=stairPlacement(s,site,target);if(!placement.ok)return placement;}
    if(building==='floor'&&z>0&&!supportedFloor(site,target))return {ok:false,code:'unsupported_floor',message:'An upper floor needs a habitat floor or intact wall immediately below.'};
    if (!riserKind(building) && (building === 'waterPipe' ? ['void','rock'].includes(t.terrain)||t.waterPipe||waterEquipment(t) : building === 'gasPipe' ? ['void','rock'].includes(t.terrain)||t.pipe||gasEquipment(t) : building === 'cable' ? ['void', 'rock'].includes(t.terrain) || t.cable || isProtectionDevice(t) : (!passablePosition(site,target)&&!(building==='floor'&&z>0&&t.terrain==='void')) || t.building || t.drop || quantity(reservedAt(s, siteId, x, y, z)))) return { ok: false, message: 'Clear the tile first.' };
    if (['gasTank','gasPump','gasVent','gasExtractor','gasReservoir'].includes(building)&&t.pipe) return {ok:false,message:'Dismantle the underlying gas pipe before installing this device.'};
    if (waterEquipment({building})&&t.waterPipe) return {ok:false,message:'Dismantle the underlying water pipe before installing this device.'};
    if (isProtectionDevice({building})&&t.cable) return {ok:false,message:'Remove the cable before installing a two-terminal protection device.'};
    if (reserveBlocksBuilding(t,building)) return { ok: false, message: `Extract the remaining ${t.deposit.resource} before building here.` };
    if (building === 'floor' && t.terrain === 'floor') return { ok: false, message: 'A floor is already here.' };
    if (requiresConstructionFloor(building) && t.terrain !== 'floor') return { ok: false, message: 'Place this on a habitat floor.' };
    const spec=constructionSpec(building,material);
    return {ok:true,cost:{...spec.cost},work:spec.work,material:structuralBuilding(building)?spec.material:null};
}

// These are the native admission rules. Labor and work-area eligibility remain
// the paid job scheduler's responsibility after materials have been reserved.
export function constructionWorkReady(s, siteId, target) {
  if(!siteWorkAllowed(s,siteId)&&(s.mission?.site!==siteId||s.mission.phase!=='working'))return {ok:false,code:'field_work_unavailable',message:'Resume field work before assigning expedition orders.'};
  const site=s.sites[siteId],workers=s.crew.filter(c=>c.site===siteId&&c.health>0);
  if(!workers.some(c=>crewPathToPosition(s,site,c,horizontalNeighbors(target))!==null))return {ok:false,code:'construction_unreachable',message:'No crew can reach that tile. Send an expedition or clear a route.'};
  return {ok:true};
}
