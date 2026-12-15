import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { totalResources, quantity } from '../src/inventory.js';
import { materialsReady } from '../src/construction.js';
import { foodLots, storeLots, FOOD_LIFETIME } from '../src/food-lots.js';
import { packagedIceHeat } from '../src/packaged-water.js';
import { positionOf } from '../src/spatial.js';
import { TRADE, tradeStatus } from '../src/trade.js';
import { startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'saved states match');
const act = (s, id, args = {}) => {
  const result = executeAction(s, id, args);
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
const tick = s => act(s, 'simulation.step', { ticks: 1 });
const pad = s => s.sites.surface.tiles.find(t => t.building === 'shuttle' && t.z === 0);
const depot = s => s.sites.surface.tiles.find(t => t.building === 'stockpile');
const carrier = (s, job) => s.crew.find(c => c.delivery?.job === job.id);
const until = (s, label, predicate, limit = 100, advance = () => tick(s)) => {
  for (let n = 0; n < limit && !predicate(); n++) advance();
  assert.ok(predicate(), `${label} missing at tick ${s.tick}; ${s.crew[0].activity}`);
};
const owned = (s, job, resource) => (job.materials[resource] || 0)
  + job.sources.reduce((sum, source) => sum + (source.items[resource] || 0), 0)
  + s.crew.filter(c => c.delivery?.job === job.id).reduce((sum, c) => sum + (c.carry?.[resource] || 0), 0);
const counts = s => {
  const totals = totalResources(s);
  return Object.fromEntries(['alloy', 'food', 'ore', 'ice', 'components', 'cells', 'waste'].map(key => [key, totals[key]]));
};

// Original finite region2 stores and deposits, ordinary controls, one hauler.
// No added resources, restored needs, moved crew or extended merchant visits.
function colony() {
  const s = createGame(74219, { regionSchema: 2 });
  for (const site of Object.values(s.sites)) for (const tile of site.tiles) {
    if (tile.machine) act(s, 'production.enable', { site: site.id, ...positionOf(tile), enabled: false });
  }
  for (const crew of s.crew) {
    act(s, 'crew.routine', { crew: crew.id, policy: 'work' });
    for (const labor of Object.keys(crew.labors)) {
      act(s, 'crew.labor', { crew: crew.id, labor, enabled: crew.id === 'crew-0' && labor === 'hauling' });
    }
  }
  return s;
}
function arrive(s, advance = () => tick(s)) {
  const before = counts(s);
  act(s, 'trade.contact');
  for (let n = 0; n < TRADE.travelTicks; n++) advance();
  assert.equal(s.trade.visitor.phase, 'visiting');
  assert.equal(s.trade.visitor.catalog, 2);
  assert.deepEqual(s.trade.visitor.stock, { components: 6, cells: 2, alloy: 12 });
  assert.deepEqual(counts(s), before, 'visiting stock remains outside colony totals');
}
function order(s, offer = 'export-food') {
  const result = act(s, 'trade.order', { offer });
  const job = s.jobs.find(j => j.id === result.job);
  assert.equal(job.kind, 'trade');
  return job;
}
function recording(s) {
  const rows = []; let ticks = 0, initial;
  const flush = (restart = true) => {
    const chunk = exportRecording(s).trim().split('\n').map(JSON.parse), footer = chunk.at(-1);
    assert.equal(footer.active, true, `recording incomplete: ${footer.reason}`);
    assert.equal(footer.reason, null); assert.equal(footer.throughTick, s.tick);
    initial ??= chunk[0].initialState;
    rows.push(...chunk.filter(row => row.event || row.action));
    if (restart) { startRecording(s); ticks = 0; } else stopRecording(s);
  };
  startRecording(s);
  return { advance() { tick(s); if (++ticks === 4) flush(); }, finish() { flush(false); return { initial, rows }; } };
}
function evidence(name, data) {
  const directory = process.env.SPACEFORTRESS_EXPORT_EVIDENCE;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, `${name}.json`), `${JSON.stringify(data)}\n`);
}

