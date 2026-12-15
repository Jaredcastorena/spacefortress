import test from 'node:test';
import assert from 'node:assert/strict';
import { RECIPES, VERSION } from '../src/data.js';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage, syncResources } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { MELTING_KELVIN } from '../src/water-thermal.js';
import { packagedIce } from '../src/packaged-water.js';
import {
  validateOriginalProductionPowerReserve, validateProductionPowerReserves,
} from '../src/production-power-reserve-persistence.js';

const target = { site: 'surface', x: 12, y: 10, z: 0 };
const machine = s => at(s.sites.surface, target.x, target.y).machine;
const flags = ['autoHeat', 'iceAwaitingUnload'];
const validators = [validateOriginalProductionPowerReserve, validateProductionPowerReserves];
function prepared(remainingHeat = 9.75) {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface;
  const tile = at(site, target.x, target.y);
  assert.equal(tile.building, null);
  Object.assign(tile, { building: 'iceProcessor', hp: 100, cable: { hp: 100, enabled: true } });
  initializeStorage(tile);
  initializeElectrical(tile);
  tile.machine.progress = RECIPES.iceProcessor.duration;
  tile.machine.batch = packagedIce(2, 2 * MELTING_KELVIN - remainingHeat);
  if (remainingHeat === 0) tile.machine.iceAwaitingUnload = true;
  syncResources(s);
  refreshPower(s, site);
  return s;
}
function act(s, id, enabled = true) {
  const result = executeAction(s, id, { ...target, enabled }, 'test');
  assert.ok(result.ok, result.message);
}
function reload(s) {
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(serialize(restored) === bytes, 'loading preserves the exact paid batch and power state');
  return restored;
}

test('automatic heating preserves paid labor, ice temperature and the other workshop switches', () => {
  const s = prepared(), batch = structuredClone(machine(s).batch);
  for (const key of flags) assert.ok(!Object.hasOwn(machine(s), key));
  for (const id of ['standby', 'daylight', 'surplus_heat', 'heat_storage', 'auto_heat']) act(s, 'production.' + id);
  const loaded = reload(s);
  assert.equal(machine(loaded).autoHeat, true);
  act(loaded, 'production.auto_heat', false);
  const m = machine(reload(loaded));
  for (const key of flags) assert.ok(!Object.hasOwn(m, key));
  for (const key of ['productionStandby', 'daylightOnly', 'surplusHeat', 'heatStorage']) assert.equal(m[key], true);
  assert.equal(m.progress, RECIPES.iceProcessor.duration);
  assert.deepEqual(m.batch, batch);
  assert.deepEqual(m.output, {});
});

test('a prepared hot batch awaits unloading independently of the automatic setting', () => {
  const s = prepared(0), batch = structuredClone(machine(s).batch);
  act(s, 'production.auto_heat');
  const loaded = reload(s);
  for (const key of flags) assert.equal(machine(loaded)[key], true);
  act(loaded, 'production.auto_heat', false);
  const m = machine(reload(loaded));
  assert.ok(!Object.hasOwn(m, 'autoHeat'));
  assert.equal(m.iceAwaitingUnload, true);
  assert.deepEqual(m.batch, batch);
  assert.deepEqual(m.output, {});
});

test('a version 160 projection migrates with heating off and cannot inject either new field', () => {
  const legacy = JSON.parse(serialize(prepared()));
  legacy.version = 160;
  const loaded = reload(deserialize(JSON.stringify(legacy)));
  assert.equal(loaded.version, VERSION);
  assert.deepEqual(machine(loaded).batch, machine(legacy).batch);
  for (const key of flags) {
    assert.ok(!Object.hasOwn(machine(loaded), key));
    machine(legacy)[key] = true;
    assert.throws(() => deserialize(JSON.stringify(legacy)), /legacy automatic ice heating/i);
    delete machine(legacy)[key];
  }
});

// Exercise descriptor and ownership checks without requiring a complete colony.
function installed() {
  const tile = { x: 0, y: 0, z: 3, building: 'iceProcessor', site: 'wreck' };
  initializeStorage(tile);
  const wreck = { id: 'wreck', size: 1, levels: [{ z: 0 }, { z: 3 }], tiles: [{ x: 0, y: 0, z: 0 }, tile] };
  return { s: { version: 161, sites: { wreck } }, tile, m: tile.machine };
}
function reject(edit) {
  const fixture = installed();
  edit(fixture);
  for (const validate of validators) assert.throws(() => validate(fixture.s), /production power reserve/i);
}

test('both flags require sparse true data on exactly one installed ice processor', () => {
  let read = false;
  for (const key of flags) {
    const { s, m } = installed();
    m[key] = true;
    for (const validate of validators) validate(s);
    for (const version of [40, 138, 142, 158, 159, 160]) {
      assert.throws(() => validateOriginalProductionPowerReserve(s, version), /legacy automatic ice heating/i);
    }
    for (const value of [false, 0, 1, 'true', {}, null, undefined]) reject(({ m }) => { m[key] = value; });
    reject(({ m }) => Object.defineProperty(m, key, { value: true }));
    reject(({ m }) => Object.defineProperty(m, key, { enumerable: true, get() { read = true; return true; } }));
    reject(({ m }) => Object.setPrototypeOf(m, { [key]: true }));
    reject(({ m }) => { m[Symbol(key)] = true; });
    reject(({ tile }) => { tile[key] = true; });
    reject(({ m, tile }) => { m[key] = true; tile.building = 'refinery'; });
    reject(({ m, tile }) => { m[key] = true; tile.site = 'surface'; });
    reject(({ m, tile }) => { m[key] = true; tile.z = 0; });
    reject(({ m, s }) => { m[key] = true; s.shadow = m; });
  }
  assert.equal(read, false);
});

test('heating readings and disguised settings cannot be serialized as machine controls', () => {
  for (const key of ['phase', 'message', 'heatRemaining', 'laborRemaining', 'ratedKW']) {
    reject(({ m }) => { m[key] = 'forged'; });
  }
  for (const key of ['automaticHeating', 'auto_heat', 'autoIceHeat', 'autoHeatStatus', 'ice_awaiting_unload', 'iceAwaitingUnloadCopy']) {
    for (const version of [157, 160, 161]) reject(({ s, m }) => { s.version = version; m[key] = true; });
  }
});
