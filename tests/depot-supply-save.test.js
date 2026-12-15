import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, deserialize, serialize, updateRooms } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { inputBatchesWanted, validateOriginalWorkshopSupplies, validateProduction } from '../src/production.js';
import { depotSupplyDemand } from '../src/workshop-supplies.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const producers = [['iceProcessor', 0], ['waterReclaimer', 1000], ['atmosphere', 7]];
const home = { site: 'surface', x: 13, y: 10, z: 0 };
const depot = { x: 8, y: 10, z: 0 };
const tile = (s, p) => at(s.sites[p.site], p.x, p.y, p.z);
const ok = result => assert.ok(result.ok, result.message);
function reload(s) {
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(serialize(restored) === bytes, 'save round trip preserves all bytes');
  return restored;
}

// Install empty machines to isolate order persistence from construction.
function workshop(building) {
  const s = fresh(), t = tile(s, home);
  t.building = building;
  initializeElectrical(t);
  refreshPower(s, s.sites.surface);
  return s;
}

test('player and agent select the same depot order before choosing an output store', () => {
  for (const [building, limit] of producers) {
    const s = workshop(building), copy = structuredClone(s);
    const api = createAgentInterface(() => copy), controls = controlBindings(() => s);
    const args = { ...home, mode: 'depotSupply', limit };
    ok(controls.setProductionOrder(s, args.site, args.x, args.y, args.mode, args.limit, args.z));
    ok(api.act('production.order', args));
    assert.ok(serialize(copy) === serialize(s), building);
    const restored = reload(s), t = tile(restored, home);
    assert.deepEqual(t.machine.order, { mode: 'depotSupply', limit, remaining: 0, priority: 1 });
    assert.equal(inputBatchesWanted(restored, restored.sites.surface, t), 0);
    const quote = depotSupplyDemand(restored, home.site, t);
    assert.deepEqual([quote.blocked, quote.extra, quote.missing], ['choose_depot', limit, 0]);
  }
});

test('remote air and water orders reload with the same links and withdrawal floors', () => {
  const s = fresh(), site = s.sites.wreck, output = { x: 11, y: 8, z: 0 };
  const owners = producers.map(([, limit], i) => ({ site: site.id, x: 8 + i, y: 8, z: 0, mode: 'depotSupply', limit }));
  function install(p, building) {
    const t = at(site, p.x, p.y);
    Object.assign(t, { building, terrain: 'floor', hp: 100 });
    initializeStorage(t);
    initializeElectrical(t);
  }
  install(output, 'stockpile');
  owners.forEach((p, i) => install(p, producers[i][0]));
  updateRooms(site);
  refreshPower(s, site);
  ok(executeAction(s, 'supply.crew_buffer', { site: site.id, ...output, count: 2 }, 'player'));
  ok(executeAction(s, 'depot.reserve', { site: site.id, ...output, resource: 'water', minimum: 3 }, 'player'));
  for (const { site, x, y, z, mode, limit } of owners) {
    ok(executeAction(s, 'production.links', { site, x, y, z, inputs: null, outputs: [output] }, 'player'));
    ok(executeAction(s, 'production.order', { site, x, y, z, mode, limit }, 'agent'));
  }
  const restored = reload(s);
  for (const p of owners) {
    const t = tile(restored, p), d = depotSupplyDemand(restored, p.site, t);
    assert.deepEqual(t.machine.supplyLinks, { inputs: null, outputs: [output] });
    assert.deepEqual([d.minimum, d.crew, d.extra], t.building === 'atmosphere' ? [0, 10, p.limit] : [3, 2, p.limit]);
    assert.equal(d.depot, 'tile:wreck:11:8');
  }
});

test('a version-only schema 156 projection preserves existing orders and cannot introduce depotSupply', () => {
  const s = workshop('iceProcessor'), t = tile(s, home);
  ok(executeAction(s, 'production.links', { ...home, inputs: null, outputs: [depot] }, 'player'));
  ok(executeAction(s, 'production.order', { ...home, mode: 'waterDispatch', limit: 9 }, 'player'));
  const projected = () => serialize({ ...s, version: 156 });
  assert.ok(serialize(deserialize(projected())) === serialize(s), 'only the version changes');
  ok(executeAction(s, 'production.order', { ...home, mode: 'depotSupply', limit: 9 }, 'player'));
  const before = serialize(s);
  for (const version of [40, 131, 147, 155, 156]) {
    assert.throws(() => validateOriginalWorkshopSupplies({ version, sites: { surface: { tiles: [t] } } }), /depot.*older save/i);
  }
  assert.throws(() => deserialize(projected()), /depot.*older save/i);
  assert.ok(serialize(s) === before);
  reload(s);
});

test('unsupported owners and malformed depot orders fail without changing existing settings', () => {
  const s = workshop('atmosphere'), args = { ...home, mode: 'depotSupply', limit: 4 };
  ok(executeAction(s, 'production.order', args, 'player'));
  const original = serialize(s);
  for (const patch of [{ limit: -1 }, { limit: 0.25 }, { limit: 1001 }, { limit: '4' }, { mode: 'depotsupply' }]) {
    const result = executeAction(s, 'production.order', { ...args, ...patch }, 'agent');
    assert.equal(result.code, 'invalid_arguments');
    assert.ok(serialize(s) === original);
  }
  const rejected = executeAction(s, 'production.order', { ...args, x: 7, y: 9 }, 'player');
  assert.equal(rejected.ok, false);
  assert.equal(rejected.reason, 'depot_supply_owner');
  assert.ok(serialize(s) === original);
  const farm = at(s.sites.surface, 7, 9);
  farm.machine.order.mode = 'depotSupply';
  assert.throws(() => validateProduction(s), /depot refill production/i);
  assert.throws(() => deserialize(serialize(s)), /depot refill production/i);
  for (const patch of [{ limit: -1 }, { limit: 0.25 }, { limit: 1001 }, { limit: '4' }, { remaining: 1 }]) {
    const changed = JSON.parse(original);
    Object.assign(tile(changed, home).machine.order, patch);
    assert.throws(() => validateProduction(changed), /production order/i);
    if (patch.remaining || patch.limit === 1001) assert.throws(() => deserialize(serialize(changed)), /production order/i);
  }
});
