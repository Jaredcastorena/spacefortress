import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, pathTo } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { haul } from '../src/industry.js';
import { haulSalvage } from '../src/expedition.js';
import { startRecording, exportRecording } from '../src/telemetry.js';
import {
  createCrewArea, renameCrewArea, paintCrewArea, fillCrewAreaRoom, removeCrewArea,
  assignCrewAreas, setCrewShelter, crewAreaById, crewAreaStatus, shelterActiveHere,
  crewWorkAreaStatus, crewJobAreaStatus, crewHaulAreaStatus, cancelCrewAreaPickup,
  releaseCrewAreaWork, prepareCrewAreaWork, setCrewShelterPhase,
} from '../src/crew-areas.js';

const pos = value => ({ x: value.x, y: value.y, z: value.z });
const fixture = (size = 4) => {
  const makeSite = id => ({ id, size, levels: [{ z: 0 }, { z: 2 }], rooms: [], tiles: [0, 2].flatMap(z => Array.from({ length: size * size }, (_, n) => ({ x: n % size, y: Math.floor(n / size), z, terrain: 'floor', hp: 100 }))) });
  return { nextId: 1, tick: 0, sites: { surface: makeSite('surface'), remote: makeSite('remote') },
    crew: [0, 1].map(n => ({ id: `crew-${n}`, health: 100, site: 'surface', x: 0, y: 0, z: 0, job: null })), jobs: [] };
};
const area = (s, cells = [], site = 'surface', name = 'Workshop') => {
  const result = createCrewArea(s, site, name); assert.equal(result.ok, true);
  for (let n = 0; n < cells.length; n += 128) assert.equal(paintCrewArea(s, result.areaId, cells.slice(n, n + 128), true).ok, true);
  return result.areaId;
};
const job = (kind = 'build', target = { x: 0, y: 0, z: 0 }) => ({ id: 'job-10', site: 'surface', kind, ...target });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(row => row.event).map(row => row.event);

// Small explicit grids isolate registry and admission rules without ticking a colony.
test('creation validates name/site/limit atomically and allocates stable IDs', () => {
  const s = fixture(), before = structuredClone(s);
  for (const [site, name] of [['missing', 'Area'], ['surface', ' '], ['surface', 'x'.repeat(41)], ['surface', 'bad\u0085name'], ['surface', 'bad\nname']]) assert.equal(createCrewArea(s, site, name).ok, false);
  assert.deepEqual(s, before);
  const first = area(s, [], 'surface', '  Intake  '); assert.equal(first, 'area-1'); assert.equal(crewAreaById(s, first).name, 'Intake');
  assert.equal(renameCrewArea(s, first, '  New name ').ok, true); assert.equal(crewAreaById(s, first).name, 'New name');
  assert.equal(renameCrewArea(s, first, '\tbad').ok, false);
  for (let n = 1; n < 32; n++) area(s);
  const next = s.nextId; assert.equal(createCrewArea(s, 'surface', 'Overflow').ok, false); assert.equal(s.nextId, next);
});

test('painting requires exact distinct declared cells and never aliases payloads', () => {
  const s = fixture(), id = area(s), cells = [{ x: 1, y: 1, z: 2 }];
  assert.equal(paintCrewArea(s, id, cells, true).ok, true); cells[0].x = 2;
  assert.deepEqual(crewAreaById(s, id).cells, [{ x: 1, y: 1, z: 2 }]);
  const before = structuredClone(s);
  for (const cells of [[{ x: 0, y: 0 }], [{ x: 0, y: 0, z: 1 }], [{ x: 8, y: 0, z: 0 }], [{ x: 0, y: 0, z: 0, extra: 1 }], [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], new Array(2)]) assert.equal(paintCrewArea(s, id, cells, true).ok, false);
  assert.deepEqual(s, before);
  assert.equal(paintCrewArea(s, id, [{ x: 1, y: 1, z: 2 }], false).ok, true); assert.deepEqual(crewAreaById(s, id).cells, []);
});

