import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, loadFreight, unloadFreight, launch, recall, cancelJob } from '../src/simulation.js';
import { startSupplyRun, cancelSupplyRun, supplyRunEvent, supplyRunStatus, updateSupplyRun } from '../src/supply-runs.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { add, extract, quantity, totalResources, syncResources } from '../src/inventory.js';
import { completeFreight, freightStatus } from '../src/freight.js';
import { fetchMaterials, deliverMaterials } from '../src/construction.js';
import { crewPathToPosition, passablePosition } from '../src/navigation.js';
import { horizontalNeighbors, positionOf } from '../src/spatial.js';
import { setPileHold } from '../src/storage.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const ops = { loadFreight, unloadFreight, launch, recall }, crewIds = ['crew-2', 'crew-4'];
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
const home = s => at(s.sites.surface, 8, 10).stock;
const move = (from, to, items) => { const parcel = extract(from, items); assert.ok(parcel); add(to, parcel); };
const begin = (s, returns = undefined, items = { alloy: 1 }) => startSupplyRun(s, 'wreck', crewIds, items, ops, returns);
const jobFor = s => s.jobs.find(job => job.id === s.supplyRun.jobId);

// Synthetic current-hex trip boundaries, not paid launch, transit or endurance
// evidence. All physical freight moves from finite native starting stock. The
// focused commit seam calls native pickup, staging and completion; moving its
// worker to those boundaries is fixture setup, never an automated game action.
function remote(items = { components: 1 }, phase = 'loading_return') {
  const s = currentOutpost(), dock = s.sites.wreck.tiles.find(tile => tile.building === 'dock');
  s.tick = 10;
  s.supplyRun = { id: `supply-${s.nextId++}`, site: 'wreck', crewIds: [...s.mission.crew], items: { alloy: 1 }, phase,
    createdAt: 0, updatedAt: phase === 'unloading' ? 1 : 2, jobId: null, loadedAt: 1, deliveredAt: phase === 'unloading' ? null : 2,
    returnedAt: null, reason: null, returnFreight: { items: { ...items }, loadedAt: null, deliveredAt: null } };
  move(home(s), phase === 'unloading' ? s.shuttle.freight : dock.imports, { alloy: 1 });
  syncResources(s); return s;
}
function commit(s, job = jobFor(s)) {
  assert.ok(job);
  const site = s.sites[job.site], worker = s.crew.find(c => c.site === job.site && c.health > 0);
  const route = (current, from, goals) => crewPathToPosition(s, current, from, goals);
  const endpoint = horizontalNeighbors(positionOf(job)).find(point => passablePosition(site, point));
  assert.ok(worker); assert.ok(endpoint); worker.job = job.id; job.worker = worker.id;
  for (let trips = 0; job.sources.some(source => quantity(source.items)) && trips < 12; trips++) {
    const source = job.sources.find(value => quantity(value.items));
    Object.assign(worker, positionOf(source)); fetchMaterials(s, worker, job, site, route);
    assert.ok(quantity(worker.carry)); Object.assign(worker, endpoint);
    assert.equal(deliverMaterials(s, worker, site, route), true); assert.equal(worker.carry, null);
  }
  assert.equal(job.sources.reduce((total, source) => total + quantity(source.items), 0), 0);
  assert.equal(completeFreight(s, worker, job), true);
  s.jobs = s.jobs.filter(value => value !== job); worker.job = null; job.worker = null; syncResources(s);
}
function loadReturn(s) {
  updateSupplyRun(s, ops); assert.equal(jobFor(s)?.kind, 'loadCargo'); commit(s);
  assert.equal(s.supplyRun.phase, 'returning');
}
function arriveHome(s) {
  // Arrival event injection isolates controller proof checks; root's bounded
  // integration run owns evidence for actual boarding and return travel.
  const ids = [...s.supplyRun.crewIds];
  for (const c of s.crew.filter(c => ids.includes(c.id))) Object.assign(c, { site: 'surface', x: 10, y: 11, z: 0 });
  s.mission = null; s.stats.returned++;
  supplyRunEvent(s, 'expedition.returned', { site: 'site:wreck', crewIds: ids, returnCrewIds: ids, returned: ids });
}

