import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { projectPreDaylight } from './helpers/legacy-projection.js';
import { VERSION } from '../src/data.js';
import { createGame, at, deserialize, serialize, step, order, launch, recall, loadFreight, unloadFreight, startSupplyRun, cancelSupplyRun, cancelJob } from '../src/simulation.js';
import { add, extract, resourceEntries, syncResources } from '../src/inventory.js';
import { completeFreight } from '../src/freight.js';
import { dockAt } from '../src/expedition.js';
import { updateDeparture, tryDeparture } from '../src/preflight.js';
import { updateSupplyRun } from '../src/supply-runs.js';
import { configureSupplyPolicy, updateSupplyPolicies, setSupplyPolicyEnabled, removeSupplyPolicy } from '../src/supply-policies.js';
import { gateOriginalSupplyReturns, validateSupplyPolicies } from '../src/supply-policy-persistence.js';
import { gateOriginalReturnFreight, validateSupplyRun } from '../src/supply-persistence.js';

const fixture = suffix => readFileSync(new URL(`./fixtures/supply-surplus-schema115.${suffix}`, import.meta.url));
const raw115 = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const hash = value => createHash('sha256').update(value).digest('hex');
const policy = s => s.supplyPolicies.orders[0], ops = { launch, recall, loadFreight, unloadFreight };
const roundTrip = s => { const bytes = serialize(s), restored = deserialize(bytes); assert.equal(serialize(restored), bytes); return restored; };
const reject = (base, change, pattern = /supply polic|supply run/i) => {
  const s = structuredClone(base); change(s); const bytes = JSON.stringify(s);
  assert.throws(() => deserialize(bytes), pattern); assert.equal(JSON.stringify(s), bytes);
};
function configure(s, targets = {}, plan = undefined, enabled = true) {
  const result = configureSupplyPolicy(s, 'wreck', ['crew-0', 'crew-1'], targets, {}, 30, enabled, false, plan);
  assert.equal(result.ok, true, result.message);
}
function idle(mode = 'pickup') {
  const s = createGame(74219, { regionSchema: 2 });
  // Explicit supplied format fixture: move two finite original home components
  // once to the native remote dock. No inventory is invented; this does not
  // establish an ordinary base startup or automatic production chain.
  const parcel = extract(at(s.sites.surface, 8, 10).stock, { components: 2 }); assert.ok(parcel);
  add(dockAt(s.sites.wreck).imports, parcel); syncResources(s);
  configure(s, mode === 'pickup' ? {} : { water: 1 }, { targets: { components: 3 }, reserve: { components: 1 } }); return s;
}
function active(mode = 'pickup') {
  const s = idle(mode); updateSupplyPolicies(s, { startSupplyRun });
  assert.ok(s.supplyRun); assert.equal(policy(s).runId, s.supplyRun.id);
  assert.deepEqual(s.supplyRun.returnFreight.items, { components: 1 });
  assert.equal(s.supplyRun.returnReserve.components, 1); return s;
}
// Remaining fixtures stage native reserved parcels, work completion, boarding
// positions and travel. They test save phases, not autonomous journey timing.
function stageMaterials(job) {
  for (const source of job.sources) { const parcel = extract(source.items, Object.fromEntries(resourceEntries(source.items))); assert.ok(parcel); add(job.materials, parcel); }
}
function finishFreight(s) {
  const job = s.jobs.find(job => job.id === s.supplyRun.jobId); assert.ok(job); stageMaterials(job);
  assert.equal(completeFreight(s, s.crew[0], job), true); s.jobs = s.jobs.filter(other => other !== job);
  for (const c of s.crew) if (c.job === job.id) c.job = null; syncResources(s);
}
function depart(s) {
  if (s.supplyRun.phase === 'loading') finishFreight(s);
  updateSupplyRun(s, ops); const job = s.jobs.find(job => job.kind === 'loadShuttle'); assert.ok(job); stageMaterials(job);
  add(s.shuttle.supplies, extract(job.materials, Object.fromEntries(resourceEntries(job.materials)))); s.jobs = s.jobs.filter(other => other !== job);
  updateDeparture(s, order, () => assert.fail('fixture has no assigned workers'));
  for (const id of s.supplyRun.crewIds) Object.assign(s.crew.find(c => c.id === id), { x: 16, y: 11, z: 0 });
  tryDeparture(s, () => {}); syncResources(s); assert.equal(s.supplyRun.phase, 'outbound');
}
function arrive(s) {
  s.mission.remaining = 1; step(s);
  if (s.supplyRun.phase === 'unloading') finishFreight(s);
  assert.equal(s.supplyRun.phase, 'loading_return');
  if (!s.supplyRun.jobId) updateSupplyRun(s, ops); assert.ok(s.supplyRun.jobId);
}
function returnHome(s) {
  finishFreight(s); assert.equal(s.supplyRun.phase, 'returning'); updateSupplyRun(s, ops);
  const dock = dockAt(s.sites.wreck);
  for (const id of s.supplyRun.crewIds) {
    const crew = s.crew.find(c => c.id === id); assert.ok(!crew.carry); Object.assign(crew, { x: dock.x, y: dock.y, z: dock.z ?? 0 });
  }
  step(s); assert.equal(s.mission.phase, 'returning'); s.mission.remaining = 1; step(s);
  assert.equal(s.supplyRun.phase, 'unloading_home'); assert.equal(s.mission, null);
  if (!s.supplyRun.jobId) updateSupplyRun(s, ops); assert.ok(s.supplyRun.jobId);
}
function home(mode = 'pickup') { const s = active(mode); depart(s); arrive(s); returnHome(s); return s; }
function done(mode = 'pickup') { const s = home(mode); finishFreight(s); assert.equal(s.supplyRun.phase, 'complete'); assert.equal(policy(s).completed, 1); return s; }

