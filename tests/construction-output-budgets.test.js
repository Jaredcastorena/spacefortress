import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, pathTo } from '../src/simulation.js';
import { constructionProductionDemand } from '../src/construction-demand.js';
import { extractionSupplyBudget } from '../src/extraction-stock.js';
import { constructionResources, constructionSupplyLocations, constructionSupplyPreview, reserveConstruction } from '../src/construction.js';
import { initializeStorage } from '../src/inventory.js';
import { initializeProduction } from '../src/production.js';
import { setProductionLinks } from '../src/production-links.js';
import { positionOf, tileAt } from '../src/spatial.js';

// Focused public budgets and native atomic payments; no simulation ticks.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function clear(tile) {
  Object.assign(tile, { terrain: 'ground', building: null, drop: null });
  for (const key of ['fire', 'deposit', 'verticalLink', 'cable', 'pipe', 'waterPipe', 'machine']) delete tile[key];
}
function fixture() {
  const s = createGame(1331), site = s.sites.surface;
  for (const current of Object.values(s.sites)) for (const tile of current.tiles) {
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
    if (tile.machine) Object.assign(tile.machine, { input: {}, output: {}, batch: {}, enabled: false, progress: 0 });
  }
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 17; x++) clear(tileAt(site, { x, y, z: 0 }));
  for (const crew of s.crew) Object.assign(crew, { site: 'surface', carry: null, delivery: null, intent: null, job: null });
  Object.assign(s.crew[0], { x: 14, y: 14, z: 0 }); s.jobs = [];
  return { s, site };
}
function installed(f, building, x = 14, y = 13) {
  const tile = tileAt(f.site, { x, y, z: 0 }); clear(tile);
  Object.assign(tile, { terrain: 'floor', building, hp: 100, powered: true }); delete tile.storage; initializeStorage(tile); initializeProduction(f.s); return tile;
}
const materials = f => constructionProductionDemand(f.s, 'surface');
const supply = (f, resource) => extractionSupplyBudget(f.s, 'surface', resource);
const reserve = (f, cost) => reserveConstruction(f.s, 'surface', 12, 13, cost, pathTo);
function claim(crew, source, target, items, kind = 'stock') {
  crew.intent = { type: 'haul', target: positionOf(source), source: 'output', items, destination: { kind, target: positionOf(target) } };
}

test('new paid output locations remain one explicit material forecast contribution', () => {
  const f = fixture(), ref = installed(f, 'refinery'), fab = installed(f, 'fabricator', 15); ref.machine.output = { alloy: 4 }; fab.machine.output = { components: 2 };
  assert.equal(constructionSupplyLocations(f.s, 'surface').filter(source => source.kind === 'output').length, 2);
  const before = digest(f.s), budget = materials(f);
  assert.deepEqual(budget.stock, { alloy: 0, components: 0 }); assert.deepEqual(budget.output, { alloy: 4, components: 2 }); assert.deepEqual(budget.available, { alloy: 4, components: 2 });
  budget.output.alloy = 999; assert.equal(digest(f.s), before);
});

test('stored material and raw extraction categories retain their original meanings', () => {
  const f = fixture(), stock = installed(f, 'stockpile', 11), dock = installed(f, 'dock', 10, 14), ref = installed(f, 'refinery'), loose = tileAt(f.site, { x: 16, y: 14, z: 0 });
  stock.stock = { alloy: 1, ore: 2, ice: 3 }; dock.imports = { alloy: 2, ore: 3, ice: 4 }; loose.drop = { alloy: 3, ore: 4, ice: 5 }; ref.machine.output = { alloy: 4, ore: 5, ice: 6 };
  const budget = materials(f); assert.equal(budget.stock.alloy, 6); assert.equal(budget.output.alloy, 4); assert.equal(budget.available.alloy, 10);
  assert.deepEqual(supply(f, 'ore').coverage, { stock: 5, stockTransit: 0, output: 5, loose: 4, inbound: 0, mining: 0 });
  assert.deepEqual(supply(f, 'ice').coverage, { stock: 7, stockTransit: 0, output: 6, loose: 5, inbound: 0, mining: 0 });
});

test('native output payment removes physical alloy and components from forecasts exactly once', () => {
  const f = fixture(), ref = installed(f, 'refinery'), fab = installed(f, 'fabricator', 15); ref.machine.output = { alloy: 4 }; fab.machine.output = { components: 2 };
  const cost = { alloy: 2, components: 1 }, sources = reserve(f, cost);
  assert.ok(sources); assert.equal(sources.length, 2); assert.ok(sources.every(source => source.kind === 'output'));
  assert.equal(ref.machine.output.alloy, 2); assert.equal(fab.machine.output.components, 1);
  f.s.jobs.push({ id: 'paid-budget', kind: 'build', building: 'battery', site: 'surface', x: 12, y: 13, z: 0, cost, sources, materials: {} });
  const budget = materials(f); assert.deepEqual(budget.available, { alloy: 2, components: 1 }); assert.deepEqual(budget.stock, { alloy: 0, components: 0 });
  assert.equal(sources.reduce((sum, source) => sum + (source.items.alloy || 0), 0), 2); assert.equal(sources.reduce((sum, source) => sum + (source.items.components || 0), 0), 1);
});

