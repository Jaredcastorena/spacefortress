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
import { CROPS } from '../src/food-data.js';
import { packagedAirHeat, packagedWaterHeat } from '../src/packaged-water.js';
import { acceptsShipment } from '../src/storage.js';
import { DEFAULT_DEPOT_FOOD_FILTER, foodLotAllowed } from '../src/food-filter-rules.js';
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
  const directory = process.env.SPACEFORTRESS_FOOD_FILTER_EVIDENCE;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'depot-food-filter-native.json'), `${JSON.stringify(value)}\n`);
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
    rows.push(...chunk.slice(1, -1).filter(row => row.action || row.event));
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
const location = (x, y) => ({ site: 'surface', x, y, z: 0 });
const original = s => at(s.sites.surface, 8, 10), destination = s => at(s.sites.surface, 12, 9), galley = s => at(s.sites.surface, 11, 10), bridge = s => at(s.sites.surface, 11, 9);
const rule = preparation => ({ ...DEFAULT_DEPOT_FOOD_FILTER, preparation });
const configure = (s, x, y, preparation) => act(s, 'depot.food_filter', { ...location(x, y), filter: rule(preparation) });
const portions = (inventory, id) => foodLots(inventory).filter(lot => lot.meal?.id === id);
const amount = (inventory, id) => portions(inventory, id).reduce((n, lot) => n + lot.amount, 0);
const carrying = (s, id) => s.crew.find(c => amount(c.carry, id) > 0);
function reload(s) { const copy = deserialize(serialize(s)); same(s, copy, 'exact saved food custody'); return copy; }
function replay(trace, s) { const copy = deserialize(JSON.stringify(trace.initial)); for (const action of trace.actions) act(copy, action.id, action.args); same(s, copy, 'exact shared action replay'); }
function invariants(s, meal, initialFood, history) {
  const owners = itemOwners(s), ids = [];
  assert.equal(new Set(owners.map(owner => owner.inventory)).size, owners.length, 'physical owners do not alias');
  for (const { inventory } of owners) {
    assert.ok(validItemLots(inventory, true)); ids.push(...(inventory._items || []).map(item => item.id));
    for (const [resource, n] of resourceEntries(inventory)) assert.ok(Number.isFinite(n) && n >= 0, `finite ${resource}`);
    close(foodLots(inventory).reduce((n, lot) => n + lot.amount, 0), inventory.food || 0, 'food portions match physical owner');
    assert.ok(Number.isFinite(packagedAirHeat(inventory)) && packagedAirHeat(inventory) >= 0);
    assert.ok(Number.isFinite(packagedWaterHeat(inventory)) && packagedWaterHeat(inventory) >= 0);
  }
  assert.equal(new Set(ids).size, ids.length, 'unique discrete identities in mixed inventories');
  const totals = totalResources(s), completed = galley(s).machine?.completed || 0;
  assert.ok(completed <= 1, 'one paid food batch maximum');
  close(totals.alloy, 36 - (galley(s).building === 'galley' ? 6 : 0) - (destination(s).building === 'stockpile' ? 2 : 0) - (bridge(s).cable ? 1 : 0), 'paid original alloy');
  close(totals.components, 3 - (galley(s).building === 'galley' ? 1 : 0), 'paid original components');
  const farm = at(s.sites.surface, 7, 9);
  assert.equal(farm.machine.recipeId, 'fungalcap', 'unchanged default farm recipe');
  const farmFood = farm.machine.completed * CROPS.fungalcap.output.food;
  assert.ok(totals.food >= 0 && totals.food <= initialFood + farmFood + 1e-8, 'food bounded by initial supplies and paid native farm output');
  if (meal) {
    const lots = owners.flatMap(owner => portions(owner.inventory, meal.id));
    close(lots.reduce((n, lot) => n + lot.amount, 0), 2, 'entire actual prepared batch has physical custody');
    for (const lot of lots) assert.deepEqual(lot.meal, meal, 'batch provenance and ingredient composition unchanged');
    const oldest = Math.max(...lots.map(lot => lot.age)), youngest = Math.min(...lots.map(lot => lot.age));
    if (history.age !== undefined) { assert.ok(youngest >= history.age, 'hauling never resets freshness'); assert.ok(oldest <= history.age + 4 * (s.tick - history.tick) + 1e-8, 'aging obeys maximum native temperature rate'); }
    history.age = oldest; history.tick = s.tick;
  }
  return { tick: s.tick, alloy: totals.alloy, components: totals.components, food: totals.food, completed, age: history.age };
}

