import { projectPreHydration } from './helpers/legacy-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { BUILDINGS, VERSION } from '../src/data.js';
import { createGame, order, serialize, deserialize, step } from '../src/simulation.js';
import { createConstructionPlan, setConstructionPlanEnabled } from '../src/construction-plans.js';
import { validateConstructionPlans } from '../src/construction-plans-persistence.js';
import { structuralBuilding } from '../src/materials.js';

const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const fixtureBytes = () => readFileSync(new URL('./fixtures/construction-plans-schema106.json.gz', import.meta.url));
function raw(size = 2) {
  const site = { id: 'surface', size, levels: [{ z: 0, name: 'Landing' }], tiles: Array.from({ length: size * size }, (_, i) => ({ x: i % size, y: Math.floor(i / size), z: 0, terrain: 'ground', building: null })) };
  const plan = { id: 'construction-plan-1', site: 'surface', x: 1, y: 1, z: 0, building: 'floor', material: 'alloy', priority: 3, enabled: true };
  return { version: VERSION, nextId: 2, sites: { surface: site }, jobs: [], crew: [], constructionPlans: { schema: 1, plans: [plan] } };
}
const plan = s => s.constructionPlans.plans[0];
function rejected(change, label) { const s = raw(); change(s); assert.throws(() => validateConstructionPlans(s), /construction plans/i, label); }
function roundtrip(s) { const text = serialize(s), restored = deserialize(text); assert.equal(hash(serialize(restored)), hash(text)); return restored; }

test('construction plan save genuine106 paid floor migrates unchanged and preserves original two-tick continuation', () => {
  const bytes = fixtureBytes(), text = gunzipSync(bytes).toString(), original = JSON.parse(text);
  const provenance = JSON.parse(readFileSync(new URL('./fixtures/construction-plans-schema106.provenance.json', import.meta.url), 'utf8'));
  assert.equal(original.version, 106); assert.equal(hash(bytes), provenance.gzipSHA256); assert.equal(hash(text), provenance.jsonSHA256);
  assert.equal(Object.hasOwn(original, 'constructionPlans'), false); assert.ok(original.jobs.some(job => job.kind === 'build' && job.building === 'floor' && job.material === 'alloy'));
  const loaded = deserialize(text); assert.equal(loaded.version, VERSION); assert.equal(Object.hasOwn(loaded, 'constructionPlans'), false);
  const comparison = projectPreHydration(JSON.parse(serialize(loaded))); comparison.version = 106; assert.equal(hash(comparison), provenance.jsonSHA256);
  for (let i = 0; i < provenance.continuation.ticks; i++) step(loaded);
  const after = projectPreHydration(JSON.parse(serialize(loaded))); after.version = 106;
  assert.equal(loaded.tick, provenance.continuation.tick); assert.equal(hash(after), provenance.continuation.jsonSHA256); assert.equal(Object.hasOwn(loaded, 'constructionPlans'), false);
});

test('construction plan save preserves absent and empty registries without consuming identity', () => {
  const s = createGame(1091), nextId = s.nextId;
  assert.equal(Object.hasOwn(roundtrip(s), 'constructionPlans'), false);
  s.constructionPlans = { schema: 1, plans: [] };
  const restored = roundtrip(s); assert.deepEqual(restored.constructionPlans, s.constructionPlans); assert.equal(restored.nextId, nextId);
});

test('construction plan save roundtrips pending paused and conflicting native paid work without cargo ownership', () => {
  for (const phase of ['pending', 'paused', 'blocked']) {
    const s = createGame(1091), result = createConstructionPlan(s, 'surface', 12, 13, 'floor', 0, 'alloy', 5);
    assert.equal(result.ok, true, phase);
    if (phase === 'paused') assert.equal(setConstructionPlanEnabled(s, result.plan.id, false).ok, true);
    if (phase === 'blocked') assert.equal(order(s, 'surface', 12, 13, 'build', 'floor', 0, 'alloy').ok, true);
    const loaded = roundtrip(s); assert.deepEqual(loaded.constructionPlans, s.constructionPlans);
    assert.deepEqual(Object.keys(plan(loaded)).sort(), ['id', 'site', 'x', 'y', 'z', 'building', 'material', 'priority', 'enabled'].sort());
    if (phase === 'blocked') assert.deepEqual(loaded.jobs, s.jobs);
    if (phase === 'paused') { for (let i = 0; i < 2; i++) { step(s); step(loaded); } assert.equal(hash(serialize(loaded)), hash(serialize(s))); }
  }
});