// The immutable115 source supplied these exact old bytes and two-tick future.
test('surplus save genuine115 keeps policies and exact continuation free of new optional state', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw115), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '350c924c791aff30ec2944b5d91d2b16bcfe4e8478cdf49423036aa39f2ec16d');
  const old = JSON.parse(raw115), s = deserialize(raw115); assert.equal(old.version, 115); assert.equal(s.version, VERSION);
  assert.equal(Object.hasOwn(policy(s), 'returnPlan'), false); assert.deepEqual(s.supplyPolicies, old.supplyPolicies);
  // The only post-115 field neutral to this oracle is the legacy daylight calendar.
  old.version = VERSION; assert.equal(hash(serialize(projectPreDaylight(s))), hash(serialize(old))); roundTrip(s);
  step(s, provenance.continuation.ticks); assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  const future = projectPreDaylight(JSON.parse(serialize(s))); future.version = 115; assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

for (const mode of ['pickup', 'two-way']) test(`surplus save ${mode} policies and all native phases round-trip with identical continuation`, () => {
  const s = active(mode);
  function check() {
    const bytes = serialize(s), copy = roundTrip(s), next = structuredClone(s);
    validateSupplyRun(s); validateSupplyPolicies(s); assert.equal(serialize(s), bytes);
    step(copy); step(next); assert.equal(serialize(copy), serialize(next)); roundTrip(copy);
  }
  check(); if (s.supplyRun.phase === 'loading') { finishFreight(s); check(); }
  depart(s); check(); arrive(s); check();
  finishFreight(s); check();
  // returnHome normally finishes the load. The remainder uses the same native
  // return transitions without starting another freight job.
  updateSupplyRun(s, ops); const dock = dockAt(s.sites.wreck);
  for (const id of s.supplyRun.crewIds) Object.assign(s.crew.find(c => c.id === id), { x: dock.x, y: dock.y, z: dock.z ?? 0 });
  step(s); assert.equal(s.mission.phase, 'returning'); s.mission.remaining = 1; step(s); check();
  finishFreight(s); check();
  const last = policy(s).lastRun;
  assert.deepEqual(last.returnOutcome, { pickupArrivedAt: s.supplyRun.pickupTrip?.arrivedAt ?? null, loadedAt: s.supplyRun.returnFreight.loadedAt, deliveredAt: s.supplyRun.returnFreight.deliveredAt });
  assert.equal(last.returnOutcome.deliveredAt, last.at);
  assert.equal(mode === 'pickup' ? last.deliveredAt : last.returnOutcome.pickupArrivedAt, null);
});

