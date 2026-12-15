import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame } from '../src/simulation.js';
import { EXTRACTION_STOCK_RULES, extractionSupplyBudget, extractionStockDemand } from '../src/extraction-stock.js';
import { constructionExtractionDemand } from '../src/construction-extraction.js';
import { constructionMaterialDeliveries } from '../src/construction-demand.js';
import { createConstructionPlan } from '../src/construction-plans.js';
import { initializeStorage } from '../src/inventory.js';
import { initializeProduction, setProductionOrder } from '../src/production.js';
import { setDepotHold, setDepotReserve, setPileHold } from '../src/storage.js';
import { setProductionLinks } from '../src/production-links.js';
import { positionOf, tileAt } from '../src/spatial.js';

// Synthetic custody boundaries only; no ordinary simulation ticks.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const coverage = () => ({ stock: 0, stockTransit: 0, output: 0, loose: 0, inbound: 0, mining: 0 });
function clear(tile) {
  Object.assign(tile, { terrain: 'ground', building: null, drop: null });
  for (const key of ['fire', 'deposit', 'verticalLink', 'cable', 'pipe', 'waterPipe', 'machine']) delete tile[key];
}
function fixture() {
  const s = createGame(1321), site = s.sites.surface;
  for (const current of Object.values(s.sites)) for (const tile of current.tiles) {
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
    if (tile.machine) Object.assign(tile.machine, { input: {}, output: {}, batch: {}, enabled: false, progress: 0 });
  }
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 17; x++) clear(tileAt(site, { x, y, z: 0 }));
  for (const crew of s.crew) Object.assign(crew, { site: 'surface', carry: null, delivery: null, intent: null, job: null });
  s.jobs = []; return { s, site };
}
function installed(f, building, x = 11, y = 13, z = 0) {
  const tile = tileAt(f.site, { x, y, z }); clear(tile);
  Object.assign(tile, { terrain: 'floor', building, hp: 100, powered: true }); delete tile.storage; initializeStorage(tile); initializeProduction(f.s); return tile;
}
function claim(crew, source, kind, target, destination, items) {
  crew.carry = crew.delivery = null;
  crew.intent = { type: 'haul', target: positionOf(source), source: kind, items, destination: { kind: destination, target: positionOf(target) } };
}
const supply = (f, resource = 'ore') => extractionSupplyBudget(f.s, f.site.id, resource);
const mine = (f, id, tile, site = f.site.id) => f.s.jobs.push({ id, site, kind: 'mine', ...positionOf(tile) });

test('stock rules and empty detached budgets are pure with no registry initialization', () => {
  const f = fixture(), before = digest(f.s);
  assert.deepEqual(EXTRACTION_STOCK_RULES, { schema: 2, mode: 'stock', resources: ['ore', 'ice'], minerals: ['miststone', 'emberite', 'duskshale', 'starfall'], maxTarget: 1000 });
  assert.equal(Object.isFrozen(EXTRACTION_STOCK_RULES.resources), true);
  const budget = supply(f); assert.deepEqual(budget, { coverage: coverage(), available: 0 });
  assert.deepEqual(extractionSupplyBudget(f.s, 'missing', 'ore'), budget);
  assert.deepEqual(extractionSupplyBudget(f.s, 'surface', 'alloy'), budget);
  budget.coverage.stock = 99; assert.equal(digest(f.s), before); assert.equal(f.s.extractionOrders, undefined);
});

test('usable target shortage responds to withdrawals and clamps covered surplus', () => {
  const f = fixture(), source = installed(f, 'stockpile'), stock = { resource: 'ore', target: 5 }; source.stock = { ore: 3 };
  let budget = extractionStockDemand(f.s, 'surface', stock); assert.equal(budget.available, 3); assert.equal(budget.missing, 2);
  source.stock.ore = 8; budget = extractionStockDemand(f.s, 'surface', stock); assert.equal(budget.missing, 0);
  source.stock.ore = 1; assert.equal(extractionStockDemand(f.s, 'surface', stock).missing, 4);
  budget.target = 100; budget.coverage.stock = 900; assert.deepEqual(stock, { resource: 'ore', target: 5 }); assert.equal(source.stock.ore, 1);
  assert.equal(extractionStockDemand(f.s, 'missing', stock).missing, 5);
});

for (const resource of ['ore', 'ice']) test(`${resource} public pools retain holds reserves and resource identity`, () => {
  const f = fixture(), source = installed(f, 'stockpile'), dock = installed(f, 'dock', 10, 14), machine = installed(f, 'refinery', 14), loose = tileAt(f.site, { x: 16, y: 14, z: 0 });
  source.stock = { [resource]: 5 }; dock.imports = { [resource]: 2 }; machine.machine.output = { [resource]: 3 }; loose.drop = { [resource]: 4 };
  setDepotReserve(f.s, 'surface', source.x, source.y, resource, 2);
  assert.deepEqual(supply(f, resource).coverage, { stock: 5, stockTransit: 0, output: 3, loose: 4, inbound: 0, mining: 0 });
  assert.equal(supply(f, resource === 'ore' ? 'ice' : 'ore').available, 0);
  setDepotHold(f.s, 'surface', source.x, source.y, resource, true); setPileHold(f.s, 'surface', loose.x, loose.y, resource, true);
  assert.equal(supply(f, resource).available, 5);
});

