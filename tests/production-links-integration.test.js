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
import { RESOURCES } from '../src/data.js';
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
  const directory = process.env.SPACEFORTRESS_LINKS_EVIDENCE;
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
    assert.ok(isDeepStrictEqual(reconstructed, observe(s)), 'deltas reconstruct all observed production-link state');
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
const source = s => at(s.sites.surface, 8, 10);
const destination = s => at(s.sites.surface, 12, 9);
const inputs = [{ x: 8, y: 10, z: 0, kind: 'stock' }], outputs = [{ x: 12, y: 9, z: 0 }];
const links = (s, selectedInputs = inputs, selectedOutputs = outputs) => act(s, 'production.links', { site: 'surface', x: 13, y: 10, z: 0, inputs: selectedInputs, outputs: selectedOutputs });
const atRefinery = target => target?.x === 13 && target?.y === 10 && (target.z ?? 0) === 0;
const oreCarrier = s => s.crew.find(c => c.carry?.ore > 0 && c.delivery?.kind === 'input' && atRefinery(c.delivery.target));
const claim = s => s.crew.find(c => !c.carry && c.intent?.type === 'haul'
  && (c.intent.destination?.kind === 'input' && atRefinery(c.intent.destination.target)
    || c.intent.source === 'output' && atRefinery(c.intent.target)));

