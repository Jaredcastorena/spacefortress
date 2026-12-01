import test from 'node:test';
import assert from 'node:assert/strict';
import { add, addCounts, extract, quantity, reserve, spill, take } from '../src/inventory.js';
import { packagedWater, packagedWaterHeat, packagedWaterStatus, validPackagedWater } from '../src/packaged-water.js';
import { MELTING_KELVIN, parcelHeat, WATER_LATENT_HEAT } from '../src/water-thermal.js';

test('reference-temperature stock is compact and zero-energy stock stays explicit', () => {
  assert.deepEqual(packagedWater(0), {});
  assert.deepEqual(packagedWater(3, parcelHeat(3)), { water: 3 });
  assert.equal(packagedWaterHeat({ water: 3 }), parcelHeat(3));
  assert.equal(packagedWaterStatus(null), null);
  assert.equal(packagedWaterStatus({ water: 0 }), null);
  const frozen = packagedWater(2, 0);
  assert.deepEqual(packagedWaterStatus(frozen), { total: 2, liquid: 0, ice: 2, kelvin: 0, phase: 'solid', heat: 0 });
  const contents = extract(frozen, { water: 2 });
  assert.deepEqual(contents, { water: 2, _waterHeat: 0 });
  assert.deepEqual(frozen, {});
});

test('mixing and splitting carries a proportional share of condensed mass and heat', () => {
  const depot = { water: 2, ore: 1 };
  const supplied = packagedWater(2, 2 * (MELTING_KELVIN - WATER_LATENT_HEAT - 20));
  const heat = packagedWaterHeat(depot) + packagedWaterHeat(supplied);
  add(depot, supplied);
  assert.equal(packagedWaterStatus(depot).phase, 'mixed');
  const shipment = extract(depot, { water: 1.25 });
  assert.equal(shipment._waterHeat, heat * 1.25 / 4);
  assert.equal(depot._waterHeat + shipment._waterHeat, heat);
  assert.equal(depot.water + shipment.water, 4);
  assert.equal(quantity(shipment), 1.25);
  assert.deepEqual(addCounts({}, shipment), { water: 1.25 });
  assert.equal(packagedWaterHeat(add(depot, shipment)), heat);
  assert.equal(depot.ore, 1);
});

test('near-empty packets retain their fractional mass and corresponding heat', () => {
  const depot = packagedWater(1, 1024), remainder = 2 ** -40;
  const shipment = extract(depot, { water: 1 - remainder });
  assert.deepEqual(depot, packagedWater(remainder, 1024 * remainder));
  assert.equal(depot._waterHeat + shipment._waterHeat, 1024);
  assert.ok(take(depot, { water: remainder }));
  assert.deepEqual(depot, {});
});

test('invalid packets, overflow and mismatched requests leave physical inventories intact', () => {
  const stock = { ore: 2, water: 1, _waterHeat: 40 };
  for (const malformed of [{ _waterHeat: 1 }, { water: 0, _waterHeat: 0 }, { water: 1, _waterHeat: null },
    { water: NaN }, { water: 1, _waterHeat: -1 }, { water: 1, _waterHeat: Infinity }]) {
    assert.equal(validPackagedWater(malformed), false);
    assert.throws(() => add(stock, { ore: 1, ...malformed }), /Invalid packaged water/);
    assert.deepEqual(stock, { ore: 2, water: 1, _waterHeat: 40 });
  }
  const hot = packagedWater(1, Number.MAX_VALUE);
  assert.equal(validPackagedWater({ water: Number.MIN_VALUE, _waterHeat: 10 }), false);
  assert.throws(() => packagedWater(Number.MIN_VALUE, 10), /Invalid packaged water/);
  assert.throws(() => add(hot, { ...hot, ore: 1 }), /Invalid packaged water/);
  assert.deepEqual(hot, { water: 1, _waterHeat: Number.MAX_VALUE });
  assert.throws(() => add(stock, { water: 1, keepsakes: 1 }), /identities/);
  for (const request of [{ water: -1, ore: 1 }, { water: 3, ore: 1 }, { water: 1, keepsakes: 1 }]) {
    assert.equal(extract(stock, request), null);
    assert.deepEqual(stock, { ore: 2, water: 1, _waterHeat: 40 });
  }
  const corrupt = { ore: 1, water: 1, _waterHeat: -1 };
  assert.equal(extract(corrupt, { ore: 1, water: 1 }), null);
  assert.equal(corrupt.ore, 1);
});

test('reserved shipments preserve source heat while the spendable resource mirror counts quantities', () => {
  const tiles = [packagedWater(1, 0), { water: 2 }].map((stock, x) => ({ building: 'stockpile', stock, x, y: 0, z: 0 }));
  const state = { sites: { surface: { tiles } } };
  const sources = reserve(state, { water: 2 });
  assert.deepEqual(sources.map(source => source.items), [{ water: 1, _waterHeat: 0 }, { water: 1 }]);
  assert.equal(state.resources.water, 1);
  assert.equal(Object.hasOwn(state.resources, '_waterHeat'), false);
  const tile = {};
  for (const source of sources) spill(tile, source.items);
  assert.deepEqual(tile.drop, { water: 2, _waterHeat: parcelHeat(1) });
});

test('a rejected second source preserves the first depot and its spendable mirror', () => {
  const stocks = [packagedWater(1, 5), { water: 1, _waterHeat: -1 }];
  const tiles = stocks.map((stock, x) => ({ stock, building: 'stockpile', x, y: 0 }));
  const state = { sites: { surface: { tiles } }, resources: { water: 2 } };
  assert.equal(reserve(state, { water: 2 }), null);
  assert.deepEqual(stocks, [{ water: 1, _waterHeat: 5 }, { water: 1, _waterHeat: -1 }]);
  assert.deepEqual(state.resources, { water: 2 });
});

test('two fractional depot parcels can fill an exact order without discarding heat', () => {
  const tiles = [packagedWater(0.03, 7), packagedWater(0.02, 3)].map((stock, x) => ({
    building: 'stockpile', x, y: 0, z: 0, stock
  }));
  const state = { sites: {surface: {tiles}} };
  assert.equal(reserve(state, {water: 0.0500000001}), null);
  const sources = reserve(state, {water: 0.05});
  assert.equal(sources.reduce((sum, source) => sum + source.items.water, 0), 0.05);
  assert.equal(sources.reduce((sum, source) => sum + packagedWaterHeat(source.items), 0), 10);
  assert.deepEqual(tiles.map(tile => tile.stock), [{}, {}]);
});
