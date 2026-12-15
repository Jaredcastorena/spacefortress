import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { VERSION } from '../src/data.js';
import { serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { totalResources, quantity, resourceEntries } from '../src/inventory.js';
import { itemOwners, validItemLots } from '../src/item-lots.js';
import { foodLots } from '../src/food-lots.js';
import { packagedAirHeat, packagedWaterHeat } from '../src/packaged-water.js';
import { dockAt } from '../src/expedition.js';
import { supplyPolicyPreview } from '../src/supply-stock.js';
import { observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

const crewIds = ['crew-2', 'crew-4'];
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b, why) => assert.equal(hash(serialize(a)), hash(serialize(b)), why);
const close = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-8, `${why}: ${a} != ${b}`);
const policy = s => s.supplyPolicies.orders[0];
const act = (s, id, args = {}) => {
  const result = executeAction(s, id, args, 'test');
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
const tick = s => act(s, 'simulation.step', { ticks: 1 });
const evidence = (name, value) => {
  const directory = process.env.SPACEFORTRESS_STANDING_EVIDENCE;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, `${name}.json`), `${JSON.stringify(value)}\n`);
};
function apply(observation, record) {
  for (const change of record.changes || []) {
    if (!change.path.length) {
      if (change.op === 'remove') delete observation.entities[change.entity];
      else observation.entities[change.entity] = structuredClone(change.value);
      continue;
    }
    let target = observation.entities[change.entity];
    for (const key of change.path.slice(0, -1)) target = target[key];
    const key = change.path.at(-1);
    if (change.op === 'remove') delete target[key];
    else target[key] = structuredClone(change.value);
  }
  if (record.fromTick !== undefined) observation.tick = record.tick;
}
function recording(s) {
  const rows = [], windows = [];
  let initial, reconstructed, ticks = 0;
  const flush = (restart = true) => {
    const chunk = exportRecording(s).trim().split('\n').map(JSON.parse), footer = chunk.at(-1);
    assert.equal(footer.active, true, `recording stopped: ${footer.reason}`);
    assert.equal(footer.reason, null); assert.equal(footer.throughTick, s.tick);
    initial ??= chunk[0].initialState;
    if (reconstructed) assert.ok(isDeepStrictEqual(reconstructed, chunk[0].observation), 'recording windows join without gaps');
    else reconstructed = structuredClone(chunk[0].observation);
    for (const row of chunk.slice(1, -1)) apply(reconstructed, row);
    assert.ok(isDeepStrictEqual(reconstructed, observe(s)), 'deltas reconstruct all observed standing-policy state');
    rows.push(...chunk.slice(1, -1).filter(row => row.action || row.event));
    windows.push({ from: chunk[0].observation.tick, through: s.tick, records: chunk.length - 2, observationSHA: hash(JSON.stringify(reconstructed)) });
    if (restart) { startRecording(s); ticks = 0; } else stopRecording(s);
  };
  startRecording(s);
  return {
    advance() { tick(s); if (++ticks === 4) flush(); },
    finish() { flush(false); return { initial, rows, windows }; },
    partial() { return { rows, windows, currentWindow: exportRecording(s) }; },
  };
}
function owners(s) {
  const list = itemOwners(s), ids = [];
  assert.equal(new Set(list.map(owner => owner.inventory)).size, list.length, 'physical owners cannot alias inventory');
  for (const { inventory } of list) {
    assert.ok(validItemLots(inventory, true), 'valid discrete counts and metadata');
    ids.push(...(inventory._items || []).map(item => item.id));
    for (const [resource, amount] of resourceEntries(inventory)) assert.ok(Number.isFinite(amount) && amount >= 0, `finite nonnegative ${resource} owner`);
    assert.ok(Number.isFinite(packagedAirHeat(inventory)) && packagedAirHeat(inventory) >= 0);
    assert.ok(Number.isFinite(packagedWaterHeat(inventory)) && packagedWaterHeat(inventory) >= 0);
    close(foodLots(inventory).reduce((n, lot) => n + lot.amount, 0), inventory.food || 0, 'food metadata accounts for its owner');
  }
  assert.equal(new Set(ids).size, ids.length, 'item identities have one physical owner');
  for (const [resource, amount] of Object.entries(totalResources(s))) assert.ok(Number.isFinite(amount) && amount >= 0, `finite nonnegative ${resource} total`);
  assert.ok(crewIds.every(id => s.crew.some(c => c.id === id && c.health > 0)), 'all original travelers remain alive');
}
function reload(s) {
  const restored = deserialize(serialize(s));
  same(s, restored, 'save/load preserves exact policy, trip and cargo custody');
  return restored;
}

