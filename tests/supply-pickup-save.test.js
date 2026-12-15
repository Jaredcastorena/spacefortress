import test from 'node:test';
import { projectPreDaylight } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step, order, launch, recall, loadFreight, unloadFreight, cancelJob } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { add, extract, resourceEntries, syncResources } from '../src/inventory.js';
import { completeFreight } from '../src/freight.js';
import { dockAt } from '../src/expedition.js';
import { updateDeparture, tryDeparture } from '../src/preflight.js';
import { updateSupplyRun, cancelSupplyRun, interruptSupplyRun } from '../src/supply-runs.js';
import { gateOriginalReturnFreight, validateSupplyRun } from '../src/supply-persistence.js';

const fixture = suffix => readFileSync(new URL(`./fixtures/supply-pickup-schema114.${suffix}`, import.meta.url));
const raw114 = gunzipSync(fixture('json.gz')).toString();
const provenance = JSON.parse(fixture('provenance.json'));
const hash = value => createHash('sha256').update(value).digest('hex');
const ops = { launch, recall, loadFreight, unloadFreight };
const roundTrip = s => { const bytes = serialize(s), restored = deserialize(bytes); assert.equal(serialize(restored), bytes); return restored; };
const reject = (base, mutate) => {
  const s = structuredClone(base); mutate(s); const bytes = JSON.stringify(s);
  assert.throws(() => deserialize(bytes), /supply run/i); assert.equal(JSON.stringify(s), bytes);
};
const act = (s, args) => { const result = executeAction(s, 'supply.start', args); assert.equal(result.ok, true, result.message); };
const request = { site: 'wreck', crewIds: ['crew-0', 'crew-1'], items: {}, returnItems: { components: 1 } };

// Format fixtures accelerate existing paid work and travel only. An initial
// ordinary-shaped return order delivers two finite home components and brings
// one back, leaving the other at its actual remote dock. No resource is granted
// or moved directly between sites. This establishes save-format phases, not an
// autonomous two-trip or sustained-settlement acceptance run.
function stageMaterials(job) {
  for (const source of job.sources) {
    const parcel = extract(source.items, Object.fromEntries(resourceEntries(source.items)));
    assert.ok(parcel); add(job.materials, parcel);
  }
}
function finishFreight(s) {
  const job = s.jobs.find(job => job.id === s.supplyRun.jobId); assert.ok(job); stageMaterials(job);
  assert.equal(completeFreight(s, s.crew[0], job), true);
  s.jobs = s.jobs.filter(other => other !== job);
  for (const crew of s.crew) if (crew.job === job.id) crew.job = null;
  syncResources(s);
}
function depart(s) {
  updateSupplyRun(s, ops);
  const job = s.jobs.find(job => job.kind === 'loadShuttle'); assert.ok(job); stageMaterials(job);
  add(s.shuttle.supplies, extract(job.materials, Object.fromEntries(resourceEntries(job.materials))));
  s.jobs = s.jobs.filter(other => other !== job);
  updateDeparture(s, order, () => assert.fail('fixture has no assigned workers'));
  for (const id of s.supplyRun.crewIds) Object.assign(s.crew.find(c => c.id === id), { x: 16, y: 11, z: 0 });
  tryDeparture(s, () => {}); syncResources(s); assert.equal(s.supplyRun.phase, 'outbound');
}
function returnHome(s) {
  updateSupplyRun(s, ops); assert.equal(s.mission.phase, 'boarding');
  const dock = dockAt(s.sites.wreck);
  for (const id of s.supplyRun.crewIds) {
    const crew = s.crew.find(c => c.id === id); assert.ok(!crew.carry);
    Object.assign(crew, { x: dock.x, y: dock.y, z: dock.z ?? 0 });
  }
  step(s); assert.equal(s.mission.phase, 'returning'); s.mission.remaining = 1; step(s);
  assert.equal(s.supplyRun.phase, 'unloading_home'); assert.equal(s.mission, null);
  if (!s.supplyRun.jobId) updateSupplyRun(s, ops);
  assert.ok(s.supplyRun.jobId);
}
function preparing() {
  const s = createGame(74219, { regionSchema: 2 });
  act(s, { ...request, items: { components: 2 } }); finishFreight(s); depart(s);
  s.mission.remaining = 1; step(s); assert.equal(s.supplyRun.phase, 'unloading'); finishFreight(s);
  updateSupplyRun(s, ops); finishFreight(s); returnHome(s); finishFreight(s);
  assert.equal(s.supplyRun.phase, 'complete'); assert.equal(dockAt(s.sites.wreck).imports.components, 1);
  act(s, request); assert.equal(s.supplyRun.phase, 'preparing'); return s;
}
function outbound() { const s = preparing(); depart(s); return s; }
function loadingReturn() {
  const s = outbound(); s.mission.remaining = 1; step(s);
  assert.equal(s.supplyRun.phase, 'loading_return'); assert.notEqual(s.supplyRun.pickupTrip.arrivedAt, null);
  if (!s.supplyRun.jobId) updateSupplyRun(s, ops);
  assert.ok(s.supplyRun.jobId); return s;
}
function returning() { const s = loadingReturn(); finishFreight(s); assert.equal(s.supplyRun.phase, 'returning'); return s; }
function unloadingHome() { const s = returning(); returnHome(s); return s; }
function complete() { const s = unloadingHome(); finishFreight(s); assert.equal(s.supplyRun.phase, 'complete'); return s; }