test('native provisions reserve, haul and work before exporting actual aged portions; recording replays exactly', () => {
  const s = colony();
  // Explicit composition-only boundary fixture: relabel four existing starter
  // portions, retaining all quantities and the other twenty ordinary rations.
  depot(s).stock._food = [{ kind: 'siltgrain', amount: 1.25, age: 200 }, { kind: 'curd', amount: 2.75, age: 100 }];
  const trace = recording(s), before = counts(s), stocked = depot(s).stock.alloy;
  arrive(s, trace.advance);
  const job = order(s), reserved = job.sources.flatMap(source => foodLots(source.items));
  assert.deepEqual(job.cost, { food: 4 }); assert.equal(job.work, 8);
  assert.equal(depot(s).stock.food, before.food - 4); assert.deepEqual(counts(s), before);
  let carried = false, delivered = false, worked = false;
  until(s, 'provisions exchange', () => s.trade.history.length === 1, 100, () => {
    carried ||= !!carrier(s, job);
    delivered ||= job.materials.food === 4;
    worked ||= job.remaining < job.work;
    assert.equal(owned(s, job, 'food'), 4);
    if (!materialsReady(job)) assert.equal(job.remaining, job.work, 'work waits for full physical payment');
    assert.deepEqual(counts(s), before, 'reserved, carried and staged goods remain colony-owned');
    trace.advance();
  });
  assert.ok(carried && delivered && worked, 'ordinary exchange visits every payment and work phase');
  const exchange = s.trade.history[0], lots = exchange.receipt.foodLots;
  assert.equal(exchange.catalog, 2);
  assert.deepEqual(Object.keys(exchange.receipt), ['foodLots']);
  assert.deepEqual(lots.map(({ kind, amount }) => ({ kind, amount })), reserved.map(({ kind, amount }) => ({ kind, amount })));
  for (const lot of lots) {
    assert.ok(lot.age > reserved.find(prior => prior.kind === lot.kind).age);
    assert.ok(lot.age < FOOD_LIFETIME);
  }
  assert.deepEqual(counts(s), { ...before, food: before.food - 4, alloy: before.alloy + 3 });
  assert.equal(s.trade.visitor.received.food, 4); assert.equal(s.trade.visitor.stock.alloy, 9);
  assert.equal(pad(s).drop.alloy, 3); assert.equal(depot(s).stock.alloy, stocked);
  const frozenReceipt = structuredClone(exchange.receipt);
  until(s, 'earned alloy stored', () => depot(s).stock.alloy === stocked + 3, 60, trace.advance);
  assert.deepEqual(exchange.receipt, frozenReceipt, 'historical portions stop aging after outward custody transfer');
  const { initial, rows } = trace.finish(), replay = deserialize(JSON.stringify(initial));
  for (const row of rows) if (row.kind === 'action.requested') act(replay, row.action.id, row.action.args);
  same(s, replay); same(deserialize(serialize(s)), s);
  const events = rows.filter(row => row.event).map(row => row.event);
  const completed = events.find(event => event.id === 'trade.exchanged' && event.job === job.id);
  assert.ok(completed); assert.deepEqual(completed.receipt, exchange.receipt);
  assert.equal(completed.catalog, 2); assert.equal(completed.entity, exchange.id);
  assert.equal(completed.actor, exchange.actor); assert.equal(completed.visit, exchange.visit);
  assert.deepEqual(completed.payment, { from: { entity: job.id, slot: 'materials' }, to: { entity: exchange.visit, slot: 'received' } });
  const milestone = s.chronicle.entries.find(entry => entry.kind === 'trade' && entry.subject === exchange.id);
  assert.ok(milestone); assert.equal(milestone.tick, exchange.tick);
  assert.deepEqual(milestone.actors, [exchange.actor]);
  assert.deepEqual(milestone.details, { faction: 'faction:tether-exchange', visit: exchange.visit, offer: exchange.offer, cost: exchange.cost, output: exchange.output });
  assert.ok(events.some(event => event.id === 'inventory.transferred' && event.resources?.alloy === 3 && event.to?.slot === 'stock'));
  evidence('food-replay', { initial, rows, finalTick: s.tick, finalSHA256: hash(serialize(s)), receipt: exchange.receipt });
});

