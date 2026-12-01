import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { totalResources, quantity } from '../src/inventory.js';
import { itemOwners } from '../src/item-lots.js';
import { routeFuel, routeTime, dockAt } from '../src/expedition.js';
import { onwardRoute, onwardStatus } from '../src/onward-travel.js';
import { siteDefinition } from '../src/region.js';
import { sectorWorld } from '../src/sector-sites.js';
import { packagedAirHeat } from '../src/packaged-water.js';
import { positionOf } from '../src/spatial.js';
import { startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const traceFile = process.env.SPACEFORTRESS_ONWARD_TRACE;
const traces = new Map();
const track = (s, label, setup) => {
  if (traceFile) traces.set(s, { label, setup, inputSHA: hash(serialize(s)), inputTick: s.tick, actions: [] });
  return s;
};
after(() => {
  if (traceFile) writeFileSync(traceFile, JSON.stringify([...traces].map(([s, trace]) => ({ ...trace,
    endpointSHA: hash(serialize(s)), endpointTick: s.tick,
    endpoint: s.mission ? { site: s.mission.site, phase: s.mission.phase } : null,
  })), null, 2));
});
const action = (s, id, args = {}) => {
  const result = executeAction(s, id, args);
  traces.get(s)?.actions.push({ tick: s.tick, id, args: structuredClone(args), ok: result.ok, code: result.reason || result.code || null });
  return result;
};
const act = (s, id, args = {}) => {
  const result = action(s, id, args);
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
const tick = s => act(s, 'simulation.step', { ticks: 1 });
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-8, `${label}: ${a} != ${b}`);
const people = s => s.mission.returnCrew.map(id => s.crew.find(c => c.id === id));
const frontier = s => Object.keys(s.sites).find(id => id.startsWith('outcrop-'));
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'exact saved continuation');
function until(s, predicate, label, limit = 120, advance = () => tick(s)) {
  for (let n = 0; n < limit && !predicate(); n++) advance();
  assert.ok(predicate(), `${label} at tick ${s.tick}; phase=${s.mission?.phase || s.departure?.status || 'idle'}`);
}
function reload(s, label) {
  const copy = track(deserialize(serialize(s)), label, { restoredFrom: hash(serialize(s)) });
  same(s, copy);
  return copy;
}
function owners(s) {
  const inventories = itemOwners(s);
  assert.equal(new Set(inventories.map(owner => owner.inventory)).size, inventories.length);
  const ids = inventories.flatMap(owner => owner.inventory._items || []).map(item => item.id);
  assert.equal(new Set(ids).size, ids.length, 'every discrete item has exactly one physical owner');
}
// Finite original region2 stores, ordinary freight/preflight jobs and controls.
// No resource grants, movement edits, needs resets or unbounded colony runs.
function colony(label) {
  const s = track(createGame(74219, { regionSchema: 2 }), label, { seed: 74219, regionSchema: 2 });
  for (const site of Object.values(s.sites)) for (const tile of site.tiles)
    if (tile.machine) act(s, 'production.enable', { site: site.id, ...positionOf(tile), enabled: false });
  for (const c of s.crew) {
    act(s, 'crew.routine', { crew: c.id, policy: 'work' });
    act(s, 'crew.possessions.collect', { crew: c.id, enabled: false });
    for (const labor of Object.keys(c.labors)) act(s, 'crew.labor', { crew: c.id, labor, enabled: labor === 'hauling' });
  }
  return s;
}
function freight(s, items, site = null) {
  const job = act(s, site ? 'freight.unload' : 'freight.load', { ...(site ? { site } : {}), items }).job;
  until(s, () => !s.jobs.some(j => j.id === job), 'physical freight work completes', 120);
  owners(s);
}
function wreck(s, items = { fuel: 5, food: 2, air: 4, components: 2 }) {
  if (items) freight(s, items);
  act(s, 'expedition.launch', { site: 'wreck', crewIds: ['crew-2', 'crew-4'] });
  until(s, () => s.mission?.phase === 'working', 'supplied home departure and wreck landing', 180);
  assert.equal(s.mission.site, 'wreck');
  assert.ok(people(s).every(c => c.site === 'wreck' && c.health > 0));
}
function recordedTick(s) {
  startRecording(s);
  tick(s);
  stopRecording(s);
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse);
  assert.equal(rows.at(-1).reason, 'stopped', 'single-tick event recording is complete');
  return rows.flatMap(row => row.event ? [row.event] : []);
}
function departOnward(s, to) {
  const before = totalResources(s).fuel, locations = people(s).map(c => [c.id, c.site, ...Object.values(positionOf(c))]);
  const ready = onwardStatus(s, to);
  assert.equal(ready.ok, true, ready.message);
  act(s, 'expedition.onward', { site: to });
  assert.equal(s.mission.phase, 'boarding');
  assert.equal(totalResources(s).fuel, before, 'planning spends no fuel');
  assert.deepEqual(people(s).map(c => [c.id, c.site, ...Object.values(positionOf(c))]), locations, 'planning does not move passengers');
  let departure;
  until(s, () => s.mission.phase === 'outbound', 'native onward boarding', 24, () => {
    departure ||= recordedTick(s).find(event => event.id === 'expedition.onward.departed');
  });
  assert.ok(departure, 'departure has a named semantic event');
  assert.equal(s.mission.site, to);
  assert.equal(s.mission.remaining, ready.route.travel);
  close(totalResources(s).fuel, before - ready.route.fuel, 'only onward-leg propellant consumed');
  close(s.shuttle.supplies.fuel, s.mission.returnFuel, 'target-home fuel remains in service stores');
  close(s.mission.returnFuel, routeFuel(s, to) / 2, 'new target return reserve');
  close(departure.airHeat, departure.suitRefills.reduce((n, refill) => n + refill.airHeat, 0), 'refill heat has one recipient ledger');
  for (const refill of departure.suitRefills) {
    close(refill.airHeat, refill.oxygenHeat + refill.ventedInertHeat, 'oxygen and vented inert split the paid mix heat');
    assert.equal(refill.to, 100);
  }
  owners(s);
  return departure;
}

