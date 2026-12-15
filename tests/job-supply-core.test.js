import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { JOB_SUPPLY_RULES, jobSupplyAssistanceEnabled, setJobSupplyAssistance, jobSupplyStatus } from '../src/job-supply.js';
import { jobSupplyCandidate, assistJobSupplies, deliverMaterials, cancelMaterials, dropCarriedMaterials, materialsReady } from '../src/construction.js';
import { haul } from '../src/industry.js';
import { initializeStorage, totalResources, syncResources } from '../src/inventory.js';
import { tileAt, positionOf, horizontalNeighbors } from '../src/spatial.js';
import { startRecording, exportRecording } from '../src/telemetry.js';
import { createCrewArea, paintCrewArea, assignCrewAreas, setCrewShelter } from '../src/crew-areas.js';

// Synthetic logistics boundaries, not a successful native colony journey.
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
function fixture(amount = 18) {
  const s = createGame(1351), site = s.sites.surface; s.jobs = [];
  for (const current of Object.values(s.sites)) for (const t of current.tiles) {
    if (t.stock) t.stock = {}; if (t.imports) t.imports = {}; t.drop = null;
    if (t.sanitary) t.sanitary.output = {};
    if (t.machine) Object.assign(t.machine, { input: {}, output: {}, batch: {}, enabled: false });
  }
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 17; x++) {
    const t = tileAt(site, { x, y, z: 0 }); Object.assign(t, { terrain: 'floor', building: null, hp: 100 });
    for (const key of ['deposit', 'fire', 'verticalLink', 'cable', 'pipe', 'waterPipe', 'machine', 'sanitary']) delete t[key];
  }
  const source = tileAt(site, { x: 10, y: 11, z: 0 }), target = tileAt(site, { x: 13, y: 13, z: 0 });
  for (const c of s.crew) Object.assign(c, { site: 'surface', ...positionOf(source), health: 100, oxygen: 100, hunger: 100, hydration: 100, energy: 100, thermalStress: 0, carry: null, delivery: null, intent: null, job: null });
  const job = { id: `job-${s.nextId++}`, site: 'surface', ...positionOf(target), kind: 'build', building: 'floor', cost: { alloy: amount }, sources: [{ ...positionOf(source), kind: 'drop', items: { alloy: amount } }], materials: {}, work: 3, remaining: 3, worker: s.crew[0].id, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  s.jobs.push(job); s.crew[0].job = job.id; setJobSupplyAssistance(s, true); syncResources(s);
  return { s, site, source, target, job, owner: s.crew[0], c: s.crew[1], other: s.crew[2] };
}
function pickup(f, c = f.c) { const candidate = jobSupplyCandidate(f.s, c, f.site); assert.ok(candidate); assert.equal(assistJobSupplies(f.s, c, f.site, candidate), true); }
function stage(f, c = f.c) { Object.assign(c, horizontalNeighbors(positionOf(f.target))[0]); assert.equal(deliverMaterials(f.s, c, f.site), true); }
function depot(f, priority = 3) {
  const t = tileAt(f.site, { x: 12, y: 11, z: 0 }); t.building = 'stockpile'; delete t.storage; initializeStorage(t); t.stock = {}; t.storage.priority = priority; return t;
}

test('supply policy defaults absent and strict boolean changes emit once without touching custody', () => {
  const f = fixture(); delete f.s.jobSupplyAssistance;
  assert.deepEqual(JOB_SUPPLY_RULES, { schema: 1, defaultEnabled: false, ephemeralPickupPlanning: true, ordinaryHaulingWinsTies: true });
  startRecording(f.s); const before = JSON.stringify(f.s);
  assert.equal(jobSupplyAssistanceEnabled(f.s), false); assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null);
  assert.equal(setJobSupplyAssistance(f.s, false).ok, true); assert.equal(JSON.stringify(f.s), before);
  for (const value of [null, 1, 'true', {}, []]) assert.equal(setJobSupplyAssistance(f.s, value).ok, false);
  assert.equal(JSON.stringify(f.s), before);
  setJobSupplyAssistance(f.s, true); setJobSupplyAssistance(f.s, true); setJobSupplyAssistance(f.s, false);
  assert.equal(Object.hasOwn(f.s, 'jobSupplyAssistance'), false); assert.equal(JSON.stringify(f.s), before);
  assert.deepEqual(events(f.s).filter(e => e.id === 'logistics.job_supplies.changed').map(e => [e.previous, e.next]), [[false, true], [true, false]]);
});

