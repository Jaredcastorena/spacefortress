import { projectPreHydration } from './helpers/legacy-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, serialize, deserialize, step, startSupplyRun, cancelSupplyRun } from '../src/simulation.js';
import { configureSupplyPolicy, updateSupplyPolicies, setSupplyPolicyEnabled, removeSupplyPolicy } from '../src/supply-policies.js';
import { validateSupplyPolicies } from '../src/supply-policy-persistence.js';
import { supplyPolicyPreview } from '../src/supply-stock.js';
import { totalResources } from '../src/inventory.js';

const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const fixtureBytes = () => readFileSync(new URL('./fixtures/construction-imports-schema109.json.gz', import.meta.url));
const policy = s => s.supplyPolicies.orders[0];
const crew = ['crew-2', 'crew-4'];
const configure = (s, targets = {}, includeConstruction = true, enabled = true) => configureSupplyPolicy(s, 'wreck', crew, targets, { alloy: 4 }, 60, enabled, includeConstruction);
function current(targets = {}) { const s = createGame(1121); const result = configure(s, targets); assert.equal(result.ok, true, result.message); return s; }
function roundtrip(s) { const text = serialize(s), loaded = deserialize(text); assert.equal(hash(serialize(loaded)), hash(text)); return loaded; }
function loading() { const s = current({ alloy: 8, components: 2 }); updateSupplyPolicies(s, { startSupplyRun }); assert.equal(s.supplyRun.phase, 'loading'); return s; }
const ownership = s => structuredClone({ run: s.supplyRun, jobs: s.jobs, shuttle: s.shuttle, crew: s.crew, resources: totalResources(s) });
function rejected(change) { const s = current(); change(s); assert.throws(() => validateSupplyPolicies(s), /supply polic/i); }

test('construction imports save genuine109 fixed policy migrates unchanged and matches original two-tick loading oracle', () => {
  const bytes = fixtureBytes(), text = gunzipSync(bytes).toString(), original = JSON.parse(text);
  const provenance = JSON.parse(readFileSync(new URL('./fixtures/construction-imports-schema109.provenance.json', import.meta.url), 'utf8'));
  assert.equal(original.version, 109); assert.equal(hash(bytes), provenance.gzipSHA256); assert.equal(hash(text), provenance.jsonSHA256);
  assert.equal(Object.hasOwn(policy(original), 'includeConstruction'), false);
  const loaded = deserialize(text); assert.equal(loaded.version, VERSION); assert.deepEqual(loaded.supplyPolicies, original.supplyPolicies);
  const comparison = projectPreHydration(JSON.parse(serialize(loaded))); comparison.version = 109; assert.equal(hash(comparison), provenance.jsonSHA256);
  for (let i = 0; i < provenance.continuation.ticks; i++) step(loaded);
  const after = projectPreHydration(JSON.parse(serialize(loaded))); after.version = 109;
  assert.equal(loaded.tick, provenance.continuation.tick); assert.equal(loaded.supplyRun.phase, provenance.continuation.supplyPhase);
  assert.equal(hash(after), provenance.continuation.jsonSHA256); assert.equal(Object.hasOwn(policy(loaded), 'includeConstruction'), false);
});

test('construction imports save roundtrips true empty-target and reserve policies while false removes the optional field', () => {
  for (const targets of [{}, { alloy: 8, components: 2 }, { water: .25 }]) {
    const s = current(targets), loaded = roundtrip(s); assert.equal(policy(loaded).includeConstruction, true); assert.deepEqual(policy(loaded).targets, targets);
    assert.deepEqual(totalResources(loaded), totalResources(s)); assert.deepEqual(Object.keys(policy(loaded)).filter(key => key === 'includeConstruction'), ['includeConstruction']);
    assert.equal(configure(loaded, { alloy: 1 }, false).ok, true); assert.equal(Object.hasOwn(policy(roundtrip(loaded)), 'includeConstruction'), false);
  }
  const absent = createGame(1121); assert.equal(Object.hasOwn(roundtrip(absent), 'supplyPolicies'), false);
  assert.equal(configureSupplyPolicy(absent, 'wreck', crew, { alloy: 1 }, {}, 60, true).ok, true);
  assert.equal(Object.hasOwn(policy(roundtrip(absent)), 'includeConstruction'), false);
});

test('construction imports save keeps paired pending intent and derives construction targets without persisting a budget', () => {
  const s = current({ alloy: 1 });
  // A save boundary with two installed-address intentions. Current placement
  // may be blocked; this does not assert native plan admission at this cell.
  const target = { site: 'wreck', x: 10, y: 10, z: 0, priority: 3, enabled: true };
  s.constructionPlans = { schema: 1, plans: [
    { ...target, id: `construction-plan-${s.nextId++}`, building: 'floor', material: 'alloy' },
    { ...target, id: `construction-plan-${s.nextId++}`, building: 'battery', material: null },
  ] };
  const before = serialize(s), preview = supplyPolicyPreview(s, policy(s)), loaded = roundtrip(s);
  assert.equal(preview.construction.plans.length, 2); assert.equal(preview.targets.alloy, policy(s).targets.alloy + preview.construction.demand.alloy);
  assert.deepEqual(supplyPolicyPreview(loaded, policy(loaded)), preview); assert.equal(serialize(s), before);
  assert.deepEqual(policy(loaded).targets, { alloy: 1 }); assert.equal(Object.hasOwn(policy(loaded), 'construction'), false); assert.equal(Object.hasOwn(policy(loaded), 'productionCoverage'), false);
  preview.construction.plans.length = 0; preview.targets.alloy = 9999; assert.equal(serialize(s), before);
});

