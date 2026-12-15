import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { extract, syncResources, totalResources } from '../src/inventory.js';
import { freightReserved } from '../src/freight.js';
import { validateFreightState, validateOriginalFlightAir } from '../src/freight-persistence.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const depot = s => at(s.sites.surface, 8, 10).stock;
function act(s, id, args) {
  const result = executeAction(s, id, args, 'test');
  assert.ok(result.ok, result.message);
  return result;
}
function load(s, items, topUpAir = true) {
  const { job } = act(s, 'freight.load', { items, topUpAir });
  return s.jobs.find(j => j.id === job);
}
function reload(s) {
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(serialize(restored) === bytes, 'reload preserves the exact save');
  return restored;
}

test('a full hold of air plus service air reloads and cancellation restores the single paid reservation', () => {
  const s = fresh(), before = totalResources(s).air;
  const job = load(s, { air: 18 });
  assert.equal(job.flightAir, 10);
  assert.deepEqual(job.cost, { air: 28 });
  assert.equal(job.sources.reduce((n, source) => n + (source.items.air || 0), 0), 28);
  const restored = reload(s);
  assert.equal(freightReserved(restored), 18);
  assert.equal(totalResources(restored).air, before);
  act(restored, 'job.cancel', { job: job.id });
  const cancelled = reload(restored);
  assert.equal(freightReserved(cancelled), 0);
  assert.equal(totalResources(cancelled).air, before);
  assert.deepEqual(cancelled.shuttle.supplies, {});
  assert.deepEqual(cancelled.shuttle.freight, {});
  assert.ok(!cancelled.jobs.some(j => j.id === job.id));

  s.shuttle.freight = extract(depot(s), { air: 1 });
  syncResources(s);
  assert.throws(() => deserialize(serialize(s)), /hold capacity/i);
});

test('non-air cargo reserves only the exact fractional shortfall and remains subject to physical counts', () => {
  const s = fresh();
  s.shuttle.supplies = extract(depot(s), { air: 3.25 });
  syncResources(s);
  const job = load(s, { alloy: 2 });
  assert.deepEqual(job.cost, { alloy: 2, air: 6.75 });
  assert.equal(job.flightAir, 6.75);
  assert.equal(freightReserved(reload(s)), 2);
  job.flightAir = 6.75 - 1e-12;
  assert.throws(() => deserialize(serialize(s)), /flight air/i);
  job.flightAir = 6.75;
  job.cost.air++;
  assert.throws(() => deserialize(serialize(s)), /material reservation/i);
});

test('schema 154 keeps ordinary freight sparse and cannot acquire flight air by migration', () => {
  const s = fresh(), job = load(s, { air: 12 }, false);
  const legacy = () => serialize({ ...s, version: 154 });
  assert.ok(!Object.hasOwn(job, 'flightAir'));
  assert.ok(serialize(deserialize(legacy())) === serialize(s), 'only the version changes');
  job.flightAir = 10;
  assert.throws(() => deserialize(legacy()), /flight air/i);
  delete job.flightAir;
  s.shuttle.flight_air = 10;
  assert.throws(() => deserialize(legacy()), /flight air/i);
  assert.throws(() => deserialize(serialize(s)), /flight air/i);
});

test('only an unaliased manual home load can own a visible positive flight air amount', () => {
  const s = fresh(), job = load(s, { air: 2 });
  const base = { version: s.version, jobs: [job], shuttle: s.shuttle, mission: null, departure: null };
  for (const version of [40, 104, 153, 154]) {
    assert.throws(() => validateOriginalFlightAir(base, version), /flight air/i);
  }
  function reject(change) {
    const state = structuredClone(base);
    change(state.jobs[0], state);
    assert.throws(() => validateFreightState(state), /flight air/i);
  }
  for (const value of [0, -1, 9, 11, NaN, Infinity, null, undefined, true, '10', [10], { count: 10 }]) {
    reject(j => { j.flightAir = value; });
  }
  for (const key of ['flight_air', 'flightAirBackup', 'topUpAir', Symbol('flightAir')]) {
    reject(j => { j[key] = j.flightAir; delete j.flightAir; });
  }
  reject(j => { j.cost = { air: 10 }; });
  reject(j => { j.cost = { alloy: 2 }; });
  reject(j => { j.cost = { alloy: 2, air: 9 }; });
  reject(j => { j.kind = 'unloadCargo'; });
  reject(j => { j.site = 'wreck'; });
  reject((j, state) => { state.supplyRun = { jobId: j.id }; });
  reject((j, state) => { state.departure = {}; });
  reject((j, state) => { state.mission = {}; });
  reject((j, state) => { state.shuttle.supplies.air = 1; });
  reject((j, state) => { state.jobs.push(structuredClone(j)); });
  reject((j, state) => { state.jobs.push(j); });
  reject((j, state) => { state.shuttle.flightAir = j.flightAir; delete j.flightAir; });
  reject((j, state) => { Object.defineProperty(state, 'other', { value: state.jobs }); });
  reject((j, state) => { Object.defineProperty(state, 'other', { value: j }); });
  reject(j => { Object.defineProperty(j, 'flightAir', { enumerable: false }); });
  reject(j => { delete j.flightAir; Object.setPrototypeOf(j, { flightAir: 10 }); });
  const getter = () => assert.fail('validation must not invoke accessors');
  reject(j => { Object.defineProperty(j, 'flightAir', { get: getter }); });
  reject(j => { Object.defineProperty(j.cost, 'air', { get: getter }); });
  reject((j, state) => { Object.defineProperty(state.shuttle.supplies, 'air', { enumerable: true, get: getter }); });
});
