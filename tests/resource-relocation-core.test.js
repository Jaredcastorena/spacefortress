import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, cancelJob, order } from '../src/simulation.js';
import { RESOURCE_MOVE_RESOURCES, orderResourceRelocation, resourceRelocationStatus, resourceRelocationSources, completeResourceRelocation } from '../src/resource-relocation.js';
import { fetchMaterials, deliverMaterials, dropCarriedMaterials, materialsReady } from '../src/construction.js';
import { initializeStorage, totalResources, CARRY_CAPACITY, add } from '../src/inventory.js';
import { positionOf, tileAt } from '../src/spatial.js';
import { crewPathToPosition } from '../src/navigation.js';
import { setPileHold, cancelHeldDepotPickup } from '../src/storage.js';
import { pileResourceHeld } from '../src/depot-holds.js';
import { availableInventory } from '../src/inventory-reservations.js';
import { updateFood } from '../src/spoilage.js';
import { FOOD_LIFETIME, foodLots } from '../src/food-lots.js';
import { packagedWaterHeat, packagedIceHeat, packagedAirHeat } from '../src/packaged-water.js';
import { haulSalvage } from '../src/expedition.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { laborFor } from '../src/crew.js';
import { crewJobAreaStatus } from '../src/crew-areas.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic finite ownership boundaries, not a native colony progression run.
function fixture(resource = 'alloy', amount = 3, kind = 'stock') {
  const s = createGame(), site = s.sites.surface, source = at(site, 8, 10), dest = at(site, 10, 11), c = s.crew[0]; s.jobs = [];
  for (const tile of site.tiles) { if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; tile.drop = null; if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} }); }
  for (const member of s.crew) Object.assign(member, { x: 8, y: 10, z: 0, intent: null, carry: null, delivery: null, job: null });
  Object.assign(dest, { terrain: 'floor', building: null, drop: null, fire: null });
  if (kind === 'output') { source.building = resource === 'waste' ? 'sanitary' : resource === 'food' ? 'farm' : 'refinery'; initializeStorage(source); if (resource === 'waste') source.sanitary = { output: { waste: amount } }; else source.machine.output = { [resource]: amount }; }
  else if (kind === 'imports') { source.building = 'dock'; source.imports = { [resource]: amount }; }
  else { source.building = 'stockpile'; initializeStorage(source); source[kind] = { [resource]: amount }; }
  const inventory = kind === 'output' ? resource === 'waste' ? source.sanitary.output : source.machine.output : source[kind];
  return { s, site, source, dest, c, kind, resource, amount, inventory };
}
const request = f => orderResourceRelocation(f.s, 'surface', { ...positionOf(f.source), kind: f.kind }, f.resource, f.amount, f.dest.x, f.dest.y, f.dest.z);
const route = f => (site, from, goals) => crewPathToPosition(f.s, site, from, goals);
function collect(f, job) { Object.assign(f.c, positionOf(f.source)); job.worker = f.c.id; f.c.job = job.id; fetchMaterials(f.s, f.c, job, f.site, route(f)); }
function stage(f, job) { collect(f, job); Object.assign(f.c, positionOf(f.dest)); assert.equal(deliverMaterials(f.s, f.c, f.site, route(f)), true); }
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
const unchanged = (s, fn) => { const before = JSON.stringify(s); assert.equal(fn().ok, false); assert.equal(JSON.stringify(s), before); };

