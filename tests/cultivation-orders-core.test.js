import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, order, cancelJob } from '../src/simulation.js';
import { cultivationOrderAt, configureCultivationOrder, setCultivationOrderEnabled, removeCultivationOrder, cultivationOrderStatus, updateCultivationOrders, completeCultivationOrder } from '../src/cultivation-orders.js';
import { completeGathering, completePlanting, completeWatering, cultivationJobValid, gatheringJobValid } from '../src/flora.js';
import { CULTIVATION, FLORA } from '../src/flora-data.js';
import { add, extract, quantity, totalResources, syncResources } from '../src/inventory.js';
import { foodOfKind } from '../src/food-lots.js';
import { fetchMaterials, deliverMaterials, constructionSupplyPreview } from '../src/construction.js';
import { crewPathToPosition, passablePosition } from '../src/navigation.js';
import { horizontalNeighbors, positionOf, tileAt, tileEntityId } from '../src/spatial.js';
import { setDepotHold } from '../src/storage.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const ops = { order, cancelJob }, digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
const jobFor = (f, record = f.record) => f.s.jobs.find(job => job.id === record?.jobId);
const move = (from, to, counts) => { const parcel = extract(from, counts); assert.ok(parcel); add(to, parcel); };

// Prepared native planting/custody boundaries, not ordinary elapsed growth,
// travel or colony endurance. Each propagule comes from a finite initially
// mature wild patch. Maturity/moisture snapshots pay exact original water and
// balance cultivation ledgers. No policy or scheduler creates any resources.
function propagules(s, species) {
  const site = s.sites.surface, tile = site.tiles.find(t => t.flora?.[species]?.origin === 'native' && t.flora[species].biomass === 100);
  assert.ok(tile, `initial mature ${species} source`);
  const patch = tile.flora[species], job = { id: `job-${s.nextId++}`, site: site.id, ...positionOf(tile), kind: 'gather', building: null,
    plantSpecies: species, plantGeneration: patch.generation, plantHarvests: patch.harvests, cost: {}, sources: [], materials: {}, work: FLORA[species].work, remaining: 0 };
  assert.equal(completeGathering(s, s.crew[0], job).ok, true);
  const parcel = extract(tile.drop, { food: FLORA[species].yield }, { rawOnly: true, foodKinds: { [species]: FLORA[species].yield } });
  assert.ok(parcel); assert.equal(foodOfKind(parcel, species), FLORA[species].yield); return parcel;
}
function plantAt(s, site, tile, species, food) {
  const materials = extract(food, { food: 1 }, { rawOnly: true, foodKinds: { [species]: 1 } }); assert.ok(materials);
  const job = { id: `job-${s.nextId++}`, site: site.id, ...positionOf(tile), kind: 'plant', building: null, plantSpecies: species,
    cost: { food: 1 }, foodKinds: { [species]: 1 }, sources: [], materials, work: CULTIVATION.plantWork, remaining: 0 };
  assert.equal(completePlanting(s, s.crew[0], job).ok, true); return tile.flora[species];
}
function clearBed(tile, upper = false) {
  Object.assign(tile, { terrain: upper ? 'floor' : 'ground', building: upper ? 'planter' : null, hp: 100, flora: {}, drop: null });
  for (const key of ['deposit', 'fire', 'machine', 'verticalLink']) delete tile[key];
}
function fixture({ species = 'fungalcap', remote = false } = {}) {
  const s = remote ? currentOutpost() : createGame(1221), site = s.sites[remote ? 'wreck' : 'surface'];
  const tile = at(site, remote ? 5 : 10, remote ? 10 : 11), home = at(s.sites.surface, 8, 10).stock, food = propagules(s, species);
  clearBed(tile); const patch = plantAt(s, site, tile, species, food);
  add(home, food);
  if (remote) move(home, site.tiles.find(t => t.building === 'dock').imports, { water: 3 });
  syncResources(s); return { s, site, tile, patch, species, home };
}
function boundary(f, { biomass = f.patch.biomass, moisture = f.patch.moisture } = {}) {
  const grown = biomass - f.patch.biomass, water = grown * FLORA[f.species].waterPerBiomass + moisture - f.patch.moisture;
  assert.ok(grown >= 0 && water >= 0); if (water) assert.ok(extract(f.home, { water }));
  const ledger = f.site.cultivation[f.species]; ledger.grown += grown; ledger.growthUsed += grown * FLORA[f.species].waterPerBiomass; ledger.delivered += water;
  f.patch.biomass = biomass; f.patch.moisture = moisture; syncResources(f.s); return f;
}
function configure(f, water = true, harvest = true, priority = 3) {
  const result = configureCultivationOrder(f.s, f.site.id, f.tile.x, f.tile.y, f.species, water, harvest, priority, f.tile.z);
  assert.equal(result.ok, true, result.message); f.record = cultivationOrderAt(f.s, f.site.id, f.tile.x, f.tile.y, f.tile.z);
  assert.equal(result.order, f.record.id); return f.record;
}
function schedule(f) { updateCultivationOrders(f.s, ops); return jobFor(f); }
function stage(f, job) {
  const site = f.s.sites[job.site], worker = f.s.crew.find(c => c.site === job.site && c.health > 0);
  const endpoint = horizontalNeighbors(positionOf(job)).find(point => passablePosition(site, point)); assert.ok(worker); assert.ok(endpoint);
  const path = (current, from, goals) => crewPathToPosition(f.s, current, from, goals);
  worker.job = job.id; job.worker = worker.id;
  for (let trips = 0; job.sources.some(source => quantity(source.items)) && trips < 8; trips++) {
    const source = job.sources.find(source => quantity(source.items)); Object.assign(worker, positionOf(source));
    fetchMaterials(f.s, worker, job, site, path); assert.ok(quantity(worker.carry)); Object.assign(worker, endpoint);
    assert.equal(deliverMaterials(f.s, worker, site, path), true); assert.equal(worker.carry, null);
  }
  assert.equal(job.sources.reduce((sum, source) => sum + quantity(source.items), 0), 0); return worker;
}
function finish(f, job = jobFor(f)) {
  assert.ok(job); const worker = stage(f, job); job.remaining = 0;
  assert.equal((job.kind === 'gather' ? completeGathering : completeWatering)(f.s, worker, job).ok, true);
  completeCultivationOrder(f.s, job);
  f.s.jobs = f.s.jobs.filter(value => value !== job); worker.job = null; job.worker = null; syncResources(f.s);
}
function rejectUnchanged(s, fn) { const before = digest(s), result = fn(); assert.equal(result.ok, false); assert.equal(digest(s), before); }

