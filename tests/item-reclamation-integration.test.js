import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { totalResources, quantity, resourceEntries } from '../src/inventory.js';
import { itemOwners, validItemLots } from '../src/item-lots.js';
import { foodLots } from '../src/food-lots.js';
import { packagedAirHeat, packagedWaterHeat } from '../src/packaged-water.js';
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
  const directory = process.env.SPACEFORTRESS_ITEM_RECLAMATION_EVIDENCE;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  const bytes = `${JSON.stringify(value)}\n`, digest = hash(bytes);
  const path = join(directory, `item-reclamation-native-sha256-${digest}.json`);
  writeFileSync(path, bytes, { flag: 'wx' });
  assert.equal(hash(readFileSync(path)), digest, 'complete evidence copy verifies');
  chmodSync(path, 0o444);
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
    advance() {
      const before = exportRecording(s).trim().split('\n').length - 1;
      tick(s);
      const current = exportRecording(s).trim().split('\n').map(JSON.parse);
      const emitted = current.slice(before, -1);
      if (++ticks === 4) flush();
      return emitted.flatMap(row => row.event ? [row.event] : []);
    },
    finish() {
      flush(false);
      const actions = rows.filter(row => row.kind === 'action.requested').map(row => row.action);
      return { initial, rows, windows, actions, actionSHA: hash(JSON.stringify(actions)) };
    },
    partial() {
      const currentWindow = exportRecording(s), current = currentWindow.trim().split('\n').map(JSON.parse);
      const completeRows = [...rows, ...current.slice(1, -1).filter(row => row.action || row.event || row.kind === 'action.result')];
      const actions = completeRows.filter(row => row.kind === 'action.requested').map(row => row.action);
      return { initial: initial || current[0].initialState, rows: completeRows, windows, actions, actionSHA: hash(JSON.stringify(actions)), currentWindow };
    },
  };
}
const original = s => at(s.sites.surface, 8, 10);
const workshop = s => at(s.sites.surface, 11, 10);
const bridge = s => at(s.sites.surface, 11, 9);
const location = (x, y) => ({ site: 'surface', x, y, z: 0 });
const benchOwner = slot => ({ entity: 'tile:surface:11:10', slot });
const depotOwner = { entity: 'tile:surface:8:10', slot: 'stock' };
const carrying = (s, id) => s.crew.find(c => c.carry?._items?.some(item => item.id === id));
const inputCarrier = (s, id) => s.crew.find(c => c.carry?._items?.some(item => item.id === id)
  && c.delivery?.kind === 'input' && c.delivery.target.x === 11 && c.delivery.target.y === 10 && c.delivery.target.z === 0);
