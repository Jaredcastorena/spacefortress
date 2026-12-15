import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/data.js';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { validateOriginalProductionPowerReserve, validateProductionPowerReserves } from '../src/production-power-reserve-persistence.js';

const unit = s => at(s.sites.surface, 11, 8);
function colony() {
  const s = createGame(74219, { regionSchema: 2 }), tile = unit(s);
  tile.building = 'climate';
  tile.hp = 40;
  initializeElectrical(tile);
  Object.assign(tile.climate, { enabled: false, status: 'Paused by player' });
  refreshPower(s, s.sites.surface);
  return s;
}

test('a paused, damaged climate unit retains its boost setting without a live allocation', () => {
  const s = colony();
  assert.ok(!Object.hasOwn(unit(s).climate, 'heatBoost'));
  unit(s).climate.heatBoost = true;
  refreshPower(s, s.sites.surface);
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(serialize(restored) === bytes, 'admission keeps the save byte exact');
  assert.equal(unit(restored).hp, 40);
  assert.equal(unit(restored).climate.enabled, false);
  assert.equal(unit(restored).climate.heatBoost, true);
  assert.ok(restored.sites.surface.circuits.every(c => !Object.hasOwn(c, 'climateBoosts')));
});

test('schema 151 keeps ordinary climate operation and rejects injected settings and circuit aliases', () => {
  const s = colony();
  const legacy = () => serialize({ ...s, version: 151 });
  const restored = deserialize(legacy());
  assert.ok(!Object.hasOwn(unit(restored).climate, 'heatBoost'));
  assert.ok(serialize(restored) === serialize(s), 'only the version changes');
  for (const [owner, key, value] of [
    [unit(s).climate, 'heatBoost', true],
    [s.sites.surface.circuits[0], 'climateBoosts', [{ entity: 'tile:surface:11:8', kw: 1 }]],
    [s.sites.surface.circuits[0], 'climate_boosts', []],
  ]) {
    owner[key] = value;
    assert.throws(() => deserialize(legacy()), /legacy climate (heat )?boost/i);
    for (const version of [40, 141, 150, 151]) {
      assert.throws(() => validateOriginalProductionPowerReserve(s, version), /legacy climate (heat )?boost/i);
    }
    delete owner[key];
  }
});

// These small fixtures isolate save ownership. The power validator checks
// the actual circuit topology, allocation amounts and matching preview.
function fixture() {
  const lower = { x: 0, y: 0, z: 0, terrain: 'floor', building: null };
  const tile = { ...lower, z: 2, building: 'climate', hp: 100 };
  initializeElectrical(tile);
  const control = tile.climate;
  control.heatBoost = true;
  const entry = { entity: 'tile:wreck:0:0:2', kw: 2 };
  const circuit = { id: 'upper', climateBoosts: [entry] };
  const site = { id: 'wreck', size: 1, levels: [{ z: 0 }, { z: 2 }], tiles: [lower, tile], circuits: [circuit] };
  const s = { version: VERSION, sites: { wreck: site } };
  return { s, site, tile, control, circuit, entry };
}
const validators = [validateOriginalProductionPowerReserve, validateProductionPowerReserves];
function reject(change) {
  const state = fixture();
  change(state);
  for (const validate of validators) assert.throws(() => validate(state.s), /production power reserve/i);
}

test('a boost belongs to a single installed climate control on its declared deck', () => {
  const { s, tile, control, circuit } = fixture();
  const before = JSON.stringify(s);
  for (const validate of validators) validate(s);
  assert.equal(JSON.stringify(s), before);
  tile.hp = 0;
  control.enabled = false;
  delete circuit.climateBoosts;
  for (const validate of validators) validate(s);
  for (const value of [false, null, undefined, 1, 'true', [], {}]) reject(({ control }) => { control.heatBoost = value; });
  for (const change of [
    ({ tile }) => { tile.building = 'scrubber'; },
    ({ tile }) => { tile.climate = { heatBoost: true }; },
    ({ tile, control }) => { tile.machine = control; delete tile.climate; },
    ({ tile }) => { tile.site = 'surface'; },
    ({ tile }) => { tile.z = 0; },
    ({ site }) => { site.levels[1].z = 3; },
    ({ site }) => site.tiles.reverse(),
    ({ site, control }) => Object.assign(site.tiles[0], { building: 'climate', climate: control }),
    ({ s, control }) => { s.other = control; },
    ({ s, tile }) => { s.other = tile; },
    ({ s, site }) => { s.other = site.tiles; },
    ({ s, site }) => { s.other = site.levels; },
    ({ s }) => { s.other = s; },
    ({ s }) => { s.heatBoost = true; },
  ]) reject(change);
});

test('boost allocations belong only to unshared arrays on current site circuits', () => {
  for (const change of [
    ({ site, circuit }) => { site.history = circuit; site.circuits = []; },
    ({ s, site }) => { s.alias = site.circuits; },
    ({ s, circuit }) => { s.alias = circuit; },
    ({ s, circuit }) => { s.alias = circuit.climateBoosts; },
    ({ s, entry }) => { s.alias = entry; },
    ({ circuit, entry }) => { circuit.climateBoosts = entry; },
    ({ circuit, entry }) => { circuit.climateBoosts = [entry, entry]; },
    ({ circuit }) => { circuit.climateBoosts.length = 2; },
    ({ circuit }) => { circuit.climateBoosts.shadow = []; },
    ({ site }) => { site.climateBoosts = []; },
  ]) reject(change);
});

test('boost fields, allocation records and their owners reject shadow descriptors without getter reads', () => {
  let reads = 0;
  const getter = { enumerable: true, get() { reads++; return true; } };
  for (const change of [
    ({ control }) => { control['HEAT-BOOST'] = true; },
    ({ circuit }) => { circuit[Symbol('climateBoosts')] = []; },
    ({ s }) => { s.other = Object.create({ heatBoost: true }); },
    ({ s }) => { s.other = Object.create({ climateBoosts: [] }); },
    ({ control }) => Object.defineProperty(control, 'heatBoost', getter),
    ({ control }) => Object.defineProperty(control, 'heatBoost', { enumerable: false }),
    ({ tile }) => Object.defineProperty(tile, 'climate', { enumerable: false }),
    ({ tile }) => Object.defineProperty(tile, 'building', getter),
    ({ circuit }) => Object.defineProperty(circuit, 'climateBoosts', getter),
    ({ circuit }) => Object.defineProperty(circuit, 'climateBoosts', { enumerable: false }),
    ({ circuit }) => Object.defineProperty(circuit.climateBoosts, 0, getter),
    ({ entry }) => Object.defineProperty(entry, 'kw', getter),
    ({ s, entry }) => Object.defineProperty(s, 'hidden', { value: entry }),
    ({ s }) => Object.defineProperty(s, 'version', getter),
  ]) reject(change);
  assert.equal(reads, 0);
});