test('food spoiled while carried requires a new finite reservation and delivery before payment, surviving reload', () => {
  const s = colony(); arrive(s); const before = counts(s), job = order(s);
  until(s, 'carried provisions', () => !!carrier(s, job));
  const carrying = carrier(s, job);
  assert.equal(carrying.carry.food, 4); assert.equal(quantity(job.materials), 0);
  // Explicit near-expiry metadata fixture on the real carried payment only.
  storeLots(carrying.carry, foodLots(carrying.carry).map(lot => ({ ...lot, age: FOOD_LIFETIME - .01 })));
  tick(s);
  assert.equal(job.foodSpoiled, 4); assert.equal(job.missingFood, 0);
  assert.equal(job.materials.food || 0, 0); assert.equal(job.remaining, job.work);
  assert.equal(owned(s, job, 'food'), 4, 'replacement uses another four original portions');
  assert.equal(s.trade.history.length, 0); assert.equal(s.trade.reputation, 0);
  assert.equal(totalResources(s).food, before.food - 4);
  assert.equal(totalResources(s).waste, before.waste + 4);
  const copy = deserialize(serialize(s)); same(s, copy);
  let replacementDelivered = false;
  until(s, 'replacement exchange', () => s.trade.history.length === 1, 100, () => {
    replacementDelivered ||= job.materials.food === 4;
    if (!materialsReady(job)) assert.equal(job.remaining, job.work);
    tick(s); tick(copy);
  });
  assert.ok(replacementDelivered); same(s, copy);
  assert.deepEqual(counts(s), { ...before, food: before.food - 8, waste: before.waste + 4, alloy: before.alloy + 3 });
  assert.equal(s.trade.visitor.received.food, 4);
  assert.equal(s.trade.history[0].receipt.foodLots.reduce((sum, lot) => sum + lot.amount, 0), 4);
  assert.ok(s.trade.history[0].receipt.foodLots.every(lot => lot.age < 200));
  same(deserialize(serialize(s)), s);
});

test('provisions cancellation refunds the actual reserved, carried and delivered portions without merchant earnings', () => {
  for (const phase of ['reserved', 'carried', 'delivered']) {
    const s = colony(); arrive(s); const before = counts(s), job = order(s);
    if (phase === 'carried') until(s, 'carried provisions', () => !!carrier(s, job));
    if (phase === 'delivered') until(s, 'delivered provisions', () => job.materials.food === 4);
    const c = carrier(s, job), lots = phase === 'carried' ? foodLots(c.carry)
      : phase === 'delivered' ? foodLots(job.materials) : job.sources.flatMap(source => foodLots(source.items));
    act(s, 'job.cancel', { job: job.id });
    assert.deepEqual(counts(s), before); assert.equal(s.trade.history.length, 0); assert.equal(s.trade.reputation, 0);
    assert.equal(s.trade.visitor.received.food, 0); assert.equal(s.trade.visitor.stock.alloy, 12);
    if (phase === 'carried') { assert.deepEqual(foodLots(c.carry), lots); assert.equal(c.delivery, null); }
    if (phase === 'delivered') assert.deepEqual(foodLots(pad(s).drop), lots);
    same(deserialize(serialize(s)), s);
    until(s, `${phase} refund stored`, () => depot(s).stock.food === before.food, 60);
    assert.deepEqual(counts(s), before);
  }
});

