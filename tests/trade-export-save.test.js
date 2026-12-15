import {asLegacyPhysiologyFixture} from './helpers/legacy-physiology-fixture.js';
import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { add, extract, resourceEntries, syncResources, totalResources } from '../src/inventory.js';
import { FOOD_LIFETIME, foodLots } from '../src/food-lots.js';
import { updateFood } from '../src/spoilage.js';
import { crewPathToPosition, passablePosition } from '../src/navigation.js';
import { horizontalNeighbors, positionOf } from '../src/spatial.js';
import { outsideTemperature } from '../src/thermal.js';
import { TRADE, completeTradeJob, tradeStatus, updateTrade } from '../src/trade.js';

const fixture = suffix => readFileSync(new URL(`./fixtures/trade-export-schema88.${suffix}`, import.meta.url));
const raw88 = gunzipSync(fixture('json.gz')).toString();
const provenance = JSON.parse(fixture('provenance.json'));
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'all saved state survives exactly');
const roundTrip = s => { const restored = deserialize(serialize(s)); same(restored, s); return restored; };
const reject = (base, mutate, pattern = /trade/i) => {
  const changed = structuredClone(base); mutate(changed);
  const bytes = JSON.stringify(changed);
  assert.throws(() => deserialize(bytes), pattern);
  assert.equal(JSON.stringify(changed), bytes, 'admission does not repair the corrupt input');
};
const act = (s, action, args = {}) => {
  const result = executeAction(s, action, args);
  assert.equal(result.ok, true, `${action}: ${result.message}`);
  return result;
};
const depot = s => s.sites.surface.tiles.find(tile => tile.building === 'stockpile').stock;
const pad = s => s.sites.surface.tiles.find(tile => tile.building === 'shuttle');
const path = s => (site, from, goals) => crewPathToPosition(s, site, from, goals);
const fixtureTick = (s, tick) => {
  s.tick = tick;
  for (const site of Object.values(s.sites)) {
    site.atmosphere.tick = tick;
    site.thermal.ambient = outsideTemperature(site, tick);
  }
};

// Persistence fixtures use real orders/reservations with staged delivery and
// finished work. Natural hauling, work and elapsed-time gates live separately.
function arrived({legacyPhysiology=false} = {}) {
  const fresh = createGame(74219, { regionSchema: 2 });
  // Declare historical founder rates before this synthetic fixture advances time.
  const s = legacyPhysiology ? asLegacyPhysiologyFixture(fresh) : fresh;
  add(depot(s), { ore: 24 }); syncResources(s);
  act(s, 'trade.contact'); fixtureTick(s, s.trade.visitor.arrivesAt);
  updateTrade(s, () => assert.fail('no pending job to cancel'));
  assert.equal(s.trade.visitor.phase, 'visiting');
  return s;
}
function order(s, offer) {
  const result = act(s, 'trade.order', { offer });
  return s.jobs.find(job => job.id === result.job);
}
function stage(s, job) {
  for (const source of job.sources) {
    const parcel = extract(source.items, Object.fromEntries(resourceEntries(source.items)));
    assert.ok(parcel); add(job.materials, parcel);
  }
  const crew = s.crew.find(c => c.id === job.worker) || s.crew.find(c => !c.job && !c.carry && !c.delivery);
  assert.ok(crew); crew.intent = null; crew.job = job.id; job.worker = crew.id;
  Object.assign(crew, horizontalNeighbors(positionOf(job)).find(p => passablePosition(s.sites.surface, p)));
  job.remaining = 0; syncResources(s);
  return crew;
}
function finish(s, job) {
  const crew = stage(s, job);
  assert.equal(completeTradeJob(s, crew, job), true);
  s.jobs = s.jobs.filter(other => other !== job); crew.job = null; syncResources(s);
  return s.trade.history.at(-1);
}
function foodPayment(s) {
  const stock = depot(s);
  stock.food = 4;
  stock._food = [
    { kind: 'fungalcap', amount: 2, age: 60 },
    { amount: 2, age: 15, meal: { id: `meal-job-${s.nextId++}`, maker: 'crew-0', quality: 2, created: 0,
      recipeId: 'grain_flatbread', ingredients: { siltgrain: 2 } } },
  ];
  syncResources(s);
}

