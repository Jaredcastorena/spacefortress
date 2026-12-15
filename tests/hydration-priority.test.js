import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, step, serialize, deserialize } from '../src/simulation.js';
import { injure } from '../src/medicine.js';
import { immobile } from '../src/mobility.js';
import { atCot } from '../src/nursing.js';
import { drinkingGoals, isDrinkableWater } from '../src/hydration.js';
import { openMeal } from '../src/meals.js';
import { extract, syncResources } from '../src/inventory.js';
import { refreshPower } from '../src/power.js';
import { positionOf, sameCell } from '../src/spatial.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const sha256 = text => createHash('sha256').update(text).digest('hex');
const remainingMeal = c => ({
  food: (c.intent?.openedFood?.food || 0) + (c.medical.openedFood?.food || 0),
  servings: (c.intent?.type === 'meal' ? c.intent.servings : 0) + c.medical.servings,
});

function fixture(kind) {
  const s = createGame(kind === 'cot' ? 1146 : 1147), site = s.sites.surface;
  const patient = s.crew[0], store = at(site, 8, 10);
  for (const c of s.crew) {
    for (const labor of Object.keys(c.labors)) c.labors[labor] = false;
    c.life.policy = 'work'; c.hunger = c.energy = c.oxygen = 100;
  }
  for (const tile of site.tiles) if (tile.machine) tile.machine.enabled = false;
  Object.assign(patient, { x: 10, y: 9, z: 0, hydration: 5, hunger: 60 });
  injure(s, patient, kind === 'cot' ? 1 : 65, 'fixture');
  if (kind === 'cot') {
    at(site, 10, 9).building = 'medicalCot';
    patient.medical.bed = positionOf(patient);
  }
  patient.medical.retryAt = patient.medical.feedRetryAt = patient.medical.hydrateRetryAt = s.tick + 120;
  const foodBefore = store.stock.food, ration = extract(store.stock, { food: 1 });
  assert.ok(ration, 'The opened ration must come from finite public food');
  patient.intent = { type: 'meal', target: null, servings: 8 };
  openMeal(s, patient, patient.intent, ration);
  assert.equal(store.stock.food, foodBefore - 1);
  syncResources(s); refreshPower(s, site);
  const saved = serialize(s), restored = deserialize(saved);
  assert.equal(sha256(serialize(restored)), sha256(saved), 'The baseline input must be a canonical current save');
  return { s: restored, patient: restored.crew[0], store: at(restored.sites.surface, 8, 10), inputSHA: sha256(saved) };
}

for (const [kind, name] of [
  ['cot', 'mobile cot patient finishes a paid meal portion before personal drinking'],
  ['immobile', 'immobile patient finishes a paid meal portion before personal drinking'],
]) test(name, t => {
  const { s, patient, store, inputSHA } = fixture(kind), before = positionOf(patient);
  assert.equal(immobile(patient), kind === 'immobile');
  assert.equal(atCot(s, patient), kind === 'cot');
  assert.equal(sameCell(patient, store), false);
  assert.equal(isDrinkableWater(store.stock), true, 'Usable public water must exist away from the patient');
  if (kind === 'cot') assert.ok(drinkingGoals(s, patient, s.sites.surface).some(goal => sameCell(goal, store)), 'The mobile patient must have a route to public water');
  assert.deepEqual(remainingMeal(patient), { food: 1, servings: 8 });
  const waterBefore = store.stock.water, foodBefore = store.stock.food, tickBefore = s.tick, input = serialize(s);
  startRecording(s, { maxRecords: 2000, maxBytes: 16_000_000 });
  step(s);
  const events = exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event && row.event.entity === patient.id ? [row.event] : []);
  const actual = {
    position: positionOf(patient), personalDrinking: patient.intent?.type === 'drink',
    meal: remainingMeal(patient), mealPortions: events.filter(event => event.id === 'meal.portion.eaten').length,
    publicWater: store.stock.water, publicFood: store.stock.food,
  };
  const trace = { kind, inputSHA, tickBefore, tickAfter: s.tick, before, actual, events };
  t.diagnostic(JSON.stringify({ ...trace, traceSHA: sha256(JSON.stringify(trace)) }));
  assert.deepEqual(actual, {
    position: before, personalDrinking: false, meal: { food: .875, servings: 7 }, mealPortions: 1,
    publicWater: waterBefore, publicFood: foodBefore,
  }, 'Dependent care must retain the patient and consume one paid portion without acquiring public water or food');
  const output = serialize(s);
  assert.equal(serialize(deserialize(output)), output, 'The repaired one-tick state must remain a canonical save');
  const replay = deserialize(input); step(replay);
  assert.equal(serialize(replay), output, 'Optional recording must not change the one-tick result');
});
