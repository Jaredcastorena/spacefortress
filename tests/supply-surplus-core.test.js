import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, loadFreight, unloadFreight, launch, recall } from '../src/simulation.js';
import { configureSupplyPolicy, updateSupplyPolicies, supplyPolicyEvent, supplyPolicyStatus } from '../src/supply-policies.js';
import { supplyPolicyPreview, reachableSupplyCounts, inboundSupplyCounts } from '../src/supply-stock.js';
import { startSupplyRun, updateSupplyRun, supplyRunStatus, cancelSupplyRun, interruptSupplyRun } from '../src/supply-runs.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { add, extract, quantity, totalResources, initializeStorage, syncResources } from '../src/inventory.js';
import { setPileHold } from '../src/storage.js';
import { createConstructionPlan } from '../src/construction-plans.js';
import { initializeProduction } from '../src/production.js';
import { setProductionLinks } from '../src/production-links.js';
import { finishToolBatch } from '../src/tools.js';
import { TOOL_RECIPES } from '../src/tool-data.js';
import { horizontalNeighbors, positionOf, tileAt } from '../src/spatial.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const crewIds = ['crew-2', 'crew-4'], ops = { loadFreight, unloadFreight, launch, recall };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
const move = (from, to, items) => { const parcel = extract(from, items); assert.ok(parcel, `finite fixture source ${JSON.stringify(items)}`); add(to, parcel); };
const sharedStart = (s, site, ids, items, returns, reserve) => startSupplyRun(s, site, ids, items, ops, returns, reserve);
const update = s => updateSupplyPolicies(s, { startSupplyRun: sharedStart });

// Finite accounting and controller boundaries, not an ordinary remote colony
// journey. Remote stock is moved once from original home stores; native freight
// reservation is real. No fixture grants goods or runs simulation ticks.
function fixture(items = { alloy: 8 }) {
  const s = createGame(74219), home = at(s.sites.surface, 8, 10), dock = s.sites.wreck.tiles.find(tile => tile.building === 'dock');
  if (quantity(items)) move(home.stock, dock.imports, items);
  syncResources(s); return { s, home, dock, site: s.sites.wreck };
}
function configure(f, targets = {}, returnPlan = { targets: { alloy: 36 }, reserve: { alloy: 3 } }, includeConstruction = false, homeReserve = {}) {
  const result = configureSupplyPolicy(f.s, 'wreck', crewIds, targets, homeReserve, 10, true, includeConstruction, returnPlan);
  assert.equal(result.ok, true, result.message); return f.s.supplyPolicies.orders.find(order => order.id === result.policy);
}
function remote(reserve = { alloy: 2 }, items = { alloy: 1 }) {
  const s = currentOutpost(); s.tick = 10;
  s.supplyRun = { id: `supply-${s.nextId++}`, site: 'wreck', crewIds: [...s.mission.crew], items: {}, phase: 'loading_return',
    createdAt: 0, updatedAt: 2, jobId: null, loadedAt: null, deliveredAt: null, returnedAt: null, reason: null,
    pickupTrip: { arrivedAt: 2 }, returnFreight: { items: { ...items }, loadedAt: null, deliveredAt: null }, returnReserve: { ...reserve } };
  return s;
}
function stockJob(id, site, kind, sources, materials) {
  const x = site === 'surface' ? 16 : 4;
  return { id, site, x, y: 11, z: 0, kind, cost: { alloy: 99 }, sources: sources.map(items => ({ x, y: 11, z: 0, kind: kind === 'loadCargo' ? 'imports' : 'freight', items })), materials };
}

const malformedPlans = [
  ['null', null], ['empty', {}], ['missing reserve', { targets: { alloy: 1 } }],
  ['empty targets', { targets: {}, reserve: {} }], ['zero target', { targets: { alloy: 0 }, reserve: {} }],
  ['unknown target', { targets: { unknown: 1 }, reserve: {} }], ['negative reserve', { targets: { alloy: 1 }, reserve: { alloy: -1 } }],
  ['fractional item', { targets: { tools: .5 }, reserve: {} }], ['fractional reserve', { targets: { tools: 1 }, reserve: { tools: .5 } }],
  ['nonfinite', { targets: { alloy: Infinity }, reserve: {} }], ['extra field', { targets: { alloy: 1 }, reserve: {}, extra: true }],
  ['accessor', Object.defineProperty({ reserve: {} }, 'targets', { enumerable: true, get() { throw Error('must not execute'); } })],
];
for (const [label, plan] of malformedPlans) test(`return policy rejects ${label} atomically`, () => {
  const f = fixture(), before = digest(f.s);
  const result = configureSupplyPolicy(f.s, 'wreck', crewIds, {}, {}, 10, true, false, plan);
  assert.equal(result.ok, false); assert.equal(digest(f.s), before);
});