test('construction imports save active policy flag edits pause and removal preserve actual loading custody', () => {
  for (const edit of ['flag-off', 'construction-only', 'pause', 'remove']) {
    const s = loading(), before = ownership(s);
    if (edit === 'flag-off') assert.equal(configure(s, { alloy: 1 }, false).ok, true);
    if (edit === 'construction-only') assert.equal(configure(s, {}, true).ok, true);
    if (edit === 'pause') assert.equal(setSupplyPolicyEnabled(s, policy(s).id, false).ok, true);
    if (edit === 'remove') assert.equal(removeSupplyPolicy(s, policy(s).id).ok, true);
    assert.deepEqual(ownership(s), before); const loaded = roundtrip(s); assert.deepEqual(ownership(loaded), before);
  }
});

test('construction imports save preserves cancellation history and retains the actual paid loading job', () => {
  const s = loading(), runId = s.supplyRun.id, jobId = s.supplyRun.jobId, job = structuredClone(s.jobs.find(value => value.id === jobId)); cancelSupplyRun(s);
  assert.equal(s.supplyRun.phase, 'cancelled'); assert.deepEqual(s.jobs.find(value => value.id === jobId), job);
  const loaded = roundtrip(s); assert.equal(policy(loaded).includeConstruction, true); assert.equal(policy(loaded).runId, null);
  assert.equal(policy(loaded).lastRun.id, runId); assert.equal(policy(loaded).lastRun.phase, 'cancelled');
  assert.deepEqual(totalResources(loaded), totalResources(s)); assert.deepEqual(loaded.jobs.find(value => value.id === jobId), job);
});

test('construction imports save rejects any original109-or-earlier present flag before migration', () => {
  const original = JSON.parse(gunzipSync(fixtureBytes()).toString());
  for (const version of [91, 108, 109]) for (const value of [true, false, null, 0, 'true', undefined]) {
    const changed = structuredClone(original); changed.version = version; policy(changed).includeConstruction = value;
    assert.throws(() => validateSupplyPolicies(changed), /supply polic/i);
    if (version === 109 && value !== undefined) assert.throws(() => deserialize(JSON.stringify(changed)), /supply polic/i);
  }
  for (const change of [s => { s.includeConstruction = true; }, s => { s.sites.wreck.includeConstruction = false; }, s => { policy(s).include_construction = true; }]) {
    const changed = structuredClone(original); change(changed); assert.throws(() => deserialize(JSON.stringify(changed)), /supply polic/i);
  }
  validateSupplyPolicies(original); assert.equal(Object.hasOwn(policy(original), 'includeConstruction'), false);
});

test('construction imports save rejects false nonboolean and malformed target policies while preserving positive count rules', () => {
  for (const value of [false, undefined, null, 0, 1, 'true', {}, []]) rejected(s => { policy(s).includeConstruction = value; });
  for (const change of [
    s => { delete policy(s).includeConstruction; },
    s => { policy(s).targets = { alloy: 0 }; }, s => { policy(s).targets = { alloy: -1 }; },
    s => { policy(s).targets = { tools: .5 }; }, s => { policy(s).targets = { unknown: 1 }; },
    s => { policy(s).targets = { water: Infinity }; }, s => { policy(s).targets = { alloy: 1, _items: [] }; },
    s => { policy(s).homeReserve = { alloy: -1 }; },
  ]) rejected(change);
  const s = current({ alloy: 1, components: .5, water: .25 }); policy(s).homeReserve = { alloy: 0 }; validateSupplyPolicies(s); roundtrip(s);
});

test('construction imports save rejects hidden inherited shadow misplaced and shared flag owners', () => {
  for (const change of [
    s => { s.includeConstruction = true; }, s => { s.supplyPolicies.includeConstruction = true; }, s => { s.sites.wreck.includeConstruction = true; },
    s => { policy(s).include_construction = true; }, s => { policy(s).IncludeConstruction = true; }, s => { policy(s)[Symbol('includeConstruction')] = true; },
    s => { Object.defineProperty(policy(s), 'includeConstruction', { value: true, enumerable: false }); },
    s => { Object.setPrototypeOf(policy(s), { includeConstruction: true }); }, s => { s.extra = Object.create({ includeConstruction: true }); },
    s => { s.extra = structuredClone(policy(s)); }, s => { s.extra = policy(s); }, s => { s.extra = s.supplyPolicies; },
    s => { s.extra = s.supplyPolicies.orders; }, s => { s.extra = s; },
  ]) rejected(change);
});

test('construction imports save rejects flag accessors without invoking them', () => {
  let reads = 0;
  for (const target of [s => s, s => policy(s), s => s.sites.wreck]) {
    const s = current(); Object.defineProperty(target(s), 'includeConstruction', { enumerable: true, get() { reads++; return true; } });
    assert.throws(() => validateSupplyPolicies(s), /supply polic/i);
  }
  const s = current(), inherited = {}; Object.defineProperty(inherited, 'includeConstruction', { get() { reads++; return true; } }); s.extra = Object.create(inherited);
  assert.throws(() => validateSupplyPolicies(s), /supply polic/i); assert.equal(reads, 0);
});
