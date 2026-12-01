import test from 'node:test';
import assert from 'node:assert/strict';
import { add, addCounts, extract, quantity, reserve, spill } from '../src/inventory.js';
import { packagedIce, packagedIceHeat, packagedIceStatus, packagedWater, packagedWaterHeat, validPackagedIce } from '../src/packaged-water.js';
import { MELTING_KELVIN, WATER_LATENT_HEAT } from '../src/water-thermal.js';

test('ordinary ice is compact, solid at the melting point, and can retain partial melt heat', () => {
  const cold = MELTING_KELVIN - WATER_LATENT_HEAT;
  assert.deepEqual(packagedIce(0), {});
  assert.deepEqual(packagedIce(2, 2 * cold), { ice: 2 });
  assert.equal(packagedIceStatus(null), null);
  assert.equal(packagedIceStatus({ ice: 0 }), null);
  assert.deepEqual(packagedIceStatus({ ice: 2 }), { total: 2, ice: 2, liquid: 0, phase: 'solid', kelvin: MELTING_KELVIN, heat: 2 * cold });
  assert.equal(packagedIceStatus(packagedIce(1, 0)).kelvin, 0);
  const mixed = packagedIceStatus(packagedIce(2, 2 * cold + WATER_LATENT_HEAT));
  assert.equal(mixed.kelvin, MELTING_KELVIN);
  assert.equal(mixed.ice, 1);
  assert.equal(mixed.liquid, 1);
  assert.equal(mixed.phase, 'mixed');
  assert.equal(packagedIceStatus(packagedIce(1, MELTING_KELVIN)).phase, 'liquid');
  assert.ok(Number.isFinite(packagedIceStatus(packagedIce(Number.MIN_VALUE)).kelvin));
});

test('both resources split and recombine independently using physical source heat', () => {
  const stock = { ore: 3, ...packagedWater(4, 1024), ...packagedIce(2, 420) };
  const starting = { ...stock };
  const shipment = extract(stock, { water: 1, ice: 1.5, ore: 1, _waterHeat: 10, _iceHeat: 0 });
  assert.deepEqual(shipment, { water: 1, _waterHeat: 256, ice: 1.5, _iceHeat: 315, ore: 1 });
  assert.deepEqual(stock, { water: 3, _waterHeat: 768, ice: 0.5, _iceHeat: 105, ore: 2 });
  assert.equal(quantity(shipment), 3.5);
  assert.deepEqual(addCounts({}, shipment), { water: 1, ice: 1.5, ore: 1 });
  add(stock, shipment);
  assert.deepEqual(stock, starting);
  assert.deepEqual(extract(stock, { water: 4, ice: 2 }), { water: 4, _waterHeat: 1024, ice: 2, _iceHeat: 420 });
  assert.deepEqual(stock, { ore: 3 });
});

test('near-empty fractional ice retains its mass and energy in either side of a split', () => {
  for (const moved of [2 ** -40, 1 - 2 ** -40, Number.MIN_VALUE]) {
    const depot = packagedIce(1, 128), remainder = 1 - moved;
    const shipment = extract(depot, { ice: moved });
    assert.deepEqual(shipment, packagedIce(moved, 128 * moved));
    assert.deepEqual(depot, packagedIce(remainder, 128 * remainder));
    assert.equal(packagedIceHeat(shipment) + packagedIceHeat(depot), 128);
  }
});

test('merges preserve the reference and fully thawed endpoints through fractional deliveries', () => {
  const depot = {};
  for (let i = 0; i < 150; i++) add(depot, { ice: 0.1 });
  assert.deepEqual(Object.keys(depot), ['ice']);
  const thawed = {};
  for (let i = 0; i < 150; i++) add(thawed, packagedIce(0.1, 0.1 * MELTING_KELVIN));
  const shipment = extract(thawed, { ice: 2.65 });
  for (const owner of [thawed, shipment]) assert.equal(packagedIceStatus(owner).phase, 'liquid');
  add(thawed, shipment);
  assert.equal(packagedIceHeat(thawed), thawed.ice * MELTING_KELVIN);
  // Explicit ice can also mix back to the untagged solid endpoint.
  const reference = packagedIceHeat({ ice: 1 });
  assert.deepEqual(add(packagedIce(1, reference - 8), packagedIce(1, reference + 8)), { ice: 2 });
});

test('malformed or overflowing second packets cannot partially add or extract the first resource', () => {
  const stock = { water: 1, _waterHeat: 260, ice: 3, _iceHeat: 600, ore: 2 };
  const before = { ...stock };
  for (const invalid of [{ _iceHeat: 1 }, { ice: 0, _iceHeat: 0 }, { ice: 1, _iceHeat: -1 }, { ice: 1, _iceHeat: null },
    { ice: -0.5 }, { ice: Infinity }, { ice: 1, _iceHeat: NaN }, { ice: 1, _iceHeat: Infinity },
    { ice: 1, _iceHeat: MELTING_KELVIN + 1e-6 }, { ice: 1e-20, _iceHeat: 1e-17 }, { ice: Number.MIN_VALUE, _iceHeat: 9 }]) {
    assert.equal(validPackagedIce(invalid), false);
    assert.throws(() => add(stock, { water: 1, ore: 1, ...invalid }), /Invalid packaged ice/);
    assert.deepEqual(stock, before);
  }
  assert.throws(() => packagedIce(1, MELTING_KELVIN + 1), /Invalid packaged ice/);
  const huge = { ...stock, ...packagedIce(1e307, 1e308) };
  const prior = { ...huge };
  assert.throws(() => add(huge, { ...packagedIce(1e307, 1e308), water: 1 }), /Invalid packaged ice/);
  assert.deepEqual(huge, prior);
  for (const cost of [{ water: 1, ice: -1 }, { ice: 3, water: 2 }, { ice: 1, water: 1, keepsakes: 1 }]) {
    assert.equal(extract(stock, cost), null);
    assert.deepEqual(stock, before);
  }
  const corrupt = { ...stock, _iceHeat: -1 };
  assert.equal(extract(corrupt, { water: 1, ice: 2, ore: 1 }), null);
  assert.deepEqual(corrupt, { ...before, _iceHeat: -1 });
});

test('mixed depot reservations and refunds keep heat on shipments and counts in the mirror', () => {
  const tiles = [
    { ...packagedIce(2, 300), ...packagedWater(1, 120) },
    { ...packagedIce(1, 250), ...packagedWater(1, 280) },
  ].map((stock, x) => ({ building: 'stockpile', stock, x, y: 0, z: 0 }));
  const state = { sites: { surface: { tiles } } };
  const shipments = reserve(state, { water: 1.5, ice: 2.5 });
  const tile = {};
  for (const { items } of shipments) spill(tile, items);
  assert.equal(packagedWaterHeat(tile.drop), 260);
  assert.equal(packagedIceHeat(tile.drop), 425);
  assert.equal(tile.drop.water, 1.5);
  assert.equal(tile.drop.ice, 2.5);
  assert.equal(state.resources.water, 0.5);
  assert.equal(state.resources.ice, 0.5);
  assert.equal(Object.hasOwn(state.resources, '_waterHeat'), false);
  assert.equal(Object.hasOwn(state.resources, '_iceHeat'), false);
  assert.deepEqual(tiles.map(tile => tile.stock), [{}, { water: 0.5, _waterHeat: 140, ice: 0.5, _iceHeat: 125 }]);
});
