import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame } from '../src/simulation.js';
import { constructionSupplyLocations, constructionResources, constructionSupplyPreview, reserveConstruction, cancelMaterials, fetchMaterials } from '../src/construction.js';
import { CONSTRUCTION_OUTPUT_RULES, constructionOutputInventory, constructionOutputAvailable, constructionOutputReturnInventory } from '../src/construction-output.js';
import { initializeStorage, totalResources, syncResources, OUTPUT_CAPACITY } from '../src/inventory.js';
import { setProductionLinks } from '../src/production-links.js';
import { setDepotHold, setDepotReserve, setPileHold } from '../src/storage.js';
import { hydrationSupplyAllowed } from '../src/hydration.js';
import { positionOf, tileAt } from '../src/spatial.js';
import { crewPathToPosition } from '../src/navigation.js';

// Synthetic payment, route and custody boundaries only; no simulation ticks.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function clear(tile) {
  Object.assign(tile, { terrain: 'floor', building: null, drop: null, hp: 100 });
  for (const key of ['deposit', 'fire', 'verticalLink', 'cable', 'pipe', 'waterPipe', 'machine', 'sanitary']) delete tile[key];
}
function fixture(building = 'refinery', inventory = { alloy: 3 }) {
  const s = createGame(1331), site = s.sites.surface; s.jobs = [];
  for (const current of Object.values(s.sites)) for (const tile of current.tiles) {
    if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; tile.drop = null;
    if (tile.sanitary) tile.sanitary.output = {};
    if (tile.machine) Object.assign(tile.machine, { input: {}, output: {}, batch: {}, enabled: false });
  }
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 17; x++) clear(tileAt(site, { x, y, z: 0 }));
  const source = tileAt(site, { x: 10, y: 11, z: 0 }), target = tileAt(site, { x: 12, y: 13, z: 0 }); source.building = building; initializeStorage(source);
  if (building === 'sanitary') source.sanitary = { output: structuredClone(inventory) }; else source.machine.output = structuredClone(inventory);
  for (const crew of s.crew) Object.assign(crew, { site: 'surface', x: 10, y: 11, z: 0, carry: null, delivery: null, intent: null, job: null });
  syncResources(s); return { s, site, source, target, crew: s.crew[0] };
}
const route = f => (site, from, goals) => crewPathToPosition(f.s, site, from, goals);
const reserve = (f, cost, selector = false, predicate = null) => reserveConstruction(f.s, 'surface', f.target.x, f.target.y, cost, route(f), selector, f.target.z, predicate);
function job(f, cost, sources) {
  const record = { id: `job-${f.s.nextId++}`, site: 'surface', ...positionOf(f.target), kind: 'build', building: 'floor', cost, sources, materials: {}, work: 3, remaining: 3, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  f.s.jobs.push(record); syncResources(f.s); return record;
}
function depot(f, x = 11, y = 12) {
  const tile = tileAt(f.site, { x, y, z: 0 }); tile.building = 'stockpile'; delete tile.storage; initializeStorage(tile); tile.stock = {}; return tile;
}

test('construction output reads canonical buffers and appends eligible sources after stored supplies', () => {
  const f = fixture(), store = depot(f), dock = tileAt(f.site, { x: 13, y: 12, z: 0 }), pile = tileAt(f.site, { x: 14, y: 12, z: 0 });
  store.stock = { alloy: 1 }; dock.building = 'dock'; dock.imports = { alloy: 1 }; pile.drop = { alloy: 1 };
  assert.deepEqual(CONSTRUCTION_OUTPUT_RULES, { schema: 1, sourceKind: 'output', storedSourcesFirst: true, requiresUnrestrictedOutputs: true });
  assert.equal(constructionOutputInventory(f.source), f.source.machine.output); assert.equal(constructionOutputAvailable(f.s, 'surface', f.source), true);
  assert.deepEqual(constructionSupplyLocations(f.s).map(({ kind }) => kind), ['stock', 'imports', 'drop', 'output']);
  assert.equal(constructionOutputInventory({ building: 'wall', machine: { output: { alloy: 9 } } }), null);
  assert.equal(constructionOutputAvailable(f.s, 'surface', { ...f.source }), false); assert.equal(constructionOutputAvailable(f.s, 'missing', f.source), false);
});

test('ordinary construction reserves actual output once into detached owned source cargo', () => {
  const f = fixture(), before = totalResources(f.s), sources = reserve(f, { alloy: 2 }); assert.ok(sources);
  assert.deepEqual(sources.map(source => ({ ...positionOf(source), kind: source.kind, items: source.items })), [{ x: 10, y: 11, z: 0, kind: 'output', items: { alloy: 2 } }]);
  assert.equal(f.source.machine.output.alloy, 1); assert.notEqual(sources[0].items, f.source.machine.output);
  job(f, { alloy: 2 }, sources); assert.deepEqual(totalResources(f.s), before); assert.equal(constructionResources(f.s).alloy, 1);
  assert.equal(reserve(f, { alloy: 2 }), null);
});

test('construction keeps stock imports and piles ahead of producer output for mixed payment', () => {
  const f = fixture(), store = depot(f), dock = tileAt(f.site, { x: 13, y: 12, z: 0 }), pile = tileAt(f.site, { x: 14, y: 12, z: 0 });
  store.stock = { alloy: 1 }; dock.building = 'dock'; dock.imports = { alloy: 1 }; pile.drop = { alloy: 1 };
  const sources = reserve(f, { alloy: 4 }); assert.ok(sources); assert.deepEqual(sources.map(source => source.kind), ['stock', 'imports', 'drop', 'output']);
  assert.deepEqual(sources.map(source => source.items.alloy), [1, 1, 1, 1]); assert.equal(f.source.machine.output.alloy, 2);
});

test('missing resource and diet payments leave every candidate output unchanged', () => {
  const f = fixture(), before = digest(f.s); assert.equal(reserve(f, { alloy: 2, components: 1 }), null); assert.equal(digest(f.s), before);
  const g = fixture('farm', { food: 2, _food: [{ amount: 2, age: 4, kind: 'siltgrain' }] }), dietBefore = digest(g.s);
  assert.equal(reserve(g, { food: 2 }, { rawOnly: true, foodKinds: { ration: 2 } }), null); assert.equal(digest(g.s), dietBefore);
});

test('held and selected producer output links block new payment while unrestricted links permit it', () => {
  const f = fixture(), store = depot(f);
  for (const outputs of [[], [positionOf(store)]]) {
    assert.equal(setProductionLinks(f.s, 'surface', 10, 11, null, outputs).ok, true); const before = digest(f.s);
    assert.equal(constructionOutputAvailable(f.s, 'surface', f.source), false); assert.equal(constructionResources(f.s).alloy, 0);
    assert.deepEqual(constructionSupplyPreview(f.s, 'surface', 12, 13, { alloy: 1 }), { available: { alloy: 0 }, ready: false });
    assert.equal(reserve(f, { alloy: 1 }), null); assert.equal(digest(f.s), before);
  }
  assert.equal(setProductionLinks(f.s, 'surface', 10, 11, null, null).ok, true); assert.ok(reserve(f, { alloy: 1 }));
});

test('producer output competes with existing pickup claims while stored holds and minimums stay protected', () => {
  const f = fixture(), store = depot(f), pile = tileAt(f.site, { x: 13, y: 12, z: 0 }); store.stock = { alloy: 6 }; pile.drop = { alloy: 2 };
  assert.equal(setDepotReserve(f.s, 'surface', store.x, store.y, 'alloy', 5).ok, true); assert.equal(setDepotHold(f.s, 'surface', store.x, store.y, 'alloy', true).ok, true);
  assert.equal(setPileHold(f.s, 'surface', pile.x, pile.y, 'alloy', true).ok, true);
  f.crew.intent = { type: 'haul', target: positionOf(f.source), source: 'output', items: { alloy: 2 }, destination: { kind: 'stock', target: positionOf(store) } };
  assert.equal(constructionResources(f.s).alloy, 1); assert.equal(reserve(f, { alloy: 2 }), null);
  const sources = reserve(f, { alloy: 1 }); assert.equal(sources.length, 1); assert.equal(sources[0].kind, 'output');
  assert.equal(f.source.machine.output.alloy, 2); assert.equal(store.stock.alloy, 6); assert.equal(pile.drop.alloy, 2);
});

test('output reservation respects disconnected decks and excludes remote supplies', () => {
  const f = fixture(); f.source.machine.output = {};
  f.site.levels.push({ z: 1, name: 'Upper deck' });
  for (let y = 0; y < f.site.size; y++) for (let x = 0; x < f.site.size; x++) f.site.tiles.push({ x, y, z: 1, terrain: 'floor', building: null, hp: 100, drop: null });
  const upper = tileAt(f.site, { x: 10, y: 11, z: 1 }); upper.building = 'refinery'; initializeStorage(upper); upper.machine.output = { alloy: 4 };
  assert.equal(constructionOutputAvailable(f.s, 'surface', upper), true); assert.equal(constructionResources(f.s).alloy, 4);
  assert.equal(constructionSupplyPreview(f.s, 'surface', 12, 13, { alloy: 1 }).ready, false); assert.equal(reserve(f, { alloy: 1 }), null);
  const other = f.s.sites.wreck.tiles.find(tile => tile.terrain !== 'void'); other.building = 'refinery'; initializeStorage(other); other.machine.output = { alloy: 7 };
  assert.equal(constructionResources(f.s, 'surface').alloy, 4); assert.equal(reserve(f, { alloy: 1 }), null);
});

test('paid output cargo survives link changes producer removal and native pickup cancellation', () => {
  const f = fixture(), sources = reserve(f, { alloy: 2 }), record = job(f, { alloy: 2 }, sources);
  assert.equal(setProductionLinks(f.s, 'surface', 10, 11, null, []).ok, true); f.source.building = null; delete f.source.machine;
  record.worker = f.crew.id; f.crew.job = record.id; fetchMaterials(f.s, f.crew, record, f.site, route(f));
  assert.equal(f.crew.carry.alloy, 2); assert.equal(sources[0].items.alloy || 0, 0); assert.equal(f.crew.delivery.job, record.id);
  cancelMaterials(f.s, record); assert.equal(f.crew.delivery, null); assert.equal(f.crew.carry.alloy, 2);
});

test('ordinary output refunds fit compatible healthy owners or spill the whole parcel', () => {
  for (const change of ['none', 'full', 'broken', 'removed', 'incompatible']) {
    const f = fixture(), sources = reserve(f, { alloy: 2 }), record = job(f, { alloy: 2 }, sources);
    if (change === 'full') f.source.machine.output.alloy = OUTPUT_CAPACITY;
    if (change === 'broken') f.source.hp = 0;
    if (change === 'removed') { f.source.building = null; delete f.source.machine; }
    if (change === 'incompatible') f.source.building = 'farm';
    const before = totalResources(f.s); cancelMaterials(f.s, record); assert.deepEqual(totalResources(f.s), before); assert.deepEqual(record.sources[0].items, {});
    if (change === 'none') { assert.equal(f.source.machine.output.alloy, 3); assert.equal(f.source.drop, null); }
    else assert.equal(f.source.drop.alloy, 2);
  }
});

test('sanitary output funds ordinary waste costs and refunds only within its smaller tank', () => {
  const f = fixture('sanitary', { waste: 3 }); assert.equal(constructionOutputInventory(f.source), f.source.sanitary.output);
  const sources = reserve(f, { waste: 2 }); assert.equal(sources[0].kind, 'output'); assert.equal(f.source.sanitary.output.waste, 1);
  const record = job(f, { waste: 2 }, sources); f.source.sanitary.output.waste = 7;
  assert.equal(constructionOutputReturnInventory(f.source, sources[0].items), null); cancelMaterials(f.s, record);
  assert.equal(f.source.sanitary.output.waste, 7); assert.equal(f.source.drop.waste, 2);
});

test('hydration source predicates continue to exclude otherwise payable water output', () => {
  const f = fixture('waterReclaimer', { water: 2 }), before = digest(f.s);
  assert.equal(reserve(f, { water: 1 }, false, hydrationSupplyAllowed), null); assert.equal(digest(f.s), before);
  assert.equal(reserve(f, { water: 1 })[0].kind, 'output');
});
