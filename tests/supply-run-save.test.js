import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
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
import { validateSupplyRun } from '../src/supply-persistence.js';

const fixture = suffix => readFileSync(new URL(`./fixtures/supply-run-schema89.${suffix}`, import.meta.url));
const raw89 = gunzipSync(fixture('json.gz')).toString();
const provenance = JSON.parse(fixture('provenance.json'));
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'all saved state survives exactly');
const roundTrip = s => { const restored = deserialize(serialize(s)); same(restored, s); return restored; };
const ops = { launch, recall, loadFreight, unloadFreight };
const reject = (base, mutate, pattern = /supply run/i) => {
  const changed = structuredClone(base); mutate(changed);
  const bytes = JSON.stringify(changed);
  assert.throws(() => deserialize(bytes), pattern);
  assert.equal(JSON.stringify(changed), bytes, 'rejection does not repair input');
};

function loading(items = { water: 1 }) {
  const s = createGame(74219, { regionSchema: 2 });
  const result = executeAction(s, 'supply.start', { site: 'wreck', crewIds: ['crew-0', 'crew-1'], items });
  assert.equal(result.ok, true, result.message);
  return s;
}

// Format fixtures stage existing reservations, positions and remaining travel.
// They use native paid departure, freight and return transitions without grants;
// they establish save admission, not ordinary hauling or journey acceptance.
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
function preparing() {
  const s = loading(); finishFreight(s);
  assert.equal(s.supplyRun.phase, 'preparing');
  return s;
}
function outbound() {
  const s = preparing(); updateSupplyRun(s, ops);
  const job = s.jobs.find(job => job.kind === 'loadShuttle');
  assert.ok(job); stageMaterials(job);
  add(s.shuttle.supplies, extract(job.materials, Object.fromEntries(resourceEntries(job.materials))));
  s.jobs = s.jobs.filter(other => other !== job);
  updateDeparture(s, order, () => assert.fail('fixture has no assigned workers'));
  for (const id of s.supplyRun.crewIds) Object.assign(s.crew.find(crew => crew.id === id), { x: 16, y: 11, z: 0 });
  tryDeparture(s, () => {}); syncResources(s);
  assert.equal(s.supplyRun.phase, 'outbound');
  return s;
}
function unloading() {
  const s = outbound(); s.mission.remaining = 1; step(s);
  assert.equal(s.supplyRun.phase, 'unloading');
  assert.ok(s.supplyRun.jobId);
  return s;
}
function returning() {
  const s = unloading(); finishFreight(s);
  assert.equal(s.supplyRun.phase, 'returning');
  return s;
}
function complete() {
  const s = returning(); updateSupplyRun(s, ops);
  assert.equal(s.mission.phase, 'boarding');
  const dock = dockAt(s.sites.wreck);
  for (const id of s.supplyRun.crewIds) {
    const crew = s.crew.find(crew => crew.id === id);
    assert.ok(!crew.carry);
    Object.assign(crew, { x: dock.x, y: dock.y, z: dock.z ?? 0 });
  }
  step(s); assert.equal(s.mission.phase, 'returning');
  s.mission.remaining = 1; step(s);
  assert.equal(s.supplyRun.phase, 'complete');
  return s;
}

test('genuine schema89 gains no supply run and preserves its original continuation', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256);
  assert.equal(hash(raw89), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'ad261d455b64d32441a4346a38d00ced13c78edc1d6237db7efc116e46e840d2');
  const old = JSON.parse(raw89), s = deserialize(raw89);
  assert.equal(old.version, 89); assert.equal(old.tick, 30);
  assert.equal(Object.hasOwn(old, 'supplyRun'), false); assert.equal(Object.hasOwn(s, 'supplyRun'), false);
  assert.equal(s.version, VERSION); old.version = VERSION; same(projectPreHydration(s), old); roundTrip(s);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 89;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256);
  assert.equal(Object.hasOwn(s, 'supplyRun'), false); roundTrip(s);
});

test('every active phase and paid completion preserve exact state on reload', () => {
  for (const create of [loading, preparing, outbound, unloading, returning, complete]) {
    const s = create(), restored = roundTrip(roundTrip(s));
    const before = serialize(s); validateSupplyRun(s); assert.equal(serialize(s), before);
    step(s); step(restored); same(restored, s); roundTrip(restored);
  }
});

test('preparing can wait before a departure and returning can wait before recall or during boarding', () => {
  const waiting = preparing(); assert.equal(waiting.departure, null); roundTrip(waiting);
  updateSupplyRun(waiting, ops); assert.ok(waiting.departure); roundTrip(waiting);
  const delivered = returning(); assert.equal(delivered.mission.phase, 'working'); roundTrip(delivered);
  updateSupplyRun(delivered, ops); assert.equal(delivered.mission.phase, 'boarding'); roundTrip(delivered);
  const dock = dockAt(delivered.sites.wreck);
  for (const id of delivered.supplyRun.crewIds) Object.assign(delivered.crew.find(c => c.id === id), { x: dock.x, y: dock.y, z: 0 });
  step(delivered); assert.equal(delivered.mission.phase, 'returning'); roundTrip(delivered);
});

test('cancelled and interrupted outcomes retain honest stale native job references', () => {
  const cancelled = loading(); const job = cancelled.supplyRun.jobId;
  assert.equal(cancelSupplyRun(cancelled).ok, true); roundTrip(cancelled);
  cancelJob(cancelled, job); assert.equal(cancelled.supplyRun.jobId, job); roundTrip(cancelled);
  const interrupted = loading(); cancelJob(interrupted, interrupted.supplyRun.jobId);
  assert.equal(interrupted.supplyRun.phase, 'interrupted'); assert.equal(interrupted.supplyRun.reason, 'freight_cancelled'); roundTrip(interrupted);
  const delivered = returning(); interruptSupplyRun(delivered, 'crew_unavailable'); roundTrip(delivered);
  assert.notEqual(delivered.supplyRun.deliveredAt, null); assert.equal(delivered.supplyRun.returnedAt, null);
});