test('genuine schema88 keeps its old visiting cargo, chronicle and original continuation', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256);
  assert.equal(hash(raw88), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'df4497c5ac80b64e7a5ce42de6e6822057d40dcbb854ad431822f88781cb3d2b');
  const old = JSON.parse(raw88), s = deserialize(raw88);
  assert.equal(old.version, 88); assert.equal(old.tick, 30); assert.equal(old.trade.visitor.phase, 'visiting');
  assert.equal(old.chronicle.counts.contact, 1); assert.equal(s.version, VERSION);
  assert.deepEqual(s.trade, old.trade); assert.deepEqual(s.chronicle, old.chronicle);
  assert.equal(Object.hasOwn(s.trade.visitor, 'catalog'), false);
  assert.deepEqual(s.trade.visitor.stock, { components: 6, cells: 2 });
  old.version = VERSION; same(projectPreHydration(s), old); roundTrip(s);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 88;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256);
  roundTrip(s);
});

test('legacy visits retain classic exchange records and only the next contact gains export cargo', () => {
  const s = deserialize(raw88), history = structuredClone(s.chronicle);
  assert.equal(executeAction(s, 'trade.order', { offer: 'export-food' }).ok, false);
  const exchange = finish(s, order(s, 'components'));
  assert.equal(Object.hasOwn(exchange, 'catalog'), false); assert.equal(Object.hasOwn(exchange, 'receipt'), false);
  assert.deepEqual(s.chronicle.entries.slice(0, history.entries.length), history.entries);
  assert.deepEqual(s.trade.visitor.stock, { components: 4, cells: 2 }); roundTrip(s);
  fixtureTick(s, s.trade.visitor.expiresAt); updateTrade(s, () => assert.fail('no pending job'));
  fixtureTick(s, s.trade.cooldownUntil); act(s, 'trade.contact');
  assert.equal(s.trade.visitor.catalog, 2); assert.deepEqual(s.trade.visitor.stock, TRADE.stock);
  assert.deepEqual(s.trade.history[0], exchange);
  step(s, 1); roundTrip(s);
});

test('mixed purchases and exports save exact finite stock, cumulative receipts and reputation prices', () => {
  const s = arrived(); foodPayment(s); add(depot(s), { ice: 4, _iceHeat: 400 }); syncResources(s);
  const before = totalResources(s);
  finish(s, order(s, 'export-food'));
  finish(s, order(s, 'export-ore'));
  const ice = finish(s, order(s, 'export-ice'));
  assert.deepEqual(ice.receipt, { iceHeat: 400 });
  const purchase = finish(s, order(s, 'components'));
  assert.deepEqual(purchase.cost, { alloy: 3 }); assert.deepEqual(purchase.receipt, {});
  assert.deepEqual(s.trade.visitor.stock, { components: 4, cells: 2, alloy: 4 });
  assert.deepEqual(s.trade.visitor.received, { alloy: 3, food: 4, ore: 6, ice: 4 });
  assert.equal(s.trade.reputation, 4);
  const after = totalResources(s);
  assert.equal(after.alloy, before.alloy + 5); assert.equal(after.food, before.food - 4);
  assert.equal(after.ore, before.ore - 6); assert.equal(after.ice, before.ice - 4);
  assert.equal(after.components, before.components + 2);
  assert.deepEqual(s.trade.history.map(entry => entry.catalog), [2, 2, 2, 2]); roundTrip(roundTrip(s));
});

test('reserved and delivered food and ice payments survive saves with their physical metadata', () => {
  for (const offer of ['export-food', 'export-ice']) {
    const s = arrived(); foodPayment(s); add(depot(s), { ice: 4, _iceHeat: 240 }); syncResources(s);
    const job = order(s, offer), reserved = structuredClone(job.sources);
    const loaded = roundTrip(s), other = loaded.jobs.find(j => j.id === job.id);
    assert.deepEqual(other.sources, reserved); stage(s, job); stage(loaded, other); same(s, loaded);
    const delivered = roundTrip(loaded), resumed = delivered.jobs.find(j => j.id === job.id);
    const payment = structuredClone(job.materials);
    const a = finish(s, job), b = finish(delivered, resumed); same(s, delivered);
    assert.deepEqual(a, b);
    assert.deepEqual(a.receipt, offer === 'export-food' ? { foodLots: foodLots(payment) } : { iceHeat: payment._iceHeat });
    assert.equal(Object.hasOwn(a.receipt, '_food'), false); assert.equal(Object.hasOwn(a.receipt, '_iceHeat'), false);
    roundTrip(delivered);
  }
});

