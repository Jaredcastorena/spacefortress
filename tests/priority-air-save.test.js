import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/data.js';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { add, extract, initializeStorage, syncResources } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { validateOriginalProductionPowerReserve, validateProductionPowerReserves } from '../src/production-power-reserve-persistence.js';

const tank = s => at(s.sites.surface, 11, 8);
function colony() {
  const s = createGame(74219, { regionSchema: 2 }), tile = tank(s);
  tile.building = 'gasTank';
  initializeStorage(tile);
  initializeElectrical(tile);
  refreshPower(s, s.sites.surface);
  return s;
}

test('a disabled tank with a full buffer retains fractional priority across an exact reload', () => {
  const s = colony(), machine = tank(s).machine;
  add(machine.input, extract(at(s.sites.surface, 8, 10).stock, { air: 20 }));
  syncResources(s);
  machine.enabled = false;
  machine.priorityAir = 14.375;
  at(s.sites.surface, 7, 7).machine.recycleOnly = true;
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(serialize(restored) === bytes, 'all saved bytes survive admission');
  assert.equal(tank(restored).machine.input.air, 20);
  assert.equal(tank(restored).machine.priorityAir, 14.375);
  assert.equal(tank(restored).machine.enabled, false);
  assert.equal(at(restored.sites.surface, 7, 7).machine.recycleOnly, true);
});

test('schema 150 has no implicit priority and cannot introduce a future tank setting', () => {
  const s = colony();
  const migrated = deserialize(serialize({ ...s, version: 150 }));
  assert.ok(!Object.hasOwn(tank(migrated).machine, 'priorityAir'));
  assert.ok(serialize(migrated) === serialize(s), 'only the schema changes');
  tank(s).machine.priorityAir = 60;
  assert.throws(() => deserialize(serialize({ ...s, version: 150 })), /legacy priority air/i);
  for (const version of [40, 121, 149, 150]) {
    assert.throws(() => validateOriginalProductionPowerReserve(s, version), /legacy priority air/i);
  }
  tank(s).machine.priorityAir = 0;
  assert.throws(() => deserialize(serialize(s)), /invalid priority air/i);
});

// Isolate the descriptor walk on a remote upper deck. Device availability
// and airlock configuration are checked separately from ownership.
function installed() {
  const lower = { x: 0, y: 0, z: 0, terrain: 'floor', building: null };
  const tile = { ...lower, z: 2, building: 'gasTank', hp: 100 };
  initializeStorage(tile);
  tile.machine.priorityAir = 80;
  const site = { id: 'wreck', size: 1, levels: [{ z: 0 }, { z: 2 }], tiles: [lower, tile] };
  const s = { version: VERSION, sites: { wreck: site } };
  return { s, site, tile, machine: tile.machine };
}
const validators = [validateOriginalProductionPowerReserve, validateProductionPowerReserves];
function reject(change) {
  const fixture = installed();
  change(fixture);
  for (const validate of validators) assert.throws(() => validate(fixture.s), /production power reserve/i);
}

test('saved priority admits finite positive remainders above the delivery tolerance through 80', () => {
  for (const amount of [1.000001e-9, 0.25, 79.999, 80]) {
    const { s, tile, machine } = installed();
    machine.priorityAir = amount;
    Object.assign(tile, { hp: 0, fire: { intensity: 1 }, airlockOwner: { binding: 'airlock-1' } });
    for (const validate of validators) validate(s);
    assert.equal(machine.priorityAir, amount);
  }
  for (const amount of [undefined, null, NaN, -Infinity, Infinity, -1, 0, 1e-10, 1e-9, 80.0001, '60', true, [5], { amount: 5 }]) {
    reject(({ machine }) => { machine.priorityAir = amount; });
  }
});

test('priority requires one installed gas tank and cannot also select other machine controls', () => {
  for (const change of [
    ({ tile }) => { tile.building = 'scrubber'; },
    ({ tile }) => { tile.building = 'waterTank'; },
    ({ tile }) => { tile.building = 'refinery'; },
    ({ tile }) => { tile.machine = { priorityAir: 10 }; },
    ({ tile }) => { tile.site = 'surface'; },
    ({ tile }) => { tile.z = 0; },
    ({ site }) => { site.levels[1].z = 3; },
    ({ site }) => { site.tiles.reverse(); },
    ({ site, machine }) => Object.assign(site.tiles[0], { building: 'gasTank', machine }),
    ({ s, machine }) => { s.other = machine; },
    ({ s, tile }) => { s.other = tile; },
    ({ s, site }) => { s.other = site.tiles; },
    ({ s, site }) => { s.other = site.levels; },
    ({ s }) => { s.other = s; },
    ({ machine }) => { machine.input.priorityAir = 1; },
    ({ machine }) => { machine.productionPowerReserve = { schema: 1, pauseAt: 10, resumeAt: 30, holding: false }; },
    ...['recycleOnly', 'productionStandby', 'surplusHeat', 'heatStorage'].map(key => ({ machine }) => { machine[key] = true; }),
  ]) reject(change);
});

test('priority rejects hidden, inherited, accessor and shadow fields without reading getters', () => {
  let reads = 0;
  const getter = { enumerable: true, get() { reads++; return 40; } };
  for (const change of [
    ({ machine }) => { machine.priority_air = 1; },
    ({ machine }) => { machine[Symbol('priorityAir')] = 1; },
    ({ s }) => { s.other = { PriorityAirBackup: 1 }; },
    ({ s }) => { s.other = Object.create({ priorityAir: 1 }); },
    ({ machine }) => Object.defineProperty(machine, 'priorityAir', { enumerable: false }),
    ({ machine }) => Object.defineProperty(machine, 'priorityAir', getter),
    ({ tile }) => Object.defineProperty(tile, 'machine', { enumerable: false }),
    ({ tile }) => Object.defineProperty(tile, 'building', getter),
    ({ s, machine }) => Object.defineProperty(s, 'alias', { value: machine }),
    ({ s }) => Object.defineProperty(s, 'version', getter),
  ]) reject(change);
  assert.equal(reads, 0);
});
