import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, at, order, cancelJob, serialize, deserialize, step, updateRooms } from '../src/simulation.js';
import { HYDRATION } from '../src/hydration.js';
import { validateOriginalHydration, migrateHydration, validateHydration } from '../src/hydration-persistence.js';
import { injure } from '../src/medicine.js';
import { fetchMaterials, deliverMaterials } from '../src/construction.js';
import { add, extract, initializeStorage, syncResources, totalResources } from '../src/inventory.js';
import { packagedWaterHeat } from '../src/packaged-water.js';
import { parcelHeat } from '../src/water-thermal.js';
import { pathTo } from '../src/navigation.js';
import { tileAt, horizontalNeighbors } from '../src/spatial.js';
import { initializeThermal } from '../src/thermal.js';
import { refreshPower } from '../src/power.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { projectPreHydration } from './helpers/legacy-projection.js';

const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const fixtureBytes = () => readFileSync(new URL('./fixtures/hydration-schema111.json.gz', import.meta.url));
function roundtrip(s) { const text = serialize(s), loaded = deserialize(text); assert.equal(hash(serialize(loaded)), hash(text)); return loaded; }
function raw() {
  const site = { id: 'surface', size: 2, levels: [{ z: 0 }], tiles: Array.from({ length: 4 }, (_, index) => ({ x: index % 2, y: Math.floor(index / 2), z: 0 })) };
  const crew = [0, 1].map(index => ({ id: `crew-${index}`, site: 'surface', x: index, y: 0, z: 0, job: null, intent: null, hydration: 90, medical: { hydrateRetryAt: 0 } }));
  return { version: VERSION, tick: 0, nextId: 4, sites: { surface: site }, crew, jobs: [] };
}
const person = s => s.crew[0];
function rejected(change) { const s = raw(); change(s); assert.throws(() => validateHydration(s), /hydration/i); }
const drink = s => { person(s).hydration = 20; person(s).intent = { type: 'drink', target: { x: 1, y: 1, z: 0 } }; return person(s).intent; };
const care = s => { const job = { id: 'job-3', kind: 'hydrate', patient: 'crew-0', site: 'surface', x: 1, y: 1, z: 0, building: null, worker: 'crew-1', work: 4, remaining: 4, cost: { water: .25 }, sources: [], materials: {} }; s.jobs.push(job); return job; };

// Synthetic patient/helper placement around native finite reservation, pickup
// and staging. This is a save-boundary fixture, not a complete care journey.
function bedside(phase = 'reserved') {
  const s = createGame(1141), site = s.sites.surface, patient = s.crew[0], helper = s.crew[1], stock = at(site, 8, 10).stock;
  injure(s, patient, 70, 'Save fixture injury'); patient.hydration = 20; patient.hunger = 20;
  stock._waterHeat = parcelHeat(stock.water, 300);
  const result = order(s, site.id, patient.x, patient.y, 'hydrate', patient.id, patient.z); assert.equal(result.ok, true, result.message);
  const job = result.job;
  assert.equal(order(s, site.id, patient.x, patient.y, 'feed', patient.id, patient.z).ok, true, 'feeding and hydration coexist');
  if (phase !== 'reserved') {
    const source = job.sources.find(value => value.items.water > 0); assert.ok(source);
    Object.assign(helper, { x: source.x, y: source.y, z: source.z, job: job.id }); job.worker = helper.id;
    fetchMaterials(s, helper, job, site, pathTo); assert.equal(helper.carry.water, .25);
    if (phase !== 'carried') {
      const destination = horizontalNeighbors(job).find(position => { const tile = tileAt(site, position); return tile?.terrain === 'floor' && !tile.building; }); assert.ok(destination);
      Object.assign(helper, destination); deliverMaterials(s, helper, site, pathTo); assert.equal(helper.carry, null); assert.equal(job.materials.water, .25);
      if (phase === 'partial') job.remaining = 2;
    }
  }
  syncResources(s); return { s, patient, helper, job };
}