for (const [label, change] of [
  ['unknown site', args => { args[1] = 'unknown'; }], ['fractional coordinate', args => { args[2] += .5; }],
  ['missing floor', args => { args[8] = 1; }], ['unknown species', args => { args[4] = 'lichen'; }],
  ['nonboolean watering', args => { args[5] = 1; }], ['nonboolean harvest', args => { args[6] = 'yes'; }],
  ['no tending', args => { args[5] = args[6] = false; }], ['invalid priority', args => { args[7] = 2; }],
]) test(`cultivation configuration rejects ${label} atomically`, () => {
  const f = fixture(), args = [f.s, f.site.id, f.tile.x, f.tile.y, f.species, true, true, 3, 0]; change(args);
  rejectUnchanged(f.s, () => configureCultivationOrder(...args)); assert.equal(Object.hasOwn(f.s, 'cultivationOrders'), false);
});

test('configuration requires an existing cultivated patch and pins its planting generation', () => {
  const f = fixture(), wild = f.s.sites.surface.tiles.find(tile => tile.flora?.fungalcap?.origin === 'native');
  rejectUnchanged(f.s, () => configureCultivationOrder(f.s, 'surface', wild.x, wild.y, 'fungalcap', true, true));
  const record = configure(f), nextId = f.s.nextId;
  assert.equal(record.generation, f.patch.generation); assert.equal(record.jobId, null); assert.equal(record.enabled, true);
  const id = record.id; configure(f, false, true, 5); assert.equal(f.record.id, id); assert.equal(f.s.nextId, nextId);
  assert.equal(f.record.water, false); assert.equal(f.record.priority, 5);
  for (const command of [() => setCultivationOrderEnabled(f.s, 'missing', true), () => setCultivationOrderEnabled(f.s, id, 'yes'), () => removeCultivationOrder(f.s, 'missing')]) rejectUnchanged(f.s, command);
});