// Original bytes and continuation are captured with the immutable114 runtime.
test('pickup save genuine114 keeps return intent exact and gains no pickup metadata', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw114), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'a52f3166801d34ae639a29c898d37380946f3e68d1cb91e8f710cee167aca99a');
  const old = JSON.parse(raw114), s = deserialize(raw114); assert.equal(old.version, 114); assert.equal(s.version, VERSION);
  assert.equal(Object.hasOwn(s.supplyRun, 'pickupTrip'), false); assert.deepEqual(s.supplyRun, old.supplyRun);
  old.version = VERSION; assert.equal(serialize(projectPreDaylight(s)), serialize(old)); roundTrip(s);
  step(s, provenance.continuation.ticks); assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  const continued = projectPreDaylight(JSON.parse(serialize(s))); continued.version = 114;
  assert.equal(hash(JSON.stringify(continued)), provenance.continuation.jsonSHA256); roundTrip(s);
});

for (const make of [preparing, outbound, loadingReturn, returning, unloadingHome, complete]) {
  test(`pickup save ${make.name} preserves empty outward proof and exact next-tick continuation`, () => {
    const s = make(), restored = roundTrip(roundTrip(s));
    assert.deepEqual(s.supplyRun.items, {}); assert.equal(s.supplyRun.loadedAt, null); assert.equal(s.supplyRun.deliveredAt, null);
    const before = serialize(s); validateSupplyRun(s); assert.equal(serialize(s), before);
    step(s); step(restored); assert.equal(serialize(restored), serialize(s)); roundTrip(restored);
  });
}

test('pickup save current absence and nonempty return orders retain existing record shapes', () => {
  const s = createGame(1174); assert.equal(Object.hasOwn(roundTrip(s), 'supplyRun'), false);
  act(s, { ...request, items: { water: 1 } }); assert.equal(Object.hasOwn(s.supplyRun, 'pickupTrip'), false); roundTrip(s);
  const old = JSON.parse(raw114), before = JSON.stringify(old); gateOriginalReturnFreight(old, 114); assert.equal(JSON.stringify(old), before);
});

test('pickup save cancellation and interruptions retain only confirmed arrival cargo and crew prefixes', () => {
  for (const make of [preparing, outbound, loadingReturn, returning, unloadingHome]) {
    const s = make(), pickup = structuredClone(s.supplyRun.pickupTrip), freight = structuredClone(s.supplyRun.returnFreight), jobId = s.supplyRun.jobId;
    assert.equal(cancelSupplyRun(s).ok, true); roundTrip(s);
    if (jobId) cancelJob(s, jobId);
    assert.equal(s.supplyRun.jobId, jobId); assert.deepEqual(s.supplyRun.pickupTrip, pickup); assert.deepEqual(s.supplyRun.returnFreight, freight); roundTrip(s);
  }
  for (const reason of ['departure_cancelled', 'terminal_unavailable', 'safety_recall']) {
    const s = preparing(); interruptSupplyRun(s, reason); roundTrip(s);
    assert.equal(s.supplyRun.loadedAt, null); assert.equal(s.supplyRun.deliveredAt, null);
  }
  const arrived = loadingReturn(); interruptSupplyRun(arrived, 'safety_recall'); roundTrip(arrived);
});

