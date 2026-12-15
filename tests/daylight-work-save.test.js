import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/data.js';
import { at, createGame, deserialize, serialize, step, updateRooms } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import {
  validateOriginalProductionPowerReserve, validateProductionPowerReserves,
} from '../src/production-power-reserve-persistence.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const home = { site: 'surface', x: 13, y: 10, z: 0 };
const refinery = s => at(s.sites.surface, 13, 10).machine;
function act(s, id, args) {
  const result = executeAction(s, id, args, 'test');
  assert.ok(result.ok, result.message);
}
function reload(s) {
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(serialize(restored) === bytes, 'loading preserves the exact workshop and power state');
  return restored;
}

test('daylight scheduling is sparse and independent of standby and the battery reserve', () => {
  const s = fresh();
  assert.ok(!Object.hasOwn(refinery(s), 'daylightOnly'));
  act(s, 'production.standby', { ...home, enabled: true });
  act(s, 'production.power_reserve', { ...home, pauseAt: 85, resumeAt: 95 });
  const reserve = structuredClone(refinery(s).productionPowerReserve);
  act(s, 'production.daylight', { ...home, enabled: true });
  const loaded = reload(s);
  assert.equal(refinery(loaded).daylightOnly, true);
  act(loaded, 'production.daylight', { ...home, enabled: false });
  const cleared = refinery(reload(loaded));
  assert.ok(!Object.hasOwn(cleared, 'daylightOnly'));
  assert.equal(cleared.productionStandby, true);
  assert.deepEqual(cleared.productionPowerReserve, reserve);
});

test('a committed batch keeps its material and exact next tick when the schedule is saved', () => {
  const s = fresh(), m = refinery(s);
  // Supply one finite input at the workstation and let normal paid work start.
  m.input.ore = 1;
  act(s, 'production.enable', { site: 'surface', x: 7, y: 9, enabled: false });
  act(s, 'production.order', { ...home, mode: 'batches', limit: 1 });
  for (let i = 0; i < 30 && !m.progress; i++) step(s);
  assert.ok(m.progress > 0);
  assert.equal(m.batch.ore, 1);
  const progress = m.progress;
  act(s, 'production.daylight', { ...home, enabled: true });
  const loaded = reload(s);
  assert.equal(refinery(loaded).daylightOnly, true);
  assert.equal(refinery(loaded).progress, progress);
  assert.equal(refinery(loaded).batch.ore, 1);
  step(s);
  step(loaded);
  assert.ok(serialize(loaded) === serialize(s), 'schedule restores without resetting paid work');
});

test('a remote workshop retains its schedule separately from home', () => {
  const s = fresh(), site = s.sites.wreck, remote = { site: site.id, x: 8, y: 8, z: 0 };
  const tile = at(site, remote.x, remote.y);
  Object.assign(tile, { building: 'iceProcessor', terrain: 'floor', hp: 100 });
  initializeStorage(tile);
  initializeElectrical(tile);
  updateRooms(site);
  refreshPower(s, site);
  act(s, 'production.daylight', { ...remote, enabled: true });
  const copy = reload(s);
  assert.equal(at(copy.sites.wreck, remote.x, remote.y).machine.daylightOnly, true);
  assert.ok(!Object.hasOwn(refinery(copy), 'daylightOnly'));
});

test('schema 157 preserves standby on migration and cannot acquire a daylight schedule', () => {
  const s = fresh();
  act(s, 'production.standby', { ...home, enabled: true });
  const projected = () => serialize({ ...s, version: 157 });
  assert.ok(serialize(deserialize(projected())) === serialize(s), 'version-only projection changes just the header');
  act(s, 'production.daylight', { ...home, enabled: true });
  assert.throws(() => deserialize(projected()), /legacy workshop daylight/i);
  for (const version of [40, 138, 152, 156, 157]) {
    assert.throws(() => validateOriginalProductionPowerReserve({ version, machine: { daylightOnly: true } }), /legacy workshop daylight/i);
  }
  for (const change of [
    state => { refinery(state).daylightOnly = false; },
    state => { state.crew[0].daylightOnly = true; },
    state => { at(state.sites.surface, 7, 7).machine.daylightOnly = true; },
    state => { refinery(state).daylight_only = true; },
  ]) {
    const invalid = structuredClone(s);
    change(invalid);
    assert.throws(() => deserialize(serialize(invalid)), /production power reserve/i);
  }
});

// Isolate ownership and descriptors without passing them through JSON first.
function fixture() {
  const machine = { daylightOnly: true };
  const tile = { x: 0, y: 0, z: 4, building: 'refinery', machine };
  const lower = { x: 0, y: 0, z: 0, building: 'farm', machine: {} };
  const site = { id: 'wreck', size: 1, levels: [{ z: 0 }, { z: 4 }], tiles: [lower, tile] };
  const s = { version: VERSION, sites: { wreck: site } };
  return { s, site, lower, tile, machine };
}

test('only a unique, installed powered workshop can own a visible true daylightOnly field', () => {
  validateProductionPowerReserves(fixture().s);
  function reject(change) {
    const f = fixture();
    change(f);
    assert.throws(() => validateProductionPowerReserves(f.s), /production power reserve/i);
  }
  for (const value of [false, 0, 1, 'true', null, undefined, [], { enabled: true }]) {
    reject(({ machine }) => { machine.daylightOnly = value; });
  }
  for (const key of ['daylight_only', 'daylightOnlyBackup', 'productionDaylight', Symbol('daylightOnly')]) {
    reject(({ machine }) => { machine[key] = true; });
    assert.throws(() => validateOriginalProductionPowerReserve({ version: 157, [key]: true }), /production power reserve/i);
  }
  for (const building of ['scrubber', 'gasTank', 'battery', 'stockpile', null]) {
    reject(({ tile }) => { tile.building = building; });
  }
  reject(({ lower, machine }) => { lower.machine = machine; });
  reject(({ tile }) => { tile.site = 'surface'; });
  reject(({ tile }) => { tile.z = 1; });
  reject(({ site }) => { site.tiles.reverse(); });
  reject(({ s }) => { s.other = s; });
  reject(({ s, site }) => { s.other = site.tiles; });
  reject(({ s, machine }) => { Object.defineProperty(s, 'other', { value: machine }); });
  reject(({ machine }) => { Object.defineProperty(machine, 'daylightOnly', { enumerable: false }); });
  reject(({ machine }) => { delete machine.daylightOnly; Object.setPrototypeOf(machine, { daylightOnly: true }); });
  const get = () => assert.fail('save validation must not invoke a getter');
  reject(({ machine }) => { Object.defineProperty(machine, 'daylightOnly', { get }); });
  reject(({ tile }) => { Object.defineProperty(tile, 'building', { get }); });
  reject(({ s }) => { Object.defineProperty(s, 'version', { get }); });
});
