import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { onwardRoute, onwardStatus, fundOnward } from '../src/onward-travel.js';
import { expeditionCrewStatus } from '../src/expedition-readiness.js';
import { routeDefinition, siteDefinition } from '../src/region.js';
import { routeFuel, dockAt } from '../src/expedition.js';
import { SHUTTLE_FITS } from '../src/data.js';
import { parcelHeat } from '../src/gas-thermal.js';
import { suitGasStatus } from '../src/suit-thermal.js';
import { packagedAirHeat } from '../src/packaged-water.js';
import { foodLots } from '../src/food-lots.js';
import { positionOf, tileAt } from '../src/spatial.js';
import { sectorWorld, sectorDefinition } from '../src/sector-sites.js';
import { createSectorSite } from '../src/sector-generation.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
function fixture() {
  // Boundary fixture only: ordinary paid journeys belong to integration tests.
  const s = createGame(), dock = dockAt(s.sites.wreck), crew = s.crew.slice(0, 2);
  for (const c of crew) Object.assign(c, positionOf(dock), { site: 'wreck', hunger: 60 });
  s.mission = { site: 'wreck', phase: 'working', remaining: 0, fit: 'standard', capacity: 18, legacyCapacity: false,
    crew: crew.map(c => c.id), returnCrew: crew.map(c => c.id), cargo: {}, collector: false, heat: 0,
    returnFuel: routeFuel(s, 'wreck') / 2, kitReserved: false };
  s.shuttle.supplies = { fuel: s.mission.returnFuel };
  const to = Object.values(s.region.sites).find(d => d.id.startsWith('outcrop-')).id;
  return { s, crew, to, dock };
}
function supply(s, to) {
  const status = onwardStatus(s, to);
  assert.equal(status.code, 'missing_supplies', status.message);
  s.shuttle.freight = { ...status.missing };
  return onwardStatus(s, to);
}
const snapshot = s => JSON.stringify(s);
function rejectUnchanged(s, to, code) {
  const before = snapshot(s), result = fundOnward(s, to);
  assert.equal(result.code, code, result.message); assert.equal(result.ok, false);
  assert.equal(snapshot(s), before, 'rejection must not change any colony state');
}

test('routes derive same-planet and cross-planet legs without allocating maps or changing the colony', () => {
  const { s, to } = fixture(), before = snapshot(s), a = routeDefinition(s, 'wreck');
  for (const [target, samePlanet] of [['comet', true], [to, false]]) {
    const b = routeDefinition(s, target), route = onwardRoute(s, 'wreck', target);
    assert.equal(route.id, `onward-wreck-${target}`);
    assert.equal(route.travel, samePlanet ? Math.ceil((a.travel + b.travel) / 2) : a.travel + b.travel);
    assert.equal(route.fuel, Math.max(1, (a.fuel + b.fuel) / (samePlanet ? 4 : 2)));
  }
  for (const [from, target] of [['surface', to], ['wreck', 'surface'], ['wreck', 'wreck'], ['wreck', 'unknown'], ['unknown', to]])
    assert.equal(onwardRoute(s, from, target), null);
  assert.equal(snapshot(s), before);
  for (const [fitId, fit] of Object.entries(SHUTTLE_FITS)) {
    s.mission.fit = fitId; s.shuttle.fit = fitId;
    const b = routeDefinition(s, to), route = onwardRoute(s, 'wreck', to);
    assert.equal(route.travel, a.travel + b.travel + fit.travel);
    assert.equal(route.fuel, Math.max(1, Math.max(1, (a.fuel + b.fuel) / 2) + fit.fuel / 2));
  }
});

test('readiness accepts an explicit departure site while default selection stays at home', () => {
  const { crew } = fixture();
  assert.equal(expeditionCrewStatus(crew[0]).blocked, 'away');
  assert.equal(expeditionCrewStatus(crew[0], { site: 'wreck', boarding: true }).eligible, true);
});

test('finite shortfalls never spend the original home reserve or count ground and salvage cargo', () => {
  const { s, to } = fixture(), status = onwardStatus(s, to);
  assert.equal(status.code, 'missing_supplies');
  s.mission.cargo = { ...status.missing };
  dockAt(s.sites.wreck).imports = { ...status.missing };
  rejectUnchanged(s, to, 'missing_supplies');
  s.shuttle.freight = { ...status.missing, fuel: status.missing.fuel - .001 };
  rejectUnchanged(s, to, 'missing_supplies');
  assert.equal(s.shuttle.supplies.fuel, s.mission.returnFuel);
});