const fixture = suffix => readFileSync(new URL(`./fixtures/supply-policy-shortage-schema91.${suffix}`, import.meta.url));
const zipped = fixture('json.gz'), raw = gunzipSync(zipped).toString(), provenance = JSON.parse(fixture('provenance.json'));

test('native first-completion fixture has verified provenance and original physical crew and cargo', () => {
  assert.equal(hash(raw), provenance.jsonSHA256); assert.equal(hash(zipped), provenance.gzipSHA256);
  const original = JSON.parse(raw), s = deserialize(raw);
  assert.equal(original.version, 91); assert.equal(s.version, VERSION); assert.equal(s.tick, 204);
  assert.equal(serialize(projectPreHydration(s)), JSON.stringify({ ...original, version: VERSION })); reload(s);
  assert.equal(policy(s).completed, 1); assert.equal(policy(s).runId, null); assert.equal(policy(s).nextTick, 264);
  assert.equal(s.supplyRun.phase, 'complete'); assert.equal(s.supplyRun.deliveredAt, 181); assert.equal(s.supplyRun.returnedAt, 204);
  assert.deepEqual(s.supplyRun.items, { air: 18 }); assert.equal(dockAt(s.sites.wreck).imports.air, 18);
  assert.equal(s.mission, null); assert.equal(s.departure, null);
  assert.ok(crewIds.every(id => s.crew.some(c => c.id === id && c.site === 'surface' && c.health > 0)));
  owners(s);
});