test('spoiled delivered provisions persist unpaid and resume only after replacement supply', () => {
  const s = arrived(), job = order(s, 'export-food'); stage(s, job);
  job.materials._food = [{ amount: 4, age: FOOD_LIFETIME - .01 }]; job.remaining = 1;
  delete depot(s).food; delete depot(s)._food;
  updateFood(s, () => null); syncResources(s);
  assert.equal(job.missingFood, 4); assert.equal(job.foodSpoiled, 4); assert.equal(job.materials.food || 0, 0);
  assert.equal(s.trade.history.length, 0); const copy = roundTrip(s), other = copy.jobs.find(j => j.id === job.id);
  add(depot(s), { food: 4 }); add(depot(copy), { food: 4 });
  updateFood(s, path(s)); updateFood(copy, path(copy)); syncResources(s); syncResources(copy);
  assert.equal(job.missingFood, 0); assert.equal(other.missingFood, 0); same(s, copy); roundTrip(copy);
  finish(s, job); finish(copy, other); same(s, copy); assert.equal(copy.trade.history.length, 1); roundTrip(copy);
});

test('catalog admission rejects malformed values and mixed catalog records within a visit', () => {
  const s = arrived(); finish(s, order(s, 'export-ore')); roundTrip(s);
  for (const invalid of [null, false, 0, 3, '2', [], {}, 1.5]) {
    reject(s, x => { x.trade.visitor.catalog = invalid; });
    reject(s, x => { x.trade.history[0].catalog = invalid; });
  }
  reject(s, x => { delete x.trade.visitor.catalog; });
  reject(s, x => { delete x.trade.history[0].catalog; });
  reject(s, x => { x.trade.history[0].catalog = 1; });
  reject(s, x => { x.trade.visitor.catalog = 1; });
});

test('stock and receipts reject invented, missing, extra and payment-refilled merchant quantities', () => {
  const s = arrived(); finish(s, order(s, 'export-ore')); finish(s, order(s, 'components')); roundTrip(s);
  for (const mutate of [
    v => { v.stock.alloy++; }, v => { v.stock.alloy--; }, v => { delete v.stock.alloy; },
    v => { v.stock.food = 0; }, v => { v.stock.components++; }, v => { v.stock.alloy += v.received.alloy; },
    v => { v.received.ore--; }, v => { v.received.ore++; }, v => { delete v.received.food; },
    v => { v.received.cells = 0; }, v => { v.received.alloy = 0; }, v => { v.received.ice = -1; },
  ]) reject(s, x => mutate(x.trade.visitor));
  reject(s, x => { x.trade.history[0].output.alloy = 4; });
  reject(s, x => { x.trade.history[0].cost.ore = 5; });
  reject(s, x => { x.trade.reputation++; });
});

test('ledger admission enforces finite payouts, exchange chronology and the prior reputation price', () => {
  const s = arrived();
  for (let n = 0; n < 4; n++) finish(s, order(s, 'export-ore'));
  assert.equal(s.trade.visitor.stock.alloy, 0); roundTrip(s);
  reject(s, x => {
    const extra = structuredClone(x.trade.history.at(-1));
    extra.id = 'trade-exchange-5'; extra.job = `job-${x.nextId++}`;
    x.trade.history.push(extra); x.trade.reputation++;
    x.trade.visitor.stock.alloy -= 3; x.trade.visitor.received.ore += 6;
  });
  reject(s, x => { x.trade.history[1].tick--; });
  const purchase = finish(s, order(s, 'components'));
  assert.deepEqual(purchase.cost, { alloy: 3 });
  reject(s, x => { x.trade.history.at(-1).cost.alloy = 4; x.trade.visitor.received.alloy = 4; });
  roundTrip(s);
});