test('construction plan save accepts all canonical intentions installed upper floors and temporary placement changes', () => {
  const s = raw(), site = s.sites.surface;
  site.levels.push({ z: 1, name: 'Upper' }); site.tiles.push(...site.tiles.map(tile => ({ ...tile, z: 1 })));
  plan(s).z = 1; plan(s).enabled = false; plan(s).priority = 1;
  site.tiles[7].terrain = 'void'; site.tiles[7].building = 'wall'; s.crew = [];
  for (const building of Object.keys(BUILDINGS)) {
    plan(s).building = building; plan(s).material = structuralBuilding(building) ? 'composite' : null;
    const before = hash(s); validateConstructionPlans(s); assert.equal(hash(s), before);
  }
});

test('construction plan save accepts exactly256 distinct plans and rejects over-capacity or duplicate intent', () => {
  const s = raw(16), template = plan(s);
  s.constructionPlans.plans = s.sites.surface.tiles.map((tile, index) => ({ ...template, id: `construction-plan-${index + 1}`, x: tile.x, y: tile.y }));
  s.nextId = 257; validateConstructionPlans(s);
  s.constructionPlans.plans.push({ ...template, id: 'construction-plan-257' }); s.nextId = 258;
  assert.throws(() => validateConstructionPlans(s), /construction plans/i);
  rejected(state => { state.constructionPlans.plans.push({ ...plan(state), id: 'construction-plan-2' }); state.nextId = 3; }, 'one floor intent per cell');
  rejected(state => { state.constructionPlans.plans.push({ ...plan(state), x: 0 }); }, 'unique identities');
});

test('construction plan save rejects every legacy registry or orphan before migration', () => {
  for (const version of [40, 90, 106]) { const s = raw(); s.version = version; assert.throws(() => validateConstructionPlans(s), /construction plans/i); }
  for (const change of [
    s => { s.constructionPlans = { schema: 1, plans: [] }; },
    s => { s.extra = { constructionPlans: { schema: 1, plans: [] } }; },
    s => { s.extra = { id: 'construction-plan-1' }; },
    s => { s.CONSTRUCTION_PLANS = {}; },
  ]) {
    const s = JSON.parse(gunzipSync(fixtureBytes()).toString()); change(s);
    assert.throws(() => deserialize(JSON.stringify(s)), /construction plans/i);
  }
  const clean = raw(); delete clean.constructionPlans; clean.version = 106; validateConstructionPlans(clean);
});

test('construction plan save rejects hidden shadow misplaced inherited or aliased plan ownership', () => {
  for (const change of [
    s => { s.extra = { constructionPlans: s.constructionPlans }; delete s.constructionPlans; },
    s => { s.constructionplans = {}; }, s => { s['construction-plan'] = {}; }, s => { s[Symbol('constructionPlans')] = {}; },
    s => { Object.defineProperty(s, 'constructionPlans', { value: s.constructionPlans, enumerable: false }); },
    s => { Object.setPrototypeOf(s, { constructionPlans: s.constructionPlans }); },
    s => { s.extra = Object.create({ constructionPlans: {} }); },
    s => { s.extra = Object.create({ id: 'construction-plan-9' }); },
    s => { s.extra = structuredClone(plan(s)); }, s => { s.extra = { id: 'CONSTRUCTION_PLAN_9' }; },
    s => { s.extra = s; }, s => { s.extra = s.constructionPlans; }, s => { s.extra = s.constructionPlans.plans; }, s => { s.extra = plan(s); },
    s => { s.extra = s.sites; }, s => { s.extra = s.sites.surface; }, s => { s.extra = s.sites.surface.levels; },
    s => { s.extra = s.sites.surface.levels[0]; }, s => { s.extra = s.sites.surface.tiles; }, s => { s.extra = s.sites.surface.tiles[3]; },
    s => { const orphan = plan(s); delete s.constructionPlans; s.extra = orphan; },
  ]) rejected(change);
});

