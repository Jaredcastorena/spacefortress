import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { at, createGame, order, cancelJob, serialize, deserialize } from '../src/simulation.js';
import { assayedOre } from '../src/ore-lots.js';
import { add } from '../src/inventory.js';
import { positionOf } from '../src/spatial.js';
import { setDepotReserve, setDepotHold, setDepotOreFilter } from '../src/storage.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { previewExtractionArea } from '../src/extraction-area.js';
import { extractionStockDemand } from '../src/extraction-stock.js';
import { updateExtractionOrders, validExtractionStock } from '../src/extraction-orders.js';
import { startRecording, stopRecording, exportRecording, observe } from '../src/telemetry.js';

const policy = { resource: 'ore', target: 5, mineral: 'miststone' };
const total = { resource: 'ore', target: 5 };
const demand = (s, stock = policy) => extractionStockDemand(s, 'surface', stock);
const pure = n => assayedOre('miststone', n);
const other = n => assayedOre('emberite', n);
const toDepot = depot => ({ kind: 'stock', target: positionOf(depot) });
const cell = { site: 'surface', x: 4, y: 11, z: 0 };
const area = { site: 'surface', from: { x: 4, y: 10 }, to: { x: 4, y: 14 }, z: 0, kind: 'ore', mode: 'stock', stock: policy };
const trace = s => exportRecording(s).trim().split('\n').map(JSON.parse);

test('grade target is optional, ore-only, and matches the actual source before any state change', () => {
  const s = createGame(74219), api = createAgentInterface(() => s), before = serialize(s);
  const rules = api.definitions().extractionStock;
  assert.deepEqual(rules.minerals, ['miststone', 'emberite', 'duskshale', 'starfall']);
  const hidden = { ...total };
  let read = false;
  Object.defineProperty(hidden, 'mineral', { enumerable: true, get() { read = true; return 'miststone'; } });
  assert.equal(validExtractionStock(hidden), false);
  assert.equal(read, false);
  for (const stock of [{ ...policy, resource: 'ice' }, ...['emberite', 'pooled', 'mixed', null, 'constructor', 1].map(mineral => ({ ...total, mineral }))]) {
    assert.equal(api.act('extraction.configure', { ...cell, mode: 'stock', stock }).ok, false);
    assert.ok(serialize(s) === before);
  }
  assert.ok(api.act('extraction.configure', { ...cell, mode: 'stock', stock: policy }).ok);
  assert.deepEqual(s.extractionOrders.orders[0].stock, policy);
  assert.ok(api.act('extraction.configure', { ...cell, mode: 'stock', stock: total }).ok);
  assert.deepEqual(s.extractionOrders.orders[0].stock, total);
});

test('pure supply excludes pooled, mixed, protected and committed quantities without changing overall ore counts', () => {
  const s = createGame(74219), site = s.sites.surface, depot = at(site, 8, 10);
  depot.stock = pure(6);
  at(site, 7, 10).drop = add(pure(3), other(1));
  at(site, 7, 11).drop = { ore: 7 };
  at(site, 8, 11).drop = pure(2);
  at(site, 13, 10).machine.input = pure(1);
  setDepotReserve(s, 'surface', 8, 10, 'ore', 2);
  assert.deepEqual(demand(s).coverage, { stock: 4, loose: 2, stockTransit: 0, inbound: 0, output: 0, mining: 0 });
  assert.equal(demand(s, total).available, 17);
  setDepotHold(s, 'surface', 8, 10, 'ore', true);
  assert.equal(demand(s).available, 2);
  assert.equal(demand(s).missing, 3);
});

test('one physical grade moves from pile to claimed delivery to carry to depot without duplicate credit', () => {
  const s = createGame(74219), site = s.sites.surface, c = s.crew[0], depot = at(site, 8, 10), pile = at(site, 8, 11);
  pile.drop = pure(4);
  setDepotReserve(s, 'surface', 8, 10, 'ore', 1);
  c.intent = { type: 'haul', target: positionOf(pile), source: 'drop', items: { ore: 3 }, destination: toDepot(depot) };
  const expected = { stock: 0, loose: 1, stockTransit: 2, inbound: 0, output: 0, mining: 0 };
  assert.deepEqual(demand(s).coverage, expected);
  pile.drop = pure(1); c.carry = pure(3); c.delivery = toDepot(depot);
  assert.deepEqual(demand(s).coverage, expected);
  c.carry = c.delivery = c.intent = null; add(depot.stock, pure(3));
  assert.equal(demand(s).available, 3);
  assert.equal(demand(s).coverage.stockTransit, 0);
});

