import { projectPreHydration } from './helpers/legacy-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, at, order, serialize, deserialize, step, updateRooms } from '../src/simulation.js';
import { createConstructionPlan, removeConstructionPlan } from '../src/construction-plans.js';
import { setProductionOrder, validateProduction, validateOriginalConstructionProduction, operateMachine } from '../src/production.js';
import { constructionProductionDemand } from '../src/construction-demand.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { initializeMaintenance } from '../src/maintenance.js';
import { initializeThermal } from '../src/thermal.js';
import { refreshPower } from '../src/power.js';
import { pathTo } from '../src/navigation.js';
import { tileAt } from '../src/spatial.js';
import { currentOutpost } from './helpers/current-outpost.js';

const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const fixtureBytes = () => readFileSync(new URL('./fixtures/construction-production-schema108.json.gz', import.meta.url));
const factory = s => at(s.sites.surface, 13, 10);
const depot = s => at(s.sites.surface, 8, 10);
function roundtrip(s) { const text = serialize(s), loaded = deserialize(text); assert.equal(hash(serialize(loaded)), hash(text)); return loaded; }
function current() {
  const s = createGame(1111), result = createConstructionPlan(s, 'surface', 12, 13, 'battery', 0, undefined, 3, 'alloy');
  assert.equal(result.ok, true); assert.equal(s.constructionPlans.plans.length, 2);
  assert.equal(setProductionOrder(s, 'surface', 13, 10, 'construction', 0).ok, true); return s;
}
// Synthetic supplied-work boundary. Every input comes from finite home stock;
// this does not claim paid conversion of the initial refinery or native travel.
function suppliedFabricator() {
  const s = current(), site = s.sites.surface, tile = factory(s), crew = s.crew[0];
  tile.building = 'fabricator'; initializeMaintenance(tile); refreshPower(s, site);
  add(tile.machine.input, extract(depot(s).stock, { alloy: 3 })); depot(s).storage.withdrawalHolds = ['components'];
  crew.labors.production = true; crew.x = tile.x - 1; crew.y = tile.y;
  syncResources(s);
  const result = order(s, site.id, tile.x, tile.y, 'operate', tile.building, tile.z); assert.equal(result.ok, true, result.message);
  return { s, site, tile, crew, job: result.job };
}

test('construction production save genuine108 stock-order pair migrates unchanged and matches original two-tick continuation', () => {
  const bytes = fixtureBytes(), text = gunzipSync(bytes).toString(), original = JSON.parse(text);
  const provenance = JSON.parse(readFileSync(new URL('./fixtures/construction-production-schema108.provenance.json', import.meta.url), 'utf8'));
  assert.equal(original.version, 108); assert.equal(hash(bytes), provenance.gzipSHA256); assert.equal(hash(text), provenance.jsonSHA256);
  assert.equal(factory(original).machine.order.mode, 'stock'); assert.equal(original.constructionPlans.plans.length, 2);
  const loaded = deserialize(text); assert.equal(loaded.version, VERSION); assert.deepEqual(loaded.constructionPlans, original.constructionPlans);
  const comparison = projectPreHydration(JSON.parse(serialize(loaded))); comparison.version = 108; assert.equal(hash(comparison), provenance.jsonSHA256);
  for (let i = 0; i < provenance.continuation.ticks; i++) step(loaded);
  const after = projectPreHydration(JSON.parse(serialize(loaded))); after.version = 108;
  assert.equal(loaded.tick, provenance.continuation.tick); assert.equal(hash(after), provenance.continuation.jsonSHA256);
  assert.equal(factory(loaded).machine.order.mode, 'stock');
});

test('construction production save preserves canonical mode paired intentions and finite inventories exactly', () => {
  const s = current(), before = totalResources(s), loaded = roundtrip(s);
  assert.deepEqual(factory(loaded).machine.order, { mode: 'construction', limit: 0, remaining: 0, priority: factory(s).machine.order.priority });
  assert.deepEqual(loaded.constructionPlans, s.constructionPlans); assert.deepEqual(totalResources(loaded), before);
  const absent = createGame(1111); assert.equal(setProductionOrder(absent, 'surface', 13, 10, 'construction', 0).ok, true);
  assert.equal(Object.hasOwn(roundtrip(absent), 'constructionPlans'), false);
});

test('construction production save derives demand without persisting budgets or changing saved state', () => {
  const s = current(), before = serialize(s), demand = constructionProductionDemand(s, 'surface'), loaded = roundtrip(s);
  assert.deepEqual(constructionProductionDemand(loaded, 'surface'), demand); assert.equal(serialize(s), before);
  demand.plans.length = 0; demand.missing.alloy = 9999;
  assert.equal(serialize(s), before); assert.deepEqual(constructionProductionDemand(loaded, 'surface'), constructionProductionDemand(s, 'surface'));
  for (const object of [s, factory(s), factory(s).machine, factory(s).machine.order]) {
    for (const key of ['constructionDemand', 'componentInput', 'upstream', 'promised']) assert.equal(Object.hasOwn(object, key), false);
  }
});

test('construction production save retains queued native operation and its real uncommitted input ownership', () => {
  const { s, tile, job } = suppliedFabricator(), before = totalResources(s), demand = constructionProductionDemand(s, 'surface');
  assert.equal(tile.machine.input.alloy, 3); assert.deepEqual(tile.machine.batch, {}); assert.deepEqual(job.cost, {}); assert.deepEqual(job.materials, {}); assert.deepEqual(job.sources, []);
  const loaded = roundtrip(s); assert.deepEqual(loaded.jobs, s.jobs); assert.deepEqual(factory(loaded).machine, tile.machine);
  assert.deepEqual(totalResources(loaded), before); assert.deepEqual(constructionProductionDemand(loaded, 'surface'), demand);
  assert.equal(loaded.jobs.filter(value => value.id === job.id).length, 1);
});

