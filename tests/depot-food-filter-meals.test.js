import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { DEFAULT_DEPOT_FOOD_FILTER } from '../src/food-filter-rules.js';
import { hasSelectiveFoodClaim, availableInventory } from '../src/inventory-reservations.js';
import { foodLots } from '../src/food-lots.js';

// Synthetic competing intents isolate personal consumption from native cooking.
function fixture(filtered) {
  const s = createGame(74219, { regionSchema: 2 }), source = at(s.sites.surface, 8, 10), destination = at(s.sites.surface, 12, 9);
  source.stock = { food: 7, _food: [{ amount: 2, age: 1800 }] };
  destination.building = 'stockpile'; destination.hp = 100; destination.stock = {};
  destination.storage = structuredClone(source.storage); destination.storage.priority = source.storage.priority + 1;
  if (filtered) destination.storage.foodFilter = { ...DEFAULT_DEPOT_FOOD_FILTER, preparation: 'raw' };
  const eater = s.crew[0], hauler = s.crew[1];
  Object.assign(eater, { x: 8, y: 10, z: 0, hunger: 15, intent: { type: 'meal', servings: 0 } });
  Object.assign(hauler, { x: 12, y: 8, z: 0, intent: { type: 'haul', target: { x: 8, y: 10, z: 0 }, source: 'stock', items: { food: 2 }, destination: { kind: 'stock', target: { x: 12, y: 9, z: 0 } } } });
  return { s, source, eater, hauler };
}

test('personal meal pickup cannot cross a selectively reserved oldest portion', () => {
  const { s, source, eater, hauler } = fixture(true);
  assert.equal(hasSelectiveFoodClaim(s, 'surface', source, 'stock', eater), true);
  assert.equal(availableInventory(s, 'surface', source, 'stock', 'food', eater), 0);
  assert.equal(executeAction(s, 'simulation.step', { ticks: 1 }, 'test').ok, true);
  assert.equal(eater.intent?.openedFood, undefined);
  assert.equal(eater.intent?.servings || 0, 0);
  assert.equal(source.stock.food + (hauler.carry?.food || 0), 7);
  assert.equal(foodLots(source.stock).filter(lot => lot.age >= 1800).reduce((n, lot) => n + lot.amount, 0) + foodLots(hauler.carry).filter(lot => lot.age >= 1800).reduce((n, lot) => n + lot.amount, 0), 2);
});

test('ordinary fungible food claims retain the pre97 personal meal behavior', () => {
  const { s, source, eater } = fixture(false);
  assert.equal(hasSelectiveFoodClaim(s, 'surface', source, 'stock', eater), false);
  assert.equal(executeAction(s, 'simulation.step', { ticks: 1 }, 'test').ok, true);
  assert.equal(eater.intent?.openedFood?.food, 1);
  assert.equal(eater.intent?.servings, 8);
});
