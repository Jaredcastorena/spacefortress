import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { setJobSupplyAssistance, jobSupplyStatus } from '../src/job-supply.js';
import { jobSupplyCandidate, assistJobSupplies, fetchMaterials, deliverMaterials, cancelMaterials } from '../src/construction.js';
import { totalResources, resourceEntries, syncResources } from '../src/inventory.js';
import { foodLots } from '../src/food-lots.js';
import { packagedWater, packagedWaterHeat, packagedIce, packagedIceHeat, packagedAir, packagedAirHeat } from '../src/packaged-water.js';
import { positionOf, tileAt, horizontalNeighbors } from '../src/spatial.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic metadata/custody and event contracts; no colony ticks or endurance claim.
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
const tool = id => ({ id: `item-${id}`, maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 2, condition: 63, created: 0 });
const keepsake = id => ({ id: `item-${id}`, maker: 'crew-0', style: 'art', quality: 3, created: 0 });
function fixture(inventory, kind = 'build') {
  const s = createGame(1352), site = s.sites.surface; s.jobs = [];
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 17; x++) {
    const t = tileAt(site, { x, y, z: 0 }); Object.assign(t, { terrain: 'floor', building: null, drop: null, hp: 100 });
    for (const key of ['deposit', 'fire', 'verticalLink', 'cable', 'pipe', 'waterPipe', 'machine', 'sanitary']) delete t[key];
  }
  const source = tileAt(site, { x: 10, y: 11, z: 0 }), target = tileAt(site, { x: 13, y: 13, z: 0 });
  for (const c of s.crew) Object.assign(c, { site: 'surface', ...positionOf(source), health: 100, oxygen: 100, hunger: 100, hydration: 100, energy: 100, thermalStress: 0, carry: null, delivery: null, intent: null, job: null });
  const job = { id: `job-${s.nextId++}`, site: 'surface', ...positionOf(target), kind, building: 'floor', cost: Object.fromEntries(resourceEntries(inventory)), sources: [{ ...positionOf(source), kind: 'drop', items: structuredClone(inventory) }], materials: {}, work: 3, remaining: 3, worker: s.crew[0].id, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  s.jobs.push(job); s.crew[0].job = job.id; setJobSupplyAssistance(s, true); syncResources(s);
  return { s, site, source, target, job, owner: s.crew[0], c: s.crew[1], other: s.crew[2] };
}
function pickup(f, c = f.c) { const candidate = jobSupplyCandidate(f.s, c, f.site); assert.ok(candidate); assert.equal(assistJobSupplies(f.s, c, f.site, candidate), true); }
function stage(f, c = f.c) { Object.assign(c, horizontalNeighbors(positionOf(f.target))[0]); assert.equal(deliverMaterials(f.s, c, f.site), true); }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test('helpers preserve typed food lots and ages across several simultaneous parcels', () => {
  const initial = { food: 8, _food: [{ amount: 4, age: 9 }, { amount: 4, age: 3, kind: 'siltgrain' }] }, f = fixture(initial), before = totalResources(f.s);
  pickup(f); pickup(f, f.other); assert.equal(f.c.carry.food, 6); assert.equal(f.other.carry.food, 2);
  const combined = [...foodLots(f.c.carry), ...foodLots(f.other.carry)];
  assert.equal(combined.filter(l => l.age === 9 && !l.kind).reduce((n, l) => n + l.amount, 0), 4);
  assert.equal(combined.filter(l => l.age === 3 && l.kind === 'siltgrain').reduce((n, l) => n + l.amount, 0), 4);
  stage(f); stage(f, f.other); assert.equal(f.job.materials.food, 8); assert.deepEqual(totalResources(f.s), before);
  assert.equal(foodLots(f.job.materials).filter(l => l.kind === 'siltgrain').reduce((n, l) => n + l.amount, 0), 4);
});

test('discrete tool and keepsake identities remain unique, whole and intact', () => {
  const initial = { tools: 5, keepsakes: 3, _items: [...Array.from({ length: 5 }, (_, i) => tool(13500 + i)), ...Array.from({ length: 3 }, (_, i) => keepsake(13510 + i))] }, f = fixture(initial);
  pickup(f); pickup(f, f.other); const parcels = [...f.c.carry._items, ...f.other.carry._items];
  assert.equal(parcels.length, 8); assert.equal(new Set(parcels.map(i => i.id)).size, 8); assert.deepEqual(parcels.sort((a, b) => a.id.localeCompare(b.id)), initial._items);
  stage(f); stage(f, f.other); assert.deepEqual(f.job.materials._items.sort((a, b) => a.id.localeCompare(b.id)), initial._items);
});

test('fractional raw cargo never splits a discrete item to fill remaining carry space', () => {
  const f = fixture({ alloy: 5.5, tools: 1, _items: [tool(13520)] }); pickup(f);
  assert.deepEqual(f.c.carry, { alloy: 5.5 }); assert.equal(f.job.sources[0].items.tools, 1); assert.deepEqual(f.job.sources[0].items._items, [tool(13520)]);
  pickup(f, f.other); assert.equal(f.other.carry.tools, 1); assert.deepEqual(f.other.carry._items, [tool(13520)]);
});

