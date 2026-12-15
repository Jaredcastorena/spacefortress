import { projectPreHydration } from './helpers/legacy-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { BUILDINGS, VERSION } from '../src/data.js';
import { createGame, at, order, cancelJob, serialize, deserialize, step } from '../src/simulation.js';
import { createConstructionPlan, constructionPlanStatus, setConstructionPlanEnabled, removeConstructionPlan } from '../src/construction-plans.js';
import { validateConstructionPlans } from '../src/construction-plans-persistence.js';
import { structuralBuilding } from '../src/materials.js';

const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const fixtureBytes = () => readFileSync(new URL('./fixtures/construction-foundations-schema107.json.gz', import.meta.url));
const FLOOR_EQUIPMENT = ['toolbench', 'planter', 'airlockController', 'breaker', 'fuseBox', 'waterReservoir', 'waterPump', 'waterIntake', 'waterOutlet', 'gasTank', 'gasVent', 'gasExtractor', 'gasReservoir', 'waterTank', 'bilgePump', 'reactor', 'galley', 'iceProcessor', 'artisan', 'sculpture', 'holo', 'sanitary', 'medicalCot', 'medlab', 'commons', 'bunk', 'farm', 'recycler', 'scrubber', 'refinery', 'fabricator', 'atmosphere', 'battery', 'waterReclaimer', 'grainMill'];
const FIELDS = ['id', 'site', 'x', 'y', 'z', 'building', 'material', 'priority', 'enabled'].sort();
function raw(size = 2) {
  const site = { id: 'surface', size, levels: [{ z: 0, name: 'Landing' }], tiles: Array.from({ length: size * size }, (_, i) => ({ x: i % size, y: Math.floor(i / size), z: 0, terrain: 'ground', building: null })) };
  const floor = { id: 'construction-plan-1', site: 'surface', x: 1, y: 1, z: 0, building: 'floor', material: 'composite', priority: 1, enabled: false };
  return { version: VERSION, nextId: 3, sites: { surface: site }, jobs: [], crew: [], constructionPlans: { schema: 1, plans: [floor, { ...floor, id: 'construction-plan-2', building: 'battery', material: null, priority: 5, enabled: true }] } };
}
const floor = s => s.constructionPlans.plans.find(plan => plan.building === 'floor');
const equipment = s => s.constructionPlans.plans.find(plan => plan.building !== 'floor');
function rejected(change) { const s = raw(); change(s); assert.throws(() => validateConstructionPlans(s), /construction plans/i); }
function roundtrip(s) { const text = serialize(s), restored = deserialize(text); assert.equal(hash(serialize(restored)), hash(text)); return restored; }
function current() {
  const s = createGame(1101), result = createConstructionPlan(s, 'surface', 12, 13, 'battery', 0, undefined, 5, 'alloy');
  assert.equal(result.ok, true); assert.ok(result.foundationPlan); return { s, result };
}

test('foundation save genuine107 single plan migrates unchanged and matches original two-tick paid-floor continuation', () => {
  const bytes = fixtureBytes(), text = gunzipSync(bytes).toString(), original = JSON.parse(text);
  const provenance = JSON.parse(readFileSync(new URL('./fixtures/construction-foundations-schema107.provenance.json', import.meta.url), 'utf8'));
  assert.equal(original.version, 107); assert.equal(hash(bytes), provenance.gzipSHA256); assert.equal(hash(text), provenance.jsonSHA256);
  assert.equal(original.constructionPlans.plans.length, 1); assert.equal(floor(original).material, 'alloy'); assert.equal(original.jobs.some(job => job.kind === 'build'), false);
  const loaded = deserialize(text); assert.equal(loaded.version, VERSION); assert.deepEqual(loaded.constructionPlans, original.constructionPlans);
  const comparison = projectPreHydration(JSON.parse(serialize(loaded))); comparison.version = 107; assert.equal(hash(comparison), provenance.jsonSHA256);
  for (let i = 0; i < provenance.continuation.ticks; i++) step(loaded);
  const after = projectPreHydration(JSON.parse(serialize(loaded))); after.version = 107;
  assert.equal(loaded.tick, provenance.continuation.tick); assert.equal(hash(after), provenance.continuation.jsonSHA256);
  assert.equal(loaded.constructionPlans.plans.length, 0); assert.ok(loaded.jobs.some(job => job.kind === 'build' && job.building === 'floor' && job.material === 'alloy'));
});

