import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, loadFreight, unloadFreight, launch, recall, cancelJob, cancelDeparture } from '../src/simulation.js';
import { startSupplyRun, cancelSupplyRun, supplyRunEvent, supplyRunStatus, updateSupplyRun } from '../src/supply-runs.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { quantity, totalResources, syncResources } from '../src/inventory.js';
import { completeFreight } from '../src/freight.js';
import { fetchMaterials, deliverMaterials } from '../src/construction.js';
import { crewPathToPosition, passablePosition } from '../src/navigation.js';
import { horizontalNeighbors, positionOf } from '../src/spatial.js';
import { setPileHold } from '../src/storage.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const ops = { loadFreight, unloadFreight, launch, recall }, crewIds = ['crew-2', 'crew-4'];
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const begin = (s, returns, items = {}) => startSupplyRun(s, 'wreck', crewIds, items, ops, returns);
const jobFor = s => s.jobs.find(job => job.id === s.supplyRun.jobId);
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
const noOutwardProof = s => { assert.equal(s.supplyRun.loadedAt, null); assert.equal(s.supplyRun.deliveredAt, null); assert.deepEqual(s.supplyRun.items, {}); };
const trip = s => ({ site: 'site:wreck', crewIds: [...s.supplyRun.crewIds], returnCrewIds: [...s.supplyRun.crewIds] });

// Synthetic current-hex arrival/return boundaries, not paid travel evidence.
// currentOutpost moves finite original home stock to a remote pile. Native
// pickup/staging/completion below proves freight custody only; root owns the
// bounded whole pickup journey with ordinary crew movement and transit.
function remote(items = { components: 1 }) {
  const s = currentOutpost(); s.tick = 10;
  s.supplyRun = { id: `supply-${s.nextId++}`, site: 'wreck', crewIds: [...s.mission.crew], items: {}, phase: 'outbound',
    createdAt: 0, updatedAt: 1, jobId: null, loadedAt: null, deliveredAt: null, returnedAt: null, reason: null,
    returnFreight: { items: { ...items }, loadedAt: null, deliveredAt: null }, pickupTrip: { arrivedAt: null } };
  return s;
}
function arrive(s) { supplyRunEvent(s, 'expedition.arrived', trip(s)); assert.equal(s.supplyRun.phase, 'loading_return'); }
function commit(s) {
  const job = jobFor(s); assert.ok(job);
  const site = s.sites[job.site], worker = s.crew.find(c => c.site === job.site && c.health > 0);
  const endpoint = horizontalNeighbors(positionOf(job)).find(point => passablePosition(site, point));
  const route = (current, from, goals) => crewPathToPosition(s, current, from, goals);
  assert.ok(worker); assert.ok(endpoint); worker.job = job.id; job.worker = worker.id;
  for (let trips = 0; job.sources.some(source => quantity(source.items)) && trips < 12; trips++) {
    const source = job.sources.find(value => quantity(value.items)); Object.assign(worker, positionOf(source));
    fetchMaterials(s, worker, job, site, route); assert.ok(quantity(worker.carry)); Object.assign(worker, endpoint);
    assert.equal(deliverMaterials(s, worker, site, route), true); assert.equal(worker.carry, null);
  }
  assert.equal(job.sources.reduce((sum, source) => sum + quantity(source.items), 0), 0);
  assert.equal(completeFreight(s, worker, job), true);
  s.jobs = s.jobs.filter(value => value !== job); worker.job = null; job.worker = null; syncResources(s);
}
function loaded(s) { arrive(s); updateSupplyRun(s, ops); commit(s); assert.equal(s.supplyRun.phase, 'returning'); }
function home(s) {
  for (const c of s.crew.filter(c => s.supplyRun.crewIds.includes(c.id))) Object.assign(c, { site: 'surface', x: 10, y: 11, z: 0 });
  s.mission = null; s.stats.returned++;
  supplyRunEvent(s, 'expedition.returned', { ...trip(s), returned: [...s.supplyRun.crewIds] });
}