const itemOwner = (s, id) => itemOwners(s).find(owner => owner.inventory._items?.some(item => item.id === id));
const actualItem = (s, id) => itemOwner(s, id)?.inventory._items.find(item => item.id === id);
const inInput = (s, id) => workshop(s).machine?.input?._items?.some(item => item.id === id);
const expectedItem = (item, held) => ({ ...item, ...(held ? { withdrawalHold: true } : {}) });
function reload(s) {
  const restored = deserialize(serialize(s));
  same(s, restored, 'save/load preserves exact construction, selection and physical custody');
  return restored;
}
function invariants(s, crafted, heldSecond, completions) {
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
  assert.equal(new Set(ids).size, ids.length, 'each physical item ID has one owner');
  const totals = totalResources(s), completed = workshop(s).machine?.completed || 0;
  for (const [resource, amount] of Object.entries(totals)) assert.ok(Number.isFinite(amount) && amount >= 0, `finite nonnegative ${resource} total`);
  assert.ok(completions.craft <= 2 && completions.reclaim <= 1, 'only two manufactures and one reclamation complete');
  assert.equal(completed, completions.craft + completions.reclaim, 'actual recipe completions account for every batch');
  close(totals.alloy, 36 - (workshop(s).building === 'toolbench' ? 6 : 0) - (bridge(s).cable ? 1 : 0) - 2 * completions.craft + completions.reclaim, 'original alloy pays construction, wire and manufacture, plus fixed reclamation yield');
  close(totals.components, 3 - (workshop(s).building === 'toolbench' ? 1 : 0) - completions.craft, 'original components pay construction and manufacture');
  close(totals.tools, completions.craft - completions.reclaim, 'only actual manufacture and reclamation change tool count');
  for (const [index, item] of crafted.entries()) {
    if (index === 1 && completions.reclaim) assert.equal(itemOwner(s, item.id), undefined, 'the reclaimed second identity is absent from every physical owner');
    else {
      assert.deepEqual(actualItem(s, item.id), expectedItem(item, index === 1 && heldSecond), 'item metadata changes only for the explicit second-tool transit hold');
      assert.equal(ids.filter(id => id === item.id).length, 1);
    }
  }
  assert.equal(s.nextItemId, completions.craft + 1, 'only manufacture allocates item IDs');
  return { tick: s.tick, alloy: totals.alloy, components: totals.components, tools: totals.tools, completed, ...completions,
    owners: crafted.map(item => ({ item: item.id, owner: itemOwner(s, item.id)?.location || null })) };
}
function replay(trace, endpoint) {
  const restored = deserialize(JSON.stringify(trace.initial));
  const results = trace.rows.filter(row => row.kind === 'action.result').map(row => row.result);
  assert.equal(results.length, trace.actions.length, 'every shared request retains its actual result');
  assert.equal(results.filter(result => !result.ok).length, 0, 'all approved actions succeeded');
  for (let i = 0; i < trace.actions.length; i++) {
    const action = trace.actions[i];
    assert.deepEqual(executeAction(restored, action.id, action.args, 'test'), results[i], 'replay preserves all actual action outcomes');
  }
  same(endpoint, restored, 'all shared requests replay exactly');
}