test('native home → wreck → frontier → home preserves freight, salvaged cargo and remote imports across reload', () => {
  const s = colony('round-trip'), initialFuel = totalResources(s).fuel;
  wreck(s);
  freight(s, { components: 1 }, 'wreck');
  const dock = dockAt(s.sites.wreck), imported = structuredClone(dock.imports);
  act(s, 'crew.labor', { crew: 'crew-2', labor: 'mining', enabled: true });
  const mine = act(s, 'job.order', { site: 'wreck', x: 5, y: 6, z: 0, kind: 'mine' }).job;
  until(s, () => !s.jobs.some(j => j.id === mine) && quantity(s.mission.cargo) === 5, 'native salvage reaches shuttle cargo', 80);
  const cargo = structuredClone(s.mission.cargo), freightItems = structuredClone(s.shuttle.freight._items);
  const target = frontier(s), route = onwardRoute(s, 'wreck', target);
  const beforeHeat = packagedAirHeat(s.shuttle.supplies) + packagedAirHeat(s.shuttle.freight);
  const departure = departOnward(s, target);
  close(beforeHeat - packagedAirHeat(s.shuttle.supplies) - packagedAirHeat(s.shuttle.freight), departure.airHeat, 'sealed air loses exactly the paid refill heat');
  const copy = reload(s, 'round-trip-in-flight');
  const custody = state => {
    assert.deepEqual(dockAt(state.sites.wreck).imports, imported);
    assert.deepEqual(state.mission.cargo, cargo);
    assert.deepEqual(state.shuttle.freight._items, freightItems);
    owners(state);
  };
  until(s, () => s.mission.phase === 'working', 'frontier arrival', route.travel, () => { tick(s); tick(copy); custody(s); custody(copy); });
  same(s, copy);
  assert.equal(s.mission.onward, undefined);
  act(s, 'expedition.recall'); act(copy, 'expedition.recall');
  until(s, () => !s.mission, 'native target-home return', routeTime(s, target) + 24, () => { tick(s); tick(copy); });
  same(s, copy); reload(s, 'round-trip-home');
  close(totalResources(s).fuel, initialFuel - routeFuel(s, 'wreck') / 2 - route.fuel - routeFuel(s, target) / 2, 'each flown leg charged once');
  assert.deepEqual(dock.imports, imported);
  assert.ok(s.crew.every(c => c.site === 'surface' && c.health > 0));
  freight(s, { components: 1 }, 'surface');
  assert.equal(s.shuttle.freight.components || 0, 0);
  assert.deepEqual(dock.imports, imported);
  // Use the ordinary eligible-team selector while returned goods are still
  // being carried; no arbitrary passenger must abandon an active shipment.
  act(s, 'expedition.launch', { site: 'wreck' });
  until(s, () => s.mission?.phase === 'working', 'ordinary revisit retains source site', 180);
  assert.deepEqual(dockAt(s.sites.wreck).imports, imported);
  assert.equal(s.sites.wreck.tiles.find(t => t.x === 5 && t.y === 6).building, null, 'mined salvage is not regenerated');
  reload(s, 'round-trip-revisit');
});

