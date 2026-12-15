import {roomPressure} from './room-pressure.js';
import { SUIT_PER_POINT, roomAt, refreshAtmosphere } from './atmosphere.js';
import {parcelHeat,importRoomHeat,GAS_REFERENCE_KELVIN} from './gas-thermal.js';
import { addSuitOxygen, drawSuitOxygen, suitReleaseHeat } from './suit-thermal.js';
import { packagedAirHeat } from './packaged-water.js';
import { suitReleaseStatus } from './suit-release-status.js';
import { tileAt, positionOf, sameCell } from './spatial.js';
import { extract } from './inventory.js';
import { depotWithdrawalBudget } from './depot-reserves.js';
import { emitEvent, tileEntityId } from './telemetry.js';

// Packaged breathing mix uses the same finite conversion for local recovery
// and paid preflight preparation. Only oxygen is retained in the suit.
export function suitRefillPlan(c, { target = 100, maxPoints = 100, air = Infinity } = {}) {
  const from = c.oxygen, points = Math.min(maxPoints, Math.max(0, target - from));
  const required = points * SUIT_PER_POINT / .21, consumed = Math.min(air, required);
  const oxygen = consumed * .21;
  return { air: consumed, oxygen, ventedInert: consumed * .79, from,
    to: consumed === required ? from + points : Math.min(target, from + oxygen / SUIT_PER_POINT) };
}

export function applySuitMix(c, refill, airHeat) {
  // Both dry species have the same heat capacity. Only oxygen enters the suit.
  const oxygenHeat = airHeat === parcelHeat(refill.air, GAS_REFERENCE_KELVIN)
    ? parcelHeat(refill.oxygen, GAS_REFERENCE_KELVIN) : airHeat * .21;
  addSuitOxygen(c, refill.oxygen, oxygenHeat, refill.to);
  return { airHeat, oxygenHeat, ventedInertHeat: airHeat - oxygenHeat };
}

function supply(tile) {
  if (tile?.building === 'stockpile' && depotWithdrawalBudget(tile, 'stock', 'air', tile.stock) > 0) return { inventory: tile.stock, slot: 'stock' };
  if (tile?.building === 'dock' && tile.hp > 0 && tile.imports?.air > 0) return { inventory: tile.imports, slot: 'imports' };
  return null;
}

export const suitSupplyGoals = site => site.tiles.filter(t => supply(t)).map(positionOf);

export function refillSuitFromSupply(s, site, c, tile) {
  if (!s.crew.includes(c) || !site || s.sites[c.site] !== site || tileAt(site,positionOf(c)) !== tile) return false;
  const source = supply(tile);
  if (!source || !sameCell(positionOf(c),positionOf(tile))) return false;
  const refill = suitRefillPlan(c, { target: 90, maxPoints: 2, air: depotWithdrawalBudget(tile, source.slot, 'air', source.inventory) });
  if (!(refill.air > 0)) return false;
  const parcel = extract(source.inventory, { air: refill.air });
  if (!parcel) return false;
  const heat = applySuitMix(c, refill, packagedAirHeat(parcel));
  site.atmosphere.vented.inert += refill.ventedInert;
  emitEvent(s, 'crew.suit.refilled', { entity: c.id, actor: c.id, site: `site:${site.id}`,
    target: tileEntityId(site.id, tile.x, tile.y, positionOf(tile).z), slot: source.slot, ...refill, ...heat });
  return true;
}

// This deliberate transfer never moves the actor or interrupts their work.
export function releaseSuitOxygen(s, crewId, points) {
  const reject = (code, message) => ({ ok: false, code, message });
  if (!Number.isInteger(points) || points < 1 || points > 100) {
    return reject('invalid_points', 'Choose an integer from 1 to 100 suit oxygen points.');
  }
  const status = suitReleaseStatus(s, crewId);
  if (status.blockedCode && !['insufficient_suit_oxygen', 'room_full'].includes(status.blockedCode)) {
    return reject(status.blockedCode, status.message);
  }
  const c = s.crew.find(member => member.id === crewId);
  if (!(c.oxygen >= points)) return reject('insufficient_suit_oxygen', 'Not enough suit oxygen for the requested release.');
  const site = s.sites[c.site], room = roomAt(site,c.x,c.y,c.z), oxygen = points * SUIT_PER_POINT;
  const candidate = { ...room.gas, oxygen: room.gas.oxygen + oxygen };
  const heat = suitReleaseHeat(c, points);
  if (roomPressure({...room,gas:candidate,heat:room.heat+heat})>100) {
    return reject('room_full', 'This room cannot hold the requested oxygen release.');
  }
  const suitBefore = c.oxygen;
  drawSuitOxygen(c, oxygen, c.oxygen - points);
  room.gas.oxygen = candidate.oxygen;importRoomHeat(site,room,heat,{boundary:true});
  site.atmosphere.injected.oxygen += oxygen;
  refreshAtmosphere(site);
  emitEvent(s, 'crew.suit.released', { entity: c.id, actor: c.id, site: status.destination.site,
    target: status.destination.tile, room: status.destination.room, points, oxygen, heat,
    suitBefore, suitAfter: c.oxygen, from: { entity: c.id, slot: 'oxygen' },
    to: { entity: status.destination.room, slot: 'gas.oxygen' } });
  return { ok: true };
}
