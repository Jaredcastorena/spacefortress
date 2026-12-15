import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { totalResources } from '../src/inventory.js';

const target = { site: 'surface', x: 10, y: 15, z: 0 };
const tile = s => at(s.sites.surface, target.x, target.y, target.z);
function colony() {
  const s = createGame(74219, { regionSchema: 2 });
  const ground = tile(s);
  assert.equal(ground.terrain, 'ground');
  ground.flora ??= {};
  ground.flora.lichen = { origin: 'native', generation: 'native', biomass: 80, harvests: 0 };
  return s;
}
function orderCut(s) {
  const result = executeAction(s, 'job.order', { ...target, kind: 'cutLichen' }, 'test');
  assert.ok(result.ok, result.message);
  const job = s.jobs.find(j => j.id === result.job);
  assert.equal(job?.kind, 'cutLichen');
  return job;
}

test('a pending cut at exactly 80 native biomass reloads byte for byte with no payment or early output', () => {
  const s = colony(), stock = totalResources(s), patch = structuredClone(tile(s).flora.lichen);
  const job = orderCut(s);
  assert.equal(job.work, 12);
  assert.equal(job.remaining, 12);
  assert.equal(job.building, null);
  assert.equal(job.plantSpecies, 'lichen');
  assert.equal(job.plantGeneration, 'native');
  assert.ok(!Object.hasOwn(job, 'plantHarvests'));
  assert.deepEqual(job.cost, {});
  assert.deepEqual(job.materials, {});
  assert.deepEqual(job.sources, []);
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(serialize(restored) === bytes, 'pending work survives exact reload');
  assert.deepEqual(tile(restored).flora.lichen, patch);
  assert.deepEqual(totalResources(restored), stock);
  assert.ok(!tile(restored).drop?.waste);
});

test('schema 152 gains no work or resources on migration and cannot carry a new lichen order', () => {
  const s = colony(), migrated = deserialize(serialize({ ...s, version: 152 }));
  assert.ok(serialize(migrated) === serialize(s), 'only the schema number changes');
  assert.deepEqual(migrated.jobs, []);
  assert.deepEqual(totalResources(migrated), totalResources(s));
  orderCut(s);
  for (const version of [151, 152]) {
    assert.throws(() => deserialize(serialize({ ...s, version })), /lichen/i);
  }
});

function rejectOrders(mutations) {
  const s = colony(), { id } = orderCut(s), bytes = serialize(s);
  for (const [label, change] of Object.entries(mutations)) {
    const copy = JSON.parse(bytes);
    change(copy.jobs.find(j => j.id === id), tile(copy));
    assert.throws(() => deserialize(serialize(copy)), /lichen|flora|plant|material/i, label);
  }
}

test('a lichen order cannot invent work, cargo or edible harvesting claims', () => {
  rejectOrders({
    'wrong work duration': job => { job.remaining = job.work = 13; },
    'completed work still queued': job => { job.remaining = 0; },
    'balanced but unauthorized input': job => { job.cost.waste = job.materials.waste = 1; },
    'empty source reservation': job => { job.sources.push({ x: 8, y: 10, z: 0, kind: 'stock', items: {} }); },
    'building payload': job => { job.building = 'lichen'; },
    'different generation': job => { job.plantGeneration = 'job-42'; },
    'different species': job => { job.plantSpecies = 'sunberry'; },
    'edible harvest counter': job => { job.plantHarvests = 1; },
  });
});

test('save admission rechecks the physical lichen patch and its live biomass', () => {
  rejectOrders({
    'missing patch': (_, t) => { delete t.flora; },
    'edible replacement': (_, t) => { t.flora = { fungalcap: { ...t.flora.lichen, biomass: 100 } }; },
    'non-native generation': (_, t) => { t.flora.lichen.generation = 'job-42'; },
    'below threshold': (_, t) => { t.flora.lichen.biomass = 79.999; },
  });
});
