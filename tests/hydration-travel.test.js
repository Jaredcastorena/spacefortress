import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { expeditionCrewStatus } from '../src/expedition-readiness.js';
import { departureReadiness, tryDeparture } from '../src/preflight.js';
import { onwardStatus, fundOnward } from '../src/onward-travel.js';
import { dockAt, routeFuel } from '../src/expedition.js';
import { positionOf } from '../src/spatial.js';
import { extract, syncResources, totalResources } from '../src/inventory.js';
import { HYDRATION } from '../src/hydration.js';
import { startRecording, exportRecording, tileEntityId } from '../src/telemetry.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const act = (s, id, args = {}) => {
  const result = executeAction(s, id, args);
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
const tick = s => act(s, 'simulation.step', { ticks: 1 });
const snapshot = s => JSON.stringify(s);
const provisions = s => at(s.sites.surface, 8, 10).stock;
const selectCrew = s => s.crew.slice(0, 2);
const drinkingEvents = (s, c) => exportRecording(s).trim().split('\n').map(JSON.parse)
  .filter(row => row.kind === 'event' && row.event.id === 'crew.water.consumed' && row.event.actor === c.id)
  .map(row => row.event);

// Focused current-schema boundary fixtures. Supplies move from finite initial
// stock, while positions/preparation are arranged; these are not voyage proofs.
function boarding() {
  const s = createGame(), crew = selectCrew(s);
  for (const c of crew) Object.assign(c, { x: 16, y: 11, z: 0, oxygen: 100 });
  const target = { fuel: routeFuel(s, 'wreck'), food: 2, air: 10 };
  s.shuttle.supplies = extract(provisions(s), target);
  assert.ok(s.shuttle.supplies);
  s.departure = { site: 'wreck', stage: 'boarding', crew: crew.map(c => c.id), target, status: 'Supplied' };
  syncResources(s);
  return { s, crew };
}
function remote() {
  const s = createGame(), crew = selectCrew(s), dock = dockAt(s.sites.wreck);
  for (const c of crew) Object.assign(c, positionOf(dock), { site: 'wreck' });
  s.mission = { site: 'wreck', phase: 'working', remaining: 0, fit: 'standard', capacity: 18,
    legacyCapacity: false, crew: crew.map(c => c.id), returnCrew: crew.map(c => c.id),
    cargo: {}, collector: false, heat: 0, returnFuel: routeFuel(s, 'wreck') / 2, kitReserved: false };
  s.shuttle.supplies = extract(provisions(s), { fuel: s.mission.returnFuel });
  const to = Object.keys(s.sites).find(id => id.startsWith('outcrop-'));
  assert.ok(to);
  syncResources(s);
  return { s, crew, dock, to };
}
function fundFixture(s, to) {
  const status = onwardStatus(s, to);
  assert.equal(status.code, 'missing_supplies', status.message);
  s.shuttle.freight = extract(provisions(s), status.missing);
  assert.ok(s.shuttle.freight);
  syncResources(s);
  assert.equal(onwardStatus(s, to).ok, true);
}

test('travel hydration threshold is forty at selection and boarding, with pure diagnostics', () => {
  const s = createGame(), c = s.crew[0];
  for (const hydration of [0, 34.99, 39.999, 40, 85]) {
    c.hydration = hydration;
    const before = snapshot(s);
    for (const boarding of [false, true]) {
      const result = expeditionCrewStatus(c, { boarding });
      assert.equal(result.eligible, hydration >= HYDRATION.boarding);
      if (hydration < 40) { assert.equal(result.blocked, 'thirsty'); assert.match(result.reason, /40.*local water/); }
    }
    assert.equal(snapshot(s), before);
  }
});

test('public outbound selection rejects thirsty crew without granting water or hydration', () => {
  const s = createGame(), crew = selectCrew(s);
  crew[0].hydration = 39;
  const before = snapshot(s);
  const result = executeAction(s, 'expedition.launch', { site: 'wreck', crewIds: crew.map(c => c.id) });
  assert.equal(result.ok, false);
  assert.match(result.message, /Hydration.*40/);
  assert.equal(snapshot(s), before);
});

test('late outbound thirst blocks actual liftoff without spending any loaded supplies', () => {
  const { s, crew } = boarding();
  crew[0].hydration = 39;
  const supplies = structuredClone(s.shuttle.supplies), resources = totalResources(s);
  assert.equal(departureReadiness(s).blocked, 'crew_not_ready');
  assert.equal(departureReadiness(s).crew[0].blocked, 'thirsty');
  tryDeparture(s, () => {});
  assert.equal(s.mission, null);
  assert.match(s.departure.status, /Hydration.*40/);
  assert.deepEqual(s.shuttle.supplies, supplies);
  assert.deepEqual(totalResources(s), resources);
  assert.equal(crew[0].hydration, 39);
});