test('native mining supplies ore and finite-temperature ice exports; carried ice reload retains exact paid heat', () => {
  const s = colony();
  act(s, 'crew.labor', { crew: 'crew-0', labor: 'mining', enabled: true });
  const sources = [{ x: 17, y: 7 }, { x: 18, y: 8 }, { x: 17, y: 14 }];
  const jobs = sources.map(pos => act(s, 'job.order', { site: 'surface', ...pos, z: 0, kind: 'mine' }).job);
  until(s, 'finite original deposits mined and stored', () => jobs.every(id => !s.jobs.some(j => j.id === id))
    && depot(s).stock.ore === 10 && depot(s).stock.ice === 6, 180);
  act(s, 'crew.labor', { crew: 'crew-0', labor: 'mining', enabled: false });
  const seam = s.sites.surface.tiles.find(t => t.x === 17 && t.y === 14 && t.z === 0);
  assert.equal(seam.deposit.remaining, 6);
  arrive(s); const before = counts(s);
  const ore = order(s, 'export-ore');
  until(s, 'ore payment picked up', () => !!carrier(s, ore));
  assert.equal(carrier(s, ore).carry.ore, 6);
  until(s, 'ore exchange', () => s.trade.history.length === 1);
  assert.deepEqual(s.trade.history[0].receipt, {oreComposition:{miststone:3, emberite:3}});
  assert.deepEqual(depot(s).stock._ore, {miststone:2, emberite:2});
  assert.equal(totalResources(s).ore, before.ore - 6); assert.equal(s.trade.visitor.received.ore, 6);
  const priorHeat = packagedIceHeat(depot(s).stock), ice = order(s, 'export-ice');
  const reservedHeat = ice.sources.reduce((sum, source) => sum + packagedIceHeat(source.items), 0);
  assert.ok(reservedHeat > 0);
  assert.ok(Math.abs(reservedHeat + packagedIceHeat(depot(s).stock) - priorHeat) < 1e-8);
  until(s, 'ice payment picked up', () => !!carrier(s, ice));
  assert.equal(carrier(s, ice).carry.ice, 4); assert.equal(packagedIceHeat(carrier(s, ice).carry), reservedHeat);
  const copy = deserialize(serialize(s)); same(copy, s);
  until(s, 'ice exchange', () => s.trade.history.length === 2, 100, () => {
    assert.equal(owned(s, ice, 'ice'), 4);
    tick(s); tick(copy);
  });
  same(copy, s);
  const exchange = s.trade.history[1];
  assert.deepEqual(exchange.receipt, { iceHeat: reservedHeat });
  assert.deepEqual(s.trade.visitor.received, { alloy: 0, food: 0, ore: 6, ice: 4 });
  assert.equal(s.trade.visitor.stock.alloy, 7);
  assert.equal(totalResources(s).ice, before.ice - 4); assert.equal(totalResources(s).alloy, before.alloy + 5);
  assert.equal(seam.deposit.remaining, 6, 'trade cannot draw directly from an unmined deposit');
  same(deserialize(serialize(s)), s);
  evidence('native-mineral-receipts', { tick: s.tick, finalSHA256: hash(serialize(s)), before, after: counts(s), history: s.trade.history });
});

test('mixed purchases and provisions sales exhaust finite payout alloy; incoming payments never replenish it', () => {
  const s = colony(); arrive(s); const before = counts(s);
  const offers = ['export-food', 'components', 'export-food', 'cells', 'export-food', 'export-food'];
  let paidAlloy = 0;
  for (const [index, offer] of offers.entries()) {
    const job = order(s, offer);
    if (offer === 'export-food') { assert.deepEqual(job.cost, { food: 4 }); assert.deepEqual(TRADE.offers[offer].output, { alloy: 3 }); }
    else paidAlloy += job.cost.alloy;
    until(s, `mixed exchange ${index + 1}`, () => s.trade.history.length === index + 1, 70);
    const exported = s.trade.history.filter(exchange => exchange.offer === 'export-food').length;
    assert.equal(s.trade.visitor.stock.alloy, 12 - exported * 3);
    assert.equal(s.trade.visitor.received.alloy, paidAlloy);
    same(deserialize(serialize(s)), s);
  }
  assert.equal(paidAlloy, 11, 'third success discounts the later cell purchase only');
  assert.deepEqual(s.trade.visitor.stock, { components: 4, cells: 1, alloy: 0 });
  assert.deepEqual(s.trade.visitor.received, { alloy: 11, food: 16, ore: 0, ice: 0 });
  assert.equal(s.trade.reputation, 6);
  assert.equal(totalResources(s).alloy, before.alloy + 12 - 11);
  assert.equal(totalResources(s).components, before.components + 2); assert.equal(totalResources(s).cells, before.cells + 1);
  const status = tradeStatus(s), saved = serialize(s);
  for (const offer of ['export-food', 'export-ore', 'export-ice']) {
    assert.equal(status.offers.find(row => row.id === offer).available, false);
    const result = executeAction(s, 'trade.order', { offer });
    assert.equal(result.ok, false); assert.equal(result.code, 'simulation_rejected'); assert.equal(result.reason, 'trade_stock');
    assert.equal(serialize(s), saved, 'an exhausted payout cannot consume another reservation');
  }
  same(deserialize(saved), s);
  evidence('mixed-finite-market', { tick: s.tick, finalSHA256: hash(saved), before, after: counts(s), history: s.trade.history, visitor: s.trade.visitor });
});