test('pickup save terminal history survives later consumed cargo manual travel deaths and refits', () => {
  const s = complete(), run = structuredClone(s.supplyRun); s.tick++;
  s.crew[0].health = 0; s.crew[0].site = 'transit'; s.shuttle.fit = 'courier'; s.shuttle.freight = {};
  validateSupplyRun(s); assert.deepEqual(s.supplyRun, run);
});

test('pickup save old schemas reject future pickup fields and aliases before migration', () => {
  for (const version of [40, 89, 113, 114]) for (const key of ['pickupTrip', 'pickup_trip', 'PickupTrip', 'pickupTrips']) {
    const s = JSON.parse(raw114); s.version = version; s.extra = { [key]: { arrivedAt: null } };
    const bytes = JSON.stringify(s); assert.throws(() => gateOriginalReturnFreight(s, version), /supply run/i);
    assert.throws(() => gateOriginalReturnFreight(bytes.replace(`"${key}"`, `"\\u${key.charCodeAt(0).toString(16).padStart(4, '0')}${key.slice(1)}"`), version), /supply run/i);
    assert.equal(JSON.stringify(s), bytes);
  }
  const old = JSON.parse(raw114); old.supplyRun.pickupTrip = { arrivedAt: null };
  assert.throws(() => deserialize(JSON.stringify(old)), /supply run/i);
  const prior = JSON.parse(raw114); prior.version = 113; assert.throws(() => gateOriginalReturnFreight(prior, 113), /supply run/i);
});

test('pickup save getters inherited fields hidden aliases and shared owners reject without getter reads', () => {
  const base = preparing(); let reads = 0;
  const changes = [
    s => Object.defineProperty(s.supplyRun, 'pickupTrip', { enumerable: true, get() { reads++; return {}; } }),
    s => Object.defineProperty(s.supplyRun.pickupTrip, 'arrivedAt', { enumerable: true, get() { reads++; return null; } }),
    s => Object.defineProperty(s.supplyRun.pickupTrip, 'arrivedAt', { enumerable: false, value: null }),
    s => { delete s.supplyRun.pickupTrip; Object.setPrototypeOf(s.supplyRun, { pickupTrip: {} }); },
    s => Object.setPrototypeOf(s.jobs, Object.assign(Object.create(Array.prototype), { pickupTrip: {} })),
    s => { s.jobs.pickupTrip = { arrivedAt: null }; },
    s => { s.crew[0][Symbol('pickupTrip')] = {}; },
    s => { s.other = s.supplyRun.pickupTrip; },
    s => { s.supplyRun.items = s.supplyRun.pickupTrip; },
  ];
  for (const change of changes) { const s = structuredClone(base); change(s); assert.throws(() => validateSupplyRun(s), /supply run/i); }
  // JSON retains record keys but discards named array properties; the raw
  // array-owner attack is therefore checked directly in changes above.
  for (const owner of [s => s, s => s.shuttle, s => s.crew[0], s => s.sites.wreck]) reject(base, s => { owner(s).pickupTrip = { arrivedAt: null }; });
  const old = JSON.parse(raw114); Object.defineProperty(old.supplyRun, 'pickupTrip', { get() { reads++; return {}; } });
  assert.throws(() => gateOriginalReturnFreight(old, 114), /supply run/i);
  const inherited = JSON.parse(raw114); Object.setPrototypeOf(inherited.jobs, Object.assign(Object.create(Array.prototype), { pickupTrip: {} }));
  assert.throws(() => gateOriginalReturnFreight(inherited, 114), /supply run/i); assert.equal(reads, 0);
});

