import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { deserialize, serialize, step, order, loadFreight, pathTo, updateRooms } from '../src/simulation.js';
import { tileAt } from '../src/spatial.js';
import { add, extract, initializeStorage, syncResources, totalResources } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { setDepotHold } from '../src/storage.js';
import { typedFood, FOOD_LIFETIME } from '../src/food-lots.js';
import { packagedWater, packagedIce, packagedAir } from '../src/packaged-water.js';
import { updateFood } from '../src/spoilage.js';
import { validateOriginalConstructionOutputs, validateOriginalItemRelocations } from '../src/item-relocation-persistence.js';
import { validateFreightState, FREIGHT_WORK } from '../src/freight-persistence.js';

const file = suffix => readFileSync(new URL(`./fixtures/construction-output-schema128.${suffix}`, import.meta.url));
const raw128 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const current = () => deserialize(raw128), pos = t => ({ x: t.x, y: t.y, z: t.z });
const tile = (s, x, y) => tileAt(s.sites.surface, { x, y, z: 0 });
const output = s => tile(s, 13, 10), depot = s => tile(s, 8, 10);
const ok = result => { assert.equal(result.ok, true, result.message); return result; };
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
const job = s => s.jobs.find(j => j.sources.some(source => source.kind === 'output'));
function prepared() {
  // A finite state-boundary fixture moves existing starter alloy into the
  // installed refinery output. This does not claim native alloy production.
  const s = current(), before = totalResources(s);
  add(output(s).machine.output, extract(depot(s).stock, { alloy: 4 }));
  ok(setDepotHold(s, 'surface', 8, 10, 'alloy', true)); syncResources(s);
  assert.deepEqual(totalResources(s), before); return s;
}
function reserved(kind = 'build') {
  const s = prepared();
  ok(kind === 'build' ? order(s, 'surface', 10, 11, 'build', 'wall') : loadFreight(s, { alloy: 2 }));
  assert.ok(job(s)); assert.equal(job(s).sources.filter(source => source.kind === 'output').reduce((n, source) => n + (source.items.alloy || 0), 0), 2);
  return s;
}
function carry(s) {
  const j = job(s), source = j.sources.find(source => source.kind === 'output'), crew = s.crew.find(c => !c.job && !c.carry && c.site === j.site);
  assert.ok(crew); crew.intent = null; crew.carry = source.items; source.items = {};
  crew.delivery = { kind: 'job', job: j.id, target: pos(j) }; crew.job = j.id; j.worker = crew.id;
}
function stage(s) {
  const j = job(s), source = j.sources.find(source => source.kind === 'output'); add(j.materials, source.items); source.items = {};
}
function removeProducer(s) {
  const t = output(s); add(t.drop ??= {}, t.machine.output); t.building = null; delete t.machine;
  delete t.powerPriority; delete t.maintenance; delete t.climate;
  updateRooms(s.sites.surface); refreshPower(s, s.sites.surface); syncResources(s);
}
function freight(s, items, kind = 'loadCargo') {
  const terminal = s.sites.surface.tiles.find(t => t.building === 'shuttle');
  const j = { id: `job-${s.nextId++}`, site: 'surface', ...pos(terminal), kind, building: null,
    cost: Object.fromEntries(Object.entries(items).filter(([key]) => !key.startsWith('_'))), sources: [{ ...pos(output(s)), kind: 'output', items }],
    materials: {}, work: FREIGHT_WORK, remaining: FREIGHT_WORK, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  s.jobs.push(j); syncResources(s); return j;
}

test('construction output genuine128 changes only version and preserves exact stock-order two-tick continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw128), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '8215eb3503610614755ce701b6038a76878c39c73057dbb335ba636a7d9e8d36');
  assert.equal(provenance.sourceFileCount, 235); assert.equal(provenance.tickCap, 2);
  assert.deepEqual(provenance.commands, [{ id: 'extraction.configure', args: { site: 'surface', x: 0, y: 0, z: 0, mode: 'stock', stock: { resource: 'ore', target: 3 }, priority: 3 } }]);
  assert.equal(hash(JSON.stringify(provenance.commands)), provenance.actionTraceSHA256);
  const original = JSON.parse(raw128), s = current();
  assert.equal(original.version, 128); assert.equal(original.tick, 0); assert.equal(s.version, VERSION);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  assert.deepEqual(s.extractionOrders, provenance.start.extractionOrders);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  assert.deepEqual(s.extractionOrders, provenance.continuation.extractionOrders);
  const future = JSON.parse(serialize(s)); future.version = 128;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('construction output native build and load reservations roundtrip in reserved carried and staged custody', () => {
  for (const kind of ['build', 'loadCargo']) for (const phase of ['reserved', 'carried', 'staged']) {
    const s = reserved(kind), before = totalResources(s);
    if (phase === 'carried') carry(s); if (phase === 'staged') stage(s);
    assert.deepEqual(totalResources(s), before);
    const bytes = serialize(s); validateOriginalConstructionOutputs(s); validateOriginalItemRelocations(s); validateFreightState(s);
    assert.equal(serialize(s), bytes); assert.deepEqual(totalResources(roundTrip(s)), before);
  }
});

test('construction output paid parcels remain saveable after their producer disappears in every custody phase', () => {
  for (const kind of ['build', 'loadCargo']) for (const phase of ['reserved', 'carried', 'staged']) {
    const s = reserved(kind);
    if (phase === 'carried') carry(s); if (phase === 'staged') stage(s);
    const before = totalResources(s); removeProducer(s); assert.deepEqual(totalResources(s), before);
    const copy = roundTrip(s); assert.equal(output(copy).building, null); assert.equal(output(copy).machine, undefined);
    assert.deepEqual(totalResources(copy), before); assert.equal(job(copy).sources.find(source => source.kind === 'output').kind, 'output');
  }
});

test('construction output native build reservation keeps exact next-tick continuation', () => {
  const s = reserved(), copy = roundTrip(s); step(s); step(copy);
  assert.equal(serialize(copy), serialize(s)); roundTrip(s);
});

test('construction output spoiled freight food appends a real output replacement and preserves its lots on load', () => {
  const s = current(); ok(loadFreight(s, { food: 1 })); const j = s.jobs.find(j => j.kind === 'loadCargo');
  j.sources[0].items = typedFood('ration', 1, FOOD_LIFETIME - 0.000001);
  // Prepared farm output uses one existing food unit; the replacement itself
  // is reserved by the native spoilage path, without advancing game ticks.
  const farm = tile(s, 12, 11); farm.building = 'farm'; initializeStorage(farm); initializeElectrical(farm);
  extract(depot(s).stock, { food: 1 }); farm.machine.output = typedFood('fungalcap', 1, 12);
  ok(setDepotHold(s, 'surface', 8, 10, 'food', true)); updateRooms(s.sites.surface); refreshPower(s, s.sites.surface);
  updateFood(s, pathTo); syncResources(s);
  assert.equal(j.foodSpoiled, 1); assert.equal(j.missingFood, 0);
  const replacement = j.sources.find(source => source.kind === 'output'); assert.ok(replacement);
  assert.equal(replacement.items.food, 1); assert.equal(replacement.items._food[0].kind, 'fungalcap');
  assert.deepEqual(roundTrip(s).jobs.find(value => value.id === j.id).sources, j.sources);
});

test('construction output freight load and unload recovery parcels preserve mixed item food and packaged heat metadata', () => {
  for (const kind of ['loadCargo', 'unloadCargo']) {
    const s = current(); s.nextItemId = 2;
    // Synthetic paid-parcel boundary; no producer is required after payment.
    const items = { ...typedFood('fungalcap', 1, 12), ...packagedWater(1, 250), ...packagedIce(1, 10), ...packagedAir(1, 100),
      tools: 1, _items: [{ id: 'item-1', maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 2, condition: 73, created: 0 }] };
    const j = freight(s, items, kind); removeProducer(s); validateFreightState(s);
    assert.deepEqual(roundTrip(s).jobs.find(value => value.id === j.id).sources[0].items, items);
  }
});

test('construction output original128 serialized ordinary work is rejected before migration', () => {
  for (const kind of ['build', 'loadCargo']) {
    const s = reserved(kind); s.version = 128; const before = serialize(s);
    assert.throws(() => deserialize(before), /output source owner/); assert.equal(serialize(s), before);
  }
  const s = { version: VERSION, jobs: [{ kind: 'build', sources: [{ kind: 'output', items: {} }] }] };
  assert.throws(() => validateOriginalConstructionOutputs(s, 128), /output source owner/);
});

test('construction output every original40 through128 rejects ordinary output ownership while historical relocation cutoffs stay exact', () => {
  const state = (version, kind) => ({ version, jobs: [{ kind, sources: [{ kind: 'output', items: {} }] }] });
  for (let version = 40; version <= 128; version++) {
    for (const kind of ['build', 'repair', 'service', 'trade', 'treat', 'plant', 'loadCargo', 'unloadCargo']) {
      const s = state(version, kind), bytes = JSON.stringify(s); assert.throws(() => validateOriginalConstructionOutputs(s), /output source owner/); assert.equal(JSON.stringify(s), bytes);
    }
    for (const [kind, first] of [['relocateItem', 101], ['relocateResource', 103]]) {
      const s = state(version, kind);
      if (version < first) assert.throws(() => validateOriginalConstructionOutputs(s), /output source owner/);
      else validateOriginalConstructionOutputs(s);
    }
  }
});

test('construction output early guard rejects malformed descriptors without invoking accessors', () => {
  let reads = 0;
  const base = () => ({ version: 128, jobs: [{ kind: 'build', sources: [{ kind: 'stock', items: {} }] }] });
  for (const change of [
    s => { Object.defineProperty(s, 'jobs', { enumerable: true, get() { reads++; return []; } }); },
    s => { Object.defineProperty(s.jobs[0], 'sources', { enumerable: true, get() { reads++; return []; } }); },
    s => { Object.defineProperty(s.jobs[0].sources[0], 'kind', { enumerable: true, get() { reads++; return 'output'; } }); },
    s => { Object.defineProperty(s.jobs[0].sources[0], 'kind', { enumerable: false, value: 'output' }); },
    s => { s.jobs.length = 2; }, s => { s.jobs[0].sources.length = 2; },
    s => { Object.setPrototypeOf(s.jobs[0], { sources: [{ kind: 'output' }] }); },
    s => { Object.setPrototypeOf(s.jobs[0].sources[0], { kind: 'output' }); },
  ]) { const s = base(); change(s); assert.throws(() => validateOriginalConstructionOutputs(s), /item relocation/); }
  const version = base(); Object.defineProperty(version, 'version', { enumerable: true, get() { reads++; return 128; } });
  assert.throws(() => validateOriginalConstructionOutputs(version), /original version/); assert.equal(reads, 0);
});

test('construction output preserves strict legacy item relocation sources and admits current ordinary owners without a live producer', () => {
  const item = { id: 'item-1', maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 2, condition: 73, created: 0 };
  const legacy = { version: 101, sites: { surface: { id: 'surface', size: 1, levels: [{ z: 0 }] } }, crew: [], jobs: [{ id: 'job-1', site: 'surface', x: 0, y: 0, z: 0,
    kind: 'relocateItem', building: null, cost: { tools: 1 }, sources: [{ x: 0, y: 0, z: 0, kind: 'output', items: { tools: 1, _items: [item] } }], materials: {},
    work: 2, remaining: 2, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0, relocationItem: 'item-1' }] };
  validateOriginalConstructionOutputs(legacy); validateOriginalItemRelocations(legacy);
  legacy.version = 100; assert.throws(() => validateOriginalItemRelocations(legacy), /legacy job|legacy field/);
  for (const kind of ['build', 'loadCargo', 'unloadCargo']) {
    const s = { version: VERSION, jobs: [{ kind, sources: [{ kind: 'output', items: {} }] }] }, bytes = JSON.stringify(s);
    validateOriginalConstructionOutputs(s); validateOriginalItemRelocations(s); assert.equal(JSON.stringify(s), bytes);
  }
});

test('construction output freight admission is versioned and retains source floor inventory and terminal restrictions', () => {
  const s = reserved('loadCargo'); validateFreightState(s);
  const older = structuredClone(s); older.version = 128; assert.throws(() => validateFreightState(older), /freight material source/);
  const retained = structuredClone(older); job(retained).sources[0].kind = 'stock'; validateFreightState(retained);
  for (const change of [
    j => { j.sources[0].z = 1; }, j => { j.sources[0].x = -1; },
    j => { j.sources[0].items.alloy = -1; }, j => { j.sources[0].items._waterHeat = 5; },
    j => { j.sources[0].kind = 'imports'; }, j => { j.sources[0].kind = 'freight'; }, j => { j.x--; },
  ]) { const bad = structuredClone(s); change(job(bad)); assert.throws(() => validateFreightState(bad), /freight|terminal/i); }
});
