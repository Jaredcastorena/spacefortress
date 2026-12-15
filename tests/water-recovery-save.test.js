import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, at, order, serialize, deserialize, step, updateRooms } from '../src/simulation.js';
import { createConstructionPlan } from '../src/construction-plans.js';
import { validateOriginalWaterRecovery } from '../src/water-recovery-persistence.js';
import { setProductionOrder, operateMachine } from '../src/production.js';
import { setMachineEnabled } from '../src/industry.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { packagedWater, packagedWaterHeat } from '../src/packaged-water.js';
import { parcelHeat } from '../src/water-thermal.js';
import { initializeMaintenance } from '../src/maintenance.js';
import { initializeThermal } from '../src/thermal.js';
import { refreshPower } from '../src/power.js';
import { pathTo } from '../src/navigation.js';
import { tileAt } from '../src/spatial.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { projectPreHydration } from './helpers/legacy-projection.js';

const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const fixtureBytes = () => readFileSync(new URL('./fixtures/water-recovery-schema110.json.gz', import.meta.url));
const owner = s => at(s.sites.surface, 13, 10);
function roundtrip(s) { const text = serialize(s), loaded = deserialize(text); assert.equal(hash(serialize(loaded)), hash(text)); return loaded; }
// Synthetic current save boundary: the initial workshop is replaced and one
// finite waste unit supplied. Paid conversion/waste generation are not claimed.
function machine() {
  const s = createGame(1131), site = s.sites.surface, tile = owner(s), crew = s.crew.find(value => value.id === 'crew-1');
  tile.building = 'waterReclaimer'; initializeMaintenance(tile); refreshPower(s, site);
  tile.machine.input = { waste: 1 }; crew.labors.production = true; crew.x = 12; crew.y = 10;
  assert.equal(setProductionOrder(s, site.id, tile.x, tile.y, 'batches', 1, tile.z).ok, true); syncResources(s);
  return { s, site, tile, crew };
}

test('water recovery save genuine110 remote plan and construction-only policy preserve original loading continuation', () => {
  const bytes = fixtureBytes(), text = gunzipSync(bytes).toString(), original = JSON.parse(text);
  const provenance = JSON.parse(readFileSync(new URL('./fixtures/water-recovery-schema110.provenance.json', import.meta.url), 'utf8'));
  assert.equal(original.version, 110); assert.equal(hash(bytes), provenance.gzipSHA256); assert.equal(hash(text), provenance.jsonSHA256);
  const loaded = deserialize(text); assert.equal(loaded.version, VERSION);
  const comparison = projectPreHydration(JSON.parse(serialize(loaded))); comparison.version = 110; assert.equal(hash(comparison), provenance.jsonSHA256);
  for (let i = 0; i < provenance.continuation.ticks; i++) step(loaded);
  const after = projectPreHydration(JSON.parse(serialize(loaded))); after.version = 110;
  assert.equal(loaded.tick, provenance.continuation.tick); assert.equal(loaded.supplyRun.phase, provenance.continuation.supplyPhase); assert.equal(hash(after), provenance.continuation.jsonSHA256);
  assert.equal(Object.values(loaded.sites).some(site => site.tiles.some(tile => tile.building === 'waterReclaimer')), false);
});

test('water recovery save rejects original110-or-earlier tile job and plan references before migration', () => {
  const original = JSON.parse(gunzipSync(fixtureBytes()).toString());
  const changes = [
    s => { owner(s).building = 'waterReclaimer'; },
    s => { s.jobs.push({ id: 'job-999', site: 'surface', x: 13, y: 10, z: 0, kind: 'build', building: 'waterReclaimer' }); },
    s => { s.jobs.push({ id: 'job-999', site: 'surface', x: 13, y: 10, z: 0, kind: 'operate', building: 'waterReclaimer' }); },
    s => { s.constructionPlans.plans[0].building = 'waterReclaimer'; s.constructionPlans.plans[0].material = null; },
  ];
  for (const version of [40, 109, 110]) for (const change of changes) {
    const s = structuredClone(original); s.version = version; change(s); const before = hash(s);
    assert.throws(() => validateOriginalWaterRecovery(s), /water recovery/i); assert.equal(hash(s), before);
    if (version === 110) assert.throws(() => deserialize(JSON.stringify(s)), /water recovery/i);
  }
});

test('water recovery original gate is pure and examines native owners without invoking building accessors', () => {
  const original = JSON.parse(gunzipSync(fixtureBytes()).toString()); original.notes = { building: 'waterReclaimer' };
  const before = hash(original); validateOriginalWaterRecovery(original); assert.equal(hash(original), before);
  let reads = 0;
  for (const choose of [s => owner(s), s => s.constructionPlans.plans[0], s => { const job = {}; s.jobs.push(job); return job; }]) {
    const s = structuredClone(original), target = choose(s); Object.defineProperty(target, 'building', { enumerable: true, get() { reads++; return 'waterReclaimer'; } });
    assert.throws(() => validateOriginalWaterRecovery(s), /water recovery/i);
  }
  const inherited = structuredClone(original); Object.setPrototypeOf(owner(inherited), { building: 'waterReclaimer' }); assert.throws(() => validateOriginalWaterRecovery(inherited), /water recovery/i);
  assert.equal(reads, 0);
  const current = structuredClone(original); current.version = VERSION; owner(current).building = 'waterReclaimer'; const currentBefore = hash(current);
  validateOriginalWaterRecovery(current); assert.equal(hash(current), currentBefore);
});