test('unfunded onward is atomic; pending onward reloads and can resume source work without payment', () => {
  const missing = colony('unfunded'); wreck(missing, null);
  const before = serialize(missing), target = frontier(missing), status = onwardStatus(missing, target);
  assert.equal(status.ok, false); assert.equal(status.code, 'missing_supplies');
  assert.equal(action(missing, 'expedition.onward', { site: target }).ok, false);
  assert.equal(serialize(missing), before, 'rejected preview and action change no physical state');
  const s = colony('cancel-boarding'); wreck(s);
  const fuel = totalResources(s).fuel, supplies = structuredClone(s.shuttle.supplies), cargo = structuredClone(s.shuttle.freight);
  act(s, 'expedition.onward', { site: frontier(s) });
  assert.equal(s.mission.phase, 'boarding');
  const copy = reload(s, 'cancel-boarding-reload');
  act(s, 'expedition.resume'); act(copy, 'expedition.resume');
  same(s, copy);
  assert.equal(s.mission.phase, 'working'); assert.equal(s.mission.site, 'wreck'); assert.equal(s.mission.onward, undefined);
  assert.equal(totalResources(s).fuel, fuel); assert.deepEqual(s.shuttle.supplies, supplies); assert.deepEqual(s.shuttle.freight, cargo);
  reload(s, 'cancel-resumed');
});

test('mid-leg onward recall spends the target-home reserve once and uses the ordinary home route', () => {
  const s = colony('mid-leg-recall'); wreck(s);
  const target = frontier(s); departOnward(s, target); tick(s);
  const remaining = s.mission.remaining, fuel = totalResources(s).fuel, reserve = s.mission.returnFuel;
  assert.ok(remaining > 0 && remaining < onwardRoute(s, 'wreck', target).travel);
  const cargo = structuredClone(s.shuttle.freight);
  act(s, 'expedition.recall');
  assert.equal(s.mission.phase, 'returning'); assert.equal(s.mission.onward, undefined);
  assert.equal(s.mission.remaining, routeTime(s, target)); assert.equal(s.mission.returnFuel, 0);
  close(totalResources(s).fuel, fuel - reserve, 'turn-back consumes the held home reserve');
  const copy = reload(s, 'mid-leg-returning');
  until(s, () => !s.mission, 'turn-back arrives home', routeTime(s, target), () => { tick(s); tick(copy); });
  same(s, copy); assert.deepEqual(s.shuttle.freight, cargo);
  close(totalResources(s).fuel, fuel - reserve, 'arrival does not charge a second return');
  assert.equal(s.sites[target].explored, false, 'turn-back does not fabricate a destination visit');
});

