import { HEAT_CAPACITY, KELVIN_ZERO, CLIMATE_HEAT_PER_TICK } from './thermal-units.js';
import {roomHeatCapacity,roomKelvin,gasEnergy,gasHeatCapacity,nodeKelvin,gasLatentHeat} from './gas-thermal.js';
import {waterPhase,exchangeWaterHeat,storedWaterHeat,validateWaterThermal} from './water-thermal.js';
import {recordWaterPhase} from './water-phase-events.js';
import {GAS_DRIVES,initializeGasWork} from './gas-compression.js';
export { HEAT_CAPACITY } from './thermal-units.js';
import { refreshAtmosphere } from './atmosphere.js';
import {materialProfile} from './materials.js';
import {SOLID_FLOOR_CONDUCTANCE} from './material-data.js';
import { sampleLayer } from './layer-thermal.js';
import { siteKind } from './region.js';
import { stairLinks, stairOpen, STAIR } from './vertical.js';
import { tileAt, cellKey, positionOf } from './spatial.js';
import { roomAtPosition, roomCellKey, roomCellPosition } from './room-locations.js';
import { localTemperatureOffset } from './environment.js';
import { neighbors } from './geometry.js';
import { refreshPower } from './power.js';
import { BUILDINGS } from './data.js';
import { climateStatus } from './planet-climate.js';
import { emitEvent } from './telemetry.js';