test('construction plan save rejects accessors without reading them and requires dense canonical arrays and fields', () => {
  let reads = 0;
  for (const target of [s => [s, 'constructionPlans'], s => [s.constructionPlans, 'plans'], s => [s.constructionPlans.plans, '0'], s => [plan(s), 'enabled'], s => [s.sites, 'surface'], s => [s.sites.surface.levels[0], 'z'], s => [s.sites.surface.tiles[3], 'z']]) {
    const s = raw(), [owner, key] = target(s);
    Object.defineProperty(owner, key, { enumerable: true, get() { reads++; return true; } });
    assert.throws(() => validateConstructionPlans(s), /construction plans/i);
  }
  assert.equal(reads, 0);
  for (const change of [
    s => { s.constructionPlans.plans.length = 2; }, s => { s.constructionPlans.plans.extra = true; },
    s => { Object.setPrototypeOf(s.constructionPlans.plans, Object.create(Array.prototype)); },
    s => { Object.defineProperty(plan(s), 'enabled', { value: true, enumerable: false }); },
    s => { plan(s)[Symbol('extra')] = true; }, s => { delete plan(s).z; }, s => { s.constructionPlans.extra = true; },
    s => { plan(s).jobId = 'job-9'; }, s => { plan(s).materials = {}; }, s => { plan(s).sources = []; }, s => { plan(s).worker = null; },
  ]) rejected(change);
});

test('construction plan save rejects malformed identities configuration and registry bounds', () => {
  for (const id of ['construction-plan-0', 'construction-plan-01', 'construction-plan-2', 'construction-plan-1.5', 'construction-plan-9007199254740992', 'job-1', null]) rejected(s => { plan(s).id = id; });
  for (const nextId of [0, 1, 2.5, Infinity]) rejected(s => { s.nextId = nextId; });
  for (const change of [
    s => { s.constructionPlans.schema = 2; }, s => { s.constructionPlans = null; }, s => { s.constructionPlans.plans = {}; },
    s => { plan(s).building = 'missing'; }, s => { plan(s).building = 'toString'; }, s => { plan(s).building = {}; },
    s => { plan(s).material = null; }, s => { plan(s).material = 'stone'; }, s => { plan(s).building = 'cable'; plan(s).material = 'alloy'; },
    s => { plan(s).priority = 2; }, s => { plan(s).enabled = 1; },
  ]) rejected(change);
});

test('construction plan save requires explicit unique installed floor and own canonical target coordinates', () => {
  for (const change of [
    s => { plan(s).site = 'absent'; }, s => { s.sites.surface.id = 'other'; }, s => { plan(s).x = -1; }, s => { plan(s).y = 2; },
    s => { plan(s).x = 0.5; }, s => { plan(s).z = 1; }, s => { plan(s).z = Infinity; }, s => { delete plan(s).z; },
    s => { delete s.sites.surface.levels; }, s => { s.sites.surface.levels = []; }, s => { delete s.sites.surface.levels[0].z; },
    s => { s.sites.surface.levels.push({ z: 0, name: 'Duplicate' }); }, s => { s.sites.surface.tiles.pop(); },
    s => { s.sites.surface.tiles.push({ ...s.sites.surface.tiles[3] }); }, s => { delete s.sites.surface.tiles[3].z; },
    s => { Object.defineProperty(s.sites.surface.tiles[3], 'x', { value: 1, enumerable: false }); },
  ]) rejected(change);
});