test('an unusable destination holds the paid onward flight at arrival and permits home recall', () => {
  const s = colony('unusable-destination'); wreck(s);
  const target = frontier(s); departOnward(s, target);
  const dock = dockAt(s.sites[target]), fuel = totalResources(s).fuel, reserve = s.mission.returnFuel;
  // Explicit post-departure hazard boundary, not a fabricated trip or resource.
  dock.hp = 0;
  traces.get(s)?.actions.push({ tick: s.tick, external: 'destination dock destroyed after departure', target, position: positionOf(dock) });
  until(s, () => s.mission.remaining === 1, 'paid flight reaches unusable dock', onwardRoute(s, 'wreck', target).travel);
  for (let i = 0; i < 3; i++) tick(s);
  assert.equal(s.mission.phase, 'outbound'); assert.equal(s.mission.remaining, 1);
  assert.deepEqual(s.mission.onward, { from: 'wreck', to: target });
  assert.ok(people(s).every(c => c.site === 'transit'));
  assert.equal(s.sites[target].explored, false);
  assert.equal(totalResources(s).fuel, fuel); assert.equal(s.mission.returnFuel, reserve);
  reload(s, 'unusable-arrival-reload');
  act(s, 'expedition.recall');
  assert.equal(s.mission.remaining, routeTime(s, target));
  until(s, () => !s.mission, 'home recall from unusable destination', routeTime(s, target));
  close(totalResources(s).fuel, fuel - reserve, 'only the home reserve is spent after the failed landing');
  assert.ok(s.crew.every(c => c.site === 'surface' && c.health > 0));
});

test('onward first-sector landing carries and consumes a finite kit only on actual arrival', () => {
  const s = colony('first-sector'), planetId = siteDefinition(s, 'surface').planetId, world = sectorWorld(s, planetId);
  // Survey unlock is an explicit scenario boundary; this does not claim a
  // second paid satellite test. All kit/freight/flight resources remain finite.
  s.satellites = { [planetId]: { launchedAt: 0, site: 'surface', position: { x: 16, y: 11, z: 0 } } };
  traces.get(s)?.actions.push({ tick: s.tick, external: 'pre-unlocked satellite survey', planetId });
  const target = act(s, 'expedition.surveyed', { planetId, x: (world.landing.x + 1) % world.width, y: world.landing.y, crewIds: ['crew-2', 'crew-4'] }).site;
  act(s, 'expedition.cancel_departure');
  const route = onwardRoute(s, 'wreck', target), fuel = Math.max(0, route.fuel + routeFuel(s, target) / 2 - routeFuel(s, 'wreck') / 2);
  wreck(s, { fuel, food: 2, air: 4, alloy: 6, components: 2 });
  const totals = totalResources(s);
  departOnward(s, target);
  assert.equal(s.mission.kitReserved, true); assert.equal(dockAt(s.sites[target]), undefined);
  assert.equal(s.shuttle.supplies.alloy, 6); assert.equal(s.shuttle.supplies.components, 2);
  const copy = reload(s, 'first-sector-in-flight');
  until(s, () => s.mission.remaining === 1, 'first-sector arrival boundary', route.travel, () => { tick(s); tick(copy); });
  // Detached hazard branch: an unusable first landing must retain its kit,
  // remain saveable and allow recall, without affecting the native arrival.
  const blocked = deserialize(serialize(s)), landing = siteDefinition(blocked,target).landing;
  const landingTile = blocked.sites[target].tiles.find(t=>t.x===landing.x&&t.y===landing.y&&(t.z||0)===(landing.z||0));
  landingTile.terrain = 'rock';
  const blockedFuel = totalResources(blocked).fuel;
  tick(blocked);
  assert.equal(blocked.mission.phase,'outbound'); assert.equal(blocked.mission.remaining,1);
  assert.equal(blocked.mission.kitReserved,true); assert.equal(dockAt(blocked.sites[target]),undefined);
  assert.equal(blocked.shuttle.supplies.alloy,6); assert.equal(blocked.shuttle.supplies.components,2);
  assert.equal(totalResources(blocked).fuel,blockedFuel);
  reload(blocked,'first-sector-blocked-arrival');
  act(blocked,'expedition.recall'); assert.equal(blocked.mission.phase,'returning');
  const events = recordedTick(s); tick(copy); same(s, copy);
  assert.equal(s.mission.phase, 'working'); assert.equal(s.mission.kitReserved, false); assert.equal(s.mission.onward, undefined);
  assert.ok(dockAt(s.sites[target]));
  assert.ok(events.some(event => event.id === 'expedition.kit.deployed'));
  assert.ok(events.some(event => event.id === 'expedition.onward.arrived'));
  assert.equal(totalResources(s).alloy, totals.alloy - 6); assert.equal(totalResources(s).components, totals.components - 2);
  assert.equal(s.shuttle.supplies.alloy || 0, 0); assert.equal(s.shuttle.supplies.components || 0, 0);
  reload(s, 'first-sector-arrived');
});
