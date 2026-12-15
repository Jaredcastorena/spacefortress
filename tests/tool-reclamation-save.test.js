import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { at, deserialize, serialize, step } from '../src/simulation.js';
import { add, extract, syncResources } from '../src/inventory.js';
import { executeAction } from '../src/controls.js';
import { validateOriginalToolReclamation } from '../src/tool-reclamation-persistence.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/tool-reclamation-schema98.${suffix}`, import.meta.url));
const raw = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const bench = s => at(s.sites.surface, 11, 10), depot = s => at(s.sites.surface, 8, 10);
const location = { site: 'surface', x: 11, y: 10, z: 0 };
const act = (s, id, args) => assert.equal(executeAction(s, id, { ...location, ...args }).ok, true);
const roundTrip = s => { const before = serialize(s); assert.equal(hash(serialize(deserialize(before))), hash(before)); };
function current(recipe = 'reclaim_alloy_tool') {
  const s = deserialize(raw);
  act(s, 'production.recipe', { recipe });
  act(s, 'production.order', { mode: 'batches', limit: 1 });
  return s;
}
// Synthetic ownership boundaries made from the real previous-schema endpoint;
// these do not claim to advance native manufacturing or reclamation.
function committed(recipe = 'reclaim_alloy_tool') {
  const s = current(recipe), m = bench(s).machine;
  m.batch = extract(depot(s).stock, { tools: 1 });
  if (recipe === 'reclaim_composite_tool') m.batch._items[0].material = 'composite';
  m.batchRecipeId = recipe; m.progress = 1; syncResources(s);
  return s;
}
function reject(s, mutate, message) {
  const copy = structuredClone(s); mutate(copy); const before = serialize(copy);
  assert.throws(() => deserialize(before), message); assert.equal(serialize(copy), before);
}

test('genuine schema98 paid tool and hold endpoint migrates version-only and continues exactly two ticks', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'ea991fa4f4d6c3795670855df634e9daa0385fc37daf66806db985b081d0150d');
  const old = JSON.parse(raw), s = deserialize(raw);
  assert.equal(old.version, 98); assert.equal(old.tick, 61); assert.equal(old.crew.length, 7);
  assert.equal(depot(old).stock._items[0].id, 'item-1');
  assert.deepEqual(at(old.sites.surface, 12, 9).storage.withdrawalHolds, ['tools']);
  assert.ok(VERSION >= 99); old.version = VERSION;
  assert.equal(hash(serialize(old)), hash(serialize(projectPreHydration(s)))); roundTrip(s);
  assert.equal(provenance.continuation.ticks, 2); step(s, 2);
  assert.equal(s.tick, provenance.continuation.tick);
  const continued = projectPreHydration(JSON.parse(serialize(s))); continued.version = 98;
  assert.equal(hash(JSON.stringify(continued)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('pre99 recipe references are rejected before migration wherever selected, committed or retained by a shipment', () => {
  for (const recipe of ['reclaim_alloy_tool', 'reclaim_composite_tool']) {
    for (let version = 40; version < 99; version++) {
      const s = { version, retained: [{ destination: { recipeId: recipe } }] };
      assert.throws(() => validateOriginalToolReclamation(s), /legacy recipe reference/);
    }
    const old = JSON.parse(raw);
    for (const mutate of [s => { bench(s).machine.recipeId = recipe; }, s => { bench(s).machine.batchRecipeId = recipe; },
      s => { s.crew[0].intent = { type: 'haul', recipeId: recipe }; }, s => { s.crew[0].delivery = { kind: 'input', recipeId: recipe }; }]) {
      reject(old, mutate, /tool reclamation legacy recipe reference/);
    }
  }
});

test('pre99 toolbench raw output keys cannot be introduced through migration, including zero amounts', () => {
  for (const resource of ['alloy', 'components']) for (const amount of [0, 1]) {
    reject(JSON.parse(raw), s => { bench(s).machine.output[resource] = amount; }, /tool reclamation legacy raw output/);
  }
  validateOriginalToolReclamation(JSON.parse(raw));
});

test('original guard inspects recipe and output descriptors without executing getters', () => {
  let reads = 0;
  for (const key of ['recipeId', 'batchRecipeId']) {
    for (const descriptor of [{ get() { reads++; return 'reclaim_alloy_tool'; }, enumerable: true }, { value: 'reclaim_alloy_tool', enumerable: false }]) {
      const s = { version: 99, machine: {} }; Object.defineProperty(s.machine, key, descriptor);
      assert.throws(() => validateOriginalToolReclamation(s), /recipe descriptor/);
    }
  }
  const s = { version: 99, tile: { building: 'toolbench', machine: {} } };
  Object.defineProperty(s.tile.machine, 'output', { get() { reads++; return {}; }, enumerable: true });
  assert.throws(() => validateOriginalToolReclamation(s), /output descriptor/); assert.equal(reads, 0);
});

test('current alloy and composite commitments preserve exact identity and active recipe across future selection changes', () => {
  for (const recipe of ['reclaim_alloy_tool', 'reclaim_composite_tool']) {
    const s = committed(recipe), before = structuredClone(bench(s).machine.batch);
    roundTrip(s); act(s, 'production.recipe', { recipe: 'alloy_pick' });
    assert.equal(bench(s).machine.batchRecipeId, recipe); assert.deepEqual(bench(s).machine.batch, before);
    roundTrip(s);
  }
});

test('current toolbench retains legitimate mixed raw and tool outputs across recipe changes', () => {
  const s = current(), m = bench(s).machine;
  add(m.output, extract(depot(s).stock, { tools: 1, alloy: 1, components: 1 })); syncResources(s);
  const retained = structuredClone(m.output); roundTrip(s);
  for (const recipe of ['alloy_pick', 'repair_pick', 'reclaim_composite_tool']) {
    act(s, 'production.recipe', { recipe }); assert.deepEqual(m.output, retained); roundTrip(s);
  }
  reject(s, v => { bench(v).machine.output.ore = 1; }, /machine buffers/);
});

test('current committed reclamation rejects wrong material, malformed identities, extra input and unsupported stock targets', () => {
  const s = committed();
  for (const mutate of [v => { bench(v).machine.batch._items[0].material = 'composite'; },
    v => { delete bench(v).machine.batch._items[0].maker; }, v => { bench(v).machine.batch.alloy = 1; },
    v => { bench(v).machine.batch.tools = 2; }, v => { bench(v).machine.order = { mode: 'stock', limit: 2, remaining: 0, priority: 1 }; }]) {
    reject(s, mutate, /Invalid /);
  }
});
