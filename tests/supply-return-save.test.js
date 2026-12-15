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

const fixture = suffix => readFileSync(new URL(`./fixtures/supply-return-schema113.${suffix}`, import.meta.url));
const raw113 = gunzipSync(fixture('json.gz')).toString();
const provenance = JSON.parse(fixture('provenance.json'));
const hash = value => createHash('sha256').update(value).digest('hex');
const roundTrip = s => { const bytes = serialize(s), restored = deserialize(bytes); assert.equal(serialize(restored), bytes); return restored; };
const ops = { launch, recall, loadFreight, unloadFreight };
const reject = (base, mutate) => {
  const s = structuredClone(base); mutate(s); const bytes = JSON.stringify(s);
  assert.throws(() => deserialize(bytes), /supply run/i);
  assert.equal(JSON.stringify(s), bytes, 'invalid input is not repaired');
};
function loading() {
  const s = createGame(74219, { regionSchema: 2 });
  const result = executeAction(s, 'supply.start', { site: 'wreck', crewIds: ['crew-0', 'crew-1'], items: { water: 2 }, returnItems: { water: 1 } });
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(s.supplyRun.returnFreight, { items: { water: 1 }, loadedAt: null, deliveredAt: null });
  return s;
}

// Format fixtures stage only existing reservations, positions and remaining
// travel. Native paid transitions provide proof; these are save-format cases,
// not an ordinary autonomous hauling or sustained settlement acceptance run.
function stageMaterials(job) {
  for (const source of job.sources) {
    const parcel = extract(source.items, Object.fromEntries(resourceEntries(source.items)));
    assert.ok(parcel); add(job.materials, parcel);
  }
}
function finishFreight(s) {
  const job = s.jobs.find(job => job.id === s.supplyRun.jobId);
  assert.ok(job); stageMaterials(job);
  assert.equal(completeFreight(s, s.crew[0], job), true);
  s.jobs = s.jobs.filter(other => other !== job);
  for (const crew of s.crew) if (crew.job === job.id) crew.job = null;
  syncResources(s);
}
function preparing() { const s = loading(); finishFreight(s); assert.equal(s.supplyRun.phase, 'preparing'); return s; }
function outbound() {
  const s = preparing(); updateSupplyRun(s, ops);
  const job = s.jobs.find(job => job.kind === 'loadShuttle'); assert.ok(job); stageMaterials(job);
  add(s.shuttle.supplies, extract(job.materials, Object.fromEntries(resourceEntries(job.materials))));
  s.jobs = s.jobs.filter(other => other !== job);
  updateDeparture(s, order, () => assert.fail('fixture has no assigned workers'));
  for (const id of s.supplyRun.crewIds) Object.assign(s.crew.find(c => c.id === id), { x: 16, y: 11, z: 0 });
  tryDeparture(s, () => {}); syncResources(s); assert.equal(s.supplyRun.phase, 'outbound'); return s;
}
function unloading() {
  const s = outbound(); s.mission.remaining = 1; step(s);
  assert.equal(s.supplyRun.phase, 'unloading'); assert.ok(s.supplyRun.jobId); return s;
}
function waitingReturn() {
  const s = unloading(); finishFreight(s); assert.equal(s.supplyRun.phase, 'loading_return'); assert.equal(s.supplyRun.jobId, null); return s;
}
function loadingReturn() {
  const s = waitingReturn(); updateSupplyRun(s, ops); assert.ok(s.supplyRun.jobId); return s;
}
function returning() {
  const s = loadingReturn(); finishFreight(s); assert.equal(s.supplyRun.phase, 'returning'); return s;
}
function unloadingHome() {
  const s = returning(); updateSupplyRun(s, ops); assert.equal(s.mission.phase, 'boarding');
  const dock = dockAt(s.sites.wreck);
  for (const id of s.supplyRun.crewIds) {
    const crew = s.crew.find(c => c.id === id); assert.ok(!crew.carry);
    Object.assign(crew, { x: dock.x, y: dock.y, z: dock.z ?? 0 });
  }
  step(s); assert.equal(s.mission.phase, 'returning'); s.mission.remaining = 1; step(s);
  assert.equal(s.supplyRun.phase, 'unloading_home'); assert.equal(s.mission, null);
  if (!s.supplyRun.jobId) updateSupplyRun(s, ops);
  assert.ok(s.supplyRun.jobId); return s;
}
function complete() { const s = unloadingHome(); finishFreight(s); assert.equal(s.supplyRun.phase, 'complete'); return s; }