test('return policy settings detach and omitted settings restore the legacy record and preview', () => {
  const f = fixture(), plan = { targets: { alloy: 36 }, reserve: { alloy: 3 } }, p = configure(f, { water: 1 }, plan);
  plan.targets.alloy = 99; plan.reserve.alloy = 99;
  assert.deepEqual(p.returnPlan, { targets: { alloy: 36 }, reserve: { alloy: 3 } });
  const before = digest(f.s), status = supplyPolicyStatus(f.s)[0];
  status.returnPlan.reserve.alloy = 0; status.preview.returns.reserve.alloy = 0;
  assert.equal(digest(f.s), before);
  assert.equal(configureSupplyPolicy(f.s, 'wreck', crewIds, { water: 1 }, {}, 10, true).ok, true);
  assert.equal(Object.hasOwn(p, 'returnPlan'), false); assert.equal(Object.hasOwn(supplyPolicyPreview(f.s, p), 'returns'), false);
  const snapshot = digest(f.s);
  assert.equal(configureSupplyPolicy(f.s, 'wreck', crewIds, {}, {}, 10, true).ok, false); assert.equal(digest(f.s), snapshot);
});

test('effective return floor overlaps remote targets rather than adding both reserves', () => {
  const f = fixture(), p = configure(f, { alloy: 6 }, { targets: { alloy: 36 }, reserve: { alloy: 5 } });
  const before = digest(f.s), preview = supplyPolicyPreview(f.s, p), r = preview.returns;
  assert.equal(r.remoteReachable.alloy, 8); assert.equal(r.homeAvailable.alloy, 28); assert.equal(r.homeEffective.alloy, 28);
  assert.equal(r.reserve.alloy, 6); assert.equal(r.exportable.alloy, 2); assert.equal(r.deficit.alloy, 8);
  assert.deepEqual(preview.manifest, {}); assert.deepEqual(r.manifest, { alloy: 2 }); assert.equal(preview.blocked, null);
  assert.equal(digest(f.s), before); r.remoteReachable.alloy = 0; assert.equal(reachableSupplyCounts(f.s, 'wreck').alloy, 8);
});

test('pending construction enters the frozen return floor while promised output cannot fund pickup', () => {
  const f = fixture(), tile = at(f.site, 12, 13);
  Object.assign(tile, { terrain: 'ground', building: null, drop: null });
  for (const key of ['deposit', 'fire', 'verticalLink', 'machine']) delete tile[key];
  assert.equal(createConstructionPlan(f.s, 'wreck', tile.x, tile.y, 'floor', 0).ok, true);
  const p = configure(f, { alloy: 2 }, { targets: { alloy: 36 }, reserve: { alloy: 1 } }, true), preview = supplyPolicyPreview(f.s, p);
  assert.ok(preview.construction.demand.alloy > 0);
  assert.equal(preview.returns.reserve.alloy, 2 + preview.construction.demand.alloy);
  assert.equal(preview.returns.exportable.alloy, 8 - preview.returns.reserve.alloy);
  const machine = at(f.site, 6, 10); Object.assign(machine, { terrain: 'floor', building: 'fabricator', hp: 100, powered: true });
  initializeStorage(machine); initializeProduction(f.s);
  move(f.home.stock, machine.machine.input, { alloy: 3 }); move(f.home.stock, machine.machine.batch, { alloy: 3 });
  const future = configure(f, {}, { targets: { components: 5 }, reserve: {} }, true);
  const unavailable = supplyPolicyPreview(f.s, future);
  assert.equal(unavailable.returns.remoteReachable.components, 0); assert.equal(unavailable.returns.exportable.components, 0);
  assert.deepEqual(unavailable.returns.manifest, {});
  assert.equal(unavailable.productionCoverage.components, 1);

  // A promise cannot travel. Only unrestricted finished output can be loaded.
  move(f.home.stock, machine.machine.output, { components: 1 });
  const ready = supplyPolicyPreview(f.s, future);
  assert.equal(ready.returns.remoteReachable.components, 1);
  assert.equal(ready.returns.exportable.components, 1);
  assert.deepEqual(ready.returns.manifest, { components: 1 });
  assert.equal(setProductionLinks(f.s, 'wreck', machine.x, machine.y, null, []).ok, true);
  const held = supplyPolicyPreview(f.s, future);
  assert.equal(held.returns.remoteReachable.components, 0);
  assert.equal(held.returns.exportable.components, 0);
  assert.deepEqual(held.returns.manifest, {});
});