test('funding consumes service stores first, moves only freight shortfalls, and retains target home fuel', () => {
  const { s, crew, to } = fixture();
  s.shuttle.supplies.food = 1;
  const status = supply(s, to), beforeMission = JSON.stringify(s.mission), before = snapshot(s);
  assert.equal(status.ok, true); assert.equal(status.fromFreight.food, 1);
  assert.equal(snapshot(s), before, 'preview cannot mutate state');
  s.shuttle.freight.water = 3;
  s.shuttle.freight.food += 2;
  s.shuttle.freight._food = [{ amount: 3, age: 200 }];
  const paid = fundOnward(s, to);
  assert.equal(paid.ok, true); close(s.shuttle.supplies.fuel, routeFuel(s, to) / 2);
  assert.equal(s.shuttle.supplies.food || 0, 0); assert.equal(s.shuttle.freight.food, 2);
  assert.deepEqual(foodLots(s.shuttle.freight), [{ amount: 2, age: 200 }]);
  assert.equal(s.shuttle.freight.water, 3); assert.equal(paid.suitRefills.length, 0); assert.equal(paid.airHeat, 0);
  assert.ok(crew.every(c => c.hunger === 80 && c.site === 'wreck'));
  assert.equal(JSON.stringify(s.mission), beforeMission, 'funding cannot move or rewrite the mission');
});

test('mixed onboard air parcels preserve finite actual heat through two different suit refills', () => {
  const { s, crew, to } = fixture();
  crew[0].oxygen = 40; crew[1].oxygen = 70;
  crew[0].suitHeat = parcelHeat(4, 180); crew[1].suitHeat = parcelHeat(7, 310);
  s.shuttle.supplies.air = 8; s.shuttle.supplies._airHeat = parcelHeat(8, 160);
  const status = supply(s, to), carriedAir = status.fromFreight.air + 4;
  s.shuttle.freight.air = carriedAir; s.shuttle.freight._airHeat = parcelHeat(carriedAir, 450);
  const originalHeat = packagedAirHeat(s.shuttle.supplies) + packagedAirHeat(s.shuttle.freight), suitBefore = crew.map(c => suitGasStatus(c).heat);
  const vented = s.sites.wreck.atmosphere.vented.inert, result = fundOnward(s, to);
  assert.equal(result.ok, true); assert.equal(result.suitRefills.length, 2);
  close(originalHeat, result.airHeat + packagedAirHeat(s.shuttle.supplies) + packagedAirHeat(s.shuttle.freight));
  close(result.suitRefills[0].airHeat / result.suitRefills[1].airHeat, 2);
  for (const [i, refill] of result.suitRefills.entries()) {
    close(suitGasStatus(crew[i]).heat - suitBefore[i], refill.oxygenHeat);
    close(refill.airHeat, refill.oxygenHeat + refill.ventedInertHeat); assert.equal(crew[i].oxygen, 100);
  }
  close(s.sites.wreck.atmosphere.vented.inert - vented, result.cost.air * .79);
  close(s.shuttle.freight.air, 4);
});

test('explicit zero-heat air stays zero through proportional multi-crew refill', () => {
  const { s, crew, to } = fixture();
  crew[0].oxygen = 20; crew[1].oxygen = 60;
  for (const c of crew) c.suitHeat = 0;
  supply(s, to); s.shuttle.freight._airHeat = 0;
  const result = fundOnward(s, to);
  assert.equal(result.ok, true); assert.equal(result.airHeat, 0);
  assert.ok(result.suitRefills.every(r => r.airHeat === 0 && r.oxygenHeat === 0 && r.ventedInertHeat === 0));
  assert.ok(crew.every(c => c.oxygen === 100 && c.suitHeat === 0));
});

test('invalid air parcels reject atomically even with enough resource counts', () => {
  const { s, crew, to } = fixture(); crew[0].oxygen = 50;
  supply(s, to); s.shuttle.freight._airHeat = -1;
  rejectUnchanged(s, to, 'invalid_supplies');
});

