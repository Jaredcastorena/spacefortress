import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, serialize } from '../src/simulation.js';
import { reserveConstruction, cancelMaterials } from '../src/construction.js';
import { crewPathToPosition, passablePosition } from '../src/navigation.js';
import { horizontalNeighbors, positionOf } from '../src/spatial.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { typedFood, FOOD_LIFETIME } from '../src/food-lots.js';
import { packagedIce, packagedIceHeat } from '../src/packaged-water.js';
import { outsideTemperature } from '../src/thermal.js';
import { TRADE, TRADE_CATALOGS, isTradeOffer, tradeCatalog, tradeCatalogId, tradePrice } from '../src/trade-data.js';
import { contactTrader, updateTrade, tradeStatus, prepareTradeJob, completeTradeJob, validateTrade } from '../src/trade.js';

function base(legacy = false) {
  const s = createGame(8576, { regionSchema: 2 });
  const site = s.sites.surface, tile = site.tiles.find(t => t.building === 'shuttle'), crew = s.crew[0];
  // Explicit finite hook-fixture stock, included in all conservation baselines.
  tile.drop = add(tile.drop || {}, { ore: 24, ice: 16 });
  assert.equal(contactTrader(s).ok, true);
  if (legacy) {
    delete s.trade.visitor.catalog;
    s.trade.visitor.stock = { ...TRADE_CATALOGS[1].stock };
    s.trade.visitor.received = { ...TRADE_CATALOGS[1].received };
  }
  s.tick = s.trade.visitor.arrivesAt; updateTrade(s, cancel); validateTrade(s);
  Object.assign(crew, horizontalNeighbors(positionOf(tile)).find(p => passablePosition(site, p)));
  return { s, site, tile, crew };
}
function cancel(s, id) {
  const job = s.jobs.find(job => job.id === id);
  cancelMaterials(s, job); s.jobs = s.jobs.filter(job => job.id !== id);
  for (const crew of s.crew) if (crew.job === id) crew.job = null;
}
// This hook fixture physically reserves and extracts real source inventories;
// ordinary pathing, hauling, work and food replacement are integration cases.
function supplied(f, offer, decorate = inventory => inventory) {
  const { s, site, tile, crew } = f, ready = prepareTradeJob(s, site, tile, offer);
  assert.equal(ready.ok, true, `${offer}: ${ready.code}`);
  const sources = reserveConstruction(s, site.id, tile.x, tile.y, ready.cost,
    (current, from, goals) => crewPathToPosition(s, current, from, goals), false, tile.z);
  assert.ok(sources, `Source stock for ${offer}`);
  const job = { id: `job-${s.nextId++}`, site: site.id, ...positionOf(tile), kind: 'trade', building: offer, tradeVisit: ready.visitId,
    cost: ready.cost, work: ready.work, remaining: 0, worker: crew.id, priority: 3, blockedReason: null,
    sources, materials: {}, missingFood: 0, foodSpoiled: 0 };
  for (const source of sources) add(job.materials, extract(source.items, { ...source.items }));
  job.materials = decorate(job.materials);
  s.jobs.push(job); crew.job = job.id;
  return job;
}
function finish(f, job) {
  assert.equal(completeTradeJob(f.s, f.crew, job), true);
  f.s.jobs = f.s.jobs.filter(current => current !== job); f.crew.job = null;
  validateTrade(f.s);
  return f.s.trade.history.at(-1);
}
const rejectedUnchanged = (f, job) => {
  const before = JSON.stringify(f.s);
  assert.equal(completeTradeJob(f.s, f.crew, job), false);
  assert.equal(JSON.stringify(f.s), before);
};

test('catalog helpers are frozen, pure and preserve the exact original finite catalog', () => {
  assert.deepEqual(TRADE_CATALOGS[1], { stock: { components: 6, cells: 2 }, received: { alloy: 0 }, offers: ['components', 'cells'] });
  assert.equal(tradeCatalogId({}), 1); assert.equal(tradeCatalogId({ catalog: 2 }), 2);
  assert.equal(tradeCatalog('2'), null); assert.equal(tradeCatalog(3), null);
  assert.equal(isTradeOffer('export-food', 1), false); assert.equal(isTradeOffer('export-food', 2), true);
  assert.equal(isTradeOffer('__proto__'), false); assert.equal(tradePrice('__proto__'), null);
  assert.ok(Object.isFrozen(TRADE.offers['export-food'].cost));
  const price = tradePrice('export-food', 10); price.food = 900;
  assert.deepEqual(tradePrice('export-food', 10), { food: 4 });
});

test('new contacts expose finite alloy and detached buy/sell previews without counting merchant custody as colony stock', () => {
  const f = base(), before = JSON.stringify(f.s), totals = totalResources(f.s), status = tradeStatus(f.s);
  assert.equal(status.visitor.catalog, 2); assert.deepEqual(status.visitor.stock, { components: 6, cells: 2, alloy: 12 });
  assert.deepEqual(status.offers.map(offer => offer.direction), ['buy', 'buy', 'sell', 'sell', 'sell']);
  assert.deepEqual(status.offers.slice(2).map(offer => offer.stock), [12, 12, 12]);
  status.visitor.stock.alloy = 900; status.offers[2].cost.food = 900;
  assert.equal(JSON.stringify(f.s), before); assert.deepEqual(totalResources(f.s), totals);
});