test('reachable surplus excludes held or claimed stock and blocked source routes', () => {
  const f = fixture(), pile = at(f.site, 8, 10); pile.building = null; pile.drop = {};
  move(f.dock.imports, pile.drop, { alloy: 8 });
  const p = configure(f);
  setPileHold(f.s, 'wreck', pile.x, pile.y, 'alloy', true);
  assert.equal(supplyPolicyPreview(f.s, p).returns.remoteReachable.alloy, 0);
  setPileHold(f.s, 'wreck', pile.x, pile.y, 'alloy', false);
  const c = f.s.crew[0]; Object.assign(c, { site: 'wreck', carry: null, intent: { type: 'haul', source: 'drop', target: positionOf(pile), items: { alloy: 6 }, destination: { kind: 'stock', target: { x: 7, y: 10, z: 0 } } } });
  assert.equal(supplyPolicyPreview(f.s, p).returns.remoteReachable.alloy, 2);
  c.intent = null;
  for (const point of horizontalNeighbors(positionOf(pile))) { const t = tileAt(f.site, point); t.building = 'wall'; t.hp = 100; }
  assert.equal(reachableSupplyCounts(f.s, 'wreck').alloy, 0);
  const preview = supplyPolicyPreview(f.s, p); assert.deepEqual(preview.returns.manifest, {}); assert.notEqual(preview.blocked, 'target_met');
});

test('home demand counts only physical stock-bound carry and excludes planned intents and future output', () => {
  const f = fixture(), p = configure(f), c = f.s.crew[0], other = f.s.crew[1];
  c.carry = extract(f.home.stock, { alloy: 2 }); assert.ok(c.carry); c.delivery = { kind: 'stock', target: positionOf(f.home) }; c.intent = null;
  other.intent = { type: 'haul', source: 'drop', target: { x: 0, y: 0, z: 0 }, items: { alloy: 99 }, destination: { kind: 'stock', target: positionOf(f.home) } };
  const preview = supplyPolicyPreview(f.s, p).returns;
  assert.equal(preview.homeAvailable.alloy, 26); assert.equal(preview.homeStockTransit.alloy, 2); assert.equal(preview.homeEffective.alloy, 28);
  assert.equal(preview.deficit.alloy, 8);
});

test('inbound home accounting follows actual return parcels and avoids double-counting home unload work', () => {
  const f = fixture({}), s = f.s;
  const source = extract(f.home.stock, { alloy: 3 }), staged = extract(f.home.stock, { alloy: 2 }), carried = extract(f.home.stock, { alloy: 1 });
  const job = stockJob('job-boundary', 'wreck', 'loadCargo', [source], staged); s.jobs.push(job);
  Object.assign(s.crew[0], { site: 'wreck', carry: carried, delivery: { kind: 'job', job: job.id } });
  s.supplyRun = { site: 'wreck', phase: 'loading_return', jobId: job.id, returnFreight: { items: { alloy: 99 }, loadedAt: null, deliveredAt: null } };
  assert.equal(inboundSupplyCounts(s, 'surface').alloy, 6);
  s.supplyRun.phase = 'cancelled'; assert.equal(inboundSupplyCounts(s, 'surface').alloy, 0);
  s.supplyRun.phase = 'loading_return'; s.supplyRun.jobId = null; assert.equal(inboundSupplyCounts(s, 'surface').alloy, 0);
  s.jobs = []; add(s.shuttle.freight, source); add(s.shuttle.freight, staged); add(s.shuttle.freight, carried); s.crew[0].carry = null; s.crew[0].delivery = null;
  s.supplyRun.phase = 'returning'; s.supplyRun.returnFreight.items = { alloy: 4 }; s.supplyRun.returnFreight.loadedAt = 2;
  assert.equal(inboundSupplyCounts(s, 'surface').alloy, 4, 'only the owned manifest is committed home');
  const unloading = stockJob('job-home', 'surface', 'unloadCargo', [extract(s.shuttle.freight, { alloy: 2 })], extract(s.shuttle.freight, { alloy: 2 }));
  s.jobs.push(unloading); s.supplyRun.phase = 'unloading_home'; s.supplyRun.jobId = unloading.id;
  assert.equal(inboundSupplyCounts(s, 'surface').alloy, 4);
  s.supplyRun.phase = 'interrupted'; assert.equal(inboundSupplyCounts(s, 'surface').alloy, 4, 'native home unloading survives controller interruption');
});