for (const [resource, packet, heat] of [['water', packagedWater, packagedWaterHeat], ['ice', packagedIce, packagedIceHeat], ['air', packagedAir, packagedAirHeat]]) {
  test(`concurrent helper ${resource} parcels preserve packaged mass and heat`, () => {
    const f = fixture(packet(12, 1200)), before = heat(f.job.sources[0].items); pickup(f); pickup(f, f.other);
    assert.equal(f.c.carry[resource], 6); assert.equal(f.other.carry[resource], 6);
    near(heat(f.c.carry) + heat(f.other.carry) + heat(f.job.sources[0].items), before);
    assert.deepEqual(jobSupplyStatus(f.s, f.job).inTransit, { [resource]: 12 });
    stage(f); stage(f, f.other); assert.equal(f.job.materials[resource], 12); near(heat(f.job.materials), before);
  });
}

test('owner fetch and helper pickup select identical metadata through the shared extractor', () => {
  const inventory = { food: 2, _food: [{ amount: 2, age: 4, kind: 'siltgrain' }], ...packagedWater(2, 900), tools: 2, _items: [tool(13530), tool(13531)] };
  const owner = fixture(inventory), helper = fixture(inventory); fetchMaterials(owner.s, owner.owner, owner.job, owner.site); pickup(helper);
  assert.deepEqual(owner.owner.carry, helper.c.carry); assert.deepEqual(owner.job.sources[0].items, helper.job.sources[0].items);
  assert.equal(owner.owner.job, owner.job.id); assert.equal(helper.c.job, null);
});

test('already paid item custody does not reapply a later public withdrawal hold', () => {
  const item = { ...tool(13540), withdrawalHold: true }, f = fixture({ tools: 1, _items: [item] }); pickup(f);
  assert.deepEqual(f.c.carry._items, [item]); stage(f); assert.deepEqual(f.job.materials._items, [item]);
});

test('ordinary owner and helper transfers emit generic, identity and supply events exactly once', () => {
  for (const owner of [false, true]) for (const kind of ['build', 'loadCargo', 'unloadCargo', 'trade']) {
    const item = tool(13550), f = fixture({ tools: 1, _items: [item] }, kind), c = owner ? f.owner : f.c; startRecording(f.s);
    if (owner) fetchMaterials(f.s, c, f.job, f.site); else pickup(f, c);
    stage(f, c); const all = events(f.s);
    assert.equal(all.filter(e => e.id === 'inventory.transferred').length, 2, `${kind} ${owner}`);
    assert.equal(all.filter(e => e.id === 'item.moved' && e.entity === item.id).length, 2);
    const picked = all.filter(e => e.id === 'job.supply.picked_up'), staged = all.filter(e => e.id === 'job.supply.staged');
    assert.equal(picked.length, 1); assert.equal(staged.length, 1); assert.equal(picked[0].sourceIndex, 0);
    assert.deepEqual(picked[0].from, { entity: f.job.id, slot: 'sources.0' }); assert.deepEqual(picked[0].to, { entity: c.id, slot: 'carry' });
    assert.deepEqual(staged[0].from, { entity: c.id, slot: 'carry' }); assert.deepEqual(staged[0].to, { entity: f.job.id, slot: 'materials' });
    assert.deepEqual(picked[0].cargo._items, [item]); assert.deepEqual(staged[0].cargo._items, [item]);
    if (['loadCargo', 'unloadCargo'].includes(kind)) { assert.equal(all.filter(e => e.id === 'freight.picked_up').length, 1); assert.equal(all.filter(e => e.id === 'freight.delivered').length, 1); }
  }
});

test('cancelled work keeps carried metadata and refunds only still-reserved and staged parcels', () => {
  const f = fixture(packagedWater(18, 1800)), before = totalResources(f.s); pickup(f); pickup(f, f.other); stage(f); const carried = structuredClone(f.other.carry);
  cancelMaterials(f.s, f.job); assert.deepEqual(f.other.carry, carried); assert.equal(f.other.delivery, null);
  assert.deepEqual(f.job.materials, {}); assert.deepEqual(f.job.sources[0].items, {}); assert.deepEqual(totalResources(f.s), before);
  near(packagedWaterHeat(f.other.carry) + packagedWaterHeat(f.source.drop) + packagedWaterHeat(f.target.drop), 1800);
});

test('failed helper extraction does not consume a malformed physical item source or release its owner', () => {
  const f = fixture({ tools: 1 }), candidate = jobSupplyCandidate(f.s, f.c, f.site), before = structuredClone(f.job);
  assert.ok(candidate); assert.equal(assistJobSupplies(f.s, f.c, f.site, candidate), false); assert.equal(f.c.carry, null); assert.equal(f.c.delivery, null); assert.deepEqual(f.job, before);
});
