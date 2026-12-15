import { projectPreHydration } from './helpers/legacy-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step, order, launch, recall, loadFreight, unloadFreight, startSupplyRun, cancelSupplyRun, cancelJob } from '../src/simulation.js';
import { add, extract, resourceEntries, syncResources } from '../src/inventory.js';
import { completeFreight } from '../src/freight.js';
import { dockAt } from '../src/expedition.js';
import { updateDeparture, tryDeparture } from '../src/preflight.js';
import { updateSupplyRun } from '../src/supply-runs.js';
import { configureSupplyPolicy, updateSupplyPolicies, setSupplyPolicyEnabled, removeSupplyPolicy } from '../src/supply-policies.js';
import { validateSupplyPolicies } from '../src/supply-policy-persistence.js';

const fixture = suffix => readFileSync(new URL(`./fixtures/supply-policy-schema90.${suffix}`, import.meta.url));
const raw90 = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'all saved state survives exactly');
const roundTrip = s => { const restored = deserialize(serialize(s)); same(restored, s); return restored; };
const policy = s => s.supplyPolicies.orders[0], ops = { launch, recall, loadFreight, unloadFreight };
const reject = (base, mutate) => {
  const changed = structuredClone(base); mutate(changed); const bytes = JSON.stringify(changed);
  assert.throws(() => deserialize(bytes), /supply polic/i); assert.equal(JSON.stringify(changed), bytes);
};
function idle() {
  const s = createGame(74219, { regionSchema: 2 });
  assert.equal(configureSupplyPolicy(s, 'wreck', ['crew-0', 'crew-1'], { water: 1 }, {}, 30, true).ok, true);
  return s;
}
function loading() { const s = idle(); updateSupplyPolicies(s, { startSupplyRun }); assert.equal(s.supplyRun.phase, 'loading'); return s; }
// These are save-format fixtures: existing parcels and native transitions,
// staged physical positions/travel. They do not establish ordinary journey play.
function stageMaterials(job) {
  for (const source of job.sources) { const parcel = extract(source.items, Object.fromEntries(resourceEntries(source.items))); assert.ok(parcel); add(job.materials, parcel); }
}
function finishFreight(s) {
  const job = s.jobs.find(job => job.id === s.supplyRun.jobId); assert.ok(job); stageMaterials(job);
  assert.equal(completeFreight(s, s.crew[0], job), true); s.jobs = s.jobs.filter(other => other !== job);
  for (const c of s.crew) if (c.job === job.id) c.job = null; syncResources(s);
}
function preparing() { const s = loading(); finishFreight(s); assert.equal(s.supplyRun.phase, 'preparing'); return s; }
function outbound() {
  const s = preparing(); updateSupplyRun(s, ops); const job = s.jobs.find(job => job.kind === 'loadShuttle'); assert.ok(job); stageMaterials(job);
  add(s.shuttle.supplies, extract(job.materials, Object.fromEntries(resourceEntries(job.materials)))); s.jobs = s.jobs.filter(other => other !== job);
  updateDeparture(s, order, () => assert.fail('fixture has no assigned workers'));
  for (const id of s.supplyRun.crewIds) Object.assign(s.crew.find(c => c.id === id), { x: 16, y: 11, z: 0 });
  tryDeparture(s, () => {}); syncResources(s); assert.equal(s.supplyRun.phase, 'outbound'); return s;
}
function unloading() { const s = outbound(); s.mission.remaining = 1; step(s); assert.equal(s.supplyRun.phase, 'unloading'); return s; }
function returning() { const s = unloading(); finishFreight(s); assert.equal(s.supplyRun.phase, 'returning'); return s; }
function complete() {
  const s = returning(); updateSupplyRun(s, ops); const dock = dockAt(s.sites.wreck);
  for (const id of s.supplyRun.crewIds) Object.assign(s.crew.find(c => c.id === id), { x: dock.x, y: dock.y, z: 0 });
  step(s); assert.equal(s.mission.phase, 'returning'); s.mission.remaining = 1; step(s);
  assert.equal(s.supplyRun.phase, 'complete'); assert.equal(policy(s).completed, 1); return s;
}

test('genuine schema90 preserves its pending native run and continuation without inventing policies', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw90), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '20fed33d6ffd9872c5f4bd3403fd5613c3b63b74e29958ed5edf9ecd3f910407');
  const old = JSON.parse(raw90), s = deserialize(raw90); assert.equal(old.version, 90); assert.equal(old.tick, 3);
  assert.equal(old.supplyRun.phase, 'loading'); assert.equal(Object.hasOwn(s, 'supplyPolicies'), false);
  old.version = VERSION; same(old, projectPreHydration(s)); roundTrip(s); step(s, provenance.continuation.ticks);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 90;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256); assert.equal(Object.hasOwn(s, 'supplyPolicies'), false); roundTrip(s);
});

test('idle policies and every native run phase reload with exact state and deterministic continuation', () => {
  for (const make of [idle, loading, preparing, outbound, unloading, returning, complete]) {
    const s = make(), before = serialize(s); validateSupplyPolicies(s); assert.equal(serialize(s), before);
    const restored = roundTrip(s); step(s); step(restored); same(s, restored); roundTrip(restored);
  }
});