test('water recovery save preserves pending floor pair and paid native construction with original material custody', () => {
  const s = createGame(1131), before = totalResources(s), planned = createConstructionPlan(s, 'surface', 12, 13, 'waterReclaimer', 0, undefined, 3, 'alloy');
  assert.equal(planned.ok, true); assert.ok(planned.foundationPlan); assert.equal(s.constructionPlans.plans.length, 2);
  const paid = order(s, 'surface', 12, 10, 'build', 'waterReclaimer', 0); assert.equal(paid.ok, true, paid.message);
  assert.deepEqual(paid.job.cost, { alloy: 5, components: 1 }); assert.deepEqual(totalResources(s), before);
  const loaded = roundtrip(s); assert.deepEqual(loaded.constructionPlans, s.constructionPlans); assert.deepEqual(loaded.jobs, s.jobs); assert.deepEqual(totalResources(loaded), before);
});

test('water recovery save preserves queued input committed waste and paused native work without synthesizing output', () => {
  for (const phase of ['queued', 'committed', 'paused']) {
    const { s, site, tile, crew } = machine(), result = order(s, site.id, tile.x, tile.y, 'operate', tile.building, tile.z);
    assert.equal(result.ok, true, result.message); const job = result.job;
    if (phase !== 'queued') { crew.job = job.id; job.worker = crew.id; operateMachine(s, crew, job, site, pathTo); assert.deepEqual(tile.machine.batch, { waste: 1 }); assert.ok(tile.machine.progress > 0); }
    if (phase === 'paused') assert.equal(setMachineEnabled(s, site.id, tile.x, tile.y, false, tile.z).ok, true);
    syncResources(s); const loaded = roundtrip(s);
    assert.deepEqual(owner(loaded).machine, tile.machine); assert.deepEqual(loaded.jobs, s.jobs); assert.deepEqual(totalResources(loaded), totalResources(s)); assert.equal(owner(loaded).machine.output.water || 0, 0);
  }
});

test('water recovery save retains exact sealed heat while a finite output parcel is split into carried water', () => {
  const { s, tile, crew } = machine();
  // Explicit output snapshot, not a claim of completing a production batch.
  // The same finite parcel is then split through the native inventory helpers.
  const packet = packagedWater(.5, parcelHeat(.5, 310)); add(tile.machine.output, packet);
  const totalHeat = packagedWaterHeat(tile.machine.output); crew.carry = extract(tile.machine.output, { water: .2 }); syncResources(s);
  assert.equal(crew.carry.water, .2); assert.equal(tile.machine.output.water, .3);
  assert.ok(Math.abs(packagedWaterHeat(crew.carry) + packagedWaterHeat(tile.machine.output) - totalHeat) < 1e-9);
  const loaded = roundtrip(s), restoredCrew = loaded.crew.find(value => value.id === crew.id);
  assert.deepEqual(restoredCrew.carry, crew.carry); assert.deepEqual(owner(loaded).machine.output, tile.machine.output);
  assert.deepEqual(totalResources(loaded), totalResources(s)); assert.equal(packagedWaterHeat(restoredCrew.carry), packagedWaterHeat(crew.carry));
});

test('water recovery current save retains ordinary strict recipe batch order and packaged heat validation', () => {
  const { s } = machine();
  for (const change of [
    copy => { owner(copy).machine.order.mode = 'construction'; },
    copy => { owner(copy).machine.batch = { waste: 2 }; owner(copy).machine.progress = 1; },
    copy => { owner(copy).machine.input = { ore: 1 }; }, copy => { owner(copy).machine.output = { ore: 1 }; },
    copy => { owner(copy).machine.output = { water: .5, _waterHeat: -1 }; },
    copy => { owner(copy).machine.output = { water: 0, _waterHeat: 10 }; },
  ]) {
    const changed = structuredClone(s); change(changed); assert.throws(() => deserialize(JSON.stringify(changed)), /construction|production|machine|packaged water/i);
  }
});

test('water recovery save keeps remote upper-floor buffers and heat at their actual installed owner', () => {
  const s = currentOutpost(), site = s.sites.wreck, template = structuredClone(owner(s));
  const blank = site.tiles.find(tile => !tile.building && !tile.stock && !tile.drop && !tile.machine && !tile.pipe && !tile.waterPipe && !tile.gasStore && !tile.waterStore);
  site.levels.push({ z: 1, name: 'Save test deck' });
  site.tiles.push(...Array.from({ length: site.size * site.size }, (_, index) => {
    const tile = structuredClone(blank); Object.assign(tile, { x: index % site.size, y: Math.floor(index / site.size), z: 1, terrain: 'void', building: null, cable: null, liquid: 0, liquidHeat: 0, powered: false });
    for (const key of ['biome', 'temperatureOffset', 'basin', 'initialWater', 'deposit']) delete tile[key]; return tile;
  }));
  const target = tileAt(site, { x: 12, y: 10, z: 1 }); Object.assign(target, template, { x: 12, y: 10, z: 1, terrain: 'floor', building: 'waterReclaimer' });
  initializeMaintenance(target); target.machine.input = { waste: 1 }; target.machine.output = packagedWater(.5, parcelHeat(.5, 310));
  updateRooms(site); initializeThermal(s); refreshPower(s, site); syncResources(s);
  const loaded = roundtrip(s), remote = tileAt(loaded.sites.wreck, target);
  assert.equal(remote.building, 'waterReclaimer'); assert.equal(owner(loaded).building, 'refinery');
  assert.deepEqual(remote.machine, target.machine); assert.equal(packagedWaterHeat(remote.machine.output), packagedWaterHeat(target.machine.output)); assert.deepEqual(totalResources(loaded), totalResources(s));
});
