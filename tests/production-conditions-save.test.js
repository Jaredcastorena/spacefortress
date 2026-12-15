import { projectPreHydration } from './helpers/legacy-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION, RECIPES, RESOURCES } from '../src/data.js';
import { createGame, deserialize, serialize, step, order } from '../src/simulation.js';
import { setProductionConditions, productionConditionsStatus } from '../src/production-conditions.js';
import { validateProductionConditions } from '../src/production-conditions-persistence.js';
import { operateMachine, setProductionOrder, setProductionRecipe } from '../src/production.js';
import { haul } from '../src/industry.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { pathTo } from '../src/navigation.js';
import { tileAt } from '../src/spatial.js';
import { initializeMaintenance } from '../src/maintenance.js';
import { refreshPower } from '../src/power.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/production-conditions-schema92.${suffix}`, import.meta.url));
const raw92 = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const pos = (x, y, z = 0) => ({ x, y, z });
const colony = () => createGame(74219, { regionSchema: 2 });
const owner = s => tileAt(s.sites.surface, pos(13, 10));
const depot = s => tileAt(s.sites.surface, pos(8, 10));
const rule = (resource = 'water', operator = 'at_least', amount = 1) => ({ resource, operator, amount });
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'all saved state survives exactly');
const roundTrip = s => { const restored = deserialize(serialize(s)); same(restored, s); return restored; };
const configure = (s, rules, tile = owner(s)) => {
  const result = setProductionConditions(s, 'surface', tile.x, tile.y, rules, tile.z);
  assert.equal(result.ok, true, result.message); return s;
};
const configured = (rules = [rule()]) => configure(colony(), rules);
const reject = (base, mutate) => {
  const changed = structuredClone(base); mutate(changed); const bytes = JSON.stringify(changed);
  assert.throws(() => deserialize(bytes), /production conditions/i); assert.equal(JSON.stringify(changed), bytes);
};

test('genuine schema92 linked refinery migrates only its version and preserves exact native continuation', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw92), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '09f50923127cb3f545eee741195cb099dee4c02125cc87d0ee740f9d13ae46d7');
  assert.equal(provenance.sourceRawFingerprint, '5414860f696a0e00cd811c18d1cf3594e88771ad03eae9b56c2e3557757bbe2a');
  const old = JSON.parse(raw92), s = deserialize(raw92);
  assert.equal(old.version, 92); assert.equal(old.tick, 0);
  assert.deepEqual(owner(old).machine.supplyLinks, { inputs: [{ ...pos(8, 10), kind: 'stock' }], outputs: [pos(8, 10)] });
  old.version = VERSION; same(old, projectPreHydration(s)); roundTrip(s);
  assert.ok(Object.values(s.sites).every(site => site.tiles.every(t => !t.machine || !Object.hasOwn(t.machine, 'productionConditions'))));
  step(s, provenance.continuation.ticks);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 92;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('absent, empty, unmet, contradictory and eight-rule conditions reload without mutation', () => {
  const states = [colony(), configured([]), configured(), configured([rule('water', 'at_least', 1000000)]),
    configured([rule('water', 'at_least', 5), rule('water', 'below', 5)]),
    configured(RESOURCES.slice(0, 8).map(resource => rule(resource, 'below', 1000000)))];
  for (const s of states) {
    const before = serialize(s); validateProductionConditions(s); assert.equal(serialize(s), before);
    const restored = roundTrip(s); step(s); step(restored); same(s, restored); roundTrip(restored);
  }
  assert.equal(Object.hasOwn(owner(roundTrip(states[0])).machine, 'productionConditions'), false);
});

test('present staffed recipe owners and valid resource boundaries persist', () => {
  const s = colony();
  for (const tile of s.sites.surface.tiles.filter(t => t.machine && RECIPES[t.building] && !RECIPES[t.building].automatic && !RECIPES[t.building].lifeSupport)) configure(s, [rule()], tile);
  roundTrip(s);
  for (const resource of RESOURCES) {
    configure(s, [rule(resource, 'at_least', 0), rule(resource, 'below', 1000000)]); roundTrip(s);
  }
  configure(s, [rule('water', 'below', .125)]); roundTrip(s);
});