test('pickup save exact metadata requires an empty outward manifest and positive return intent', () => {
  const s = preparing();
  for (const value of [null, false, [], {}, { arrivedAt: null, extra: true }]) reject(s, copy => { copy.supplyRun.pickupTrip = value; });
  for (const value of [null, [], { water: 0 }, { components: 1 }]) reject(s, copy => { copy.supplyRun.items = value; });
  for (const key of ['pickupTrip', 'returnFreight']) reject(s, copy => { delete copy.supplyRun[key]; });
  reject(s, copy => { copy.supplyRun.returnFreight.items = {}; });
  reject(s, copy => { copy.supplyRun.returnFreight.items = { tools: .5 }; });
  for (const key of ['loadedAt', 'deliveredAt']) reject(s, copy => { copy.supplyRun[key] = copy.tick; });
  for (const phase of ['loading', 'unloading']) reject(s, copy => { copy.supplyRun.phase = phase; });
  const nonempty = deserialize(raw114); nonempty.supplyRun.pickupTrip = { arrivedAt: null };
  assert.throws(() => validateSupplyRun(nonempty), /supply run/i);
});

test('pickup save ordered arrival return-load crew-return home-delivery proofs cannot be skipped or forged', () => {
  const s = complete();
  for (const [owner, key] of [[r => r.pickupTrip, 'arrivedAt'], [r => r.returnFreight, 'loadedAt'], [r => r, 'returnedAt'], [r => r.returnFreight, 'deliveredAt']]) {
    for (const value of [null, -1, s.tick + 1, '0', false, .5]) reject(s, copy => { owner(copy.supplyRun)[key] = value; });
  }
  reject(s, copy => { copy.supplyRun.pickupTrip.arrivedAt = copy.supplyRun.createdAt - 1; });
  reject(s, copy => { copy.supplyRun.returnFreight.loadedAt = copy.supplyRun.pickupTrip.arrivedAt - 1; });
  reject(s, copy => { copy.supplyRun.returnFreight.deliveredAt = copy.supplyRun.returnedAt - 1; });
  reject(s, copy => { copy.stats.returned = 0; });
  reject(preparing(), copy => { copy.supplyRun.pickupTrip.arrivedAt = copy.tick; });
  reject(outbound(), copy => { copy.supplyRun.phase = 'loading_return'; });
  reject(loadingReturn(), copy => { copy.supplyRun.phase = 'returning'; copy.supplyRun.jobId = null; });
  reject(returning(), copy => { copy.supplyRun.phase = 'unloading_home'; copy.mission = null; });
  reject(unloadingHome(), copy => { copy.supplyRun.phase = 'complete'; copy.supplyRun.jobId = null; });
});

test('pickup save new freight identities and active native custody match their exact leg', () => {
  for (const make of [loadingReturn, unloadingHome]) {
    const s = make();
    reject(s, copy => { copy.supplyRun.jobId = 'job-1'; });
    reject(s, copy => { copy.jobs = copy.jobs.filter(j => j.id !== copy.supplyRun.jobId); });
    reject(s, copy => { copy.jobs.find(j => j.id === copy.supplyRun.jobId).site = 'comet'; });
    reject(s, copy => { copy.jobs.find(j => j.id === copy.supplyRun.jobId).cost = { components: 2 }; });
    reject(s, copy => { const j = copy.jobs.find(j => j.id === copy.supplyRun.jobId); j.kind = j.kind === 'loadCargo' ? 'unloadCargo' : 'loadCargo'; });
  }
  reject(preparing(), s => { s.supplyRun.jobId = `job-${s.nextId++}`; });
  reject(loadingReturn(), s => { s.mission = null; });
  reject(loadingReturn(), s => { s.mission.phase = 'boarding'; });
  reject(returning(), s => { s.shuttle.freight.components = 0; });
  reject(unloadingHome(), s => { s.crew[0].site = 'wreck'; });
  reject(unloadingHome(), s => { s.departure = { site: 'wreck', crew: [...s.supplyRun.crewIds] }; });
});
