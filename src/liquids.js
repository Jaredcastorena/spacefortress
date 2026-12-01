import { stairLinks, stairOpen, STAIR } from './vertical.js';
import { tileAt, positionOf } from './spatial.js';
import { neighbors as hexNeighbors, forwardNeighbors } from './geometry.js';
import { extract, add, quantity, OUTPUT_CAPACITY } from './inventory.js';
import { packagedWater, packagedWaterHeat } from './packaged-water.js';
import { roomAt, refreshAtmosphere } from './atmosphere.js';
import { refreshPower } from './power.js';
import { damage } from './maintenance.js';
import { emitEvent, tileEntityId } from './telemetry.js';
import { absorbCultivationWater } from './flora.js';
import { CULTIVATION } from './flora-data.js';
import { retainedWaterDepth } from './environment.js';
import { takeWater, putWater, loadWater, unloadWater, liquidWater, waterPhase } from './water-thermal.js';
import { recordWaterPhase } from './water-phase-events.js';
export const LIQUID = { capacity:4, flow:.5, release:.5, pump:.5, wet:.25, quench:.25, faultPower:5, faultDamage:.25 };
const at=(site,x,y,z=0)=>tileAt(site,{x,y,z});
const neighbors=(site,t)=>hexNeighbors(t.x,t.y).map(([x,y])=>at(site,x,y,positionOf(t).z)).filter(Boolean);
const mobileWater=t=>Math.min(liquidWater(t,{floor:true}),Math.max(0,t.liquid-retainedWaterDepth(t)));
export function liquidOpen(site,t,tick=site.atmosphere.tick){
 if(!t||t.terrain==='rock'||t.building==='wall'&&t.hp>0)return false;
 if(t.building==='door'&&t.hp>0)return t.doorMode==='open'||t.doorMode==='auto'&&t.doorUntil>tick;
 return true;
}
export function initializeLiquidTile(t){if(t.building==='waterTank')t.tank??={drain:false};}
export function initializeLiquids(s){
 for(const site of Object.values(s.sites)){
  site.liquids={released:0,recovered:0,lost:0,quenched:0,absorbed:0,faultEnergy:0,faultHeatVented:0};
  for(const t of site.tiles){t.liquid=0;t.liquidHeat=0;t.wetShort=false;initializeLiquidTile(t);}
 }
}
export function releaseWater(s,site,t,amount,cause){
 const n=Math.min(amount,t.machine?.input.water||0,LIQUID.capacity-t.liquid);if(n<=1e-9)return 0;
 const beforeIce=waterPhase(t,{floor:true}).ice;
 const packet=extract(t.machine.input,{water:n});
 if(!packet)return 0;
 const heat=loadWater(site,t,n,{floor:true},packagedWaterHeat(packet));site.liquids.released+=n;
 recordWaterPhase(s,site,t,'liquid',beforeIce,cause);
 emitEvent(s,'water.released',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),amount:n,heat,cause,from:'machine.input',to:'floor'});return n;
}
function transfer(s,site,a,b){
 if(!liquidOpen(site,a,s.tick)||!liquidOpen(site,b,s.tick))return;
 if(mobileWater(a)<mobileWater(b))[a,b]=[b,a];
 const n=Math.min(LIQUID.flow,(mobileWater(a)-mobileWater(b))*.25,mobileWater(a),LIQUID.capacity-b.liquid);if(n<=1e-9)return;
 const beforeIce=waterPhase(b,{floor:true}).ice,heat=takeWater(a,n,{floor:true});putWater(b,n,heat,{floor:true});
 recordWaterPhase(s,site,b,'liquid',beforeIce,'floor_flow');emitEvent(s,'water.flowed',{from:tileEntityId(site.id,a.x,a.y,positionOf(a).z),to:tileEntityId(site.id,b.x,b.y,positionOf(b).z),amount:n,heat});
}
export function flowLiquids(s){
 for(const site of Object.values(s.sites)){
  for(const t of site.tiles)if(t.building==='waterTank'){
   const leaking=t.hp<50,rate=leaking?LIQUID.release*(1-t.hp/50):0;
   releaseWater(s,site,t,Math.max(rate,t.tank.drain?LIQUID.release:0),leaking&&t.tank.drain?'drain_and_damage':leaking?'damaged_tank':'drain_valve');
  }
  if(!site.tiles.some(t=>t.liquid>0))continue;
  for(const link of stairLinks(site))if(stairOpen(site,link)){
   const upper=tileAt(site,link.upper),lower=tileAt(site,link.lower);
   if(!liquidOpen(site,upper,s.tick)||!liquidOpen(site,lower,s.tick))continue;
   const amount=Math.min(STAIR.waterFlow,liquidWater(upper,{floor:true}),LIQUID.capacity-lower.liquid);
   if(amount>1e-9){const beforeIce=waterPhase(lower,{floor:true}).ice,heat=takeWater(upper,amount,{floor:true});putWater(lower,amount,heat,{floor:true});recordWaterPhase(s,site,lower,'liquid',beforeIce,'stair_flow');emitEvent(s,'water.flowed',{from:tileEntityId(site.id,upper.x,upper.y,upper.z),to:tileEntityId(site.id,lower.x,lower.y,lower.z),amount,heat,connection:link.id});}
  }
  const cells=s.tick%2?site.tiles:[...site.tiles].reverse();
  for(const t of cells)if(t.liquid>0||neighbors(site,t).some(n=>n.liquid>0)){
   // Keep the existing per-edge flow cap and visit each undirected hex edge once.
   for(const [x,y] of forwardNeighbors(t.x,t.y)){const n=at(site,x,y,positionOf(t).z);if(n)transfer(s,site,t,n);}
  }
  for(const t of site.tiles)if(t.liquid>0&&liquidOpen(site,t,s.tick)){
   const space=t.terrain==='void',edge=t.x===0||t.y===0||t.x===site.size-1||t.y===site.size-1;
   const soil=['ground','ore'].includes(t.terrain),excess=mobileWater(t);
   const drainage=space?liquidWater(t,{floor:true}):edge?Math.min(.5,excess):soil?Math.min(CULTIVATION.absorptionRate,excess):0;
   const absorbed=!space&&!edge?absorbCultivationWater(s,site,t,soil?drainage:CULTIVATION.absorptionRate):0,n=Math.max(0,drainage-absorbed);
   if(n>0){const heat=unloadWater(site,t,n,{floor:true});site.liquids.lost+=n;emitEvent(s,'water.lost',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),amount:n,heat,cause:space?'space':edge?'map_edge':'ground_drainage'});}
  }
 }
}
export function pumpLiquids(s){
 for(const site of Object.values(s.sites))for(const t of site.tiles)if(t.building==='bilgePump'){
  const m=t.machine;
  let status=t.fire?'Fire at pump':!m.enabled?'Paused by player':t.hp<=0?'Needs repair':!t.powered?'No power':quantity(m.output)>=OUTPUT_CAPACITY-1e-9?'Output full; needs hauling':null;
  let remaining=Math.min(LIQUID.pump*t.hp/100,OUTPUT_CAPACITY-quantity(m.output)),moved=0;
  if(!status)for(const from of [t,...neighbors(site,t)]){
   if(!liquidOpen(site,from,s.tick))continue;
   const n=Math.min(remaining,liquidWater(from,{floor:true}));if(n<=1e-9)continue;
   const heat=unloadWater(site,from,n,{floor:true});remaining-=n;moved+=n;
   add(m.output,packagedWater(n,heat));site.liquids.recovered+=n;
   emitEvent(s,'water.pumped',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),from:tileEntityId(site.id,from.x,from.y,positionOf(from).z),amount:n,heat,to:'machine.output'});
  }
  m.status=status||(moved?'Recovering floor water':'Floor dry');
 }
}
export const wetCable=t=>!!(t.cable?.enabled&&t.cable.hp>0&&(t.liquid||0)>0&&liquidWater(t,{floor:true})>=LIQUID.wet);
export function shortCable(s,site,t){
 const energy=LIQUID.faultPower;site.liquids.faultEnergy+=energy;
 const room=roomAt(site,t.x,t.y,t.z);if(room){room.heat+=energy;site.thermal.equipment+=energy;refreshAtmosphere(site);}else site.liquids.faultHeatVented+=energy;
 damage(s,site,t,'cable',LIQUID.faultDamage,'water');
 emitEvent(s,'power.wet_short',{entity:tileEntityId(site.id,t.x,t.y,t.z),energy,condition:t.cable.hp});
}
export function quenchWater(s,site,t){
 if(liquidWater(t,{floor:true})<LIQUID.quench)return false;
 const heat=unloadWater(site,t,LIQUID.quench,{floor:true});site.liquids.quenched+=LIQUID.quench;
 emitEvent(s,'water.used_for_fire',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),amount:LIQUID.quench,heat});return true;
}
export function setTank(s,siteId,x,y,fill,drain,z=0){
 const site=s.sites[siteId],t=site&&at(site,x,y,z);
 if(t?.building!=='waterTank'||typeof fill!=='boolean'||typeof drain!=='boolean')return {ok:false,message:'Choose a water tank and fill/drain controls.'};
 t.machine.enabled=fill;t.tank.drain=drain;emitEvent(s,'water.tank.changed',{entity:tileEntityId(siteId,x,y,z),fill,drain});refreshPower(s,site);return {ok:true};
}
export function validateLiquids(s){
 const amount=n=>Number.isFinite(n)&&n>=0;
 for(const site of Object.values(s.sites)){
  const l=site.liquids;if(!l||Object.hasOwn(l,'initial')&&(!amount(l.initial)||l.initial>site.tiles.length*LIQUID.capacity)||!['released','recovered','lost','quenched','absorbed','faultEnergy','faultHeatVented'].every(k=>amount(l[k]))||l.faultHeatVented>l.faultEnergy+1e-8)throw new Error('Invalid liquid ledger.');
  let stored=0;
  for(const t of site.tiles){
   if(!amount(t.liquid)||t.liquid>LIQUID.capacity+1e-8||typeof t.wetShort!=='boolean')throw new Error('Invalid floor water.');stored+=t.liquid;
   if(t.building==='waterTank'?!t.tank||typeof t.tank.drain!=='boolean':t.tank!==undefined)throw new Error('Invalid water tank controls.');
  }
  const expected=(l.initial??0)+l.released-l.recovered-l.lost-l.quenched-l.absorbed+(site.vapor?.floorCondensed??0)-(site.vapor?.floorEvaporated??0)-(site.vapor?.vacuumEvaporated??0);
  if(!Number.isFinite(expected)||Math.abs(stored-expected)>1e-6+(Math.abs(l.released)+(l.initial??0))*1e-9)throw new Error('Floor water does not balance.');
 }
}
