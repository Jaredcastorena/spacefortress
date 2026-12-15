import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, step } from '../src/simulation.js';
import { setPileHold } from '../src/storage.js';
import { updateFood } from '../src/spoilage.js';
import { FOOD_LIFETIME } from '../src/food-lots.js';
import { updateRooms, fillRoom, refreshAtmosphere } from '../src/atmosphere.js';
import { roomHeatCapacity } from '../src/gas-thermal.js';
import { positionOf } from '../src/spatial.js';
import { currentOutpost } from './helpers/current-outpost.js';

test('pile holds stop future meals while opened meals and held-food decay remain physical', () => {
  const s = createGame(), site = s.sites.surface, source = at(site, 8, 10), c = s.crew[0];
  for (const tile of site.tiles) { if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; tile.drop = null; if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} }); }
  for (const member of s.crew) { for (const labor of Object.keys(member.labors)) member.labors[labor] = false; member.hunger = member.energy = member.oxygen = 100; member.life.policy = 'work'; }
  Object.assign(c, positionOf(source), { hunger: 15, carry: null, delivery: null, job: null, intent: { type: 'meal', target: null, servings: 0, foodAge: 0 } }); source.drop = { food: 3 };
  setPileHold(s, 'surface', 8, 10, 'food', true); step(s); assert.equal(source.drop.food, 3); assert.equal(c.intent?.servings || 0, 0);
  setPileHold(s, 'surface', 8, 10, 'food', false); step(s); assert.equal(c.intent.servings, 8); assert.equal(source.drop.food, 2);
  setPileHold(s, 'surface', 8, 10, 'food', true); step(s); assert.equal(c.intent.servings, 7); assert.equal(source.drop.food, 2);
  source.drop._food = [{ amount: 2, age: FOOD_LIFETIME - .001 }]; updateFood(s, () => []); assert.equal(source.drop.food, undefined); assert.equal(source.drop.waste, 2); assert.deepEqual(source.pileHolds, ['food']);
});
test('remote safety recovery respects held loose food and recognizes released supplies', () => {
  for (const held of [false, true]) {
    const s = currentOutpost(), site = s.sites.wreck;
    for (const tile of site.tiles) {
      Object.assign(tile, { terrain: 'deck', building: null, hp: 100, drop: null, cable: null });
      for (const key of ['stock', 'storage', 'machine', 'imports', 'deposit']) delete tile[key];
    }
    for (let y = 6; y <= 10; y++) for (let x = 6; x <= 10; x++) { const tile = at(site, x, y); tile.terrain = 'floor'; if ([6, 10].includes(x) || [6, 10].includes(y)) tile.building = 'wall'; }
    Object.assign(at(site, 8, 10), { building: 'door', doorMode: 'auto', doorUntil: 0 }); Object.assign(at(site, 4, 11), { building: 'dock', imports: {} });
    const source = at(site, 7, 7); source.drop = { food: 4 }; setPileHold(s, 'wreck', 7, 7, 'food', held);
    updateRooms(site); const room = site.rooms.find(value => value.cells.includes('7,7')); fillRoom(room); room.heat = (20 + 273.15) * roomHeatCapacity(room); refreshAtmosphere(site);
    for (const c of s.crew) { for (const labor of Object.keys(c.labors)) c.labors[labor] = false; c.hunger = c.energy = c.oxygen = 100; c.life.policy = 'work'; if (s.mission.crew.includes(c.id)) Object.assign(c, positionOf(source), { job: null, intent: null, carry: null, delivery: null }); }
    for (const current of Object.values(s.sites)) for (const tile of current.tiles) if (tile.machine) tile.machine.enabled = false;
    s.crew.find(c => c.id === s.mission.crew[0]).hunger = 20; step(s); assert.equal(s.mission.phase, held ? 'boarding' : 'working'); if (held) assert.equal(source.drop.food, 4);
  }
});
