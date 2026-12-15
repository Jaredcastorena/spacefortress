import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { gateOriginalReturnFreight, validateSupplyRun } from '../src/supply-persistence.js';
import { gateOriginalSupplyReturns, validateSupplyPolicies } from '../src/supply-policy-persistence.js';

const order = s => s.supplyPolicies.orders[0];
const run = s => s.supplyRun;
const trip = { site: 'wreck', crewIds: ['crew-0', 'crew-1'] };
function act(s, id, args) {
  const result = executeAction(s, id, { ...trip, ...args }, 'player');
  assert.ok(result.ok, result.message);
}
function booked(policyWait, runWait) {
  const s = createGame(74219, { regionSchema: 2 });
  act(s, 'supply.policy.configure', { targets: { water: 2 }, homeReserve: {}, interval: 10, enabled: true, buildWait: policyWait });
  act(s, 'supply.start', { items: { water: 1 }, buildWait: runWait });
  return s;
}

test('saved policy and direct shipment keep independent stop durations, old saves keep defaults', () => {
  const s = booked(1, 240), restored = deserialize(serialize(s));
  assert.equal(order(restored).buildWait, 1);
  assert.equal(run(restored).buildWait, 240);
  assert.deepEqual(restored.supplyPolicies, s.supplyPolicies);
  assert.deepEqual(run(restored), run(s));
  const defaults = booked(0, 0);
  const old = deserialize(serialize({ ...defaults, version: 147 }));
  for (const value of [order(defaults), run(defaults), order(old), run(old)]) assert.ok(!Object.hasOwn(value, 'buildWait'));
  for (const owner of [order, run]) {
    const legacy = { ...defaults, version: 147 };
    owner(legacy).buildWait = 1;
    assert.throws(() => deserialize(serialize(legacy)), /Legacy save contains supply .*construction stop/);
    delete owner(legacy).buildWait;
  }
  assert.throws(() => gateOriginalReturnFreight(s, 147), /construction stop/);
  assert.throws(() => gateOriginalSupplyReturns(serialize(s), 147), /construction stop/);
});

test('construction stop duration has one canonical data owner and cannot hide in history', () => {
  const { version, supplyRun, supplyPolicies } = booked(1, 240);
  const base = { version, supplyRun, supplyPolicies };
  let reads = 0;
  for (const [owner, validate] of [[order, validateSupplyPolicies], [run, validateSupplyRun]]) {
    for (const change of [
      ...[0, -1, 241, 1.5, '1', true, null, undefined, NaN].map(value => s => { owner(s).buildWait = value; }),
      s => { s.alias = owner(s); },
      s => { owner(s).build_wait = 3; },
      s => { s[Symbol('buildWait')] = 3; },
      s => { order(s).lastRun = { buildWait: 1 }; },
      s => Object.setPrototypeOf(owner(s), { buildWait: 1 }),
      s => Object.defineProperty(owner(s), 'buildWait', { enumerable: false }),
      s => Object.defineProperty(owner(s), 'buildWait', { get() { reads++; return 2; } }),
    ]) {
      const s = structuredClone(base);
      change(s);
      assert.throws(() => validate(s), /construction stop|inherited state|shared owner/);
    }
  }
  assert.equal(reads, 0);
});

// Minimal validator fixtures isolate the stop proof from the gameplay loop.
function stop(kind) {
  const { version, region, crew, nextId, shuttle, supplyRun } = booked(1, 4);
  const pickup = kind === 'pickup', returning = kind !== 'delivery';
  Object.assign(supplyRun, {
    phase: 'building', jobId: null, updatedAt: 10, loadedAt: pickup ? null : 3,
    deliveredAt: pickup ? null : returning ? 8 : 10,
  });
  if (pickup) Object.assign(supplyRun, { items: {}, pickupTrip: { arrivedAt: 8 } });
  if (returning) supplyRun.returnFreight = { items: { water: 2 }, loadedAt: 10, deliveredAt: null };
  return {
    version, region, crew, nextId, supplyRun, tick: 13, sites: { wreck: { id: 'wreck' } }, jobs: [],
    shuttle: { fit: shuttle.fit, freight: returning ? { water: 2 } : {} },
    mission: { site: trip.site, crew: [...trip.crewIds], phase: 'working' },
  };
}

for (const kind of ['delivery', 'two-way', 'pickup']) {
  test(`${kind} construction stops require completed freight and a live deadline`, () => {
    const s = stop(kind);
    validateSupplyRun(s);
    for (const change of [
      t => { delete run(t).buildWait; },
      t => { t.tick = 14; },
      t => { run(t).updatedAt = 11; },
      t => { run(t).returnedAt = 10; },
      t => { run(t).jobId = 'job-1'; },
      t => { t.mission.phase = 'boarding'; },
      t => { if (kind === 'pickup') run(t).pickupTrip.arrivedAt = null; else run(t).deliveredAt = null; },
      ...(kind === 'delivery' ? [] : [
        t => { run(t).returnFreight.loadedAt = null; },
        t => { t.shuttle.freight.water = 1; },
      ]),
    ]) {
      const invalid = structuredClone(s);
      change(invalid);
      assert.throws(() => validateSupplyRun(invalid), /supply run/);
    }
    s.tick = 20;
    s.mission.phase = 'returning';
    run(s).phase = 'returning';
    for (const tick of [10, 12, 14]) { run(s).updatedAt = tick; validateSupplyRun(s); }
    run(s).updatedAt = 15;
    assert.throws(() => validateSupplyRun(s), /transition chronology/);
    delete run(s).buildWait;
    run(s).updatedAt = 11;
    assert.throws(() => validateSupplyRun(s), /transition chronology/);
    run(s).updatedAt = 10;
    validateSupplyRun(s);
  });
}
