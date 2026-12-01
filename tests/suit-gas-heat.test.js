import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame } from '../src/simulation.js';
import { breatheBatch, emptyGas, mix, refreshAtmosphere, roomAt } from '../src/atmosphere.js';
import { GAS_REFERENCE_KELVIN, parcelHeat, roomHeatCapacity } from '../src/gas-thermal.js';
import { roomPressure } from '../src/room-pressure.js';
import { packagedAir, packagedAirHeat } from '../src/packaged-water.js';
import { planDeparture, refillMix, tryDeparture } from '../src/preflight.js';
import { suitReleaseStatus } from '../src/suit-release-status.js';
import { refillSuitFromSupply, releaseSuitOxygen } from '../src/suit-supply.js';
import { suitGasStatus, validSuitHeat } from '../src/suit-thermal.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const event = (s, id) => exportRecording(s).trim().split('\n').map(row => JSON.parse(row).event).find(e => e?.id === id);

test('cold packaged mix and a warm room each supply only their oxygen heat to a suit', () => {
  const s = createGame(), site = s.sites.surface, c = s.crew[0], depot = at(site, 8, 10);
  Object.assign(c, { x: depot.x, y: depot.y, oxygen: 0 });
  const room = roomAt(site, c.x, c.y);
  depot.stock = packagedAir(.5, 0);
  startRecording(s);
  assert.equal(refillSuitFromSupply(s, site, c, depot), true);
  assert.equal(c.suitHeat, 0);
  close(suitGasStatus(c).oxygen, .5 * .21);
  assert.equal(suitGasStatus(c).kelvin, 0);
  assert.deepEqual(depot.stock, {});
  const local = event(s, 'crew.suit.refilled');
  assert.deepEqual([local.airHeat, local.oxygenHeat, local.ventedInertHeat], [0, 0, 0]);
  close(site.atmosphere.vented.inert, .5 * .79);

  room.gas = mix(room.volume * 9);
  room.heat = roomHeatCapacity(room) * 310;
  refreshAtmosphere(site);
  const roomBefore = room.heat, ventedBefore = site.thermal.gasVented;
  const refill = breatheBatch(site, [c]).get(c.id);
  close(refill.refillOxygen, .2);
  close(refill.refillOxygenHeat, parcelHeat(.2, 310));
  close(suitGasStatus(c).heat, refill.refillOxygenHeat);
  close(roomBefore - room.heat, refill.refillOxygenHeat);
  close(site.thermal.gasVented - ventedBefore, refill.refillOxygenHeat);

  c.x = 0; c.y = 0;
  const beforeBreath = suitGasStatus(c), breathed = breatheBatch(site, [c]).get(c.id);
  close(breathed.suitOxygenHeat, parcelHeat(breathed.suitOxygen, beforeBreath.kelvin));
  close(suitGasStatus(c).heat + breathed.suitOxygenHeat, beforeBreath.heat);
  close(suitGasStatus(c).kelvin, beforeBreath.kelvin);
  c.oxygen = .02; c.suitHeat = parcelHeat(.002, 160);
  const last = breatheBatch(site, [c]).get(c.id);
  close(last.suitOxygenHeat, parcelHeat(.002, 160));
  assert.ok(last.unmetOxygen > 0);
  assert.equal(suitGasStatus(c), null);
  assert.ok(!Object.hasOwn(c, 'suitHeat') && validSuitHeat(c));
});

test('manual pressure preview and commit use the same finite suit heat', () => {
  const s = createGame(), c = s.crew[0], site = s.sites.surface, room = roomAt(site, c.x, c.y);
  room.gas = mix(room.volume * 10 - 1);
  room.heat = roomHeatCapacity(room) * GAS_REFERENCE_KELVIN;
  refreshAtmosphere(site);
  c.oxygen = 50; c.suitHeat = 0;
  const coldMaximum = suitReleaseStatus(s, c.id).maxPoints;
  c.suitHeat = parcelHeat(5, 1400);
  const hotMaximum = suitReleaseStatus(s, c.id).maxPoints;
  assert.ok(hotMaximum > 0 && hotMaximum < coldMaximum);
  const heatBefore = c.suitHeat, roomBefore = room.heat, loaded = site.thermal.gasLoaded;
  assert.equal(releaseSuitOxygen(s, c.id, hotMaximum + 1).code, 'room_full');
  assert.equal(c.suitHeat, heatBefore); assert.equal(room.heat, roomBefore);
  assert.equal(releaseSuitOxygen(s, c.id, hotMaximum).ok, true);
  close(heatBefore - c.suitHeat, parcelHeat(.1 * hotMaximum, 1400));
  close(site.thermal.gasLoaded - loaded, heatBefore - c.suitHeat);
  close(room.heat - roomBefore, heatBefore - c.suitHeat);
  assert.ok(roomPressure(room) <= 100);
  room.gas = emptyGas(); room.heat = roomHeatCapacity(room) * GAS_REFERENCE_KELVIN;
  assert.equal(releaseSuitOxygen(s, c.id, c.oxygen).ok, true);
  assert.equal(c.oxygen, 0); assert.ok(!Object.hasOwn(c, 'suitHeat'));
});

test('preflight shares one drawn parcel across two unequal suits and vents its inert heat', () => {
  const s = createGame(), crew = s.crew.slice(0, 2);
  for (const c of crew) Object.assign(c, { x: 16, y: 11 });
  crew[0].oxygen = 58.75; crew[0].suitHeat = 0;
  crew[1].oxygen = 71;
  const before = crew.map(c => suitGasStatus(c).heat);
  planDeparture(s, 'wreck', crew); s.departure.stage = 'boarding';
  const air = refillMix(crew), total = air + 10, storedHeat = parcelHeat(total, 480);
  s.shuttle.supplies = { fuel: 2, food: 2, ...packagedAir(total, storedHeat) };
  startRecording(s); tryDeparture(s, () => {});
  const departure = event(s, 'expedition.departed');
  assert.ok(crew.every(c => c.oxygen === 100 && c.site === 'transit'));
  close(s.shuttle.supplies.air, 10);
  close(storedHeat - packagedAirHeat(s.shuttle.supplies), departure.airHeat);
  let dischargedHeat = 0;
  for (const [i, c] of crew.entries()) {
    const part = departure.suitRefills.find(refill => refill.actor === c.id);
    close(suitGasStatus(c).heat - before[i], parcelHeat(part.oxygen, 480));
    close(part.oxygenHeat, suitGasStatus(c).heat - before[i]);
    close(part.ventedInertHeat, parcelHeat(part.ventedInert, 480));
    dischargedHeat += part.ventedInertHeat;
  }
  close(suitGasStatus(crew[0]).heat + suitGasStatus(crew[1]).heat + dischargedHeat - before[0] - before[1], departure.airHeat);
});