test('room filling uses actual compartment floor and atomically enforces 4096 total cells', () => {
  const s = fixture(65), id = area(s), site = s.sites.surface;
  site.rooms = [{ z: 2, cells: site.tiles.filter(tile => tile.z === 2).slice(0, 4096).map(tile => `${tile.x},${tile.y}`) }];
  assert.equal(paintCrewArea(s, id, site.tiles.slice(0, 129).map(pos), true).ok, false);
  assert.equal(fillCrewAreaRoom(s, id, 0, 0, 0, true).ok, false);
  assert.equal(fillCrewAreaRoom(s, id, 0, 0, 2, true).ok, true); assert.equal(crewAreaById(s, id).cells.length, 4096);
  const before = structuredClone(crewAreaById(s, id));
  assert.equal(paintCrewArea(s, id, [{ x: 0, y: 0, z: 0 }], true).ok, false); assert.deepEqual(crewAreaById(s, id), before);
  assert.equal(fillCrewAreaRoom(s, id, 0, 0, 2, false).ok, true); assert.equal(crewAreaById(s, id).cells.length, 0);
});

test('assignments preserve default absence and shelter calls validate the whole living batch', () => {
  const s = fixture(), c = s.crew[0], id = area(s);
  assert.deepEqual(crewAreaStatus(s, c), { workArea: null, shelterArea: null, sheltering: false, phase: 'inactive', reason: null });
  assert.equal(Object.hasOwn(c, 'areaPolicy'), false);
  assert.equal(assignCrewAreas(s, c.id, id, id).ok, true);
  const before = structuredClone(s);
  assert.equal(setCrewShelter(s, s.crew.map(c => c.id), true).ok, false); assert.deepEqual(s, before);
  assert.equal(setCrewShelter(s, [c.id, c.id], true).ok, false);
  assert.equal(assignCrewAreas(s, c.id, 'area-missing', null).ok, false);
  assert.equal(setCrewShelter(s, [c.id], true).ok, true); assert.equal(c.areaPolicy.phase, 'requested');
  const view = crewAreaStatus(s, c); view.workArea.name = 'Mutated'; assert.equal(crewAreaStatus(s, c).workArea.name, 'Workshop');
  const next = area(s, [], 'remote'); assignCrewAreas(s, c, id, next); assert.equal(c.areaPolicy.phase, 'requested');
  assert.equal(shelterActiveHere(s, c), false); c.site = 'remote'; assert.equal(shelterActiveHere(s, c), true);
  c.site = 'transit'; assert.equal(shelterActiveHere(s, c), false); c.site = 'remote'; c.health = 0;
  assert.equal(shelterActiveHere(s, c), false); assert.equal(assignCrewAreas(s, c, null, null).ok, false);
  assert.equal(setCrewShelter(s, [c.id], false).ok, false);
  c.health = 100; assert.equal(setCrewShelter(s, [c.id], false).ok, true); assert.equal(c.areaPolicy.shelterArea, next);
});

test('work admission scopes destinations by site and floor without fencing supply pickups', () => {
  const s = fixture(), c = s.crew[0], target = { x: 1, y: 1, z: 2 }, id = area(s, [target]);
  assert.equal(crewWorkAreaStatus(s, c, 'remote', target).allowed, true);
  assignCrewAreas(s, c, id, null);
  assert.equal(crewWorkAreaStatus(s, c, 'surface', target).allowed, true);
  for (const [site, destination] of [['remote', target], ['surface', { ...target, z: 0 }], ['surface', { x: 0, y: 0, z: 2 }]]) assert.equal(crewWorkAreaStatus(s, c, site, destination).reason, 'outside_work_area');
  assert.equal(crewHaulAreaStatus(s, c, 'surface', { kind: 'stock', target }).allowed, true);
  for (const kind of ['treat', 'feed', 'hygiene', 'extinguish']) assert.equal(crewJobAreaStatus(s, c, job(kind)).allowed, true);
  assert.equal(crewJobAreaStatus(s, c, job('repair')).allowed, false);
  paintCrewArea(s, id, [target], false); assert.equal(crewWorkAreaStatus(s, c, 'surface', target).allowed, false);
});

test('same-site shelter blocks new service and routine jobs but existing service can finish', () => {
  const s = fixture(), c = s.crew[0], id = area(s); assignCrewAreas(s, c, null, id); setCrewShelter(s, [c.id], true);
  for (const kind of ['treat', 'feed', 'hygiene', 'extinguish']) {
    assert.equal(crewJobAreaStatus(s, c, job(kind), false).reason, 'shelter_order');
    assert.equal(crewJobAreaStatus(s, c, job(kind), true).allowed, true);
  }
  assert.equal(crewJobAreaStatus(s, c, job('build'), true).reason, 'shelter_order');
  assert.equal(crewHaulAreaStatus(s, c, 'surface', { x: 0, y: 0, z: 0 }).reason, 'shelter_order');
  c.site = 'remote'; assert.equal(crewJobAreaStatus(s, c, job('build')).allowed, true);
});

