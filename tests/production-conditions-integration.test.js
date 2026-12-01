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
import { productionConditionsStatus } from '../src/production-conditions.js';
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
  const directory = process.env.SPACEFORTRESS_CONDITIONS_EVIDENCE;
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
    assert.ok(isDeepStrictEqual(reconstructed, observe(s)), 'deltas reconstruct all observed production-condition state');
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

const machine = s => at(s.sites.surface, 13, 10).machine;
const depot = s => at(s.sites.surface, 8, 10);
const status = s => productionConditionsStatus(s, 'surface', 13, 10);
const oreStatus = s => status(s).conditions.find(rule => rule.resource === 'ore');
const rules = amount => [{ resource: 'ore', operator: 'at_least', amount }, { resource: 'alloy', operator: 'below', amount: 40 }];
const carrier = s => s.crew.find(c => c.carry?.ore > 0 && c.delivery?.kind === 'input' && c.delivery.target.x === 13 && c.delivery.target.y === 10);

// Original finite stock and one native ore seam; existing depot/refinery only.
// Conditions observe availability rather than create or reserve any resources.
test('native mining admits paid batches while false stock conditions hold later work until a shared edit', () => {
  const s = createGame(74219, { regionSchema: 2 }), initial = serialize(s), off = reload(s), trace = recording(s);
  const boundaries = {}, milestones = [], cap = 160, phases = [];
  let continuation, finishedTrace, failure;
  const remember = label => {
    if (boundaries[label]) return;
    boundaries[label] = serialize(s); milestones.push({ label, tick: s.tick, sha256: hash(boundaries[label]), status: status(s) });
    continuation = reload(s);
  };
  const both = (id, args) => {
    act(s, id, args); act(off, id, args); if (continuation) act(continuation, id, args);
  };
  const check = () => {
    owners(s); same(s, off, 'recorder leaves actual production and conditions unchanged');
    if (continuation) same(s, continuation, 'saved movement and committed batch continue exactly');
    const current = status(s), m = machine(s);
    close(oreStatus(s).available, totalResources(s).ore - (m.batch.ore || 0), 'eligible ore count is stable across source/carry/input movement and excludes committed batch');
    assert.ok(m.completed <= 2, 'no unintended third batch');
    if (!m.completed && !quantity(m.batch) && oreStatus(s).available === 5) remember('mined-available');
    if (carrier(s)) remember('carried-input');
    if (!m.completed && !quantity(m.batch) && m.input.ore > 0) remember('waiting-input');
    if (quantity(m.batch)) {
      assert.equal(current.committed, true); assert.equal(current.met, false, 'paid batch continues after admission quantity becomes unavailable');
      close(oreStatus(s).available, m.completed === 0 ? 4 : 3, 'exact committed ore excluded once');
      remember(m.completed === 0 ? 'first-committed' : 'second-committed');
    }
  };
  const advance = () => { trace.advance(); tick(off); if (continuation) tick(continuation); check(); };
  const until = (predicate, label) => {
    while (s.tick < cap && !predicate()) advance();
    assert.ok(predicate(), `${label} missing at cap${cap}; tick=${s.tick}, refinery=${machine(s).status}`);
  };
  const waitHeld = (completed, count) => {
    for (let n = 0; n < count; n++) {
      assert.ok(s.tick < cap, `held observation exceeds cap${cap}`); advance();
      assert.equal(machine(s).completed, completed); assert.equal(quantity(machine(s).batch), 0);
      assert.equal(status(s).met, false); assert.equal(status(s).committed, false);
    }
  };
  try {
    both('production.links', { site: 'surface', x: 13, y: 10, z: 0, inputs: [{ x: 8, y: 10, z: 0, kind: 'stock' }], outputs: [{ x: 8, y: 10, z: 0 }] });
    both('production.order', { site: 'surface', x: 13, y: 10, z: 0, mode: 'continuous', limit: 0 });
    both('production.conditions', { site: 'surface', x: 13, y: 10, z: 0, conditions: rules(5) });
    assert.equal(status(s).met, false); assert.equal(oreStatus(s).available, 0);
    remember('initial-unmet');
    both('job.order', { site: 'surface', x: 17, y: 7, z: 0, kind: 'mine' });
    until(() => machine(s).completed === 1, 'first condition-admitted paid batch');
    close(totalResources(s).alloy, 38, 'first paid ore recipe produces two alloy');
    close(totalResources(s).ore, 4, 'first completed recipe consumes exactly one of five mined ore');
    assert.ok(machine(s).input.ore >= 1, 'waiting actual input alone cannot bypass the false start condition');
    remember('first-completed'); phases.push({ phase: 'first-completed', tick: s.tick });
    waitHeld(1, 6); remember('first-held-six-ticks');
    const before = totalResources(s);
    both('production.conditions', { site: 'surface', x: 13, y: 10, z: 0, conditions: rules(4) });
    assert.deepEqual(totalResources(s), before, 'condition edit changes no physical resource ownership');
    assert.equal(status(s).met, true); assert.equal(oreStatus(s).available, 4);
    phases.push({ phase: 'threshold-edited', tick: s.tick }); remember('second-admitted');
    until(() => machine(s).completed === 2, 'second condition-admitted paid batch');
    close(totalResources(s).alloy, 40, 'second paid recipe produces the finite four-alloy total');
    close(totalResources(s).ore, 3, 'two actual recipe inputs consumed');
    assert.equal(status(s).met, false); assert.ok(status(s).conditions.every(rule => !rule.met));
    remember('second-completed'); phases.push({ phase: 'second-completed', tick: s.tick });
    until(() => depot(s).stock.alloy === 40, 'actual output hauling to original depot');
    remember('delivered-output');
    waitHeld(2, 6); remember('second-held-six-ticks');
    assert.ok(boundaries['mined-available'] && boundaries['carried-input'] && boundaries['first-committed'] && boundaries['second-committed']);
    assert.equal(quantity(machine(s).output), 0);
    finishedTrace = trace.finish();
    const events = finishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    const starts = events.filter(event => event.id === 'production.batch.started' && event.entity === 'tile:surface:13:10');
    const completed = events.filter(event => event.id === 'production.batch.completed' && event.entity === 'tile:surface:13:10');
    assert.equal(starts.length, 2); assert.equal(completed.length, 2);
    for (const [index, start] of starts.entries()) {
      assert.deepEqual(start.input, { ore: 1 }); assert.equal(start.conditions.met, true); assert.equal(start.conditions.committed, false);
      const ore = start.conditions.conditions.find(rule => rule.resource === 'ore'), alloy = start.conditions.conditions.find(rule => rule.resource === 'alloy');
      assert.equal(ore.amount, index === 0 ? 5 : 4); assert.equal(ore.available, ore.amount); assert.equal(ore.met, true);
      assert.equal(alloy.available, 36 + index * 2); assert.equal(alloy.amount, 40); assert.equal(alloy.met, true);
      assert.ok(start.actor && start.job); assert.equal(start.job, completed[index].job); assert.deepEqual(completed[index].output, { alloy: 2 });
    }
    assert.equal(events.filter(event => event.id === 'production.conditions.changed').length, 2);
    const output = events.filter(event => event.id === 'inventory.transferred' && event.to?.entity === 'tile:surface:8:10' && event.to.slot === 'stock');
    close(output.reduce((n, event) => n + (event.resources.alloy || 0), 0), 4, 'four produced alloy physically hauled into original depot');
    const replay = deserialize(JSON.stringify(finishedTrace.initial));
    for (const row of finishedTrace.rows) if (row.kind === 'action.requested') act(replay, row.action.id, row.action.args);
    same(s, replay, 'shared action requests replay mining, false committed conditions and threshold edit exactly'); reload(s);
  } catch (error) {
    failure = { name: error.name, message: error.message, tick: s.tick, refinery: machine(s).status };
    throw error;
  } finally {
    evidence('production-conditions-native', { setup: { seed: 74219, regionSchema: 2, cap, originalStock: true, defaultCrew: true, firstRules: rules(5), secondRules: rules(4) },
      input: JSON.parse(initial), inputSHA: hash(initial), inputTick: 0, endpoint: JSON.parse(serialize(s)), endpointSHA: hash(serialize(s)), endpointTick: s.tick,
      phases, milestones, boundaries: Object.fromEntries(Object.entries(boundaries).map(([label, raw]) => [label, JSON.parse(raw)])), trace: finishedTrace || trace.partial(), failure });
  }
});