test('foundation save current paired intentions roundtrip with exact old fields and no terrain or inventory grants', () => {
  const s = createGame(1101), beforeTile = structuredClone(at(s.sites.surface, 12, 13)), beforeResources = structuredClone(s.resources), beforeJobs = structuredClone(s.jobs);
  const result = createConstructionPlan(s, 'surface', 12, 13, 'battery', 0, undefined, 5, 'composite');
  assert.equal(result.ok, true); assert.equal(s.constructionPlans.plans.length, 2); assert.equal(result.foundationPlan.material, 'composite');
  assert.deepEqual(at(s.sites.surface, 12, 13), beforeTile); assert.deepEqual(s.resources, beforeResources); assert.deepEqual(s.jobs, beforeJobs);
  const loaded = roundtrip(s); assert.deepEqual(loaded.constructionPlans, s.constructionPlans);
  for (const plan of loaded.constructionPlans.plans) assert.deepEqual(Object.keys(plan).sort(), FIELDS);
  assert.equal(constructionPlanStatus(loaded, equipment(loaded)).foundation.plan, floor(loaded).id);
});

test('foundation save retains independently paused or removed parent and equipment without reconstructing a floor', () => {
  for (const state of ['paused-parent', 'removed-parent', 'removed-equipment']) {
    const { s, result } = current();
    if (state === 'paused-parent') assert.equal(setConstructionPlanEnabled(s, result.foundationPlan.id, false).ok, true);
    if (state === 'removed-parent') assert.equal(removeConstructionPlan(s, result.foundationPlan.id).ok, true);
    if (state === 'removed-equipment') assert.equal(removeConstructionPlan(s, result.plan.id).ok, true);
    const loaded = roundtrip(s); assert.deepEqual(loaded.constructionPlans, s.constructionPlans); assert.equal(at(loaded.sites.surface, 12, 13).terrain, 'ground');
    if (state === 'removed-parent') { assert.equal(floor(loaded), undefined); assert.equal(constructionPlanStatus(loaded, equipment(loaded)).foundation.state, 'missing'); }
    if (state === 'removed-equipment') assert.equal(equipment(loaded), undefined);
    if (state === 'paused-parent') { step(s); step(loaded); assert.equal(hash(serialize(s)), hash(serialize(loaded))); assert.equal(floor(loaded).enabled, false); }
  }
});

test('foundation save preserves paid native parent custody and cancellation without adding replacement plans', () => {
  for (const existingPair of [false, true]) {
    let s, result;
    if (existingPair) ({ s, result } = current()); else s = createGame(1101);
    assert.equal(order(s, 'surface', 12, 13, 'build', 'floor', 0, 'alloy').ok, true);
    const job = s.jobs.find(value => value.kind === 'build' && value.building === 'floor'); assert.ok(job);
    if (!existingPair) { result = createConstructionPlan(s, 'surface', 12, 13, 'battery', 0, undefined, 5, 'composite'); assert.equal(result.ok, true); assert.equal(result.foundationJob, job.id); assert.equal(result.foundationPlan, null); }
    const loaded = roundtrip(s); assert.deepEqual(loaded.jobs, s.jobs); assert.deepEqual(loaded.constructionPlans, s.constructionPlans);
    const before = structuredClone(loaded.constructionPlans); cancelJob(loaded, job.id);
    const cancelled = roundtrip(loaded); assert.deepEqual(cancelled.constructionPlans, before); assert.equal(cancelled.jobs.some(value => value.id === job.id), false);
    if (!existingPair) { assert.equal(cancelled.constructionPlans.plans.length, 1); assert.equal(constructionPlanStatus(cancelled, equipment(cancelled)).foundation.state, 'missing'); }
  }
});

