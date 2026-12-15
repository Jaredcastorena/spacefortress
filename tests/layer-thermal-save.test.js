import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { validateLayerThermal } from '../src/layer-thermal-save.js';
import { LATTICES } from '../src/mineral-laws.js';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { advanceThermalCycle, startThermalCycle } from '../src/thermal-cycle.js';

function sample(id, first, ...readings) {
  let history = startThermalCycle(first);
  for (const t of readings) history = advanceThermalCycle(LATTICES[id], history, t);
  return { temperature: readings.at(-1) ?? first, history };
}
function slab() {
  return { z: 1, terrain: 'floor', building: 'door', hp: 100,
    materials: { floor: 'alloy', structure: 'composite' },
    layerThermal: { floor: sample('alloy', 0, 40, 20) } };
}
function validate(tile) {
  validateLayerThermal({ sites: { home: { tiles: [] }, remote: { tiles: [tile] } }, jobs: [] }, VERSION);
}

test('an unfinished ramp and a cooled failed slab survive a complete save and resume', () => {
  const s = createGame(74219, { regionSchema: 2 });
  const floors = s.sites.surface.tiles.filter(t => t.terrain === 'floor');
  const samples = [
    sample('alloy', 0, 40, 20),
    sample('alloy', 0, ...Array.from({ length: 13 }, (_, i) => i % 2 ? 0 : 58), -15),
  ];
  assert.equal(samples[1].history.reason, 'fatigue');
  assert.equal(samples[1].history.last, 58);
  for (const [i, value] of samples.entries()) {
    const tile = floors[i];
    tile.materials = { ...tile.materials, floor: 'alloy' };
    tile.layerThermal = { ...tile.layerThermal, floor: value };
  }
  const bytes = serialize(s), copy = deserialize(bytes);
  assert.ok(serialize(copy) === bytes);
  const restored = copy.sites.surface.tiles.filter(t => t.terrain === 'floor');
  const next = restored.map(t => t.layerThermal?.floor?.history);
  assert.deepEqual(advanceThermalCycle(LATTICES.alloy, next[0], -10), sample('alloy', 0, 40, 20, -10).history);
  assert.deepEqual(advanceThermalCycle(LATTICES.alloy, next[1], 10), samples[1].history);
  floors[0].layerThermal.floor.history.reason = 'shock';
  assert.throws(() => deserialize(serialize(s)), /layer thermal failure/);
});

test('failure is checked against each installed lattice and only a failed structure requires zero HP', () => {
  const tile = slab();
  tile.layerThermal.floor = sample('alloy', 0, 72, 10);
  tile.layerThermal.structure = sample('composite', 0, 72);
  validate(tile);
  tile.layerThermal.structure = sample('composite', 0, 78, 12);
  for (const building of ['door', 'wall']) {
    tile.building = building;
    tile.hp = 1;
    assert.throws(() => validate(tile), /layer thermal failure/);
    tile.hp = 0;
    validate(tile);
  }
  tile.layerThermal.floor.history.reason = 'fatigue';
  assert.throws(() => validate(tile), /layer thermal failure/);
});

test('histories must belong to real, explicitly bonded layers with exact fields', () => {
  validate(slab());
  for (const change of [
    t => { delete t.materials; }, t => { delete t.materials.floor; },
    t => { t.materials.floor = '__proto__'; }, t => { t.materials.floor = ['alloy']; },
    t => { t.terrain = 'ground'; }, t => { t.building = 'battery'; t.layerThermal.structure = sample('composite', 0); },
    t => { t.layerThermal = {}; }, t => { t.layerThermal = null; }, t => { t.layerThermal = []; },
    t => { t.layerThermal.extra = {}; }, t => { t.layerThermal.floor = null; },
    t => { t.layerThermal.floor.extra = 1; }, t => { delete t.layerThermal.floor.history; },
    t => { t.layerThermal.floor.history.extra = null; }, t => { delete t.layerThermal.floor.history.reason; },
  ]) {
    const tile = slab();
    change(tile);
    assert.throws(() => validate(tile), /layer thermal/, String(change));
  }
});

test('temperature, committed wear, reversals and the active failure latch agree', () => {
  const cold = slab();
  cold.layerThermal.floor = sample('alloy', -273.15);
  validate(cold);
  for (const temperature of [-273.16, '20', NaN, Infinity, 19]) {
    const tile = slab();
    tile.layerThermal.floor.temperature = temperature;
    assert.throws(() => validate(tile), /layer thermal/);
  }
  for (const patch of [
    { start: -274 }, { last: -Infinity }, { start: '40' }, { wear: NaN }, { wear: -1 },
    { legs: -1 }, { legs: 1.5 }, { legs: Number.MAX_SAFE_INTEGER + 1 }, { legs: 0 },
    { start: 20 }, { wear: 3000 }, { legs: 10, wear: 20000, reason: 'fatigue' },
    { reason: false }, { reason: 'shock' }, { reason: 'fatigue' }, { start: 92 },
  ]) {
    const tile = slab();
    Object.assign(tile.layerThermal.floor.history, patch);
    assert.throws(() => validate(tile), /layer thermal/, JSON.stringify(patch));
  }
});

test('older saves keep unsampled layers and reject injected thermal and repair fields before migration', () => {
  const raw = gunzipSync(readFileSync(new URL('./fixtures/extraction-mineral-schema135.json.gz', import.meta.url))).toString();
  const loaded = deserialize(raw);
  assert.equal(loaded.version, VERSION);
  assert.ok(Object.values(loaded.sites).every(site => site.tiles.every(t => !Object.hasOwn(t, 'layerThermal'))));
  const legacy = JSON.parse(raw);
  legacy.sites.surface.tiles[0].layerThermal = null;
  assert.throws(() => deserialize(JSON.stringify(legacy)), /Legacy save contains layer thermal/);
  const prior = JSON.parse(raw);
  prior.version = 136;
  prior.jobs.push({ kind: 'repair', repairLayer: null });
  assert.throws(() => deserialize(JSON.stringify(prior)), /Legacy save contains a layer repair/);
});
