import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame } from '../src/simulation.js';
import { constructionExtractionDemand, constructionExtractionSummary, CONSTRUCTION_EXTRACTION_RULES } from '../src/construction-extraction.js';
import { constructionMaterialDeliveries, constructionStockTransit, constructionProductionDemand } from '../src/construction-demand.js';
import { createConstructionPlan } from '../src/construction-plans.js';
import { initializeProduction, setProductionOrder } from '../src/production.js';
import { initializeStorage } from '../src/inventory.js';
import { setDepotHold, setDepotReserve, setPileHold } from '../src/storage.js';
import { setProductionLinks } from '../src/production-links.js';
import { positionOf, tileAt, tileEntityId } from '../src/spatial.js';

// Focused ownership and arithmetic checks. No ordinary simulation ticks.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function clear(tile) {
  Object.assign(tile, { terrain: 'ground', building: null, drop: null });
  for (const key of ['fire', 'deposit', 'verticalLink', 'cable', 'pipe', 'waterPipe', 'machine']) delete tile[key];
}
function fixture() {
  const s = createGame(1311), site = s.sites.surface;
  for (const current of Object.values(s.sites)) for (const tile of current.tiles) {
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
    if (tile.machine) Object.assign(tile.machine, { input: {}, output: {}, batch: {}, enabled: false, progress: 0 });
  }
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 17; x++) clear(tileAt(site, { x, y, z: 0 }));
  for (const crew of s.crew) Object.assign(crew, { site: 'surface', carry: null, delivery: null, intent: null, job: null });
  s.jobs = [];
  return { s, site };
}
function machine(f, x = 14, building = 'refinery', site = f.site, z = 0) {
  const tile = tileAt(site, { x, y: 13, z }); clear(tile);
  Object.assign(tile, { terrain: 'floor', building, hp: 100, powered: true });
  initializeStorage(tile); initializeProduction(f.s);
  const result = setProductionOrder(f.s, site.id, x, 13, 'construction', 0, z);
  assert.equal(result.ok, true, result.message);
  return tile;
}
function depot(f, x = 11, y = 13, building = 'stockpile') {
  const tile = tileAt(f.site, { x, y, z: 0 }); clear(tile);
  Object.assign(tile, { terrain: 'floor', building }); delete tile.storage; initializeStorage(tile); return tile;
}
function plan(f, building = 'floor', x = 12, y = 13) {
  const tile = tileAt(f.site, { x, y, z: 0 }); clear(tile);
  if (building !== 'floor') tile.terrain = 'floor';
  const result = createConstructionPlan(f.s, f.site.id, x, y, building, 0);
  assert.equal(result.ok, true, result.message); return result.plan;
}
function claim(crew, source, kind, target, destination, items) {
  crew.carry = crew.delivery = null;
  crew.intent = { type: 'haul', target: positionOf(source), source: kind, items, destination: { kind: destination, target: positionOf(target) } };
}
const demand = f => constructionExtractionDemand(f.s, f.site.id);
const operating = (f, tile) => f.s.jobs.push({ id: 'operate-test', kind: 'operate', building: tile.building, site: f.site.id, ...positionOf(tile) });

test('ore budget is detached, pure, empty for unknown sites and does not initialize registries', () => {
  const f = fixture(), before = digest(f.s), budget = demand(f);
  assert.deepEqual(CONSTRUCTION_EXTRACTION_RULES, { schema: 1, resource: 'ore', mode: 'construction' });
  assert.deepEqual(constructionExtractionSummary(budget), { oreRequired: 0, oreAvailable: 0, oreMissing: 0, refineries: 0, plans: 0 });
  assert.deepEqual(constructionExtractionDemand(f.s, 'missing'), budget);
  budget.coverage.stock = 999; budget.plans.push('invented'); budget.refineries.push('invented');
  assert.equal(digest(f.s), before); assert.equal(f.s.constructionPlans, undefined);
});

test('pending alloy and opted-in component production determine finite ore demand', () => {
  const f = fixture(); plan(f, 'battery');
  let budget = demand(f); assert.equal(budget.alloyMissing, 4); assert.equal(budget.required, 2); assert.deepEqual(budget.refineries, []);
  const ref = machine(f), fab = machine(f, 15, 'fabricator');
  budget = demand(f); assert.equal(budget.alloyMissing, 7); assert.equal(budget.batches, 4); assert.equal(budget.required, 4);
  assert.deepEqual(budget.refineries, [tileEntityId('surface', ref.x, ref.y, ref.z)]);
  fab.machine.input = { alloy: 3 }; assert.equal(demand(f).required, 2);
  ref.machine.output = { alloy: 4 }; assert.equal(demand(f).required, 0);
});

