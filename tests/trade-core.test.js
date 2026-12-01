import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { reserveConstruction, cancelMaterials } from '../src/construction.js';
import { crewPathToPosition, passablePosition } from '../src/navigation.js';
import { horizontalNeighbors, positionOf } from '../src/spatial.js';
import { add, syncResources, totalResources } from '../src/inventory.js';
import { TRADE, tradeStatus, contactTrader, updateTrade, prepareTradeJob, completeTradeJob, validateTrade } from '../src/trade.js';

const snapshot = s => JSON.stringify(s);
function base() {
  const s = createGame(8576, { regionSchema: 2 });
  const site = s.sites.surface, tile = site.tiles.find(t => t.building === 'shuttle'), crew = s.crew[0];
  return { s, site, tile, crew };
}
function arrive(f) {
  assert.equal(contactTrader(f.s).ok, true);
  f.s.tick = f.s.trade.visitor.arrivesAt; updateTrade(f.s, cancel);
  assert.equal(f.s.trade.visitor.phase, 'visiting'); validateTrade(f.s);
}
function cancel(s, id) {
  const job = s.jobs.find(j => j.id === id);
  cancelMaterials(s, job); s.jobs = s.jobs.filter(j => j !== job);
  for (const crew of s.crew) if (crew.job === id) crew.job = null;
}
// Synthetic hook fixture uses real source reservations and staged physical
// materials. Ordinary worker travel and delivery are separate integration tests.
function supplied(f, offer = 'components', staged = true) {
  const { s, site, tile, crew } = f, ready = prepareTradeJob(s, site, tile, offer);
  assert.equal(ready.ok, true);
  const sources = reserveConstruction(s, site.id, tile.x, tile.y, ready.cost, (current, from, goals) => crewPathToPosition(s, current, from, goals), false, tile.z);
  assert.ok(sources);
  const job = { id: `job-${s.nextId++}`, site: site.id, ...positionOf(tile), kind: 'trade', building: offer, tradeVisit: ready.visitId,
    cost: ready.cost, work: ready.work, remaining: staged ? 0 : ready.work, worker: crew.id, priority: 3, blockedReason: null,
    sources, materials: {}, missingFood: 0, foodSpoiled: 0 };
  if (staged) for (const source of sources) { add(job.materials, source.items); source.items = {}; }
  s.jobs.push(job); crew.job = job.id;
  Object.assign(crew, horizontalNeighbors(positionOf(tile)).find(p => passablePosition(site, p)));
  return job;
}
function finish(f, job) {
  assert.equal(completeTradeJob(f.s, f.crew, job), true);
  f.s.jobs = f.s.jobs.filter(j => j !== job); f.crew.job = null; syncResources(f.s);
  validateTrade(f.s);
}

test('trade previews stay lazy, detached and RNG-neutral; contact creates only a finite visitor', () => {
  const f = base(), before = snapshot(f.s), status = tradeStatus(f.s);
  assert.equal(status.canContact, true); assert.equal(status.reputation, 0); assert.equal(status.phase, 'idle');
  status.faction.name = 'changed'; status.offers[0].cost.alloy = 900;
  assert.equal(snapshot(f.s), before); assert.equal(Object.hasOwn(f.s, 'trade'), false);
  const rng = f.s.rng, resources = totalResources(f.s);
  assert.equal(contactTrader(f.s).ok, true); assert.equal(f.s.rng, rng); assert.deepEqual(totalResources(f.s), resources);
  assert.equal(f.s.trade.visitor.id, 'trade-visit-1'); assert.deepEqual(f.s.trade.visitor.stock, TRADE.stock);
  const contacted = snapshot(f.s); assert.equal(contactTrader(f.s).ok, false); assert.equal(snapshot(f.s), contacted);
  validateTrade(f.s);
});