// Original supplies and two paid tools. Exact selection is future demand;
// ordinary depot/input hauling and native batches retain physical ownership.
test('exact reclamation keeps selected native custody, carried cancellation and committed recipe', () => {
  const sourceBefore = sourceSnapshot(), cap = 180, branchLimit = 15;
  const boundaries = {}, milestones = [], ledger = [], jobs = {}, crafted = [];
  const branchBoundaries = {}, branchMilestones = [], branchLedger = [];
  const completions = { craft: 0, reclaim: 0 };
  let s, initial, off, trace, continuation, finishedTrace, failure;
  let benchConfigured = false, heldSecond = false, phase = 'main', selectedCarryActor, rawCarryActor, preReclaimAlloy;
  let branchState, branchInput, branchOff, branchContinuation, branchTrace, branchFinishedTrace;
  const remember = label => {
    if (boundaries[label]) return;
    boundaries[label] = serialize(s);
    milestones.push({ label, tick: s.tick, sha256: hash(boundaries[label]) });
    continuation = reload(s);
  };
  const both = (id, args) => {
    const result = act(s, id, args);
    assert.deepEqual(act(off, id, args), result, 'record/off action outcome parity');
    if (continuation) assert.deepEqual(act(continuation, id, args), result, 'saved continuation action outcome parity');
    same(s, off, 'shared actions preserve record/off parity');
    if (continuation) same(s, continuation, 'shared actions preserve saved continuation');
    return result;
  };
  const advance = () => {
    assert.ok(s.tick < cap, `global native main tick cap ${cap}`);
    const events = trace.advance(); tick(off); if (continuation) tick(continuation);
    same(s, off, 'recording does not change native construction, production or hauling');
    if (continuation) same(s, continuation, 'saved main boundary continues exactly');
    const m = workshop(s).machine;
    for (const event of events.filter(event => event.id === 'production.batch.completed' && event.entity === benchOwner('').entity)) {
      assert.ok(['alloy_pick', 'reclaim_alloy_tool'].includes(event.recipeId), 'completion uses the actual committed recipe');
      completions[event.recipeId === 'alloy_pick' ? 'craft' : 'reclaim']++;
    }
    for (const event of events.filter(event => event.id === 'tool.crafted')) {
      const item = actualItem(s, event.entity);
      assert.ok(item, 'the manufactured identity is physically present');
      assert.equal(item.kind, 'mining_tool'); assert.equal(item.material, 'alloy'); assert.equal(item.condition, 100);
      assert.ok(item.quality >= 1 && item.quality <= 4);
      assert.equal(crafted.some(known => known.id === item.id), false, 'each manufacture has a new actual identity');
      crafted.push(structuredClone(item));
      assert.ok(crafted.length <= 2, 'no third tool is manufactured');
      assert.deepEqual(itemOwner(s, item.id).location, benchOwner('machine.output'));
      remember(`manufactured-${crafted.length}-output`);
    }
    if (m?.batchRecipeId === 'alloy_pick' && quantity(m.batch)) remember(`committed-manufacture-${completions.craft + 1}`);
    const second = crafted[1];
    if (second) {
      if (isDeepStrictEqual(itemOwner(s, second.id)?.location, depotOwner)) remember('selected-output-native-depot-arrival');
      const carrier = carrying(s, second.id);
      if (carrier?.delivery?.kind === 'stock') remember('selected-output-native-depot-carry');
      if (inInput(s, second.id)) remember('selected-input-arrival');
      if (m?.batchRecipeId === 'reclaim_alloy_tool' && quantity(m.batch)) {
        assert.deepEqual(m.batch._items, [expectedItem(second, heldSecond)]);
        assert.equal(m.reclaimItem, undefined, 'the selector clears at actual commitment');
        remember('selected-reclamation-committed');
      }
    }
    if (events.some(event => event.id === 'tool.reclaimed')) {
      const reclaimed = events.filter(event => event.id === 'tool.reclaimed');
      assert.equal(reclaimed.length, 1); assert.equal(reclaimed[0].entity, second.id);
      assert.deepEqual(reclaimed[0].item, expectedItem(second, heldSecond));
      assert.deepEqual(reclaimed[0].output, { alloy: 1 });
      // Another crew member may collect output later in this same tick. The
      // event, physical ledger and later transfer events prove its exact yield.
      remember('selected-tool-reclaimed-yield-created');
    }
    if (completions.reclaim) {
      const carrier = s.crew.find(c => c.carry?.alloy > 0 && c.delivery?.kind === 'stock'
        && c.delivery.target.x === 8 && c.delivery.target.y === 10 && c.delivery.target.z === 0);
      if (carrier) { rawCarryActor = carrier.id; remember('recovered-alloy-native-carry'); }
    }
    ledger.push(invariants(s, crafted, heldSecond, completions));
    if (workshop(s).building === 'toolbench' && !benchConfigured) {
      remember('paid-workshop-built');
      both('production.recipe', { ...location(11, 10), recipe: 'alloy_pick' });
      both('production.order', { ...location(11, 10), mode: 'batches', limit: 2 });
      benchConfigured = true; remember('workshop-configured-two-tools');
    }
  };
  const until = (predicate, label) => {
    while (s.tick < cap && !predicate()) advance();
    assert.ok(predicate(), `${label} missing at tick ${s.tick}; cap ${cap}`);
  };
  const runCarriedCancellationBranch = () => {
    phase = 'branch';
    const mainBefore = hash(serialize(s)), branchCompletions = { ...completions }, second = crafted[1];
    branchInput = serialize(s); branchState = deserialize(branchInput); branchOff = reload(branchState);
    branchTrace = recording(branchState);
    const branchCap = branchState.tick + branchLimit;
    const rememberBranch = label => {
      if (branchBoundaries[label]) return;
      branchBoundaries[label] = serialize(branchState);
      branchMilestones.push({ label, tick: branchState.tick, sha256: hash(branchBoundaries[label]) });
      branchContinuation = reload(branchState);
    };
    const advanceBranch = () => {
      assert.ok(branchState.tick < branchCap, `sole cancellation branch cap ${branchCap}`);
      const events = branchTrace.advance(); tick(branchOff); tick(branchContinuation);
      same(branchState, branchOff, 'recording does not change the carried-cancellation branch');
      same(branchState, branchContinuation, 'saved branch continues exactly');
      assert.equal(events.some(event => ['production.reclamation.committed', 'tool.reclaimed', 'tool.crafted'].includes(event.id)
        || event.id === 'production.batch.completed' && event.entity === benchOwner('').entity), false, 'cancelled future demand cannot process either identity');
      assert.equal(quantity(workshop(branchState).machine.batch), 0);
      assert.equal(workshop(branchState).machine.reclaimItem, undefined);
      assert.equal(workshop(branchState).machine.order.remaining, 0);
      branchLedger.push(invariants(branchState, crafted, false, branchCompletions));
    };
    rememberBranch('actual-main-input-bound-carry');
    const carrier = inputCarrier(branchState, second.id), carryBefore = structuredClone(carrier.carry);
    const deliveryBefore = structuredClone(carrier.delivery), totalsBefore = totalResources(branchState);
    for (const state of [branchState, branchOff, branchContinuation]) act(state, 'production.reclaim_cancel', location(11, 10));
    assert.deepEqual(carrier.carry, carryBefore, 'cancelling future demand retains the actual carried identity and metadata');
    assert.deepEqual(carrier.delivery, deliveryBefore, 'cancellation preserves the already-owned input shipment');
    assert.deepEqual(itemOwner(branchState, second.id).location, { entity: carrier.id, slot: 'carry' });
    assert.deepEqual(totalResources(branchState), totalsBefore);
    assert.deepEqual(workshop(branchState).machine.order, { mode: 'batches', limit: 0, remaining: 0, priority: 5 });
    branchLedger.push(invariants(branchState, crafted, false, branchCompletions)); rememberBranch('carried-selection-cancelled');
    while (branchState.tick < branchCap && !inInput(branchState, second.id)) advanceBranch();
    assert.ok(inInput(branchState, second.id), `cancelled owned input delivery missing at tick ${branchState.tick}; cap ${branchCap}`);
    assert.deepEqual(actualItem(branchState, second.id), second); rememberBranch('cancelled-cargo-native-input-delivery');
    for (let i = 0; i < 3; i++) {
      advanceBranch();
      assert.ok(inInput(branchState, second.id), 'zero future order leaves the delivered tool in actual workshop input');
      assert.deepEqual(actualItem(branchState, second.id), second);
    }
    rememberBranch('delivered-input-three-ticks-unconsumed');
    branchFinishedTrace = branchTrace.finish(); replay(branchFinishedTrace, branchState); reload(branchState);
    const events = branchFinishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    const cancelled = events.filter(event => event.id === 'production.reclamation.cancelled');
    assert.equal(cancelled.length, 1); assert.equal(cancelled[0].item, second.id); assert.equal(cancelled[0].reason, 'cancelled');
    assert.deepEqual(cancelled[0].from, { entity: carrier.id, slot: 'carry' });
    assert.equal(events.some(event => ['production.reclamation.selected', 'production.reclamation.committed', 'tool.reclaimed', 'item.hold.changed'].includes(event.id)), false);
    assert.equal(hash(serialize(s)), mainBefore, 'the sole branch leaves the main state unchanged');
    phase = 'main';
  };
  try {
    s = createGame(74219, { regionSchema: 2 }); initial = serialize(s); off = reload(s); trace = recording(s);
    assert.equal(s.crew.length, 7); ledger.push(invariants(s, crafted, heldSecond, completions));
    jobs.workshop = both('job.order', { ...location(11, 10), kind: 'build', building: 'toolbench' }).job;
    assert.equal(typeof jobs.workshop, 'string');
    until(() => benchConfigured, 'paid configured workshop');
    jobs.cable = both('job.order', { ...location(11, 9), kind: 'build', building: 'cable' }).job;
    assert.equal(typeof jobs.cable, 'string');
    until(() => !!bridge(s).cable && !s.jobs.some(job => job.id === jobs.cable), 'paid cable completion');
    remember('paid-wiring');
    until(() => crafted.length === 2, 'two actual manufactured tools with the second in workshop output');
    const [first, second] = crafted, m = workshop(s).machine;
    assert.deepEqual(itemOwner(s, second.id).location, benchOwner('machine.output'));
    assert.deepEqual(actualItem(s, first.id), first);
    const ownerBefore = structuredClone(itemOwner(s, second.id).location), totalsBefore = totalResources(s);
    both('item.reclaim', { item: second.id, ...location(11, 10) });
    assert.equal(m.reclaimItem, second.id); assert.equal(m.recipeId, 'reclaim_alloy_tool');
    assert.deepEqual(itemOwner(s, second.id).location, ownerBefore, 'exact designation is demand and does not move or reserve physical inventory');
    assert.deepEqual(actualItem(s, second.id), second); assert.deepEqual(totalResources(s), totalsBefore);
    remember('second-exact-selection');
    const selectionTick = s.tick;
    both('production.reclaim_cancel', location(11, 10));
    assert.equal(s.tick, selectionTick); assert.equal(m.reclaimItem, undefined);
    assert.equal(m.order.limit, 0); assert.equal(m.order.remaining, 0);
    assert.deepEqual(itemOwner(s, second.id).location, ownerBefore); assert.deepEqual(actualItem(s, second.id), second);
    assert.deepEqual(totalResources(s), totalsBefore); remember('selection-cancelled-before-any-tick');
    both('item.reclaim', { item: second.id, ...location(11, 10) }); remember('second-exact-selection-reissued');
    both('production.priority', { ...location(11, 10), priority: 5 });
    assert.equal(m.order.priority, 5); remember('reclamation-priority-five');
    until(() => !!inputCarrier(s, second.id), 'selected second identity actually carried to workshop input');
    const carrier = inputCarrier(s, second.id); selectedCarryActor = carrier.id;
    assert.deepEqual(carrier.delivery, { kind: 'input', target: { x: 11, y: 10, z: 0 }, recipeId: 'reclaim_alloy_tool' });
    assert.deepEqual(actualItem(s, second.id), second); remember('selected-second-actual-input-carry');
    runCarriedCancellationBranch();
    const deliveryBefore = structuredClone(carrier.delivery);
    both('item.hold', { item: second.id, enabled: true }); heldSecond = true;
    assert.deepEqual(carrier.delivery, deliveryBefore, 'a pickup hold preserves already-owned input delivery');
    assert.deepEqual(itemOwner(s, second.id).location, { entity: carrier.id, slot: 'carry' });
    assert.deepEqual(actualItem(s, second.id), expectedItem(second, true));
    ledger.push(invariants(s, crafted, heldSecond, completions)); remember('selected-carried-tool-held');
    until(() => m.batchRecipeId === 'reclaim_alloy_tool' && quantity(m.batch) > 0, 'exact held second identity committed to native reclamation');
    assert.equal(m.reclaimItem, undefined); assert.deepEqual(m.batch._items, [expectedItem(second, true)]);
    const committedBatch = structuredClone(m.batch);
    both('production.recipe', { ...location(11, 10), recipe: 'alloy_pick' });
    both('production.order', { ...location(11, 10), mode: 'batches', limit: 0 });
    assert.equal(m.batchRecipeId, 'reclaim_alloy_tool'); assert.deepEqual(m.batch, committedBatch);
    assert.equal(m.recipeId, 'alloy_pick'); assert.equal(m.order.remaining, 0);
    remember('future-manufacture-zero-keeps-committed-reclamation');
    preReclaimAlloy = original(s).stock.alloy || 0;
    until(() => completions.reclaim === 1, 'single exact second-tool reclamation completion');
    until(() => (original(s).stock.alloy || 0) === preReclaimAlloy + 1 && !(m.output.alloy > 0)
      && !s.crew.some(c => c.carry?.alloy > 0), 'raw reclamation yield physically delivered to the original depot');
    assert.deepEqual(actualItem(s, first.id), first); assert.equal(itemOwner(s, second.id), undefined);
    assert.deepEqual(completions, { craft: 2, reclaim: 1 });
    close(totalResources(s).alloy, 26, 'final alloy'); close(totalResources(s).components, 0, 'final components');
    close(totalResources(s).tools, 1, 'the first actual tool remains'); assert.equal(s.nextItemId, 3);
    remember('recovered-alloy-original-depot-delivery');
    finishedTrace = trace.finish(); replay(finishedTrace, s); reload(s);
    const events = finishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    assert.deepEqual(events.filter(event => event.id === 'tool.crafted').map(event => event.entity), crafted.map(item => item.id));
    for (const [id, count] of [['production.reclamation.selected', 2], ['production.reclamation.cancelled', 1], ['production.reclamation.committed', 1]]) {
      const matches = events.filter(event => event.id === id); assert.equal(matches.length, count, id);
      for (const event of matches) {
        assert.equal(event.entity, benchOwner('').entity); assert.equal(event.item, second.id); assert.equal(event.recipe, 'reclaim_alloy_tool');
        assert.deepEqual(event.from, benchOwner(id.endsWith('committed') ? 'machine.input' : 'machine.output'));
        if (id.endsWith('cancelled')) assert.equal(event.reason, 'cancelled');
      }
    }
    const reclaimed = events.filter(event => event.id === 'tool.reclaimed');
    assert.equal(reclaimed.length, 1); assert.equal(reclaimed[0].entity, second.id);
    assert.equal(reclaimed[0].recipe, 'reclaim_alloy_tool');
    assert.deepEqual(reclaimed[0].item, expectedItem(second, true)); assert.deepEqual(reclaimed[0].output, { alloy: 1 });
    assert.equal(events.filter(event => event.id === 'item.hold.changed').length, 1);
    assert.deepEqual(events.filter(event => event.id === 'production.batch.completed' && event.entity === benchOwner('').entity).map(event => event.recipeId), ['alloy_pick', 'alloy_pick', 'reclaim_alloy_tool']);
    const movements = events.filter(event => event.id === 'item.moved' && event.entity === second.id);
    for (const owner of [benchOwner('machine.output'), depotOwner, benchOwner('machine.input')]) {
      assert.ok(movements.some(event => isDeepStrictEqual(event.from, owner) || isDeepStrictEqual(event.to, owner)), 'selected identity follows ordinary output, depot and input custody');
    }
    assert.ok(events.some(event => event.id === 'inventory.transferred' && event.resources.alloy === 1
      && isDeepStrictEqual(event.from, benchOwner('machine.output'))), 'fixed raw output was physically picked up');
    assert.ok(events.some(event => event.id === 'inventory.transferred' && event.resources.alloy === 1
      && isDeepStrictEqual(event.to, depotOwner)), 'fixed raw output was physically delivered');
    assert.equal(sourceSnapshot().canonicalSHA, sourceBefore.canonicalSHA, 'callable source remained unchanged throughout the bounded experiment');
  } catch (error) {
    failure = { name: error.name, message: error.message, phase, tick: phase === 'branch' ? branchState?.tick : s?.tick };
    throw error;
  } finally {
    const sourceAfter = sourceSnapshot(), endpoint = s && serialize(s), branchEndpoint = branchState && serialize(branchState);
    evidence({ setup: { seed: 74219, regionSchema: 2, cap, branchLimit, originalStock: true, defaultCrew: true },
      sourceBefore, sourceAfter, sourceChanged: Object.keys(sourceBefore.manifest).filter(file => sourceBefore.manifest[file] !== sourceAfter.manifest[file]),
      testSHA: hash(readFileSync(fileURLToPath(import.meta.url))), input: initial && JSON.parse(initial), inputSHA: initial && hash(initial), inputTick: 0,
      endpoint: endpoint && JSON.parse(endpoint), endpointSHA: endpoint && hash(endpoint), endpointTick: s?.tick,
      jobs, crafted, selectedCarryActor, rawCarryActor, preReclaimAlloy, completions, ledger, milestones,
      boundaries: Object.fromEntries(Object.entries(boundaries).map(([label, raw]) => [label, JSON.parse(raw)])), trace: finishedTrace || trace?.partial(),
      branch: branchState && { input: JSON.parse(branchInput), inputSHA: hash(branchInput), inputTick: JSON.parse(branchInput).tick, limit: branchLimit,
        endpoint: JSON.parse(branchEndpoint), endpointSHA: hash(branchEndpoint), endpointTick: branchState.tick,
        ledger: branchLedger, milestones: branchMilestones, boundaries: Object.fromEntries(Object.entries(branchBoundaries).map(([label, raw]) => [label, JSON.parse(raw)])),
        trace: branchFinishedTrace || branchTrace?.partial() }, failure });
  }
});