test('disabled machines and other production modes contribute no construction input buffer', () => {
  const f = fixture(); plan(f, 'battery'); const a = machine(f), b = machine(f, 15);
  a.machine.input = b.machine.input = { ore: 8 }; a.machine.enabled = false; b.machine.order.mode = 'continuous';
  const budget = demand(f); assert.deepEqual(budget.refineries, []); assert.equal(budget.bufferOre, 0); assert.equal(budget.missing, 2);
});

test('fractional buffers remain separate and the largest usable fractions get topped up first', () => {
  const f = fixture(); plan(f); const a = machine(f), b = machine(f, 15);
  a.machine.input = { ore: 0.5 }; b.machine.input = { ore: 0.5 };
  let budget = demand(f); assert.equal(budget.bufferOre, 1); assert.equal(budget.bufferReadyBatches, 0); assert.equal(budget.bufferTopups, 0.5); assert.equal(budget.required, 0.5);
  a.machine.input.ore = 0.25; b.machine.input.ore = 0.75;
  budget = demand(f); assert.equal(budget.bufferTopups, 0.75); assert.equal(budget.required, 0.25);
});

test('whole buffers offset batches without treating surplus fractions as public ore', () => {
  const f = fixture(); plan(f, 'battery'); const a = machine(f), b = machine(f, 15);
  a.machine.input = { ore: 1.25 }; b.machine.input = { ore: 0.5 };
  let budget = demand(f); assert.equal(budget.bufferReadyBatches, 1); assert.equal(budget.bufferTopups, 0.5); assert.equal(budget.required, 0.5); assert.equal(budget.available, 0);
  a.machine.input.ore = 1000000000.25;
  budget = demand(f); assert.equal(budget.bufferReadyBatches, 2); assert.equal(budget.bufferTopups, 0); assert.equal(budget.required, 0);
});

test('an unpaid queued alloy promise consumes its own backing exactly once', () => {
  const f = fixture(); plan(f, 'battery'); const ref = machine(f); ref.machine.input = { ore: 1 }; operating(f, ref);
  let budget = demand(f); assert.equal(budget.alloyMissing, 2); assert.equal(budget.bufferOre, 0); assert.equal(budget.required, 1);
  ref.machine.input.ore = 2;
  budget = demand(f); assert.equal(budget.bufferOre, 1); assert.equal(budget.required, 0);
});

test('paid batch ore never becomes input or public credit and does not subtract fresh input twice', () => {
  const f = fixture(); plan(f, 'battery'); const ref = machine(f); ref.machine.batch = { ore: 1 }; operating(f, ref);
  let budget = demand(f); assert.equal(budget.alloyMissing, 2); assert.equal(budget.bufferOre, 0); assert.equal(budget.required, 1); assert.equal(budget.available, 0);
  ref.machine.input = { ore: 0.5 };
  budget = demand(f); assert.equal(budget.bufferOre, 0.5); assert.equal(budget.required, 0.5);
});

test('public stock imports output and loose ore preserve holds reserves and existing claims', () => {
  const f = fixture(); plan(f, 'battery'); const ref = machine(f), stock = depot(f), dock = depot(f, 10, 14, 'dock'), loose = tileAt(f.site, { x: 16, y: 14, z: 0 });
  stock.stock = { ore: 5 }; dock.imports = { ore: 2 }; ref.machine.output = { ore: 3 }; loose.drop = { ore: 4 };
  setDepotReserve(f.s, 'surface', stock.x, stock.y, 'ore', 2);
  let budget = demand(f); assert.deepEqual(budget.coverage, { stock: 5, stockTransit: 0, output: 3, loose: 4, inbound: 0, mining: 0 });
  setDepotHold(f.s, 'surface', stock.x, stock.y, 'ore', true); setPileHold(f.s, 'surface', loose.x, loose.y, 'ore', true);
  budget = demand(f); assert.equal(budget.coverage.stock, 2); assert.equal(budget.coverage.loose, 0);
});