test('arrival waits for a usable pad and diverts exactly at the holding deadline', () => {
  const f = base(); assert.equal(contactTrader(f.s).ok, true); f.tile.hp = 0;
  f.s.tick = 30; updateTrade(f.s, cancel); assert.equal(tradeStatus(f.s).blocked, 'pad_destroyed'); validateTrade(f.s);
  f.s.tick = 149; updateTrade(f.s, cancel); assert.equal(f.s.trade.visitor.phase, 'inbound');
  f.tile.hp = 100; f.s.tick = 150; updateTrade(f.s, cancel);
  assert.equal(f.s.trade.visitor, null); assert.equal(f.s.trade.last.outcome, 'diverted'); assert.equal(f.s.trade.cooldownUntil, 450);
  validateTrade(f.s); assert.equal(contactTrader(f.s).ok, false);
  f.s.tick = 450; assert.equal(contactTrader(f.s).ok, true); assert.equal(f.s.trade.visitor.id, 'trade-visit-2'); validateTrade(f.s);
});

test('a delayed safe landing receives its full finite visit window', () => {
  const f = base(); contactTrader(f.s); f.tile.hp = 0; f.s.tick = 30; updateTrade(f.s, cancel);
  f.tile.hp = 100; f.s.tick = 100; updateTrade(f.s, cancel);
  assert.equal(f.s.trade.visitor.arrivedAt, 100); assert.equal(f.s.trade.visitor.expiresAt, 340); validateTrade(f.s);
});

test('exchange needs exact payment, finished work, living assigned adjacent worker and matching visitor', () => {
  const f = base(); arrive(f); const job = supplied(f);
  const mutations = [
    () => { job.materials.alloy--; }, () => { job.materials.alloy++; }, () => { job.materials.food = 1; },
    () => { job.remaining = 1; }, () => { job.remaining = NaN; }, () => { job.worker = f.s.crew[1].id; },
    () => { f.crew.job = null; }, () => { f.crew.health = 0; }, () => { f.crew.x = 0; },
    () => { f.crew.z = 1; }, () => { job.tradeVisit = 'trade-visit-2'; }, () => { job.sources[0].items.alloy = 1; },
    () => { f.tile.hp = 0; }, () => { f.tile.fire = { intensity: 2 }; },
  ];
  const baseline = structuredClone(f.s), crewId = f.crew.id;
  for (const mutate of mutations) {
    mutate(); const before = snapshot(f.s); assert.equal(completeTradeJob(f.s, f.crew, job), false); assert.equal(snapshot(f.s), before);
    const saved = structuredClone(baseline);
    Object.assign(f.s, saved); f.site = f.s.sites.surface; f.tile = f.site.tiles.find(t => t.building === 'shuttle'); f.crew = f.s.crew.find(c => c.id === crewId);
    // Preserve the closure's job reference while restoring its owning registry.
    for (const key of Reflect.ownKeys(job)) delete job[key]; Object.assign(job, f.s.jobs[0]); f.s.jobs[0] = job;
  }
  finish(f, job); assert.equal(f.s.trade.reputation, 1); assert.deepEqual(f.s.trade.visitor.received, { alloy: 4, food: 0, ore: 0, ice: 0 });
});

test('an exchange atomically transfers finite visitor stock to a loose pad pile and retains payment', () => {
  const f = base(); arrive(f); const before = totalResources(f.s), job = supplied(f);
  assert.equal(prepareTradeJob(f.s, f.site, f.tile, 'cells').code, 'trade_pending');
  assert.equal(prepareTradeJob(f.s, f.site, f.tile, 'components', job).ok, true);
  finish(f, job);
  assert.deepEqual(job.materials, {}); assert.equal(f.tile.drop.components, 2);
  assert.equal(f.s.trade.visitor.stock.components, 4); assert.equal(f.s.trade.visitor.received.alloy, 4);
  assert.equal(totalResources(f.s).alloy + f.s.trade.visitor.received.alloy, before.alloy);
  assert.equal(totalResources(f.s).components - before.components, 2);
  const after = snapshot(f.s); assert.equal(completeTradeJob(f.s, f.crew, job), false); assert.equal(snapshot(f.s), after);
  const status = tradeStatus(f.s); status.history[0].cost.alloy = 900; status.visitor.received.alloy = 900;
  assert.equal(f.s.trade.history[0].cost.alloy, 4); assert.equal(f.s.trade.visitor.received.alloy, 4);
});