test('food receipts are detached typed observations with strict quantities, ages, kinds and meals', () => {
  const s = arrived(); foodPayment(s); const job = order(s, 'export-food'); stage(s, job);
  const lots = job.materials._food, expected = foodLots(job.materials), exchange = finish(s, job);
  assert.deepEqual(exchange.receipt, { foodLots: expected });
  lots[0].age = 900; lots[1].meal.quality = 4;
  assert.deepEqual(exchange.receipt, { foodLots: expected }); roundTrip(s);
  for (const value of [null, [], {}, { foodLots: [] }, { foodLots: expected, _food: expected }, { foodLots: expected, iceHeat: 0 }]) {
    reject(s, x => { x.trade.history[0].receipt = value; });
  }
  for (const mutate of [
    lots => { lots[0].amount--; }, lots => { lots[0].amount++; }, lots => { lots[0].amount = 0; },
    lots => { lots[0].age = -1; }, lots => { lots[0].age = FOOD_LIFETIME; },
    lots => { lots[0].kind = 'unknown-food'; }, lots => { lots[0].extra = true; },
    lots => { lots[1].meal.maker = 'unknown-crew'; }, lots => { lots[1].meal.quality = 5; },
    lots => { lots[1].meal.maker = 'crew-7'; }, lots => { lots[1].meal.id = `meal-job-${s.nextId}`; },
    lots => { lots[1].meal.recipeId = 'unknown-meal'; }, lots => { lots[1].meal.ingredients.siltgrain = 1; },
  ]) reject(s, x => mutate(x.trade.history[0].receipt.foodLots));
});

test('ice and count-only receipts reject foreign metadata, malformed heat and absent receipts', () => {
  const s = arrived(); add(depot(s), { ice: 4, _iceHeat: 0 }); syncResources(s);
  finish(s, order(s, 'export-ice')); finish(s, order(s, 'export-ore')); roundTrip(s);
  assert.deepEqual(s.trade.history[0].receipt, { iceHeat: 0 });
  for (const value of [null, [], {}, { iceHeat: -1 }, { iceHeat: null }, { iceHeat: '0' }, { iceHeat: 0, _iceHeat: 0 }, { iceHeat: 0, foodLots: [] }]) {
    reject(s, x => { x.trade.history[0].receipt = value; });
  }
  reject(s, x => { delete x.trade.history[0].receipt; });
  reject(s, x => { x.trade.history[1].receipt = { foodLots: [] }; });
  reject(s, x => { x.trade.history[1].receipt = { iceHeat: 0 }; });
  assert.throws(() => deserialize(serialize(s).replace('"iceHeat":0', '"iceHeat":1e999')), /trade/i);
});

test('legacy schema guards reject future catalogs, receipts and export orders before migration', () => {
  const current = arrived({legacyPhysiology:true}); finish(current, order(current, 'export-ore'));
  for (const version of [86, 87, 88]) reject(projectPreHydration(current), s => { s.version = version; });
  const classic = deserialize(raw88); finish(classic, order(classic, 'components'));
  reject(projectPreHydration(classic), s => { s.version = 88; s.trade.history[0].receipt = {}; });
  reject(projectPreHydration(classic), s => { s.version = 88; s.trade.history[0].catalog = 2; });
  const pending = arrived({legacyPhysiology:true}); order(pending, 'export-food');
  reject(projectPreHydration(pending), s => { s.version = 88; delete s.trade.visitor.catalog; });
  reject(JSON.parse(raw88), s => { s.version = 85; });
  reject(JSON.parse(raw88), s => { s.trade.visitor.stock.alloy = 12; });
  reject(JSON.parse(raw88), s => { s.trade.visitor.received.food = 0; });
});

test('export job admission rejects excessive or unrelated food replacement bookkeeping', () => {
  const food = arrived(); order(food, 'export-food'); roundTrip(food);
  for (const mutate of [j => { j.missingFood = 5; }, j => { j.missingFood = -1; }, j => { j.foodSpoiled = -1; }]) {
    reject(food, s => mutate(s.jobs.find(j => j.kind === 'trade')));
  }
  const ore = arrived(); order(ore, 'export-ore');
  reject(ore, s => { s.jobs.find(j => j.kind === 'trade').foodSpoiled = 1; });
  reject(ore, s => { s.jobs.find(j => j.kind === 'trade').missingFood = 1; });
});