// This evidence was captured only with the immutable schema113 runtime. A
// schema number changed on a current game would not establish old compatibility.
test('return freight genuine113 preserves delivery-only bytes and the original two-tick continuation', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw113), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'f12da2641b5b09f3afdf9ef89e1f5946945f8509bfd42305575bd06ab1f24af5');
  const old = JSON.parse(raw113), s = deserialize(raw113);
  assert.equal(old.version, 113); assert.equal(old.tick, 2); assert.equal(s.version, VERSION);
  assert.equal(Object.hasOwn(s.supplyRun, 'returnFreight'), false); assert.deepEqual(s.supplyRun, old.supplyRun);
  old.version = VERSION; assert.equal(serialize(projectPreDaylight(s)), serialize(old)); roundTrip(s);
  step(s, provenance.continuation.ticks); assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  const continued = projectPreDaylight(JSON.parse(serialize(s))); continued.version = 113;
  assert.equal(hash(JSON.stringify(continued)), provenance.continuation.jsonSHA256);
  assert.equal(Object.hasOwn(s.supplyRun, 'returnFreight'), false); roundTrip(s);
});

for (const make of [loading, preparing, outbound, unloading, waitingReturn, loadingReturn, returning, unloadingHome, complete]) {
  test(`return freight ${make.name} round-trips and continues identically`, () => {
    const s = make(), restored = roundTrip(roundTrip(s)), before = serialize(s);
    validateSupplyRun(s); assert.equal(serialize(s), before);
    step(s); step(restored); assert.equal(serialize(restored), serialize(s)); roundTrip(restored);
  });
}

test('return freight may admit a remote loading job after the delivery tick', () => {
  const s = waitingReturn(), delivered = s.supplyRun.deliveredAt;
  step(s);
  assert.ok(s.supplyRun.jobId);
  assert.ok(s.supplyRun.updatedAt > delivered);
  roundTrip(s);
});

test('return freight absence preserves orders and games without introducing optional metadata', () => {
  const s = createGame(1164); assert.equal(Object.hasOwn(roundTrip(s), 'supplyRun'), false);
  const old = deserialize(raw113), before = structuredClone(old.supplyRun); gateOriginalReturnFreight(old, 113);
  assert.deepEqual(old.supplyRun, before); assert.equal(Object.hasOwn(before, 'returnFreight'), false);
});

test('return freight cancelled and interrupted histories keep completed prefixes and honest stale jobs', () => {
  for (const make of [loading, waitingReturn, loadingReturn, returning, unloadingHome]) {
    const s = make(), prefix = structuredClone(s.supplyRun.returnFreight), jobId = s.supplyRun.jobId;
    assert.equal(cancelSupplyRun(s).ok, true); roundTrip(s);
    if (jobId) cancelJob(s, jobId);
    assert.deepEqual(s.supplyRun.returnFreight, prefix); assert.equal(s.supplyRun.jobId, jobId); roundTrip(s);
  }
  for (const reason of ['safety_recall', 'terminal_unavailable']) {
    const s = waitingReturn(); interruptSupplyRun(s, reason); roundTrip(s);
    assert.notEqual(s.supplyRun.deliveredAt, null); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
  }
});