for (const [label, returns] of [
  ['omitted', undefined], ['null', null], ['empty', {}], ['zero', { alloy: 0 }], ['negative', { alloy: -1 }],
  ['unknown', { unknown: 1 }], ['fractional item', { tools: .5 }], ['nonfinite', { alloy: Infinity }],
  ['over capacity', { alloy: 19 }], ['getter', Object.defineProperty({}, 'alloy', { enumerable: true, get() { throw Error('must not evaluate'); } })],
]) test(`empty outward admission rejects ${label} return manifest atomically`, () => {
  const s = createGame(74219), before = digest(s);
  assert.equal(begin(s, returns).ok, false); assert.equal(digest(s), before);
});

for (const [label, items] of [
  ['null', null], ['array', []], ['foreign prototype', Object.create({})], ['symbol field', { [Symbol('cargo')]: 1 }],
  ['hidden field', Object.defineProperty({}, 'alloy', { value: 1 })], ['zero field', { alloy: 0 }],
]) test(`pickup outward manifest must be exactly empty: ${label}`, () => {
  const s = createGame(74219), before = digest(s);
  assert.equal(begin(s, { components: 1 }, items).ok, false); assert.equal(digest(s), before);
});

test('pickup admission creates preparation intent without outward reservation or false cargo proof', () => {
  const s = createGame(74219), returns = { components: 1 }, before = totalResources(s), jobs = digest(s.jobs), nextId = s.nextId;
  startRecording(s); assert.equal(begin(s, returns, Object.create(null)).ok, true);
  assert.equal(s.nextId, nextId + 1); assert.equal(digest(s.jobs), jobs); assert.deepEqual(totalResources(s), before);
  assert.equal(s.supplyRun.phase, 'preparing'); assert.equal(s.supplyRun.jobId, null);
  assert.deepEqual(s.supplyRun.pickupTrip, { arrivedAt: null }); assert.equal(s.departure, null); assert.equal(s.mission, null);
  assert.equal(quantity(s.shuttle.freight), 0); noOutwardProof(s);
  returns.components = 9; assert.equal(s.supplyRun.returnFreight.items.components, 1);
  const event = events(s).find(event => event.id === 'supply.started');
  assert.equal(event.next, 'preparing'); assert.equal(event.job, null); assert.deepEqual(event.pickupTrip, { arrivedAt: null });
  assert.equal(events(s).some(event => event.id === 'freight.ordered' || event.id === 'supply.delivered'), false);
  const status = supplyRunStatus(s); status.pickupTrip.arrivedAt = 1;
  assert.equal(s.supplyRun.pickupTrip.arrivedAt, null); assert.match(status.message, /collect remote supplies/);
});

test('pickup preparation uses ordinary paid service loading with no outward freight job', () => {
  const s = createGame(74219); assert.equal(begin(s, { components: 1 }).ok, true);
  const before = totalResources(s); updateSupplyRun(s, ops);
  assert.ok(s.departure); assert.deepEqual(s.departure.crew, crewIds);
  assert.ok(s.jobs.some(job => job.kind === 'loadShuttle')); assert.equal(s.jobs.some(job => job.kind === 'loadCargo'), false);
  assert.deepEqual(totalResources(s), before); assert.equal(s.supplyRun.jobId, null); noOutwardProof(s);
  assert.equal(cancelDeparture(s).ok, true); assert.equal(s.supplyRun.phase, 'interrupted');
  assert.equal(s.supplyRun.reason, 'manual_override'); assert.equal(s.supplyRun.pickupTrip.arrivedAt, null);
});

for (const mode of ['damaged home terminal', 'pending freight', 'busy shuttle', 'unavailable crew']) test(`pickup admission preserves native ${mode} restriction`, () => {
  const s = createGame(74219);
  if (mode === 'damaged home terminal') s.sites.surface.tiles.find(tile => tile.building === 'shuttle').hp = 0;
  if (mode === 'pending freight') assert.equal(loadFreight(s, { alloy: 1 }).ok, true);
  if (mode === 'busy shuttle') assert.equal(launch(s, 'wreck', crewIds).ok, true);
  if (mode === 'unavailable crew') s.crew.find(c => c.id === crewIds[0]).health = 10;
  const before = digest(s); assert.equal(begin(s, { components: 1 }).ok, false); assert.equal(digest(s), before);
});

