import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, deserialize, serialize, step } from '../src/simulation.js';
import { roomAt } from '../src/atmosphere.js';
import { installMaterial, materialStatus } from '../src/materials.js';
import { materialDetails } from '../src/material-panels.js';
import { temperature, updateThermal, validateThermal } from '../src/thermal.js';
import { advanceThermalCycle, startThermalCycle } from '../src/thermal-cycle.js';
import { LATTICES } from '../src/mineral-laws.js';
import { observe, startRecording, exportRecording, recordingStatus } from '../src/telemetry.js';
import { tileEntityId } from '../src/spatial.js';

const digest = state => createHash('sha256').update(serialize(state)).digest('hex');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const game = () => createGame(74219, {regionSchema:2});
const trace = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const events = s => trace(s).flatMap(row => row.event ? [row.event] : []);

// Prepare a measured history at a failure boundary. The actual thermal step
// supplies the final reading and applies any damage to the live compartment.
function prepare(tile, layer, temperatures, material = 'alloy') {
  installMaterial(tile, layer, material);
  let history = startThermalCycle(temperatures[0]);
  for (const value of temperatures.slice(1)) history = advanceThermalCycle(LATTICES[material], history, value);
  assert.equal(history.reason, null);
  tile.layerThermal ??= {};
  tile.layerThermal[layer] = { temperature: history.last, history };
}

test('wall faces and slab surfaces sample their own temperatures and respond at material-specific rates', () => {
  const s = game(), site = s.sites.surface, t = at(site, 6, 9);
  assert.equal(t.building, 'wall');
  installMaterial(t, 'floor', 'composite');
  installMaterial(t, 'structure', 'alloy');
  const room = roomAt(site, 7, 9);
  const inside = temperature(room);
  updateThermal(s);
  close(t.layerThermal.floor.temperature, 8);
  close(t.layerThermal.structure.temperature, (8 + inside) / 2);
  const before = materialStatus(t), ambient = -35;
  s.tick = 220;
  const indoor = temperature(room);
  updateThermal(s);
  const after = materialStatus(t);
  close(after.floor.thermal.temperature, 8 + (ambient - 8) / 33);
  close(after.structure.thermal.temperature, before.structure.thermal.temperature +
    ((indoor + ambient) / 2 - before.structure.thermal.temperature) / 5);
  assert.equal(after.structure.thermal.remaining, 100);
  assert.equal(after.floor.thermal.remaining, 100);
  assert.equal(at(site, 7, 9).layerThermal, undefined);
  validateThermal(s);
});

test('an advancing wall shock breaks the seal once and survives reload while the layer keeps cooling', () => {
  const s = game(), site = s.sites.surface, wall = at(site, 6, 9);
  const id = tileEntityId(site.id, wall.x, wall.y, wall.z);
  prepare(wall, 'structure', [-65, 6]);
  assert.equal(site.rooms[0].sealed, true);
  const twin = deserialize(serialize(s));
  startRecording(s);
  step(s, 2);
  step(twin, 2);
  assert.equal(digest(s), digest(twin));
  assert.equal(wall.hp, 0);
  assert.equal(site.rooms[0].sealed, false);
  assert.ok(site.rooms[0].leakArea > 0);
  assert.equal(site.incidents.filter(i => i.cause === 'thermal_shock').length, 1);
  const layer = wall.layerThermal.structure;
  assert.equal(layer.history.reason, 'shock');
  assert.notEqual(layer.temperature, layer.history.last);
  const view = observe(s).entities[id].derived.materials.structure.thermal;
  assert.equal(view.remaining, 0);
  assert.equal(view.failedAt, 1);
  view.temperature = -999;
  assert.notEqual(layer.temperature, -999);
  assert.match(materialDetails(wall), /Failed · thermal shock/);
  assert.equal(recordingStatus(s).active, true);
  const failures = events(s).filter(e => e.id === 'construction.material.thermal.failed');
  assert.equal(failures.length, 1);
  assert.equal(failures[0].entity, id);
  assert.equal(failures[0].reason, 'shock');
  assert.equal(failures[0].layer, 'structure');
  assert.ok(trace(s).some(row => row.changes?.some(c => c.system === 'material_thermal' && c.entity === id)));
  const saved = serialize(s);
  assert.equal(digest(deserialize(saved)), digest(s));
});

test('a fatigued floor leaks heat through the existing ledger and preserves the machine above it', () => {
  const s = game(), site = s.sites.surface, floor = at(site, 7, 9);
  const reference = game();
  const readings = Array.from({length:13}, (_, i) => i % 2 ? 8 : -50);
  prepare(floor, 'floor', [...readings, -5]);
  assert.equal(floor.building, 'farm');
  assert.ok(materialStatus(floor).floor.thermal.remaining > 0);
  const machine = structuredClone(floor.machine);
  const room = roomAt(site, 7, 9), original = temperature(room);
  updateThermal(s);
  updateThermal(reference);
  assert.equal(floor.layerThermal.floor.history.reason, 'fatigue');
  assert.equal(floor.hp, 100);
  assert.deepEqual(floor.machine, machine);
  const control = reference.sites.surface;
  const extra = site.thermal.environmentOut - control.thermal.environmentOut;
  close(extra, .2 * (original - site.thermal.ambient));
  close(roomAt(control, 7, 9).heat - room.heat, extra);
  assert.equal(room.sealed, true);
  validateThermal(s);
  assert.equal(digest(deserialize(serialize(s))), digest(s));
});

test('an unfinished temperature excursion survives a colony save and emits its first wear transition once', () => {
  const s = game(), site = s.sites.surface, tile = at(site, 7, 9);
  prepare(tile, 'floor', [-10, 7.5]);
  const before = serialize(s);
  const twin = deserialize(before);
  startRecording(s);
  step(s, 3);
  step(twin, 3);
  assert.equal(digest(twin), digest(s));
  const wear = events(s).filter(e => e.id === 'construction.material.thermal.wear_started');
  assert.equal(wear.length, 1);
  assert.equal(wear[0].previous, 100);
  assert.equal(wear[0].layer, 'floor');
  assert.ok(wear[0].remaining < 100);
  assert.match(materialDetails(tile), /thermal wear/);
  assert.equal(tile.layerThermal.floor.history.legs, 0);
  assert.equal(digest(deserialize(serialize(s))), digest(s));
});
