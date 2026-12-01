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
import { acceptsShipment } from '../src/storage.js';
import { depotItemAllowed } from '../src/depot-item-filters.js';
import { depotHoldStatus } from '../src/depot-holds.js';
import { availableInventory } from '../src/inventory-reservations.js';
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
function sourceHash() {
  const digest = createHash('sha256');
  const files = directory => readdirSync(join(root, directory), { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? files(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`]);
  for (const file of files('src').sort()) digest.update(`${file}\n`).update(readFileSync(join(root, file)));
  return digest.digest('hex');
}
function evidence(value) {
  const directory = process.env.SPACEFORTRESS_DEPOT_HOLD_EVIDENCE;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'depot-holds-native.json'), `${JSON.stringify(value)}\n`);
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
const destination = s => at(s.sites.surface, 12, 9);
const workshop = s => at(s.sites.surface, 11, 10);
const bridge = s => at(s.sites.surface, 11, 9);
const location = (x, y) => ({ site: 'surface', x, y, z: 0 });
const rule = kind => ({ kinds: [kind], materials: ['alloy'], minQuality: 1, maxQuality: 4, minCondition: 0, maxCondition: 100 });
const configure = (s, x, y, kind) => act(s, 'depot.item_filter', { ...location(x, y), resource: 'tools', filter: rule(kind) });
const carrying = (s, id) => s.crew.find(c => c.carry?._items?.some(item => item.id === id));
const itemOwner = (s, id) => itemOwners(s).find(owner => owner.inventory._items?.some(item => item.id === id));
const stored = (tile, id) => tile.stock?._items?.some(item => item.id === id);
function reload(s) {
  const restored = deserialize(serialize(s));
  same(s, restored, 'save/load preserves exact construction, policy and item custody');
  return restored;
}
function invariants(s, crafted) {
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
  assert.ok(completed <= 1, 'the order creates at most one tool');
  close(totals.alloy, 36 - (workshop(s).building === 'toolbench' ? 6 : 0) - (destination(s).building === 'stockpile' ? 2 : 0) - (bridge(s).cable ? 1 : 0) - completed * 2, 'original alloy accounts for paid buildings, wiring and recipe');
  close(totals.components, 3 - (workshop(s).building === 'toolbench' ? 1 : 0) - completed, 'original components account for workshop and recipe');
  close(totals.tools, completed, 'only the native completed batch creates a tool');
  if (crafted) {
    const owner = itemOwner(s, crafted.id);
    assert.ok(owner, 'manufactured identity retains a physical owner');
    assert.deepEqual(owner.inventory._items.find(item => item.id === crafted.id), crafted, 'hauling preserves all original item metadata');
    assert.equal(ids.filter(id => id === crafted.id).length, 1);
  }
  return { tick: s.tick, alloy: totals.alloy, components: totals.components, tools: totals.tools, completed };
}
function replay(trace, endpoint) {
  const restored = deserialize(JSON.stringify(trace.initial));
  const results = trace.rows.filter(row => row.kind === 'action.result').map(row => row.result);
  assert.equal(results.length, trace.actions.length, 'each request retains its actual result');
  assert.equal(results.filter(result => !result.ok).length, 1, 'the held cable purchase is the single intentional rejection');
  for (let i = 0; i < trace.actions.length; i++) {
    const action = trace.actions[i];
    assert.deepEqual(executeAction(restored, action.id, action.args, 'test'), results[i], 'replay preserves accepted and rejected outcomes');
  }
  same(endpoint, restored, 'all shared action requests replay exactly');
}

// Original supplies, seven default crew and physical construction/production.
// Holds apply to future source withdrawals, preserving already paid custody.
test('supply holds preserve paid jobs and batches, allow delivery and block only future pickup', () => {
  const sourceBefore = sourceHash(), s = createGame(74219, { regionSchema: 2 }), initial = serialize(s);
  const off = reload(s), trace = recording(s), cap = 160, boundaries = {}, milestones = [], ledger = [];
  const jobs = {};
  let continuation, crafted, actor, finishedTrace, branch, branchState, branchTrace, failure;
  let benchConfigured = false, depotConfigured = false, batchHeld = false;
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
    trace.advance(); tick(off); if (continuation) tick(continuation);
    same(s, off, 'recording does not change native construction, production or hauling');
    if (continuation) same(s, continuation, 'saved boundary continues exactly');
    const item = itemOwners(s).flatMap(owner => owner.inventory._items || []).find(item => item.kind === 'mining_tool');
    if (item && !crafted) {
      crafted = structuredClone(item);
      assert.equal(crafted.material, 'alloy'); assert.equal(crafted.condition, 100);
      assert.ok(crafted.quality >= 1 && crafted.quality <= 4);
      remember('manufactured');
    }
    ledger.push(invariants(s, crafted));
    if (quantity(workshop(s).machine?.batch) && !batchHeld) {
      const before = structuredClone(workshop(s).machine.batch);
      both('depot.hold', { ...location(8, 10), resource: 'alloy', enabled: true });
      assert.deepEqual(workshop(s).machine.batch, before, 'already paid batch keeps its supplies');
      batchHeld = true; remember('committed-batch-held-source');
    }
    if (workshop(s).building === 'toolbench' && !benchConfigured) {
      both('production.recipe', { ...location(11, 10), recipe: 'alloy_pick' });
      both('production.order', { ...location(11, 10), mode: 'batches', limit: 1 });
      benchConfigured = true; remember('workshop-built-configured');
    }
    if (destination(s).building === 'stockpile' && !depotConfigured) {
      both('depot.item_filter', { ...location(12, 9), resource: 'tools', filter: rule('mining_tool') });
      both('depot.hold', { ...location(12, 9), resource: 'tools', enabled: true });
      depotConfigured = true; remember('depot-built-configured');
    }
  };
  const until = (predicate, label) => {
    while (s.tick < cap && !predicate()) advance();
    assert.ok(predicate(), `${label} missing at tick ${s.tick}; cap ${cap}`);
  };
  try {
    assert.equal(s.crew.length, 7); ledger.push(invariants(s));
    both('depot.item_filter', { ...location(8, 10), resource: 'tools', filter: rule('engineering_tool') });
    jobs.workshop = both('job.order', { ...location(11, 10), kind: 'build', building: 'toolbench' }).job;
    jobs.depot = both('job.order', { ...location(12, 9), kind: 'build', building: 'stockpile' }).job;
    both('depot.hold', { ...location(8, 10), resource: 'alloy', enabled: true });
    until(() => benchConfigured && depotConfigured, 'both already paid configured buildings despite source hold');
    assert.equal(availableInventory(s, 'surface', original(s), 'stock', 'alloy'), 0);
    for (const state of [s, off, continuation].filter(Boolean)) {
      const before = hash(serialize(state)), result = executeAction(state, 'job.order', { ...location(11, 9), kind: 'build', building: 'cable' }, 'test');
      assert.equal(result.ok, false, 'new cable cannot spend held alloy'); assert.equal(hash(serialize(state)), before, 'rejected payment changes no state');
    }
    both('depot.hold', { ...location(8, 10), resource: 'alloy', enabled: false });
    assert.equal(workshop(s).powered, false, 'workshop needs the paid bridge');
    assert.equal(workshop(s).machine.completed, 0);
    assert.equal(quantity(workshop(s).machine.batch), 0, 'no recipe committed before wiring');
    jobs.cable = both('job.order', { ...location(11, 9), kind: 'build', building: 'cable' }).job;
    until(() => !!bridge(s).cable && !s.jobs.some(job => job.id === jobs.cable), 'paid cable completion');
    remember('paid-wiring');
    until(() => crafted && !!carrying(s, crafted.id), 'real manufactured-tool carrying boundary');
    actor = carrying(s, crafted.id).id;
    const person = carrying(s, crafted.id);
    assert.deepEqual(person.delivery, { kind: 'stock', target: { x: 12, y: 9, z: 0 } });
    assert.equal(person.carry.tools, 1); assert.equal(original(s).storage.priority, 3); assert.equal(destination(s).storage.priority, 3);
    assert.equal(depotItemAllowed(original(s), crafted), false); assert.equal(depotItemAllowed(destination(s), crafted), true);
    assert.equal(acceptsShipment(s, 'surface', original(s), person.carry, person), false);
    assert.equal(acceptsShipment(s, 'surface', destination(s), person.carry, person), true);
    remember('native-tool-carry');
    until(() => stored(destination(s), crafted.id), 'exact tool delivered to matching depot');
    assert.equal(original(s).stock.tools || 0, 0); assert.equal(destination(s).stock.tools, 1);
    assert.equal(quantity(workshop(s).machine.output), 0);
    assert.ok(boundaries['committed-batch-held-source']);
    close(totalResources(s).alloy, 25, 'eleven original alloy paid');
    close(totalResources(s).components, 1, 'two original components paid');
    remember('matching-depot-delivery');
    assert.deepEqual(depotHoldStatus(destination(s)), { resources: ['tools'], quantities: { tools: 1 } });
    assert.equal(availableInventory(s, 'surface', destination(s), 'stock', 'tools'), 0);
    both('depot.item_filter', { ...location(8, 10), resource: 'tools', filter: rule('mining_tool') });
    both('depot.item_filter', { ...location(12, 9), resource: 'tools', filter: rule('engineering_tool') });
    const holdStart = s.tick;
    while (s.tick - holdStart < 4) { advance(); assert.ok(stored(destination(s), crafted.id), 'held rejected item cannot be evacuated'); }
    remember('held-outgoing-pickup');
    both('depot.hold', { ...location(12, 9), resource: 'tools', enabled: false });
    until(() => !!carrying(s, crafted.id), 'released actual tool pickup');
    const releasedCarrier = carrying(s, crafted.id), beforeCarry = structuredClone(releasedCarrier.carry);
    assert.deepEqual(releasedCarrier.delivery, { kind: 'stock', target: { x: 8, y: 10, z: 0 } });
    both('depot.hold', { ...location(12, 9), resource: 'tools', enabled: true });
    assert.deepEqual(releasedCarrier.carry, beforeCarry, 'new source hold preserves cargo already carried');
    remember('source-held-after-pickup');
    until(() => stored(original(s), crafted.id), 'already carried tool delivered despite source hold');
    assert.equal(destination(s).stock.tools || 0, 0); assert.equal(original(s).stock.tools, 1);
    remember('released-tool-delivery');
    finishedTrace = trace.finish(); replay(finishedTrace, s); reload(s);
    const events = finishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    assert.equal(events.filter(event => event.id === 'tool.crafted' && event.entity === crafted.id).length, 1);
    assert.equal(events.filter(event => event.id === 'production.batch.completed' && event.entity === 'tile:surface:11:10').length, 1);
    assert.equal(events.filter(event => event.id === 'depot.hold.changed').length, 6);
    assert.equal(sourceHash(), sourceBefore, 'runtime source stayed fixed during the bounded journey');
  } catch (error) {
    failure = { name: error.name, message: error.message, tick: (branchState || s).tick };
    throw error;
  } finally {
    evidence({ setup: { seed: 74219, regionSchema: 2, cap, originalStock: true, defaultCrew: true, workshop: location(11, 10), depot: location(12, 9), cable: location(11, 9) },
      sourceBefore, sourceAfter: sourceHash(), testSHA: hash(readFileSync(fileURLToPath(import.meta.url))),
      input: JSON.parse(initial), inputSHA: hash(initial), inputTick: 0, endpoint: JSON.parse(serialize(s)), endpointSHA: hash(serialize(s)), endpointTick: s.tick,
      jobs, crafted, actor, ledger, milestones, boundaries: Object.fromEntries(Object.entries(boundaries).map(([label, raw]) => [label, JSON.parse(raw)])), trace: finishedTrace || trace.partial(),
      branch: branch || branchState && { tick: branchState.tick, endpoint: JSON.parse(serialize(branchState)), trace: branchTrace.partial() }, failure });
  }
});