test('nonempty outward orders retain the116 record and native loading phase', () => {
  const s = createGame(74219); assert.equal(begin(s, { components: 1 }, { alloy: 1 }).ok, true);
  assert.equal(Object.hasOwn(s.supplyRun, 'pickupTrip'), false); assert.equal(s.supplyRun.phase, 'loading');
  assert.equal(jobFor(s).kind, 'loadCargo'); assert.deepEqual(jobFor(s).cost, { alloy: 1 });
});

test('matched native departure and arrival advance pickup without an outward unloading event', () => {
  const s = createGame(74219); assert.equal(begin(s, { components: 1 }).ok, true); startRecording(s);
  supplyRunEvent(s, 'expedition.departed', trip(s)); assert.equal(s.supplyRun.phase, 'outbound'); noOutwardProof(s);
  assert.equal(s.supplyRun.pickupTrip.arrivedAt, null); s.tick = 5;
  supplyRunEvent(s, 'expedition.arrived', trip(s));
  assert.equal(s.supplyRun.phase, 'loading_return'); assert.equal(s.supplyRun.pickupTrip.arrivedAt, 5); noOutwardProof(s);
  const recorded = events(s); assert.equal(recorded.filter(event => event.id === 'supply.pickup_arrived').length, 1);
  assert.equal(recorded.some(event => event.id === 'supply.delivered' || event.id === 'freight.unloaded'), false);
  assert.equal(recorded.find(event => event.id === 'supply.pickup_arrived').pickupTrip.arrivedAt, 5);
});

for (const mode of ['wrong crew', 'wrong site', 'wrong phase']) test(`pickup arrival rejects ${mode} without inventing proof`, () => {
  const s = remote(), details = trip(s);
  if (mode === 'wrong crew') details.crewIds.reverse();
  if (mode === 'wrong site') details.site = 'site:solar';
  if (mode === 'wrong phase') s.supplyRun.phase = 'preparing';
  supplyRunEvent(s, 'expedition.arrived', details);
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.pickupTrip.arrivedAt, null); noOutwardProof(s);
});

test('pickup native custody continues through return and home unload with outward proofs permanently null', () => {
  const s = remote(), before = totalResources(s); startRecording(s); arrive(s); noOutwardProof(s);
  assert.match(supplyRunStatus(s).message, /Arrived for pickup/);
  s.tick = 12; updateSupplyRun(s, ops); assert.equal(jobFor(s).kind, 'loadCargo'); assert.equal(jobFor(s).site, 'wreck');
  assert.equal(s.supplyRun.pickupTrip.arrivedAt, 10); assert.equal(s.supplyRun.updatedAt, 12);
  commit(s); assert.equal(s.supplyRun.returnFreight.loadedAt, 12); noOutwardProof(s);
  assert.equal(recall(s, 'safety_margin').ok, true); assert.equal(s.supplyRun.phase, 'returning'); assert.equal(s.mission.phase, 'boarding');
  s.tick = 13; home(s); assert.equal(s.supplyRun.phase, 'unloading_home'); assert.equal(s.supplyRun.returnedAt, 13); noOutwardProof(s);
  assert.equal(s.supplyRun.returnFreight.deliveredAt, null);
  s.tick = 14; updateSupplyRun(s, ops); assert.equal(jobFor(s).kind, 'unloadCargo'); assert.equal(jobFor(s).site, 'surface');
  commit(s); assert.equal(s.supplyRun.phase, 'complete'); assert.equal(s.supplyRun.returnFreight.deliveredAt, 14); noOutwardProof(s);
  assert.deepEqual(totalResources(s), before); assert.match(supplyRunStatus(s).message, /^Pickup freight unloaded/);
  const recorded = events(s);
  assert.deepEqual(recorded.filter(event => ['supply.pickup_arrived', 'supply.return_loaded', 'supply.completed'].includes(event.id)).map(event => event.id), ['supply.pickup_arrived', 'supply.return_loaded', 'supply.completed']);
  assert.equal(recorded.some(event => event.id === 'supply.delivered' || event.id === 'freight.unloaded' && event.site === 'site:wreck'), false);
});

