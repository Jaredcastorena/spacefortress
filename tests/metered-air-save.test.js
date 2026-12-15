import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/data.js';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { add, extract, initializeStorage, syncResources } from '../src/inventory.js';
import {
  validateOriginalProductionPowerReserve, validateProductionPowerReserves,
} from '../src/production-power-reserve-persistence.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const machine = s => at(s.sites.surface, 7, 7).machine;
function toggle(s, id, enabled) {
  const result = executeAction(s, id, { site: 'surface', x: 7, y: 7, z: 0, enabled }, 'test');
  assert.ok(result.ok, result.message);
}
function reload(s) {
  const bytes = serialize(s), copy = deserialize(bytes);
  assert.ok(serialize(copy) === bytes, 'the entire save survives reloading exactly');
  return copy;
}

test('the meter survives recycling and manual pause without changing the stored parcel or its heat', () => {
  const s = fresh(), stock = at(s.sites.surface, 8, 10).stock;
  stock._airHeat = 40 * stock.air;
  add(machine(s).input, extract(stock, { air: 2 }));
  syncResources(s);
  assert.ok(!Object.hasOwn(machine(s), 'meteredAir'));
  toggle(s, 'life_support.meter_air', true);
  const active = reload(s);
  assert.equal(machine(active).meteredAir, true);
  assert.ok(!Object.hasOwn(machine(active), 'meterState'));
  assert.ok(!Object.hasOwn(machine(active), 'maxAirPerTick'));
  toggle(active, 'life_support.recycle_only', true);
  toggle(active, 'production.enable', false);
  const paused = reload(active);
  assert.equal(machine(paused).enabled, false);
  assert.equal(machine(paused).recycleOnly, true);
  assert.equal(machine(paused).meteredAir, true);
  toggle(paused, 'life_support.recycle_only', false);
  const meterOnly = reload(paused);
  assert.ok(!Object.hasOwn(machine(meterOnly), 'recycleOnly'));
  assert.equal(machine(meterOnly).meteredAir, true);
  toggle(active, 'life_support.meter_air', false);
  const cleared = machine(reload(active));
  assert.ok(!Object.hasOwn(cleared, 'meteredAir'));
  assert.equal(cleared.recycleOnly, true);
  assert.deepEqual(cleared.input, { air: 2, _airHeat: 80 });
  assert.deepEqual(machine(meterOnly).input, cleared.input);
});

test('schema 158 keeps recycling and rejects a future meter before migration', () => {
  const s = fresh();
  toggle(s, 'life_support.recycle_only', true);
  const projected = () => serialize({ ...s, version: 158 });
  const migrated = deserialize(projected());
  assert.ok(serialize(migrated) === serialize(s), 'version-only projection changes just the header');
  assert.ok(!Object.hasOwn(machine(migrated), 'meteredAir'));
  toggle(s, 'life_support.meter_air', true);
  assert.throws(() => deserialize(projected()), /legacy metered air/i);
  assert.equal(machine(reload(s)).meteredAir, true);
  for (const version of [40, 149, 150, 151, 157, 158]) {
    assert.throws(() => validateOriginalProductionPowerReserve({ version, machine: { meteredAir: true } }), /legacy metered air/i);
  }
  machine(s).meteredAir = false;
  assert.throws(() => deserialize(serialize(s)), /invalid metered air/i);
  delete machine(s).meteredAir;
  at(s.sites.surface, 13, 10).machine.meteredAir = true;
  assert.throws(() => deserialize(serialize(s)), /air control owner/i);
});

// The two admission checks share the same physical owner on a remote deck.
// Availability and controller authority are checked when toggling the device.
function installed() {
  const lower = { x: 0, y: 0, z: 0, building: null };
  const tile = { x: 0, y: 0, z: 3, building: 'scrubber', terrain: 'floor', hp: 100 };
  initializeStorage(tile);
  tile.machine.meteredAir = true;
  const site = { id: 'wreck', size: 1, levels: [{ z: 0 }, { z: 3 }], tiles: [lower, tile] };
  const s = { version: VERSION, sites: { wreck: site } };
  return { s, site, lower, tile, m: tile.machine };
}
const validators = [validateOriginalProductionPowerReserve, validateProductionPowerReserves];
function reject(change) {
  const f = installed();
  change(f);
  for (const validate of validators) assert.throws(() => validate(f.s), /production power reserve/i);
}

test('both guards require a unique scrubber and allow only compatible controls', () => {
  const { s, tile, m } = installed();
  m.recycleOnly = true;
  m.enabled = false;
  tile.hp = 0;
  const before = JSON.stringify(s);
  for (const validate of validators) validate(s);
  assert.equal(JSON.stringify(s), before);
  for (const building of ['gasTank', 'atmosphere', 'refinery', 'battery', null]) {
    reject(({ tile }) => { tile.building = building; });
  }
  reject(({ m }) => { m.priorityAir = 5; });
  reject(({ tile, m }) => { tile.machine = { priorityAir: 5, ...m }; });
  for (const key of ['productionStandby', 'daylightOnly', 'surplusHeat', 'heatStorage']) {
    reject(({ m }) => { m[key] = true; });
  }
  reject(({ m }) => { m.productionPowerReserve = { schema: 1, pauseAt: 10, resumeAt: 60, holding: false }; });
  reject(({ tile }) => { tile.machine = { meteredAir: true }; });
  reject(({ tile }) => { tile.site = 'surface'; });
  reject(({ site }) => { site.levels[1].z = 1; });
  reject(({ site }) => { site.tiles.reverse(); });
  reject(({ lower, m }) => { Object.assign(lower, { building: 'scrubber', machine: m }); });
  reject(({ s, site }) => { s.other = site.tiles; });
  reject(({ s, tile }) => { s.other = tile; });
  reject(({ s, m }) => { Object.defineProperty(s, 'other', { value: m }); });
  reject(({ m }) => { m.input.meteredAir = true; });
});

test('only an enumerable true data field is saved, with no shadows or derived rate fields', () => {
  for (const value of [false, 0, 1, 0.1, 'true', undefined, null, [], { enabled: true }]) {
    reject(({ m }) => { m.meteredAir = value; });
  }
  for (const key of ['metered_air', 'MeteredAirBackup', 'meterAir', 'airMeter', 'meterState', 'maxAirPerTick', Symbol('meteredAir')]) {
    reject(({ m }) => { m[key] = true; });
    assert.throws(() => validateOriginalProductionPowerReserve({ version: 158, [key]: true }), /legacy metered air/i);
  }
  const get = () => assert.fail('admission must not invoke getters');
  reject(({ m }) => { Object.defineProperty(m, 'meteredAir', { enumerable: false }); });
  reject(({ m }) => { Object.defineProperty(m, 'meteredAir', { get }); });
  reject(({ tile }) => { Object.defineProperty(tile, 'building', { get }); });
  reject(({ s }) => { s.other = Object.create({ meteredAir: true }); });
  reject(({ s }) => { Object.defineProperty(s, 'version', { get }); });
});