test('status and helper planning are detached pure views of physical custody', () => {
  const f = fixture(), before = JSON.stringify(f.s), status = jobSupplyStatus(f.s, f.job), candidate = jobSupplyCandidate(f.s, f.c, f.site);
  assert.equal(status.eligible, true); assert.deepEqual(status.reserved, { alloy: 18 }); assert.deepEqual(status.staged, {}); assert.deepEqual(status.inTransit, {});
  status.reserved.alloy = 999; status.carrierIds.push('bad'); candidate.pickup.x = 0; candidate.delivery.target.x = 0; candidate.goals[0].x = 0;
  assert.equal(JSON.stringify(f.s), before); assert.equal(f.c.intent, null); assert.equal(f.c.job, null);
  assert.equal(jobSupplyStatus(f.s, { ...f.job }).eligible, false);
});

test('two helpers take disjoint six-unit parcels and stage them without taking work ownership', () => {
  const f = fixture(), before = totalResources(f.s), first = jobSupplyCandidate(f.s, f.c, f.site), second = jobSupplyCandidate(f.s, f.other, f.site);
  assert.equal(assistJobSupplies(f.s, f.c, f.site, first), true); assert.equal(assistJobSupplies(f.s, f.other, f.site, second), true);
  assert.deepEqual(jobSupplyStatus(f.s, f.job), { enabled: true, eligible: true, reserved: { alloy: 6 }, inTransit: { alloy: 12 }, staged: {}, carrierIds: [f.c.id, f.other.id] });
  assert.equal(f.c.job, null); assert.equal(f.other.job, null); assert.equal(f.job.worker, f.owner.id); assert.equal(f.job.remaining, 3); assert.equal(materialsReady(f.job), false);
  stage(f); stage(f, f.other); assert.equal(f.job.materials.alloy, 12); assert.equal(materialsReady(f.job), false);
  // Like stage(), prepare this synthetic custody boundary at its actual cell;
  // one approach step from the destination is not a completed pickup.
  Object.assign(f.c, positionOf(f.source)); pickup(f); stage(f);
  assert.equal(materialsReady(f.job), true); assert.equal(f.job.remaining, 3); assert.deepEqual(totalResources(f.s), before);
});

test('ephemeral approaches move at most one native step and make no saved pickup claim', () => {
  const f = fixture(); Object.assign(f.c, { x: 16, y: 15 }); const old = positionOf(f.c), candidate = jobSupplyCandidate(f.s, f.c, f.site);
  assert.ok(candidate.path.length > 1); assert.equal(assistJobSupplies(f.s, f.c, f.site, candidate), true);
  assert.ok([old, candidate.path[0]].some(p => JSON.stringify(p) === JSON.stringify(positionOf(f.c))));
  assert.equal(f.c.intent, null); assert.equal(f.c.carry, null); assert.equal(f.c.job, null); assert.equal(f.job.sources[0].items.alloy, 18);
});