test('food export extracts mixed raw and prepared portions into detached complete receipts', () => {
  const f = base(), before = totalResources(f.s);
  const meal = { id: 'meal-job-1', maker: f.crew.id, quality: 2, created: 0 };
  const job = supplied(f, 'export-food', () => ({ food: 4, _food: [{ amount: 1, age: 18, kind: 'fungalcap' }, { amount: 1, age: 9, meal }] }));
  const exchange = finish(f, job);
  assert.deepEqual(job.materials, {}); assert.deepEqual(exchange.cost, { food: 4 }); assert.deepEqual(exchange.output, { alloy: 3 });
  assert.equal(exchange.catalog, 2);
  assert.deepEqual(exchange.receipt, { foodLots: [{ amount: 1, age: 18, kind: 'fungalcap' }, { amount: 1, age: 9, meal }, { amount: 2, age: 0 }] });
  assert.equal(f.s.trade.visitor.received.food, 4); assert.equal(f.s.trade.visitor.stock.alloy, 9);
  assert.equal(totalResources(f.s).food, before.food - 4); assert.equal(totalResources(f.s).alloy, before.alloy + 3);
  meal.quality = 4; assert.equal(exchange.receipt.foodLots[1].meal.quality, 2);
  const detached = tradeStatus(f.s); detached.history[0].receipt.foodLots[0].age = 900;
  assert.equal(exchange.receipt.foodLots[0].age, 18);
  assert.equal(JSON.stringify(exchange).includes('"_food"'), false);
});

test('ice export preserves actual finite energy in a receipt and clears the delivered thermal owner', () => {
  const f = base(), before = totalResources(f.s), heat = 4 * 120;
  const job = supplied(f, 'export-ice', () => packagedIce(4, heat)), exchange = finish(f, job);
  assert.deepEqual(job.materials, {}); assert.deepEqual(exchange.receipt, { iceHeat: heat });
  assert.equal(f.s.trade.visitor.received.ice, 4); assert.equal(f.s.trade.visitor.stock.alloy, 10);
  assert.equal(totalResources(f.s).ice, before.ice - 4); assert.equal(totalResources(f.s).alloy, before.alloy + 2);
  assert.equal(JSON.stringify(exchange).includes('"_iceHeat"'), false);
});

test('untagged ice export records its reference energy; ore uses an empty receipt', () => {
  const f = base(), ice = finish(f, supplied(f, 'export-ice'));
  assert.deepEqual(ice.receipt, { iceHeat: packagedIceHeat({ ice: 4 }) });
  const ore = finish(f, supplied(f, 'export-ore'));
  assert.deepEqual(ore.receipt, {}); assert.deepEqual(ore.cost, { ore: 6 }); assert.deepEqual(ore.output, { alloy: 3 });
});

test('food payment rejects missing, spoiled, malformed or stray custody without any mutation', () => {
  for (const mutate of [
    job => { job.materials.food = 3; }, job => { job.materials.food = 5; }, job => { job.materials.ore = 1; },
    job => { job.materials._food = [{ amount: 4, age: FOOD_LIFETIME, kind: 'fungalcap' }]; },
    job => { job.materials._food = [{ amount: 5, age: 1, kind: 'fungalcap' }]; },
    job => { job.materials._food = [{ amount: 4, age: 1, kind: 'unknown' }]; },
    job => { job.materials._food = [{ amount: 4, age: 1, kind: 'fungalcap', extra: true }]; },
    job => { job.materials._food = [{ amount: 4, age: 1, meal: { id: 'bad' } }]; },
    job => { job.materials._food = [{ amount: 4, age: 1, meal: { id: 'meal-job-1', maker: 'crew-63', quality: 1, created: 0 } }]; },
    job => { job.missingFood = 1; }, job => { job.foodSpoiled = -1; }, job => { job.foodKinds = { fungalcap: 4 }; },
  ]) {
    const f = base(), job = supplied(f, 'export-food'); mutate(job); rejectedUnchanged(f, job);
  }
});

test('historical prepared-food receipts reject invented makers, future batches and conflicting metadata', () => {
  const f = base(), job = supplied(f, 'export-food', () => ({ food: 4, _food: [{ amount: 4, age: 1,
    meal: { id: 'meal-job-1', maker: f.crew.id, quality: 1, created: 0 } }] }));
  finish(f, job);
  for (const mutate of [
    s => { s.trade.history[0].receipt.foodLots[0].meal.maker = 'crew-63'; },
    s => { s.trade.history[0].receipt.foodLots[0].meal.id = `meal-job-${s.nextId}`; },
    s => { s.trade.history[0].receipt.foodLots[0].meal.created = s.tick + 1; },
    s => {
      const lots = s.trade.history[0].receipt.foodLots; lots[0].amount = 2;
      lots.push({ ...structuredClone(lots[0]), meal: { ...lots[0].meal, quality: 3 } });
    },
  ]) {
    const state = structuredClone(f.s); mutate(state);
    assert.throws(() => validateTrade(state), /Invalid trade exchange receipt/);
  }
});