test('unconfigured beds retain manual behavior and status is detached without events or mutations', () => {
  const f = fixture(), before = digest(f.s); updateCultivationOrders(f.s, ops); assert.equal(digest(f.s), before);
  assert.equal(cultivationOrderAt(f.s, f.site.id, f.tile.x, f.tile.y), null);
  configure(f); startRecording(f.s); const state = digest(f.s), recording = exportRecording(f.s);
  const status = cultivationOrderStatus(f.s, f.record); assert.equal(status.nextKind, 'waterPlant');
  status.enabled = false; status.generation = 'changed'; status.priority = 1;
  assert.equal(digest(f.s), state); assert.equal(exportRecording(f.s), recording); assert.equal(f.record.enabled, true);
});

for (const moisture of [0, 1, 1.000001, 1.5]) test(`automatic watering admits a complete dose only at moisture ${moisture}`, () => {
  const f = boundary(fixture(), { moisture }); configure(f, true, false);
  const before = totalResources(f.s), plant = digest(f.patch), job = schedule(f);
  if (moisture <= CULTIVATION.moistureCapacity - CULTIVATION.waterDose) {
    assert.equal(job?.kind, 'waterPlant'); assert.deepEqual(job.cost, { water: .5 }); assert.equal(cultivationJobValid(f.s, job), true);
  } else { assert.equal(job, undefined); assert.equal(cultivationOrderStatus(f.s, f.record).nextKind, null); }
  assert.equal(digest(f.patch), plant); assert.deepEqual(totalResources(f.s), before);
});

test('mature harvest takes precedence over watering and native completion alone creates food', () => {
  const f = boundary(fixture(), { biomass: 100 }), record = configure(f), before = totalResources(f.s); startRecording(f.s);
  const job = schedule(f); assert.equal(job.kind, 'gather'); assert.equal(gatheringJobValid(f.s, job), true);
  assert.equal(job.plantGeneration, record.generation); assert.equal(f.patch.biomass, 100); assert.deepEqual(totalResources(f.s), before);
  updateCultivationOrders(f.s, ops); assert.equal(f.s.jobs.length, 1); assert.equal(record.jobId, job.id);
  finish(f, job); assert.equal(f.patch.biomass, FLORA.fungalcap.harvestRemainder); assert.equal(record.jobId, null);
  assert.equal(f.tile.drop.food, FLORA.fungalcap.yield); assert.equal(totalResources(f.s).food, before.food + FLORA.fungalcap.yield);
  assert.equal(schedule(f).kind, 'waterPlant');
  const count = events(f.s).filter(event => event.id === 'cultivation.order.completed').length;
  completeCultivationOrder(f.s, job); assert.equal(events(f.s).filter(event => event.id === 'cultivation.order.completed').length, count);
});

test('native watering preserves finite custody through pickup, delivery and completion', () => {
  const f = fixture(), record = configure(f), before = totalResources(f.s), job = schedule(f);
  assert.equal(job.kind, 'waterPlant'); assert.equal(f.patch.moisture, 0); assert.deepEqual(totalResources(f.s), before);
  finish(f, job); close(f.patch.moisture, .5); close(totalResources(f.s).water, before.water);
  assert.equal(record.jobId, null); assert.equal(record.enabled, true); assert.equal(record.stopReason, null);
});

test('tending toggles wait for growth or honor the selected single operation', () => {
  const immature = fixture(); configure(immature, false, true); assert.equal(schedule(immature), undefined);
  assert.equal(cultivationOrderStatus(immature.s, immature.record).state, 'growing');
  const mature = boundary(fixture(), { biomass: 100 }); configure(mature, true, false); assert.equal(schedule(mature).kind, 'waterPlant');
  const sunberry = boundary(fixture({ species: 'sunberry' }), { biomass: 100 }); configure(sunberry, false, true); assert.equal(schedule(sunberry).kind, 'gather');
});

test('same-generation edits pause and removal preserve admitted water work and cargo', () => {
  const f = fixture(), record = configure(f, true, true, 1), first = schedule(f), firstState = digest(first), before = totalResources(f.s);
  configure(f, true, false, 5); assert.equal(record.priority, 5); assert.equal(digest(first), firstState); assert.equal(first.priority, 1);
  assert.equal(setCultivationOrderEnabled(f.s, record.id, false).order, record.id); updateCultivationOrders(f.s, ops);
  assert.equal(record.jobId, first.id); assert.equal(cultivationOrderStatus(f.s, record).state, 'active'); finish(f, first);
  assert.equal(record.enabled, false); assert.equal(record.jobId, null); assert.equal(schedule(f), undefined);
  assert.equal(setCultivationOrderEnabled(f.s, record.id, true).order, record.id); const second = schedule(f); assert.equal(second.priority, 5);
  assert.equal(removeCultivationOrder(f.s, record.id).order, record.id); assert.ok(f.s.jobs.includes(second)); finish(f, second);
  assert.equal(cultivationOrderAt(f.s, f.site.id, f.tile.x, f.tile.y), null); close(totalResources(f.s).water, before.water);
});

