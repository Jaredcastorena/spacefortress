import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, step, serialize } from '../src/simulation.js';
import { CREW_SPECIES, CREW_SPECIES_IDS, speciesIdForIndex, initializePhysiology, physiologyStatus, crewAnatomy } from '../src/crew-physiology.js';
import { HYDRATION, hydrationStatus, decayHydration, drinkFromTile } from '../src/hydration.js';
import { workReadiness } from '../src/crew.js';
import { injure } from '../src/medicine.js';
import { extract, syncResources } from '../src/inventory.js';
import { openMeal } from '../src/meals.js';
import { packagedWaterHeat } from '../src/packaged-water.js';
import { ANATOMIES } from '../src/sprites.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`);
function quiet(seed = 1150) {
  const s = createGame(seed);
  for (const c of s.crew) {
    for (const labor of Object.keys(c.labors)) c.labors[labor] = false;
    c.life.policy = 'work'; c.hunger = c.hydration = c.energy = 90; c.oxygen = 100;
  }
  for (const tile of s.sites.surface.tiles) if (tile.machine) tile.machine.enabled = false;
  return s;
}

test('the seven immutable species retain original artwork and declared food water tradeoffs', () => {
  assert.deepEqual(CREW_SPECIES_IDS, ANATOMIES);
  assert.equal(Object.isFrozen(CREW_SPECIES_IDS), true);
  assert.equal(Object.isFrozen(CREW_SPECIES), true);
  const expected = [['Crestkin', .05, .04], ['Kettari', .06, .03], ['Lenskin', .055, .035], ['Frondkin', .04, .05], ['Dustwing', .065, .025], ['Reedkin', .035, .055], ['Coilkin', .045, .045]];
  for (const [index, id] of CREW_SPECIES_IDS.entries()) {
    const d = CREW_SPECIES[id];
    assert.equal(Object.isFrozen(d), true);
    assert.deepEqual([d.name, d.hungerPerTick, d.hydrationPerTick], expected[index]);
    assert.equal(d.id, id); assert.equal(d.anatomy, id);
    near(d.hungerPerTick + d.hydrationPerTick, .09);
  }
  assert.equal(new Set(expected.map(row => row[1])).size, 7);
  near(Object.values(CREW_SPECIES).reduce((sum, d) => sum + d.hungerPerTick, 0), .35);
  near(Object.values(CREW_SPECIES).reduce((sum, d) => sum + d.hydrationPerTick, 0), .28);
});

test('new founders have native identity without changing their original body order', () => {
  const s = createGame(1151);
  assert.deepEqual(s.crew.map(c => c.speciesId), ANATOMIES);
  assert.ok(s.crew.every(c => c.needsProfile === 'native' && c.hydration === 90));
  assert.deepEqual(s.crew.map(crewAnatomy), ANATOMIES);
  near(s.crew.reduce((sum, c) => sum + physiologyStatus(c).rates.hungerPerTick, 0), .35);
  near(s.crew.reduce((sum, c) => sum + physiologyStatus(c).rates.hydrationPerTick, 0), .28);
  assert.equal(speciesIdForIndex(63), 'crest');
});

test('physiology initialization changes only identity and the requested profile', () => {
  const c = { id: 'crew-9', hunger: 42, hydration: 37, oxygen: 28, carry: { food: 1 }, medical: { servings: 8 }, species: undefined };
  const prior = structuredClone(c);
  initializePhysiology(c, 9, { legacy: true });
  assert.equal(c.speciesId, 'cyclops'); assert.equal(c.needsProfile, 'legacy');
  const { speciesId, needsProfile, ...rest } = c;
  assert.deepEqual(rest, prior);
  assert.deepEqual(physiologyStatus(c).rates, { hungerPerTick: .05, hydrationPerTick: .04 });
});

test('status and anatomy are pure and follow persistent identity independent of roster index role and color', () => {
  const s = quiet(), original = serialize(s), rng = s.rng;
  const expected = new Map(s.crew.map(c => [c.id, physiologyStatus(c)]));
  for (const c of [...s.crew].reverse()) {
    assert.deepEqual(physiologyStatus(c), expected.get(c.id));
    assert.equal(crewAnatomy({ ...c, id: 'crew-63', role: 'Changed', color: '#000000' }), c.speciesId);
  }
  const mutable = physiologyStatus(s.crew[0]); mutable.rates.hungerPerTick = 999;
  assert.equal(physiologyStatus(s.crew[0]).rates.hungerPerTick, .05);
  assert.equal(serialize(s), original); assert.equal(s.rng, rng);
});

test('noncanonical render records retain the previous ID based artwork fallback', () => {
  for (let index = 0; index < 14; index++) assert.equal(crewAnatomy({ id: `crew-${index}` }), ANATOMIES[index % 7]);
  assert.equal(crewAnatomy({ id: 'crew-5', speciesId: 'unknown' }), 'amphibian');
  assert.equal(crewAnatomy({ id: 'crew-5', speciesId: 'moth' }), 'moth');
});