test('active policy edits, paused trips, removals and native terminal outcomes remain loadable', () => {
  const s = loading(), run = structuredClone(s.supplyRun);
  assert.equal(configureSupplyPolicy(s, 'wreck', ['crew-2', 'crew-3'], { alloy: 5 }, { water: 2 }, 99, false).ok, true);
  assert.deepEqual(s.supplyRun, run); roundTrip(s);
  setSupplyPolicyEnabled(s, policy(s).id, true); roundTrip(s);
  cancelSupplyRun(s); assert.equal(policy(s).enabled, false); roundTrip(s);
  setSupplyPolicyEnabled(s, policy(s).id, true); roundTrip(s);
  const interrupted = loading(); cancelJob(interrupted, interrupted.supplyRun.jobId); roundTrip(interrupted);
  const removed = loading(); removeSupplyPolicy(removed, policy(removed).id); roundTrip(removed); assert.equal(removed.supplyRun.phase, 'loading');
});

test('historical policies survive later crew death, location changes and a completed run being replaced', () => {
  const s = complete(), last = structuredClone(policy(s).lastRun); s.tick++;
  s.crew[0].health = 0; s.crew[0].site = 'transit'; delete s.supplyRun;
  validateSupplyPolicies(s); assert.deepEqual(policy(s).lastRun, last);
});

test('old versions and nested or disguised owners reject policy state before migration', () => {
  const s = loading(), old = JSON.parse(raw90);
  for (const value of [null, {}, s.supplyPolicies]) reject(old, copy => { copy.supplyPolicies = structuredClone(value); });
  for (const select of [s => s.crew[0], s => s.shuttle, s => s.sites.wreck, s => s.sites.surface.tiles[0], s => s.jobs[0]])
    reject(s, copy => { select(copy).supplyPolicies = structuredClone(copy.supplyPolicies); });
  reject(s, copy => { copy.supplyPolicy = {}; }); reject(s, copy => { copy.crew[0].supplyPolicyId = policy(copy).id; });
  const escaped = raw90.replace('"version":90', '"version":90,"supply\\u0050olicies":{}');
  assert.throws(() => deserialize(escaped), /supply polic/i);
});

test('strict registry and configuration validation rejects unknown fields, forged identities and resource metadata', () => {
  const s = idle();
  for (const value of [null, [], {}, { schema: 2, orders: [] }, { schema: 1, orders: [], extra: 1 }]) reject(s, copy => { copy.supplyPolicies = value; });
  for (const mutate of [
    p => { p.extra = true; }, p => { delete p.enabled; }, p => { p.id = 'supply-policy-01'; }, p => { p.id = `supply-policy-${s.nextId}`; },
    p => { p.site = 'surface'; }, p => { p.site = 'absent'; }, p => { p.crewIds = []; }, p => { p.crewIds = ['crew-0']; },
    p => { p.crewIds = ['crew-0', 'crew-0']; }, p => { p.crewIds = ['crew-0', 'absent']; },
    p => { p.targets = {}; }, p => { p.targets.water = 0; }, p => { p.targets._heat = 1; }, p => { p.targets.tools = .5; },
    p => { p.homeReserve.water = -1; }, p => { p.homeReserve.tools = .5; }, p => { p.homeReserve._food = []; },
    p => { p.interval = 0; }, p => { p.interval = 86401; }, p => { p.enabled = 1; }, p => { p.nextTick = 86401; },
    p => { p.nextTick = -.5; }, p => { p.createdAt = 1; }, p => { p.updatedAt = -1; }, p => { p.completed = 1; },
  ]) reject(s, copy => mutate(policy(copy)));
  reject(s, copy => { copy.supplyPolicies.orders.push(structuredClone(policy(copy))); });
  reject(s, copy => { copy.supplyPolicies.orders.push({ ...structuredClone(policy(copy)), id: `supply-policy-${copy.nextId++}` }); });
});

test('active associations and last outcomes cannot forge exact run ownership or completion', () => {
  const s = loading();
  for (const mutate of [p => { p.runId = 'supply-999'; }, p => { p.runId = p.id; }, p => { p.site = 'comet'; }, p => { p.lastRun = {}; }]) reject(s, copy => mutate(policy(copy)));
  const done = complete();
  for (const mutate of [
    p => { p.runId = p.lastRun.id; }, p => { p.completed = 0; }, p => { p.completed = 2; },
    p => { p.lastRun.extra = true; }, p => { p.lastRun.at++; }, p => { p.lastRun.deliveredAt = null; },
    p => { p.lastRun.returnedAt = null; }, p => { p.lastRun.reason = 'player'; }, p => { p.lastRun.phase = 'cancelled'; },
    p => { p.lastRun.id = 'supply-0'; }, p => { p.lastRun.deliveredAt = p.lastRun.at + 1; },
  ]) reject(done, copy => mutate(policy(copy)));
});

test('lost-run interruption remains an honest loadable failure without a retained run', () => {
  for (const missing of [true, false]) {
    const s = loading();
    if (missing) delete s.supplyRun;
    else Object.assign(s.supplyRun, { phase: 'cancelled', reason: 'player' }); // Deliberately absent semantic event.
    updateSupplyPolicies(s, { startSupplyRun });
    assert.equal(policy(s).lastRun.reason, 'run_missing'); assert.equal(policy(s).enabled, false); roundTrip(s);
  }
});