test('manual cancellation pauses future tending while valid automatic cancellation can retry', () => {
  const f = fixture(), record = configure(f), first = schedule(f), before = totalResources(f.s);
  cancelJob(f.s, first.id); assert.equal(record.jobId, null); assert.equal(record.enabled, false); assert.equal(record.stopReason, 'job_cancelled');
  assert.deepEqual(totalResources(f.s), before); assert.equal(schedule(f), undefined);
  setCultivationOrderEnabled(f.s, record.id, true); const second = schedule(f); cancelJob(f.s, second.id, true);
  assert.equal(record.jobId, null); assert.equal(record.enabled, true); assert.equal(record.stopReason, null);
  const third = schedule(f); assert.ok(third); assert.notEqual(third.id, second.id);
});

for (const mode of ['missing', 'changed']) test(`${mode} associated work cannot be inferred as completed`, () => {
  const f = fixture(), record = configure(f), job = schedule(f); startRecording(f.s);
  if (mode === 'missing') f.s.jobs = f.s.jobs.filter(value => value !== job); else job.plantSpecies = 'sunberry';
  updateCultivationOrders(f.s, ops);
  assert.equal(record.enabled, false); assert.equal(record.jobId, null); assert.equal(record.stopReason, 'job_cancelled');
  assert.equal(f.patch.moisture, 0); assert.equal(events(f.s).some(event => event.id === 'cultivation.order.completed'), false);
  if (mode === 'changed') assert.ok(f.s.jobs.includes(job), 'unrelated changed work retains its native owner');
});

test('same-species replacement is never silently adopted and active replacement needs reconciliation', () => {
  const f = fixture(), record = configure(f), job = schedule(f), original = record.generation;
  const replacement = `job-${f.s.nextId++}`; f.patch.generation = replacement;
  rejectUnchanged(f.s, () => configureCultivationOrder(f.s, f.site.id, f.tile.x, f.tile.y, f.species, true, true));
  rejectUnchanged(f.s, () => setCultivationOrderEnabled(f.s, record.id, true));
  updateCultivationOrders(f.s, ops); assert.equal(record.stopReason, 'plant_changed'); assert.equal(record.enabled, false); assert.equal(record.generation, original);
  assert.equal(record.jobId, null); assert.equal(f.s.jobs.includes(job), false);
  const sameId = record.id; configure(f); assert.equal(f.record.id, sameId); assert.equal(f.record.generation, replacement); assert.equal(f.record.enabled, true);
});

test('removed beds stop an unlinked policy without inventing a replacement or reservation', () => {
  const f = fixture(), record = configure(f), next = f.s.nextId; delete f.tile.flora[f.species];
  updateCultivationOrders(f.s, ops); assert.equal(record.stopReason, 'plant_changed'); assert.equal(record.enabled, false);
  assert.equal(record.jobId, null); assert.equal(f.s.nextId, next); assert.equal(f.s.jobs.length, 0);
  rejectUnchanged(f.s, () => setCultivationOrderEnabled(f.s, record.id, true));
});

test('manual flora and blocking native work are neither overlapped nor adopted', () => {
  const f = fixture(), manual = order(f.s, f.site.id, f.tile.x, f.tile.y, 'waterPlant', f.species, 0); assert.equal(manual.ok, true);
  configure(f); updateCultivationOrders(f.s, { ...ops, order: () => assert.fail('manual plant work must block admission') });
  assert.equal(f.record.jobId, null); assert.equal(f.s.jobs.length, 1); finish(f, manual.job); assert.equal(f.record.jobId, null);
  const blocking = { id: `job-${f.s.nextId++}`, site: f.site.id, ...positionOf(f.tile), kind: 'repair', building: null };
  f.s.jobs.push(blocking); updateCultivationOrders(f.s, { ...ops, order: () => assert.fail('blocking job must block admission') });
  assert.equal(f.record.jobId, null); assert.equal(cultivationOrderStatus(f.s, f.record).state, 'blocked');
});