test('exported meal identity agrees with live remainders on load and before atomic payment', () => {
  const f = base(), meal = { id: 'meal-job-1', maker: f.crew.id, quality: 1, created: 0 };
  const portions = quality => ({ food: 4, _food: [{ amount: 4, age: 1, meal: { ...meal, quality } }] });
  finish(f, supplied(f, 'export-food', () => portions(1)));
  add(f.tile.drop, { food: 1, _food: [{ amount: 1, age: 1, meal: { ...meal } }] });
  for (const site of Object.values(f.s.sites)) {
    site.atmosphere.tick = f.s.tick; site.thermal.ambient = outsideTemperature(site, f.s.tick);
  }
  syncResources(f.s);
  assert.doesNotThrow(() => deserialize(serialize(f.s)), 'matching historical/live metadata loads');
  const corrupt = structuredClone(f.s), live = corrupt.sites.surface.tiles.find(tile => tile.building === 'shuttle');
  live.drop._food[0].meal.quality = 2;
  assert.throws(() => deserialize(serialize(corrupt)), /trade.*meal/i);
  const job = supplied(f, 'export-food', () => portions(2));
  rejectedUnchanged(f, job);
});

test('invalid ice energy cannot decrement merchant stock, earn reputation or leave an exchange', () => {
  for (const heat of [NaN, Infinity, -1, 4 * 1000]) {
    const f = base(), job = supplied(f, 'export-ice'); job.materials._iceHeat = heat; rejectedUnchanged(f, job);
  }
});

test('spoiled food can wait for generic replacement and only a complete edible replacement pays', () => {
  const f = base(), job = supplied(f, 'export-food');
  job.materials = typedFood('fungalcap', 2, 12); job.missingFood = 2; job.foodSpoiled = 2;
  assert.doesNotThrow(() => validateTrade(f.s)); rejectedUnchanged(f, job);
  const status = tradeStatus(f.s); assert.equal(status.pending.missingFood, 2); assert.equal(status.pending.foodSpoiled, 2);
  add(job.materials, typedFood('fungalcap', 2, 1)); job.missingFood = 0;
  assert.equal(finish(f, job).receipt.foodLots.reduce((sum, lot) => sum + lot.amount, 0), 4);
  assert.equal(f.s.trade.reputation, 1);
});

test('mixed sales and purchases exhaust a fixed payout budget; received alloy never restocks it', () => {
  const f = base();
  for (let i = 0; i < 4; i++) finish(f, supplied(f, 'export-ore'));
  assert.equal(f.s.trade.visitor.stock.alloy, 0); assert.equal(f.s.trade.visitor.received.ore, 24);
  assert.equal(prepareTradeJob(f.s, f.site, f.tile, 'export-food').code, 'trade_stock');
  const buy = finish(f, supplied(f, 'components'));
  assert.deepEqual(buy.cost, { alloy: 3 }); assert.deepEqual(buy.receipt, {});
  assert.equal(f.s.trade.visitor.received.alloy, 3); assert.equal(f.s.trade.visitor.stock.alloy, 0);
  assert.equal(prepareTradeJob(f.s, f.site, f.tile, 'export-ice').code, 'trade_stock');
});

test('successful exports earn existing trust while their own prices and yields remain fixed', () => {
  const f = base();
  for (let i = 0; i < 3; i++) finish(f, supplied(f, 'export-ore'));
  const offers = Object.fromEntries(tradeStatus(f.s).offers.map(offer => [offer.id, offer]));
  assert.equal(f.s.trade.reputation, 3); assert.deepEqual(offers.components.cost, { alloy: 3 }); assert.deepEqual(offers.cells.cost, { alloy: 7 });
  for (const id of ['export-food', 'export-ore', 'export-ice']) {
    assert.deepEqual(offers[id].cost, TRADE.offers[id].cost); assert.deepEqual(offers[id].output, TRADE.offers[id].output);
  }
});

test('legacy visiting traders and completed exchange shapes stay classic until a new contact', () => {
  const f = base(true), visitor = structuredClone(f.s.trade.visitor);
  assert.equal(prepareTradeJob(f.s, f.site, f.tile, 'export-food').code, 'trade_catalog');
  assert.deepEqual(f.s.trade.visitor, visitor);
  const exchange = finish(f, supplied(f, 'components'));
  assert.equal(Object.hasOwn(exchange, 'catalog'), false); assert.equal(Object.hasOwn(exchange, 'receipt'), false);
  assert.deepEqual(f.s.trade.visitor.received, { alloy: 4 });
  const history = structuredClone(f.s.trade.history);
  f.s.tick = f.s.trade.visitor.expiresAt; updateTrade(f.s, cancel);
  f.s.tick = f.s.trade.cooldownUntil; assert.equal(contactTrader(f.s).ok, true);
  assert.equal(f.s.trade.visitor.catalog, 2); assert.deepEqual(f.s.trade.visitor.stock, TRADE.stock);
  assert.deepEqual(f.s.trade.history, history); validateTrade(f.s);
});