test('construction production save retains committed batches after plan removal and order changes with exact continuation', () => {
  for (const mode of ['construction', 'batches']) {
    const { s, site, tile, crew, job } = suppliedFabricator(); crew.job = job.id; job.worker = crew.id;
    const beforeAlloy = totalResources(s).alloy; operateMachine(s, crew, job, site, pathTo);
    assert.equal(tile.machine.batch.alloy, 3); assert.ok(tile.machine.progress > 0); assert.equal(totalResources(s).alloy, beforeAlloy);
    for (const plan of [...s.constructionPlans.plans]) assert.equal(removeConstructionPlan(s, plan.id).ok, true);
    if (mode === 'batches') assert.equal(setProductionOrder(s, 'surface', tile.x, tile.y, 'batches', 0, tile.z).ok, true);
    syncResources(s); const loaded = roundtrip(s);
    assert.deepEqual(factory(loaded).machine.batch, { alloy: 3 }); assert.equal(loaded.constructionPlans.plans.length, 0); assert.deepEqual(loaded.jobs, s.jobs);
    for (const state of [s, loaded]) {
      const active = state.jobs.find(value => value.id === job.id), operator = state.crew.find(value => value.id === crew.id);
      operateMachine(state, operator, active, state.sites.surface, pathTo); syncResources(state);
    }
    assert.equal(hash(serialize(loaded)), hash(serialize(s))); roundtrip(loaded);
  }
});

test('construction production save rejects every original108-or-earlier injected construction mode before migration', () => {
  const original = JSON.parse(gunzipSync(fixtureBytes()).toString());
  for (const version of [40, 107, 108]) for (const building of ['refinery', 'farm', 'scrubber']) {
    const changed = structuredClone(original); changed.version = version;
    const tile = changed.sites.surface.tiles.find(value => value.building === building);
    tile.machine.order = { mode: 'construction', limit: 0, remaining: 0, priority: 1 };
    const before = hash(changed); assert.throws(() => validateOriginalConstructionProduction(changed), /construction|production/i); assert.equal(hash(changed), before);
    if (version === 108) assert.throws(() => deserialize(JSON.stringify(changed)), /construction|production/i);
  }
  validateOriginalConstructionProduction(original);
  assert.equal(factory(original).machine.order.mode, 'stock');
});

test('construction production save rejects unsupported machines modes and noncanonical limits or remaining work', () => {
  const base = current();
  for (const change of [
    s => { factory(s).machine.order.mode = 'construction-stock'; },
    s => { factory(s).machine.order.limit = 1; }, s => { factory(s).machine.order.limit = -1; },
    s => { factory(s).machine.order.limit = .5; }, s => { factory(s).machine.order.limit = null; },
    s => { factory(s).machine.order.remaining = 1; }, s => { factory(s).machine.order.remaining = -1; },
    s => { factory(s).machine.order.priority = 2; },
    s => { const tile = s.sites.surface.tiles.find(value => value.building === 'farm'); tile.machine.order = { mode: 'construction', limit: 0, remaining: 0, priority: 1 }; },
    s => { const tile = s.sites.surface.tiles.find(value => value.building === 'scrubber'); tile.machine.order = { mode: 'construction', limit: 0, remaining: 0, priority: 1 }; },
  ]) {
    const changed = structuredClone(base); change(changed); const bytes = JSON.stringify(changed);
    assert.throws(() => validateProduction(changed), /construction|production/i); assert.throws(() => deserialize(bytes), /construction|production/i); assert.equal(JSON.stringify(changed), bytes);
  }
});

test('construction production save keeps the supported mode at its actual remote installed upper-floor owner', () => {
  const s = currentOutpost(), site = s.sites.wreck, template = structuredClone(factory(s));
  const blank = site.tiles.find(tile => !tile.building && !tile.stock && !tile.drop && !tile.machine && !tile.pipe && !tile.waterPipe && !tile.gasStore && !tile.waterStore);
  site.levels.push({ z: 1, name: 'Save test deck' });
  site.tiles.push(...Array.from({ length: site.size * site.size }, (_, index) => {
    const tile = structuredClone(blank); Object.assign(tile, { x: index % site.size, y: Math.floor(index / site.size), z: 1, terrain: 'void', building: null, cable: null, liquid: 0, liquidHeat: 0, powered: false });
    for (const key of ['biome', 'temperatureOffset', 'basin', 'initialWater', 'deposit']) delete tile[key]; return tile;
  }));
  const target = tileAt(site, { x: 12, y: 10, z: 1 }); Object.assign(target, template, { x: 12, y: 10, z: 1, terrain: 'floor', building: 'refinery' });
  updateRooms(site); initializeThermal(s); refreshPower(s, site); syncResources(s);
  const homeOrder = structuredClone(factory(s).machine.order);
  assert.equal(setProductionOrder(s, site.id, target.x, target.y, 'construction', 0, 1).ok, true);
  const loaded = roundtrip(s), remote = tileAt(loaded.sites.wreck, target);
  assert.equal(remote.machine.order.mode, 'construction'); assert.deepEqual(factory(loaded).machine.order, homeOrder);
  assert.deepEqual(remote.machine, target.machine); assert.deepEqual(totalResources(loaded), totalResources(s));
});