// Structural and gas energy share the room temperature; units remain game-scale.
const ZERO = KELVIN_ZERO;
const capacity = roomHeatCapacity;
export const temperature = r => r ? roomKelvin(r) - ZERO : null;
export function thermalSafe(r){
  if(!r)return false;
  const latent=r.gasThermal===true?gasLatentHeat(r.gas):0;
  const low=latent+capacity(r)*(5+ZERO),high=latent+capacity(r)*(35+ZERO);
  // Mixed parcels can round a mathematically exact boundary by one floating
  // point step. This allowance is numerical precision, not a wider safe range.
  return r.heat>=low-Number.EPSILON*Math.max(low,Math.abs(r.heat)) && r.heat<=high+Number.EPSILON*Math.max(high,Math.abs(r.heat));
}
const roomHere = (site,x,y,z=0) => roomAtPosition(site,{x,y,z});
function nodeContacts(site,tile){
  const room=roomHere(site,tile.x,tile.y,positionOf(tile).z);if(room)return [room];
  if(!['wall','door'].includes(tile.building))return [null];
  const contacts=[];
  for(const [x,y] of neighbors(tile.x,tile.y)){
    const adjacent=tileAt(site,{x,y,z:positionOf(tile).z}),room=adjacent&&roomHere(site,x,y,positionOf(tile).z);
    const contact=room||(!adjacent||(!['wall','door'].includes(adjacent.building)&&!['floor','rock'].includes(adjacent.terrain))?null:undefined);
    if(contact!==undefined&&!contacts.includes(contact))contacts.push(contact);
  }
  return contacts;
}
export function outsideTemperature(site, tick, state) {
  if (state) {
    const climate = climateStatus(state.tick === tick ? state : { ...state, tick }, site);
    if (climate) return climate.ambient;
  }
  const kind = siteKind(typeof site === 'string' ? { id: site } : site);
  return kind === 'surface' ? (tick % 300 < 220 ? 8 : -35) : ({ wreck: -60, comet: -100, solar: 90 }[kind] ?? 8);
}
export const outsideTemperatureAt = (site, x, y, z=0) => site.thermal.ambient + localTemperatureOffset(tileAt(site,{x,y,z}));
export const temperatureAt = (site, x, y, z=0) => temperature(roomHere(site, x, y, z)) ?? outsideTemperatureAt(site,x,y,z);
export function initializeClimate(t) {
  if (t.building === 'climate') t.climate ??= { enabled: true, target: 20, status: 'Waiting for climate control' };
  else delete t.climate;
}
export function initializeThermal(s) {
  for (const site of Object.values(s.sites)) {
    for (const r of site.rooms) { r.gasThermal=true; r.heat = capacity(r) * (20 + ZERO) + gasLatentHeat(r.gas); }
    site.thermal = { ambient: outsideTemperature(site, s.tick, s), initial: site.rooms.reduce((n, r) => n + r.heat, 0)+site.tiles.reduce((n,t)=>n+(t.pipe?.heat||0)+(t.gasStore?.heat||0),0), added: 0, removed: 0, environmentIn: 0, environmentOut: 0, equipment: 0, combustion:0, heating: 0, cooling: 0, gasInitial:0, gasLoaded:0, gasVented:0 };
    Object.assign(site.thermal,{waterInitial:site.tiles.reduce((sum,t)=>sum+(t.liquidHeat??0)+(t.waterPipe?.heat??0)+(t.waterStore?.heat??0),0),waterLoaded:0,waterRemoved:0});
    site.thermal.packagingIn = 0;
    site.thermal.packagingOut = 0;
    initializeGasWork(site);
    site.tiles.forEach(initializeClimate); refreshAtmosphere(site);
  }
  for (const c of s.crew) c.thermalStress = 0;
}
// Each retained floor cell keeps its share. New thermal mass enters at exterior temperature.
export function remapThermal(site, old, rooms) {
  if (!site.thermal) return;
  const energy = new Map(), owners=new Map();
  rooms.forEach((room,i)=>room.cells.forEach(cell=>owners.set(roomCellKey(room,cell),i)));
  old.forEach(room=>room.cells.forEach(cell=>energy.set(roomCellKey(room,cell),HEAT_CAPACITY*roomKelvin(room))));
  for (const room of rooms) {
    room.heat=0;room.gasThermal=true;
    for (const cell of room.cells) {
      const key=roomCellKey(room,cell);
      if(energy.has(key)){room.heat+=energy.get(key);energy.delete(key);}
      else {const p=roomCellPosition(room,cell),added=HEAT_CAPACITY*(outsideTemperatureAt(site,p.x,p.y,p.z)+ZERO);room.heat+=added;site.thermal.added+=added;}
    }
  }
  for(const amount of energy.values())site.thermal.removed+=amount;
  // Gas follows the same retained overlap as updateRooms, rather than being
  // removed with a demolished slab. A completely lost room vents its parcel.
  for(const room of old){
    const heat=room.gasThermal===true?gasEnergy(room.gas,roomKelvin(room)):0,overlap=new Map();
    for(const cell of room.cells){const owner=owners.get(roomCellKey(room,cell));if(owner!==undefined)overlap.set(owner,(overlap.get(owner)||0)+1);}
    const retained=[...overlap.values()].reduce((a,b)=>a+b,0);
    if(!retained)site.thermal.gasVented+=heat;
    else for(const [i,count] of overlap)rooms[i].heat+=heat*count/retained;
  }
}

