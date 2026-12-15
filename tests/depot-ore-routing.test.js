import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { createGame, at, pathTo, serialize, deserialize } from '../src/simulation.js';
import { add, initializeStorage, syncResources } from '../src/inventory.js';
import { assayedOre, oreLots } from '../src/ore-lots.js';
import { depotOreFilterStatus, oreGrade, ORE_FILTERS } from '../src/depot-ore-filters.js';
import { acceptsShipment, depotResourceUsage, setDepotOreFilter, setDepotHold, setDepotReserve, setDepotLimit } from '../src/storage.js';
import { haul } from '../src/industry.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, tileEntityId, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

const pos = t => ({ x: t.x, y: t.y, z: t.z ?? 0 });
const trace = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const mix = () => add(assayedOre('miststone', 3), assayedOre('starfall', 1));
const filter = (s, depot, rule) => assert.ok(setDepotOreFilter(s, 'surface', depot.x, depot.y, rule));

// Controlled logistics tests. Only the two depots compete for the same parcels.
function setup() {
  const s = createGame(), site = s.sites.surface, c = s.crew[0];
  s.jobs = [];
  for (const t of site.tiles) {
    if (t.machine) Object.assign(t.machine, { enabled: false, input: {}, output: {}, batch: {} });
    if (t.stock) t.stock = {};
    if (t.imports) t.imports = {};
    t.drop = null;
  }
  const a = at(site, 8, 10), b = at(site, 12, 10);
  b.building = 'stockpile'; b.hp = 100; delete b.machine;
  initializeStorage(b); b.stock = {};
  a.storage.priority = 4;
  b.storage.priority = 2;
  Object.assign(c, { intent: null, carry: null, delivery: null, x: 8, y: 8, z: 0 });
  c.labors.hauling = true;
  const step = () => haul(s, c, site, pathTo);
  function finish() {
    for (let i = 0; i < 40 && (c.intent || c.carry); i++) step();
    assert.ok(!c.intent && !c.carry);
  }
  return { s, site, a, b, c, step, finish };
}

test('single-grade and blend rules classify the entire shipment and wait for stale stock to clear', () => {
  const { s, a } = setup();
  const goods = [assayedOre('miststone', 1), assayedOre('emberite', 1), assayedOre('duskshale', 1),
    assayedOre('starfall', 1), { ore: 1 }, mix(), add({ ore: 1 }, assayedOre('emberite', 1))];
  assert.equal(oreGrade({}), null);
  for (const grade of ORE_FILTERS) {
    filter(s, a, grade);
    for (const parcel of goods) assert.equal(acceptsShipment(s, 'surface', a, parcel), oreGrade(parcel) === grade);
    assert.ok(acceptsShipment(s, 'surface', a, { alloy: 1 }));
  }
  a.stock = mix();
  filter(s, a, 'starfall');
  assert.deepEqual(depotOreFilterStatus(a.stock, a.storage.oreFilter), { rule: 'starfall', grade: 'mixed', matching: 0, rejected: 4 });
  assert.equal(acceptsShipment(s, 'surface', a, assayedOre('starfall', 1)), false);
  filter(s, a, null);
  assert.ok(acceptsShipment(s, 'surface', a, assayedOre('starfall', 1)));
});

test('rejected blend moves downhill proportionally, respecting holds, reserves, caps and claim space', () => {
  const { s, a, b, c, step, finish } = setup();
  a.stock = mix();
  filter(s, a, 'miststone');
  filter(s, b, 'mixed');
  setDepotHold(s, 'surface', a.x, a.y, 'ore', true);
  step(); assert.equal(c.intent, null);
  setDepotHold(s, 'surface', a.x, a.y, 'ore', false);
  setDepotReserve(s, 'surface', a.x, a.y, 'ore', 2);
  setDepotLimit(s, 'surface', b.x, b.y, 'ore', 1);
  step();
  assert.deepEqual(c.intent?.items, { ore: 1 });
  assert.equal(depotResourceUsage(s, 'surface', b, 'ore').free, 0);
  finish();
  assert.deepEqual(oreLots(a.stock), { miststone: 2.25, starfall: .75 });
  assert.deepEqual(oreLots(b.stock), { miststone: .75, starfall: .25 });
  setDepotLimit(s, 'surface', b.x, b.y, 'ore', null);
  step(); assert.equal(c.intent?.items.ore, 1); finish();
  assert.deepEqual(oreLots(a.stock), oreLots(b.stock));
  step(); assert.equal(c.intent, null);
});

