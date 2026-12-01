import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { totalResources, quantity, resourceEntries } from '../src/inventory.js';
import { itemOwners, validItemLots } from '../src/item-lots.js';
import { foodLots } from '../src/food-lots.js';
import { packagedAirHeat, packagedWaterHeat } from '../src/packaged-water.js';
import { planCrewRoutePositions } from '../src/navigation.js';
import { horizontalNeighbors, positionOf } from '../src/spatial.js';
import { observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b, why) => assert.equal(hash(serialize(a)), hash(serialize(b)), why);
const close = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-8, `${why}: ${a} != ${b}`);
const act = (s, id, args = {}) => {
  const result = executeAction(s, id, args, 'test');
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
const tick = s => act(s, 'simulation.step', { ticks: 1 });
const evidence = (name, value) => {
  const directory = process.env.SPACEFORTRESS_TRAFFIC_EVIDENCE;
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
    assert.ok(isDeepStrictEqual(reconstructed, observe(s)), 'deltas reconstruct all observed crew-traffic state');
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
  assert.ok(s.crew.every(c => c.health > 0), 'all original travelers remain alive');
}
function reload(s) {
  const restored = deserialize(serialize(s));
  same(s, restored, 'save/load preserves exact policy, trip and cargo custody');
  return restored;
}

const depot = s => at(s.sites.surface, 12, 9);
const jobById = (s, id) => s.jobs.find(job => job.id === id);
const carrier = (s, id) => s.crew.find(c => c.delivery?.kind === 'job' && c.delivery.job === id && c.carry?.alloy === 2);
const positions = s => s.crew.map(c => ({ id: c.id, site: c.site, ...positionOf(c) }));
const goals = horizontalNeighbors({ x: 12, y: 9, z: 0 });
const direct = [{ x: 9, y: 9, z: 0 }, { x: 10, y: 9, z: 0 }, { x: 11, y: 8, z: 0 }];
const alternative = [{ x: 9, y: 10, z: 0 }, { x: 10, y: 10, z: 0 }, { x: 11, y: 9, z: 0 }];
function paidAlloy(s, id) {
  const job = jobById(s, id);
  return (job.materials.alloy || 0) + job.sources.reduce((n, source) => n + (source.items.alloy || 0), 0)
    + s.crew.filter(c => c.delivery?.job === id).reduce((n, c) => n + (c.carry?.alloy || 0), 0);
}
function plan(s, id) {
  const before = serialize(s), route = planCrewRoutePositions(s, s.sites.surface, s.crew.find(c => c.id === id), goals);
  assert.equal(serialize(s), before, 'planning is read-only and cannot change RNG or physical state');
  return route;
}

// Original stock and native construction, with default crew routines/labors.
// An alternative equal-length walk demonstrates route preference, not speed.
test('actual paid construction carry follows traffic avoidance and a normal reset restores future native routing', () => {
  const s = createGame(74219, { regionSchema: 2 }), initial = serialize(s), off = reload(s), trace = recording(s);
  const cap = 40, boundaries = {}, milestones = [], actualPath = [];
  let continuation, job, actor, area, directPlan, avoidedPlan, finishedTrace, branch, branchState, branchTrace, failure;
  const remember = label => {
    boundaries[label] = serialize(s); milestones.push({ label, tick: s.tick, sha256: hash(boundaries[label]) });
    continuation = reload(s);
  };
  const both = (id, args) => {
    const result = act(s, id, args); act(off, id, args); if (continuation) act(continuation, id, args);
    return result;
  };
  const advance = () => {
    const person = actor && s.crew.find(c => c.id === actor), carrying = person?.delivery?.job === job && person.carry?.alloy === 2, before = person && positionOf(person);
    trace.advance(); tick(off); if (continuation) tick(continuation);
    owners(s); same(s, off, 'recording does not change physical routing or construction');
    if (continuation) same(s, continuation, 'saved traffic boundary continues exactly');
    if (jobById(s, job)) close(paidAlloy(s, job), 2, 'job parcel remains owned once until native construction consumes it');
    if (carrying && !isDeepStrictEqual(before, positionOf(person))) actualPath.push(positionOf(person));
  };
  const until = (predicate, label) => {
    while (s.tick < cap && !predicate()) advance();
    assert.ok(predicate(), `${label} missing at tick${s.tick}; cap${cap}`);
  };
  try {
    job = both('job.order', { site: 'surface', x: 12, y: 9, z: 0, kind: 'build', building: 'stockpile' }).job;
    until(() => !!carrier(s, job), 'actual two-alloy carrier');
    actor = carrier(s, job).id;
    assert.deepEqual(positionOf(carrier(s, job)), { x: 8, y: 10, z: 0 });
    directPlan = plan(s, actor); assert.deepEqual(directPlan.path, direct); assert.equal(directPlan.cost, 3); assert.equal(directPlan.trafficCost, undefined);
    remember('native-carry');
    const physical = positions(s), cargo = structuredClone(carrier(s, job).carry), delivery = structuredClone(carrier(s, job).delivery), resources = totalResources(s);
    area = both('area.create', { site: 'surface', name: 'Avoid busy crossing' }).areaId;
    both('area.paint', { area, cells: [directPlan.path[0]], add: true });
    both('area.traffic', { area, traffic: 'avoid' });
    assert.deepEqual(positions(s), physical); assert.deepEqual(carrier(s, job).carry, cargo); assert.deepEqual(carrier(s, job).delivery, delivery);
    assert.deepEqual(totalResources(s), resources); assert.ok(s.crew.every(c => !c.areaPolicy), 'traffic preferences apply without work/shelter assignment');
    avoidedPlan = plan(s, actor); assert.deepEqual(avoidedPlan.path, alternative);
    assert.equal(avoidedPlan.cost, avoidedPlan.path.length); assert.equal(avoidedPlan.trafficCost, 3);
    assert.ok(!avoidedPlan.path.some(p => isDeepStrictEqual(p, directPlan.path[0])));
    remember('avoided-carry');
    advance();
    assert.deepEqual(positionOf(s.crew.find(c => c.id === actor)), alternative[0], 'actual next native step follows avoidance');
    assert.deepEqual(s.crew.find(c => c.id === actor).carry, { alloy: 2 });
    remember('first-avoided-step');
    until(() => jobById(s, job)?.materials.alloy === 2, 'original carried parcel physically staged');
    assert.deepEqual(actualPath, alternative, 'actual carrying movement follows the full alternative plan');
    remember('delivered-materials');
    until(() => depot(s).building === 'stockpile' && !jobById(s, job), 'original paid construction completion');
    close(totalResources(s).alloy, 34, 'traffic creates no alloy and native construction consumes the original two');
    remember('construction-complete');
    finishedTrace = trace.finish();
    assert.equal(finishedTrace.rows.filter(row => row.event?.id === 'crew.area.traffic_changed').length, 1);
    const replay = deserialize(JSON.stringify(finishedTrace.initial));
    for (const row of finishedTrace.rows) if (row.kind === 'action.requested') act(replay, row.action.id, row.action.args);
    same(s, replay, 'shared action replay reproduces alternative movement, cargo and construction'); reload(s);

    // Exactly one real carrying-boundary comparison branch. Resetting to normal
    // changes planning and subsequent actual steps, without moving the parcel.
    const restored = deserialize(boundaries['avoided-carry']); branchState = restored; branchTrace = recording(restored);
    const person = restored.crew.find(c => c.id === actor), before = positionOf(person), beforeCargo = structuredClone(person.carry), beforeDelivery = structuredClone(person.delivery);
    act(restored, 'area.traffic', { area, traffic: 'normal' });
    assert.deepEqual(positionOf(person), before); assert.deepEqual(person.carry, beforeCargo); assert.deepEqual(person.delivery, beforeDelivery);
    const resetPlan = plan(restored, actor); assert.deepEqual(resetPlan, directPlan, 'normal reset restores the original unweighted route and shape');
    const copy = reload(restored), start = restored.tick, resetPath = [];
    for (let n = 0; n < 20 && (depot(restored).building !== 'stockpile' || jobById(restored, job)); n++) {
      const carrying = person.delivery?.job === job && person.carry?.alloy === 2, previous = positionOf(person);
      branchTrace.advance(); tick(copy); owners(restored);
      if (jobById(restored, job)) close(paidAlloy(restored, job), 2, 'reset keeps cargo custody');
      if (carrying && !isDeepStrictEqual(previous, positionOf(person))) resetPath.push(positionOf(person));
    }
    assert.equal(depot(restored).building, 'stockpile'); assert.ok(!jobById(restored, job));
    assert.deepEqual(resetPath, direct); assert.notDeepEqual(resetPath[0], actualPath[0]);
    close(totalResources(restored).alloy, 34, 'reset branch completes the same paid construction');
    same(restored, copy, 'normal reset and actual delivery survive saved continuation'); reload(restored);
    branch = { start, tick: restored.tick, cap: 20, resetPlan, actualPath: resetPath, endpointSHA: hash(serialize(restored)), endpoint: JSON.parse(serialize(restored)), trace: branchTrace.finish() };
  } catch (error) {
    failure = { name: error.name, message: error.message, tick: (branchState || s).tick };
    throw error;
  } finally {
    evidence('crew-traffic-native', { setup: { seed: 74219, regionSchema: 2, cap, originalStock: true, defaultCrew: true, goals },
      input: JSON.parse(initial), inputSHA: hash(initial), inputTick: 0, endpoint: JSON.parse(serialize(s)), endpointSHA: hash(serialize(s)), endpointTick: s.tick,
      job, actor, area, directPlan, avoidedPlan, actualPath, milestones, boundaries: Object.fromEntries(Object.entries(boundaries).map(([label, raw]) => [label, JSON.parse(raw)])), trace: finishedTrace || trace.partial(),
      branch: branch || branchState && { tick: branchState.tick, endpoint: JSON.parse(serialize(branchState)), trace: branchTrace.partial() }, failure });
  }
});