function links(s, site, temperatures) {
  const owners = new Map(); site.rooms.forEach((r, i) => r.cells.forEach(k => owners.set(roomCellKey(r,k), i)));
  const at = (x,y,z) => tileAt(site,{x,y,z});
  const external = t => !t || (t.terrain !== 'floor' && !['wall', 'door'].includes(t.building));
  const result = [];
  for (const [cell, a] of owners) {
    const [x, y, z] = cell.split(',').map(Number);
    for (const [nx, ny] of neighbors(x, y)) {
      const outside=at(nx,ny,z);
      if (external(outside)) result.push({ a, b: null, rate: .6, offset: localTemperatureOffset(outside ?? at(x,y,z)) });
    }
  }
  for (const t of site.tiles) if (['wall', 'door'].includes(t.building)) {
    const sides = new Set(), exteriorOffsets=[];
    for (const [x, y] of neighbors(t.x, t.y)) {
      const z=positionOf(t).z,owner = owners.get(cellKey({x,y,z})),outside=at(x,y,z);
      if (owner !== undefined) sides.add(owner);
      else if (external(outside)) { sides.add(null); exteriorOffsets.push(localTemperatureOffset(outside ?? t)); }
    }
    const offset=exteriorOffsets.length?exteriorOffsets.reduce((sum,value)=>sum+value,0)/exteriorOffsets.length:0;
    const ids = [...sides];
    let wear = 0;
    if (t.materials?.structure) {
      const sum = ids.reduce((total, id) =>
        total + (id === null ? site.thermal.ambient + offset : temperatures[id]), 0);
      const contact = ids.length ? sum / ids.length : outsideTemperatureAt(site, t.x, t.y, t.z);
      wear = sampleLayer(s, site, t, 'structure', contact);
    }
    const open = t.hp <= 0 || (t.building === 'door' && (t.doorMode === 'open' || (t.doorMode !== 'closed' && t.doorUntil > site.atmosphere.tick)));
    const rate = open ? .8 : .015 * materialProfile(t,'structure').structure.conductivity
      + .4 * (1 - t.hp / 100) ** 2 + .2 * wear ** 2;
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      result.push({ a: ids[a] === null ? ids[b] : ids[a], b: ids[a] === null ? null : ids[b], rate: rate / Math.max(1, ids.length - 1), offset });
    }
  }
  // A constructed slab conducts heat between the rooms it separates. It
  // transfers no gas; stair openings use their own finite exchange below.
  for (const t of site.tiles) {
    if (t.terrain !== 'floor' || (!t.materials?.floor && !(t.z > 0 && !t.verticalLink))) continue;
    const a = owners.get(cellKey(positionOf(t)));
    const b = t.z > 0 && !t.verticalLink ? owners.get(cellKey({...positionOf(t), z:t.z-1})) : undefined;
    const exterior = outsideTemperatureAt(site, t.x, t.y, t.z);
    const top = temperatures[a] ?? exterior;
    const contact = b === undefined ? top : (top + temperatures[b]) / 2;
    const wear = sampleLayer(s, site, t, 'floor', contact);
    if (t.verticalLink || a === undefined) continue;
    const leak = .2 * wear ** 2;
    if (b !== undefined && a !== b) {
      const solid = SOLID_FLOOR_CONDUCTANCE * materialProfile(t,'floor').structure.conductivity;
      result.push({a, b, rate:solid + leak});
    } else if (b === undefined && leak > 0) {
      result.push({a, b:null, rate:leak, offset:localTemperatureOffset(t)});
    }
  }
  for(const link of stairLinks(site))if(stairOpen(site,link)){
    const a=owners.get(cellKey(link.lower))??null,b=owners.get(cellKey(link.upper))??null;
    if(a!==b)result.push({a:a===null?b:a,b:a===null?null:b,rate:STAIR.heatConductance,offset:localTemperatureOffset(tileAt(site,a===null?link.lower:link.upper))});
  }
  return result;
}
export function updateThermal(s) {
  for (const site of Object.values(s.sites)) {
    const ledger = site.thermal, previousAmbient = ledger.ambient;
    ledger.ambient = outsideTemperature(site, s.tick, s);
    if (ledger.ambient !== previousAmbient) {
      const climate = climateStatus(s, site);
      emitEvent(s, 'environment.temperature.changed', { entity: `site:${site.id}`, site: site.id,
        previousAmbient, ambient: ledger.ambient, model: climate?.model || 'legacy', daylight: climate?.daylight ?? s.tick % 300 < 220 });
    }
    const temps = site.rooms.map(temperature), changes = site.rooms.map(() => 0), outgoing = site.rooms.map(() => 0), transfers = [];
    for (const link of links(s, site, temps)) {
      let { a, b, rate } = link;
      const temp = i => i === null ? ledger.ambient + (link.offset ?? 0) : temps[i];
      if (temp(a) < temp(b)) [a, b] = [b, a];
      const difference = temp(a) - temp(b);
      const equalization = difference / ((a === null ? 0 : 1 / capacity(site.rooms[a])) + (b === null ? 0 : 1 / capacity(site.rooms[b])));
      const amount = Math.min(difference * rate, equalization);
      if (amount > 0) { transfers.push({ a, b, amount }); if (a !== null) outgoing[a] += amount; }
    }
    for (const { a, b, amount } of transfers) {
      const moved = amount * (a === null ? 1 : Math.min(1, (site.rooms[a].heat-gasLatentHeat(site.rooms[a].gas)) * .25 / outgoing[a]));
      if (a === null) ledger.environmentIn += moved; else changes[a] -= moved;
      if (b === null) ledger.environmentOut += moved; else changes[b] += moved;
    }
    site.rooms.forEach((r, i) => r.heat += changes[i]);
    for(const tile of site.tiles){
      const node=tile.pipe||tile.gasStore;if(!node||gasHeatCapacity(node.gas)<=0)continue;
      const contacts=nodeContacts(site,tile),nodeCapacity=gasHeatCapacity(node.gas);
      for(const room of contacts){
        const destination=room?roomKelvin(room):outsideTemperatureAt(site,tile.x,tile.y,positionOf(tile).z)+ZERO;
        const difference=nodeKelvin(node)-destination;
        const exchange=difference/(1/nodeCapacity+(room?1/capacity(room):0))*.02/contacts.length;
        node.heat-=exchange;
        if(room)room.heat+=exchange;
        else if(exchange>=0)ledger.environmentOut+=exchange;else ledger.environmentIn-=exchange;
      }
    }
    // Water retains its own temperature. Each exchange is capped below the
    // finite pair's equilibrium, including all contacts of a wall fitting.
    for(const tile of site.tiles){
      if(tile.liquid<=0&&!tile.waterPipe&&!tile.waterStore&&!tile.pipe?.condensate?.water&&!tile.gasStore?.condensate?.water)continue;
      const owners = [{owner:tile,floor:true,slot:'liquid'},...['waterPipe','waterStore'].filter(slot=>tile[slot]).map(slot=>({owner:tile[slot],floor:false,slot})),...['pipe','gasStore'].filter(slot=>tile[slot]?.condensate).map(slot=>({owner:tile[slot].condensate,floor:false,slot:`${slot}Condensate`}))];
      for(const {owner,floor,slot} of owners){
        const amount=floor?owner.liquid:owner.water;if(amount<=0)continue;
        const contacts=nodeContacts(site,tile);
        for(const room of contacts){
          const destination=room?roomKelvin(room):outsideTemperatureAt(site,tile.x,tile.y,positionOf(tile).z)+ZERO;
          const beforeIce=waterPhase(owner,{floor}).ice;
          const exchange=exchangeWaterHeat(owner,destination,room?capacity(room):Infinity,(floor?.08:.02)/contacts.length,{floor});
          if(room)room.heat+=exchange;
          else if(exchange>=0)ledger.environmentOut+=exchange;else ledger.environmentIn-=exchange;
          recordWaterPhase(s,site,tile,slot,beforeIce,'thermal_contact');
        }
      }
    }
    for (const t of site.tiles) {
      initializeClimate(t); const r = roomHere(site, t.x, t.y, positionOf(t).z);
      if (t.building === 'climate') {
        const unit = t.climate;
        if (t.fire) unit.status = 'Fire at equipment';
        else if (!unit.enabled) unit.status = 'Paused by player';
        else if (t.hp <= 0) unit.status = 'Needs repair';
        else if (!t.powered) unit.status = 'No power';
        else if (!r) unit.status = 'Needs a habitat compartment';
        else {
          const difference = (unit.target - temperature(r)) * capacity(r), amount = Math.min(Math.abs(difference), CLIMATE_HEAT_PER_TICK * t.hp / 100);
          r.heat += Math.sign(difference) * amount; ledger[difference >= 0 ? 'heating' : 'cooling'] += amount;
          unit.status = amount < 1e-8 ? 'Target reached' : difference > 0 ? 'Heating compartment' : 'Cooling compartment';
        }
      } else if (r && t.powered && BUILDINGS[t.building]?.demand && !GAS_DRIVES.includes(t.building)) {
        const heat = BUILDINGS[t.building].demand * .35; r.heat += heat; ledger.equipment += heat;
      }
    }
    refreshAtmosphere(site);
  }
}
// Pressure suits protect exterior work; indoor exposure slowly accumulates and recovers in safe shelter.
const SUIT_LOW = -120, SUIT_HIGH = 100;
export const suitedTemperatureSafe = temp => temp >= SUIT_LOW && temp <= SUIT_HIGH;
export function thermalExposure(c, site, suited) {
  const temp = temperatureAt(site, c.x, c.y, positionOf(c).z), low = suited ? SUIT_LOW : 5, high = suited ? SUIT_HIGH : 35;
  const strain = temp < low ? (temp - low) * .012 : temp > high ? (temp - high) * .012 : 0;
  c.thermalStress = strain ? Math.max(-100, Math.min(100, c.thermalStress + strain)) : Math.sign(c.thermalStress) * Math.max(0, Math.abs(c.thermalStress) - .8);
  if(c.thermalStress===0)c.thermalStress=0; // JSON stores zero without a sign.
  return Math.abs(c.thermalStress) > 70 ? (Math.abs(c.thermalStress) - 70) * .006 : 0;
}
export function setClimate(s, siteId, x, y, target, enabled,z=0) {
  const t = tileAt(s.sites[siteId],{x,y,z});
  if (t?.building !== 'climate' || !Number.isInteger(target) || target < -20 || target > 35 || typeof enabled !== 'boolean') return { ok: false, message: 'Choose a climate unit and a target from -20 to 35 °C.' };
  t.climate.target = target; t.climate.enabled = enabled; t.climate.status = enabled ? 'Waiting for climate control' : 'Paused by player'; refreshPower(s, s.sites[siteId]); return { ok: true };
}
export function validateThermal(s, {legacyHeat=false,legacyWaterHeat=false,legacyCompression=false,legacyPackaging=false}={}) {
  const nonnegative = n => Number.isFinite(n) && n >= 0;
  for (const site of Object.values(s.sites)) {
    const h = site.thermal, keys = ['initial', 'added', 'removed', 'environmentIn', 'environmentOut', 'equipment', 'combustion', 'heating', 'cooling',...(legacyHeat?[]:['gasInitial','gasLoaded','gasVented']),...(legacyWaterHeat?[]:['waterInitial','waterLoaded','waterRemoved']),...(legacyCompression?[]:['compression']),...(legacyPackaging?[]:['packagingIn','packagingOut'])];
    if (!h || !keys.every(k => nonnegative(h[k])) || h.ambient !== outsideTemperature(site, s.tick, s) || site.rooms.some(r => !nonnegative(r.heat)||(!legacyHeat&&(r.gasThermal!==true||r.heat<gasLatentHeat(r.gas))))) throw new Error('Invalid thermal state.');
    if(!legacyWaterHeat)validateWaterThermal(site);
    const expected = h.initial + h.added - h.removed + h.environmentIn - h.environmentOut + h.equipment + h.combustion + h.heating - h.cooling + (legacyHeat?0:h.gasInitial+h.gasLoaded-h.gasVented) + (legacyWaterHeat?0:h.waterInitial+h.waterLoaded-h.waterRemoved) + (legacyCompression?0:h.compression) + (legacyPackaging?0:h.packagingIn-h.packagingOut);
    const actual = site.rooms.reduce((n, r) => n + r.heat, 0) + (legacyHeat?0:site.tiles.reduce((n,t)=>n+(t.pipe?.heat||0)+(t.gasStore?.heat||0),0)) + (legacyWaterHeat?0:storedWaterHeat(site));
    if (!Number.isFinite(actual)||!Number.isFinite(expected)||Math.abs(actual - expected) > 1e-6 + Math.abs(expected) * 1e-9) throw new Error('Stored heat does not balance.');
    for (const t of site.tiles) {
      const c = t.climate;
      if (t.building !== 'climate') { if (c !== undefined) throw new Error('Climate controls attached to a missing unit.'); }
      else if (!c || typeof c.enabled !== 'boolean' || !Number.isInteger(c.target) || c.target < -20 || c.target > 35 || typeof c.status !== 'string' || c.status.length > 100) throw new Error('Invalid climate controls.');
    }
  }
  if (s.crew.some(c => !Number.isFinite(c.thermalStress) || Math.abs(c.thermalStress) > 100)) throw new Error('Invalid crew thermal stress.');
}