const badManifests = [
  ['null', null], ['empty', {}], ['array', [{ alloy: 1 }]], ['zero', { alloy: 0 }],
  ['negative', { alloy: -1 }], ['NaN', { alloy: NaN }], ['infinite', { alloy: Infinity }],
  ['unknown', { unknown: 1 }], ['discrete fraction', { tools: .5 }], ['metadata', { food: 1, _food: [] }],
  ['over capacity', { alloy: 19 }], ['overflow', { alloy: Number.MAX_VALUE, water: Number.MAX_VALUE }],
  ['inherited', Object.create({ alloy: 1 })], ['symbol', { alloy: 1, [Symbol('extra')]: 1 }],
  ['hidden', Object.defineProperty({}, 'alloy', { value: 1 })],
  ['getter', Object.defineProperty({}, 'alloy', { enumerable: true, get() { throw new Error('must not execute'); } })],
];
for (const [label, items] of badManifests) test(`return admission rejects ${label} before outward reservation`, () => {
  const s = createGame(74219), before = digest(s);
  assert.equal(begin(s, items).ok, false); assert.equal(digest(s), before);
});

test('return admission separates hold legs and detaches optional counts without reserving remote stock', () => {
  const s = createGame(74219), returns = { medicine: 18 }, remoteBefore = digest(s.sites.wreck), stockBefore = totalResources(s);
  startRecording(s);
  assert.equal(begin(s, returns).ok, true);
  assert.equal(jobFor(s).kind, 'loadCargo'); assert.deepEqual(jobFor(s).cost, { alloy: 1 });
  assert.equal(digest(s.sites.wreck), remoteBefore); assert.deepEqual(totalResources(s), stockBefore);
  returns.medicine = 1;
  assert.deepEqual(s.supplyRun.returnFreight, { items: { medicine: 18 }, loadedAt: null, deliveredAt: null });
  const event = events(s).find(event => event.id === 'supply.started');
  assert.deepEqual(event.returnFreight, s.supplyRun.returnFreight);
  const status = supplyRunStatus(s); status.returnFreight.items.medicine = 0;
  assert.equal(s.supplyRun.returnFreight.items.medicine, 18);
});

test('omitted return manifest keeps the legacy record and crew-return completion', () => {
  const homeState = createGame(74219); assert.equal(begin(homeState).ok, true);
  assert.equal(Object.hasOwn(homeState.supplyRun, 'returnFreight'), false);
  const s = remote({}, 'unloading'); delete s.supplyRun.returnFreight;
  updateSupplyRun(s, ops); commit(s); assert.equal(s.supplyRun.phase, 'returning');
  arriveHome(s); assert.equal(s.supplyRun.phase, 'complete'); assert.equal(s.supplyRun.returnedAt, s.tick);
});

test('native custody events require remote loading and physical home unloading before completion', () => {
  const s = remote({ components: 1 }, 'unloading'), before = totalResources(s);
  startRecording(s);
  updateSupplyRun(s, ops); assert.equal(jobFor(s)?.kind, 'unloadCargo'); commit(s);
  assert.equal(s.supplyRun.deliveredAt, 10); assert.equal(s.supplyRun.phase, 'loading_return');
  assert.equal(s.supplyRun.returnFreight.loadedAt, null);
  s.tick++; loadReturn(s);
  assert.equal(s.supplyRun.returnFreight.loadedAt, 11); assert.equal(s.shuttle.freight.components, 1);
  updateSupplyRun(s, ops); assert.equal(s.mission.phase, 'boarding');
  s.tick++; arriveHome(s);
  assert.equal(s.supplyRun.phase, 'unloading_home'); assert.equal(s.supplyRun.returnedAt, 12);
  assert.equal(s.supplyRun.returnFreight.deliveredAt, null);
  updateSupplyRun(s, ops); assert.equal(jobFor(s)?.site, 'surface'); assert.equal(jobFor(s)?.kind, 'unloadCargo');
  assert.equal(s.supplyRun.phase, 'unloading_home'); assert.equal(s.shuttle.freight.components || 0, 0);
  s.tick++; commit(s);
  assert.equal(s.supplyRun.phase, 'complete'); assert.equal(s.supplyRun.returnFreight.deliveredAt, 13);
  assert.equal(s.sites.surface.tiles.find(tile => tile.building === 'shuttle').drop.components, 1);
  assert.deepEqual(totalResources(s), before);
  const proof = events(s).filter(event => ['supply.delivered', 'supply.return_loaded', 'supply.completed'].includes(event.id));
  assert.deepEqual(proof.map(event => event.id), ['supply.delivered', 'supply.return_loaded', 'supply.completed']);
  assert.equal(proof[2].returnFreight.deliveredAt, 13); assert.equal(proof[0].returnFreight.loadedAt, null);
});

