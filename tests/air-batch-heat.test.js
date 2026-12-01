import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, deserialize, serialize, setLabor, step } from '../src/simulation.js';
import { initializeStorage, syncResources } from '../src/inventory.js';
import { setMachineEnabled } from '../src/industry.js';
import { operateMachine } from '../src/production.js';
import { workRate } from '../src/crew.js';
import { refreshPower } from '../src/power.js';
import { refreshAtmosphere, roomAt } from '../src/atmosphere.js';
import { GAS_REFERENCE_KELVIN, gasLatentHeat, parcelHeat, roomHeatCapacity, roomKelvin } from '../src/gas-thermal.js';
import { packagedAirStatus } from '../src/packaged-water.js';
import { validateThermal } from '../src/thermal.js';
import { exportRecording, observe, roomEntityId, startRecording, tileEntityId } from '../src/telemetry.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`);

for (const kelvin of [263.15, 333.15]) {
  test(`a staffed processor exchanges finite heat with its ${kelvin} K room before sealing the batch`, () => {
    const s = createGame(), site = s.sites.surface, t = at(site, 12, 10);
    for (const other of site.tiles) if (other.machine && other.building !== 'scrubber')
      setMachineEnabled(s, site.id, other.x, other.y, false);
    for (const crew of s.crew) setLabor(s, crew.id, 'hauling', false);
    t.building = 'atmosphere';
    t.cable = {hp: 100, enabled: true};
    initializeStorage(t);
    t.machine.input = {water: 1};
    refreshPower(s, site);
    for (let i = 0; !t.machine.batch.water && i < 100; i++) step(s);
    assert.equal(t.machine.batch.water, 1);
    const j = s.jobs.find(job => job.kind === 'operate' && job.x === t.x && job.y === t.y);
    const c = s.crew.find(crew => crew.id === j.worker);
    for (let i = 0; t.machine.progress + workRate(c, 'production') < 25 && i < 100; i++) step(s);
    assert.equal(t.machine.completed, 0);
    const room = roomAt(site, t.x, t.y, t.z), gas = structuredClone(room.gas);
    const initial = roomHeatCapacity(room) * kelvin + gasLatentHeat(room.gas);
    site.thermal[initial >= room.heat ? 'added' : 'removed'] += Math.abs(initial - room.heat);
    room.heat = initial;
    refreshAtmosphere(site);
    startRecording(s);
    operateMachine(s, c, j, site);
    assert.equal(t.machine.completed, 1);
    assert.deepEqual(room.gas, gas);
    const packet = packagedAirStatus(t.machine.output), referenceHeat = parcelHeat(10, GAS_REFERENCE_KELVIN);
    assert.equal(packet.total, 10);
    near(packet.kelvin, roomKelvin(room));
    assert.ok(packet.kelvin > Math.min(kelvin, GAS_REFERENCE_KELVIN) && packet.kelvin < Math.max(kelvin, GAS_REFERENCE_KELVIN));
    const exchange = packet.heat - referenceHeat;
    near(initial - room.heat, exchange);
    near(site.thermal.packagingIn, Math.max(0, -exchange));
    near(site.thermal.packagingOut, Math.max(0, exchange));
    validateThermal(s);
    const event = exportRecording(s).trim().split('\n').map(JSON.parse).find(r => r.event?.id === 'production.air.packaged').event;
    assert.equal(event.room, roomEntityId(site.id, room));
    near(event.roomExchange, exchange);
    syncResources(s);
    const restored = deserialize(serialize(s)), id = tileEntityId(site.id, t.x, t.y, t.z);
    assert.deepEqual(observe(restored).entities[id].packagedAir['machine.output'], packet);
  });
}