test('stale candidates cannot duplicate exhausted or cancelled cargo or alter owner blockage', () => {
  const f = fixture(6), candidate = jobSupplyCandidate(f.s, f.other, f.site); f.job.blockedReason = 'Owner observation'; pickup(f);
  assert.equal(assistJobSupplies(f.s, f.other, f.site, candidate), false); assert.equal(f.other.carry, null); assert.equal(f.job.blockedReason, 'Owner observation');
  cancelMaterials(f.s, f.job); f.s.jobs = []; assert.equal(f.c.delivery, null); assert.equal(f.c.carry.alloy, 6);
  assert.equal(assistJobSupplies(f.s, f.other, f.site, candidate), false); assert.equal(f.other.carry, null);
});

test('disablement and Hauling duty changes stop new pickups while paid carried cargo still stages', () => {
  const f = fixture(); pickup(f); const parcel = structuredClone(f.c.carry); setJobSupplyAssistance(f.s, false); f.c.labors.hauling = false;
  assert.equal(jobSupplyCandidate(f.s, f.other, f.site), null); stage(f); assert.deepEqual(f.job.materials, parcel); assert.equal(f.job.worker, f.owner.id);
});

test('death or native setdown returns helper cargo to the same job reservation', () => {
  const f = fixture(), before = totalResources(f.s); pickup(f); dropCarriedMaterials(f.s, f.c);
  assert.equal(f.c.carry, null); assert.equal(f.c.delivery, null); assert.equal(f.job.sources.length, 2); assert.deepEqual(totalResources(f.s), before);
  assert.deepEqual(jobSupplyStatus(f.s, f.job).reserved, { alloy: 18 });
});

test('ordinary hauling wins priority ties while a higher-priority paid job can win', () => {
  for (const priority of [1, 3, 5]) {
    const f = fixture(); depot(f, 3); f.source.drop = { ore: 2 }; f.job.priority = priority;
    assert.equal(haul(f.s, f.c, f.site), true);
    assert.equal(f.c.delivery?.kind, priority > 3 ? 'job' : 'stock');
    assert.equal(f.job.sources[0].items.alloy, priority > 3 ? 12 : 18);
  }
});

test('automatic life-support input priority five beats an equally urgent paid job', () => {
  const f = fixture(), store = depot(f, 1), target = tileAt(f.site, { x: 14, y: 11, z: 0 });
  store.stock = { air: 6 }; Object.assign(f.c, positionOf(store)); target.building = 'scrubber'; initializeStorage(target); target.machine.enabled = true; f.job.priority = 5;
  assert.equal(haul(f.s, f.c, f.site), true); assert.equal(f.c.delivery?.kind, 'input'); assert.deepEqual(f.c.delivery.target, positionOf(target)); assert.equal(f.job.sources[0].items.alloy, 18);
});

test('an existing ordinary haul pickup promise is retained ahead of later high-priority jobs', () => {
  const f = fixture(), store = depot(f, 1); f.job.priority = 5; f.source.drop = { ore: 2 };
  f.c.intent = { type: 'haul', target: positionOf(f.source), source: 'drop', items: { ore: 2 }, destination: { kind: 'stock', target: positionOf(store) } };
  assert.equal(haul(f.s, f.c, f.site), true); assert.equal(f.c.delivery.kind, 'stock'); assert.equal(f.c.carry.ore, 2); assert.equal(f.job.sources[0].items.alloy, 18);
});

test('helper ranking uses parent priority then stable job order then source distance', () => {
  const f = fixture(), later = { ...structuredClone(f.job), id: `job-${f.s.nextId++}`, priority: 5 };
  f.s.jobs.push(later); assert.equal(jobSupplyCandidate(f.s, f.c, f.site).jobId, later.id);
  later.priority = 3; f.job.sources.unshift({ x: 16, y: 15, z: 0, kind: 'drop', items: { alloy: 1 } });
  const candidate = jobSupplyCandidate(f.s, f.c, f.site); assert.equal(candidate.jobId, f.job.id); assert.equal(candidate.sourceIndex, 1);
});