// All material comes from starter stores or one original ore seam. Shared
// controls build storage and configure the ordinary industrial hauling route.
test('native paid depot and mined ore feed one staffed linked refinery batch and selected output depot', () => {
  const s = createGame(74219, { regionSchema: 2 }), initial = serialize(s), off = reload(s), trace = recording(s);
  const boundaries = {}, milestones = [], cap = 180;
  let continuation, routesSelected = false, finishedTrace, branches, failure;
  const remember = label => {
    if (boundaries[label]) return;
    boundaries[label] = serialize(s); milestones.push({ label, tick: s.tick, sha256: hash(boundaries[label]) });
    continuation = reload(s);
  };
  const capture = () => {
    if (!routesSelected) return;
    if (claim(s)) remember('uncollected-claim');
    if (oreCarrier(s)) remember('carried-ore');
    if (quantity(machine(s).batch)) remember('active-batch');
    if (machine(s).output.alloy > 0) remember('machine-output');
  };
  const both = (id, args) => {
    const result = act(s, id, args); act(off, id, args); if (continuation) act(continuation, id, args);
    return result;
  };
  const advance = () => {
    trace.advance(); tick(off); if (continuation) tick(continuation);
    owners(s); same(s, off, 'recorder does not alter physical production or links');
    if (continuation) same(s, continuation, 'saved native boundary continues exactly');
    capture();
  };
  const until = (predicate, label) => {
    while (s.tick < cap && !predicate()) advance();
    assert.ok(predicate(), `${label} missing at total cap${cap}; tick=${s.tick}, refinery=${machine(s).status}`);
  };
  try {
    both('production.links', { site: 'surface', x: 13, y: 10, z: 0, inputs: [], outputs: [] });
    both('production.order', { site: 'surface', x: 13, y: 10, z: 0, mode: 'batches', limit: 1 });
    const build = both('job.order', { site: 'surface', x: 12, y: 9, z: 0, kind: 'build', building: 'stockpile' }).job;
    until(() => destination(s).building === 'stockpile' && !s.jobs.some(job => job.id === build), 'paid new depot');
    close(totalResources(s).alloy, 34, 'second depot consumes two original alloy');
    for (const resource of RESOURCES) if (resource !== 'alloy') both('depot.accept', { site: 'surface', x: 12, y: 9, z: 0, resource, enabled: false });
    remember('paid-depot');
    const mine = both('job.order', { site: 'surface', x: 17, y: 7, z: 0, kind: 'mine' }).job;
    until(() => !s.jobs.some(job => job.id === mine) && source(s).stock.ore === 5, 'finite mined ore physically stored at selected source');
    assert.equal(machine(s).completed, 0); assert.equal(quantity(machine(s).input), 0); assert.equal(quantity(machine(s).batch), 0);
    remember('mined-source');
    both('production.links', { site: 'surface', x: 13, y: 10, z: 0, inputs, outputs });
    routesSelected = true;
    until(() => machine(s).completed === 1 && destination(s).stock.alloy === 2, 'staffed batch and selected-depot delivery');
    remember('delivered-output');
    close(totalResources(s).alloy, 36, 'finite recipe replaces the two alloy paid for the depot');
    close(totalResources(s).ore, 4, 'one of five mined ore consumed by staffed production');
    close(source(s).stock.ore, 4, 'remaining finite ore stays in linked source');
    close(source(s).stock.alloy, 34, 'new output does not arrive at the other depot');
    assert.equal(machine(s).order.remaining, 0); assert.equal(quantity(machine(s).batch), 0); assert.equal(quantity(machine(s).output), 0);
    assert.ok(boundaries['carried-ore'] && boundaries['active-batch'] && boundaries['machine-output']);
    finishedTrace = trace.finish();
    const events = finishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    const moves = events.filter(event => event.id === 'inventory.transferred');
    const inputPickup = moves.find(event => event.from?.entity === 'tile:surface:8:10' && event.from.slot === 'stock' && event.resources.ore === 1);
    assert.ok(inputPickup, 'actual ore leaves only the selected source');
    assert.ok(moves.some(event => event.actor === inputPickup.actor && event.from?.slot === 'carry' && event.to?.entity === 'tile:surface:13:10' && event.to.slot === 'machine.input' && event.resources.ore === 1));
    const batches = events.filter(event => event.id === 'production.batch.completed' && event.entity === 'tile:surface:13:10');
    assert.equal(batches.length, 1); assert.deepEqual(batches[0].output, { alloy: 2 }); assert.ok(batches[0].actor && batches[0].job);
    const outputPickup = moves.find(event => event.from?.entity === 'tile:surface:13:10' && event.from.slot === 'machine.output' && event.resources.alloy === 2);
    assert.ok(outputPickup);
    assert.ok(moves.some(event => event.actor === outputPickup.actor && event.from?.slot === 'carry' && event.to?.entity === 'tile:surface:12:9' && event.to.slot === 'stock' && event.resources.alloy === 2));
    const replay = deserialize(JSON.stringify(finishedTrace.initial));
    for (const row of finishedTrace.rows) if (row.kind === 'action.requested') act(replay, row.action.id, row.action.args);
    same(s, replay, 'recorded shared actions replay native mining, construction, links and production exactly'); reload(s);

    branches = { uncollected: { verified: false, reason: 'no naturally observed claim boundary' } };
    if (boundaries['uncollected-claim']) {
      const changed = deserialize(boundaries['uncollected-claim']), actor = claim(changed).id, before = totalResources(changed), record = recording(changed);
      links(changed, [], []);
      assert.equal(changed.crew.find(c => c.id === actor).intent, null);
      assert.deepEqual(totalResources(changed), before); owners(changed); reload(changed);
      const result = record.finish();
      assert.equal(result.rows.filter(row => row.event?.id === 'production.links.pickup_cancelled' && row.event.actor === actor).length, 1);
      branches.uncollected = { verified: true, actor, tick: changed.tick, endpointSHA: hash(serialize(changed)), trace: result };
    }
    const carried = deserialize(boundaries['carried-ore']), actor = oreCarrier(carried).id, cargo = structuredClone(oreCarrier(carried).carry), delivery = structuredClone(oreCarrier(carried).delivery);
    const record = recording(carried); links(carried, [], outputs);
    assert.deepEqual(carried.crew.find(c => c.id === actor).carry, cargo); assert.deepEqual(carried.crew.find(c => c.id === actor).delivery, delivery);
    const carriedCopy = reload(carried), start = carried.tick;
    for (let n = 0; n < 20 && carried.crew.find(c => c.id === actor).carry?.ore > 0; n++) { record.advance(); tick(carriedCopy); owners(carried); }
    assert.ok(!(carried.crew.find(c => c.id === actor).carry?.ore > 0), 'already-carried input finishes within twenty ticks after route hold');
    same(carried, carriedCopy, 'carried input delivery survives link edit and reload'); reload(carried);
    const result = record.finish();
    assert.ok(result.rows.some(row => row.event?.id === 'inventory.transferred' && row.event.actor === actor && row.event.resources.ore === 1 && row.event.to?.entity === 'tile:surface:13:10' && row.event.to.slot === 'machine.input'));
    branches.carried = { actor, start, cap: 20, tick: carried.tick, endpointSHA: hash(serialize(carried)), endpoint: JSON.parse(serialize(carried)), trace: result };
  } catch (error) {
    failure = { name: error.name, message: error.message, tick: s.tick, refinery: machine(s).status };
    throw error;
  } finally {
    evidence('production-links-native', { setup: { seed: 74219, regionSchema: 2, cap, stock: 'original', defaults: true, source: inputs, outputs },
      input: JSON.parse(initial), inputSHA: hash(initial), inputTick: 0, endpoint: JSON.parse(serialize(s)), endpointSHA: hash(serialize(s)), endpointTick: s.tick,
      milestones, boundaries: Object.fromEntries(Object.entries(boundaries).map(([label, raw]) => [label, JSON.parse(raw)])),
      trace: finishedTrace || trace.partial(), branches, failure });
  }
});
