import test from 'node:test';
import assert from 'node:assert/strict';
import { doorOpen, fillRoom, roomAt, setDoorMode, settleQuickDoors, updateRooms } from '../src/atmosphere.js';
import { idleDoorwayExit, stepAsideFromDoor } from '../src/doorway-clearance.js';
import { roomHeatCapacity } from '../src/gas-thermal.js';
import { horizontalNeighbors, positionOf, tileAt } from '../src/spatial.js';
import { KELVIN_ZERO } from '../src/thermal-units.js';
import { fixture as airlock } from './helpers/airlock-fixture.js';

const threshold = { x: 3, y: 3, z: 2 };
const [inside, , , outside] = horizontalNeighbors(threshold);
const heatTo = (room, degrees) => { room.heat = roomHeatCapacity(room) * (degrees + KELVIN_ZERO); };

// Two declared decks, each with one dry, pressurized cell next to a door.
// Only the upper door uses Quick seal. No automatic crew turn runs here.
function fixture(exterior = false) {
  const site = { id: 'surface', size: 7, levels: [{ z: 0 }, { z: 2 }], tiles: [], rooms: [] };
  for (const { z } of site.levels) {
    for (let y = 0; y < site.size; y++) for (let x = 0; x < site.size; x++) {
      site.tiles.push({ x, y, z, terrain: 'floor', building: 'wall', hp: 100, liquid: 0, liquidHeat: 0 });
    }
    tileAt(site, { ...threshold, z }).building = 'door';
    tileAt(site, { ...inside, z }).building = null;
  }
  if (exterior) Object.assign(tileAt(site, outside), { terrain: 'ground', building: null });
  updateRooms(site);
  site.thermal = { ambient: 8 };
  for (const room of site.rooms) {
    room.gasThermal = true;
    heatTo(room, 20);
    fillRoom(room);
  }
  const c = { id: 'crew-0', site: site.id, ...threshold, health: 100, medical: { injury: 0 },
    oxygen: 100, hunger: 100, hydration: 100, energy: 100 };
  const s = { tick: 0, sites: { surface: site }, crew: [c], creatures: [] };
  assert.ok(setDoorMode(s, site.id, threshold.x, threshold.y, 'quick', threshold.z).ok);
  return { s, site, c, door: tileAt(site, threshold), floor: tileAt(site, inside),
    room: roomAt(site, inside.x, inside.y, inside.z) };
}

function blocked({ s, site, c }) {
  const before = JSON.stringify(s);
  assert.equal(idleDoorwayExit(s, site, c), null);
  assert.equal(stepAsideFromDoor(s, site, c), false);
  assert.ok(JSON.stringify(s) === before, 'failed clearance leaves all owners unchanged');
}

test('doorway exit stays on its deck, prefers a habitat and returns detached coordinates', () => {
  const { s, site, c, room } = fixture(true);
  s.crew.push({ ...inside, z: 0, site: site.id, health: 100, id: 'crew-1' });
  const before = JSON.stringify(s), exit = idleDoorwayExit(s, site, c);
  assert.deepEqual(exit, { target: inside, reason: 'habitat' });
  exit.target.z = 0;
  assert.ok(JSON.stringify(s) === before);
  assert.deepEqual(idleDoorwayExit(s, site, c).target, inside);
  heatTo(room, -10);
  assert.deepEqual(idleDoorwayExit(s, site, c), { target: outside, reason: 'exterior' });
  assert.equal(stepAsideFromDoor(s, site, c), true);
  assert.deepEqual(positionOf(c), outside);
});

test('an unsafe or occupied upper cell cannot be replaced by the clear cell below it', () => {
  for (const change of [
    ({ room }) => heatTo(room, -5),
    ({ room }) => heatTo(room, 60),
    ({ room }) => fillRoom(room, 0),
    ({ floor }) => { floor.fire = { intensity: 1 }; },
    ({ floor }) => Object.assign(floor, { liquid: 4, liquidHeat: 4 * (20 + KELVIN_ZERO) }),
    ({ floor }) => Object.assign(floor, { building: 'door', doorMode: 'open' }),
    ({ site }) => { site.designations = [{ ...inside, role: 'waste' }]; },
    ({ s }) => s.crew.push({ ...inside, id: 'crew-1', site: 'surface', health: 100 }),
    ({ s }) => s.creatures.push({ ...inside, id: 'animal-1', site: 'surface', health: 100 }),
  ]) {
    const state = fixture();
    change(state);
    blocked(state);
  }
  const exposed = fixture(true);
  fillRoom(exposed.room, 0);
  exposed.site.thermal.ambient = 140;
  blocked(exposed);
});

test('paid work, cargo, active movement, care and shelter take priority over doorway clearance', () => {
  for (const fields of [
    { job: 'job-1' }, { carry: { items: { alloy: 1 } } }, { delivery: { job: 'job-1' } },
    { intent: { type: 'air' } },
    { airlockTraversal: { destination: inside } }, { rescue: { patient: 'crew-1', carrying: true } },
    { medical: { bed: inside } }, { medical: { injury: 60 } }, { health: 0 }, { oxygen: 0 },
  ]) {
    const state = fixture(true);
    Object.assign(state.c, fields);
    blocked(state);
  }
  const carried = fixture();
  carried.s.crew.push({ ...carried.c, id: 'crew-1', rescue: { patient: carried.c.id, carrying: true } });
  blocked(carried);
  const shelter = fixture();
  shelter.s.crewAreas = { areas: [{ id: 'area-1', site: 'surface', cells: [inside] }] };
  shelter.c.areaPolicy = { sheltering: true, shelterArea: 'area-1' };
  blocked(shelter);
});

test('an impaired walker waits for a movement turn and a second occupant keeps the door open', () => {
  const { s, site, c, door } = fixture();
  const other = { ...structuredClone(c), id: 'crew-1' };
  s.crew.push(other);
  c.medical.injury = 30;
  s.tick = site.atmosphere.tick = 1;
  assert.equal(stepAsideFromDoor(s, site, c), false);
  assert.deepEqual(positionOf(c), threshold);
  s.tick = site.atmosphere.tick = 2;
  assert.equal(stepAsideFromDoor(s, site, c), true);
  assert.deepEqual(positionOf(c), inside);
  blocked({ s, site, c: other });
  settleQuickDoors(s, site);
  assert.equal(doorOpen(door, s.tick), true);
});

test('only intact independent Quick seal doors can trigger an idle step', () => {
  for (const fields of [{ doorMode: 'auto' }, { doorMode: 'open' }, { hp: 0 }]) {
    const state = fixture();
    Object.assign(state.door, fields);
    blocked(state);
  }
  const { s, site, inner, crew } = airlock();
  Object.assign(crew, positionOf(inner));
  inner.doorMode = 'quick'; // a forged mode cannot override the controller
  blocked({ s, site, c: crew });
});
