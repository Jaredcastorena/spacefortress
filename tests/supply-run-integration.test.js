import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { RESOURCES } from '../src/data.js';
import { totalResources, quantity, resourceEntries } from '../src/inventory.js';
import { itemOwners, validItemLots } from '../src/item-lots.js';
import { foodLots } from '../src/food-lots.js';
import { packagedAirHeat, packagedWaterHeat } from '../src/packaged-water.js';
import { dockAt, routeFuel, routeTime } from '../src/expedition.js';
import { observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b, label) => assert.equal(hash(serialize(a)), hash(serialize(b)), label);
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-8, `${label}: ${a} != ${b}`);
const manifest = { food: 2, air: 2, water: 2, components: 1 };
const crewIds = ['crew-2', 'crew-4'];
const cap = 240;
const act = (s, id, args = {}) => {
  const result = executeAction(s, id, args, 'test');
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
const tick = s => act(s, 'simulation.step', { ticks: 1 });
const evidence = (name, value) => {
  const directory = process.env.SPACEFORTRESS_SUPPLY_EVIDENCE;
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
  let initial, reconstructed, windowTicks = 0;
  const flush = (restart = true) => {
    const chunk = exportRecording(s).trim().split('\n').map(JSON.parse), footer = chunk.at(-1);
    assert.equal(footer.active, true, `recording stopped: ${footer.reason}`);
    assert.equal(footer.reason, null);
    assert.equal(footer.throughTick, s.tick);
    initial ??= chunk[0].initialState;
    if (reconstructed) assert.ok(isDeepStrictEqual(reconstructed, chunk[0].observation), 'recording windows join without a gap');
    else reconstructed = structuredClone(chunk[0].observation);
    for (const row of chunk.slice(1, -1)) apply(reconstructed, row);
    assert.ok(isDeepStrictEqual(reconstructed, observe(s)), 'deltas reconstruct every observed field');
    rows.push(...chunk.slice(1, -1).filter(row => row.action || row.event));
    windows.push({ from: chunk[0].observation.tick, through: s.tick, records: chunk.length - 2, observationSHA: hash(JSON.stringify(reconstructed)) });
    if (restart) { startRecording(s); windowTicks = 0; } else stopRecording(s);
  };
  startRecording(s);
  return {
    advance() { tick(s); if (++windowTicks === 4) flush(); },
    finish() { flush(false); return { initial, rows, windows }; },
    partial() { return { rows, windows, currentWindow: exportRecording(s) }; },
  };
}
function owners(s) {
  const list = itemOwners(s);
  assert.equal(new Set(list.map(owner => owner.inventory)).size, list.length, 'physical owners cannot alias inventory objects');
  const ids = [];
  for (const { inventory } of list) {
    assert.ok(validItemLots(inventory, true), 'discrete item counts and identity metadata remain valid');
    ids.push(...(inventory._items || []).map(item => item.id));
    for (const [resource, amount] of resourceEntries(inventory)) assert.ok(Number.isFinite(amount) && amount >= 0, `finite nonnegative ${resource} owner`);
    assert.ok(Number.isFinite(packagedAirHeat(inventory)) && packagedAirHeat(inventory) >= 0);
    assert.ok(Number.isFinite(packagedWaterHeat(inventory)) && packagedWaterHeat(inventory) >= 0);
    close(foodLots(inventory).reduce((n, lot) => n + lot.amount, 0), inventory.food || 0, 'food metadata accounts for its owner');
  }
  assert.equal(new Set(ids).size, ids.length, 'a discrete item has exactly one physical owner');
  for (const [resource, amount] of Object.entries(totalResources(s))) assert.ok(Number.isFinite(amount) && amount >= 0, `finite nonnegative ${resource} total`);
  assert.ok(crewIds.every(id => s.crew.some(c => c.id === id && c.health > 0)), 'all original travelers remain alive');
}
function reload(s) {
  const copy = deserialize(serialize(s));
  same(copy, s, 'save/load preserves exact active supply state and physical custody');
  return copy;
}
function inventoryAmounts(inventory) {
  return Object.fromEntries(resourceEntries(inventory).filter(([, amount]) => amount > 0));
}
function physical(s) {
  const copy = JSON.parse(serialize(s));
  delete copy.supplyRun;
  return hash(JSON.stringify(copy));
}

// Declared native fixture: finite starter stock and existing region2 dock.
// Default production, routines and labors remain enabled. No resource grants,
// crew movement edits, healing or needs resets occur before or during this run.
test('native supply run pays, physically delivers and returns crew with saved continuation and recording parity', () => {
  const s = createGame(74219, { regionSchema: 2 }), initial = serialize(s), off = reload(s);
  const initialFuel = totalResources(s).fuel, trace = recording(s), boundaries = {}, milestones = [];
  let continuation, observedPhase, finishedTrace, failure;
  const custody = { loadCarry: false, loadStaged: false, loadWorked: false, unloadCarry: false, unloadStaged: false, unloadWorked: false };
  const boundary = () => {
    const run = s.supplyRun;
    if (run.phase === observedPhase) return;
    observedPhase = run.phase;
    boundaries[run.phase] = serialize(s);
    milestones.push({ phase: run.phase, tick: s.tick, job: run.jobId, inputSHA: hash(boundaries[run.phase]) });
    continuation = reload(s);
  };
  const check = () => {
    owners(s);
    same(s, off, 'recorder cannot affect RNG, inventory, save or supply transitions');
    if (continuation) same(s, continuation, 'saved boundary continues deterministically');
    assert.ok(!['interrupted', 'cancelled'].includes(s.supplyRun.phase), `native run stopped: ${s.supplyRun.reason}`);
    const job = s.jobs.find(j => j.id === s.supplyRun.jobId);
    if (job) {
      const prefix = job.kind === 'loadCargo' ? 'load' : 'unload';
      custody[`${prefix}Carry`] ||= s.crew.some(c => c.delivery?.job === job.id && quantity(c.carry) > 0);
      custody[`${prefix}Staged`] ||= quantity(job.materials) === quantity(manifest);
      custody[`${prefix}Worked`] ||= job.remaining < job.work;
      for (const resource of RESOURCES) {
        const owned = (job.materials[resource] || 0) + job.sources.reduce((n, source) => n + (source.items[resource] || 0), 0)
          + s.crew.filter(c => c.delivery?.job === job.id).reduce((n, c) => n + (c.carry?.[resource] || 0), 0);
        close(owned, manifest[resource] || 0, `exact requested ${resource} has one freight owner`);
      }
    }
    boundary();
  };
  try {
    const args = { site: 'wreck', crewIds, items: manifest };
    act(s, 'supply.start', args); act(off, 'supply.start', args); check();
    for (let n = 0; n < cap && s.supplyRun.phase !== 'complete'; n++) {
      trace.advance(); tick(off); if (continuation) tick(continuation); check();
    }
    assert.equal(s.supplyRun.phase, 'complete', `native run exceeded ${cap} ticks; phase=${s.supplyRun.phase}`);
    assert.equal(s.mission, null); assert.equal(s.departure, null);
    assert.ok(crewIds.every(id => s.crew.some(c => c.id === id && c.site === 'surface' && c.health > 0)));
    assert.ok(s.supplyRun.loadedAt > s.supplyRun.createdAt);
    assert.ok(s.supplyRun.deliveredAt > s.supplyRun.loadedAt);
    assert.ok(s.supplyRun.returnedAt > s.supplyRun.deliveredAt);
    assert.deepEqual(inventoryAmounts(dockAt(s.sites.wreck).imports), manifest);
    assert.equal(quantity(s.shuttle.freight), 0);
    close(initialFuel - totalResources(s).fuel, routeFuel(s, 'wreck'), 'outbound and return propulsion paid from finite original stores');
    assert.ok(Object.values(custody).every(Boolean), `native physical work phases: ${JSON.stringify(custody)}`);
    finishedTrace = trace.finish();
    const events = finishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    const loaded = events.filter(event => event.id === 'freight.loaded'), unloaded = events.filter(event => event.id === 'freight.unloaded');
    assert.equal(loaded.length, 1); assert.equal(unloaded.length, 1);
    assert.equal(loaded[0].entity, JSON.parse(boundaries.loading).supplyRun.jobId);
    assert.equal(unloaded[0].entity, JSON.parse(boundaries.unloading).supplyRun.jobId);
    assert.deepEqual(inventoryAmounts(loaded[0].cargo), manifest);
    assert.deepEqual(inventoryAmounts(unloaded[0].cargo), manifest);
    close(packagedAirHeat(loaded[0].cargo), packagedAirHeat(unloaded[0].cargo), 'finite freight air heat follows the parcel');
    close(packagedWaterHeat(loaded[0].cargo), packagedWaterHeat(unloaded[0].cargo), 'finite freight water heat follows the parcel');
    assert.deepEqual(foodLots(unloaded[0].cargo).map(({ kind, amount, meal }) => ({ kind, amount, meal })), foodLots(loaded[0].cargo).map(({ kind, amount, meal }) => ({ kind, amount, meal })));
    assert.ok(foodLots(unloaded[0].cargo).every((lot, index) => lot.age > foodLots(loaded[0].cargo)[index].age));
    for (const id of ['supply.started', 'supply.delivered', 'supply.completed']) assert.equal(events.filter(event => event.id === id).length, 1, `${id} emitted once`);
    assert.ok(events.some(event => event.id === 'expedition.departed'));
    assert.ok(events.some(event => event.id === 'expedition.returned'));
    const replay = deserialize(JSON.stringify(finishedTrace.initial));
    for (const row of finishedTrace.rows) if (row.kind === 'action.requested') act(replay, row.action.id, row.action.args);
    same(replay, s, 'shared recorded action requests replay to the exact native endpoint');
    reload(s);

    // Reuse already reached native boundaries. Cancellation leaves every
    // physical owner intact, while an actual manual turn-back returns the crew.
    const cancelled = deserialize(boundaries.loading), beforeCancel = physical(cancelled), loadJob = cancelled.supplyRun.jobId;
    act(cancelled, 'supply.cancel');
    assert.equal(cancelled.supplyRun.phase, 'cancelled');
    assert.equal(physical(cancelled), beforeCancel, 'cancel only ends automation');
    assert.ok(cancelled.jobs.some(job => job.id === loadJob)); reload(cancelled);
    const manual = deserialize(boundaries.outbound), beforeRecall = totalResources(manual).fuel;
    act(manual, 'expedition.recall');
    assert.equal(manual.supplyRun.phase, 'interrupted');
    assert.equal(manual.supplyRun.reason, 'manual_override');
    assert.equal(manual.supplyRun.deliveredAt, null);
    close(beforeRecall - totalResources(manual).fuel, routeFuel(manual, 'wreck') / 2, 'manual turn-back spends reserved return fuel');
    const manualCopy = reload(manual);
    for (let n = 0; n < routeTime(manual, 'wreck') && manual.mission; n++) { tick(manual); tick(manualCopy); owners(manual); }
    same(manual, manualCopy, 'interrupted physical return survives reload');
    assert.equal(manual.mission, null); assert.equal(manual.supplyRun.phase, 'interrupted');
    assert.equal(manual.supplyRun.returnedAt, null, 'manual journey cannot retroactively complete interrupted automation');
    assert.deepEqual(inventoryAmounts(manual.shuttle.freight), manifest);
    assert.ok(crewIds.every(id => manual.crew.some(c => c.id === id && c.site === 'surface' && c.health > 0)));
    evidence('native-branches', { cancelled: JSON.parse(serialize(cancelled)), manual: JSON.parse(serialize(manual)) });
  } catch (error) {
    failure = { name: error.name, message: error.message, tick: s.tick, phase: s.supplyRun?.phase, reason: s.supplyRun?.reason };
    throw error;
  } finally {
    evidence('native-run', { setup: { seed: 74219, regionSchema: 2, stock: 'original', policies: 'default', crewIds, manifest, cap },
      initial: JSON.parse(initial), inputSHA: hash(initial), inputTick: 0, endpoint: JSON.parse(serialize(s)), endpointSHA: hash(serialize(s)), endpointTick: s.tick,
      milestones, custody, boundaries: Object.fromEntries(Object.entries(boundaries).map(([phase, save]) => [phase, JSON.parse(save)])),
      trace: finishedTrace || trace.partial(), failure });
  }
});
