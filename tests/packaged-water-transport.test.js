import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, step } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { dockAt, haulSalvage, validateShuttle } from '../src/expedition.js';
import { validateFreightState } from '../src/freight-persistence.js';
import { dockImports } from '../src/outposts.js';
import { spillStorage } from '../src/industry.js';
import { completeWatering } from '../src/flora.js';
import { CULTIVATION } from '../src/flora-data.js';
import { packagedWaterHeat } from '../src/packaged-water.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`);
const act = (s, action, args) => {
  const result = executeAction(s, action, args, 'test');
  assert.ok(result.ok, result.message);
  return result;
};

test('freight carries and stages a split parcel, then refunds each surviving owner at its actual heat', () => {
  const s = createGame(), site = s.sites.surface;
  const depot = at(site, 8, 10), berth = at(site, 16, 11);
  depot.stock._waterHeat = depot.stock.water * 80;
  for (const t of site.tiles) if (t.machine && t.building !== 'scrubber')
    act(s, 'production.enable', { site: site.id, x: t.x, y: t.y, enabled: false });
  const id = act(s, 'freight.load', { items: { water: 8 } }).job;
  const job = s.jobs.find(j => j.id === id);
  validateFreightState(s);
  assert.deepEqual(job.cost, { water: 8 });
  assert.deepEqual(job.sources.map(source => source.items), [{ water: 8, _waterHeat: 640 }]);

  let sawCarry = false;
  for (let i = 0; i < 80 && job.materials.water !== 6; i++) {
    step(s);
    const carrier = s.crew.find(c => c.delivery?.job === id && c.carry);
    if (carrier) {
      sawCarry = true;
      close(packagedWaterHeat(carrier.carry), 80 * carrier.carry.water);
    }
    close(job.sources.reduce((heat, source) => heat + packagedWaterHeat(source.items), 0) +
      packagedWaterHeat(carrier?.carry) + packagedWaterHeat(job.materials), 640);
  }
  assert.ok(sawCarry);
  assert.deepEqual(job.materials, { water: 6, _waterHeat: 480 });
  validateFreightState(s);
  const previousStock = depot.stock.water;
  act(s, 'job.cancel', { job: id });
  close(depot.stock.water, previousStock + 2);
  close(packagedWaterHeat(depot.stock), 80 * depot.stock.water);
  close(packagedWaterHeat(berth.drop), 480);
  assert.equal(executeAction(s, 'job.cancel', { job: id }, 'test').ok, false);
  close(packagedWaterHeat(berth.drop), 480);
});

test('remote unloading mixes held water with dock imports and salvage holds its separate energy', () => {
  const s = createGame(), site = s.sites.wreck, dock = dockAt(site), crew = s.crew[0];
  Object.assign(crew, { site: site.id, x: dock.x, y: dock.y, z: 0 });
  s.mission = { site: site.id, phase: 'working', crew: [crew.id], returnCrew: [crew.id],
    remaining: 0, fit: 'standard', capacity: 18, legacyCapacity: false, cargo: {} };
  s.shuttle.freight = { water: 2, _waterHeat: 0 };
  dock.imports = { water: 1, _waterHeat: 900 };
  validateShuttle(s);
  const id = act(s, 'freight.unload', { site: site.id }).job;
  const job = s.jobs.find(j => j.id === id);
  assert.deepEqual(job.cost, { water: 2 });
  assert.deepEqual(job.sources.map(source => source.items), [{ water: 2, _waterHeat: 0 }]);
  for (let i = 0; i < 60 && s.jobs.includes(job); i++) step(s);
  assert.equal(s.jobs.includes(job), false);
  assert.deepEqual(s.shuttle.freight, {});
  assert.deepEqual(dockImports(dock), { water: 3, _waterHeat: 900 });

  Object.assign(crew, { x: dock.x, y: dock.y, carry: null, delivery: null, intent: null });
  dock.drop = { water: 2, _waterHeat: 380 };
  s.shuttle.accepted = ['water'];
  assert.ok(haulSalvage(s, crew, site));
  assert.deepEqual(crew.carry, { water: 2, _waterHeat: 380 });
  assert.ok(haulSalvage(s, crew, site));
  assert.deepEqual(s.mission.cargo, { water: 2, _waterHeat: 380 });
  assert.deepEqual(dockImports(dock), { water: 3, _waterHeat: 900 });
});

test('dismantling input, output and batch buffers conserves their combined parcel heat once', () => {
  const tile = { machine: { input: { water: 2, _waterHeat: 0 },
    output: { water: 1, _waterHeat: 450 }, batch: { water: 1 } }, drop: { water: 1, _waterHeat: 350 } };
  spillStorage(tile);
  assert.equal(tile.drop.water, 5);
  close(packagedWaterHeat(tile.drop), 800 + packagedWaterHeat({ water: 1 }));
  const saved = structuredClone(tile.drop);
  spillStorage(tile);
  assert.deepEqual(tile.drop, saved);
});

test('a saturated plant bed returns the unused fraction with its original specific energy', () => {
  const s = createGame(), site = s.sites.surface;
  const tile = site.tiles.find(t => t.terrain === 'ground' && !t.building && !t.flora && !t.drop);
  const species = 'fungalcap', patch = { origin: 'cultivated', generation: 'job-101',
    biomass: 20, harvests: 0, moisture: CULTIVATION.moistureCapacity - 0.125 };
  tile.flora = { [species]: patch };
  const job = { kind: 'waterPlant', id: 'job-102', x: tile.x, y: tile.y, z: 0, site: site.id,
    building: null, plantSpecies: species, plantGeneration: patch.generation, cost: { water: 0.5 },
    work: CULTIVATION.waterWork, materials: { water: 0.5, _waterHeat: 200 } };
  assert.deepEqual(completeWatering(s, s.crew[0], job), { ok: true, transferred: 0.125, returned: 0.375 });
  assert.deepEqual(tile.drop, { water: 0.375, _waterHeat: 150 });
});
