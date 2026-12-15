import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { add, extract, syncResources } from '../src/inventory.js';
import { validateOriginalProductionPowerReserve, validateProductionPowerReserves } from '../src/production-power-reserve-persistence.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const scrubber = s => s.sites.surface.tiles.find(t => t.building === 'scrubber');
const machine = s => scrubber(s).machine;
function toggle(s, enabled, action = 'life_support.recycle_only') {
  const { x, y, z } = scrubber(s);
  const result = executeAction(s, action, { site: 'surface', x, y, z, enabled }, 'test');
  assert.ok(result.ok, result.message);
}
function roundTrip(s) {
  const bytes = serialize(s), copy = deserialize(bytes);
  assert.ok(serialize(copy) === bytes, 'reload preserves the entire save exactly');
  return copy;
}

test('scrubber recycling stays sparse and survives reload independently of power and stored supplies', () => {
  const s = fresh(), depot = s.sites.surface.tiles.find(t => t.stock?.air >= 2);
  add(machine(s).input, extract(depot.stock, { air: 2 }));
  syncResources(s);
  const initial = structuredClone(machine(s).input);
  assert.equal(initial.air, 2);
  assert.ok(!Object.hasOwn(machine(s), 'recycleOnly'));
  toggle(s, true);
  const active = roundTrip(s);
  assert.equal(machine(active).recycleOnly, true);
  assert.deepEqual(machine(active).input, initial);
  toggle(active, false, 'production.enable');
  const paused = roundTrip(active);
  assert.equal(machine(paused).enabled, false);
  assert.equal(machine(paused).recycleOnly, true);
  toggle(paused, false);
  const restored = roundTrip(paused);
  assert.ok(!Object.hasOwn(machine(restored), 'recycleOnly'));
  assert.equal(machine(restored).enabled, false);
  assert.deepEqual(machine(restored).input, initial);
});

test('schema 149 scrubbers migrate without any recycling flag and reject forged settings', () => {
  const s = fresh(), legacy = { ...structuredClone(s), version: 149 };
  const migrated = deserialize(serialize(legacy));
  assert.ok(!Object.hasOwn(machine(migrated), 'recycleOnly'));
  assert.ok(serialize(migrated) === serialize(s), 'only the schema changes');
  machine(legacy).recycleOnly = true;
  assert.throws(() => deserialize(serialize(legacy)), /scrubber recycling/i);
  machine(s).recycleOnly = true;
  for (const original of [40, 121, 142, 149]) {
    assert.throws(() => validateOriginalProductionPowerReserve(s, original), /scrubber recycling/i);
  }
  for (const value of [false, null, 1, 'true', {}]) {
    machine(s).recycleOnly = value;
    assert.throws(() => deserialize(serialize(s)), /scrubber recycling/i);
  }
});

// Narrow admission fixture on a declared, nonconsecutive upper deck.
function installed() {
  const lower = { x: 0, y: 0, z: 0, building: null };
  const upper = { x: 0, y: 0, z: 2, building: 'scrubber', machine: {
    enabled: true, input: { air: 2 }, output: {}, batch: {}, progress: 0, status: 'Recycling only', recycleOnly: true,
  } };
  return { version: VERSION, sites: { surface: { id: 'surface', size: 1, levels: [{ z: 0 }, { z: 2 }], tiles: [lower, upper] } } };
}
const validators = [validateOriginalProductionPowerReserve, validateProductionPowerReserves];
function rejected(change) {
  const s = installed();
  change(s, machine(s), scrubber(s));
  for (const validate of validators) assert.throws(() => validate(s), /production power reserve/i);
}

test('recycling requires one physical scrubber and never admits other workshop policies on life support', () => {
  const valid = installed(), before = JSON.stringify(valid);
  for (const validate of validators) validate(valid);
  assert.equal(JSON.stringify(valid), before);
  for (const change of [
    (s, m, tile) => { tile.building = 'refinery'; },
    (s, m, tile) => { tile.machine = { recycleOnly: true }; },
    (s, m, tile) => { tile.site = 'wreck'; },
    (s, m, tile) => { tile.z = 0; },
    s => { s.sites.surface.levels[1].z = 3; },
    s => { s.sites.surface.tiles.reverse(); },
    (s, m) => { Object.assign(s.sites.surface.tiles[0], { building: 'scrubber', machine: m }); },
    (s, m) => { s.shadow = m; },
    (s, m, tile) => { s.shadow = tile; },
    s => { s.shadow = s.sites.surface.tiles; },
    s => { s.shadow = s.sites.surface.levels; },
    s => { s.shadow = s; },
    (s, m) => { m.productionPowerReserve = { schema: 1, pauseAt: 10, resumeAt: 30, holding: false }; },
    ...['productionStandby', 'surplusHeat', 'heatStorage'].map(key => (s, m) => { m[key] = true; }),
  ]) rejected(change);
});

test('scrubber recycling rejects noncanonical fields and accessors without invoking getters', () => {
  let reads = 0;
  const getter = { enumerable: true, get() { reads++; return true; } };
  for (const change of [
    (s, m) => { m.recycleOnly = undefined; },
    (s, m) => { m.recycleOnly = new Boolean(true); },
    (s, m) => { m.recycle_only = true; },
    (s, m) => { m[Symbol('recycleOnly')] = true; },
    (s, m) => { m.input.recycleOnly = true; },
    s => { s.other = [{ RecycleOnlyBackup: true }]; },
    s => { s.other = Object.create({ recycleOnly: true }); },
    (s, m) => Object.defineProperty(m, 'recycleOnly', { enumerable: false }),
    (s, m) => Object.defineProperty(m, 'recycleOnly', getter),
    (s, m) => Object.defineProperty(s, 'other', { value: m }),
    (s, m, tile) => Object.defineProperty(tile, 'building', getter),
    (s, m, tile) => Object.defineProperty(tile, 'machine', { enumerable: false }),
    s => Object.defineProperty(s, 'version', getter),
  ]) rejected(change);
  assert.equal(reads, 0);
});