// Continue a genuine native boundary for exactly sixty ordinary ticks. This
// tests an unfunded assessment, not two completed trips or habitation endurance.
test('native air shortage defers automatic reservation while manual finite freight still loads', () => {
  const s = deserialize(raw), off = reload(s), trace = recording(s), originalRun = structuredClone(s.supplyRun);
  const originalOutcome = structuredClone(policy(s).lastRun);
  let savedBeforeAssessment, saved264, finishedTrace, manual, manualTrace, finishedManualTrace, failure;
  try {
    for (let n = 0; n < 60; n++) {
      if (s.tick === 263) savedBeforeAssessment = reload(s);
      trace.advance(); tick(off); if (savedBeforeAssessment) tick(savedBeforeAssessment);
      owners(s); same(s, off, 'recording cannot change native shortage progression');
      assert.deepEqual(s.supplyRun, originalRun, 'no second automatic run is admitted');
      assert.equal(policy(s).runId, null); assert.equal(policy(s).completed, 1);
      assert.ok(!s.jobs.some(job => ['loadCargo', 'unloadCargo', 'loadShuttle'].includes(job.kind)), 'unfunded assessment creates no freight or service reservation');
      assert.equal(quantity(s.shuttle.freight), 0);
    }
    assert.equal(s.tick, 264); same(s, savedBeforeAssessment, 'saved tick263 resumes to identical blocked assessment');
    const preview = supplyPolicyPreview(s, policy(s));
    assert.equal(preview.blocked, 'departure_supplies');
    assert.equal(preview.homeReachable.air, 0); assert.ok(preview.serviceGap.air > 0);
    assert.deepEqual(preview.manifest, { food: 2, water: 2, components: 1 }, 'positive exportable freight does not fund missing flight air');
    assert.equal(preview.localAvailable.air, 18);
    assert.equal(policy(s).enabled, true); assert.equal(policy(s).nextTick, 324);
    assert.deepEqual(policy(s).lastRun, originalOutcome);
    assert.equal(s.mission, null); assert.equal(s.departure, null);
    saved264 = serialize(s); reload(s);
    finishedTrace = trace.finish();
    const events = finishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    const checks = events.filter(event => event.id === 'supply.policy.checked');
    assert.equal(checks.length, 1); assert.equal(checks[0].tick, 264); assert.equal(checks[0].ok, false);
    assert.equal(checks[0].reason, 'departure_supplies'); assert.equal(checks[0].run, null); assert.equal(checks[0].nextTick, 324);
    assert.ok(!events.some(event => ['supply.started', 'freight.ordered', 'supply.policy.run_finished'].includes(event.id)));
    const replay = deserialize(JSON.stringify(finishedTrace.initial));
    for (const row of finishedTrace.rows) if (row.kind === 'action.requested') act(replay, row.action.id, row.action.args);
    same(s, replay, 'recorded shared actions reproduce the unfunded assessment exactly');

    // An explicit single-trip request retains its existing behavior. Stop on
    // real loading completion; the controller may create preflight that same
    // tick, but no later tick or explicit launch/departure action is performed.
    manual = deserialize(saved264); manualTrace = recording(manual);
    const items = { food: 2, water: 2, components: 1 }, before = totalResources(manual);
    act(manual, 'supply.start', { site: 'wreck', crewIds, items });
    const jobId = manual.supplyRun.jobId, manualCopy = reload(manual);
    assert.equal(manual.supplyRun.phase, 'loading'); assert.equal(policy(manual).runId, null);
    assert.deepEqual(totalResources(manual), before, 'manual reservation does not manufacture or consume cargo');
    let carried = false, staged = false;
    for (let n = 0; n < 30 && manual.supplyRun.loadedAt === null; n++) {
      const job = manual.jobs.find(j => j.id === jobId);
      carried ||= manual.crew.some(c => c.delivery?.job === jobId && quantity(c.carry) > 0);
      staged ||= !!job && quantity(job.materials) === quantity(items);
      manualTrace.advance(); tick(manualCopy); owners(manual);
      assert.ok(!['interrupted', 'cancelled'].includes(manual.supplyRun.phase), `manual load stopped: ${manual.supplyRun.reason}`);
    }
    assert.ok(manual.supplyRun.loadedAt !== null, 'manual native load finishes within thirty ticks');
    assert.equal(manual.tick, manual.supplyRun.loadedAt, 'stop on first observed native load completion');
    assert.ok(carried && staged, 'real workers carried and staged the finite manifest');
    assert.equal(manual.supplyRun.phase, 'preparing'); assert.equal(manual.mission, null);
    assert.ok(!manual.jobs.some(job => job.id === jobId));
    for (const [resource, amount] of Object.entries(items)) close(manual.shuttle.freight[resource], amount, `${resource} physically aboard`);
    assert.equal(policy(manual).completed, 1); assert.equal(policy(manual).runId, null);
    same(manual, manualCopy, 'manual native loading and same-tick preparation continue exactly after save'); reload(manual);
    finishedManualTrace = manualTrace.finish();
    const manualEvents = finishedManualTrace.rows.flatMap(row => row.event ? [row.event] : []);
    assert.equal(manualEvents.filter(event => event.id === 'freight.loaded' && event.entity === jobId).length, 1);
    assert.ok(!manualEvents.some(event => event.id === 'expedition.departed'));
  } catch (error) {
    failure = { name: error.name, message: error.message, tick: manual?.tick ?? s.tick, phase: (manual || s).supplyRun?.phase };
    throw error;
  } finally {
    evidence('standing-shortage-regression', { inputSHA: hash(raw), inputTick: 204, endpointTick: s.tick, endpointSHA: hash(serialize(s)),
      endpoint: JSON.parse(serialize(s)), trace: finishedTrace || trace.partial(),
      manual: manual && { cap: 30, endpointTick: manual.tick, endpointSHA: hash(serialize(manual)), endpoint: JSON.parse(serialize(manual)), trace: finishedManualTrace || manualTrace?.partial() }, failure });
  }
});

test.todo('standing policy completes two native physical round trips and fulfills its finite target within the reviewed budget');
