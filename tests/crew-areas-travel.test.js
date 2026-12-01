import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGame, at, launch, recall, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { add, extract, totalResources, syncResources, initializeStorage } from '../src/inventory.js';
import { tryDeparture } from '../src/preflight.js';
import { dockAt } from '../src/expedition.js';
import { positionOf, sameCell } from '../src/spatial.js';
import { startRecording, exportRecording, tileEntityId } from '../src/telemetry.js';

// Synthetic travel-boundary snapshots: supplies and cargo are transferred from
// actual starting stock, but loading, position and arrival setup are synthetic.
// These checks establish priority/ownership, not paid journeys or safe residence.
const hash = value => createHash('sha256').update(value).digest('hex');
const act = (s, id, args = {}) => {
  const result = executeAction(s, id, args, 'test');
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
function fixture() {
  const s = createGame(74219, { regionSchema: 2 }), depot = at(s.sites.surface, 8, 10);
  for (const site of Object.values(s.sites)) for (const t of site.tiles) if (t.machine) t.machine.enabled = false;
  for (const c of s.crew) {
    c.hunger = c.energy = c.oxygen = 100; c.life.policy = 'work';
    for (const labor of Object.keys(c.labors)) c.labors[labor] = false;
  }
  const ids = [s.crew[5].id, s.crew[3].id], crew = ids.map(id => s.crew.find(c => c.id === id));
  const supplies = extract(depot.stock, { fuel: 2, food: 2, air: 11 });
  assert.ok(supplies); add(s.shuttle.supplies, supplies); syncResources(s);
  assert.equal(launch(s, 'wreck', ids).ok, true); assert.equal(s.departure.stage, 'boarding');
  return { s, depot, ids, crew };
}
function airborne() {
  const f = fixture();
  for (const c of f.crew) Object.assign(c, { x: 16, y: 11, z: 0 });
  tryDeparture(f.s, () => {}); assert.equal(f.s.mission?.phase, 'outbound');
  return f;
}
function working() {
  const f = airborne(), site = f.s.sites.wreck, dock = dockAt(site);
  f.s.mission.phase = 'working'; f.s.mission.remaining = 0; site.explored = true;
  for (const c of f.crew) Object.assign(c, { site: site.id, ...positionOf(dock) });
  return { ...f, site, dock };
}
function shelter(s, crew, site, cells) {
  const area = act(s, 'area.create', { site, name: 'Travel precedence shelter' }).areaId;
  if (cells.length) act(s, 'area.paint', { area, cells, add: true });
  for (const c of crew) act(s, 'crew.areas', { crew: c.id, workArea: null, shelterArea: area });
  act(s, 'crew.shelter', { crewIds: crew.map(c => c.id), enabled: true });
  return area;
}
function carried(f, c, items, destination) {
  c.carry = extract(f.depot.stock, items); assert.ok(c.carry);
  c.delivery = destination; syncResources(f.s);
}
function scenario(name, f, check) {
  const { s } = f, initial = serialize(s), initialTick = s.tick;
  let ticks = 0, failure = null;
  startRecording(s);
  const tick = () => {
    assert.ok(ticks < 10, 'Synthetic case exceeded its ten-full-tick cap');
    act(s, 'simulation.step', { ticks: 1 }); ticks++;
    assert.equal(s.tick, initialTick + ticks);
  };
  const events = () => exportRecording(s).trim().split('\n').map(JSON.parse).filter(row => row.event).map(row => row.event);
  try { check({ ...f, tick, events }); }
  catch (error) { failure = { name: error.name, message: error.message }; throw error; }
  finally {
    const directory = process.env.SPACEFORTRESS_AREAS_TRAVEL_EVIDENCE;
    if (directory) {
      mkdirSync(directory, { recursive: true });
      const trace = exportRecording(s), final = serialize(s);
      writeFileSync(join(directory, `${name}.input.json`), initial);
      writeFileSync(join(directory, `${name}.final.json`), final);
      writeFileSync(join(directory, `${name}.trace.jsonl`), trace);
      writeFileSync(join(directory, `${name}.receipt.json`), `${JSON.stringify({ name, synthetic: true, initialTick, finalTick: s.tick, ticks, cap: 10, inputSHA256: hash(initial), finalSHA256: hash(final), traceSHA256: hash(trace), failure })}\n`);
    }
  }
}

test('outward boarding finishes held stock delivery and walks toward shuttle despite same-site shelter', () => {
  const f = fixture(), [c, companion] = f.crew;
  Object.assign(c, positionOf(f.depot)); Object.assign(companion, { x: 16, y: 11, z: 0 });
  carried(f, c, { alloy: 2 }, { kind: 'stock', target: positionOf(f.depot) });
  const alloy = totalResources(f.s).alloy, depotAlloy = f.depot.stock.alloy;
  scenario('outward-boarding', f, ({ s, tick, events }) => {
    shelter(s, [c], 'surface', [positionOf(c)]);
    tick();
    assert.equal(c.carry, null); assert.equal(f.depot.stock.alloy, depotAlloy + 2);
    assert.equal(totalResources(s).alloy, alloy); assert.equal(s.departure?.stage, 'boarding');
    const before = positionOf(c); tick();
    assert.equal(sameCell(c, before), false); assert.equal(c.site, 'surface');
    assert.equal(c.areaPolicy.phase, 'deferred'); assert.equal(c.areaPolicy.reason, 'boarding');
    assert.deepEqual(s.departure.crew, f.ids); assert.equal(s.mission, null);
    assert.equal(events().some(event => event.id === 'crew.shelter.cargo_set_down'), false);
  });
});

test('return boarding delivers local and shuttle parcels before entering transit despite shelter', () => {
  const f = working(), [local, salvage] = f.crew, store = at(f.site, 4, 10);
  assert.equal(store.building, null); store.building = 'stockpile'; store.hp = 100; initializeStorage(store);
  Object.assign(local, positionOf(store));
  carried(f, local, { alloy: 2 }, { kind: 'stock', target: positionOf(store) });
  carried(f, salvage, { components: 1 }, { kind: 'shuttle', target: positionOf(f.dock) });
  assert.equal(recall(f.s).ok, true); assert.equal(f.s.mission.phase, 'boarding');
  const before = totalResources(f.s);
  scenario('return-boarding', f, ({ s, tick, events }) => {
    shelter(s, f.crew, 'wreck', [positionOf(store)]);
    tick();
    assert.equal(local.carry, null); assert.equal(store.stock.alloy, 2);
    assert.equal(salvage.carry, null); assert.equal(s.mission.cargo.components, 1);
    assert.equal(s.mission.phase, 'boarding');
    tick();
    assert.equal(s.mission.phase, 'returning'); assert.ok(f.crew.every(c => c.site === 'transit'));
    assert.deepEqual(s.mission.crew, f.ids); assert.deepEqual(s.mission.returnCrew, f.ids);
    assert.equal(totalResources(s).alloy, before.alloy); assert.equal(totalResources(s).components, before.components);
    assert.equal(events().some(event => event.id === 'crew.shelter.cargo_set_down'), false);
    assert.ok(events().some(event => event.id === 'crew.shelter.state_changed' && event.next.reason === 'boarding'));
    assert.ok(events().some(event => event.id === 'expedition.salvage.delivered' && event.actor === salvage.id));
    assert.ok(events().some(event => event.id === 'expedition.return.departed'));
  });
});

test('working expedition diverts held salvage to its actual tile and reports unsafe shelter', () => {
  const f = working(), c = f.crew[0], source = at(f.site, 4, 10);
  Object.assign(c, positionOf(source));
  carried(f, c, { components: 2 }, { kind: 'shuttle', target: positionOf(f.dock) });
  const before = totalResources(f.s).components, mission = structuredClone(f.s.mission);
  scenario('working-salvage', f, ({ s, tick, events }) => {
    shelter(s, [c], 'wreck', [positionOf(source)]); tick();
    assert.equal(c.carry, null); assert.equal(c.delivery, null); assert.equal(source.drop.components, 2);
    assert.equal(sameCell(c, source), true); assert.equal(s.mission.cargo.components, undefined);
    assert.equal(totalResources(s).components, before); assert.deepEqual(s.mission, mission);
    assert.equal(c.areaPolicy.phase, 'blocked'); assert.equal(c.areaPolicy.reason, 'no_safe_cells');
    assert.equal(c.areaPolicy.sheltering, true);
    const setDown = events().filter(event => event.id === 'crew.shelter.cargo_set_down');
    assert.equal(setDown.length, 1); assert.equal(setDown[0].cargo.components, 2);
    assert.deepEqual(setDown[0].from, { entity: c.id, slot: 'carry' });
    assert.deepEqual(setDown[0].to, { entity: tileEntityId('wreck', source.x, source.y, source.z), slot: 'drop' });
    assert.equal(events().some(event => event.id === 'expedition.salvage.delivered'), false);
  });
});

test('away and transit shelter orders defer without changing mission ownership or trajectory', () => {
  for (const state of ['away', 'transit']) {
    const f = state === 'away' ? working() : airborne(), c = f.crew[0];
    scenario(`deferred-${state}`, f, ({ s, tick, events }) => {
      const mission = structuredClone(s.mission), location = { site: c.site, ...positionOf(c) };
      shelter(s, [c], 'surface', [{ x: 8, y: 10, z: 0 }]);
      assert.deepEqual(s.mission, mission, 'Shelter command leaves mission state untouched');
      tick();
      const expected = structuredClone(mission); if (state === 'transit') expected.remaining--;
      assert.deepEqual(s.mission, expected, 'Only the native transit clock may advance');
      assert.deepEqual({ site: c.site, ...positionOf(c) }, location);
      assert.equal(c.areaPolicy.phase, 'deferred'); assert.equal(c.areaPolicy.reason, state);
      assert.equal(c.areaPolicy.sheltering, true);
      assert.equal(events().some(event => event.id === 'crew.shelter.cargo_set_down'), false);
      assert.ok(events().some(event => event.id === 'crew.shelter.state_changed' && event.next.reason === state));
    });
  }
});
