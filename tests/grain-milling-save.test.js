import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { DEFAULT_MILLING, FOOD_LIFETIME } from '../src/food-data.js';
import { createGame, deserialize, serialize, step, at } from '../src/simulation.js';
import { initializeStorage, extract, syncResources, add } from '../src/inventory.js';
import { typedFood, foodLots } from '../src/food-lots.js';
import { cookMeal } from '../src/meals.js';
import { validateProduction } from '../src/production.js';
import { initializeMaintenance } from '../src/maintenance.js';
import { refreshPower } from '../src/power.js';
import { validateOriginalGrainMilling } from '../src/grain-milling-persistence.js';

const file = suffix => readFileSync(new URL(`./fixtures/grain-milling-schema118.${suffix}`, import.meta.url));
const raw118 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const roundTrip = s => { const text = serialize(s), copy = deserialize(text); assert.equal(serialize(copy), text); return copy; };
const mill = s => at(s.sites.surface, 13, 10);
function grain() { const value = typedFood('siltgrain', 1, 120); add(value, typedFood('siltgrain', 1, 600)); return value; }
function flour() { const value = typedFood('siltflour', 1, 120); add(value, typedFood('siltflour', 1, 600)); return value; }
function current(phase = 'empty') {
  const s = createGame(74219, { regionSchema: 2 }), t = mill(s);
  // Prepared current machine-state fixture, not a claim of native construction
  // or crop growth: relabel two finite original food units as test grain lots.
  t.building = 'grainMill'; delete t.machine; initializeStorage(t); initializeMaintenance(t);
  const m = t.machine; m.recipeId = DEFAULT_MILLING; m.enabled = false;
  for (const crew of s.crew) crew.labors.hauling = false;
  if (phase !== 'empty') { assert.ok(extract(at(s.sites.surface, 8, 10).stock, { food: 2 })); }
  if (phase === 'input') m.input = grain();
  if (phase === 'paid') { m.batch = grain(); m.batchRecipeId = DEFAULT_MILLING; m.progress = 4; }
  if (phase === 'output') { m.output = flour(); m.completed = 1; }
  syncResources(s); refreshPower(s, s.sites.surface); return s;
}
const reject = (base, change) => { roundTrip(base); const s = structuredClone(base); change(s); const text = serialize(s); assert.throws(() => deserialize(text)); assert.equal(serialize(s), text); };
const oldReject = change => { const s = JSON.parse(raw118); change(s); const text = JSON.stringify(s); assert.throws(() => validateOriginalGrainMilling(s), /grain milling/i); assert.throws(() => deserialize(text), /grain milling/i); assert.equal(JSON.stringify(s), text); };
const rule = () => ({ preparation: 'any', kinds: ['siltflour'], recipes: ['flour_flatbread', 'curd_pastry'], minQuality: 1, maxQuality: 4, minFreshness: 0 });
function prepared(s, recipe = 'grain_flatbread') {
  const ingredients = recipe === 'flour_flatbread' ? flour() : grain();
  return cookMeal(s, s.crew[0], { id: `job-${s.nextId++}`, site: 'surface', x: 13, y: 10, z: 0 }, ingredients, recipe);
}