for (const resource of ['ore', 'ice']) test(`${resource} unpicked and carried stock parcels replace their origin once`, () => {
  const f = fixture(), source = installed(f, 'stockpile'), target = installed(f, 'stockpile', 10, 14), crew = f.s.crew[0]; source.stock = { [resource]: 5 };
  claim(crew, source, 'stock', target, 'stock', { [resource]: 3 });
  let budget = supply(f, resource); assert.equal(budget.coverage.stock, 2); assert.equal(budget.coverage.stockTransit, 3); assert.equal(budget.available, 5);
  source.stock[resource] = 2; crew.carry = { [resource]: 3 }; crew.delivery = { kind: 'stock', target: positionOf(target) }; crew.intent.items[resource] = 999;
  budget = supply(f, resource); assert.equal(budget.available, 5); assert.equal(budget.coverage.stockTransit, 3);
});

test('finite sources and reserve permissions cap unpicked ore requests', () => {
  const f = fixture(), source = installed(f, 'stockpile'), target = installed(f, 'stockpile', 10, 14); source.stock = { ore: 2 };
  claim(f.s.crew[0], source, 'stock', target, 'stock', { ore: 10 }); claim(f.s.crew[1], source, 'stock', target, 'stock', { ore: 10 });
  assert.equal(supply(f).available, 2);
  setDepotReserve(f.s, 'surface', source.x, source.y, 'ore', 1);
  claim(f.s.crew[0], source, 'stock', target, 'stock', { ore: 2 });
  assert.equal(supply(f).coverage.stockTransit, 0);
});

test('input-bound ore and ice plus paid batches never become public usable stock', () => {
  const f = fixture(), source = installed(f, 'stockpile'), ref = installed(f, 'refinery', 14), ice = installed(f, 'iceProcessor', 15);
  source.stock = { ore: 2, ice: 3 }; ref.machine.input = { ore: 7 }; ref.machine.batch = { ore: 1 }; ice.machine.input = { ice: 8 }; ice.machine.batch = { ice: 2 };
  claim(f.s.crew[0], source, 'stock', ref, 'input', { ore: 2 }); claim(f.s.crew[1], source, 'stock', ice, 'input', { ice: 3 });
  assert.equal(supply(f).available, 0); assert.equal(supply(f, 'ice').available, 0);
  source.stock = {}; f.s.crew[0].carry = { ore: 2 }; f.s.crew[0].delivery = { kind: 'input', target: positionOf(ref) };
  f.s.crew[1].carry = { ice: 3 }; f.s.crew[1].delivery = { kind: 'input', target: positionOf(ice) };
  assert.equal(supply(f).available, 0); assert.equal(supply(f, 'ice').available, 0);
});

test('output and loose collection claims move ore credit into stock transit once', () => {
  const f = fixture(), target = installed(f, 'stockpile'), machine = installed(f, 'refinery', 14), loose = tileAt(f.site, { x: 16, y: 14, z: 0 }); machine.machine.output = { ore: 3 }; loose.drop = { ore: 2 };
  claim(f.s.crew[0], machine, 'output', target, 'stock', { ore: 2 }); claim(f.s.crew[1], loose, 'drop', target, 'stock', { ore: 1 });
  const budget = supply(f); assert.equal(budget.coverage.output, 1); assert.equal(budget.coverage.loose, 1); assert.equal(budget.coverage.stockTransit, 3); assert.equal(budget.available, 5);
});

test('output links forbid unpicked transit but actual carried ore retains custody', () => {
  const f = fixture(), target = installed(f, 'stockpile'), machine = installed(f, 'refinery', 14), crew = f.s.crew[0]; machine.machine.output = { ore: 3 };
  setProductionLinks(f.s, 'surface', machine.x, machine.y, null, []);
  claim(crew, machine, 'output', target, 'stock', { ore: 2 }); assert.equal(supply(f).coverage.stockTransit, 0);
  machine.machine.output.ore = 1; crew.carry = { ore: 2 }; crew.delivery = { kind: 'stock', target: positionOf(target) };
  assert.equal(supply(f).coverage.stockTransit, 2); assert.equal(supply(f).available, 3);
});

test('cumulative ice arrivals refill destination reserves before creating usable surplus', () => {
  const f = fixture(), target = installed(f, 'stockpile'); target.stock = { ice: 1 }; setDepotReserve(f.s, 'surface', target.x, target.y, 'ice', 4);
  for (const crew of f.s.crew.slice(0, 2)) { crew.carry = { ice: 2 }; crew.delivery = { kind: 'stock', target: positionOf(target) }; }
  assert.equal(supply(f, 'ice').available, 1); setDepotHold(f.s, 'surface', target.x, target.y, 'ice', true); assert.equal(supply(f, 'ice').available, 0);
});