test('a new rule at either end releases an incompatible uncollected claim, and no physical ore changes', () => {
  const { s, a, b, c, step } = setup();
  a.stock = mix();
  filter(s, a, 'miststone');
  step(); assert.equal(c.intent?.source, 'stock');
  startRecording(s);
  filter(s, b, 'starfall');
  assert.equal(c.intent, null);
  assert.ok(trace(s).some(r => r.event?.id === 'depot.ore_filter.pickup_cancelled' && r.event.actor === c.id));
  filter(s, b, 'mixed');
  step(); assert.equal(c.intent?.source, 'stock');
  filter(s, a, null);
  assert.equal(c.intent, null);
  assert.deepEqual(a.stock, mix());
  assert.equal(b.stock.ore, undefined);
});

test('changing a pile before pickup invalidates a pure offer, while a carried parcel reroutes intact', () => {
  const { s, site, a, b, c, step, finish } = setup();
  const pile = at(site, 8, 11);
  pile.drop = assayedOre('starfall', 1);
  filter(s, a, 'starfall'); filter(s, b, 'miststone');
  step(); assert.deepEqual(c.intent?.destination.target, pos(a));
  add(pile.drop, assayedOre('miststone', 1));
  step(); assert.equal(c.intent, null);
  assert.equal(pile.drop.ore, 2);
  filter(s, a, 'mixed');
  for (let i = 0; i < 20 && !c.carry; i++) step();
  assert.equal(c.carry?.ore, 2);
  filter(s, a, 'starfall'); filter(s, b, 'mixed');
  assert.deepEqual(oreLots(c.carry), { miststone: 1, starfall: 1 });
  finish();
  assert.deepEqual(oreLots(b.stock), { miststone: 1, starfall: 1 });
  assert.equal(a.stock.ore, undefined);
});

test('player and agent policies agree, replay, and reconstruct typed observations without a duplicate transition', () => {
  const s = createGame(), depot = at(s.sites.surface, 8, 10);
  add(depot.stock, mix()); syncResources(s);
  const initial = serialize(s), twin = deserialize(initial), replay = deserialize(initial);
  const bind = controlBindings(() => s), api = createAgentInterface(() => twin);
  const loc = { site: 'surface', ...pos(depot) }, id = tileEntityId('surface', 8, 10, 0);
  for (const invalid of ['any', 'constructor', [], { grade: 'starfall' }, 1]) {
    assert.equal(api.act('depot.ore_filter', { ...loc, filter: invalid }).ok, false);
  }
  assert.ok(initial === serialize(twin));
  startRecording(s);
  for (const rule of ['starfall', 'starfall', 'mixed', null]) {
    assert.ok(bind.setDepotOreFilter(s, 'surface', 8, 10, rule, 0).ok);
    assert.ok(api.act('depot.ore_filter', { ...loc, filter: rule }).ok);
    assert.ok(serialize(twin) === serialize(s));
    const status = observe(s).entities[id].derived?.depotOreFilter;
    if (rule) assert.equal(status.rejected, rule === 'mixed' ? 0 : 4);
    else assert.equal(status, undefined);
  }
  stopRecording(s);
  const rows = trace(s), snap = structuredClone(rows[0].observation);
  assert.equal(rows.filter(r => r.event?.id === 'depot.ore_filter.changed').length, 3);
  assert.ok(rows.some(r => r.changes?.some(change => change.system === 'depot_ore_filter' && change.entity === id)));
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
});
