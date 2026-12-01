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
function sourceManifest() {
  const files = directory => readdirSync(join(root, directory), { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? files(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`]);
  return Object.fromEntries(files('src').sort().map(file => [file, hash(readFileSync(join(root, file)))]));
}
function evidence(value) {
  const directory = process.env.SPACEFORTRESS_TOOL_RECLAMATION_EVIDENCE;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'tool-reclamation-native.json'), `${JSON.stringify(value)}\n`);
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
const carrying = (s, id) => s.crew.find(c => c.carry?._items?.some(item => item.id === id));
const itemOwner = (s, id) => itemOwners(s).find(owner => owner.inventory._items?.some(item => item.id === id));
const stored = (tile, id) => tile.stock?._items?.some(item => item.id === id);
function reload(s) {
  const restored = deserialize(serialize(s));
  same(s, restored, 'save/load preserves exact construction, policy and item custody');
  return restored;
}
function invariants(s, crafted, completions) {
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
  assert.ok(completed <= 2, 'the two paid orders complete at most two batches');
  assert.equal(completed, completions.craft + completions.reclaim, 'native completion phases account for every batch');
  close(totals.alloy, 36 - (workshop(s).building === 'toolbench' ? 6 : 0) - (destination(s).building === 'stockpile' ? 2 : 0) - (bridge(s).cable ? 1 : 0) - completions.craft * 2 + completions.reclaim, 'original alloy accounts for paid buildings, wiring, manufacture and reclamation');
  close(totals.components, 3 - (workshop(s).building === 'toolbench' ? 1 : 0) - completions.craft, 'original components account for workshop and manufacture');
  close(totals.tools, completions.craft - completions.reclaim, 'manufacture creates and reclamation consumes exactly one physical tool');
  if (crafted) {
    const owner = itemOwner(s, crafted.id);
    if (completions.reclaim) assert.equal(owner, undefined, 'reclaimed identity is absent from every physical owner');
    else {
      assert.ok(owner, 'manufactured identity retains a physical owner until reclamation completes');
      assert.deepEqual(owner.inventory._items.find(item => item.id === crafted.id), crafted, 'hauling and paid batch retain all original item metadata');
      assert.equal(ids.filter(id => id === crafted.id).length, 1);
    }
    assert.equal(s.nextItemId, 2, 'reclamation never creates another physical item ID');
  }
  return { tick: s.tick, alloy: totals.alloy, components: totals.components, tools: totals.tools, completed, ...completions };
}
function replay(trace, endpoint) {
  const restored = deserialize(JSON.stringify(trace.initial));
  const results = trace.rows.filter(row => row.kind === 'action.result').map(row => row.result);
  assert.equal(results.length, trace.actions.length, 'each request retains its actual result');
  assert.equal(results.filter(result => !result.ok).length, 1, 'the stock-target reclamation order is the single intentional rejection');
  for (let i = 0; i < trace.actions.length; i++) {
    const action = trace.actions[i];
    assert.deepEqual(executeAction(restored, action.id, action.args, 'test'), results[i], 'replay preserves accepted and rejected outcomes');
  }
  same(endpoint, restored, 'all shared action requests replay exactly');
}

// One bounded native journey from the original supplies and seven default crew.
// Every mutation uses the same command path as players and local agents.
test('paid tool manufacture, held depot supply and material reclamation preserve physical custody', () => {
  const sourceBefore = sourceManifest(), cap = 180, boundaries = {}, milestones = [], ledger = [], jobs = {};
  const completions = { craft: 0, reclaim: 0 };
  let s, initial, off, trace, continuation, crafted, finishedTrace, failure;
  let benchConfigured = false, depotConfigured = false, selectedFuture = false;
  let craftCarrier, inputCarrier, outputCarrier, preReclaimAlloy;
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
    assert.ok(s.tick < cap, `global native tick cap ${cap}`);
    const activeRecipe = workshop(s).machine?.batchRecipeId, beforeCompleted = workshop(s).machine?.completed || 0;
    trace.advance(); tick(off); if (continuation) tick(continuation);
    same(s, off, 'recording does not change native construction, production or hauling');
    if (continuation) same(s, continuation, 'saved boundary continues exactly');
    const m = workshop(s).machine;
    if ((m?.completed || 0) > beforeCompleted) {
      assert.equal(m.completed, beforeCompleted + 1, 'one native completion per tick');
      assert.ok(['alloy_pick', 'reclaim_alloy_tool'].includes(activeRecipe), 'completion belongs to the actually committed recipe');
      completions[activeRecipe === 'alloy_pick' ? 'craft' : 'reclaim']++;
    }
    const item = itemOwners(s).flatMap(owner => owner.inventory._items || []).find(item => item.kind === 'mining_tool');
    if (item && !crafted) {
      crafted = structuredClone(item);
      assert.equal(crafted.material, 'alloy'); assert.equal(crafted.condition, 100);
      assert.ok(crafted.quality >= 1 && crafted.quality <= 4);
      remember('manufactured');
    }
    ledger.push(invariants(s, crafted, completions));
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
    if (m?.batchRecipeId === 'alloy_pick') remember('committed-manufacture');
    if (m?.input?._items?.some(item => item.id === crafted?.id)) remember('reclaim-input-arrival');
    if (m?.batchRecipeId === 'reclaim_alloy_tool' && !selectedFuture) {
      assert.deepEqual(m.batch._items, [crafted]);
      remember('committed-reclamation');
      const batch = structuredClone(m.batch), order = structuredClone(m.order);
      assert.equal(order.remaining, 1);
      both('production.recipe', { ...location(11, 10), recipe: 'alloy_pick' });
      assert.equal(m.batchRecipeId, 'reclaim_alloy_tool', 'future recipe keeps the already paid reclamation recipe');
      assert.deepEqual(m.batch, batch); assert.deepEqual(m.order, order);
      selectedFuture = true; remember('future-recipe-keeps-reclamation');
    }
    if (completions.reclaim) {
      remember('reclaimed');
      const carrier = s.crew.find(c => c.carry?.alloy > 0 && c.delivery?.kind === 'stock' && c.delivery.target.x === 8 && c.delivery.target.y === 10);
      if (carrier) { outputCarrier = carrier.id; remember('recovered-alloy-carry'); }
    }
  };
  const until = (predicate, label) => {
    while (s.tick < cap && !predicate()) advance();
    assert.ok(predicate(), `${label} missing at tick ${s.tick}; cap ${cap}`);
  };
  try {
    s = createGame(74219, { regionSchema: 2 }); initial = serialize(s); off = reload(s); trace = recording(s);
    assert.equal(s.crew.length, 7); ledger.push(invariants(s, crafted, completions));
    both('depot.item_filter', { ...location(8, 10), resource: 'tools', filter: rule('engineering_tool') });
    jobs.workshop = both('job.order', { ...location(11, 10), kind: 'build', building: 'toolbench' }).job;
    jobs.depot = both('job.order', { ...location(12, 9), kind: 'build', building: 'stockpile' }).job;
    until(() => benchConfigured && depotConfigured, 'both paid configured buildings');
    jobs.cable = both('job.order', { ...location(11, 9), kind: 'build', building: 'cable' }).job;
    until(() => !!bridge(s).cable && !s.jobs.some(job => job.id === jobs.cable), 'paid cable completion');
    remember('paid-wiring');
    until(() => crafted && !!carrying(s, crafted.id), 'real manufactured-tool carrying boundary');
    const carrier = carrying(s, crafted.id); craftCarrier = carrier.id;
    assert.deepEqual(carrier.delivery, { kind: 'stock', target: { x: 12, y: 9, z: 0 } });
    assert.equal(carrier.carry.tools, 1);
    assert.equal(depotItemAllowed(original(s), crafted), false); assert.equal(depotItemAllowed(destination(s), crafted), true);
    assert.equal(acceptsShipment(s, 'surface', destination(s), carrier.carry, carrier), true);
    remember('native-tool-carry');
    until(() => stored(destination(s), crafted.id), 'exact tool delivered to held matching depot');
    assert.equal(original(s).stock.tools || 0, 0); assert.equal(destination(s).stock.tools, 1);
    assert.equal(quantity(workshop(s).machine.output), 0);
    remember('held-depot-delivery');
    assert.deepEqual(depotHoldStatus(destination(s)), { resources: ['tools'], quantities: { tools: 1 } });
    assert.equal(availableInventory(s, 'surface', destination(s), 'stock', 'tools'), 0);
    both('production.recipe', { ...location(11, 10), recipe: 'reclaim_alloy_tool' });
    both('production.order', { ...location(11, 10), mode: 'batches', limit: 1 });
    both('production.links', { ...location(11, 10), inputs: [{ x: 12, y: 9, z: 0, kind: 'stock' }], outputs: [{ x: 8, y: 10, z: 0 }] });
    for (const state of [s, off, continuation].filter(Boolean)) {
      const before = hash(serialize(state));
      const result = executeAction(state, 'production.order', { ...location(11, 10), mode: 'stock', limit: 1 }, 'test');
      assert.equal(result.ok, false, 'reclamation rejects a raw-stock target');
      assert.equal(hash(serialize(state)), before, 'rejected order changes no state');
    }
    preReclaimAlloy = original(s).stock.alloy || 0;
    const holdStart = s.tick;
    while (s.tick - holdStart < 4) {
      advance();
      assert.ok(stored(destination(s), crafted.id), 'held tool stays in its physical depot');
      assert.equal(quantity(workshop(s).machine.input), 0); assert.equal(quantity(workshop(s).machine.batch), 0);
    }
    remember('held-reclamation-blocked');
    both('depot.hold', { ...location(12, 9), resource: 'tools', enabled: false });
    until(() => !!carrying(s, crafted.id), 'released exact-tool pickup for reclamation');
    const releasedCarrier = carrying(s, crafted.id); inputCarrier = releasedCarrier.id;
    assert.deepEqual(releasedCarrier.delivery, { kind: 'input', target: { x: 11, y: 10, z: 0 }, recipeId: 'reclaim_alloy_tool' });
    remember('released-tool-input-carry');
    until(() => selectedFuture, 'paid reclamation batch with future manufacture selected');
    until(() => completions.reclaim === 1, 'single physical reclamation completion');
    assert.equal(workshop(s).machine.order.remaining, 0, 'the consumed order cannot start future manufacture');
    assert.equal(workshop(s).machine.recipeId, 'alloy_pick');
    until(() => (original(s).stock.alloy || 0) === preReclaimAlloy + 1 && quantity(workshop(s).machine.output) === 0 && !s.crew.some(c => c.carry?.alloy > 0), 'recovered alloy physically delivered to the original depot');
    remember('recovered-alloy-delivered');
    assert.deepEqual(completions, { craft: 1, reclaim: 1 });
    finishedTrace = trace.finish(); replay(finishedTrace, s); reload(s);
    const events = finishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    assert.equal(events.filter(event => event.id === 'tool.crafted' && event.entity === crafted.id).length, 1);
    const reclaimed = events.filter(event => event.id === 'tool.reclaimed');
    assert.equal(reclaimed.length, 1); assert.equal(reclaimed[0].entity, crafted.id);
    assert.equal(reclaimed[0].recipe, 'reclaim_alloy_tool');
    assert.deepEqual(reclaimed[0].item, crafted); assert.deepEqual(reclaimed[0].output, { alloy: 1 });
    assert.deepEqual(events.filter(event => event.id === 'production.batch.completed' && event.entity === 'tile:surface:11:10').map(event => event.recipeId), ['alloy_pick', 'reclaim_alloy_tool']);
  } catch (error) {
    failure = { name: error.name, message: error.message, tick: s?.tick };
    throw error;
  } finally {
    const sourceAfter = sourceManifest(), endpoint = s && serialize(s);
    evidence({ setup: { seed: 74219, regionSchema: 2, cap, originalStock: true, defaultCrew: true },
      sourceBefore, sourceAfter, sourceBeforeSHA: hash(JSON.stringify(sourceBefore)), sourceAfterSHA: hash(JSON.stringify(sourceAfter)),
      sourceChanged: Object.keys(sourceBefore).filter(file => sourceBefore[file] !== sourceAfter[file]), testSHA: hash(readFileSync(fileURLToPath(import.meta.url))),
      input: initial && JSON.parse(initial), inputSHA: initial && hash(initial), inputTick: 0,
      endpoint: endpoint && JSON.parse(endpoint), endpointSHA: endpoint && hash(endpoint), endpointTick: s?.tick,
      jobs, crafted, craftCarrier, inputCarrier, outputCarrier, preReclaimAlloy, completions, ledger, milestones,
      boundaries: Object.fromEntries(Object.entries(boundaries).map(([label, raw]) => [label, JSON.parse(raw)])), trace: finishedTrace || trace?.partial(), failure });
  }
});
