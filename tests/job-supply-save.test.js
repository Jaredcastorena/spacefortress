import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step, cancelJob } from '../src/simulation.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { jobSupplyAssistanceEnabled, jobSupplyStatus, setJobSupplyAssistance } from '../src/job-supply.js';
import { validateOriginalJobSupplyAssistance, validateJobSupplyAssistance } from '../src/job-supply-persistence.js';

const file = suffix => readFileSync(new URL(`./fixtures/job-supply-schema129.${suffix}`, import.meta.url));
const raw129 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const current = () => deserialize(raw129);
const ok = result => assert.equal(result.ok, true, result.message);
const freight = s => s.jobs.find(job => job.kind === 'loadCargo');
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
const minimal = version => ({ version, rng: 42, resources: { alloy: 12 } });
const summary = s => s.jobs.filter(job => job.kind === 'loadCargo').map(job => ({
  id: job.id, kind: job.kind, site: job.site, cost: job.cost, sources: job.sources,
  materials: job.materials, remaining: job.remaining, worker: job.worker,
}));
function concurrent(enabled = true) {
  // Synthetic custody boundary partitions the genuine fixture's 12 paid alloy.
  // It grants nothing and does not claim that helpers reached these positions.
  const s = current(), j = freight(s), before = totalResources(s), carriers = s.crew.slice(0, 3);
  assert.equal(j.sources.length, 1); assert.equal(j.sources[0].items.alloy, 12);
  carriers.forEach((c, index) => {
    assert.ok(c.carry == null); assert.equal(c.intent, null); assert.equal(c.job, null);
    c.carry = extract(j.sources[0].items, { alloy: 3 });
    c.delivery = { kind: 'job', job: j.id, target: { x: j.x, y: j.y, z: j.z } };
    if (!index) { c.job = j.id; j.worker = c.id; }
  });
  add(j.materials, extract(j.sources[0].items, { alloy: 1 }));
  ok(setJobSupplyAssistance(s, enabled)); syncResources(s);
  assert.deepEqual(totalResources(s), before); return s;
}