test('grain milling genuine118 preserves paid crop and cooking intent plus exact two-tick continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw118), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '3a3ef42999f563be41419913e6348186ef292d7d5adfb2f6237b3569c5afb631');
  const old = JSON.parse(raw118), s = deserialize(raw118); assert.equal(old.version, 118); assert.equal(old.tick, 13); assert.equal(s.version, VERSION);
  assert.deepEqual(at(s.sites.surface, 7, 9).machine.batch, { water: 1, fertilizer: .25 });
  assert.equal(at(s.sites.surface, 7, 9).machine.batchRecipeId, 'siltgrain');
  assert.equal(at(s.sites.surface, 9, 9).machine.order.mode, 'batches');
  old.version = VERSION; assert.equal(serialize(s), serialize(old)); roundTrip(s);
  step(s, provenance.continuation.ticks); assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  const future = JSON.parse(serialize(s)); future.version = 118; assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('grain milling old schemas reject mill building and selected committed destination and meal recipe references', () => {
  for (const value of ['grainMill']) for (const owner of [s => s.sites.surface.tiles[0], s => s.jobs[0] ||= {}, s => s.extra = {}]) oldReject(s => { owner(s).building = value; });
  for (const recipe of ['mill_siltgrain', 'flour_flatbread', 'curd_pastry']) for (const key of ['recipe', 'recipeId', 'batchRecipeId']) oldReject(s => { s.extra = { [key]: recipe }; });
  for (const version of [40, 117, 118]) {
    const s = { version, extra: { recipeId: 'mill_siltgrain' } }; assert.throws(() => validateOriginalGrainMilling(s), /grain milling/i);
  }
});

test('grain milling old schemas reject flour lots ingredient claims meal composition and filter selections', () => {
  for (const extra of [
    { input: { food: 1, _food: [{ amount: 1, age: 7, kind: 'siltflour' }] } },
    { intent: { foodKinds: { siltflour: 1 } } }, { foodKind: 'siltflour' }, { outputKind: 'siltflour' },
    { meal: { ingredients: { siltflour: 2 } } },
    { storage: { foodFilter: rule() } }, { kinds: ['siltflour'] }, { recipes: ['curd_pastry'] },
  ]) oldReject(s => { s.extra = extra; });
  const escaped = raw118.replace('"version":118', '"version":118,"extra":{"recipe\\u0049d":"mill_siltgrain"}');
  assert.throws(() => deserialize(escaped), /grain milling/i);
});

test('grain milling legacy guards reject inherited hidden aliases symbols and accessors without getter reads', () => {
  let reads = 0;
  for (const change of [
    s => { s.extra = { recipe_id: 'mill_siltgrain' }; },
    s => { s.extra = { food_kinds: { silt_flour: 1 } }; },
    s => { s.extra = { [Symbol('recipeId')]: 'flour_flatbread' }; },
    s => { s.extra = Object.create({ building: 'grainMill' }); },
    s => { s.extra = { kinds: Object.assign(Object.create(['siltflour']), []) }; },
    s => Object.defineProperty(s, 'building', { value: 'grainMill', enumerable: false }),
    s => Object.defineProperty(s, 'recipeId', { get() { reads++; return 'mill_siltgrain'; } }),
    s => Object.defineProperty(s, 'foodKinds', { enumerable: true, get() { reads++; return {}; } }),
    s => { const kinds = {}; Object.defineProperty(kinds, 'siltflour', { get() { reads++; return 1; } }); s.extra = { foodKinds: kinds }; },
    s => { const kinds = []; Object.defineProperty(kinds, '0', { enumerable: true, get() { reads++; return 'siltflour'; } }); s.extra = { kinds }; },
  ]) { const s = { version: 118 }; change(s); assert.throws(() => validateOriginalGrainMilling(s), /grain milling/i); }
  assert.equal(reads, 0);
});

test('grain milling gate leaves prose and every previous semantic food or recipe value unchanged', () => {
  const s = { version: 118, name: 'grainMill', notes: ['siltflour', 'mill_siltgrain', 'flour_flatbread', 'curd_pastry'], log: [{ text: 'Build a grainMill and mill_siltgrain for siltflour or curd_pastry.' }], extra: { recipeId: 'grain_flatbread', batchRecipeId: 'fungal_stew', building: 'galley', foodKinds: { siltgrain: 2 }, ingredients: { curd: 1 }, kinds: ['siltgrain'], recipes: ['basic_ration'] } };
  const before = JSON.stringify(s); validateOriginalGrainMilling(s); assert.equal(JSON.stringify(s), before);
  const current = { version: 119, building: 'grainMill', recipeId: 'mill_siltgrain', foodKinds: { siltflour: 2 } };
  const bytes = JSON.stringify(current); validateOriginalGrainMilling(current); assert.equal(JSON.stringify(current), bytes);
});

for (const phase of ['empty', 'input', 'paid', 'output']) test(`grain milling current ${phase} state preserves exact lots ages ownership and next-tick continuation`, () => {
  const s = current(phase), copy = roundTrip(s), before = serialize(s);
  validateProduction(s); assert.equal(serialize(s), before); step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  if (phase !== 'empty') {
    const slot = { input: 'input', paid: 'batch', output: 'output' }[phase];
    assert.deepEqual(foodLots(mill(s).machine[slot]).map(lot => [lot.amount, lot.age, lot.kind]), [[1, 601, phase === 'output' ? 'siltflour' : 'siltgrain'], [1, 121, phase === 'output' ? 'siltflour' : 'siltgrain']]);
  }
});

test('grain milling current stock intent and output filter selections retain exact flour identity', () => {
  const s = current('output'); mill(s).machine.order = { mode: 'stock', limit: 4, remaining: 0, priority: 3 };
  at(s.sites.surface, 8, 10).storage.foodFilter = rule(); roundTrip(s);
  assert.deepEqual(at(roundTrip(s).sites.surface, 8, 10).storage.foodFilter, rule());
});

test('grain milling current selected and committed identities cannot borrow crop or meal recipes', () => {
  for (const recipe of ['siltgrain', 'basic_ration', 'flour_flatbread', 'unknown']) {
    reject(current(), s => { mill(s).machine.recipeId = recipe; });
    reject(current('paid'), s => { mill(s).machine.batchRecipeId = recipe; });
  }
  reject(current('paid'), s => { delete mill(s).machine.batchRecipeId; });
  reject(current(), s => { mill(s).machine.batchRecipeId = DEFAULT_MILLING; });
});

test('grain milling current input batch and output reject wrong raw kinds prepared lots and incorrect batch amounts', () => {
  for (const slot of ['input', 'batch']) {
    const base = current(slot === 'input' ? 'input' : 'paid');
    for (const input of [typedFood('fungalcap', 2, 120), typedFood('siltflour', 2, 120)]) reject(base, s => { mill(s).machine[slot] = input; });
    reject(base, s => { mill(s).machine[slot] = prepared(s); });
  }
  reject(current('input'), s => { mill(s).machine.input = typedFood('siltgrain', 5, 120); });
  for (const amount of [1, 3]) reject(current('paid'), s => { mill(s).machine.batch = typedFood('siltgrain', amount, 120); });
  reject(current('output'), s => { mill(s).machine.output = grain(); });
  reject(current('output'), s => { mill(s).machine.output = prepared(s, 'flour_flatbread'); });
  for (const age of [-1, FOOD_LIFETIME + 1, '120']) reject(current('output'), s => { mill(s).machine.output._food[0].age = age; });
});

test('grain milling new flour meals preserve selected and committed recipe metadata through ordinary galley saves', () => {
  for (const recipe of ['flour_flatbread', 'curd_pastry']) {
    const s = current(), t = mill(s); t.building = 'galley'; delete t.machine; initializeStorage(t); initializeMaintenance(t);
    t.machine.enabled = false; t.machine.recipeId = recipe; refreshPower(s, s.sites.surface);
    const input = recipe === 'flour_flatbread' ? flour() : typedFood('siltflour', 1, 120);
    if (recipe === 'curd_pastry') add(input, typedFood('curd', 1, 90));
    const paid = extract(at(s.sites.surface, 8, 10).stock, { food: 2, water: .25 }); assert.ok(paid);
    delete paid.food; delete paid._food; add(input, paid); syncResources(s); t.machine.input = input; roundTrip(s);
    t.machine.input = {}; t.machine.batch = input; t.machine.batchRecipeId = recipe; t.machine.progress = 1; roundTrip(s);
    t.machine.recipeId = 'basic_ration'; roundTrip(s); assert.equal(t.machine.batchRecipeId, recipe);
  }
});