test('outbound liftoff at forty neither refills hydration nor creates a flight water charge', () => {
  const { s, crew } = boarding();
  for (const c of crew) c.hydration = 40;
  const water = totalResources(s).water;
  assert.equal(departureReadiness(s).ready, true);
  tryDeparture(s, () => {});
  assert.equal(s.mission?.phase, 'outbound');
  assert.ok(crew.every(c => c.site === 'transit' && c.hydration === 40));
  assert.equal(totalResources(s).water, water);
  assert.equal(s.shuttle.supplies.water, undefined);
});

test('assigned surface boarding crew recover hydration from actual local water', () => {
  const { s, crew } = boarding(), c = crew[0];
  Object.assign(c, { x: 8, y: 10, hydration: 38 });
  const source = provisions(s), water = source.water;
  startRecording(s);
  tick(s);
  assert.ok(c.hydration >= 40, 'boarding uses its forty threshold before ordinary thirst at thirty-five');
  const events = drinkingEvents(s, c);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].source, { entity: tileEntityId('surface', 8, 10), slot: 'stock' });
  assert.equal(events[0].reason, 'personal');
  close(water - source.water, events[0].amount);
  close(events[0].amount, (c.hydration - (38 - HYDRATION.decay)) / HYDRATION.perWater);
  assert.ok(events[0].amount > 0 && events[0].amount <= HYDRATION.portion);
  assert.equal(s.shuttle.supplies.water, undefined);
});

test('onward hydration rejection is pure and preserves paid onboard parcels', () => {
  const { s, crew, to } = remote();
  fundFixture(s, to);
  crew[0].hydration = 39.999;
  const before = snapshot(s), status = onwardStatus(s, to);
  assert.equal(status.code, 'crew_unavailable');
  assert.equal(status.crew[0].blocked, 'thirsty');
  assert.match(status.message, /Hydration.*40/);
  assert.equal(fundOnward(s, to).ok, false);
  assert.equal(snapshot(s), before);
});

test('paid onward funding at forty leaves hydration and physical water unchanged', () => {
  const { s, crew, to } = remote();
  fundFixture(s, to);
  for (const c of crew) c.hydration = 40;
  const water = totalResources(s).water, result = fundOnward(s, to);
  assert.equal(result.ok, true, result.message);
  assert.equal(result.cost.water, undefined);
  assert.equal(result.required.water, undefined);
  assert.ok(crew.every(c => c.hydration === 40));
  assert.equal(totalResources(s).water, water);
});

test('late onward thirst seeks local dock water before boarding can spend flight supplies', () => {
  const { s, crew, dock, to } = remote();
  fundFixture(s, to);
  act(s, 'expedition.onward', { site: to });
  crew[0].hydration = 38;
  dock.imports = extract(provisions(s), { water: .25 });
  syncResources(s);
  const water = dock.imports.water;
  startRecording(s);
  tick(s);
  assert.ok(crew[0].hydration >= 40);
  const events = drinkingEvents(s, crew[0]);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].source, { entity: tileEntityId('wreck', dock.x, dock.y, dock.z), slot: 'imports' });
  assert.equal(events[0].reason, 'personal');
  close(water - dock.imports.water, events[0].amount);
  close(events[0].amount, (crew[0].hydration - (38 - HYDRATION.decay)) / HYDRATION.perWater);
  assert.ok(events[0].amount > 0 && events[0].amount <= HYDRATION.portion);
  assert.equal(s.mission.onward.to, to);
});

for (const immobile of [false, true]) test(`emergency home return accepts low hydration${immobile ? ' and an immobile patient at the dock' : ''}`, () => {
  const { s, crew } = remote();
  for (const c of crew) c.hydration = 20;
  if (immobile) { crew[0].medical.injury = 65; crew[0].health = 35; }
  act(s, 'expedition.recall');
  assert.equal(s.mission.phase, 'boarding');
  tick(s);
  assert.equal(s.mission.phase, 'returning');
  assert.ok(crew.every(c => c.site === 'transit' && c.hydration < 40));
  assert.equal(s.mission.returnFuel, 0);
});

test('transit and arrival preserve hydration without free refill or drinking from shuttle cargo', () => {
  const { s, crew } = remote();
  for (const c of crew) { c.site = 'transit'; c.hydration = 20; }
  s.mission.phase = 'outbound'; s.mission.remaining = 2;
  s.shuttle.freight = extract(provisions(s), { water: 1 });
  syncResources(s);
  const water = s.shuttle.freight.water;
  startRecording(s);
  tick(s);
  assert.equal(s.mission.phase, 'outbound');
  assert.ok(crew.every(c => c.hydration === 20));
  assert.equal(s.shuttle.freight.water, water);
  tick(s);
  assert.equal(s.mission.phase, 'working');
  assert.ok(crew.every(c => c.site === 'wreck' && c.hydration === 20));
  assert.equal(s.shuttle.freight.water, water);
  assert.equal(s.shuttle.freight.water, 1);
  for (const c of crew) assert.deepEqual(drinkingEvents(s, c), []);
});