test('job supplies genuine129 changes only version and preserves exact off-policy two-tick freight continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw129), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'aca2ebb01cfa8d673ac203338811e5fc66ce77ff691bfea2291d2d78744cba78');
  assert.equal(provenance.sourceFileCount, 236); assert.equal(provenance.seed, 74219); assert.equal(provenance.tickCap, 2);
  assert.deepEqual(provenance.commands, [{ id: 'freight.load', args: { items: { alloy: 12 } } }]);
  assert.equal(hash(JSON.stringify(provenance.commands)), provenance.actionTraceSHA256);
  const original = JSON.parse(raw129), s = current();
  assert.equal(original.version, 129); assert.equal(original.tick, 0); assert.equal(s.version, VERSION);
  assert.equal(Object.hasOwn(original, 'jobSupplyAssistance'), false);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  assert.deepEqual(summary(s), provenance.start.freightJobs);
  assert.equal(Object.hasOwn(s, 'jobSupplyAssistance'), false);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  assert.deepEqual(summary(s), provenance.continuation.freightJobs);
  assert.equal(Object.hasOwn(s, 'jobSupplyAssistance'), false);
  const future = JSON.parse(serialize(s)); future.version = 129;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('job supplies new loaded enabled and disabled policies preserve exact saves without absent-field initialization', () => {
  const enabled = current(), disabled = current();
  ok(setJobSupplyAssistance(enabled, true)); ok(setJobSupplyAssistance(disabled, true)); ok(setJobSupplyAssistance(disabled, false));
  const cases = [createGame(74219), current(), enabled, disabled];
  assert.deepEqual(cases.map(s => Object.hasOwn(s, 'jobSupplyAssistance')), [false, false, true, false]);
  for (const s of cases) {
    const before = serialize(s), enabledBefore = Object.hasOwn(s, 'jobSupplyAssistance');
    validateOriginalJobSupplyAssistance(s); validateJobSupplyAssistance(s);
    assert.equal(jobSupplyAssistanceEnabled(s), enabledBefore); if (freight(s)) jobSupplyStatus(s, freight(s));
    assert.equal(serialize(s), before);
    const copy = roundTrip(s); assert.equal(Object.hasOwn(copy, 'jobSupplyAssistance'), enabledBefore);
    if (enabledBefore) assert.equal(copy.jobSupplyAssistance, true);
    step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
    assert.equal(Object.hasOwn(s, 'jobSupplyAssistance'), enabledBefore);
  }
});

test('job supplies original40 through129 reject every reserved field before migration while absence stays absent', () => {
  for (let version = 40; version < 130; version++) {
    const s = minimal(version), before = JSON.stringify(s);
    validateOriginalJobSupplyAssistance(s); validateJobSupplyAssistance(s); assert.equal(JSON.stringify(s), before);
    s.jobSupplyAssistance = true;
    assert.throws(() => validateOriginalJobSupplyAssistance(s), /job supply assistance/i);
    assert.throws(() => validateJobSupplyAssistance(s), /job supply assistance/i);
    s.version = VERSION;
    assert.throws(() => validateOriginalJobSupplyAssistance(s, version), /job supply assistance/i);
  }
  for (const change of [
    s => { s.jobSupplyAssistance = true; }, s => { s.extra = { jobSupplyAssistance: false }; },
    s => { s.extra = [{ job_supply_assistance: null }]; }, s => { s.extra = { 'JOB-SUPPLY-ASSISTANCE': true }; },
    s => { s.extra = { jobSupplyAssistanceBackup: true }; },
  ]) {
    const s = JSON.parse(raw129); change(s); const bytes = JSON.stringify(s);
    assert.throws(() => validateOriginalJobSupplyAssistance(s), /job supply assistance/i);
    assert.throws(() => deserialize(bytes), /job supply assistance/i); assert.equal(JSON.stringify(s), bytes);
  }
  const escaped = raw129.replace('"version":129', '"version":129,"jobSupply\\u0041ssistance":true');
  assert.notEqual(escaped, raw129); assert.throws(() => deserialize(escaped), /job supply assistance/i);
});

test('job supplies current canonical value is exactly true and malformed JSON rejection is atomic', () => {
  for (const value of [false, null, 0, 1, 'true', [], {}, { enabled: true }]) {
    const s = current(); s.jobSupplyAssistance = value; const bytes = serialize(s);
    assert.throws(() => validateJobSupplyAssistance(s), /job supply assistance/i);
    assert.throws(() => deserialize(bytes), /job supply assistance/i); assert.equal(serialize(s), bytes);
  }
  for (const change of [
    s => { s.job_supply_assistance = true; }, s => { s['JOB-SUPPLY-ASSISTANCE'] = true; },
    s => { s.jobSupplyAssistanceBackup = true; }, s => { s.extra = { jobSupplyAssistance: true }; },
    s => { s.extra = [{ jobSupplyAssistance: true }]; }, s => { s.crew[0].jobSupplyAssistance = true; },
    s => { freight(s).jobSupplyAssistance = true; }, s => { s.sites.surface.jobSupplyAssistance = true; },
  ]) {
    const s = current(); change(s); const bytes = serialize(s);
    assert.throws(() => validateJobSupplyAssistance(s), /job supply assistance/i);
    assert.throws(() => deserialize(bytes), /job supply assistance/i); assert.equal(serialize(s), bytes);
  }
});

test('job supplies direct admission rejects invalid roots and versions without reading version accessors', () => {
  for (const root of [null, [], true, 1, () => {}, Object.create({ version: 130 })]) {
    assert.throws(() => validateOriginalJobSupplyAssistance(root), /job supply assistance/i);
    assert.throws(() => validateJobSupplyAssistance(root), /job supply assistance/i);
  }
  for (const version of [undefined, null, 39, 129.5, '129', NaN, Infinity]) {
    assert.throws(() => validateOriginalJobSupplyAssistance({ version }), /job supply assistance/i);
    assert.throws(() => validateJobSupplyAssistance({ version, jobSupplyAssistance: true }), /job supply assistance/i);
  }
  let reads = 0; const s = { jobSupplyAssistance: true };
  Object.defineProperty(s, 'version', { enumerable: true, get() { reads++; return 130; } });
  assert.throws(() => validateOriginalJobSupplyAssistance(s), /job supply assistance/i);
  assert.throws(() => validateJobSupplyAssistance(s), /job supply assistance/i); assert.equal(reads, 0);
});

test('job supplies reserved hidden inherited symbol accessor and function fields reject without getter reads', () => {
  let reads = 0;
  for (const version of [129, VERSION]) for (const change of [
    s => Object.defineProperty(s, 'jobSupplyAssistance', { value: true }),
    s => Object.defineProperty(s, 'jobSupplyAssistance', { enumerable: true, get() { reads++; return true; } }),
    s => { s.extra = Object.create({ jobSupplyAssistance: true }); },
    s => { s.extra = { [Symbol('jobSupplyAssistance')]: true }; },
    s => { s[Symbol('job_supply_assistance')] = true; },
    s => { s.extra = {}; Object.defineProperty(s.extra, 'job_supply_assistance', { get() { reads++; return true; } }); },
    s => { const value = {}; Object.defineProperty(value, 'JOB-SUPPLY-ASSISTANCE', { value: true }); Object.defineProperty(s, 'hidden', { value }); },
    s => { s.extra = function helper() {}; s.extra.jobSupplyAssistance = true; },
    s => { s.extra = Object.create(Object.defineProperty({}, 'jobSupplyAssistance', { get() { reads++; return true; } })); },
  ]) {
    const s = minimal(version); change(s);
    assert.throws(() => version < 130 ? validateOriginalJobSupplyAssistance(s) : validateJobSupplyAssistance(s), /job supply assistance/i);
  }
  assert.equal(reads, 0);
});

test('job supplies rejects aliased enabled roots and boxed values while keeping unrelated prose and accessors untouched', () => {
  for (const link of [s => { s.extra = s; }, s => { s.extra = { back: s }; }, s => Object.defineProperty(s, 'hidden', { value: s })]) {
    const s = { ...minimal(VERSION), jobSupplyAssistance: true }; link(s);
    assert.throws(() => validateJobSupplyAssistance(s), /job supply assistance/i);
  }
  for (const value of [undefined, NaN, Infinity, new Boolean(true)]) {
    const s = { ...minimal(VERSION), jobSupplyAssistance: value };
    assert.throws(() => validateJobSupplyAssistance(s), /job supply assistance/i);
  }
  let reads = 0; const s = Object.assign(Object.create(null), minimal(VERSION), { jobSupplyAssistance: true, text: 'jobSupplyAssistance is a setting' });
  Object.defineProperty(s, 'unrelated', { get() { reads++; return { jobSupplyAssistance: true }; } });
  const descriptor = Object.getOwnPropertyDescriptor(s, 'jobSupplyAssistance');
  validateOriginalJobSupplyAssistance(s); validateJobSupplyAssistance(s);
  assert.deepEqual(Object.getOwnPropertyDescriptor(s, 'jobSupplyAssistance'), descriptor); assert.equal(reads, 0);
});

test('job supplies concurrent carrier source and staged partitions retain one worker and exact roundtrip custody', () => {
  for (const enabled of [false, true]) {
    const s = concurrent(enabled), j = freight(s), before = serialize(s), totals = totalResources(s);
    const status = jobSupplyStatus(s, j);
    assert.deepEqual(status.reserved, { alloy: 2 }); assert.deepEqual(status.inTransit, { alloy: 9 }); assert.deepEqual(status.staged, { alloy: 1 });
    assert.deepEqual([...status.carrierIds].sort(), s.crew.slice(0, 3).map(c => c.id).sort());
    assert.equal(j.worker, s.crew[0].id); assert.equal(j.remaining, j.work);
    assert.deepEqual(s.crew.slice(0, 3).map(c => c.job), [j.id, null, null]);
    status.reserved.alloy = 100; status.inTransit.alloy = 100; status.staged.alloy = 100; status.carrierIds.length = 0;
    assert.equal(serialize(s), before);
    const copy = roundTrip(s); assert.deepEqual(totalResources(copy), totals);
    assert.deepEqual(copy.crew.slice(0, 3).map(c => ({ carry: c.carry, delivery: c.delivery, job: c.job })), s.crew.slice(0, 3).map(c => ({ carry: c.carry, delivery: c.delivery, job: c.job })));
    assert.equal(freight(copy).worker, j.worker); assert.equal(freight(copy).remaining, j.remaining);
    assert.equal(Object.hasOwn(copy, 'jobSupplyAssistance'), enabled);
  }
});

test('job supplies disabling policy retains all committed carriers and cancellation refunds only remaining owned parcels', () => {
  const s = concurrent(), j = freight(s), totals = totalResources(s), carriers = s.crew.slice(0, 3);
  const cargo = carriers.map(c => structuredClone(c.carry)), deliveries = carriers.map(c => structuredClone(c.delivery));
  ok(setJobSupplyAssistance(s, false)); assert.equal(Object.hasOwn(s, 'jobSupplyAssistance'), false);
  assert.deepEqual(carriers.map(c => c.carry), cargo); assert.deepEqual(carriers.map(c => c.delivery), deliveries); roundTrip(s);
  const copy = roundTrip(s); cancelJob(s, j.id); cancelJob(copy, j.id);
  assert.equal(serialize(copy), serialize(s)); assert.deepEqual(totalResources(s), totals);
  assert.ok(!s.jobs.some(job => job.id === j.id));
  assert.deepEqual(carriers.map(c => c.carry), cargo); assert.ok(carriers.every(c => c.delivery === null && c.job === null));
  const saved = roundTrip(s); assert.deepEqual(totalResources(saved), totals);
  assert.deepEqual(saved.crew.slice(0, 3).map(c => c.carry), cargo);
});

test('job supplies existing save custody rules still reject surplus loss bad targets extra workers and premature work', () => {
  for (const change of [
    s => { s.crew[1].carry.alloy++; }, s => { s.crew[1].carry.alloy--; },
    s => { s.crew[1].delivery.job = 'job-missing'; }, s => { s.crew[1].delivery.target.x++; },
    s => { s.crew[1].job = freight(s).id; }, s => { freight(s).remaining--; },
    s => { s.crew[1].carry.alloy = 7; },
  ]) {
    const s = concurrent(); change(s); const bytes = serialize(s);
    assert.throws(() => deserialize(bytes), /material reservation|carried shipment|job assignment|without delivered materials/i);
    assert.equal(serialize(s), bytes);
  }
});