for (const mode of ['missing stock', 'held pile', 'no access']) test(`pickup reports ${mode} after arrival without borrowing home goods`, () => {
  const s = remote(mode === 'missing stock' ? { medicine: 1 } : { components: 1 }); arrive(s);
  if (mode === 'held pile') setPileHold(s, 'wreck', 8, 10, 'components', true);
  if (mode === 'no access') for (const c of s.crew) c.site = 'surface';
  const before = digest(s), status = supplyRunStatus(s);
  assert.equal(status.blocked, mode === 'no access' ? 'freight_access' : 'freight_stock'); assert.equal(digest(s), before);
  updateSupplyRun(s, ops); assert.equal(digest(s), before); assert.equal(s.supplyRun.returnFreight.loadedAt, null); noOutwardProof(s);
});

for (const pending of [false, true]) test(`pickup safety recall before loading interrupts ${pending ? 'reserved' : 'unreserved'} freight`, () => {
  const s = remote(); arrive(s); if (pending) updateSupplyRun(s, ops);
  const before = totalResources(s); assert.equal(recall(s, 'safety_margin').ok, true);
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'safety_recall');
  assert.equal(s.supplyRun.pickupTrip.arrivedAt, 10); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
  assert.deepEqual(totalResources(s), before); noOutwardProof(s);
});

test('outbound safety recall preserves an absent pickup arrival and ordinary return travel', () => {
  const s = remote(); s.mission.phase = 'outbound'; s.mission.remaining = 22;
  for (const c of s.crew.filter(c => s.supplyRun.crewIds.includes(c.id))) c.site = 'transit';
  assert.equal(recall(s, 'safety_margin').ok, true); assert.equal(s.mission.phase, 'returning');
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'safety_recall');
  assert.equal(s.supplyRun.pickupTrip.arrivedAt, null); noOutwardProof(s);
});

test('manual recall before pickup loading and cancelling preparation retain native authority', () => {
  const s = remote(); arrive(s); assert.equal(recall(s).ok, true);
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'manual_override');
  assert.equal(s.mission.phase, 'boarding'); assert.equal(s.supplyRun.pickupTrip.arrivedAt, 10); noOutwardProof(s);
  const preparing = createGame(74219); assert.equal(begin(preparing, { components: 1 }).ok, true);
  const jobs = digest(preparing.jobs); assert.equal(cancelSupplyRun(preparing).ok, true);
  assert.equal(preparing.supplyRun.phase, 'cancelled'); assert.equal(digest(preparing.jobs), jobs);
  assert.equal(preparing.supplyRun.pickupTrip.arrivedAt, null); noOutwardProof(preparing);
});

test('cancellation and missing native work cannot supply pickup completion proof', () => {
  const cancelled = remote(); arrive(cancelled); updateSupplyRun(cancelled, ops); const job = jobFor(cancelled);
  assert.equal(cancelSupplyRun(cancelled).ok, true); assert.ok(cancelled.jobs.includes(job)); commit(cancelled);
  assert.equal(cancelled.supplyRun.phase, 'cancelled'); assert.equal(cancelled.supplyRun.returnFreight.loadedAt, null); noOutwardProof(cancelled);
  const missing = remote(); arrive(missing); updateSupplyRun(missing, ops); missing.jobs = missing.jobs.filter(job => job !== jobFor(missing));
  updateSupplyRun(missing, ops); assert.equal(missing.supplyRun.reason, 'freight_missing'); assert.equal(missing.supplyRun.returnFreight.loadedAt, null);
  const nativeCancel = remote(); arrive(nativeCancel); updateSupplyRun(nativeCancel, ops); cancelJob(nativeCancel, nativeCancel.supplyRun.jobId);
  assert.equal(nativeCancel.supplyRun.reason, 'freight_cancelled'); assert.equal(nativeCancel.supplyRun.returnFreight.loadedAt, null);
});

test('missing arrival and missing crew-return events never become pickup success', () => {
  const s = remote(); s.mission = null; updateSupplyRun(s, ops);
  assert.equal(s.supplyRun.reason, 'mission_missing'); assert.equal(s.supplyRun.pickupTrip.arrivedAt, null);
  const returned = remote(); loaded(returned); returned.mission = null; updateSupplyRun(returned, ops);
  assert.equal(returned.supplyRun.reason, 'mission_missing'); assert.equal(returned.supplyRun.returnedAt, null);
  assert.equal(returned.supplyRun.returnFreight.deliveredAt, null); noOutwardProof(returned);
});