test('preview distinguishes physical boarding, and funding rechecks current passengers and freight work', () => {
  const { s, crew, to, dock } = fixture(); supply(s, to);
  const neighbor = s.sites.wreck.tiles.find(t => t.x === dock.x + 1 && t.y === dock.y);
  Object.assign(crew[0], positionOf(neighbor));
  const ready = onwardStatus(s, to);
  assert.equal(ready.ok, true); assert.equal(ready.boardingReady, false); assert.equal(ready.crew[0].atDock, false);
  rejectUnchanged(s, to, 'boarding_wait');
  Object.assign(crew[0], positionOf(dock));
  s.mission.phase = 'boarding'; s.mission.onward = { from: 'wreck', to };
  assert.equal(onwardStatus(s, to).ok, true);
  crew[0].health = 0; rejectUnchanged(s, to, 'crew_unavailable'); crew[0].health = 100;
  crew[0].medical.injury = { severity: 1 }; rejectUnchanged(s, to, 'crew_unavailable'); crew[0].medical.injury = null;
  s.jobs.push({ kind: 'unloadCargo' }); rejectUnchanged(s, to, 'freight_pending'); s.jobs.pop();
  s.mission.returnCrew = [crew[0].id]; rejectUnchanged(s, to, 'crew_count');
});

test('the target normal crew rule permits one resident traveler but forbids abandoning unstationed arrivals', () => {
  const { s, crew, to } = fixture();
  s.outposts[to].established = true; s.mission.returnCrew = [crew[0].id];
  rejectUnchanged(s, to, 'unassigned_visitor');
  s.outposts.wreck.established = true; s.outposts.wreck.residents = [crew[1].id];
  assert.equal(supply(s, to).ok, true);
  const paid = fundOnward(s, to); assert.equal(paid.ok, true); assert.equal(paid.cost.food, 1);
  assert.equal(crew[1].hunger, 60);
});

test('source and target destroyed, burning or blocked docks reject without consuming supplies', () => {
  for (const source of [true, false]) for (const fault of ['destroyed', 'burning', 'blocked']) {
    const { s, to } = fixture(); supply(s, to);
    const dock = dockAt(s.sites[source ? 'wreck' : to]);
    if (fault === 'destroyed') dock.hp = 0;
    if (fault === 'burning') dock.fire = { intensity: 1 };
    if (fault === 'blocked') dock.terrain = 'void';
    rejectUnchanged(s, to, source ? 'source_unavailable' : 'target_unavailable');
  }
});

test('solar unlock and comet onward-plus-home safety window are checked again at departure', () => {
  const { s } = fixture();
  rejectUnchanged(s, 'solar', 'solar_locked');
  s.flags.salvageReturned = true;
  assert.equal(supply(s, 'solar').kitReserved, true);
  assert.equal(onwardStatus(s, 'solar').required.alloy, 6);
  const paid = fundOnward(s, 'solar'); assert.equal(paid.ok, true);
  assert.equal(s.shuttle.supplies.alloy, 6); assert.equal(s.shuttle.supplies.components, 2);
  const c = fixture().s, route = onwardRoute(c, 'wreck', 'comet');
  c.tick = c.comet.arrives; c.comet.leaves = c.tick + route.travel + routeDefinition(c, 'comet').travel + 21;
  assert.equal(supply(c, 'comet').ok, true);
  c.mission.phase = 'boarding'; c.mission.onward = { from: 'wreck', to: 'comet' };
  c.tick++; rejectUnchanged(c, 'comet', 'comet_window');
});

test('prepared sector requires a clear first landing and physically retains the paid kit until arrival', () => {
  const { s } = fixture(), planetId = siteDefinition(s, 'surface').planetId, world = sectorWorld(s, planetId);
  const entry = { planetId, x: (world.landing.x + 1) % world.width, y: world.landing.y }, def = sectorDefinition(s, entry);
  s.sectorSites = { [def.id]: entry }; s.sites[def.id] = createSectorSite(s, def).site;
  const status = supply(s, def.id); assert.equal(status.kitReserved, true);
  const landing = tileAt(s.sites[def.id], def.landing); landing.building = 'wall';
  rejectUnchanged(s, def.id, 'target_unavailable'); landing.building = null;
  const paid = fundOnward(s, def.id); assert.equal(paid.ok, true);
  assert.equal(s.shuttle.supplies.alloy, 6); assert.equal(s.shuttle.supplies.components, 2);
  assert.equal(landing.building, null); assert.equal(s.sites[def.id].explored, false);
});
