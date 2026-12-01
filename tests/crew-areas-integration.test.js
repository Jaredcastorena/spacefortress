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
import { shelterStatus } from '../src/crew-shelter.js';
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
  const directory = process.env.SPACEFORTRESS_AREAS_EVIDENCE;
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
    assert.ok(isDeepStrictEqual(reconstructed, observe(s)), 'deltas reconstruct all observed crew-area state');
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
const builderCarrier = (s, id) => s.crew.find(c => c.delivery?.kind === 'job' && c.delivery.job === id && c.carry?.alloy === 2);
const positions = s => s.crew.map(c => ({ id: c.id, site: c.site, x: c.x, y: c.y, z: c.z }));
const jobAlloy = (s, id) => {
  const job = jobById(s, id);
  return (job.materials.alloy || 0) + job.sources.reduce((n, source) => n + (source.items.alloy || 0), 0)
    + s.crew.filter(c => c.delivery?.job === id).reduce((n, c) => n + (c.carry?.alloy || 0), 0);
};

// Designations limit work destinations. Original finite supplies remain
// outside the work area and reach it through native material collection.
test('native work destinations, shelter cargo setdown and cancellation preserve paid work and permit expanded mining', () => {
  const s = createGame(74219, { regionSchema: 2 }), initial = serialize(s), off = reload(s), trace = recording(s);
  const cap = 140, boundaries = {}, milestones = [], crewIds = s.crew.map(c => c.id);
  let continuation, workArea, shelterArea, build, mine, mineWork, expanded = false, carrierId, carrierPosition, heldStart;
  let finishedTrace, branch, ordinaryBranch, ordinaryRecord, failure;
  const remember = label => {
    if (boundaries[label]) return;
    boundaries[label] = serialize(s); milestones.push({ label, tick: s.tick, sha256: hash(boundaries[label]) });
    continuation = reload(s);
  };
  const both = (id, args) => {
    const result = act(s, id, args); act(off, id, args); if (continuation) act(continuation, id, args);
    return result;
  };
  const check = () => {
    owners(s); same(s, off, 'recording leaves actual area work and shelter movement unchanged');
    if (continuation) same(s, continuation, 'saved native boundary continues exactly');
    if (mine && !expanded) {
      const pending = jobById(s, mine);
      assert.ok(pending, 'outside-area mine remains pending'); assert.equal(pending.remaining, mineWork);
      assert.equal(pending.worker, null); assert.equal(totalResources(s).ore, 0);
    }
    if (build && jobById(s, build)) close(jobAlloy(s, build), 2, 'finite paid material has exactly one source/carry/staged owner');
    if (carrierId && s.crew.some(c => c.areaPolicy?.sheltering)) {
      const job = jobById(s, build);
      if (job?.sources.some(source => source.kind === 'drop' && source.x === carrierPosition.x && source.y === carrierPosition.y && source.z === carrierPosition.z && source.items.alloy === 2)) remember('reserved-setdown');
    }
  };
  const advance = () => { trace.advance(); tick(off); if (continuation) tick(continuation); check(); };
  const until = (predicate, label, end = cap) => {
    while (s.tick < Math.min(cap, end) && !predicate()) advance();
    assert.ok(predicate(), `${label} missing at tick${s.tick}; cap=${Math.min(cap, end)}`);
  };
  try {
    assert.equal(crewIds.length, 7);
    workArea = both('area.create', { site: 'surface', name: 'Depot work' }).areaId;
    both('area.paint', { area: workArea, cells: [{ x: 12, y: 9, z: 0 }], add: true });
    shelterArea = both('area.create', { site: 'surface', name: 'Habitat shelter' }).areaId;
    both('area.paint', { area: shelterArea, cells: [{ x: 11, y: 9, z: 0 }], add: true });
    for (const crew of crewIds) both('crew.areas', { crew, workArea, shelterArea });
    mine = both('job.order', { site: 'surface', x: 17, y: 7, z: 0, kind: 'mine' }).job;
    mineWork = jobById(s, mine).remaining;
    build = both('job.order', { site: 'surface', x: 12, y: 9, z: 0, kind: 'build', building: 'stockpile' }).job;
    until(() => !!builderCarrier(s, build), 'actual original-depot material carrier');
    const carrier = builderCarrier(s, build);
    carrierId = carrier.id; carrierPosition = { x: carrier.x, y: carrier.y, z: carrier.z };
    assert.deepEqual(carrierPosition, { x: 8, y: 10, z: 0 }, 'supplies are fetched outside assigned work destinations');
    assert.ok(!s.crewAreas.areas.find(area => area.id === workArea).cells.some(cell => cell.x === 8 && cell.y === 10));
    remember('carried-construction');
    const beforeCall = positions(s), cargo = structuredClone(carrier.carry), beforeTotal = totalResources(s);
    both('crew.shelter', { crewIds, enabled: true });
    assert.deepEqual(positions(s), beforeCall); assert.deepEqual(s.crew.find(c => c.id === carrierId).carry, cargo);
    assert.deepEqual(totalResources(s), beforeTotal); heldStart = s.tick;
    remember('shelter-requested');
    until(() => s.crew.every(c => c.areaPolicy.phase === 'holding' && shelterStatus(s, c).atSafeCell), 'all original crew physically holding in shelter', heldStart + 24);
    assert.ok(boundaries['reserved-setdown'], 'ordinary job parcel was set down at actual carrier position');
    assert.ok(s.crew.every(c => c.x === 11 && c.y === 9 && c.z === 0));
    assert.ok(jobById(s, build)); assert.equal(jobById(s, build).remaining, jobById(s, build).work);
    assert.equal(depot(s).building, null); close(jobAlloy(s, build), 2, 'shelter preserves paid job reservation');
    close(totalResources(s).alloy, 36, 'reserved material is not consumed while shelter holds');
    remember('all-held');
    const beforeCancel = positions(s);
    both('crew.shelter', { crewIds, enabled: false });
    assert.deepEqual(positions(s), beforeCancel); assert.ok(s.crew.every(c => c.areaPolicy.phase === 'inactive'));
    remember('shelter-cancelled');
    until(() => depot(s).building === 'stockpile' && !jobById(s, build), 'paid build resumes from preserved setdown');
    close(totalResources(s).alloy, 34, 'finished depot consumes exactly original two alloy');
    remember('depot-completed');
    const beforeExpand = totalResources(s);
    both('area.paint', { area: workArea, cells: [{ x: 17, y: 7, z: 0 }], add: true });
    expanded = true; assert.deepEqual(totalResources(s), beforeExpand); remember('work-expanded');
    until(() => !jobById(s, mine) && depot(s).stock.ore === 5, 'expanded native mining and ore hauling to admitted depot');
    close(totalResources(s).ore, 5, 'one original finite ore seam supplies five units');
    assert.equal(at(s.sites.surface, 8, 10).stock.ore || 0, 0, 'excluded old depot is not ordinary haul destination');
    assert.ok(s.crew.every(c => c.health > 0 && c.areaPolicy.workArea === workArea && c.areaPolicy.shelterArea === shelterArea && !c.areaPolicy.sheltering));
    remember('ore-at-admitted-depot');
    finishedTrace = trace.finish();
    const events = finishedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    const setdown = events.filter(event => event.id === 'crew.shelter.cargo_set_down' && event.actor === carrierId);
    assert.equal(setdown.length, 1); assert.deepEqual(setdown[0].cargo, { alloy: 2 });
    assert.equal(setdown[0].tile, 'tile:surface:8:10'); assert.equal(setdown[0].to.entity, build); assert.match(setdown[0].to.slot, /^sources\./);
    for (const crew of crewIds) assert.ok(events.some(event => event.id === 'crew.shelter.state_changed' && event.actor === crew && event.next?.phase === 'holding'), `${crew} holding has semantic proof`);
    assert.ok(events.some(event => event.id === 'inventory.transferred' && event.to?.entity === 'tile:surface:12:9' && event.to.slot === 'stock' && event.resources.ore === 5));
    const replay = deserialize(JSON.stringify(finishedTrace.initial));
    for (const row of finishedTrace.rows) if (row.kind === 'action.requested') act(replay, row.action.id, row.action.args);
    same(s, replay, 'shared actions replay paid area work, shelter, cancellation and expansion exactly'); reload(s);

    // An ordinary designation edit preserves an already-carried delivery. It
    // does not permit the now-excluded construction work to finish afterward.
    const edited = deserialize(boundaries['carried-construction']), changed = builderCarrier(edited, build), beforeCarry = structuredClone(changed.carry), beforeDelivery = structuredClone(changed.delivery), record = recording(edited);
    ordinaryBranch = edited; ordinaryRecord = record;
    act(edited, 'area.paint', { area: workArea, cells: [{ x: 12, y: 9, z: 0 }], add: false });
    assert.deepEqual(changed.carry, beforeCarry); assert.deepEqual(changed.delivery, beforeDelivery);
    const editedCopy = reload(edited), branchStart = edited.tick;
    for (let n = 0; n < 20 && jobById(edited, build).materials.alloy !== 2; n++) { record.advance(); tick(editedCopy); owners(edited); close(jobAlloy(edited, build), 2, 'edited-area cargo stays owned'); }
    assert.equal(jobById(edited, build).materials.alloy, 2, 'already-carried parcel physically reaches original job');
    assert.equal(changed.carry, null); assert.equal(jobById(edited, build).remaining, jobById(edited, build).work); assert.equal(depot(edited).building, null);
    same(edited, editedCopy, 'ordinary area edit and carried delivery continue exactly after save'); reload(edited);
    branch = { start: branchStart, tick: edited.tick, cap: 20, endpointSHA: hash(serialize(edited)), endpoint: JSON.parse(serialize(edited)), trace: record.finish() };
  } catch (error) {
    failure = { name: error.name, message: error.message, tick: (ordinaryBranch || s).tick, areas: (ordinaryBranch || s).crew.map(c => ({ id: c.id, phase: c.areaPolicy?.phase, reason: c.areaPolicy?.reason })) };
    throw error;
  } finally {
    evidence('crew-areas-native', { setup: { seed: 74219, regionSchema: 2, cap, shelterCap: 24, originalStock: true, defaultCrew: true },
      input: JSON.parse(initial), inputSHA: hash(initial), inputTick: 0, endpoint: JSON.parse(serialize(s)), endpointSHA: hash(serialize(s)), endpointTick: s.tick,
      workArea, shelterArea, build, mine, carrierId, carrierPosition, milestones, boundaries: Object.fromEntries(Object.entries(boundaries).map(([label, raw]) => [label, JSON.parse(raw)])), trace: finishedTrace || trace.partial(),
      branch: branch || ordinaryBranch && { tick: ordinaryBranch.tick, endpoint: JSON.parse(serialize(ordinaryBranch)), trace: ordinaryRecord.partial() }, failure });
  }
});