test('return and outward manifests independently use the actual leftover hold capacity', () => {
  const f = fixture(); move(f.home.stock, f.s.shuttle.freight, { water: 14 });
  const p = configure(f, { food: 4 }, { targets: { alloy: 36 }, reserve: {} }), preview = supplyPolicyPreview(f.s, p);
  assert.equal(preview.free, 4); assert.equal(preview.returns.free, 4);
  assert.deepEqual(preview.manifest, { food: 4 }); assert.deepEqual(preview.returns.manifest, { alloy: 4 });
  assert.ok(quantity(preview.manifest) + quantity(preview.returns.manifest) > preview.free);
  assert.equal(preview.blocked, null);
});

test('return packing preserves whole manufactured items at fractional free capacity', () => {
  const f = fixture({}), recipe = TOOL_RECIPES.alloy_pick;
  for (let i = 0; i < 2; i++) { const paid = extract(f.home.stock, recipe.input); assert.ok(paid); add(f.dock.imports, finishToolBatch(f.s, f.s.crew[0], recipe, paid)); }
  move(f.home.stock, f.s.shuttle.freight, { water: 17.5 });
  const p = configure(f, {}, { targets: { tools: 2 }, reserve: {} });
  let preview = supplyPolicyPreview(f.s, p); assert.equal(preview.returns.free, .5); assert.deepEqual(preview.returns.manifest, {}); assert.equal(preview.blocked, 'freight_capacity');
  move(f.s.shuttle.freight, f.home.stock, { water: 1 });
  preview = supplyPolicyPreview(f.s, p); assert.deepEqual(preview.returns.manifest, { tools: 1 });
});

test('target_met requires both directions satisfied and pickup still requires full departure service', () => {
  const f = fixture(), p = configure(f, { alloy: 8 }, { targets: { alloy: 28 }, reserve: {} });
  assert.equal(supplyPolicyPreview(f.s, p).blocked, 'target_met');
  p.returnPlan.targets.alloy = 36; assert.notEqual(supplyPolicyPreview(f.s, p).blocked, 'target_met');
  p.targets = {}; p.returnPlan.reserve = {};
  move(f.home.stock, f.dock.imports, { air: f.home.stock.air });
  const blocked = supplyPolicyPreview(f.s, p); assert.ok(quantity(blocked.returns.manifest)); assert.equal(blocked.blocked, 'departure_supplies');
});

test('scheduler chooses pickup or two-way runs and freezes the selected floor across later policy edits', () => {
  for (const targets of [{}, { water: 2 }]) {
    const f = fixture(), p = configure(f, targets); startRecording(f.s); update(f.s);
    const run = f.s.supplyRun; assert.equal(p.runId, run.id); assert.deepEqual(run.returnFreight.items, { alloy: 5 }); assert.equal(run.returnReserve.alloy, 3);
    assert.equal(Object.hasOwn(run, 'pickupTrip'), !Object.keys(targets).length); assert.deepEqual(run.items, targets);
    const snapshot = structuredClone(run), jobs = digest(f.s.jobs), resources = totalResources(f.s);
    configure(f, { food: 1 }, { targets: { alloy: 99 }, reserve: { alloy: 20 } });
    assert.deepEqual(f.s.supplyRun, snapshot); assert.equal(digest(f.s.jobs), jobs); assert.deepEqual(totalResources(f.s), resources);
    const before = digest(f.s); updateSupplyPolicies(f.s, { startSupplyRun: () => assert.fail('shared shuttle is already busy') }); assert.equal(digest(f.s), before);
    const checked = events(f.s).find(event => event.id === 'supply.policy.checked'); assert.deepEqual(checked.returns.manifest, { alloy: 5 });
  }
});