test('hydration save genuine111 gains only90 and retry0 then matches exact original two-tick continuation', () => {
  const bytes = fixtureBytes(), text = gunzipSync(bytes).toString(), original = JSON.parse(text);
  const provenance = JSON.parse(readFileSync(new URL('./fixtures/hydration-schema111.provenance.json', import.meta.url), 'utf8'));
  assert.equal(original.version, 111); assert.equal(hash(bytes), provenance.gzipSHA256); assert.equal(hash(text), provenance.jsonSHA256);
  assert.ok(original.crew.every(c => !Object.hasOwn(c, 'hydration') && !Object.hasOwn(c.medical, 'hydrateRetryAt')));
  const loaded = deserialize(text); assert.equal(loaded.version, VERSION);
  for (const c of loaded.crew) { assert.equal(c.hydration, 90); assert.equal(c.medical.hydrateRetryAt, 0); }
  const comparison = projectPreHydration(JSON.parse(serialize(loaded))); comparison.version = 111; assert.equal(hash(comparison), provenance.jsonSHA256);
  let expected = 90;
  for (let i = 0; i < provenance.continuation.ticks; i++) { step(loaded); expected -= .04; }
  for (const c of loaded.crew) { assert.equal(c.hydration, expected); assert.equal(c.medical.hydrateRetryAt, 0); }
  const after = projectPreHydration(JSON.parse(serialize(loaded))); after.version = 111;
  assert.equal(loaded.tick, provenance.continuation.tick); assert.equal(hash(after), provenance.continuation.jsonSHA256); roundtrip(loaded);
});

test('hydration migration changes only old crew fields and never repairs missing current hydration', () => {
  const original = JSON.parse(gunzipSync(fixtureBytes()).toString()), before = hash(original); migrateHydration(original);
  assert.equal(original.version, 111); assert.equal(hash(projectPreHydration(original)), before);
  for (const remove of [s => { delete person(s).hydration; }, s => { delete person(s).medical.hydrateRetryAt; }]) {
    const s = createGame(1141); remove(s); const text = serialize(s); migrateHydration(s); assert.equal(serialize(s), text);
    assert.throws(() => validateHydration(s), /hydration/i); assert.throws(() => deserialize(text), /hydration/i);
  }
});

test('hydration save preserves active drinking and exact future finite consumption across a current roundtrip', () => {
  const s = createGame(1141), c = person(s); c.hydration = 20; c.x = 8; c.y = 10; c.z = 0; c.intent = { type: 'drink', target: { x: 8, y: 10, z: 0 } };
  const before = totalResources(s).water, loaded = roundtrip(s);
  for (let i = 0; i < 2; i++) { step(s); step(loaded); }
  assert.equal(hash(serialize(loaded)), hash(serialize(s))); assert.ok(totalResources(s).water < before); assert.ok(person(s).hydration >= HYDRATION.recovered); roundtrip(s);
});

test('hydration save retains native reserved carried staged and partial bedside water with its exact heat', () => {
  for (const phase of ['reserved', 'carried', 'staged', 'partial']) {
    const { s, patient, helper, job } = bedside(phase), loaded = roundtrip(s), restored = loaded.jobs.find(value => value.id === job.id);
    assert.deepEqual(restored, job); assert.deepEqual(loaded.crew, s.crew); assert.deepEqual(totalResources(loaded), totalResources(s));
    assert.equal(patient.hydration, 20); assert.ok(loaded.jobs.some(value => value.kind === 'feed' && value.patient === patient.id));
    const parcel = phase === 'reserved' ? restored.sources.find(value => value.items.water).items : phase === 'carried' ? loaded.crew.find(value => value.id === helper.id).carry : restored.materials;
    assert.equal(parcel.water, .25); assert.equal(packagedWaterHeat(parcel), parcelHeat(.25, 300));
  }
});

