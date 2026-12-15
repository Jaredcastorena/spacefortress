import { positionOf, sameCell } from './spatial.js';
import { crewPathToPosition } from './navigation.js';
import { availableInventory } from './inventory-reservations.js';
import { extract, quantity, syncResources } from './inventory.js';
import { validPackagedWater, packagedWaterStatus, packagedWaterHeat } from './packaged-water.js';
import { MELTING_KELVIN } from './water-thermal.js';
import { needsNursing, carriedBy } from './nursing.js';
import { emitEvent, tileEntityId } from './telemetry.js';
import { physiologyStatus } from './crew-physiology.js';

export const HYDRATION = Object.freeze({initial:90,decay:.04,seek:35,critical:10,recovered:85,boarding:40,portion:.25,perWater:200,careWork:4,careSeek:45,retry:120,maxKelvin:318.15});
const stateOf = value => value <= 0 ? 'dehydrated' : value < HYDRATION.critical ? 'critical' : value < HYDRATION.seek ? 'thirsty' : 'ready';
export function initializeHydration(s) {
  for (const c of s.crew) { c.hydration=HYDRATION.initial;c.medical.hydrateRetryAt=0; }
}
export function hydrationStatus(c) {
  return {percentage:c.hydration,state:stateOf(c.hydration),ready:c.hydration>=HYDRATION.seek,critical:c.hydration<HYDRATION.critical,
    rates:{decay:physiologyStatus(c).rates.hydrationPerTick,portion:HYDRATION.portion,perWater:HYDRATION.perWater},
    seek:HYDRATION.seek,recovered:HYDRATION.recovered,boarding:HYDRATION.boarding};
}
function changeHydration(s,c,next,reason) {
  const previous=c.hydration,before=stateOf(previous);c.hydration=Math.max(0,Math.min(100,next));
  const after=stateOf(c.hydration);
  if(before!==after)emitEvent(s,'crew.hydration.state_changed',{actor:c.id,previous:before,next:after,previousPercentage:previous,percentage:c.hydration,reason});
}
export function decayHydration(s,c) {
  if(c.health>0&&c.site!=='transit')changeHydration(s,c,c.hydration-physiologyStatus(c).rates.hydrationPerTick,'decay');
}
export function isDrinkableWater(inventory) {
  if(!validPackagedWater(inventory)||!(inventory.water>0))return false;
  const status=packagedWaterStatus(inventory);
  return status.phase==='liquid'&&status.kelvin>=MELTING_KELVIN&&status.kelvin<=HYDRATION.maxKelvin;
}
const sourceInventory = (t,slot) => slot==='stock' ? t.building==='stockpile' ? t.stock : null : slot==='imports' ? t.building==='dock'&&t.hp>0 ? t.imports : null : slot==='drop' ? t.drop : null;
export const hydrationSupplyAllowed = (t,slot) => isDrinkableWater(sourceInventory(t,slot));
function sourcesAt(s,c,site,t) {
  return ['stock','imports','drop'].flatMap(slot=>{
    const inventory=sourceInventory(t,slot);
    if(!isDrinkableWater(inventory))return [];
    const available=availableInventory(s,site.id,positionOf(t),slot,'water');
    return available>0?[{slot,inventory,available}]:[];
  });
}
export function drinkingGoals(s,c,site) {
  if(!site||c.site!==site.id||c.health<=0)return [];
  return site.tiles.filter(t=>sourcesAt(s,c,site,t).length&&crewPathToPosition(s,site,c,[positionOf(t)])!==null).map(positionOf);
}
// Drinking consumes the packet's finite mass and heat at a biological boundary.
// There is no body heat owner, bound-water chemistry or replacement waste grant.
export function consumeHydrationWater(s,c,inventory,amount,source,reason) {
  if(c.health<=0||!isDrinkableWater(inventory)||!Number.isFinite(amount)||amount<=0||!['personal','bedside'].includes(reason))return null;
  const n=Math.min(amount,HYDRATION.portion,inventory.water),packet=extract(inventory,{water:n});
  if(!packet)return null;
  const previous=c.hydration,heat=packagedWaterHeat(packet);
  changeHydration(s,c,previous+n*HYDRATION.perWater,reason);
  const result={amount:n,heat,previous,next:c.hydration};
  emitEvent(s,'crew.water.consumed',{actor:c.id,source:{...source},...result,reason});syncResources(s);return result;
}
export function drinkFromTile(s,c,site,t) {
  if(!t||c.site!==site.id||!sameCell(positionOf(c),positionOf(t))||c.hydration>=HYDRATION.recovered)return null;
  const source=sourcesAt(s,c,site,t)[0];if(!source)return null;
  const amount=Math.min(HYDRATION.portion,source.available,(HYDRATION.recovered-c.hydration)/HYDRATION.perWater);
  const result=consumeHydrationWater(s,c,source.inventory,amount,{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),slot:source.slot},'personal');
  if(t.drop&&!quantity(t.drop))t.drop=null;return result;
}
export function hydratePatient(s,j) {
  const p=s.crew.find(c=>c.id===j.patient);
  return p&&p.site===j.site&&p.hydration<100&&needsNursing(s,p)&&!carriedBy(s,p)&&sameCell(positionOf(p),positionOf(j))?p:null;
}
export function hydrationCareReady(s,j,worker) {
  return !!hydratePatient(s,j)&&worker?.site===j.site&&positionOf(worker).z===positionOf(j).z&&!worker.carry&&isDrinkableWater(j.materials);
}
export function completeHydrating(s,j,worker) {
  const p=hydratePatient(s,j);
  if(!p||!hydrationCareReady(s,j,worker)||(j.materials.water||0)<HYDRATION.portion)return false;
  return !!consumeHydrationWater(s,p,j.materials,HYDRATION.portion,{entity:j.id,slot:'materials'},'bedside');
}
export function reconcileHydrationCare(s,cancelJob) {
  for(const j of [...s.jobs])if(j.kind==='hydrate'&&!hydratePatient(s,j))cancelJob(s,j.id,true);
}
export function prepareHydrationCare(s,order,cancelJob,release) {
  reconcileHydrationCare(s,cancelJob);
  for(const p of s.crew)if(needsNursing(s,p)&&!carriedBy(s,p)&&p.hydration<HYDRATION.careSeek&&s.tick>=p.medical.hydrateRetryAt&&!s.jobs.some(j=>j.kind==='hydrate'&&j.patient===p.id))order(s,p.site,p.x,p.y,'hydrate',p.id,p.z);
  for(const j of s.jobs.filter(j=>j.kind==='hydrate'&&!j.worker)){
    const p=hydratePatient(s,j),treatment=s.jobs.find(job=>job.kind==='treat'&&job.patient===j.patient),worker=s.crew.find(c=>c.id===treatment?.worker);
    if(p?.hydration<HYDRATION.seek&&worker&&!worker.carry)release(s,worker);
  }
}