test('legacy and already-satisfied return policies keep the original four-argument outward dispatch', () => {
  for (const returnPlan of [undefined, { targets: { alloy: 1 }, reserve: {} }]) {
    const f = fixture();
    assert.equal(configureSupplyPolicy(f.s, 'wreck', crewIds, { water: 2 }, {}, 10, true, false, returnPlan).ok, true);
    const p = f.s.supplyPolicies.orders[0], preview = supplyPolicyPreview(f.s, p); let args;
    if (returnPlan === undefined) assert.deepEqual(Object.keys(preview).sort(), ['targets', 'productionCoverage', 'construction', 'localAvailable', 'localStockTransit', 'inboundFreight', 'effectiveStock', 'homeReachable', 'serviceGap', 'exportable', 'deficit', 'manifest', 'free', 'blocked', 'message'].sort());
    updateSupplyPolicies(f.s, { startSupplyRun: (...call) => { args = call; return sharedStart(...call); } });
    assert.equal(args.length, 4); assert.equal(p.runId, f.s.supplyRun.id); assert.deepEqual(f.s.supplyRun.items, { water: 2 });
    for (const key of ['returnFreight', 'pickupTrip', 'returnReserve']) assert.equal(Object.hasOwn(f.s.supplyRun, key), false);
  }
});

for (const [label, reserve] of [
  ['null', null], ['array', []], ['negative', { alloy: -1 }], ['unknown', { unknown: 1 }], ['fractional item', { tools: .5 }],
  ['nonfinite', { alloy: Infinity }], ['hidden', Object.defineProperty({}, 'alloy', { value: 1 })],
  ['getter', Object.defineProperty({}, 'alloy', { enumerable: true, get() { throw Error('must not execute'); } })],
]) test(`one-shot return reserve rejects ${label} before outward reservation`, () => {
  const f = fixture(), before = digest(f.s);
  assert.equal(startSupplyRun(f.s, 'wreck', crewIds, { water: 1 }, ops, { alloy: 1 }, reserve).ok, false);
  assert.equal(digest(f.s), before);
});

test('return reserve requires return intent and accepted counts detach from caller storage', () => {
  const f = fixture(), before = digest(f.s);
  assert.equal(startSupplyRun(f.s, 'wreck', crewIds, { water: 1 }, ops, undefined, {}).ok, false); assert.equal(digest(f.s), before);
  const reserve = { alloy: 3 }; assert.equal(startSupplyRun(f.s, 'wreck', crewIds, {}, ops, { alloy: 1 }, reserve).ok, true);
  reserve.alloy = 99; assert.equal(f.s.supplyRun.returnReserve.alloy, 3);
  const status = supplyRunStatus(f.s); status.returnReserve.alloy = 0; assert.equal(f.s.supplyRun.returnReserve.alloy, 3);
});

test('arrival-time reserve guard waits atomically and does not cancel already reserved native custody', () => {
  const s = remote(), pile = at(s.sites.wreck, 8, 10), before = digest(s);
  assert.equal(supplyRunStatus(s).blocked, 'return_reserve'); updateSupplyRun(s, ops); assert.equal(digest(s), before);
  assert.equal(s.supplyRun.jobId, null); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
  move(at(s.sites.surface, 8, 10).stock, pile.drop, { alloy: 1 }); updateSupplyRun(s, ops);
  const job = s.jobs.find(job => job.id === s.supplyRun.jobId); assert.equal(job.kind, 'loadCargo'); assert.equal(job.site, 'wreck');
  assert.equal(pile.drop.alloy, 2); const total = totalResources(s), store = at(s.sites.wreck, 6, 10);
  store.machine = { input: {}, batch: {}, output: {} }; move(pile.drop, store.machine.input, { alloy: 2 });
  updateSupplyRun(s, ops); assert.equal(s.supplyRun.phase, 'loading_return'); assert.ok(s.jobs.includes(job));
  assert.notEqual(supplyRunStatus(s).blocked, 'return_reserve'); assert.deepEqual(totalResources(s), total);
});