test('paid native cooking sorts actual meal portions and a carrying edit reroutes their provenance', () => {
  const resume = process.env.SPACEFORTRESS_FOOD_FILTER_RESUME ? JSON.parse(readFileSync(process.env.SPACEFORTRESS_FOOD_FILTER_RESUME)) : null;
  const sourceBefore = sourceHash(), s = resume ? deserialize(JSON.stringify(resume.endpoint)) : createGame(74219, { regionSchema: 2 }), initial = resume ? JSON.stringify(resume.input) : serialize(s), initialFood = totalResources(resume?.input || s).food;
  const off = reload(s), trace = recording(s), cap = 160, boundaries = resume ? Object.fromEntries(Object.entries(resume.boundaries).map(([key, value]) => [key, JSON.stringify(value)])) : {}, milestones = resume?.milestones || [], ledger = resume?.ledger || [], history = {};
  let saved, meal, actor, completedTrace, branch, branchState, branchTrace, failure, configuredGalley = !!resume, configuredDepot = !!resume;
  const remember = label => { if (boundaries[label]) return; boundaries[label] = serialize(s); milestones.push({ label, tick: s.tick, sha256: hash(boundaries[label]) }); saved = reload(s); };
  const both = (id, args) => { act(s, id, args); act(off, id, args); if (saved) act(saved, id, args); };
  const advance = () => {
    trace.advance(); tick(off); if (saved) tick(saved); same(s, off, 'recording off parity'); if (saved) same(s, saved, 'boundary saved continuation');
    const lot = itemOwners(s).flatMap(owner => foodLots(owner.inventory)).find(lot => lot.meal);
    if (lot && !meal) { meal = structuredClone(lot.meal); assert.equal(meal.recipeId, 'basic_ration'); assert.equal(Object.values(meal.ingredients).reduce((n, v) => n + v, 0), 2); remember('cooked'); }
    ledger.push(invariants(s, meal, initialFood, history));
    if (quantity(galley(s).machine?.batch)) remember('committed-batch');
    if (galley(s).building === 'galley' && !configuredGalley) { both('production.recipe', { ...location(11, 10), recipe: 'basic_ration' }); both('production.order', { ...location(11, 10), mode: 'batches', limit: 1 }); configuredGalley = true; remember('galley-built'); }
    if (destination(s).building === 'stockpile' && !configuredDepot) { both('depot.food_filter', { ...location(12, 9), filter: rule('prepared') }); configuredDepot = true; remember('depot-built'); }
  };
  const until = (predicate, label) => { while (s.tick < cap && !predicate()) advance(); assert.ok(predicate(), `${label} missing at ${s.tick}/${cap}`); };
  try {
    assert.equal(s.crew.length, 7); ledger.push(invariants(s, null, initialFood, history));
    if (!resume) {
    both('depot.food_filter', { ...location(8, 10), filter: rule('raw') });
    both('job.order', { ...location(11, 10), kind: 'build', building: 'galley' }); both('job.order', { ...location(12, 9), kind: 'build', building: 'stockpile' });
    until(() => configuredGalley && configuredDepot, 'paid configured buildings');
    assert.equal(galley(s).powered, false); assert.equal(quantity(galley(s).machine.batch), 0, 'no unpaid production');
    both('job.order', { ...location(11, 9), kind: 'build', building: 'cable' });
    until(() => !!bridge(s).cable, 'paid power bridge'); remember('paid-wiring');
    } else { assert.equal(s.tick, 28, 'resume exact preserved first stop'); assert.equal(resume.sourceBefore, sourceBefore, 'no runtime repair or alternate colony'); saved = reload(s); }
    until(() => meal && !!carrying(s, meal.id), 'native prepared-food carry');
    const carrier = carrying(s, meal.id); actor = carrier.id;
    close(amount(carrier.carry, meal.id), 2, 'same full actual batch'); assert.deepEqual(carrier.delivery, { kind: 'stock', target: { x: 12, y: 9, z: 0 } });
    assert.equal(original(s).storage.priority, 3); assert.equal(destination(s).storage.priority, 3);
    assert.equal(acceptsShipment(s, 'surface', original(s), carrier.carry, carrier), false); assert.equal(acceptsShipment(s, 'surface', destination(s), carrier.carry, carrier), true);
    assert.ok(foodLots(carrier.carry).every(lot => foodLotAllowed(lot, destination(s).storage.foodFilter)));
    remember('native-meal-carry');
    until(() => amount(destination(s).stock, meal.id) === 2, 'matching prepared depot delivery'); remember('matching-depot-delivery');
    close(amount(original(s).stock, meal.id), 0, 'raw depot rejected cooked meal'); close(totalResources(s).alloy, 27, 'nine original alloy paid'); close(totalResources(s).components, 2, 'one original component paid');
    assert.ok(boundaries['committed-batch']); completedTrace = trace.finish();
    if (resume) {
      const last = resume.trace.currentWindow.trim().split('\n').map(JSON.parse).slice(1, -1).filter(row => row.action || row.event);
      const rows = [...resume.trace.rows, ...last, ...completedTrace.rows], actions = rows.filter(row => row.kind === 'action.requested').map(row => row.action);
      completedTrace = { initial: resume.input, rows, windows: [...resume.trace.windows, ...completedTrace.windows], actions, actionSHA: hash(JSON.stringify(actions)) };
    }
    replay(completedTrace, s); reload(s);
    const events = completedTrace.rows.flatMap(row => row.event ? [row.event] : []);
    assert.equal(events.filter(e => e.id === 'meal.prepared' && e.batch === meal.id).length, 1);
    branchState = deserialize(boundaries['native-meal-carry']); branchTrace = recording(branchState);
    const branchOff = reload(branchState), p = branchState.crew.find(c => c.id === actor), start = branchState.tick, branchHistory = {}, branchLedger = [];
    const before = { position: positionOf(p), carry: structuredClone(p.carry), delivery: structuredClone(p.delivery), totals: totalResources(branchState) };
    configure(branchState, 8, 10, 'prepared'); configure(branchOff, 8, 10, 'prepared'); configure(branchState, 12, 9, 'raw'); configure(branchOff, 12, 9, 'raw');
    assert.deepEqual(positionOf(p), before.position); assert.deepEqual(p.carry, before.carry); assert.deepEqual(p.delivery, before.delivery); assert.deepEqual(totalResources(branchState), before.totals);
    const branchSaved = reload(branchState); invariants(branchState, meal, initialFood, branchHistory);
    while (branchState.tick - start < 30 && amount(original(branchState).stock, meal.id) !== 2) { branchTrace.advance(); tick(branchOff); tick(branchSaved); same(branchState, branchOff, 'branch recording off parity'); same(branchState, branchSaved, 'carrying edit save continuation'); branchLedger.push(invariants(branchState, meal, initialFood, branchHistory)); }
    close(amount(original(branchState).stock, meal.id), 2, 'same meal rerouted within30ticks'); close(amount(destination(branchState).stock, meal.id), 0, 'new raw policy rejects meal');
    const finished = branchTrace.finish(); replay(finished, branchState); reload(branchState);
    branch = { start, tick: branchState.tick, cap: 30, ledger: branchLedger, endpointSHA: hash(serialize(branchState)), endpoint: JSON.parse(serialize(branchState)), trace: finished };
    assert.equal(sourceHash(), sourceBefore, 'runtime source stable during native evidence');
  } catch (error) { failure = { name: error.name, message: error.message, tick: (branchState || s).tick }; throw error; }
  finally { evidence({ setup: { seed: 74219, regionSchema: 2, cap, originalStock: true, defaultCrew: true }, sourceBefore, sourceAfter: sourceHash(), testSHA: hash(readFileSync(fileURLToPath(import.meta.url))), input: JSON.parse(initial), inputSHA: hash(initial), inputTick: 0, endpoint: JSON.parse(serialize(s)), endpointSHA: hash(serialize(s)), endpointTick: s.tick, meal, actor, ledger, milestones, boundaries: Object.fromEntries(Object.entries(boundaries).map(([label, raw]) => [label, JSON.parse(raw)])), trace: completedTrace || trace.partial(), branch: branch || branchState && { tick: branchState.tick, endpoint: JSON.parse(serialize(branchState)), trace: branchTrace.partial() }, failure }); }
});
