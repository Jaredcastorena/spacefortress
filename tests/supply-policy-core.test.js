import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, startSupplyRun, cancelSupplyRun, cancelJob } from '../src/simulation.js';
import { configureSupplyPolicy, setSupplyPolicyEnabled, removeSupplyPolicy, updateSupplyPolicies, supplyPolicyEvent, supplyPolicyStatus } from '../src/supply-policies.js';
import { emitEvent, startRecording, exportRecording } from '../src/telemetry.js';
import { totalResources } from '../src/inventory.js';

const crewIds = ['crew-0', 'crew-1'];
const colony = () => createGame(74219, { regionSchema: 2 });
const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const policy = s => s.supplyPolicies.orders[0];
const configure = (s, site = 'wreck', targets = { alloy: 1 }, reserve = {}, interval = 30, enabled = true) => {
  const result = configureSupplyPolicy(s, site, crewIds, targets, reserve, interval, enabled);
  assert.equal(result.ok, true, result.message); return s.supplyPolicies.orders.find(p => p.id === result.policy);
};
const update = s => updateSupplyPolicies(s, { startSupplyRun });

test('configuration rejects invalid targets, crew, schedules and destinations atomically', () => {
  const invalid = [
    ['surface', crewIds, { alloy: 1 }, {}, 30, true], ['absent', crewIds, { alloy: 1 }, {}, 30, true],
    ['wreck', ['crew-0'], { alloy: 1 }, {}, 30, true], ['wreck', ['crew-0', 'crew-0'], { alloy: 1 }, {}, 30, true],
    ['wreck', ['crew-0', 'unknown'], { alloy: 1 }, {}, 30, true], ['wreck', crewIds, {}, {}, 30, true],
    ['wreck', Object.assign(['crew-0', ,], { extra: 'crew-1' }), { alloy: 1 }, {}, 30, true],
    ['wreck', crewIds, { alloy: 0 }, {}, 30, true], ['wreck', crewIds, { tools: .5 }, {}, 30, true],
    ['wreck', crewIds, { _heat: 1 }, {}, 30, true], ['wreck', crewIds, { alloy: 1 }, { food: -1 }, 30, true],
    ['wreck', crewIds, { alloy: 1 }, { tools: .5 }, 30, true], ['wreck', crewIds, { alloy: 1 }, {}, 0, true],
    ['wreck', crewIds, { alloy: 1 }, {}, 86401, true], ['wreck', crewIds, { alloy: 1 }, {}, 30, 1],
  ];
  for (const args of invalid) { const s = colony(), before = hash(s); assert.equal(configureSupplyPolicy(s, ...args).ok, false); assert.equal(hash(s), before); }
});

test('configuration is detached, keyed by destination, and status remains pure', () => {
  const s = colony(), targets = { alloy: 1 }, reserve = { air: 20 };
  const p = configure(s, 'wreck', targets, reserve), id = p.id, next = s.nextId;
  targets.alloy = 999; reserve.air = 999; assert.equal(p.targets.alloy, 1); assert.equal(p.homeReserve.air, 20);
  assert.equal(configure(s, 'wreck', { water: 2 }, {}, 50, false).id, id);
  assert.equal(s.supplyPolicies.orders.length, 1); assert.equal(s.nextId, next);
  const before = hash(s), status = supplyPolicyStatus(s); assert.equal(hash(s), before);
  status[0].targets.water = 99; status[0].crewIds[0] = 'changed'; status[0].preview.manifest.water = 99;
  assert.equal(p.targets.water, 2); assert.deepEqual(p.crewIds, crewIds); assert.equal(hash(s), before);
});

test('due assessments honor cadence and record precise unavailable results without reservations', () => {
  const s = colony(); startRecording(s);
  const p = configure(s, 'wreck', { alloy: 1 }, { alloy: 1000 }, 20), before = totalResources(s), jobs = s.jobs.length;
  updateSupplyPolicies(s, { startSupplyRun: () => assert.fail('reserve prevents dispatch') });
  assert.equal(p.nextTick, 20); assert.equal(p.runId, null); assert.equal(s.jobs.length, jobs); assert.deepEqual(totalResources(s), before);
  s.tick = 19; updateSupplyPolicies(s, { startSupplyRun: () => assert.fail('not due') }); assert.equal(p.nextTick, 20);
  s.tick = 20; updateSupplyPolicies(s, { startSupplyRun: () => assert.fail('still reserved') }); assert.equal(p.nextTick, 40);
  const checks = exportRecording(s).trim().split('\n').map(JSON.parse).filter(r => r.event?.id === 'supply.policy.checked');
  assert.equal(checks.length, 2); assert.ok(checks.every(r => r.event.ok === false && r.event.reason === 'home_reserve'));
});

test('scheduler assesses in due order, skips rejection and accepts only one physical load', () => {
  const s = colony(), a = configure(s), b = configure(s, 'outcrop-p1l9n', { alloy: 500 });
  a.nextTick = 2; b.nextTick = 1; s.tick = 2; const calls = [];
  updateSupplyPolicies(s, { startSupplyRun: (state, site, ids, items) => {
    calls.push(site); return site === b.site ? { ok: false, code: 'route_blocked', message: 'Native rejection' } : startSupplyRun(state, site, ids, items);
  } });
  assert.deepEqual(calls, [b.site, a.site]); assert.equal(a.runId, s.supplyRun.id); assert.equal(b.runId, null);
  assert.equal(a.nextTick, 32); assert.equal(b.nextTick, 32); assert.equal(s.jobs.filter(j => j.kind === 'loadCargo').length, 1);
  const before = hash(s); updateSupplyPolicies(s, { startSupplyRun: () => assert.fail('busy') }); assert.equal(hash(s), before);
});

