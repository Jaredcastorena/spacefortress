import test from 'node:test';
import assert from 'node:assert/strict';
import { add, addCounts, extract, quantity, reserve, spill } from '../src/inventory.js';
import { GAS_REFERENCE_KELVIN, parcelHeat } from '../src/gas-thermal.js';
import { packagedAir, packagedAirHeat, packagedAirStatus, validPackagedAir } from '../src/packaged-water.js';

test('dry mix uses its gas heat capacity and keeps zero-energy stock distinct from reference stock', () => {
  assert.deepEqual(packagedAir(0), {});
  assert.equal(packagedAirStatus({}), null);
  const reference = parcelHeat(3, GAS_REFERENCE_KELVIN);
  assert.deepEqual(packagedAir(3, reference), { air: 3 });
  assert.deepEqual(packagedAirStatus({ air: 3 }), { total: 3, heat: reference, kelvin: GAS_REFERENCE_KELVIN });
  assert.deepEqual(packagedAirStatus(packagedAir(1.25, 25)), { total: 1.25, heat: 25, kelvin: 100 });
  assert.deepEqual(packagedAirStatus(packagedAir(2, 0)), { total: 2, heat: 0, kelvin: 0 });
  assert.deepEqual(packagedAir(Number.MIN_VALUE, 0), { air: Number.MIN_VALUE, _airHeat: 0 });
  assert.equal(parcelHeat(-Number.MIN_VALUE, GAS_REFERENCE_KELVIN), -parcelHeat(Number.MIN_VALUE, GAS_REFERENCE_KELVIN));
  assert.equal(packagedAirStatus(packagedAir(Number.MIN_VALUE)).kelvin, GAS_REFERENCE_KELVIN);
  assert.equal(packagedAirStatus(packagedAir(Number.MIN_VALUE, Number.MIN_VALUE)).kelvin, 5);
});

test('partial pickup, mixing, and emptying carry the source energy independently of the request', () => {
  const stock = { air: 2, _airHeat: 160, ice: 3, _iceHeat: 600, water: 1, _waterHeat: 260, ore: 2 };
  const initial = { ...stock };
  const cargo = extract(stock, { air: .5, ice: 1, water: .5, ore: 1, _airHeat: 0 });
  assert.deepEqual(cargo, { air: .5, _airHeat: 40, ice: 1, _iceHeat: 200, water: .5, _waterHeat: 130, ore: 1 });
  assert.deepEqual(stock, { air: 1.5, _airHeat: 120, ice: 2, _iceHeat: 400, water: .5, _waterHeat: 130, ore: 1 });
  assert.equal(quantity(cargo), 3);
  assert.deepEqual(addCounts({}, cargo), { air: .5, ice: 1, water: .5, ore: 1 });
  assert.deepEqual(add(stock, cargo), initial);
  assert.deepEqual(extract(stock, { air: 2 }), { air: 2, _airHeat: 160 });
  assert.equal(Object.hasOwn(stock, '_airHeat'), false);
  const depot = add(packagedAir(1, 0), { air: 1 });
  assert.deepEqual(packagedAirStatus(depot), { total: 2, heat: parcelHeat(1, GAS_REFERENCE_KELVIN), kelvin: GAS_REFERENCE_KELVIN / 2 });
  for (const moved of [Number.MIN_VALUE, 2 ** -40, 1 - 2 ** -40]) {
    const source = packagedAir(1, 64), shipment = extract(source, { air: moved });
    assert.deepEqual(shipment, packagedAir(moved, 64 * moved));
    assert.equal(packagedAirHeat(source) + packagedAirHeat(shipment), 64);
  }
});

test('invalid gas heat and unrepresentable temperatures fail before moving any resources', () => {
  const stock = { water: 2, _waterHeat: 500, ice: 2, _iceHeat: 400, air: 1, _airHeat: 35 };
  const initial = { ...stock };
  for (const bad of [{ _airHeat: 0 }, { air: 0, _airHeat: 0 }, { air: 1, _airHeat: null },
    { air: -1 }, { air: Infinity }, { air: 1, _airHeat: NaN }, { air: 1, _airHeat: -1 },
    { air: 1, _airHeat: Number.MAX_VALUE }, { air: Number.MAX_VALUE }]) {
    assert.equal(validPackagedAir(bad), false);
    assert.throws(() => add(stock, { water: 1, ice: 1, ...bad }), /Invalid packaged air/);
    assert.deepEqual(stock, initial);
  }
  const huge = { ...initial, ...packagedAir(10, Number.MAX_VALUE) };
  assert.throws(() => add(huge, { water: 1, ...packagedAir(10, Number.MAX_VALUE) }), /Invalid packaged air/);
  assert.equal(huge.water, initial.water);
  assert.equal(huge.air, 10);
  const broken = { ...initial, _airHeat: -1 };
  assert.equal(extract(broken, { water: 1, ice: 1, air: .5 }), null);
  assert.deepEqual(broken, { ...initial, _airHeat: -1 });
});

test('multi-depot reservations retain individual parcel heat through cancellation and spill', () => {
  const tiles = [packagedAir(1, 80), packagedAir(2, 60)].map((stock, x) => ({ building: 'stockpile', stock, x, y: 0, z: 0 }));
  const state = { sites: { surface: { tiles } } };
  assert.equal(reserve(state, { air: 2, ice: 1 }), null);
  assert.deepEqual(tiles.map(t => t.stock), [packagedAir(1, 80), packagedAir(2, 60)]);
  const shipments = reserve(state, { air: 2.5 });
  assert.deepEqual(shipments.map(s => s.items), [packagedAir(1, 80), packagedAir(1.5, 45)]);
  assert.equal(state.resources.air, .5);
  assert.equal(Object.hasOwn(state.resources, '_airHeat'), false);
  assert.deepEqual(tiles[1].stock, packagedAir(.5, 15));
  const tile = {};
  for (const { items } of shipments) spill(tile, items);
  assert.deepEqual(tile.drop, packagedAir(2.5, 125));
});