test('order and recipe changes retain conditions across saves', () => {
  const s = configured(), t = owner(s), rules = structuredClone(t.machine.productionConditions);
  assert.equal(setProductionOrder(s, 'surface', t.x, t.y, 'batches', 2, t.z).ok, true);
  assert.deepEqual(owner(roundTrip(s)).machine.productionConditions, rules);
  const farm = s.sites.surface.tiles.find(tile => tile.building === 'farm');
  configure(s, rules, farm);
  assert.equal(setProductionRecipe(s, 'surface', farm.x, farm.y, 'siltgrain', farm.z).ok, true);
  assert.deepEqual(tileAt(roundTrip(s).sites.surface, farm).machine.productionConditions, rules);
});

test('declared physical floors own independent conditions and undeclared or mismatched cells reject', () => {
  const tiles = [0, 3].flatMap(z => Array.from({ length: 4 }, (_, i) => ({ x: i % 2, y: Math.floor(i / 2), z, building: null })));
  for (const tile of [tiles[0], tiles[4]]) Object.assign(tile, { building: 'refinery', machine: { productionConditions: [rule()] } });
  const site = { id: 'surface', size: 2, levels: [{ z: 0 }, { z: 3 }], tiles }, s = { version: 93, sites: { surface: site } };
  const before = JSON.stringify(s); validateProductionConditions(s); assert.equal(JSON.stringify(s), before);
  tiles[4].z = 1; assert.throws(() => validateProductionConditions(s), /production conditions.*owner/i);
  tiles[4].z = 3; tiles[4].site = 'wreck'; assert.throws(() => validateProductionConditions(s), /production conditions.*owner/i);
});

test('old schema canonical and disguised conditions reject before migration', () => {
  const old = JSON.parse(raw92);
  reject(old, s => { owner(s).machine.productionConditions = []; });
  reject(old, s => { s.production_conditions = []; });
  for (const version of [40, 91, 92, '93', 93.5, NaN, Infinity]) {
    const s = configured(); s.version = version;
    assert.throws(() => validateProductionConditions(s), /production conditions.*schema/i);
  }
  const later = configured(); later.version = 94; validateProductionConditions(later);
});

test('misplaced, automatic, life-support, fake nested and shadow owners reject', () => {
  const s = configured();
  for (const mutate of [
    v => { v.productionConditions = []; }, v => { owner(v).productionConditions = []; },
    v => { v.crew[0].productionConditions = []; }, v => { v.sites.surface.productionConditions = []; },
    v => { depot(v).machine = { productionConditions: [] }; }, v => { owner(v).machine.input.productionConditions = []; },
    v => { v.fake = { sites: structuredClone(v.sites) }; },
    v => { owner(v).machine.ProductionConditions = []; }, v => { owner(v).machine.production_conditions = []; },
    v => { owner(v).machine.productionConditionsShadow = []; },
    ...['sanitary', 'reactor', 'scrubber', 'gasTank', 'waterTank', 'bilgePump'].map(building => v => { owner(v).building = building; }),
  ]) reject(s, mutate);
  const escaped = serialize(s).replace('"productionConditions"', '"production\\u0043onditionsShadow"');
  assert.throws(() => deserialize(escaped), /production conditions/i);
  const shared = configured(), other = shared.sites.surface.tiles[0];
  Object.assign(other, { building: 'refinery', machine: owner(shared).machine });
  assert.throws(() => validateProductionConditions(shared), /production conditions.*shared/i);
});

test('malformed arrays, exact entries, duplicate pairs and illegal values reject', () => {
  const s = configured();
  for (const value of [null, false, {}, 'water', [null], [[]], [true], new Array(9).fill(rule())]) reject(s, v => { owner(v).machine.productionConditions = value; });
  const invalid = [
    {}, { resource: 'water', operator: 'below' }, { ...rule(), enabled: true },
    rule('credits'), rule('water', '>'), rule('water', 'at_least', -1), rule('water', 'below', 1000001),
    rule('water', 'below', '1'), rule('water', 'below', null), rule('water', 'below', true),
    rule('tools', 'below', .5), rule('keepsakes', 'at_least', .1),
  ];
  for (const entry of invalid) reject(s, v => { owner(v).machine.productionConditions = [entry]; });
  reject(s, v => { owner(v).machine.productionConditions = [rule(), rule()]; });
  for (const amount of [NaN, Infinity, -Infinity, undefined]) {
    const copy = configured(); owner(copy).machine.productionConditions[0].amount = amount;
    assert.throws(() => validateProductionConditions(copy), /production conditions/i);
  }
});