test('surplus save optional absence removal empty outbound targets and exact sparse plan survive reload', () => {
  const s = idle(); roundTrip(s); assert.deepEqual(policy(s).targets, {});
  configure(s, { water: 1 }, undefined, false); assert.equal(Object.hasOwn(policy(s), 'returnPlan'), false); roundTrip(s);
  configure(s, {}, { targets: { water: .25, tools: 1 }, reserve: { water: 0, tools: 0 } }, false); roundTrip(s);
  configure(s, {}, { targets: { components: 3 }, reserve: {} }, false); roundTrip(s);
});

test('surplus save active policy edits pauses and removal preserve detached frozen run intent', () => {
  const s = active(), run = structuredClone(s.supplyRun);
  assert.equal(configureSupplyPolicy(s, 'wreck', ['crew-2', 'crew-3'], { food: 2 }, { water: 4 }, 99, false, false, { targets: { alloy: 9 }, reserve: { alloy: 3 } }).ok, true);
  assert.deepEqual(s.supplyRun, run); roundTrip(s);
  setSupplyPolicyEnabled(s, policy(s).id, true); roundTrip(s);
  configure(s, { water: 1 }, undefined, false); assert.equal(Object.hasOwn(policy(s), 'returnPlan'), false); assert.deepEqual(s.supplyRun, run); roundTrip(s);
  removeSupplyPolicy(s, policy(s).id); assert.deepEqual(s.supplyRun, run); roundTrip(s);
});

test('surplus save cancellation before loading and after crew return records truthful partial return outcomes', () => {
  for (const make of [active, home]) {
    const s = make(), run = structuredClone(s.supplyRun); assert.equal(cancelSupplyRun(s).ok, true); roundTrip(s);
    const last = policy(s).lastRun; assert.equal(last.phase, 'cancelled'); assert.equal(last.returnedAt, run.returnedAt);
    assert.equal(last.returnOutcome.deliveredAt, null); assert.equal(last.returnOutcome.loadedAt, run.returnFreight.loadedAt);
    if (run.jobId) cancelJob(s, run.jobId); roundTrip(s);
  }
});

test('surplus save completed histories survive removed return settings consumed cargo later deaths and refits', () => {
  const s = done(), last = structuredClone(policy(s).lastRun);
  configure(s, { water: 1 }, undefined, false); roundTrip(s); assert.deepEqual(policy(s).lastRun, last);
  s.tick++; s.crew[0].health = 0; s.crew[0].site = 'transit'; s.shuttle.fit = 'courier'; delete s.supplyRun;
  validateSupplyPolicies(s); assert.deepEqual(policy(s).lastRun, last);
});

