import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { totalResources, quantity, resourceEntries } from '../src/inventory.js';
import { itemOwners, validItemLots } from '../src/item-lots.js';
import { foodLots } from '../src/food-lots.js';
import { packagedAirHeat, packagedWaterHeat } from '../src/packaged-water.js';
import { positionOf } from '../src/spatial.js';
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
const root = dirname(dirname(fileURLToPath(import.meta.url)));
function sourceSnapshot() {
  const files = directory => readdirSync(join(root, directory), { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? files(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`]);
  const manifest = {}, digest = createHash('sha256');
  for (const file of files('src').sort()) {
    const bytes = readFileSync(join(root, file)); manifest[file] = hash(bytes);
    digest.update(`${file}\n`).update(bytes);
  }
  return { manifest, canonicalSHA: digest.digest('hex'), manifestSHA: hash(JSON.stringify(manifest)) };
}
function evidence(value) {
  const directory = process.env.SPACEFORTRESS_ITEM_RELOCATION_EVIDENCE;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'item-relocation-native.json'), `${JSON.stringify(value)}\n`);
}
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
    if (reconstructed) assert.ok(isDeepStrictEqual(reconstructed, chunk[0].observation), 'recording windows join exactly');
    else reconstructed = structuredClone(chunk[0].observation);
    for (const row of chunk.slice(1, -1)) apply(reconstructed, row);
    assert.ok(isDeepStrictEqual(reconstructed, observe(s)), 'all observation deltas reconstruct the actual state');
    rows.push(...chunk.slice(1, -1).filter(row => row.action || row.event || row.kind === 'action.result'));
    windows.push({ from: chunk[0].observation.tick, through: s.tick, records: chunk.length - 2, observationSHA: hash(JSON.stringify(reconstructed)) });
    if (restart) { startRecording(s); ticks = 0; } else stopRecording(s);
  };
  startRecording(s);
  return {
    advance() { tick(s); if (++ticks === 4) flush(); },
    finish() {
      flush(false);
      const actions = rows.filter(row => row.kind === 'action.requested').map(row => row.action);
      return { initial, rows, windows, actions, actionSHA: hash(JSON.stringify(actions)) };
    },
    partial() { return { rows, windows, currentWindow: exportRecording(s) }; },
  };
}
const original = s => at(s.sites.surface, 8, 10);
const destination = s => at(s.sites.surface, 10, 11);
const workshop = s => at(s.sites.surface, 11, 10);
const bridge = s => at(s.sites.surface, 11, 9);
const location = (x, y) => ({ site: 'surface', x, y, z: 0 });
const carrying = (s, id) => s.crew.find(c => c.carry?._items?.some(item => item.id === id));
const itemOwner = (s, id) => itemOwners(s).find(owner => owner.inventory._items?.some(item => item.id === id));
const stored = (tile, id) => tile.stock?._items?.some(item => item.id === id);
function reload(s) {
  const restored = deserialize(serialize(s));
  same(s, restored, 'save/load preserves exact construction, policy and item custody');
  return restored;
}
function invariants(s, crafted, held) {
  const owners = itemOwners(s), ids = [];
  assert.equal(new Set(owners.map(owner => owner.inventory)).size, owners.length, 'physical inventories do not alias');
  for (const { inventory } of owners) {
    assert.ok(validItemLots(inventory, true), 'discrete counts match physical identities');
    ids.push(...(inventory._items || []).map(item => item.id));
    for (const [resource, amount] of resourceEntries(inventory)) assert.ok(Number.isFinite(amount) && amount >= 0, `finite nonnegative ${resource}`);
    assert.ok(Number.isFinite(packagedAirHeat(inventory)) && packagedAirHeat(inventory) >= 0);
    assert.ok(Number.isFinite(packagedWaterHeat(inventory)) && packagedWaterHeat(inventory) >= 0);
    close(foodLots(inventory).reduce((n, lot) => n + lot.amount, 0), inventory.food || 0, 'food lots account for their owner');
  }
  assert.equal(new Set(ids).size, ids.length, 'each item ID has exactly one physical owner');
  const totals = totalResources(s), completed = workshop(s).machine?.completed || 0;
  for (const [resource, amount] of Object.entries(totals)) assert.ok(Number.isFinite(amount) && amount >= 0, `finite nonnegative ${resource} total`);
  assert.ok(completed <= 1, 'only one manufactured tool completes');
  close(totals.alloy, 36 - (workshop(s).building === 'toolbench' ? 6 : 0) - (bridge(s).cable ? 1 : 0) - completed * 2, 'original alloy accounts for paid workshop, wiring and manufacture');
  close(totals.components, 3 - (workshop(s).building === 'toolbench' ? 1 : 0) - completed, 'original components account for workshop and manufacture');
  close(totals.tools, completed, 'relocation never destroys or grants physical tools');
  if (crafted) {
    const owner = itemOwner(s, crafted.id), expected = { ...crafted, ...(held ? { withdrawalHold: true } : {}) };
    assert.ok(owner, 'manufactured identity retains a physical owner');
    assert.deepEqual(owner.inventory._items.find(item => item.id === crafted.id), expected, 'all original metadata survives except arrival hold and explicit release');
    assert.equal(ids.filter(id => id === crafted.id).length, 1);
    for (const job of s.jobs.filter(job => job.kind === 'relocateItem')) {
      assert.equal(job.relocationItem, crafted.id); assert.deepEqual(job.cost, { tools: 1 });
      assert.equal(job.work, 2); assert.equal(job.building, null);
      assert.ok(owner.location.entity === job.id || s.crew.some(c => c.id === owner.location.entity && c.delivery?.job === job.id), 'active relocation keeps its exact item in real job or carrier custody');
    }
  }
  assert.equal(s.nextItemId, 1 + completed, 'only actual manufacture consumes an item ID');
  return { tick: s.tick, alloy: totals.alloy, components: totals.components, tools: totals.tools, completed };
}

function replay(trace, endpoint) {
  const restored = deserialize(JSON.stringify(trace.initial));
  const results = trace.rows.filter(row => row.kind === 'action.result').map(row => row.result);
  assert.equal(results.length, trace.actions.length, 'each request retains its actual result');
  assert.equal(results.filter(result => !result.ok).length, 0, 'all approved actions succeeded');
  for (let i = 0; i < trace.actions.length; i++) {
    const action = trace.actions[i];
    assert.deepEqual(executeAction(restored, action.id, action.args, 'test'), results[i], 'replay preserves accepted and rejected outcomes');
  }
  same(endpoint, restored, 'all shared action requests replay exactly');
}

// One paid tool follows native reservation, refund, carrying, placement and
// ordinary depot hauling. The sole branch cancels its actually carried job.
test('exact item relocation preserves refunds and carried cancellation, then holds actual arrival', () => {
  const sourceBefore = sourceSnapshot(), cap = 180, branchLimit = 20;
  const boundaries = {}, milestones = [], ledger = [], jobs = {};
  const branchBoundaries = {}, branchMilestones = [], branchLedger = [];
  let s, initial, off, trace, continuation, crafted, finishedTrace, failure;
  let benchConfigured = false, held = false, arrived = false, relocationActor, depotActor, phase = 'main';
  let branchState, branchInput, branchOff, branchContinuation, branchTrace, branchFinishedTrace;
  const remember = label => {
    if (boundaries[label]) return;
    boundaries[label] = serialize(s);
    milestones.push({ label, tick: s.tick, sha256: hash(boundaries[label]) });
    continuation = reload(s);
  };
  const both = (id, args) => {
    const result = act(s, id, args); act(off, id, args); if (continuation) act(continuation, id, args);
    return result;
  };
  const advance = () => {
    assert.ok(s.tick < cap, `global native main tick cap ${cap}`);
    trace.advance(); tick(off); if (continuation) tick(continuation);
    same(s, off, 'recording does not change native construction, relocation or hauling');
    if (continuation) same(s, continuation, 'saved main boundary continues exactly');
    const item = itemOwners(s).flatMap(owner => owner.inventory._items || []).find(item => item.kind === 'mining_tool');
    if (item && !crafted) {
      crafted = structuredClone(item);
      assert.equal(item.material, 'alloy'); assert.equal(item.condition, 100);
      assert.ok(item.quality >= 1 && item.quality <= 4);
      assert.deepEqual(itemOwner(s, item.id).location, { entity: 'tile:surface:11:10', slot: 'machine.output' });
      remember('manufactured-output');
    }
    const relocation = s.jobs.find(job => job.id === jobs.reissued);
    if (relocation?.materials?._items?.some(item => item.id === crafted?.id)) remember('relocation-staged');
    if (!arrived && crafted && destination(s).drop?._items?.some(item => item.id === crafted.id)) {
      assert.equal(relocation, undefined, 'arrival completes and removes the exact relocation job');
      assert.deepEqual(destination(s).drop._items.find(item => item.id === crafted.id), { ...crafted, withdrawalHold: true });
      const worker = s.crew.find(c => c.id === relocationActor);
      assert.equal(worker.site, 'surface'); assert.deepEqual(positionOf(worker), { x: 10, y: 11, z: 0 });
      held = true; arrived = true; remember('relocation-completed-held-arrival');
    }
    ledger.push(invariants(s, crafted, held));
    if (workshop(s).building === 'toolbench' && !benchConfigured) {
      both('production.recipe', { ...location(11, 10), recipe: 'alloy_pick' });
      both('production.order', { ...location(11, 10), mode: 'batches', limit: 1 });
      benchConfigured = true; remember('workshop-built-configured');
    }
    if (workshop(s).machine?.batchRecipeId === 'alloy_pick') remember('committed-manufacture');
  };
  const until = (predicate, label) => {
    while (s.tick < cap && !predicate()) advance();
    assert.ok(predicate(), `${label} missing at tick ${s.tick}; cap ${cap}`);
  };
  const reserve = label => {
    const id = both('item.relocate', { item: crafted.id, ...location(10, 11) }).job;
    const job = s.jobs.find(job => job.id === id);
    assert.ok(job); assert.equal(job.kind, 'relocateItem'); assert.equal(job.relocationItem, crafted.id);
    assert.deepEqual(job.cost, { tools: 1 }); assert.equal(job.work, 2); assert.equal(job.remaining, 2);
    assert.equal(job.priority, 3); assert.equal(job.building, null);
    const owner = itemOwner(s, crafted.id);
    assert.equal(owner.location.entity, id); assert.match(owner.location.slot, /^sources\.\d+$/);
    assert.deepEqual(owner.inventory._items, [crafted]);
    assert.equal(workshop(s).machine.output.tools || 0, 0);
    remember(label); ledger.push(invariants(s, crafted, held));
    return id;
  };
  const runCarriedCancellationBranch = () => {
    phase = 'branch';
    const mainBefore = hash(serialize(s));
    branchInput = serialize(s); branchState = deserialize(branchInput); branchOff = reload(branchState);
    branchTrace = recording(branchState);
    const startTick = branchState.tick, branchCap = startTick + branchLimit;
    const rememberBranch = label => {
      if (branchBoundaries[label]) return;
      branchBoundaries[label] = serialize(branchState);
      branchMilestones.push({ label, tick: branchState.tick, sha256: hash(branchBoundaries[label]) });
      branchContinuation = reload(branchState);
    };
    rememberBranch('actual-main-carried-input');
    const carrier = carrying(branchState, crafted.id), beforeCarry = structuredClone(carrier.carry);
    for (const state of [branchState, branchOff, branchContinuation]) act(state, 'job.cancel', { job: jobs.reissued });
    assert.deepEqual(carrier.carry, beforeCarry, 'cancelled actual cargo stays with its carrier');
    assert.equal(carrier.job, null); assert.equal(carrier.delivery, null);
    assert.equal(branchState.jobs.some(job => job.id === jobs.reissued), false);
    assert.deepEqual(carrier.carry._items, [crafted], 'cancellation creates no arrival hold');
    branchLedger.push(invariants(branchState, crafted, false)); rememberBranch('carried-job-cancelled');
    while (branchState.tick < branchCap && !stored(original(branchState), crafted.id)) {
      branchTrace.advance(); tick(branchOff); tick(branchContinuation);
      same(branchState, branchOff, 'recording does not change the cancellation branch');
      same(branchState, branchContinuation, 'saved cancellation continues exactly');
      branchLedger.push(invariants(branchState, crafted, false));
    }
    assert.ok(stored(original(branchState), crafted.id), `cancelled carried item missing from depot at tick ${branchState.tick}; branch cap ${branchCap}`);
    assert.deepEqual(original(branchState).stock._items.find(item => item.id === crafted.id), crafted);
    rememberBranch('cancelled-cargo-native-depot-delivery');
    branchFinishedTrace = branchTrace.finish(); replay(branchFinishedTrace, branchState); reload(branchState);
    const events = branchFinishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    assert.equal(events.filter(event => event.id === 'item.relocation.cancelled').length, 1);
    assert.equal(events.filter(event => event.id === 'job.cancelled' && event.entity === jobs.reissued).length, 1);
    assert.equal(events.filter(event => event.id === 'item.relocation.completed' || event.id === 'item.hold.changed').length, 0, 'cancelled branch never arrives or adds an arrival hold');
    assert.equal(hash(serialize(s)), mainBefore, 'the single cancellation branch leaves the original main state unchanged');
    phase = 'main';
  };
  try {
    s = createGame(74219, { regionSchema: 2 }); initial = serialize(s); off = reload(s); trace = recording(s);
    assert.equal(s.crew.length, 7); ledger.push(invariants(s, crafted, held));
    jobs.workshop = both('job.order', { ...location(11, 10), kind: 'build', building: 'toolbench' }).job;
    until(() => benchConfigured, 'paid configured workshop');
    jobs.cable = both('job.order', { ...location(11, 9), kind: 'build', building: 'cable' }).job;
    until(() => !!bridge(s).cable && !s.jobs.some(job => job.id === jobs.cable), 'paid cable completion');
    remember('paid-wiring');
    until(() => !!crafted, 'actual manufactured tool in workshop output');
    jobs.cancelled = reserve('first-relocation-reserved');
    both('job.cancel', { job: jobs.cancelled });
    assert.equal(s.jobs.some(job => job.id === jobs.cancelled), false);
    assert.deepEqual(workshop(s).machine.output._items, [crafted], 'prepickup cancellation refunds the same unheld tool to compatible output');
    ledger.push(invariants(s, crafted, held)); remember('prepickup-cancel-refund');
    jobs.reissued = reserve('relocation-reissued');
    both('job.priority', { job: jobs.reissued, priority: 5 });
    assert.equal(s.jobs.find(job => job.id === jobs.reissued).priority, 5); remember('relocation-priority-raised');
    until(() => !!carrying(s, crafted.id), 'actual exact relocation item carried');
    const carrier = carrying(s, crafted.id); relocationActor = carrier.id;
    assert.deepEqual(carrier.carry._items, [crafted]);
    assert.equal(carrier.job, jobs.reissued);
    assert.deepEqual(carrier.delivery, { kind: 'job', target: { x: 10, y: 11, z: 0 }, job: jobs.reissued });
    remember('actual-relocation-carry');
    runCarriedCancellationBranch();
    until(() => arrived, 'held item physically placed at its requested cell');
    const holdStart = s.tick;
    while (s.tick - holdStart < 4) {
      advance();
      assert.deepEqual(destination(s).drop?._items?.find(item => item.id === crafted.id), { ...crafted, withdrawalHold: true });
    }
    remember('arrival-hold-four-ticks');
    both('item.hold', { item: crafted.id, enabled: false }); held = false;
    assert.deepEqual(destination(s).drop._items.find(item => item.id === crafted.id), crafted); remember('arrival-hold-released');
    until(() => !!carrying(s, crafted.id), 'released arrival item collected by native hauling');
    const depotCarrier = carrying(s, crafted.id); depotActor = depotCarrier.id;
    assert.deepEqual(depotCarrier.carry._items, [crafted]);
    assert.deepEqual(depotCarrier.delivery, { kind: 'stock', target: { x: 8, y: 10, z: 0 } });
    remember('released-item-native-depot-carry');
    until(() => stored(original(s), crafted.id), 'released item physically delivered to original depot');
    assert.equal(destination(s).drop?._items?.some(item => item.id === crafted.id) || false, false);
    assert.deepEqual(original(s).stock._items.find(item => item.id === crafted.id), crafted);
    close(totalResources(s).alloy, 27, 'final alloy after paid construction and one tool');
    close(totalResources(s).components, 1, 'final component after paid construction and one tool');
    close(totalResources(s).tools, 1, 'same single tool remains physical');
    assert.equal(s.nextItemId, 2); remember('released-item-depot-delivered');
    finishedTrace = trace.finish(); replay(finishedTrace, s); reload(s);
    const events = finishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    assert.equal(events.filter(event => event.id === 'tool.crafted' && event.entity === crafted.id).length, 1);
    assert.equal(events.filter(event => event.id === 'production.batch.completed' && event.entity === 'tile:surface:11:10').length, 1);
    for (const [id, count] of [['item.relocation.ordered', 2], ['item.relocation.cancelled', 1], ['item.relocation.completed', 1], ['item.hold.changed', 2]]) assert.equal(events.filter(event => event.id === id).length, count, id);
    for (const id of ['item.relocation.picked_up', 'item.relocation.staged']) assert.ok(events.some(event => event.id === id), id);
    assert.equal(events.filter(event => event.id === 'job.created' && [jobs.cancelled, jobs.reissued].includes(event.entity)).length, 2);
    assert.equal(events.filter(event => event.id === 'job.cancelled' && event.entity === jobs.cancelled).length, 1);
    assert.equal(events.filter(event => event.id === 'job.completed' && event.entity === jobs.reissued).length, 1);
  } catch (error) {
    failure = { name: error.name, message: error.message, phase, tick: phase === 'branch' ? branchState?.tick : s?.tick };
    throw error;
  } finally {
    const sourceAfter = sourceSnapshot(), endpoint = s && serialize(s), branchEndpoint = branchState && serialize(branchState);
    evidence({ setup: { seed: 74219, regionSchema: 2, cap, branchLimit, originalStock: true, defaultCrew: true },
      sourceBefore, sourceAfter, sourceChanged: Object.keys(sourceBefore.manifest).filter(file => sourceBefore.manifest[file] !== sourceAfter.manifest[file]),
      testSHA: hash(readFileSync(fileURLToPath(import.meta.url))), input: initial && JSON.parse(initial), inputSHA: initial && hash(initial), inputTick: 0,
      endpoint: endpoint && JSON.parse(endpoint), endpointSHA: endpoint && hash(endpoint), endpointTick: s?.tick,
      jobs, crafted, relocationActor, depotActor, ledger, milestones,
      boundaries: Object.fromEntries(Object.entries(boundaries).map(([label, raw]) => [label, JSON.parse(raw)])), trace: finishedTrace || trace?.partial(),
      branch: branchState && { input: JSON.parse(branchInput), inputSHA: hash(branchInput), inputTick: JSON.parse(branchInput).tick, limit: branchLimit,
        endpoint: JSON.parse(branchEndpoint), endpointSHA: hash(branchEndpoint), endpointTick: branchState.tick,
        ledger: branchLedger, milestones: branchMilestones, boundaries: Object.fromEntries(Object.entries(branchBoundaries).map(([label, raw]) => [label, JSON.parse(raw)])),
        trace: branchFinishedTrace || branchTrace?.partial() }, failure });
  }
});