test('three successful exchanges unlock a durable price reduction without restocking the visitor', () => {
  const f = base(); arrive(f);
  for (let i = 0; i < 3; i++) finish(f, supplied(f));
  assert.equal(f.s.trade.reputation, 3); assert.deepEqual(f.s.trade.history.map(e => e.cost.alloy), [4, 4, 4]);
  assert.equal(tradeStatus(f.s).offers[0].blocked, 'trade_stock'); assert.equal(tradeStatus(f.s).offers[1].cost.alloy, 7);
  finish(f, supplied(f, 'cells')); assert.equal(f.s.trade.history[3].cost.alloy, 7);
  const history = copyHistory(f.s); f.s.tick = f.s.trade.visitor.expiresAt; updateTrade(f.s, cancel); validateTrade(f.s);
  assert.deepEqual(f.s.trade.history, history); f.s.tick = f.s.trade.cooldownUntil; contactTrader(f.s);
  assert.equal(f.s.trade.reputation, 4); assert.equal(tradeStatus(f.s).offers[0].cost.alloy, 3); validateTrade(f.s);
});
const copyHistory = s => structuredClone(s.trade.history);

test('departure refunds pending exact payment before taking stock away and never earns reputation', () => {
  for (const staged of [false, true]) {
    const f = base(); arrive(f); const before = totalResources(f.s), job = supplied(f, 'components', staged);
    f.s.tick = f.s.trade.visitor.expiresAt;
    const calls = []; updateTrade(f.s, (s, id, automatic) => { calls.push({ id, automatic, visitor: s.trade.visitor.id }); cancel(s, id); });
    assert.deepEqual(calls, [{ id: job.id, automatic: true, visitor: 'trade-visit-1' }]);
    assert.equal(f.s.trade.visitor, null); assert.equal(f.s.trade.reputation, 0); assert.equal(f.s.trade.history.length, 0);
    assert.deepEqual(totalResources(f.s), before); assert.equal(f.s.jobs.length, 0); validateTrade(f.s);
  }
});

test('strict validation rejects old shadows, wrong registries, forged prices, finite-stock violations and jobs', () => {
  const f = base(); arrive(f); const job = supplied(f); const pending = structuredClone(f.s);
  for (const mutate of [
    s => { s.version = 85; }, s => { s.trade.extra = 1; }, s => { s.trade.reputation = 1; }, s => { s.trade.nextVisit = 900; },
    s => { s.trade.visitor.stock.components++; }, s => { s.trade.visitor.received.alloy++; }, s => { s.trade.visitor.landing.z = 1; },
    s => { s.trade.visitor.expiresAt++; }, s => { s.jobs[0].cost.alloy--; }, s => { s.jobs[0].tradeVisit = 'trade-visit-2'; },
    s => { s.jobs.push({ ...s.jobs[0], id: 'job-999' }); }, s => { s.jobs[0].kind = 'repair'; }, s => { delete s.trade; },
  ]) { const bad = structuredClone(pending); mutate(bad); assert.throws(() => validateTrade(bad), /Invalid trade/); }
  finish(f, job); const completed = structuredClone(f.s);
  for (const mutate of [
    s => { s.trade.history[0].cost.alloy--; }, s => { s.trade.history[0].output.components++; }, s => { s.trade.history[0].tick = 1; },
    s => { s.trade.history[0].actor = 'crew-missing'; }, s => { s.trade.history[0].job = 'bad'; }, s => { s.trade.history[0].visit = 'trade-visit-2'; },
    s => { s.trade.history[0].id = 'trade-exchange-2'; }, s => { s.trade.history[0].landing.x++; },
  ]) { const bad = structuredClone(completed); mutate(bad); assert.throws(() => validateTrade(bad), /Invalid trade/); }
});

test('valid pending jobs survive pad damage for ordinary cancellation or later repair', () => {
  const f = base(); arrive(f); supplied(f, 'components', false); f.tile.hp = 0;
  assert.doesNotThrow(() => validateTrade(f.s)); assert.equal(tradeStatus(f.s).offers[0].blocked, 'pad_destroyed');
  const untouched = base().s; untouched.version = 85; assert.doesNotThrow(() => validateTrade(untouched));
});