for (const [label, change, blocked] of [
  ['missing remote stock', s => { s.supplyRun.returnFreight.items = { medicine: 1 }; }, 'freight_stock'],
  ['held local pile', s => { s.supplyRun.returnFreight.items = { alloy: 2 }; setPileHold(s, 'wreck', 8, 10, 'alloy', true); }, 'freight_stock'],
  ['claimed local source', s => { s.supplyRun.returnFreight.items = { components: 3 }; s.crew.find(c => c.id === 'crew-2').intent = { type: 'haul', source: 'drop', target: { x: 8, y: 10, z: 0 }, items: { components: 1 }, destination: { kind: 'stock', target: { x: 7, y: 10, z: 0 } } }; }, 'freight_stock'],
  ['occupied hold and salvage claims', s => { move(home(s), s.mission.cargo, { alloy: 14 }); s.crew.find(c => c.id === 'crew-2').intent = { type: 'salvage', target: { x: 8, y: 10, z: 0 }, items: { components: 3, alloy: 1 } }; }, 'freight_capacity'],
  ['no local crew access', s => { for (const c of s.crew) c.site = 'surface'; }, 'freight_access'],
]) test(`return loading reports ${label} without borrowing home stock or mutating status`, () => {
  const s = remote(); change(s); syncResources(s);
  const before = digest(s), proof = s.supplyRun.deliveredAt;
  const status = supplyRunStatus(s); assert.equal(status.blocked, blocked); assert.equal(digest(s), before);
  updateSupplyRun(s, ops); assert.equal(digest(s), before); assert.equal(s.supplyRun.deliveredAt, proof);
  assert.equal(s.supplyRun.jobId, null); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
});

test('return loading counts only actual job custody while the outward proof remains fixed', () => {
  const s = remote(), before = totalResources(s); updateSupplyRun(s, ops);
  const job = jobFor(s); assert.equal(job.site, 'wreck'); assert.deepEqual(job.cost, { components: 1 });
  assert.equal(freightStatus(s, 'wreck').reserved, 1); assert.deepEqual(totalResources(s), before);
  assert.equal(s.supplyRun.deliveredAt, 2); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
  assert.match(supplyRunStatus(s).message, /return supplies/);
});

for (const mode of ['cancelled', 'missing', 'spoiled', 'changed']) test(`a ${mode} return load cannot create a loading proof`, () => {
  const s = remote(); updateSupplyRun(s, ops); const job = jobFor(s);
  if (mode === 'cancelled') cancelJob(s, job.id);
  if (mode === 'missing') s.jobs = s.jobs.filter(value => value !== job);
  if (mode === 'spoiled') job.foodSpoiled = 1;
  if (mode === 'changed') job.cost = { components: 2 };
  updateSupplyRun(s, ops);
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, `freight_${mode}`);
  assert.equal(s.supplyRun.deliveredAt, 2); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
  assert.equal(s.supplyRun.returnFreight.deliveredAt, null);
});

for (const mode of ['wrong site', 'wrong kind', 'short cargo']) test(`matching return job with ${mode} cannot prove full loading`, () => {
  const s = remote(); updateSupplyRun(s, ops); const job = jobFor(s);
  supplyRunEvent(s, mode === 'wrong kind' ? 'freight.unloaded' : 'freight.loaded', { entity: job.id, site: mode === 'wrong site' ? 'site:surface' : 'site:wreck', cargo: { components: mode === 'short cargo' ? .5 : 1 } });
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'freight_short');
  assert.equal(s.supplyRun.returnFreight.loadedAt, null); assert.ok(s.jobs.includes(job));
});