test('hydration save preserves explicit cancellation retry refunds and a pending stale patient target', () => {
  for (const phase of ['reserved', 'carried']) {
    const { s, patient, job } = bedside(phase), water = totalResources(s).water; cancelJob(s, job.id);
    assert.equal(patient.medical.hydrateRetryAt, s.tick + 120); assert.equal(patient.hydration, 20); assert.equal(s.jobs.some(value => value.id === job.id), false);
    const loaded = roundtrip(s); assert.equal(totalResources(loaded).water, water); assert.deepEqual(loaded.crew, s.crew);
  }
  const { s, patient, job } = bedside(); patient.x++;
  const loaded = roundtrip(s); assert.ok(loaded.jobs.some(value => value.id === job.id));
  step(loaded); assert.equal(loaded.jobs.some(value => value.id === job.id), false, 'native reconciliation removes the old location claim');
});

test('hydration original gate rejects injected need retry drinking and bedside state before migration', () => {
  const old = JSON.parse(gunzipSync(fixtureBytes()).toString());
  for (const version of [40, 110, 111]) for (const change of [
    s => { person(s).hydration = 90; }, s => { person(s).medical.hydrateRetryAt = 0; },
    s => { person(s).intent = { type: 'drink', target: null }; }, s => { s.jobs.push({ kind: 'hydrate' }); },
    s => { s.extra = { hydration: 0 }; }, s => { s.extra = { type: 'drink' }; },
  ]) {
    const s = structuredClone(old); s.version = version; change(s); const before = hash(s);
    assert.throws(() => validateOriginalHydration(s), /hydration/i); assert.throws(() => migrateHydration(s), /hydration/i); assert.equal(hash(s), before);
    if (version === 111) assert.throws(() => deserialize(JSON.stringify(s)), /hydration/i);
  }
});

test('hydration save requires own finite need and bounded integer retry for every current crew member', () => {
  for (const value of [-1, 101, NaN, Infinity, '90', null, undefined]) rejected(s => { person(s).hydration = value; });
  for (const value of [-1, 121, .5, Infinity, '0', null, undefined]) rejected(s => { person(s).medical.hydrateRetryAt = value; });
  for (const change of [s => { delete person(s).hydration; }, s => { delete person(s).medical.hydrateRetryAt; }, s => { s.crew[1].id = person(s).id; }, s => { person(s).medical = null; }]) rejected(change);
  for (const value of [0, 10, 35, 85, 100]) { const s = raw(); person(s).hydration = value; person(s).medical.hydrateRetryAt = 120; const before = hash(s); validateHydration(s); assert.equal(hash(s), before); }
});

test('hydration save validates exact drink intent and explicit installed targets without requiring present source access', () => {
  const s = raw(); const intent = drink(s); validateHydration(s); intent.target = null; validateHydration(s);
  for (const change of [
    value => { drink(value).water = .25; }, value => { delete drink(value).target; },
    value => { delete drink(value).target.z; }, value => { drink(value).target.z = 1; }, value => { drink(value).target.x = 2; },
    value => { drink(value).target.x = .5; }, value => { drink(value).target.extra = true; },
    value => { drink(value); person(value).job = 'job-1'; }, value => { drink(value); person(value).site = 'transit'; },
    value => { drink(value); value.sites.surface.levels = []; },
  ]) rejected(change);
});

test('hydration save validates unique bedside patient immutable work and actual finite cost separately from live readiness', () => {
  const s = raw(); care(s); validateHydration(s);
  for (const change of [
    value => { care(value).patient = 'crew-9'; }, value => { care(value).worker = 'crew-0'; },
    value => { care(value).work = 5; }, value => { care(value).building = 'waterReclaimer'; },
    value => { care(value).cost.water = .5; }, value => { care(value).cost.food = 1; },
    value => { const job = care(value); value.jobs.push({ ...job, id: 'job-4', cost: { water: .25 } }); },
    value => { care(value); person(value).site = 'wreck'; }, value => { const job = care(value); job.materials = job.cost; },
  ]) rejected(change);
});