test('removal clears living and historical references while retaining jobs and finite cargo', () => {
  const s = fixture(), c = s.crew[0], id = area(s); assignCrewAreas(s, c, id, id); setCrewShelter(s, [c.id], true);
  const dead = s.crew[1]; assignCrewAreas(s, dead, id, id); dead.health = 0;
  c.job = 'job-10'; c.carry = { ore: 2 }; c.delivery = { kind: 'job', job: c.job, target: pos(c) }; s.jobs = [{ ...job(), materials: { alloy: 1 }, sources: [], remaining: 7, worker: c.id }];
  const physical = structuredClone({ jobs: s.jobs, carry: c.carry, delivery: c.delivery });
  assert.equal(removeCrewArea(s, id).ok, true); assert.equal(crewAreaById(s, id), null);
  for (const member of s.crew) assert.deepEqual(member.areaPolicy, { workArea: null, shelterArea: null, sheltering: false, phase: 'inactive', reason: null });
  assert.deepEqual({ jobs: s.jobs, carry: c.carry, delivery: c.delivery }, physical);
});

test('forbidden work uses native release only when safe and preserves job inputs/progress', () => {
  const s = fixture(), c = s.crew[0], id = area(s); assignCrewAreas(s, c, id, null);
  const j = { ...job(), worker: c.id, materials: { alloy: 2 }, sources: [{ items: { ore: 1 } }], remaining: 3 }; s.jobs = [j]; c.job = j.id;
  const preserved = structuredClone({ materials: j.materials, sources: j.sources, remaining: j.remaining }); let calls = 0;
  const release = (state, actor, reason) => { assert.equal(reason, 'area_changed'); calls++; actor.job = null; j.worker = null; };
  for (const key of ['carry', 'airlockTraversal', 'rescue']) { c[key] = {}; assert.equal(releaseCrewAreaWork(s, c, j, release), false); c[key] = null; }
  prepareCrewAreaWork(s, release); assert.equal(calls, 1); assert.equal(c.job, null);
  assert.deepEqual({ materials: j.materials, sources: j.sources, remaining: j.remaining }, preserved);
});

test('uncollected pickups recheck destination with custody/traversal/rescue protection', () => {
  const s = fixture(), c = s.crew[0], id = area(s), target = { x: 1, y: 1, z: 0 }; assignCrewAreas(s, c, id, null);
  const intent = { type: 'haul', source: 'drop', target: pos(c), items: { ore: 2 }, destination: { kind: 'stock', target } };
  for (const key of ['carry', 'airlockTraversal', 'rescue']) { c.intent = structuredClone(intent); c[key] = {}; assert.equal(cancelCrewAreaPickup(s, c), false); assert.deepEqual(c.intent, intent); c[key] = null; }
  c.intent = structuredClone(intent); assert.equal(cancelCrewAreaPickup(s, c), true); assert.equal(c.intent, null);
  paintCrewArea(s, id, [target], true); c.intent = structuredClone(intent); assert.equal(cancelCrewAreaPickup(s, c), false);
  const dock = s.sites.surface.tiles.find(t => t.x === 2 && t.y === 2 && t.z === 0); dock.building = 'dock';
  c.intent = { type: 'salvage', target, items: { ore: 2 } }; assert.equal(cancelCrewAreaPickup(s, c), true);
  paintCrewArea(s, id, [pos(dock)], true); c.intent = { type: 'salvage', target: pos(c), items: { ore: 2 } }; assert.equal(cancelCrewAreaPickup(s, c), false);
});

function shipmentFixture() {
  const s = createGame(), site = s.sites.surface, c = s.crew[0]; s.jobs = [];
  for (const tile of site.tiles) {
    if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} });
    if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; tile.drop = null;
    if (tile.building === 'stockpile') { tile.building = null; delete tile.stock; delete tile.storage; }
  }
  for (const member of s.crew) { member.intent = member.carry = member.delivery = null; member.job = null; }
  const source = at(site, 8, 10), destination = at(site, 12, 11); destination.building = 'stockpile'; destination.hp = 100; initializeStorage(destination);
  source.drop = { ore: 2 }; Object.assign(c, pos(source)); c.labors.hauling = true;
  return { s, site, c, source, destination };
}

