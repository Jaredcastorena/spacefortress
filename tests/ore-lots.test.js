import test from 'node:test';
import assert from 'node:assert/strict';
import { add, addCounts, extract, quantity, reserve, spill, take } from '../src/inventory.js';
import { validOreLots, assayedOre, oreLots, oreProfile } from '../src/ore-lots.js';
import { MINERALS } from '../src/mineral-laws.js';

test('pooled ore keeps compact legacy storage and neutral refining work', () => {
  assert.equal(oreProfile(null), null);
  assert.deepEqual(oreLots({ ore: 0 }), {});
  const stock = add({ ore: .25 }, { ore: .75 });
  assert.deepEqual(stock, { ore: 1 });
  assert.deepEqual(oreProfile(stock), { amount: 1, composition: { pooled: 1 }, hardness: 1, work: 20, efficiency: 1 });
  for (const [id, { hardness }] of Object.entries(MINERALS)) {
    const work = 20 + 2 * (hardness - 1);
    assert.deepEqual(oreProfile(assayedOre(id, 2)), { amount: 2, composition: { [id]: 2 }, hardness, work, efficiency: 20 / work });
  }
  for (const id of ['pooled', '__proto__', 'constructor', undefined]) assert.throws(() => assayedOre(id, 1), /assay/);
  for (const mass of [0, -1, Infinity, NaN, '1']) assert.throws(() => assayedOre('starfall', mass), /assay/);
});

test('physical inventory blends by mass in mineral order, while counts and mirrors omit assay data', () => {
  const stock = { ore: 1 }, shipment = assayedOre('starfall', 2);
  add(stock, shipment);
  add(stock, assayedOre('miststone', 1));
  const composition = { miststone: 1, starfall: 2, pooled: 1 };
  assert.deepEqual(stock._ore, composition);
  assert.deepEqual(Object.keys(stock._ore), Object.keys(composition));
  const expected = (MINERALS.miststone.hardness + MINERALS.starfall.hardness * 2 + 1) / 4;
  const profile = oreProfile(stock);
  assert.equal(profile.hardness, expected);
  assert.equal(profile.efficiency, 20 / (20 + 2 * (expected - 1)));
  profile.composition.starfall = 0;
  shipment._ore.starfall = 0;
  assert.deepEqual(stock._ore, composition);
  assert.equal(quantity(stock), 4);
  assert.deepEqual(addCounts({}, stock), { ore: 4 });
});

test('shallow plans detach both proportional portions and a full carry can empty itself', () => {
  const stock = add(assayedOre('emberite', 3), { ore: 1 });
  Object.freeze(stock._ore);
  const plan = { ...stock }, cargo = extract(plan, { ore: .5 });
  assert.deepEqual(cargo, { ore: .5, _ore: { emberite: .375, pooled: .125 } });
  assert.deepEqual(plan, { ore: 3.5, _ore: { emberite: 2.625, pooled: .875 } });
  assert.deepEqual(stock, { ore: 4, _ore: { emberite: 3, pooled: 1 } });
  add(plan, cargo);
  const blend = plan._ore, delivery = extract(plan, plan);
  assert.deepEqual(delivery, stock);
  assert.notEqual(delivery._ore, blend);
  assert.deepEqual(plan, {});
});

test('near-empty fractions survive for pooled and assayed stock through the last withdrawal', () => {
  const remainder = 2 ** -40;
  for (const stock of [{ ore: 1 }, add(assayedOre('duskshale', .25), { ore: .75 })]) {
    const before = oreLots(stock), shipment = extract(stock, { ore: 1 - remainder });
    assert.equal(stock.ore, remainder);
    for (const [key, mass] of Object.entries(before)) {
      assert.equal(oreLots(stock)[key], mass * remainder);
      assert.equal(oreLots(shipment)[key] + oreLots(stock)[key], mass);
    }
    assert.ok(take(stock, { ore: remainder }));
    assert.deepEqual(stock, {});
  }
});

test('repeated fractional transfers keep each mineral and maintain valid totals', () => {
  const stock = { ore: .2 }, depot = {};
  for (const id of Object.keys(MINERALS)) add(stock, assayedOre(id, .7));
  const original = oreLots(stock);
  for (let step = 0; step < 100; step++) {
    add(depot, extract(stock, { ore: .021 }));
    assert.ok(validOreLots(stock) && validOreLots(depot));
  }
  add(depot, extract(stock, stock));
  for (const [key, mass] of Object.entries(original)) assert.ok(Math.abs(depot._ore[key] - mass) < 1e-13);
  assert.deepEqual(stock, {});
});

test('malformed grades, metadata-only packets and mixed-resource failures are atomic', () => {
  const fail = () => assert.fail('an ore getter ran');
  const target = { ...assayedOre('starfall', 1), water: 1, _waterHeat: 2 }, initial = structuredClone(target);
  const malformed = [
    { _ore: { starfall: 1 } }, { ore: 0, _ore: { starfall: 1 } },
    { get ore() { fail(); } }, { ore: 1, get _ore() { fail(); } },
    Object.defineProperty({ ore: 1 }, '_ore', { value: { starfall: 1 } }),
    ...[null, [], {}, { pooled: 1 }, { starfall: 0, pooled: 1 }, { starfall: -1 }, { starfall: NaN },
      { starfall: Infinity }, { starfall: .9999 }, { starfall: .5, impostor: .5 }, { pooled: .5, starfall: .5 },
      Object.create({ starfall: 1 }), { starfall: 1, [Symbol()]: 1 }, { get starfall() { fail(); } },
      Object.defineProperty({}, 'starfall', { value: 1 })].map(_ore => ({ ore: 1, _ore })),
  ];
  for (const bad of malformed) {
    assert.equal(validOreLots(bad), false);
    assert.throws(() => add(target, bad), /Invalid ore/);
    assert.equal(extract(bad, { ore: 1 }), null);
    assert.equal(extract(target, bad), null);
    assert.deepEqual(target, initial);
  }
  for (const request of [assayedOre('starfall', 1), { ore: 1, tools: 1 }, { ore: 1, water: 2 }, { ore: -1 }]) {
    assert.equal(extract(target, request), null);
    assert.deepEqual(target, initial);
  }
  const huge = assayedOre('miststone', Number.MAX_VALUE);
  assert.throws(() => add(huge, { ore: Number.MAX_VALUE }), /Invalid ore/);
  assert.deepEqual(huge, assayedOre('miststone', Number.MAX_VALUE));
});

test('depot withdrawals commit together, preserve grades on spill, and reject a corrupt second source', () => {
  const tiles = [assayedOre('starfall', 1), { ore: 2, _ore: { emberite: 1 } }]
    .map((stock, x) => ({ stock, building: 'stockpile', x, y: 0 }));
  const state = { sites: { surface: { tiles } }, resources: { ore: 3 } };
  assert.equal(reserve(state, { ore: 2 }), null);
  assert.deepEqual(tiles[0].stock, assayedOre('starfall', 1));
  assert.deepEqual(state.resources, { ore: 3 });
  tiles[1].stock._ore.pooled = 1;
  assert.equal(reserve(state, assayedOre('starfall', 1)), null);
  const pile = {};
  for (const source of reserve(state, { ore: 2 })) spill(pile, source.items);
  assert.deepEqual(pile.drop, { ore: 2, _ore: { emberite: .5, starfall: 1, pooled: .5 } });
  assert.deepEqual(tiles[1].stock, { ore: 1, _ore: { emberite: .5, pooled: .5 } });
  assert.equal(state.resources.ore, 1);
  assert.ok(!Object.hasOwn(state.resources, '_ore'));
});