test('actual inbound freight counts once while outgoing and paid construction parcels do not', () => {
  const f = fixture(); f.s.jobs.push(
    { id: 'unload', site: 'surface', kind: 'unloadCargo', cost: { ore: 500, ice: 500 }, materials: { ore: 1, ice: 2 }, sources: [{ items: { ore: 3, ice: 4 } }] },
    { id: 'foreign', site: 'other', kind: 'unloadCargo', materials: { ore: 50, ice: 50 }, sources: [] },
    { id: 'outgoing', site: 'surface', kind: 'loadCargo', materials: { ore: 50, ice: 50 }, sources: [] },
    { id: 'paid', site: 'surface', kind: 'build', materials: { ore: 50, ice: 50 }, sources: [] });
  f.s.crew[0].carry = { ore: 2, ice: 3 }; f.s.crew[0].delivery = { kind: 'job', job: 'unload' };
  assert.equal(supply(f).available, 6); assert.equal(supply(f, 'ice').available, 9);
});

test('manual finite mine promises include current ore ice and volatile outputs only once', () => {
  const f = fixture(), ore = tileAt(f.site, { x: 16, y: 14, z: 0 }), ice = tileAt(f.site, { x: 17, y: 14, z: 0 }), volatile = tileAt(f.site, { x: 16, y: 15, z: 0 });
  ore.deposit = { resource: 'ore', remaining: 1 }; ice.deposit = { resource: 'ice', remaining: 2 }; volatile.building = 'volatile';
  mine(f, 'ore', ore); mine(f, 'ice', ice); mine(f, 'volatile', volatile); mine(f, 'duplicate-cell', ice); mine(f, 'ice', volatile); mine(f, 'foreign', ice, 'foreign');
  assert.equal(supply(f).coverage.mining, 1); assert.equal(supply(f, 'ice').coverage.mining, 14);
  ice.deposit.remaining = 0; volatile.building = null; assert.equal(supply(f, 'ice').coverage.mining, 0);
});

test('associated changed or missing mining sources never promise replacement material', () => {
  const f = fixture(), tile = tileAt(f.site, { x: 16, y: 14, z: 0 }); tile.terrain = 'rock'; mine(f, 'selected', tile);
  f.s.jobs.push({ id: 'missing', kind: 'mine', site: 'surface', x: -1, y: -1, z: 0 });
  f.s.extractionOrders = { schema: 1, orders: [{ id: 'order', jobId: 'selected', site: 'surface', source: 'deposit', kind: 'ore', ...positionOf(tile) }] };
  assert.equal(supply(f).coverage.mining, 0);
  tile.deposit = { resource: 'ore', remaining: 2 }; assert.equal(supply(f).coverage.mining, 2);
  f.s.extractionOrders.orders[0].z = 1; assert.equal(supply(f).coverage.mining, 0);
});

test('equal coordinates on different decks remain distinct mine promises', () => {
  const f = fixture(), lower = tileAt(f.site, { x: 16, y: 14, z: 0 }); lower.terrain = 'ore';
  f.site.levels.push({ z: 1, name: 'Deck 1' });
  for (let y = 0; y < f.site.size; y++) for (let x = 0; x < f.site.size; x++) f.site.tiles.push({ x, y, z: 1, terrain: 'floor', building: null, hp: 100, drop: null });
  const upper = tileAt(f.site, { x: 16, y: 14, z: 1 }); upper.terrain = 'rock'; mine(f, 'lower', lower); mine(f, 'upper', upper);
  assert.equal(supply(f).coverage.mining, 7);
});

test('shared construction coverage reuses deliveries while preserving per-refinery fractions', () => {
  const f = fixture(), source = installed(f, 'stockpile'), a = installed(f, 'refinery', 14), b = installed(f, 'refinery', 15);
  for (const tile of [a, b]) assert.equal(setProductionOrder(f.s, 'surface', tile.x, tile.y, 'construction', 0, tile.z).ok, true);
  assert.equal(createConstructionPlan(f.s, 'surface', 12, 13, 'floor', 0).ok, true);
  a.machine.input = { ore: 0.5 }; b.machine.input = { ore: 0.5 }; source.stock = { ore: 2 };
  const before = digest(f.s), deliveries = constructionMaterialDeliveries(f.s, 'surface', ['ore']);
  const stock = extractionSupplyBudget(f.s, 'surface', 'ore', deliveries), construction = constructionExtractionDemand(f.s, 'surface');
  assert.deepEqual(construction.coverage, stock.coverage); assert.equal(construction.available, stock.available); assert.equal(construction.required, 0.5); assert.equal(construction.bufferTopups, 0.5);
  assert.equal(digest(f.s), before);
});