test('historical success remains valid after later time and independent crew location or health changes', () => {
  const s = complete(); const run = structuredClone(s.supplyRun);
  // Direct validator checks isolate history from unrelated native crew admission.
  s.tick++; s.crew[0].site = 'transit'; s.crew[0].health = 0;
  validateSupplyRun(s); assert.deepEqual(s.supplyRun, run);
  s.shuttle.fit = 'courier'; validateSupplyRun(s);
});

test('old versions and foreign owners cannot smuggle supply state through migration', () => {
  const current = loading(), old = JSON.parse(raw89);
  for (const value of [null, {}, current.supplyRun]) reject(old, s => { s.supplyRun = structuredClone(value); });
  for (const select of [s => s.crew[0], s => s.shuttle, s => s.sites.wreck, s => s.sites.surface.tiles[0], s => s.jobs[0]]) {
    reject(current, s => { select(s).supplyRun = structuredClone(s.supplyRun); });
  }
  reject(current, s => { s.supplyRuns = []; });
  reject(current, s => { s.crew[0].supplyRunId = s.supplyRun.id; });
  const escaped = serialize(old).replace('"version":89', '"version":89,"supply\\u0052un":null');
  assert.throws(() => deserialize(escaped), /supply run/i);
});

test('malformed records, allocated identities, crew and manifests are rejected', () => {
  const s = loading();
  for (const value of [null, false, [], {}, { ...s.supplyRun, extra: true }]) reject(s, copy => { copy.supplyRun = value; });
  for (const mutate of [
    run => { run.id = 'supply-01'; }, run => { run.id = 'supply-0'; }, run => { run.id = `supply-${s.nextId}`; },
    run => { run.site = 'surface'; }, run => { run.site = 'unknown'; },
    run => { run.crewIds = []; }, run => { run.crewIds = ['crew-0']; }, run => { run.crewIds = ['crew-0', 'crew-0']; }, run => { run.crewIds = ['crew-0', 'crew-99']; },
    run => { run.items = {}; }, run => { run.items.water = 0; }, run => { run.items.water = -1; },
    run => { run.items.water = 37; }, run => { run.items.tools = 0.5; }, run => { run.items._waterHeat = 1; },
    run => { run.reason = 'player'; }, run => { run.phase = 'finished'; },
  ]) reject(s, copy => mutate(copy.supplyRun));
  const overflow = structuredClone(s); overflow.supplyRun.items.water = 'OVERFLOW';
  assert.throws(() => deserialize(serialize(overflow).replace('"OVERFLOW"', '1e999')), /supply run/i);
});

test('missing or forged freight and unrelated mission claims fail admission', () => {
  const load = loading(), travel = outbound(), unload = unloading();
  reject(load, s => { s.supplyRun.jobId = null; });
  reject(load, s => { s.supplyRun.jobId = `job-${s.nextId++}`; });
  reject(load, s => { s.supplyRun.items.water = 0.5; });
  reject(load, s => { s.supplyRun.jobId = `job-${s.supplyRun.id.slice(7)}`; });
  reject(travel, s => { s.supplyRun.crewIds.reverse(); });
  reject(travel, s => { s.supplyRun.site = 'comet'; });
  reject(travel, s => { s.mission = null; });
  reject(travel, s => { s.mission.returnCrew = ['crew-0']; });
  reject(travel, s => { s.mission.onward = { from: 'wreck', to: 'comet' }; }, /onward|supply run/i);
  reject(unload, s => { s.supplyRun.jobId = load.supplyRun.jobId; });
});

test('phase proof and chronology reject delivery or success invented from an absent job or mission', () => {
  for (const create of [loading, preparing, outbound, unloading, returning, complete]) {
    const s = create();
    reject(s, copy => { copy.supplyRun.createdAt = -1; });
    reject(s, copy => { copy.supplyRun.updatedAt = copy.tick + 1; });
    reject(s, copy => { copy.supplyRun.returnedAt = copy.tick + 1; });
  }
  const load = loading(), prepared = preparing(), delivered = returning(), done = complete();
  reject(load, s => { s.supplyRun.loadedAt = 0; });
  reject(prepared, s => { s.supplyRun.loadedAt = null; });
  reject(prepared, s => { s.supplyRun.deliveredAt = 0; });
  reject(delivered, s => { s.supplyRun.deliveredAt = null; });
  reject(delivered, s => { s.supplyRun.phase = 'complete'; s.mission = null; });
  reject(done, s => { s.supplyRun.returnedAt = null; });
  reject(done, s => { s.supplyRun.deliveredAt = s.supplyRun.returnedAt + 1; });
  reject(done, s => { s.stats.returned = 0; });
  reject(done, s => { s.crew[0].site = 'transit'; });
  const cancelled = loading(); cancelSupplyRun(cancelled);
  reject(cancelled, s => { s.supplyRun.reason = null; });
  const interrupted = returning(); interruptSupplyRun(interrupted, 'manual_override');
  reject(interrupted, s => { s.supplyRun.reason = 'unknown'; });
  reject(interrupted, s => { s.supplyRun.reason = 'freight_cancelled'; });
  reject(interrupted, s => { s.supplyRun.reason = 'safety_recall'; });
});