test('equal due ticks use stable numeric policy order regardless of array order', () => {
  const s = colony(), a = configure(s), b = configure(s, 'outcrop-p1l9n', { alloy: 500 });
  s.supplyPolicies.orders.reverse(); const calls = [];
  updateSupplyPolicies(s, { startSupplyRun: (state, site, ids, items) => { calls.push(site); return startSupplyRun(state, site, ids, items); } });
  assert.deepEqual(calls, [a.site]); assert.equal(a.runId, s.supplyRun.id); assert.equal(b.runId, null); assert.equal(b.nextTick, 0);
});

test('manual travel and existing freight keep due orders pending without changing cadence', () => {
  for (const kind of ['mission', 'departure', 'freight']) {
    const s = colony(), p = configure(s);
    if (kind === 'freight') { assert.equal(startSupplyRun(s, 'wreck', crewIds, { water: 1 }).ok, true); cancelSupplyRun(s); }
    else s[kind] = { phase: 'fixture' };
    const before = hash(s); updateSupplyPolicies(s, { startSupplyRun: () => assert.fail(kind) });
    assert.equal(hash(s), before); assert.equal(p.nextTick, 0);
  }
});

test('pause and edits affect future trips, removal leaves the native run and cargo intact', () => {
  const s = colony(), p = configure(s); update(s);
  const run = structuredClone(s.supplyRun), jobs = structuredClone(s.jobs), resources = totalResources(s);
  setSupplyPolicyEnabled(s, p.id, false); assert.equal(supplyPolicyStatus(s)[0].active, true);
  assert.match(supplyPolicyStatus(s)[0].message, /paused/);
  const result = configureSupplyPolicy(s, 'wreck', ['crew-2', 'crew-3'], { water: 3 }, { air: 30 }, 40, false);
  assert.equal(result.ok, true); assert.deepEqual(s.supplyRun, run); assert.equal(p.runId, run.id);
  removeSupplyPolicy(s, p.id); assert.deepEqual(s.supplyPolicies.orders, []);
  assert.deepEqual(s.supplyRun, run); assert.deepEqual(s.jobs, jobs); assert.deepEqual(totalResources(s), resources);
});

test('exact semantic completion counts once, preserves pause and starts the later assessment interval', () => {
  const s = colony(), p = configure(s); update(s); setSupplyPolicyEnabled(s, p.id, false);
  // Isolate observer semantics: native journey proof is covered by the supply-run tests.
  s.tick = 8; Object.assign(s.supplyRun, { phase: 'complete', updatedAt: 8, deliveredAt: 6, returnedAt: 8, reason: null });
  supplyPolicyEvent(s, 'supply.completed', { entity: 'supply-unknown' }); assert.equal(p.completed, 0);
  emitEvent(s, 'supply.completed', { entity: s.supplyRun.id });
  assert.equal(p.completed, 1); assert.equal(p.runId, null); assert.equal(p.enabled, false); assert.equal(p.nextTick, 38);
  assert.deepEqual(p.lastRun, { id: s.supplyRun.id, phase: 'complete', at: 8, reason: null, deliveredAt: 6, returnedAt: 8 });
  emitEvent(s, 'supply.completed', { entity: s.supplyRun.id }); assert.equal(p.completed, 1);
  setSupplyPolicyEnabled(s, p.id, true); assert.equal(p.nextTick, 8);
});

test('native cancellation and freight interruption disable exactly their policy without claiming delivery', () => {
  for (const interrupt of [false, true]) {
    const s = colony(), p = configure(s); update(s);
    if (interrupt) cancelJob(s, s.supplyRun.jobId); else cancelSupplyRun(s);
    assert.equal(p.enabled, false); assert.equal(p.runId, null); assert.equal(p.completed, 0);
    assert.equal(p.lastRun.phase, interrupt ? 'interrupted' : 'cancelled'); assert.equal(p.lastRun.deliveredAt, null);
    assert.equal(p.lastRun.id, s.supplyRun.id); assert.equal(p.lastRun.reason, interrupt ? 'freight_cancelled' : 'player');
    updateSupplyPolicies(s, { startSupplyRun: () => assert.fail('no silent retry') });
  }
});

test('missing or replaced run ownership stops the policy instead of inventing completion', () => {
  for (const replacement of [null, { id: 'supply-999', phase: 'complete' }]) {
    const s = colony(), p = configure(s); update(s); const id = p.runId, jobs = structuredClone(s.jobs);
    if (replacement) s.supplyRun = replacement; else delete s.supplyRun;
    updateSupplyPolicies(s, { startSupplyRun: () => assert.fail('no retry') });
    assert.equal(p.enabled, false); assert.equal(p.completed, 0); assert.equal(p.runId, null);
    assert.equal(p.lastRun.id, id); assert.equal(p.lastRun.reason, 'run_missing'); assert.deepEqual(s.jobs, jobs);
  }
});
