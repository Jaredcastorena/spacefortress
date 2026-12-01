import test from 'node:test';
import assert from 'node:assert/strict';
import { tileAt } from '../src/spatial.js';
import { add, extract, initializeStorage } from '../src/inventory.js';
import { packagedWaterHeat } from '../src/packaged-water.js';
import { initializeLiquids, flowLiquids, pumpLiquids, releaseWater, validateLiquids } from '../src/liquids.js';
import { initializePlumbing, newWaterPipe, operatePlumbing, removePlumbing, validatePlumbing } from '../src/plumbing.js';
import { loadWater, storedWaterHeat, waterPhase, MELTING_KELVIN, WATER_LATENT_HEAT } from '../src/water-thermal.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

function fixture() {
  const site = { id: 'surface', size: 7, tiles: [], atmosphere: {tick: 0},
    thermal: {waterInitial: 0, waterLoaded: 0, waterRemoved: 0} };
  for (let y = 0; y < site.size; y++) for (let x = 0; x < site.size; x++) {
    const edge = x === 0 || y === 0 || x === site.size - 1 || y === site.size - 1;
    site.tiles.push({x, y, z: 0, terrain: edge ? 'rock' : 'floor', hp: 100, powered: true, building: null});
  }
  const s = {tick: 0, crew: [], jobs: [], sites: {surface: site}};
  initializeLiquids(s);
  initializePlumbing(s);
  const tile = (x, y) => tileAt(site, {x, y, z: 0});
  function install(y, building) {
    const t = tile(3, y);
    t.building = building;
    initializeStorage(t);
    if (t.waterDevice) t.waterDevice.direction = 'n';
    return t;
  }
  function balance() {
    validateLiquids(s);
    validatePlumbing(s);
    close(storedWaterHeat(site), site.thermal.waterLoaded - site.thermal.waterRemoved);
  }
  return {s, site, tile, install, balance};
}

test('warm floor water returns through bilge recovery, inventory intake, machine supply and a tank drain', () => {
  const {s, site, tile, install, balance} = fixture();
  const bilge = install(5, 'bilgePump');
  install(4, 'waterIntake');
  const pipe = tile(3, 3).waterPipe = newWaterPipe();
  const outlet = install(2, 'waterOutlet');
  const tank = install(1, 'waterTank');
  loadWater(site, bilge, 0.5, {floor: true}, 180);
  site.liquids.released += 0.5;

  pumpLiquids(s);
  close(bilge.liquid, 0);
  close(packagedWaterHeat(bilge.machine.output), 180);
  close(site.thermal.waterRemoved, 180);
  balance();

  outlet.waterDevice.enabled = false;
  operatePlumbing(s);
  assert.deepEqual(bilge.machine.output, {});
  close(pipe.water, 0.5);
  close(pipe.heat, 180);
  balance();

  outlet.waterDevice.enabled = true;
  operatePlumbing(s);
  close(pipe.heat, 0);
  close(tank.machine.input.water, 0.5);
  close(packagedWaterHeat(tank.machine.input), 180);
  close(site.thermal.waterRemoved, 360);
  balance();

  tank.tank.drain = true;
  flowLiquids(s);
  assert.deepEqual(tank.machine.input, {});
  close(storedWaterHeat(site), 180);
  close(site.tiles.reduce((sum, t) => sum + t.liquid, 0), 0.5);
  close(site.thermal.waterLoaded, 540);
  balance();
});

for (const [name, energy, ice] of [
  ['absolute-zero ice', 0, 1],
  ['partly frozen water', MELTING_KELVIN - 0.75 * WATER_LATENT_HEAT, 0.75]
]) test(`dismantling and repouring ${name} preserves condensed mass, energy and phase`, () => {
  const {s, site, tile, install, balance} = fixture();
  const reservoir = install(5, 'waterReservoir');
  const drop = tile(2, 5);
  const tank = install(3, 'waterTank');
  install(2, 'waterIntake');
  const pipe = tile(3, 1).waterPipe = newWaterPipe();
  loadWater(site, reservoir.waterStore, 1, undefined, energy);
  site.plumbing.loaded++;

  removePlumbing(s, site, reservoir, drop);
  reservoir.building = null;
  assert.equal(drop.drop.water, 1);
  close(packagedWaterHeat(drop.drop), energy);
  close(site.thermal.waterRemoved, energy);
  add(tank.machine.input, extract(drop.drop, {water: 1}));
  assert.deepEqual(drop.drop, {});
  balance();

  operatePlumbing(s);
  close(pipe.water, 0.5);
  close(pipe.heat, energy / 2);
  close(waterPhase(pipe).ice, ice / 2);
  close(packagedWaterHeat(tank.machine.input), energy / 2);
  close(releaseWater(s, site, tank, 0.5, 'damaged_tank'), 0.5);
  close(tank.liquidHeat, energy / 2);
  close(waterPhase(tank, {floor: true}).ice, ice / 2);
  assert.deepEqual(tank.machine.input, {});
  balance();
});