test('native readiness, shifts, traversals, boarding and assigned custody prevent helper selection', () => {
  const changes = [c => c.health = 0, c => c.oxygen = 0, c => c.energy = 0, c => c.hunger = 0, c => c.hydration = 0, c => c.thermalStress = 50,
    c => c.labors.hauling = false, c => c.life.policy = 'rest', c => c.workShift = 'night', c => c.intent = { type: 'rest' }, c => c.job = 'job-other',
    c => c.carry = { ore: 1 }, c => c.airlockTraversal = {}, c => c.rescue = {}, c => c.medical.bed = { site: 'surface', x: 10, y: 11, z: 0 }];
  for (const change of changes) { const f = fixture(); change(f.c); assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null, change.toString()); }
  const f = fixture(); f.s.departure = { stage: 'boarding', crew: [f.c.id] }; assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null);
  f.s.departure = null; f.s.mission = { phase: 'boarding', site: 'surface', returnCrew: [f.c.id] }; assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null);
});

test('helpers obey actual destination work area, shelter and site authority', () => {
  const f = fixture(); f.c.areaPolicy = { workArea: 'missing' }; assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null); delete f.c.areaPolicy;
  const area = createCrewArea(f.s, 'surface', 'Supplied work'); assert.equal(area.ok, true);
  assert.equal(paintCrewArea(f.s, area.areaId, [positionOf(f.target)], true).ok, true);
  assert.equal(assignCrewAreas(f.s, f.c.id, area.areaId, area.areaId).ok, true); assert.ok(jobSupplyCandidate(f.s, f.c, f.site));
  assert.equal(setCrewShelter(f.s, [f.c.id], true).ok, true); assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null);
  assert.equal(setCrewShelter(f.s, [f.c.id], false).ok, true); assert.equal(assignCrewAreas(f.s, f.c.id, null, null).ok, true);
  f.c.site = 'transit'; assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null); f.c.site = 'surface';
  const remote = structuredClone(f.site); remote.id = 'supply-test'; f.s.sites[remote.id] = remote; f.c.site = remote.id; f.job.site = remote.id;
  assert.equal(jobSupplyCandidate(f.s, f.c, remote), null); f.s.mission = { site: remote.id, phase: 'working', crew: [f.c.id], returnCrew: [f.c.id] };
  assert.ok(jobSupplyCandidate(f.s, f.c, remote)); assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null);
});

test('specialized jobs and empty or detached paid work cannot attract helpers', () => {
  for (const kind of ['operate', 'relocateItem', 'relocateResource', 'animalButcher', 'animalLead', 'animalDiscard', 'mine', 'unloadShuttle']) {
    const f = fixture(); f.job.kind = kind; assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null, kind);
  }
  const f = fixture(); f.job.cost = {}; assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null); f.job.cost = { alloy: 18 }; f.job.remaining = 0; assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null);
});

test('source and staging routes retain deck coordinates and require a real vertical connection', () => {
  const f = fixture(); f.site.levels.push({ z: 1, name: 'Supply test deck' }); f.site.tiles.push(...f.site.tiles.map(t => ({ ...structuredClone(t), z: 1 })));
  f.job.z = 1; assert.equal(jobSupplyCandidate(f.s, f.c, f.site), null);
  const link = { id: 'vertical-135', kind: 'stairwell', lower: positionOf(f.source), upper: { ...positionOf(f.source), z: 1 }, hp: 100, mode: 'auto', openUntil: 0 };
  f.site.verticalLinks.push(link); for (const p of [link.lower, link.upper]) tileAt(f.site, p).verticalLink = link.id;
  const candidate = jobSupplyCandidate(f.s, f.c, f.site); assert.ok(candidate); assert.equal(candidate.delivery.target.z, 1); assert.ok(candidate.goals.every(p => p.z === 1)); assert.ok(candidate.deliveryPath.some(p => p.z === 1));
  pickup(f); assert.equal(f.c.delivery.target.z, 1); assert.equal(f.job.materials.alloy, undefined);
});