test('surplus save original115 and earlier reject plans outcomes reserves aliases and escaped fields', () => {
  for (const version of [40, 113, 114, 115]) for (const key of ['returnPlan', 'return_plan', 'ReturnPlan', 'returnOutcome', 'return_outcome', 'returnReserve', 'return_reserve']) {
    const s = JSON.parse(raw115); s.version = version; s.extra = { [key]: {} }; const bytes = JSON.stringify(s);
    assert.throws(() => gateOriginalSupplyReturns(s, version), /supply polic/i);
    assert.throws(() => gateOriginalSupplyReturns(bytes.replace(`"${key}"`, `"\\u${key.charCodeAt(0).toString(16).padStart(4, '0')}${key.slice(1)}"`), version), /supply polic/i);
    if (/reserve/i.test(key)) assert.throws(() => gateOriginalReturnFreight(s, version), /supply run/i);
    assert.equal(JSON.stringify(s), bytes);
  }
  for (const key of ['returnPlan', 'returnOutcome', 'returnReserve']) reject(JSON.parse(raw115), s => { s.extra = { [key]: {} }; });
  let reads = 0;
  for (const key of ['returnPlan', 'returnOutcome', 'returnReserve']) {
    const getter = JSON.parse(raw115); Object.defineProperty(getter, key, { get() { reads++; return {}; } });
    assert.throws(() => gateOriginalSupplyReturns(getter, 115), /supply polic/i);
    const inherited = JSON.parse(raw115); Object.setPrototypeOf(inherited.jobs, Object.assign(Object.create(Array.prototype), { [key]: {} }));
    assert.throws(() => gateOriginalSupplyReturns(inherited, 115), /supply polic/i);
  }
  assert.equal(reads, 0);
});

test('surplus save strict plans reject invalid fields counts prototypes getters and shared ownership', () => {
  const base = idle();
  for (const plan of [null, [], {}, { targets: {}, reserve: {} }, { targets: { water: 1 } }, { targets: { water: 1 }, reserve: {}, extra: true }]) reject(base, s => { policy(s).returnPlan = plan; });
  for (const [key, values] of [['targets', [{ water: 0 }, { water: -1 }, { water: '1' }, { tools: .5 }, { unknown: 1 }]], ['reserve', [null, [], { water: -1 }, { tools: .5 }, { unknown: 1 }]]]) {
    for (const value of values) reject(base, s => { policy(s).returnPlan[key] = value; });
  }
  let reads = 0;
  for (const change of [
    s => Object.defineProperty(policy(s), 'returnPlan', { enumerable: true, get() { reads++; return {}; } }),
    s => Object.defineProperty(policy(s).returnPlan, 'targets', { enumerable: true, get() { reads++; return {}; } }),
    s => Object.defineProperty(policy(s).returnPlan.targets, 'components', { enumerable: true, get() { reads++; return 3; } }),
    s => Object.defineProperty(policy(s).crewIds, '0', { enumerable: true, get() { reads++; return 'crew-0'; } }),
    s => Object.defineProperty(policy(s).returnPlan, 'reserve', { enumerable: false, value: {} }),
    s => { s.copy = policy(s).returnPlan; }, s => { s.copy = policy(s).returnPlan.targets; }, s => { s.copy = policy(s).returnPlan.reserve; },
    s => { s.copy = policy(s); }, s => { s.copy = s.supplyPolicies.orders; },
    s => Object.setPrototypeOf(s.jobs, Object.assign(Object.create(Array.prototype), { returnPlan: {} })),
    s => { s.jobs.returnPlan = {}; }, s => { s.crew[0][Symbol('returnPlan')] = {}; },
  ]) { const s = structuredClone(base); change(s); assert.throws(() => validateSupplyPolicies(s), /supply polic/i); }
  assert.equal(reads, 0);
});

test('surplus save run reserves are optional exact detached nonnegative maps requiring return freight', () => {
  const base = active();
  for (const reserve of [null, [], { water: -1 }, { tools: .5 }, { unknown: 1 }, { water: '1' }]) reject(base, s => { s.supplyRun.returnReserve = reserve; });
  const empty = structuredClone(base); empty.supplyRun.returnReserve = {}; roundTrip(empty);
  const absent = structuredClone(base); delete absent.supplyRun.returnReserve; roundTrip(absent);
  const delivery = createGame(74219, { regionSchema: 2 }); assert.equal(startSupplyRun(delivery, 'wreck', ['crew-0', 'crew-1'], { water: 1 }).ok, true);
  reject(delivery, s => { s.supplyRun.returnReserve = {}; });
  let reads = 0;
  for (const change of [
    s => Object.defineProperty(s.supplyRun, 'returnReserve', { enumerable: true, get() { reads++; return {}; } }),
    s => Object.defineProperty(s.supplyRun.returnReserve, 'components', { enumerable: true, get() { reads++; return 1; } }),
    s => { s.copy = s.supplyRun.returnReserve; },
    s => { s.supplyRun.returnReserve = s.supplyRun.returnFreight.items; },
    s => Object.setPrototypeOf(s.jobs, Object.assign(Object.create(Array.prototype), { returnReserve: {} })),
    s => { s.jobs.returnReserve = {}; },
    s => { s.crew[0][Symbol('returnReserve')] = {}; },
  ]) { const s = structuredClone(base); change(s); assert.throws(() => validateSupplyRun(s), /supply run/i); }
  assert.equal(reads, 0);
});