test('return freight finished history survives later manual travel deaths refits and consumed imports', () => {
  const s = complete(), run = structuredClone(s.supplyRun); s.tick++;
  s.crew[0].health = 0; s.crew[0].site = 'transit'; s.shuttle.fit = 'courier'; s.shuttle.freight = {};
  validateSupplyRun(s); assert.deepEqual(s.supplyRun, run);
});

test('return freight original113 and earlier reject future metadata phases aliases and escaped keys', () => {
  for (const version of [40, 89, 112, 113]) for (const key of ['returnFreight', 'return_freight', 'ReturnFreight', 'returnFreights']) {
    const s = JSON.parse(raw113); s.version = version; s.extra = { [key]: { items: { water: 1 }, loadedAt: null, deliveredAt: null } };
    const bytes = JSON.stringify(s); assert.throws(() => gateOriginalReturnFreight(s, version), /supply run/i);
    assert.throws(() => gateOriginalReturnFreight(bytes.replace(`"${key}"`, `"\\u${key.charCodeAt(0).toString(16).padStart(4, '0')}${key.slice(1)}"`), version), /supply run/i);
    assert.equal(JSON.stringify(s), bytes);
  }
  for (const phase of ['loading_return', 'unloading_home']) {
    const s = JSON.parse(raw113); s.supplyRun.phase = phase;
    assert.throws(() => gateOriginalReturnFreight(s, 113), /supply run/i);
    assert.throws(() => deserialize(JSON.stringify(s)), /supply run/i);
  }
  const old = JSON.parse(raw113); old.supplyRun.returnFreight = { items: { water: 1 }, loadedAt: null, deliveredAt: null };
  assert.throws(() => deserialize(JSON.stringify(old)), /supply run/i);
});

test('return freight inherited and accessor metadata reject without executing getters', () => {
  let reads = 0;
  const changes = [
    s => Object.defineProperty(s.supplyRun, 'returnFreight', { enumerable: true, get() { reads++; return {}; } }),
    s => Object.defineProperty(s.supplyRun.returnFreight, 'items', { enumerable: true, get() { reads++; return {}; } }),
    s => Object.defineProperty(s.supplyRun.returnFreight, 'loadedAt', { enumerable: true, get() { reads++; return null; } }),
    s => Object.defineProperty(s.supplyRun.returnFreight.items, 'water', { enumerable: true, get() { reads++; return 1; } }),
    s => Object.defineProperty(s.supplyRun.crewIds, '0', { enumerable: true, get() { reads++; return 'crew-0'; } }),
    s => Object.defineProperty(s.supplyRun.returnFreight, 'deliveredAt', { value: null, enumerable: false }),
    s => { delete s.supplyRun.returnFreight; Object.setPrototypeOf(s.supplyRun, { returnFreight: {} }); },
    s => Object.setPrototypeOf(s.jobs, Object.assign(Object.create(Array.prototype), { returnFreight: {} })),
    s => { s.crew[0][Symbol('returnFreight')] = {}; },
  ];
  for (const change of changes) { const s = loading(); change(s); assert.throws(() => validateSupplyRun(s), /supply run/i); }
  const old = JSON.parse(raw113); Object.defineProperty(old.supplyRun, 'returnFreight', { get() { reads++; return {}; } });
  assert.throws(() => gateOriginalReturnFreight(old, 113), /supply run/i); assert.equal(reads, 0);
  const inherited = JSON.parse(raw113); Object.setPrototypeOf(inherited.jobs, Object.assign(Object.create(Array.prototype), { returnFreight: {} }));
  assert.throws(() => gateOriginalReturnFreight(inherited, 113), /supply run/i);
});