test('bulk relocation reserves each fungible family and public slot without altering totals', () => {
  for (const resource of RESOURCE_MOVE_RESOURCES) for (const kind of ['stock', 'drop', 'imports']) {
    const f = fixture(resource, 2.5, kind), before = totalResources(f.s), job = request(f).job;
    assert.ok(job, `${resource}/${kind}`); assert.equal(job.sources[0].items[resource], 2.5); assert.equal(job.relocationResource, resource);
    assert.deepEqual(totalResources(f.s), before); assert.equal(resourceRelocationStatus(f.s, job).reserved, 2.5); assert.equal(laborFor(job), 'hauling');
  }
  for (const resource of ['food', 'waste', 'alloy']) { const f = fixture(resource, 2.5, 'output'); const before = totalResources(f.s); assert.equal(request(f).ok, true); assert.deepEqual(totalResources(f.s), before); }
});
test('bulk source claims, holds, invalid amounts and private slots reject atomically', () => {
  for (const kind of ['stock', 'drop']) {
    const f = fixture('alloy', 3, kind); if (kind === 'stock') f.source.storage.withdrawalHolds = ['alloy']; else setPileHold(f.s, 'surface', 8, 10, 'alloy', true);
    unchanged(f.s, () => request(f));
  }
  const f = fixture();
  f.c.intent = { type: 'haul', source: 'stock', target: positionOf(f.source), items: { alloy: 1 }, destination: { kind: 'stock', target: positionOf(f.dest) } };
  unchanged(f.s, () => request(f)); f.c.intent = null;
  for (const amount of [0, -1, NaN, Infinity, 4]) unchanged(f.s, () => orderResourceRelocation(f.s, 'surface', { ...positionOf(f.source), kind: 'stock' }, 'alloy', amount, 10, 11));
  for (const kind of ['input', 'batch', 'freight', 'carry']) unchanged(f.s, () => orderResourceRelocation(f.s, 'surface', { ...positionOf(f.source), kind }, 'alloy', 1, 10, 11));
  for (const resource of ['tools', 'keepsakes']) unchanged(f.s, () => orderResourceRelocation(f.s, 'surface', { ...positionOf(f.source), kind: 'stock' }, resource, 1, 10, 11));
});
test('bulk food reservation preserves oldest-safe selective pickup claims and real meal lots', () => {
  const f = fixture('food', 2); f.inventory.food = 4; f.inventory._food = [{ kind: 'siltgrain', age: 40, amount: 2 }, { kind: 'fungalcap', age: 20, amount: 2 }];
  f.c.intent = { type: 'haul', source: 'stock', target: positionOf(f.source), items: { food: 2 }, foodKinds: { siltgrain: 2 }, destination: { kind: 'input', target: positionOf(f.dest) } };
  unchanged(f.s, () => request(f));
  f.c.intent = null; const job = request(f).job; assert.deepEqual(foodLots(job.sources[0].items), [{ kind: 'siltgrain', age: 40, amount: 2 }]); assert.equal(f.inventory.food, 2);
});
test('bulk multi-load delivery uses exact cell, preserves thermal packets and holds arrival', () => {
  for (const [resource, field, heat] of [['water', '_waterHeat', packagedWaterHeat], ['ice', '_iceHeat', packagedIceHeat], ['air', '_airHeat', packagedAirHeat]]) {
    const f = fixture(resource, CARRY_CAPACITY * 2 + .5), value = heat(f.inventory) * .8; f.inventory[field] = value;
    const totals = totalResources(f.s), job = request(f).job; let trips = 0;
    while (resourceRelocationStatus(f.s, job).reserved > 0) { stage(f, job); trips++; }
    assert.equal(trips, 3); assert.equal(materialsReady(job), true); assert.ok(Math.abs(heat(job.materials) - value) < 1e-8);
    f.c.x--; assert.equal(completeResourceRelocation(f.s, f.c, job).ok, false); Object.assign(f.c, positionOf(f.dest));
    assert.equal(completeResourceRelocation(f.s, f.c, job).ok, true); assert.equal(pileResourceHeld(f.dest, resource), true);
    assert.equal(availableInventory(f.s, 'surface', positionOf(f.dest), 'drop', resource), 0); assert.ok(Math.abs(heat(f.dest.drop) - value) < 1e-8); assert.deepEqual(totalResources(f.s), totals);
  }
});
test('blocked bulk delivery retains carrier until the selected destination is clear', () => {
  const f = fixture(), job = request(f).job; collect(f, job); f.dest.building = 'wall';
  assert.equal(deliverMaterials(f.s, f.c, f.site, route(f)), true); assert.equal(f.c.carry.alloy, 3); assert.equal(resourceRelocationStatus(f.s, job).destinationValid, false);
  f.dest.building = null; Object.assign(f.c, positionOf(f.dest)); deliverMaterials(f.s, f.c, f.site, route(f)); assert.equal(job.materials.alloy, 3);
});
test('bulk cancellation and interruptions retain reserved, staged and carried ownership without a hold', () => {
  for (const phase of ['reserved', 'carried', 'staged', 'interrupted']) {
    const f = fixture(), totals = totalResources(f.s), job = request(f).job;
    if (phase === 'carried' || phase === 'interrupted') collect(f, job); if (phase === 'staged') stage(f, job);
    if (phase === 'interrupted') { f.c.x = 9; dropCarriedMaterials(f.s, f.c); assert.equal(job.sources.at(-1).x, 9); }
    cancelJob(f.s, job.id); assert.deepEqual(totalResources(f.s), totals); assert.equal(pileResourceHeld(f.dest, 'alloy'), false);
    if (phase === 'carried') { assert.equal(f.c.carry.alloy, 3); assert.equal(f.c.delivery, null); }
    if (phase === 'interrupted') assert.equal(at(f.site, 9, 10).drop.alloy, 3);
    if (phase === 'staged') assert.equal(f.dest.drop.alloy, 3);
  }
});
test('bulk output refunds require compatible intact capacity including sanitary tanks', () => {
  for (const resource of ['alloy', 'waste']) for (const change of ['none', 'full', 'broken', 'replaced']) {
    const f = fixture(resource, 2, 'output'), job = request(f).job;
    if (change === 'full') f.inventory[resource] = 12; if (change === 'broken') f.source.hp = 0; if (change === 'replaced') f.source.building = 'wall';
    cancelJob(f.s, job.id);
    if (change === 'none') assert.equal(f.inventory[resource], 2); else assert.equal((change === 'replaced' ? f.dest : f.source).drop[resource], 2);
  }
});
test('partial bulk food loss at every owner moves survivors without replacement and reports waste', () => {
  for (const phase of ['reserved', 'carried', 'staged']) {
    const f = fixture('food', 4); f.inventory._food = [{ amount: 2, age: FOOD_LIFETIME - .001 }, { amount: 2, age: 0, kind: 'siltgrain' }];
    const replacement = at(f.site, 12, 10); replacement.drop = { food: 7 }; startRecording(f.s); const job = request(f).job;
    if (phase === 'carried') collect(f, job); if (phase === 'staged') stage(f, job);
    updateFood(f.s, route(f)); assert.equal(job.missingFood, 2); assert.equal(job.foodSpoiled, 2); assert.equal(replacement.drop.food, 7); assert.equal(job.sources.length, 1);
    if (phase === 'reserved') stage(f, job); if (phase === 'carried') { Object.assign(f.c, positionOf(f.dest)); deliverMaterials(f.s, f.c, f.site, route(f)); }
    assert.equal(materialsReady(job), true); assert.equal(completeResourceRelocation(f.s, f.c, job).ok, true); assert.equal(f.dest.drop.food, 2);
    const done = events(f.s).find(event => event.id === 'resource.relocation.completed'); assert.ok(done); assert.equal(done.delivered, 2); assert.equal(done.lost, 2); assert.ok(events(f.s).some(event => event.id === 'resource.relocation.spoiled'));
    assert.equal((phase === 'staged' ? f.dest : f.source).drop.waste, 2);
  }
});
test('whole bulk food loss cancels at every owner and never adds a hold or reserves replacements', () => {
  for (const phase of ['reserved', 'carried', 'staged']) {
    const f = fixture('food', 2); f.inventory._food = [{ amount: 2, age: FOOD_LIFETIME - .001 }]; const replacement = at(f.site, 12, 10); replacement.drop = { food: 7 };
    const job = request(f).job; if (phase === 'carried') collect(f, job); if (phase === 'staged') stage(f, job);
    updateFood(f.s, route(f)); assert.equal(f.s.jobs.some(j => j.id === job.id), false); assert.equal(replacement.drop.food, 7); assert.equal(pileResourceHeld(f.dest, 'food'), false); assert.equal(f.c.carry, null);
  }
});
test('pile holds persist empty, cancel uncollected claims and preserve carry airlock and rescue guards', () => {
  for (const type of ['haul', 'salvage', 'equipTool', 'leisure']) for (const guard of [null, 'carry', 'airlockTraversal', 'rescue']) {
    const f = fixture('tools', 0, 'drop'); f.source.drop = null;
    f.c.intent = type === 'leisure' ? { type, keepsake: { source: 'drop', target: positionOf(f.source), id: 'item-1' } } : { type, source: 'drop', target: positionOf(f.source), items: { tools: 1 }, item: 'item-1' };
    if (guard) f.c[guard] = {}; const original = f.c.intent, resource = type === 'leisure' ? 'keepsakes' : 'tools';
    assert.equal(setPileHold(f.s, 'surface', 8, 10, resource, true).ok, true); assert.equal(pileResourceHeld(f.source, resource), true);
    if (guard) { assert.equal(f.c.intent, original); assert.equal(cancelHeldDepotPickup(f.s, f.c), false); }
    else if (type === 'leisure') assert.equal(f.c.intent.keepsake, undefined); else assert.equal(f.c.intent, null);
    add(f.source.drop ||= {}, { alloy: 2 }); assert.equal(pileResourceHeld(f.source, resource), true); assert.equal(setPileHold(f.s, 'surface', 8, 10, resource, false).ok, true); assert.equal(f.source.pileHolds, undefined);
  }
});
test('salvage planning and pickup recheck respect ground-pile holds while carried cargo proceeds', () => {
  const s = currentOutpost(), site = s.sites.wreck, c = s.crew.find(member => member.id === 'crew-4'), source = at(site, 8, 10); Object.assign(c, positionOf(source));
  setPileHold(s, 'wreck', 8, 10, 'components', true); haulSalvage(s, c, site, () => []); assert.equal(c.carry.components, undefined); assert.equal(c.carry.alloy, 2); assert.equal(source.drop.components, 3);
  setPileHold(s, 'wreck', 8, 10, 'alloy', true); const dock = site.tiles.find(t => t.building === 'dock'); Object.assign(c, positionOf(dock)); haulSalvage(s, c, site, () => []); assert.equal(s.mission.cargo.alloy, 2);
  Object.assign(c, positionOf(source)); c.intent = { type: 'salvage', target: positionOf(source), items: { components: 1 } }; assert.equal(haulSalvage(s, c, site, () => []), true); assert.equal(c.carry, null); assert.equal(c.intent, null);
});
test('bulk source observations are pure and include empty held piles', () => {
  const f = fixture(); const before = JSON.stringify(f.s), sources = resourceRelocationSources(f.s, 'surface', 8, 10); assert.equal(JSON.stringify(f.s), before); assert.equal(sources[0].resources[0].available, 3);
  setPileHold(f.s, 'surface', 10, 11, 'food', true); assert.deepEqual(resourceRelocationSources(f.s, 'surface', 10, 11), [{ kind: 'drop', label: 'Ground pile', resources: [{ resource: 'food', stored: 0, available: 0, held: true }] }]);
  sources[0].resources[0].available = 99; assert.equal(f.source.stock.alloy, 3);
});
test('bulk destination validation and work areas preserve source access and block structural conflicts', () => {
  for (const blocked of ['same', 'wall', 'fire', 'floor', 'structure']) {
    const f = fixture();
    if (blocked === 'same') f.dest = f.source;
    if (blocked === 'wall') f.dest.building = 'wall';
    if (blocked === 'fire') f.dest.fire = { intensity: 1 };
    if (blocked === 'floor') f.dest = { ...f.dest, z: 10 };
    if (blocked === 'structure') f.s.jobs.push({ id: 'job-conflict', site: 'surface', ...positionOf(f.dest), kind: 'build' });
    unchanged(f.s, () => request(f));
  }
  const f = fixture(); f.s.crewAreas ??= { schema: 1, areas: [] }; f.c.areaPolicy ??= { workArea: null, shelterArea: null, shelter: false }; f.s.crewAreas.areas.push({ id: 'area-1', site: 'surface', name: 'Target', cells: [positionOf(f.dest)] }); f.c.areaPolicy.workArea = 'area-1';
  const job = request(f).job; assert.equal(crewJobAreaStatus(f.s, f.c, job).allowed, true); f.s.crewAreas.areas[0].cells = [positionOf(f.source)]; assert.equal(crewJobAreaStatus(f.s, f.c, job).allowed, false);
});
test('bulk upper-floor routes retain actual source and target while disconnected floors reject', () => {
  const f = fixture(), blank = f.site.tiles.find(tile => !tile.building && !tile.machine && !tile.flora); f.site.levels.push({ z: 1, name: 'Synthetic upper' });
  for (let y = 0; y < f.site.size; y++) for (let x = 0; x < f.site.size; x++) f.site.tiles.push({ ...structuredClone(blank), x, y, z: 1, terrain: 'floor', building: null, drop: null });
  const upper = tileAt(f.site, { x: 8, y: 10, z: 1 }); upper.drop = f.source.stock; f.source.stock = {}; f.source = upper; f.kind = 'drop'; f.dest = tileAt(f.site, { x: 10, y: 11, z: 1 });
  unchanged(f.s, () => request(f)); f.c.z = 1; const job = request(f).job; assert.equal(job.sources[0].z, 1); stage(f, job); assert.equal(completeResourceRelocation(f.s, f.c, job).ok, true); assert.equal(f.dest.drop.alloy, 3); assert.equal(pileResourceHeld(at(f.site, 10, 11), 'alloy'), false);
});
test('bulk already reserved cargo survives later source and destination pickup holds', () => {
  const f = fixture('alloy', 3, 'drop'), job = request(f).job;
  setPileHold(f.s, 'surface', 8, 10, 'alloy', true); collect(f, job); assert.equal(f.c.carry.alloy, 3);
  setPileHold(f.s, 'surface', 10, 11, 'alloy', true); Object.assign(f.c, positionOf(f.dest)); deliverMaterials(f.s, f.c, f.site, route(f)); assert.equal(completeResourceRelocation(f.s, f.c, job).ok, true); assert.equal(f.dest.drop.alloy, 3);
});
test('bulk tiny finite quantities cannot complete before physical pickup and staging', () => {
  const f = fixture('alloy', 1e-12), job = request(f).job; Object.assign(f.c, positionOf(f.dest)); assert.equal(materialsReady(job), false); assert.equal(completeResourceRelocation(f.s, f.c, job).ok, false);
  stage(f, job); assert.equal(completeResourceRelocation(f.s, f.c, job).ok, true); assert.equal(f.dest.drop.alloy, 1e-12);
});