test('hydration save rejects shadows aliases inheritance and accessors without reading new state getters', () => {
  for (const change of [
    s => { s.hydration = 90; }, s => { person(s).Hydration = 90; }, s => { person(s).medical.hydrate_retry_at = 0; },
    s => { person(s)[Symbol('hydration')] = 90; }, s => { Object.defineProperty(person(s), 'hydration', { value: 90, enumerable: false }); },
    s => { s.extra = Object.create({ hydration: 90 }); }, s => { s.extra = { type: 'drink', target: null }; }, s => { s.extra = { kind: 'hydrate' }; },
    s => { s.extra = person(s); }, s => { s.extra = person(s).medical; }, s => { s.extra = s.crew; }, s => { s.extra = s; },
    s => { const intent = drink(s); s.extra = intent; }, s => { s.extra = drink(s).target; },
  ]) rejected(change);
  let reads = 0;
  for (const target of [s => [person(s), 'hydration'], s => [person(s).medical, 'hydrateRetryAt'], s => [person(s), 'intent'], s => [drink(s), 'type'], s => [drink(s).target, 'z']]) {
    const s = raw(), [owner, key] = target(s); Object.defineProperty(owner, key, { enumerable: true, get() { reads++; return 0; } });
    assert.throws(() => validateHydration(s), /hydration/i);
  }
  assert.equal(reads, 0);
});

test('hydration historical projection removes only neutral new fields and refuses active hydration history', () => {
  const s = raw(), before = hash(s), projected = projectPreHydration(s);
  assert.equal(hash(s), before); assert.ok(projected.crew.every(c => !Object.hasOwn(c, 'hydration') && !Object.hasOwn(c.medical, 'hydrateRetryAt'))); assert.deepEqual(projectPreHydration(projected), projected);
  for (const change of [
    value => { delete person(value).hydration; }, value => { delete person(value).medical.hydrateRetryAt; },
    value => { person(value).hydration = 84.99; }, value => { person(value).hydration = 91; }, value => { person(value).hydration = NaN; },
    value => { person(value).medical.hydrateRetryAt = 1; }, value => { person(value).intent = { type: 'drink', target: null }; }, value => { care(value); },
  ]) { const value = raw(); change(value); assert.throws(() => projectPreHydration(value), /hydrat|drink/i); }
});

test('hydration save retains an actual remote upper-floor drinking target and finite public water', () => {
  const s = currentOutpost(), site = s.sites.wreck, c = s.crew.find(value => value.id === 'crew-4');
  const blank = site.tiles.find(tile => !tile.building && !tile.stock && !tile.drop && !tile.machine && !tile.pipe && !tile.waterPipe && !tile.gasStore && !tile.waterStore);
  site.levels.push({ z: 1, name: 'Hydration save deck' });
  site.tiles.push(...Array.from({ length: site.size * site.size }, (_, index) => {
    const tile = structuredClone(blank); Object.assign(tile, { x: index % site.size, y: Math.floor(index / site.size), z: 1, terrain: 'void', building: null, cable: null, liquid: 0, liquidHeat: 0, powered: false });
    for (const key of ['biome', 'temperatureOffset', 'basin', 'initialWater', 'deposit']) delete tile[key]; return tile;
  }));
  for (const x of [6, 7, 8]) tileAt(site, { x, y: 10, z: 1 }).terrain = 'floor';
  const target = tileAt(site, { x: 8, y: 10, z: 1 }); target.building = 'stockpile'; target.hp = 100; initializeStorage(target);
  const beforeWater = totalResources(s).water; add(target.stock, extract(at(s.sites.surface, 8, 10).stock, { water: .5 }));
  Object.assign(c, { x: 6, y: 10, z: 1, hydration: 20, intent: { type: 'drink', target: { x: 8, y: 10, z: 1 } } });
  updateRooms(site); initializeThermal(s); refreshPower(s, site); syncResources(s);
  const loaded = roundtrip(s), remote = loaded.crew.find(value => value.id === c.id);
  assert.deepEqual(remote.intent, c.intent); assert.equal(remote.hydration, 20); assert.equal(remote.site, 'wreck'); assert.equal(remote.z, 1);
  assert.equal(totalResources(loaded).water, beforeWater); assert.deepEqual(tileAt(loaded.sites.wreck, target).stock, target.stock);
});