test('return freight metadata owns detached records arrays and manifests exactly once', () => {
  for (const pick of [s => s.supplyRun, s => s.supplyRun.crewIds, s => s.supplyRun.items, s => s.supplyRun.returnFreight, s => s.supplyRun.returnFreight.items]) {
    const s = loading(); s.other = pick(s); assert.throws(() => validateSupplyRun(s), /supply run/i);
  }
  for (const owner of [s => s, s => s.crew[0], s => s.jobs[0], s => s.shuttle, s => s.sites.wreck]) reject(loading(), s => { owner(s).returnFreight = structuredClone(s.supplyRun.returnFreight); });
  const s = loading(); s.supplyRun.returnFreight.items = s.supplyRun.items; assert.throws(() => validateSupplyRun(s), /supply run/i);
});

test('return freight exact metadata and positive finite capacity-bounded manifests are required', () => {
  const base = loading();
  for (const value of [null, false, [], {}, { items: { water: 1 }, loadedAt: null }, { ...base.supplyRun.returnFreight, extra: true }]) reject(base, s => { s.supplyRun.returnFreight = value; });
  for (const value of [null, [], {}, { unknown: 1 }, { water: 0 }, { water: -1 }, { water: '1' }, { water: 37 }, { tools: .5 }, { _waterHeat: 1 }]) reject(base, s => { s.supplyRun.returnFreight.items = value; });
  for (const value of [NaN, Infinity]) {
    const s = loading(); s.supplyRun.returnFreight.items.water = value; assert.throws(() => validateSupplyRun(s), /supply run/i);
  }
});

test('return freight proof prefixes reject missing invented out-of-order and future confirmation', () => {
  const s = complete();
  for (const [owner, key] of [[r => r, 'loadedAt'], [r => r, 'deliveredAt'], [r => r.returnFreight, 'loadedAt'], [r => r, 'returnedAt'], [r => r.returnFreight, 'deliveredAt']]) {
    for (const value of [null, -1, s.tick + 1, '0', false, .5]) reject(s, copy => { owner(copy.supplyRun)[key] = value; });
  }
  reject(s, copy => { copy.supplyRun.returnFreight.loadedAt = copy.supplyRun.deliveredAt - 1; });
  reject(s, copy => { copy.supplyRun.returnFreight.deliveredAt = copy.supplyRun.returnedAt - 1; });
  reject(s, copy => { copy.stats.returned = 0; });
  reject(waitingReturn(), copy => { copy.supplyRun.phase = 'returning'; });
  reject(returning(), copy => { copy.supplyRun.phase = 'unloading_home'; copy.mission = null; });
  reject(unloadingHome(), copy => { copy.supplyRun.phase = 'complete'; copy.supplyRun.jobId = null; });
});

test('return freight active job identity site kind manifest and mission custody must match each leg', () => {
  for (const make of [loadingReturn, unloadingHome]) {
    const s = make();
    reject(s, copy => { copy.jobs = copy.jobs.filter(j => j.id !== copy.supplyRun.jobId); });
    reject(s, copy => { copy.jobs.find(j => j.id === copy.supplyRun.jobId).site = 'comet'; });
    reject(s, copy => { const j = copy.jobs.find(j => j.id === copy.supplyRun.jobId); j.kind = j.kind === 'loadCargo' ? 'unloadCargo' : 'loadCargo'; });
    reject(s, copy => { copy.jobs.find(j => j.id === copy.supplyRun.jobId).cost = { water: .5 }; });
    reject(s, copy => { copy.supplyRun.jobId = 'job-1'; });
  }
  reject(waitingReturn(), s => { s.mission = null; });
  reject(waitingReturn(), s => { s.mission.phase = 'boarding'; });
  reject(returning(), s => { s.shuttle.freight.water = 0; });
  reject(unloadingHome(), s => { s.crew[0].site = 'wreck'; });
  reject(unloadingHome(), s => { s.departure = { site: 'wreck', crew: [...s.supplyRun.crewIds] }; });
  const old = deserialize(raw113); old.supplyRun.phase = 'loading_return'; assert.throws(() => validateSupplyRun(old), /supply run/i);
});