for (const mode of ['held water', 'claimed water', 'blocked route']) test(`automatic watering respects ${mode} without mutating its pure status`, () => {
  const f = fixture(); configure(f);
  if (mode === 'held water') setDepotHold(f.s, 'surface', 8, 10, 'water', true);
  if (mode === 'claimed water') { const c = f.s.crew[0]; c.carry = null; c.intent = { type: 'haul', source: 'stock', target: { x: 8, y: 10, z: 0 }, items: { water: f.home.water }, destination: { kind: 'drop', target: positionOf(f.tile) } }; }
  if (mode === 'blocked route') for (const p of horizontalNeighbors(positionOf(f.tile))) { const tile = tileAt(f.site, p); tile.building = 'wall'; tile.hp = 100; }
  const before = digest(f.s), status = cultivationOrderStatus(f.s, f.record); assert.equal(status.state, 'blocked'); assert.equal(digest(f.s), before);
  updateCultivationOrders(f.s, ops); assert.equal(f.record.jobId, null); assert.equal(digest(f.s), before);
});

test('remote work authority and local water sources stay separate from home supplies', () => {
  const f = fixture({ remote: true }), record = configure(f); const job = schedule(f); assert.equal(job.site, 'wreck');
  assert.ok(job.sources.every(source => source.kind === 'imports')); finish(f, job); close(f.patch.moisture, .5);
  f.s.mission = null; const before = digest(f.s); updateCultivationOrders(f.s, ops);
  assert.equal(record.jobId, null); assert.equal(cultivationOrderStatus(f.s, record).state, 'blocked'); assert.equal(digest(f.s), before);
});

test('explicit floor identity keeps an upper planter distinct from its ground bed', () => {
  const f = fixture(), ground = configure(f), site = f.site, food = propagules(f.s, 'sunberry');
  site.levels.push({ z: 1, name: 'Prepared deck' });
  for (let y = 0; y < site.size; y++) for (let x = 0; x < site.size; x++) site.tiles.push({ x, y, z: 1, terrain: 'floor', building: null, hp: 100, drop: null });
  const tile = tileAt(site, { x: f.tile.x, y: f.tile.y, z: 1 }); clearBed(tile, true);
  const patch = plantAt(f.s, site, tile, 'sunberry', food); add(f.home, food);
  const upper = { ...f, tile, patch, species: 'sunberry' }; const record = configure(upper);
  assert.notEqual(record.id, ground.id); assert.equal(cultivationOrderAt(f.s, 'surface', tile.x, tile.y), ground);
  assert.equal(cultivationOrderAt(f.s, 'surface', tile.x, tile.y, 1), record);
  const c = f.s.crew[0], source = tileAt(site, { x: tile.x - 1, y: tile.y, z: 1 }); Object.assign(c, positionOf(source)); source.drop = {};
  move(f.home, source.drop, { water: 1 }); setCultivationOrderEnabled(f.s, ground.id, false);
  const job = schedule(upper); assert.equal(job?.z, 1); assert.equal(job.plantGeneration, patch.generation); assert.ok(job.sources.every(value => value.z === 1));
  finish(upper, job); close(patch.moisture, .5); assert.equal(f.patch.moisture, 0);
});

test('native order admission must return the actual newly admitted matching job', () => {
  for (const mode of ['not installed', 'wrong species', 'wrong floor', 'failure']) {
    const f = fixture(); configure(f);
    updateCultivationOrders(f.s, { ...ops, order: (s, site, x, y, kind, species, z) => {
      const result = order(s, site, x, y, kind, species, z); assert.equal(result.ok, true);
      if (mode === 'not installed') s.jobs = s.jobs.filter(job => job !== result.job);
      if (mode === 'wrong species') result.job.plantSpecies = 'sunberry';
      if (mode === 'wrong floor') result.job.z = 1;
      if (mode === 'failure') result.ok = false;
      return result;
    } });
    assert.equal(f.record.jobId, null);
  }
});