test('native hauling fetches outside work area and completes already carried delivery after edit', () => {
  const f = shipmentFixture(), id = area(f.s, [pos(f.destination)]); assignCrewAreas(f.s, f.c, id, null);
  assert.equal(haul(f.s, f.c, f.site, pathTo), true); assert.equal(f.c.carry?.ore, 2); assert.equal(f.source.drop, null);
  paintCrewArea(f.s, id, [pos(f.destination)], false);
  for (let n = 0; n < 30 && f.c.carry; n++) haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.carry, null); assert.equal(f.destination.stock.ore, 2);
  f.source.drop = { ore: 1 }; assert.equal(haul(f.s, f.c, f.site, pathTo), false); assert.equal(f.c.intent, null);
});

test('native hauling cancels stale uncollected claim without extracting supply', () => {
  const f = shipmentFixture(), id = area(f.s); assignCrewAreas(f.s, f.c, id, null);
  f.c.intent = { type: 'haul', source: 'drop', target: pos(f.source), items: { ore: 2 }, destination: { kind: 'stock', target: pos(f.destination) } };
  assert.equal(haul(f.s, f.c, f.site, pathTo), true); assert.equal(f.c.intent, null); assert.equal(f.c.carry, null); assert.equal(f.source.drop.ore, 2);
});

test('salvage admission tests actual dock, rechecks claims, and leaves carried branch unchanged', () => {
  const f = shipmentFixture(), dock = f.destination, id = area(f.s, [pos(f.source)]);
  dock.building = 'dock'; delete dock.stock; delete dock.storage; dock.imports = {};
  f.s.mission = { phase: 'working', site: f.site.id, crew: [f.c.id], returnCrew: [f.c.id], cargo: {}, capacity: 20 };
  assignCrewAreas(f.s, f.c, id, null);
  assert.equal(haulSalvage(f.s, f.c, f.site, pathTo), false); assert.equal(f.source.drop.ore, 2);
  f.c.intent = { type: 'salvage', target: pos(f.source), items: { ore: 2 } };
  assert.equal(haulSalvage(f.s, f.c, f.site, pathTo), true); assert.equal(f.c.intent, null); assert.equal(f.source.drop.ore, 2);
  paintCrewArea(f.s, id, [pos(dock)], true);
  assert.equal(haulSalvage(f.s, f.c, f.site, pathTo), true); assert.equal(f.c.carry?.ore, 2);
  paintCrewArea(f.s, id, [pos(dock)], false); Object.assign(f.c, pos(dock));
  assert.equal(haulSalvage(f.s, f.c, f.site, pathTo), true); assert.equal(f.c.carry, null); assert.equal(f.s.mission.cargo.ore, 2);
});

test('semantic events retain removed references and emit phase changes only on real changes', () => {
  const s = createGame(), c = s.crew[0]; startRecording(s); const id = area(s, [pos(c)]); assignCrewAreas(s, c, id, id); setCrewShelter(s, [c.id], true);
  assert.equal(setCrewShelterPhase(s, c, 'moving'), true); assert.equal(setCrewShelterPhase(s, c, 'moving'), false);
  assert.equal(setCrewShelterPhase(s, c, 'blocked', 'no_route'), true); assert.equal(setCrewShelterPhase(s, c, 'blocked', 'made_up'), false);
  assert.equal(removeCrewArea(s, id).ok, true);
  const rows = events(s), states = rows.filter(row => row.id === 'crew.shelter.state_changed'); assert.equal(states.length, 2);
  assert.equal(states[0].actor, c.id); assert.deepEqual(states[0].position, pos(c));
  const removed = rows.find(row => row.id === 'crew.area.removed'); assert.equal(removed.previous.id, id); assert.equal(removed.references[0].previous.workArea, id);
  const created = rows.find(row => row.id === 'crew.area.created'); assert.deepEqual(created.next.cells, []);
  assert.equal(rows.filter(row => row.id === 'crew.shelter.cancelled').length, 1);
});

test('phase events never invent a physical tile in transit or an absent site', () => {
  const s = createGame(), c = s.crew[0], id = area(s); assignCrewAreas(s, c, null, id); setCrewShelter(s, [c.id], true); startRecording(s);
  c.site = 'transit'; setCrewShelterPhase(s, c, 'deferred', 'transit');
  c.site = 'missing'; setCrewShelterPhase(s, c, 'deferred', 'away');
  c.site = 'surface';
  const states = events(s).filter(row => row.id === 'crew.shelter.state_changed');
  assert.equal(states.length, 2);
  for (const row of states) { assert.equal(row.tile, null); assert.equal(row.position, null); }
});