test('reserve guard protects the requested resource only and keeps native safety recall available', () => {
  const s = remote({ alloy: 1, water: 100 }); updateSupplyRun(s, ops);
  assert.ok(s.supplyRun.jobId); assert.equal(s.supplyRun.phase, 'loading_return');
  assert.equal(recall(s, 'safety_margin').ok, true); assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'safety_recall');
  const blocked = remote(); assert.equal(recall(blocked).ok, true); assert.equal(blocked.supplyRun.phase, 'interrupted'); assert.equal(blocked.supplyRun.returnFreight.loadedAt, null);
});

test('policy pickup completion waits for home unloading and records separate ordered return proofs once', () => {
  const f = fixture(), p = configure(f); update(f.s); const run = f.s.supplyRun;
  // Isolate terminal observer semantics. Root owns the ordinary native journey.
  f.s.tick = 4; Object.assign(run, { phase: 'unloading_home', updatedAt: 4, returnedAt: 4 }); run.pickupTrip.arrivedAt = 2; run.returnFreight.loadedAt = 3;
  supplyPolicyEvent(f.s, 'supply.completed', { entity: run.id }); assert.equal(p.completed, 0); assert.equal(p.runId, run.id);
  f.s.tick = 5; run.phase = 'complete'; run.updatedAt = 5; run.returnFreight.deliveredAt = 5;
  supplyPolicyEvent(f.s, 'supply.completed', { entity: run.id });
  assert.equal(p.completed, 1); assert.equal(p.runId, null); assert.equal(p.nextTick, 15); assert.equal(p.lastRun.deliveredAt, null); assert.equal(p.lastRun.returnedAt, 4);
  assert.deepEqual(p.lastRun.returnOutcome, { pickupArrivedAt: 2, loadedAt: 3, deliveredAt: 5 });
  supplyPolicyEvent(f.s, 'supply.completed', { entity: run.id }); assert.equal(p.completed, 1);
});

test('two-way and interrupted pickup histories preserve the proof that actually happened', () => {
  const f = fixture(), p = configure(f, { water: 1 }); update(f.s); const run = f.s.supplyRun;
  f.s.tick = 5; Object.assign(run, { phase: 'complete', updatedAt: 5, deliveredAt: 2, returnedAt: 4 }); Object.assign(run.returnFreight, { loadedAt: 3, deliveredAt: 5 });
  supplyPolicyEvent(f.s, 'supply.completed', { entity: run.id });
  assert.equal(p.lastRun.deliveredAt, 2); assert.deepEqual(p.lastRun.returnOutcome, { pickupArrivedAt: null, loadedAt: 3, deliveredAt: 5 });
  const failed = fixture(), order = configure(failed); update(failed.s); const pickup = failed.s.supplyRun;
  failed.s.tick = 4; Object.assign(pickup, { phase: 'unloading_home', updatedAt: 4, returnedAt: 4 }); pickup.pickupTrip.arrivedAt = 2; pickup.returnFreight.loadedAt = 3;
  interruptSupplyRun(failed.s, 'manual_override');
  assert.equal(order.enabled, false); assert.equal(order.completed, 0); assert.equal(order.lastRun.returnedAt, 4);
  assert.deepEqual(order.lastRun.returnOutcome, { pickupArrivedAt: 2, loadedAt: 3, deliveredAt: null });
});

test('cancelled policy pickups disable future trips without inventing any return proof', () => {
  const f = fixture(), p = configure(f); update(f.s); assert.equal(cancelSupplyRun(f.s).ok, true);
  assert.equal(p.enabled, false); assert.equal(p.completed, 0); assert.equal(p.lastRun.deliveredAt, null);
  assert.deepEqual(p.lastRun.returnOutcome, { pickupArrivedAt: null, loadedAt: null, deliveredAt: null });
  updateSupplyPolicies(f.s, { startSupplyRun: () => assert.fail('cancelled policy must not silently retry') });
});