test('surplus save outcome shape owners descriptors and retained-run agreement are exact', () => {
  const base = done();
  for (const outcome of [null, [], {}, { pickupArrivedAt: null, loadedAt: null }, { ...policy(base).lastRun.returnOutcome, extra: true }]) reject(base, s => { policy(s).lastRun.returnOutcome = outcome; });
  reject(base, s => { delete policy(s).lastRun.returnOutcome; });
  reject(base, s => { policy(s).lastRun.returnOutcome.loadedAt--; });
  let reads = 0;
  for (const change of [
    s => Object.defineProperty(policy(s).lastRun, 'returnOutcome', { enumerable: true, get() { reads++; return {}; } }),
    s => Object.defineProperty(policy(s).lastRun.returnOutcome, 'loadedAt', { enumerable: true, get() { reads++; return 0; } }),
    s => Object.defineProperty(policy(s).lastRun, 'id', { enumerable: true, get() { reads++; return 'supply-1'; } }),
    s => { s.copy = policy(s).lastRun.returnOutcome; }, s => { s.copy = policy(s).lastRun; },
    s => { policy(s).returnOutcome = {}; }, s => { s.jobs.returnOutcome = {}; },
  ]) { const s = structuredClone(base); change(s); assert.throws(() => validateSupplyPolicies(s), /supply polic/i); }
  assert.equal(reads, 0);
});

test('surplus save outcome proof prefix separates pickup arrival outward delivery crew return and home delivery', () => {
  for (const mode of ['pickup', 'two-way']) {
    const s = done(mode);
    for (const key of ['loadedAt', 'deliveredAt']) for (const value of [null, -1, s.tick + 1, '0', false, .5]) reject(s, copy => { policy(copy).lastRun.returnOutcome[key] = value; });
    reject(s, copy => { const last = policy(copy).lastRun; last.deliveredAt = last.at; last.returnOutcome.pickupArrivedAt = last.at; });
    reject(s, copy => { policy(copy).lastRun.returnedAt = null; });
    reject(s, copy => { policy(copy).lastRun.reason = 'player'; });
    reject(s, copy => { policy(copy).completed = 0; });
    const independent = structuredClone(s); delete independent.supplyRun;
    reject(independent, copy => { policy(copy).lastRun.returnOutcome.deliveredAt = policy(copy).lastRun.returnedAt - 1; });
    const interrupted = home(mode); cancelSupplyRun(interrupted);
    assert.notEqual(policy(interrupted).lastRun.returnedAt, null); assert.equal(policy(interrupted).lastRun.returnOutcome.deliveredAt, null); roundTrip(interrupted);
    reject(interrupted, copy => { policy(copy).lastRun.returnOutcome.deliveredAt = copy.tick; });
  }
});

test('surplus save missing-run fallback retains its old failure shape without invented return proof', () => {
  const s = active(); delete s.supplyRun; updateSupplyPolicies(s, { startSupplyRun });
  assert.equal(policy(s).lastRun.reason, 'run_missing'); assert.equal(Object.hasOwn(policy(s).lastRun, 'returnOutcome'), false); roundTrip(s);
});