test('deliveries forecast a single blend at each depot and reject rerouted loads until a valid destination is known', () => {
  const s = createGame(74219), depot = at(s.sites.surface, 8, 10);
  for (const [i, carry] of [pure(3), other(1)].entries()) Object.assign(s.crew[i], { carry, delivery: toDepot(depot) });
  assert.equal(demand(s).available, 0);
  assert.equal(demand(s, total).available, 4);
  depot.stock = pure(2);
  assert.equal(demand(s).available, 0);
  setDepotOreFilter(s, 'surface', 8, 10, 'miststone');
  assert.equal(demand(s).available, 5);
  assert.equal(demand(s).coverage.stockTransit, 3);
  depot.stock = other(2);
  assert.equal(demand(s).available, 0);
});

test('an area skips unlike seams and counts a matching promise only once across orders', () => {
  const s = createGame(74219);
  const preview = previewExtractionArea(s, area.site, area.from, area.to, 'stock', undefined, 3, 0, 'ore', policy);
  assert.deepEqual(preview.targets.map(t => t.y), [10, 11]);
  assert.equal(s.extractionOrders, undefined);
  assert.ok(executeAction(s, 'extraction.area', area).ok);
  assert.ok(order(s, 'surface', 4, 14, 'mine', null, 0).ok);
  assert.equal(demand(s, total).coverage.mining, 5);
  assert.equal(demand(s).coverage.mining, 0);
  startRecording(s);
  updateExtractionOrders(s, { order, cancelJob });
  const records = s.extractionOrders.orders;
  assert.equal(records.filter(o => o.jobId).length, 1);
  const waiting = records.find(o => !o.jobId);
  assert.equal(observe(s).entities[waiting.id].derived.state, 'waiting_stock');
  assert.equal(demand(s).coverage.mining, 5);
  const event = trace(s).find(r => r.event?.id === 'extraction.order.scheduled').event;
  assert.equal(event.stockDemand.mineral, policy.mineral);
  const job = s.jobs.find(j => j.id === event.job);
  s.jobs.push(structuredClone(job), { ...job, id: 'other' });
  assert.equal(demand(s).coverage.mining, 5);
});

test('agent and player grade selection agree and typed deltas reconstruct a reloadable order', () => {
  const s = createGame(74219), twin = deserialize(serialize(s)), initial = serialize(s);
  const bind = controlBindings(() => s);
  startRecording(s);
  assert.ok(bind.configureExtractionOrder(s, 'surface', 4, 11, 'stock', undefined, 3, 0, policy).ok);
  assert.ok(createAgentInterface(() => twin).act('extraction.configure', { ...cell, mode: 'stock', priority: 3, stock: policy }).ok);
  assert.ok(serialize(s) === serialize(twin));
  stopRecording(s);
  const rows = trace(s), snap = structuredClone(rows[0].observation), replay = deserialize(initial);
  assert.ok(rows.some(r => r.changes?.some(c => c.system === 'extraction_orders')));
  for (const row of rows) {
    if (row.kind === 'action.requested') assert.ok(executeAction(replay, row.action.id, row.action.args).ok);
    for (const change of row.changes ?? []) {
      const path = [change.entity, ...change.path], key = path.pop();
      const owner = path.reduce((parent, name) => parent[name], snap.entities);
      if (change.op === 'remove') delete owner[key]; else owner[key] = change.value;
    }
  }
  assert.ok(isDeepStrictEqual(snap, observe(s)));
  assert.ok(serialize(replay) === serialize(s));
  assert.ok(serialize(deserialize(serialize(s))) === serialize(s));
});

test('reserving one unit of a covered pure target releases just one new finite mining job', () => {
  const s = createGame(74219), depot = at(s.sites.surface, 8, 10);
  add(depot.stock, pure(5));
  assert.ok(executeAction(s, 'extraction.area', area).ok);
  const records = s.extractionOrders.orders;
  updateExtractionOrders(s, { order, cancelJob });
  assert.ok(records.every(r => !r.jobId));
  assert.ok(executeAction(s, 'depot.reserve', { site: 'surface', x: 8, y: 10, resource: 'ore', minimum: 1 }).ok);
  assert.equal(demand(s).missing, 1);
  updateExtractionOrders(s, { order, cancelJob });
  assert.equal(records.filter(r => r.jobId).length, 1);
  assert.equal(demand(s).coverage.mining, 5);
  assert.equal(demand(s).available, 9);
  assert.equal(depot.stock.ore, 5);
  assert.equal(at(s.sites.surface, 4, 14).terrain, 'ore');
});

test('the policy sees only the matching share of actual inbound jobs and never extracts a grade from a blend', () => {
  const s = createGame(74219);
  const arrival = (id, materials) => ({ id, kind: 'unloadCargo', site: 'surface', materials, sources: [], cost: { ore: 10 } });
  s.jobs.push(arrival('pure', pure(2)), arrival('blend', add(pure(1), other(1))), arrival('wrong', other(3)));
  assert.equal(demand(s).coverage.inbound, 2);
  assert.equal(demand(s, total).coverage.inbound, 7);
});
