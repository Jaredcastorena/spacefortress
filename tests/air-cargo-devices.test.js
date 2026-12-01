import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { packagedAir, packagedAirHeat } from '../src/packaged-water.js';
import { addGas, gasAmount, gasPortion, mix } from '../src/gas-species.js';
import { exportRoomHeat, nodeKelvin, parcelHeat, roomFillAmount } from '../src/gas-thermal.js';
import { refreshAtmosphere, roomAt, updateAtmosphere } from '../src/atmosphere.js';
import { roomOxygenPressure, roomPressure } from '../src/room-pressure.js';
import { releaseGas, updateGasNetworks } from '../src/gas-networks.js';
import { airlockGasQuantities } from '../src/airlock-access.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
const packet = (amount, kelvin) => packagedAir(amount, parcelHeat(amount, kelvin));

for (const kelvin of [0, 525]) {
  test(`a tank carries ${kelvin} K delivered air into its reserve and room across reload`, () => {
    const state = createGame(), site = state.sites.surface, tank = at(site, 11, 8);
    tank.building = 'gasTank';
    initializeStorage(tank); initializeElectrical(tank); refreshPower(state, site);
    tank.machine.input = packet(3, kelvin);
    const room = roomAt(site, tank.x, tank.y);
    const layout = { room, habitat: room, phaseNodes: { recover: [tank], refill: [tank] } };
    const initialHeat = room.heat, initialGas = {...room.gas}, initialLoaded = site.thermal.gasLoaded;
    assert.equal(airlockGasQuantities(layout).supply, 0);
    updateGasNetworks(state);
    assert.equal(tank.machine.input.air, 1);
    close(packagedAirHeat(tank.machine.input), parcelHeat(1, kelvin));
    assert.deepEqual(tank.gasStore.gas, mix(2));
    close(nodeKelvin(tank.gasStore), kelvin);
    close(site.thermal.gasLoaded - initialLoaded, parcelHeat(2, kelvin));
    const reserve = airlockGasQuantities(layout);
    close(reserve.supply, 2); close(reserve.supplyHeat, parcelHeat(2, kelvin));

    const saved = deserialize(serialize(state)), restoredSite = saved.sites.surface;
    const restoredTank = at(restoredSite, tank.x, tank.y), restoredRoom = roomAt(restoredSite, tank.x, tank.y);
    updateGasNetworks(saved);
    assert.deepEqual(restoredTank.machine.input, {});
    close(releaseGas(saved, restoredSite, restoredTank, 3, 'vent'), 3);
    for (const [species, amount] of Object.entries(mix(3))) close(restoredRoom.gas[species] - initialGas[species], amount);
    close(restoredTank.gasStore.heat, 0);
    close(restoredRoom.heat - initialHeat, parcelHeat(3, kelvin));
    close(restoredSite.thermal.gasLoaded - initialLoaded, parcelHeat(3, kelvin));
  });

  test(`life support tops up a nearly full room using the delivered ${kelvin} K temperature`, () => {
    const state = createGame(), site = state.sites.surface, scrubber = at(site, 7, 7);
    const room = roomAt(site, scrubber.x, scrubber.y);
    const loss = gasPortion(room.gas, 1);
    exportRoomHeat(site, room, loss, { boundary: true });
    addGas(room.gas, loss, -1); addGas(site.atmosphere.vented, loss); refreshAtmosphere(site);
    assert.ok(roomOxygenPressure(room) > .195);
    scrubber.machine.input = packet(4, kelvin);
    assert.ok(scrubber.powered);
    const beforeHeat = room.heat, beforeLoaded = site.thermal.gasLoaded, beforeVent = gasAmount(site.atmosphere.vented);
    const expected = roomFillAmount(room, 100, kelvin, 2);
    assert.ok(kelvin === 0 ? expected > 1 : expected < 1);
    updateAtmosphere(state);
    close(roomPressure(room), 100);
    close(4 - scrubber.machine.input.air, expected);
    close(packagedAirHeat(scrubber.machine.input), parcelHeat(4 - expected, kelvin));
    close(gasAmount(site.atmosphere.vented), beforeVent);
    close(site.thermal.gasLoaded - beforeLoaded, parcelHeat(expected, kelvin));
    close(room.heat - beforeHeat, parcelHeat(expected, kelvin));
    close(gasAmount(site.atmosphere.injected), expected);
  });
}

test('oxygen-deficient life support replaces dirty gas with finite warm mix and accounts for relief heat', () => {
  const state = createGame(), site = state.sites.surface, scrubber = at(site, 7, 7);
  const room = roomAt(site, scrubber.x, scrubber.y);
  room.gas.oxygen -= 12; room.gas.co2 += 12; refreshAtmosphere(site);
  const beforeOxygen = roomOxygenPressure(room), beforeHeat = room.heat;
  assert.ok(beforeOxygen < .195);
  scrubber.machine.input = packet(.5, 420);
  startRecording(state, { maxBytes: 32000000 });
  updateAtmosphere(state);
  assert.deepEqual(scrubber.machine.input, {});
  assert.deepEqual(site.atmosphere.injected, mix(.5));
  assert.ok(site.atmosphere.vented.co2 > 0 && roomOxygenPressure(room) > beforeOxygen);
  close(roomPressure(room), 100); close(site.thermal.gasLoaded, parcelHeat(.5, 420));
  close(room.heat - beforeHeat, site.thermal.gasLoaded - site.thermal.gasVented);
  const event = exportRecording(state).trim().split('\n').map(JSON.parse).find(r => r.event?.id === 'atmosphere.supplied').event;
  assert.deepEqual(event.gas, mix(.5)); close(event.heat, parcelHeat(.5, 420));
});
