import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { routeFuel, returnCrewIds } from '../src/expedition.js';
import { extract, initializeStorage, syncResources } from '../src/inventory.js';
import { updateRooms, refreshAtmosphere, breathable, roomAt } from '../src/atmosphere.js';
import { mix, addGas } from '../src/gas-species.js';
import { importRoomHeat, roomHeatCapacity } from '../src/gas-thermal.js';
import { packagedAirHeat } from '../src/packaged-water.js';
import { thermalSafe } from '../src/thermal.js';
import { drinkingGoals, HYDRATION } from '../src/hydration.js';
import { crewPathToPosition } from '../src/navigation.js';
import { positionOf } from '../src/spatial.js';
import { startRecording, exportRecording, tileEntityId } from '../src/telemetry.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const act = (s, id, args = {}) => {
  const result = executeAction(s, id, args);
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
const tick = s => act(s, 'simulation.step', { ticks: 1 });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse)
  .filter(row => row.kind === 'event').map(row => row.event);
const recalls = s => events(s).filter(event => event.id === 'expedition.recalled');
const drinks = (s, c) => events(s).filter(event => event.id === 'crew.water.consumed' && event.actor === c.id);

// Synthetic prebuilt shelter/working-mission boundary, not a construction or
// flight acceptance proof. Original colony stock pays every gas, water and fuel
// parcel. The preset room temperature is explicit fixture conditioning, with
// its heat difference retained in the thermal ledger. Native physics stays on.
function fixture({ water = 0, blockedWater = false, celsius = 20 } = {}) {
  const s = createGame(11425), site = s.sites.wreck, stock = at(s.sites.surface, 8, 10).stock;
  for (let y = 7; y <= 9; y++) for (let x = 9; x <= 13; x++) {
    const tile = at(site, x, y);
    assert.equal(tile.building, null, 'the shelter fixture must not erase existing supplies or structures');
    Object.assign(tile, { terrain: 'floor', building: x === 9 || x === 13 || y === 7 || y === 9 ? 'wall' : null, hp: 100 });
  }
  Object.assign(at(site, 10, 9), { building: 'door', doorMode: 'auto', doorUntil: 0 });
  if (blockedWater) at(site, 11, 8).building = 'wall';
  const source = at(site, 12, 8);
  source.building = 'stockpile'; initializeStorage(source);
  if (water) { source.stock = extract(stock, { water }); assert.ok(source.stock); }
  updateRooms(site);
  for (const room of site.rooms) {
    const packet = extract(stock, { air: room.volume * 10 });
    assert.ok(packet, 'the original finite breathing mix must fund shelter air');
    room.gas = mix(packet.air);
    addGas(site.atmosphere.injected, room.gas);
    importRoomHeat(site, room, packagedAirHeat(packet), { boundary: true });
    const heat = (celsius + 273.15) * roomHeatCapacity(room), delta = heat - room.heat;
    site.thermal[delta >= 0 ? 'heating' : 'cooling'] += Math.abs(delta);
    room.heat = heat;
  }
  refreshAtmosphere(site);
  const crew = s.crew.slice(0, 2), [visitor, partner] = crew;
  for (const c of crew) Object.assign(c, { site: 'wreck', x: 10, y: 8, z: 0,
    health: 100, hunger: 90, energy: 90, oxygen: 100, thermalStress: 0,
    job: null, intent: null, carry: null, delivery: null });
  visitor.hydration = 24.9;
  s.mission = { site: 'wreck', phase: 'working', remaining: 0, fit: 'standard', capacity: 18,
    legacyCapacity: false, crew: crew.map(c => c.id), returnCrew: crew.map(c => c.id),
    cargo: {}, collector: false, heat: 0, returnFuel: routeFuel(s, 'wreck') / 2, kitReserved: false };
  s.shuttle.supplies = extract(stock, { fuel: s.mission.returnFuel });
  assert.ok(s.shuttle.supplies);
  syncResources(s);
  return { s, site, crew, visitor, partner, source };
}
function begin(f) {
  assert.equal(f.s.tick, 0);
  assert.equal(f.s.mission.phase, 'working');
  assert.ok(f.crew.every(c => c.health === 100 && c.medical.injury === 0 && c.oxygen === 100 && c.hunger === 90 && c.energy === 90));
  const input = serialize(f.s);
  assert.equal(serialize(deserialize(input)), input, 'The working-mission boundary must be a canonical current save');
  startRecording(f.s);
}
function healthy(f) {
  assert.ok(f.crew.every(c => c.health === 100 && c.medical.injury === 0 && c.oxygen > 90 && c.hunger > 80 && c.energy > 80 && Math.abs(c.thermalStress) < 45));
}
function recalled(f) {
  assert.equal(f.s.mission.phase, 'boarding');
  const list = recalls(f.s);
  assert.equal(list.length, 1);
  assert.equal(list[0].reason, 'safety_margin');
  assert.equal(list[0].previous, 'working');
  assert.equal(list[0].next, 'boarding');
  assert.equal(f.s.mission.returnFuel, routeFuel(f.s, 'wreck') / 2);
  assert.equal(f.s.shuttle.supplies.fuel, f.s.mission.returnFuel, 'recall preparation cannot spend the return leg before boarding');
  assert.ok(f.crew.every(c => c.site === 'wreck'));
  healthy(f);
}