test('unpicked and carried stock deliveries replace their source ore once', () => {
  const f = fixture(), source = depot(f), target = depot(f, 10, 14), crew = f.s.crew[0]; source.stock = { ore: 5 };
  claim(crew, source, 'stock', target, 'stock', { ore: 3 });
  let budget = demand(f); assert.equal(budget.coverage.stock, 2); assert.equal(budget.coverage.stockTransit, 3); assert.equal(budget.available, 5);
  source.stock.ore = 2; crew.carry = { ore: 3 }; crew.delivery = { kind: 'stock', target: positionOf(target) }; crew.intent.items.ore = 500;
  budget = demand(f); assert.equal(budget.coverage.stock, 2); assert.equal(budget.coverage.stockTransit, 3); assert.equal(budget.available, 5);
});

test('output and loose collection claims transfer public ore to their destination once', () => {
  const f = fixture(), ref = machine(f), target = depot(f), loose = tileAt(f.site, { x: 16, y: 14, z: 0 });
  ref.machine.output = { ore: 3 }; loose.drop = { ore: 2 };
  claim(f.s.crew[0], ref, 'output', target, 'stock', { ore: 2 });
  claim(f.s.crew[1], loose, 'drop', target, 'stock', { ore: 1 });
  const budget = demand(f); assert.equal(budget.coverage.output, 1); assert.equal(budget.coverage.loose, 1); assert.equal(budget.coverage.stockTransit, 3); assert.equal(budget.available, 5);
});

test('uncollected input arrivals belong to their exact refinery and carried cargo supersedes stale intent', () => {
  const f = fixture(); plan(f); const ref = machine(f), source = depot(f), crew = f.s.crew[0]; source.stock = { ore: 0.5 }; ref.machine.input = { ore: 0.25 };
  claim(crew, source, 'stock', ref, 'input', { ore: 0.5 });
  let budget = demand(f); assert.equal(budget.bufferOre, 0.75); assert.equal(budget.required, 0.25); assert.equal(budget.available, 0);
  source.stock = {}; crew.carry = { ore: 0.5 }; crew.delivery = { kind: 'input', target: positionOf(ref) }; crew.intent.items.ore = 100;
  budget = demand(f); assert.equal(budget.bufferOre, 0.75); assert.equal(budget.required, 0.25); assert.equal(budget.available, 0);
});

test('finite physical sources cap duplicate stale ore claims and route constraints reject unpicked input', () => {
  const f = fixture(); plan(f); const ref = machine(f), source = depot(f); source.stock = { ore: 0.5 };
  claim(f.s.crew[0], source, 'stock', ref, 'input', { ore: 10 }); claim(f.s.crew[1], source, 'stock', ref, 'input', { ore: 10 });
  assert.equal(demand(f).bufferOre, 0.5);
  setProductionLinks(f.s, 'surface', ref.x, ref.y, [], null);
  claim(f.s.crew[0], source, 'stock', ref, 'input', { ore: 0.5 });
  assert.equal(demand(f).bufferOre, 0);
  f.s.crew[0].carry = { ore: 0.5 }; f.s.crew[0].delivery = { kind: 'input', target: positionOf(ref) };
  assert.equal(demand(f).bufferOre, 0.5);
});

test('destination reserves consume cumulative arrivals before exposing public surplus', () => {
  const f = fixture(), target = depot(f); target.stock = { ore: 1 }; setDepotReserve(f.s, 'surface', target.x, target.y, 'ore', 4);
  for (const crew of f.s.crew.slice(0, 2)) { crew.carry = { ore: 2 }; crew.delivery = { kind: 'stock', target: positionOf(target) }; }
  let budget = demand(f); assert.equal(budget.coverage.stock, 0); assert.equal(budget.coverage.stockTransit, 1); assert.equal(budget.available, 1);
  setDepotHold(f.s, 'surface', target.x, target.y, 'ore', true); budget = demand(f); assert.equal(budget.coverage.stockTransit, 0);
});

test('source reserves prevent an unpicked request from creating eligible ore delivery', () => {
  const f = fixture(), source = depot(f), target = depot(f, 10, 14); source.stock = { ore: 3 }; setDepotReserve(f.s, 'surface', source.x, source.y, 'ore', 2);
  claim(f.s.crew[0], source, 'stock', target, 'stock', { ore: 2 });
  const budget = demand(f); assert.equal(budget.coverage.stockTransit, 0); assert.equal(budget.available, 0);
});