test('sparse, symbolic, nonenumerable, accessor and foreign-prototype shapes reject', () => {
  const s = configured();
  for (const mutate of [
    m => { m.productionConditions = new Array(1); },
    m => { m.productionConditions.extra = true; }, m => { m.productionConditions[Symbol('extra')] = true; },
    m => { m.productionConditions[0][Symbol('extra')] = true; },
    m => { m[Symbol('productionConditions')] = []; },
    m => { Object.defineProperty(m.productionConditions, '0', { enumerable: false }); },
    m => { Object.defineProperty(m.productionConditions[0], 'amount', { enumerable: false }); },
    m => { Object.defineProperty(m.productionConditions[0], 'amount', { get() { throw Error('must not execute getter'); } }); },
    m => { Object.setPrototypeOf(m.productionConditions, {}); },
    m => { Object.setPrototypeOf(m.productionConditions[0], { shadow: true }); },
    m => { Object.defineProperty(m, 'productionConditions', { enumerable: false }); },
  ]) {
    const copy = structuredClone(s); mutate(owner(copy).machine);
    assert.throws(() => validateProductionConditions(copy), /production conditions/i);
  }
});

// Custody and production are staged with native inventory/job functions. These
// save-format checks do not claim an ordinary colony production journey.
test('already-carried inputs retain payload and native delivery under false saved conditions', () => {
  const s = colony(), c = s.crew[0], target = pos(7, 9);
  c.intent = { type: 'haul', target: pos(8, 10), source: 'stock', items: { water: 1 }, destination: { kind: 'input', target } };
  for (let i = 0; i < 4 && !c.carry; i++) haul(s, c, s.sites.surface, pathTo);
  assert.equal(c.carry?.water, 1); syncResources(s);
  configure(s, [rule('waste', 'at_least', 1000000)], tileAt(s.sites.surface, target));
  const before = totalResources(s), restored = roundTrip(s);
  for (const state of [s, restored]) {
    const crew = state.crew.find(other => other.id === c.id);
    for (let i = 0; i < 8 && crew.carry; i++) haul(state, crew, state.sites.surface, pathTo);
    assert.equal(crew.carry, null); assert.equal(tileAt(state.sites.surface, target).machine.input.water, 1);
    syncResources(state); assert.deepEqual(totalResources(state), before); roundTrip(state);
  }
  same(s, restored);
});

test('uncollected claims remain loadable and release before pickup under false saved conditions', () => {
  const s = colony(), c = s.crew[0], target = pos(7, 9);
  c.intent = { type: 'haul', target: pos(8, 10), source: 'stock', items: { water: 1 }, destination: { kind: 'input', target } };
  tileAt(s.sites.surface, target).machine.productionConditions = [rule('waste', 'at_least', 1000000)];
  const restored = roundTrip(s), before = totalResources(restored), crew = restored.crew[0];
  haul(restored, crew, restored.sites.surface, pathTo);
  assert.equal(crew.intent, null); assert.equal(crew.carry ?? null, null); assert.deepEqual(totalResources(restored), before); roundTrip(restored);
});

test('committed batch and progress reload exactly and finish despite false conditions', () => {
  const s = colony(), site = s.sites.surface, t = owner(s), c = s.crew[0];
  t.building = 'fabricator'; initializeMaintenance(t); refreshPower(s, site);
  add(t.machine.input, extract(depot(s).stock, { alloy: 3 }));
  c.labors.production = true; Object.assign(c, pos(t.x - 1, t.y));
  const result = order(s, site.id, t.x, t.y, 'operate', t.building, t.z); assert.equal(result.ok, true, result.message);
  const j = result.job; c.job = j.id; j.worker = c.id;
  operateMachine(s, c, j, site, pathTo); assert.equal(t.machine.batch.alloy, 3); assert.ok(t.machine.progress > 0);
  configure(s, [rule('waste', 'at_least', 1000000)], t); syncResources(s);
  const assessment = productionConditionsStatus(s, site.id, t.x, t.y, t.z);
  assert.equal(assessment.met, false); assert.equal(assessment.committed, true);
  const restored = roundTrip(s);
  for (const state of [s, restored]) {
    const machine = tileAt(state.sites.surface, t), crew = state.crew[0], job = state.jobs.find(job => job.id === j.id);
    for (let i = 0; i < 60 && state.jobs.includes(job); i++) operateMachine(state, crew, job, state.sites.surface, pathTo);
    assert.equal(machine.machine.completed, 1); assert.equal(machine.machine.output.components, 1);
    assert.deepEqual(machine.machine.batch, {}); syncResources(state); roundTrip(state);
    assert.equal(order(state, site.id, t.x, t.y, 'operate', t.building, t.z).ok, false);
  }
  same(s, restored);
});