test('foundation save current schema permits exactly the canonical floor equipment pair in either record order', () => {
  for (const building of Object.keys(BUILDINGS)) for (const reverse of [false, true]) {
    const s = raw(), second = equipment(s); second.building = building; second.material = structuralBuilding(building) ? 'alloy' : null;
    if (reverse) s.constructionPlans.plans.reverse();
    if (FLOOR_EQUIPMENT.includes(building)) { const before = hash(s); validateConstructionPlans(s); assert.equal(hash(s), before); }
    else assert.throws(() => validateConstructionPlans(s), /construction plans/i, building);
  }
});

test('foundation save rejects original107 duplicate cells before migration and does not synthesize a parent', () => {
  for (const reverse of [false, true]) {
    const original = JSON.parse(gunzipSync(fixtureBytes()).toString());
    const first = floor(original); original.constructionPlans.plans.push({ ...first, id: `construction-plan-${original.nextId++}`, building: 'battery', material: null });
    if (reverse) original.constructionPlans.plans.reverse();
    assert.throws(() => validateConstructionPlans(original), /construction plans/i); assert.throws(() => deserialize(JSON.stringify(original)), /construction plans/i);
  }
  const s = raw(); s.version = 107; s.constructionPlans.plans.shift(); validateConstructionPlans(s);
  assert.equal(floor(s), undefined); assert.equal(s.constructionPlans.plans.length, 1);
});

test('foundation save retains strict pending ownership identities aliases and rejects arbitrary dependency fields', () => {
  for (const change of [
    s => { equipment(s).id = floor(s).id; }, s => { s.nextId = 2; }, s => { equipment(s).material = 'alloy'; },
    s => { s.constructionPlans.plans.push({ ...equipment(s), id: 'construction-plan-3' }); s.nextId = 4; },
    s => { const record = floor(s); record.building = 'battery'; record.material = null; },
    s => { s.extra = equipment(s); }, s => { s.extra = structuredClone(equipment(s)); },
    s => { equipment(s).foundation = 'alloy'; }, s => { equipment(s).foundationPlan = floor(s).id; },
    s => { equipment(s).jobId = 'job-9'; }, s => { equipment(s).materials = {}; },
    s => { equipment(s)[Symbol('extra')] = true; },
    s => { Object.defineProperty(equipment(s), 'enabled', { value: true, enumerable: false }); },
    s => { s.extra = { constructionPlans: s.constructionPlans }; },
  ]) rejected(change);
  let reads = 0; const s = raw(); Object.defineProperty(equipment(s), 'building', { enumerable: true, get() { reads++; return 'battery'; } });
  assert.throws(() => validateConstructionPlans(s), /construction plans/i); assert.equal(reads, 0);
});

test('foundation save pairs retain explicit installed floors but tolerate changed placement and separated records', () => {
  const s = raw(), site = s.sites.surface;
  site.levels.push({ z: 1, name: 'Upper' }); site.tiles.push(...site.tiles.map(tile => ({ ...tile, z: 1 })));
  floor(s).z = equipment(s).z = 1; site.tiles[7].terrain = 'void'; site.tiles[7].building = 'wall';
  const before = hash(s); validateConstructionPlans(s); assert.equal(hash(s), before);
  equipment(s).z = 0; validateConstructionPlans(s);
  for (const change of [
    value => { delete equipment(value).z; }, value => { equipment(value).z = 1; },
    value => { value.sites.surface.levels = []; }, value => { value.sites.surface.tiles.pop(); },
    value => { value.extra = value.sites.surface.levels[0]; },
  ]) rejected(change);
});

test('foundation save counts paired records toward the existing256 plan capacity', () => {
  const s = raw(16), templates = s.constructionPlans.plans;
  s.constructionPlans.plans = s.sites.surface.tiles.slice(0, 128).flatMap((tile, index) => templates.map((template, offset) => ({ ...template, x: tile.x, y: tile.y, id: `construction-plan-${index * 2 + offset + 1}` })));
  s.nextId = 257; validateConstructionPlans(s);
  s.constructionPlans.plans.push({ ...templates[0], x: 0, y: 8, id: 'construction-plan-257' }); s.nextId = 258;
  assert.throws(() => validateConstructionPlans(s), /construction plans/i);
});