test('unrelated freight and absent missions cannot prove loading or home return', () => {
  const s = remote(); updateSupplyRun(s, ops); const before = digest(s.supplyRun);
  supplyRunEvent(s, 'freight.loaded', { entity: 'job-other', site: 'site:wreck', cargo: { components: 1 } });
  assert.equal(digest(s.supplyRun), before);
  s.mission = null; updateSupplyRun(s, ops);
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'mission_missing');
  assert.equal(s.supplyRun.returnedAt, null); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
});

for (const pending of [false, true]) test(`survival recall interrupts incomplete return loading with ${pending ? 'reserved' : 'unreserved'} freight`, () => {
  const s = remote(); if (pending) updateSupplyRun(s, ops);
  const before = totalResources(s), result = recall(s, 'safety_margin');
  assert.equal(result.ok, true); assert.equal(s.mission.phase, 'boarding');
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'safety_recall');
  assert.equal(s.supplyRun.deliveredAt, 2); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
  assert.deepEqual(totalResources(s), before);
});

test('manual recall and explicit cancellation preserve already delivered goods and native work', () => {
  const recalled = remote(); assert.equal(recall(recalled).ok, true);
  assert.equal(recalled.supplyRun.phase, 'interrupted'); assert.equal(recalled.supplyRun.reason, 'manual_override');
  assert.equal(recalled.supplyRun.deliveredAt, 2);
  const s = remote(); updateSupplyRun(s, ops); const job = jobFor(s), before = totalResources(s);
  assert.equal(cancelSupplyRun(s).ok, true); assert.ok(s.jobs.includes(job)); commit(s, job);
  assert.equal(s.supplyRun.phase, 'cancelled'); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
  assert.equal(s.shuttle.freight.components, 1); assert.deepEqual(totalResources(s), before);
});

test('short return cargo interrupts travel instead of creating a home delivery', () => {
  const s = remote(); loadReturn(s); move(s.shuttle.freight, at(s.sites.wreck, 8, 10).drop, { components: 1 });
  updateSupplyRun(s, ops); assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'freight_short');
  assert.equal(s.supplyRun.returnedAt, null); assert.equal(s.supplyRun.returnFreight.deliveredAt, null);
});

for (const mode of ['absent', 'dead', 'other site']) test(`return arrival requires every selected living crew member: ${mode}`, () => {
  const s = remote(); loadReturn(s); const ids = [...s.supplyRun.crewIds];
  for (const c of s.crew.filter(c => ids.includes(c.id))) c.site = 'surface';
  if (mode === 'dead') s.crew.find(c => c.id === ids[0]).health = 0;
  if (mode === 'other site') s.crew.find(c => c.id === ids[0]).site = 'wreck';
  supplyRunEvent(s, 'expedition.returned', { site: 'site:wreck', crewIds: ids, returnCrewIds: ids, returned: mode === 'absent' ? ids.slice(1) : ids });
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'crew_unavailable');
  assert.equal(s.supplyRun.returnedAt, null); assert.equal(s.supplyRun.returnFreight.deliveredAt, null);
});

for (const mode of ['cancelled', 'missing', 'short', 'new departure']) test(`home unloading cannot complete after ${mode}`, () => {
  const s = remote(); loadReturn(s); arriveHome(s); updateSupplyRun(s, ops); const job = jobFor(s);
  if (mode === 'cancelled') cancelJob(s, job.id);
  if (mode === 'missing') s.jobs = s.jobs.filter(value => value !== job);
  if (mode === 'short') supplyRunEvent(s, 'freight.unloaded', { entity: job.id, site: 'site:surface', cargo: {} });
  if (mode === 'new departure') supplyRunEvent(s, 'expedition.preparation.started', { site: 'site:wreck', crewIds: [...s.supplyRun.crewIds] });
  updateSupplyRun(s, ops);
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.returnedAt, 10);
  assert.equal(s.supplyRun.returnFreight.loadedAt, 10); assert.equal(s.supplyRun.returnFreight.deliveredAt, null);
});