test('automatic hydration recall starts below twenty-five without usable local water', () => {
  const f = fixture();
  assert.ok(breathable(roomAt(f.site, 10, 8)) && thermalSafe(roomAt(f.site, 10, 8)));
  assert.deepEqual(drinkingGoals(f.s, f.visitor, f.site), []);
  begin(f); tick(f.s); recalled(f);
  near(f.visitor.hydration, 24.9 - HYDRATION.decay);
  assert.deepEqual(drinks(f.s, f.visitor), []);
  assert.equal(f.source.stock.water || 0, 0);
});

test('automatic hydration recall waits until native decay crosses twenty-five', () => {
  const f = fixture(); f.visitor.hydration = 25.06;
  begin(f); tick(f.s);
  near(f.visitor.hydration, 25.02);
  assert.equal(f.s.mission.phase, 'working');
  assert.deepEqual(recalls(f.s), []);
  tick(f.s); recalled(f);
  near(f.visitor.hydration, 24.98);
});

test('reachable safe shelter and water retain a thirsty visitor for native drinking', () => {
  const f = fixture({ water: 1 });
  f.visitor.x = 11;
  assert.ok(breathable(roomAt(f.site, 10, 8)) && thermalSafe(roomAt(f.site, 10, 8)));
  assert.equal(crewPathToPosition(f.s, f.site, f.visitor, [positionOf(f.source)]).length, 1);
  assert.equal(drinkingGoals(f.s, f.visitor, f.site).length, 1);
  begin(f); tick(f.s);
  assert.equal(f.s.mission.phase, 'working');
  assert.ok(f.visitor.hydration < 25, 'the first tick must exercise local recovery before any drink removes the recall trigger');
  assert.deepEqual(drinks(f.s, f.visitor), []);
  tick(f.s);
  assert.equal(f.s.mission.phase, 'working');
  assert.deepEqual(recalls(f.s), []);
  const consumed = drinks(f.s, f.visitor);
  assert.equal(consumed.length, 1);
  assert.deepEqual(consumed[0].source, { entity: tileEntityId('wreck', 12, 8), slot: 'stock' });
  assert.equal(consumed[0].amount, HYDRATION.portion);
  near(f.source.stock.water, 1 - consumed[0].amount);
  near(f.visitor.hydration, 24.9 - 2 * HYDRATION.decay + consumed[0].amount * HYDRATION.perWater);
  healthy(f);
});

test('held local water does not suppress automatic hydration recall', () => {
  const f = fixture({ water: 1 });
  act(f.s, 'depot.hold', { site: 'wreck', x: 12, y: 8, resource: 'water', enabled: true });
  assert.deepEqual(drinkingGoals(f.s, f.visitor, f.site), []);
  begin(f); tick(f.s); recalled(f);
  assert.equal(f.source.stock.water, 1);
  assert.deepEqual(drinks(f.s, f.visitor), []);
});

test('unreachable water does not suppress recall despite reachable safe shelter', () => {
  const f = fixture({ water: 1, blockedWater: true });
  assert.ok(breathable(roomAt(f.site, 10, 8)) && thermalSafe(roomAt(f.site, 10, 8)));
  assert.equal(crewPathToPosition(f.s, f.site, f.visitor, [positionOf(f.source)]), null);
  assert.deepEqual(drinkingGoals(f.s, f.visitor, f.site), []);
  begin(f); tick(f.s); recalled(f);
  assert.equal(f.source.stock.water, 1);
  assert.deepEqual(drinks(f.s, f.visitor), []);
});

test('reachable water alone does not suppress recall without safe shelter', () => {
  const f = fixture({ water: 1, celsius: 55 });
  assert.equal(f.site.rooms.some(room => breathable(room) && thermalSafe(room)), false);
  assert.equal(drinkingGoals(f.s, f.visitor, f.site).length, 1);
  assert.equal(crewPathToPosition(f.s, f.site, f.visitor, [positionOf(f.source)]).length, 2);
  begin(f); tick(f.s); recalled(f);
  assert.ok(f.visitor.hydration < 25);
  assert.equal(f.source.stock.water, 1);
  assert.deepEqual(drinks(f.s, f.visitor), []);
});

test('a thirsty established resident off the return roster does not recall visitors', () => {
  const f = fixture();
  f.s.outposts.wreck.established = true;
  f.s.outposts.wreck.residents = [f.visitor.id];
  act(f.s, 'expedition.return_crew', { crewIds: [f.partner.id] });
  assert.deepEqual(returnCrewIds(f.s), [f.partner.id]);
  begin(f); tick(f.s);
  assert.equal(f.s.mission.phase, 'working');
  assert.deepEqual(recalls(f.s), []);
  assert.ok(f.visitor.hydration < 25);
  assert.equal(f.visitor.site, 'wreck');
  assert.deepEqual(f.s.outposts.wreck.residents, [f.visitor.id]);
  assert.deepEqual(returnCrewIds(f.s), [f.partner.id]);
  healthy(f);
});

test('a thirsty resident selected for return still triggers automatic hydration recall', () => {
  const f = fixture();
  f.s.outposts.wreck.established = true;
  f.s.outposts.wreck.residents = [f.visitor.id];
  assert.ok(returnCrewIds(f.s).includes(f.visitor.id));
  begin(f); tick(f.s); recalled(f);
  assert.equal(f.visitor.site, 'wreck');
  assert.deepEqual(f.s.outposts.wreck.residents, [f.visitor.id]);
});