test('shared delivery exports retain alloy/component defaults and detach nested destinations', () => {
  const f = fixture(), source = depot(f), target = depot(f, 10, 14); source.stock = { alloy: 3, components: 1, ore: 8 };
  claim(f.s.crew[0], source, 'stock', target, 'stock', { alloy: 2, components: 1, ore: 4 });
  const before = digest(f.s), deliveries = constructionMaterialDeliveries(f.s, 'surface');
  assert.deepEqual(deliveries[0].items, { alloy: 2, components: 1 });
  assert.deepEqual(constructionStockTransit(f.s, 'surface', deliveries), { alloy: 2, components: 1 });
  assert.deepEqual(constructionProductionDemand(f.s, 'surface').available, { alloy: 3, components: 1 });
  deliveries[0].destination.target.x = 99; deliveries[0].items.alloy = 99;
  assert.equal(digest(f.s), before); assert.deepEqual(constructionMaterialDeliveries(f.s, 'missing', ['ore']), []);
});

test('inbound ore counts actual freight owners and excludes outgoing raw requests', () => {
  const f = fixture(); f.s.jobs.push({ id: 'unload-test', site: 'surface', kind: 'unloadCargo', cost: { ore: 100 }, materials: { ore: 1 }, sources: [{ items: { ore: 3 } }] }, { id: 'foreign', site: 'foreign', kind: 'unloadCargo', materials: { ore: 50 }, sources: [] }, { id: 'outgoing', site: 'surface', kind: 'loadCargo', materials: { ore: 99 }, sources: [] });
  f.s.crew[0].carry = { ore: 2 }; f.s.crew[0].delivery = { kind: 'job', job: 'unload-test' };
  const budget = demand(f); assert.equal(budget.coverage.inbound, 6); assert.equal(budget.available, 6);
});

test('mining promises use finite current output and deduplicate job and tile identities', () => {
  const f = fixture(), ore = tileAt(f.site, { x: 16, y: 14, z: 0 }), rock = tileAt(f.site, { x: 17, y: 14, z: 0 }), seam = tileAt(f.site, { x: 16, y: 15, z: 0 });
  ore.terrain = 'ore'; rock.terrain = 'rock'; seam.deposit = { resource: 'ore', remaining: 1 };
  const job = (id, tile, site = 'surface') => ({ id, site, kind: 'mine', ...positionOf(tile) });
  f.s.jobs.push(job('mine-a', ore), job('mine-b', rock), job('mine-c', seam), job('mine-duplicate-cell', ore), job('mine-a', seam), job('foreign', rock, 'foreign'));
  assert.equal(demand(f).coverage.mining, 8);
  seam.deposit.remaining = 0; ore.terrain = 'ground'; assert.equal(demand(f).coverage.mining, 2);
});

test('changed associated sources and missing cells cannot promise replacement ore', () => {
  const f = fixture(), tile = tileAt(f.site, { x: 16, y: 14, z: 0 }); tile.terrain = 'rock';
  const job = { id: 'mine-associated', site: 'surface', kind: 'mine', ...positionOf(tile) }; f.s.jobs.push(job, { id: 'missing', site: 'surface', kind: 'mine', x: -1, y: -1, z: 0 });
  f.s.extractionOrders = { schema: 1, orders: [{ id: 'selected', jobId: job.id, site: 'surface', source: 'deposit', kind: 'ore', ...positionOf(tile) }] };
  assert.equal(demand(f).coverage.mining, 0);
  tile.deposit = { resource: 'ore', remaining: 2 }; assert.equal(demand(f).coverage.mining, 2);
  f.s.extractionOrders.orders[0].x--; assert.equal(demand(f).coverage.mining, 0);
});

test('upper-deck buffers and promises retain distinct stable tile identities', () => {
  const f = fixture(); plan(f);
  f.site.levels.push({ z: 1, name: 'Deck 1' });
  for (let y = 0; y < f.site.size; y++) for (let x = 0; x < f.site.size; x++) f.site.tiles.push({ x, y, z: 1, terrain: 'floor', building: null, hp: 100, drop: null });
  const lower = machine(f), upper = machine(f, 14, 'refinery', f.site, 1); lower.machine.input = { ore: 0.25 }; upper.machine.input = { ore: 0.75 };
  const budget = demand(f); assert.deepEqual(budget.refineries, [tileEntityId('surface', 14, 13, 0), tileEntityId('surface', 14, 13, 1)]); assert.equal(budget.required, 0.25);
});