test('one native local tick consumes each species declared food and water need rates', () => {
  const s = quiet(), before = s.crew.map(c => ({ hunger: c.hunger, hydration: c.hydration, energy: c.energy, rates: physiologyStatus(c).rates }));
  step(s);
  for (const [i, c] of s.crew.entries()) {
    near(c.hunger, before[i].hunger - before[i].rates.hungerPerTick);
    near(c.hydration, before[i].hydration - before[i].rates.hydrationPerTick);
    near(c.energy, before[i].energy - .03);
    assert.equal(hydrationStatus(c).rates.decay, before[i].rates.hydrationPerTick);
  }
});

test('legacy profiles retain uniform prior rates for every persistent species', () => {
  const s = quiet(); for (const c of s.crew) c.needsProfile = 'legacy';
  step(s);
  for (const c of s.crew) {
    near(c.hunger, 89.95); near(c.hydration, 89.96);
    assert.deepEqual(physiologyStatus(c).rates, { hungerPerTick: .05, hydrationPerTick: .04 });
    assert.equal(hydrationStatus(c).rates.decay, .04);
  }
});

test('native rates leave the rest of a well supplied one tick world identical to legacy rates', () => {
  const native = quiet(1152), legacy = structuredClone(native);
  for (const c of legacy.crew) c.needsProfile = 'legacy';
  step(native); step(legacy);
  const project = s => {
    const copy = structuredClone(s);
    for (const c of copy.crew) { delete c.needsProfile; delete c.hunger; delete c.hydration; }
    return serialize(copy);
  };
  assert.equal(project(native), project(legacy));
});

test('deceased crew pause both need drains and transit pauses hydration for every species', () => {
  const s = quiet(), dead = s.crew[0]; injure(s, dead, 100, 'fixture');
  const before = { hunger: dead.hunger, hydration: dead.hydration }; step(s);
  assert.deepEqual({ hunger: dead.hunger, hydration: dead.hydration }, before);
  for (const speciesId of CREW_SPECIES_IDS) {
    const c = { id: 'crew-0', speciesId, needsProfile: 'native', site: 'transit', health: 100, hydration: 90 };
    decayHydration(s, c); assert.equal(c.hydration, 90);
  }
});

test('living hydration rates do not depend on local site or floor and clamp at zero', () => {
  const s = quiet();
  for (const [site, z] of [['surface', 0], ['surface', 1], ['wreck', 0], ['solar', 2]]) {
    const c = { id: 'crew-0', speciesId: 'amphibian', needsProfile: 'native', site, x: 1, y: 1, z, health: 100, hydration: 90 };
    decayHydration(s, c); near(c.hydration, 89.945);
    c.hydration = .01; decayHydration(s, c); assert.equal(c.hydration, 0);
  }
});

test('species tradeoffs preserve the same finite water portion conversion and packet heat', () => {
  const s = quiet(), site = s.sites.surface, store = at(site, 8, 10), c = s.crew[0];
  Object.assign(c, { x: 8, y: 10, z: 0 });
  for (const speciesId of CREW_SPECIES_IDS) {
    Object.assign(c, { speciesId, hydration: 20 });
    const amount = store.stock.water, heat = packagedWaterHeat(store.stock), hunger = c.hunger;
    const result = drinkFromTile(s, c, site, store);
    assert.equal(result.amount, .25); assert.equal(c.hydration, 70); assert.equal(c.hunger, hunger);
    near(store.stock.water, amount - .25); near(result.heat, heat * .25 / amount);
    near(packagedWaterHeat(store.stock), heat - result.heat);
  }
  assert.equal(HYDRATION.portion, .25); assert.equal(HYDRATION.perWater, 200);
});

test('all native species eat the same paid eighth ration and create the same digestion waste', () => {
  const s = quiet(), store = at(s.sites.surface, 8, 10), publicFood = store.stock.food;
  const before = s.crew.map(c => c.sanitation.waste);
  for (const c of s.crew) {
    c.hunger = 60; c.intent = { type: 'meal', target: null, servings: 8 };
    const paid = extract(store.stock, { food: 1 }); assert.ok(paid); openMeal(s, c, c.intent, paid);
  }
  syncResources(s); step(s);
  assert.equal(store.stock.food, publicFood - 7);
  for (const [i, c] of s.crew.entries()) {
    assert.equal(c.intent.servings, 7); near(c.intent.openedFood.food, .875);
    near(c.hunger, 70 - physiologyStatus(c).rates.hungerPerTick);
    near(c.sanitation.waste, before[i] + 1 / 16);
  }
});

test('species profiles keep existing ordinary work readiness boundaries', () => {
  const s = quiet(), c = s.crew[0];
  for (const speciesId of CREW_SPECIES_IDS) {
    Object.assign(c, { speciesId, hunger: 35, hydration: 35, energy: 25 });
    assert.equal(workReadiness(c).available, true);
    c.hydration = 34.999; assert.ok(workReadiness(c).blockers.includes('thirsty'));
    c.hydration = 35; c.hunger = 34.999; assert.ok(workReadiness(c).blockers.includes('hungry'));
  }
});