test('dispatch budgets four previews including blocked beds and rotates to ready work', () => {
  const f = fixture(), targets = [];
  // Scheduler selection fixture: these are prepared source descriptors, not a
  // claimed planted-colony save or material completion. Initial probes create
  // no jobs; later blockers use finite native watering reservations.
  const beds = f.site.tiles.filter(tile => tile !== f.tile && !tile.building && !tile.deposit && !tile.fire && ['ground', 'floor'].includes(tile.terrain) &&
    f.s.crew.some(c => crewPathToPosition(f.s, f.site, c, horizontalNeighbors(positionOf(tile))) !== null) &&
    constructionSupplyPreview(f.s, 'surface', tile.x, tile.y, { water: .5 }, tile.z).ready).slice(0, 6);
  assert.equal(beds.length, 6);
  for (const tile of beds) {
    clearBed(tile);
    tile.flora = { fungalcap: { ...f.patch, generation: `job-${f.s.nextId++}` } };
    const result = configureCultivationOrder(f.s, 'surface', tile.x, tile.y, 'fungalcap', true, false); assert.equal(result.ok, true); targets.push(`${tile.x},${tile.y}`);
  }
  const selected = new Set(), rng = f.s.rng, next = f.s.nextId, patches = digest(beds.map(tile => tile.flora));
  for (let tick = 0; tick < 6; tick++) {
    f.s.tick = tick; let attempts = 0;
    updateCultivationOrders(f.s, { ...ops, order: (s, site, x, y) => { attempts++; selected.add(`${x},${y}`); return { ok: false }; } });
    assert.equal(attempts, 4);
  }
  assert.deepEqual([...selected].sort(), [...targets].sort()); assert.equal(f.s.rng, rng); assert.equal(f.s.nextId, next);
  assert.equal(digest(beds.map(tile => tile.flora)), patches); assert.ok(f.s.cultivationOrders.orders.every(record => record.jobId === null));

  // Four real manual watering reservations block the first four records. They
  // remain unlinked to automatic tending and must consume its preview budget.
  const waterBefore = totalResources(f.s).water;
  for (const tile of beds.slice(0, 4)) {
    const result = order(f.s, 'surface', tile.x, tile.y, 'waterPlant', 'fungalcap', tile.z);
    assert.equal(result.ok, true, result.message);
  }
  close(totalResources(f.s).water, waterBefore);
  const manualJobs = digest(f.s.jobs), allocation = f.s.nextId, reached = new Set(), calls = [];
  for (let tick = 6; tick < 12; tick++) {
    f.s.tick = tick; let attempts = 0;
    updateCultivationOrders(f.s, { ...ops, order: (s, site, x, y) => { attempts++; reached.add(`${x},${y}`); return { ok: false }; } });
    calls.push(attempts);
  }
  assert.deepEqual(calls, [0, 1, 2, 2, 2, 1], 'the first four blocked previews use the whole initial window');
  assert.deepEqual([...reached].sort(), targets.slice(4).sort(), 'rotation reaches both later ready beds');
  assert.equal(digest(f.s.jobs), manualJobs); assert.equal(f.s.nextId, allocation); assert.equal(f.s.rng, rng);
  assert.equal(digest(beds.map(tile => tile.flora)), patches); assert.ok(f.s.cultivationOrders.orders.every(record => record.jobId === null));
});

test('registry and allocation limits reject new configuration without state changes', () => {
  const f = fixture(), record = configure(f); f.s.cultivationOrders.orders = Array.from({ length: 256 }, (_, i) => ({ ...record, id: `cultivation-order-${i + 1000}`, x: i % 32, y: Math.floor(i / 32) }));
  rejectUnchanged(f.s, () => configureCultivationOrder(f.s, 'surface', f.tile.x, f.tile.y, f.species, true, true));
  const g = fixture(); g.s.nextId = Number.MAX_SAFE_INTEGER;
  rejectUnchanged(g.s, () => configureCultivationOrder(g.s, 'surface', g.tile.x, g.tile.y, g.species, true, true));
});

test('named tending events carry detached order and physical target context', () => {
  const f = fixture(); startRecording(f.s); const record = configure(f);
  setCultivationOrderEnabled(f.s, record.id, false); setCultivationOrderEnabled(f.s, record.id, true);
  finish(f, schedule(f)); const next = schedule(f); cancelJob(f.s, next.id); removeCultivationOrder(f.s, record.id);
  const recorded = events(f.s);
  for (const name of ['configured', 'enabled', 'scheduled', 'completed', 'stopped', 'removed']) {
    const event = recorded.find(event => event.id === `cultivation.order.${name}`); assert.ok(event, name);
    assert.equal(event.entity, record.id); assert.equal(event.order, record.id); assert.equal(event.site, 'site:surface');
    assert.equal(event.target, tileEntityId('surface', f.tile.x, f.tile.y));
  }
  assert.equal(recorded.find(event => event.id === 'cultivation.order.configured').next.enabled, true);
  assert.equal(record.enabled, false);
});