test('native raw output payment lowers ore and ice supply without counting its paid parcel', () => {
  const f = fixture(), ref = installed(f, 'refinery'); ref.machine.output = { ore: 5, ice: 4 }; ref.machine.input = { ore: 9 }; ref.machine.batch = { ore: 1 };
  const sources = reserve(f, { ore: 3, ice: 2 }); assert.ok(sources); assert.equal(sources.length, 1); assert.equal(sources[0].kind, 'output');
  f.s.jobs.push({ id: 'paid-raw-budget', kind: 'build', building: 'floor', site: 'surface', x: 12, y: 13, z: 0, cost: { ore: 3, ice: 2 }, sources, materials: {} });
  for (const resource of ['ore', 'ice']) { const budget = supply(f, resource); assert.equal(budget.coverage.stock, 0); assert.equal(budget.coverage.output, 2); assert.equal(budget.available, 2); }
  assert.equal(sources[0].items.ore, 3); assert.equal(sources[0].items.ice, 2); assert.equal(ref.machine.input.ore, 9); assert.equal(ref.machine.batch.ore, 1);
});

test('held output links block native payments but retain existing quantity forecasts', () => {
  const f = fixture(), ref = installed(f, 'refinery'); ref.machine.output = { alloy: 4, ore: 3, ice: 2 };
  assert.equal(setProductionLinks(f.s, 'surface', ref.x, ref.y, null, []).ok, true);
  assert.equal(constructionSupplyLocations(f.s, 'surface').some(source => source.kind === 'output'), false);
  assert.equal(constructionResources(f.s, 'surface').alloy, 0); assert.equal(constructionSupplyPreview(f.s, 'surface', 12, 13, { alloy: 1 }).ready, false);
  const before = digest(f.s); assert.equal(reserve(f, { alloy: 1 }), null); assert.equal(digest(f.s), before);
  assert.equal(materials(f).output.alloy, 4); assert.equal(supply(f, 'ore').coverage.output, 3); assert.equal(supply(f, 'ice').coverage.output, 2);
});

test('selected output stores constrain payments while existing forecasts remain quantity based', () => {
  const f = fixture(), ref = installed(f, 'refinery'), store = installed(f, 'stockpile', 11); ref.machine.output = { alloy: 2, ore: 3 };
  assert.equal(setProductionLinks(f.s, 'surface', ref.x, ref.y, null, [positionOf(store)]).ok, true);
  assert.equal(constructionResources(f.s, 'surface').alloy, 0); assert.equal(reserve(f, { alloy: 1 }), null);
  assert.equal(materials(f).available.alloy, 2); assert.equal(supply(f, 'ore').available, 3);
  assert.equal(setProductionLinks(f.s, 'surface', ref.x, ref.y, null, null).ok, true);
  assert.ok(reserve(f, { alloy: 1 })); assert.equal(materials(f).available.alloy, 1);
});

test('output haul claims remain one forecast parcel and unavailable to competing payment', () => {
  const f = fixture(), ref = installed(f, 'refinery'), store = installed(f, 'stockpile', 11); ref.machine.output = { alloy: 4, ore: 3 }; claim(f.s.crew[0], ref, store, { alloy: 3, ore: 2 });
  let budget = materials(f); assert.equal(budget.output.alloy, 1); assert.equal(budget.stockTransit.alloy, 3); assert.equal(budget.available.alloy, 4);
  assert.equal(supply(f, 'ore').coverage.output, 1); assert.equal(supply(f, 'ore').coverage.stockTransit, 2); assert.equal(supply(f, 'ore').available, 3);
  assert.equal(reserve(f, { alloy: 2 }), null);
  const sources = reserve(f, { alloy: 1 }); assert.ok(sources); assert.equal(sources[0].kind, 'output');
  budget = materials(f); assert.equal(budget.output.alloy, 0); assert.equal(budget.stockTransit.alloy, 3); assert.equal(budget.available.alloy, 3);
});

test('failed mixed-resource payment preserves output budgets and physical owners atomically', () => {
  const f = fixture(), ref = installed(f, 'refinery'); ref.machine.output = { alloy: 4, ore: 3, ice: 2 };
  const before = digest(f.s), materialBefore = materials(f), oreBefore = supply(f, 'ore'), iceBefore = supply(f, 'ice');
  assert.equal(reserve(f, { alloy: 1, components: 1 }), null); assert.equal(digest(f.s), before);
  assert.deepEqual(materials(f), materialBefore); assert.deepEqual(supply(f, 'ore'), oreBefore); assert.deepEqual(supply(f, 'ice'), iceBefore);
});
