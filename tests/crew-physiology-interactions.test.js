import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, step, serialize, deserialize } from '../src/simulation.js';
import { refreshPower } from '../src/power.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

// Identical, finite starter stores and one tick per branch. Only the target's
// saved native/legacy profile differs; neither branch receives extra supplies.
function boundary(index, need, value) {
  const s = createGame(1158), c = s.crew[index];
  for (const person of s.crew) {
    for (const labor of Object.keys(person.labors)) person.labors[labor] = false;
    person.life.policy = 'work';
    person.hunger = person.hydration = person.energy = 90;
    person.oxygen = 100;
  }
  Object.assign(c, { x: 8, y: 10, z: 0, [need]: value });
  for (const site of Object.values(s.sites)) {
    for (const tile of site.tiles) if (tile.machine) tile.machine.enabled = false;
    refreshPower(s, site);
  }
  const text = serialize(s);
  assert.equal(serialize(deserialize(text)), text);
  const native = deserialize(text), legacy = deserialize(text);
  legacy.crew[index].needsProfile = 'legacy';
  assert.equal(serialize(deserialize(serialize(legacy))), serialize(legacy));
  return { native, legacy, index };
}

function runOnce(s) {
  const before = s.tick;
  startRecording(s, { maxRecords: 2000, maxBytes: 16_000_000 });
  step(s);
  assert.equal(s.tick, before + 1);
  assert.equal(serialize(deserialize(serialize(s))), serialize(s));
  return exportRecording(s).trim().split('\n').map(JSON.parse)
    .filter(row => row.kind === 'event').map(row => row.event);
}

test('higher native water need triggers one earlier paid drink than the retained profile', () => {
  const { native, legacy, index } = boundary(5, 'hydration', 35.045);
  assert.equal(native.crew[index].speciesId, 'amphibian');
  const initialWater = at(native.sites.surface, 8, 10).stock.water;
  const events = runOnce(native), olderEvents = runOnce(legacy);
  const drinks = rows => rows.filter(event => event.id === 'crew.water.consumed' && event.actor === native.crew[index].id);
  assert.equal(drinks(events).length, 1); assert.equal(drinks(olderEvents).length, 0);
  assert.equal(drinks(events)[0].amount, .25);
  near(native.crew[index].hydration, 35.045 - .055 + .25 * 200);
  near(legacy.crew[index].hydration, 35.045 - .04);
  near(at(native.sites.surface, 8, 10).stock.water, initialWater - .25);
  near(at(legacy.sites.surface, 8, 10).stock.water, initialWater);
});

test('higher native food need opens one earlier finite ration than the retained profile', () => {
  const { native, legacy, index } = boundary(4, 'hunger', 35.055);
  assert.equal(native.crew[index].speciesId, 'moth');
  const initialFood = at(native.sites.surface, 8, 10).stock.food;
  runOnce(native); runOnce(legacy);
  near(native.crew[index].hunger, 35.055 - .065);
  near(legacy.crew[index].hunger, 35.055 - .05);
  assert.equal(native.crew[index].intent.type, 'meal');
  assert.equal(native.crew[index].intent.servings, 8);
  assert.equal(native.crew[index].intent.openedFood.food, 1);
  assert.notEqual(legacy.crew[index].intent?.type, 'meal');
  near(at(native.sites.surface, 8, 10).stock.food, initialFood - 1);
  near(at(legacy.sites.surface, 8, 10).stock.food, initialFood);
});
