import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, step, serialize, deserialize, setLabor } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { availablePowerWork } from '../src/power-work.js';
import { refreshPower, updatePower } from '../src/power.js';
import { autoHeatStatus, productionEligibility } from '../src/production.js';
import { packagedIce, packagedIceHeat, packagedWaterHeat } from '../src/packaged-water.js';
import { MELTING_KELVIN } from '../src/water-thermal.js';
import { startRecording, exportRecording, observe } from '../src/telemetry.js';

const target = { site: 'surface', x: 12, y: 10, z: 0 }, melt = 2 * MELTING_KELVIN;
const ice = s => at(s.sites.surface, target.x, target.y);
const job = s => s.jobs.find(j => j.kind === 'operate' && j.building === 'iceProcessor');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);
const toggle = (s, enabled, source = 'player') =>
  executeAction(s, 'production.auto_heat', { ...target, enabled }, source);
const phase = s => autoHeatStatus(s, s.sites.surface, ice(s)).phase;
function fixture(deficit = 8) {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface, t = ice(s);
  for (const tile of site.tiles) if (tile.machine && tile.building !== 'scrubber') tile.machine.enabled = false;
  for (const c of s.crew) setLabor(s, c.id, 'hauling', false);
  t.building = 'iceProcessor';
  t.cable = { hp: 100, enabled: true };
  initializeStorage(t);
  t.machine.batch = packagedIce(2, melt - deficit);
  t.machine.progress = 20;
  refreshPower(s, site);
  return s;
}

test('the switch starts off, rejects other tiles and shares one player and agent path', () => {
  const s = fixture(), before = serialize(s), clone = deserialize(before);
  assert.equal(phase(s), 'off');
  for (const args of [{ ...target, x: 7, y: 9, enabled: true }, { ...target, enabled: 1 }]) {
    assert.equal(executeAction(s, 'production.auto_heat', args, 'player').ok, false);
    assert.ok(serialize(s) === before);
  }
  assert.ok(toggle(s, true).ok);
  assert.ok(toggle(clone, true, 'agent').ok);
  assert.ok(serialize(s) === serialize(clone));
  assert.equal(phase(s), 'heating');
  assert.equal(productionEligibility(s, s.sites.surface, ice(s)).blockedCode, 'auto_heat');
  assert.ok(toggle(s, false).ok);
  assert.ok(serialize(s) === before);
});

test('after paid labor the crew leave, the heater runs once per tick and a real operator must return', () => {
  const s = fixture(80), t = ice(s), m = t.machine;
  m.input = m.batch; m.batch = {}; m.progress = 0;
  m.productionStandby = true;
  refreshPower(s, s.sites.surface);
  assert.ok(toggle(s, true).ok);
  for (let i = 0; i < 45 && m.progress !== 20; i++) step(s);
  assert.equal(m.progress, 20);
  assert.equal(phase(s), 'heating');
  assert.equal(job(s), undefined);
  for (const c of s.crew) setLabor(s, c.id, 'production', false);
  const xp = s.crew.map(c => c.skills.production.xp);
  for (let i = 0; i < 45 && !m.iceAwaitingUnload; i++) {
    const before = packagedIceHeat(m.batch);
    step(s);
    close(packagedIceHeat(m.batch), Math.min(melt, before + 1.95));
    assert.equal(availablePowerWork(s, s.sites.surface, t), 0);
  }
  assert.equal(phase(s), 'ready');
  assert.ok(toggle(s, false).ok);
  step(s);
  assert.equal(phase(s), 'ready');
  assert.deepEqual(s.crew.map(c => c.skills.production.xp), xp);
  assert.equal(m.completed, 0);
  assert.deepEqual(m.output, {});
  const resumed = deserialize(serialize(s)), machine = ice(resumed).machine;
  assert.equal(machine.iceAwaitingUnload, true);
  for (const c of resumed.crew) setLabor(resumed, c.id, 'production', true);
  for (let i = 0; i < 40 && !machine.completed; i++) step(resumed);
  assert.equal(machine.completed, 1);
  assert.equal(machine.output.water, 2);
  close(packagedWaterHeat(machine.output), melt);
  assert.equal(machine.iceAwaitingUnload, undefined);
  assert.deepEqual(machine.batch, {});
  assert.ok(serialize(deserialize(serialize(resumed))) === serialize(resumed));
});

test('blocked and preview power never warm prepared ice', () => {
  const s = fixture(), site = s.sites.surface, t = ice(s), m = t.machine;
  toggle(s, true);
  const before = packagedIceHeat(m.batch);
  for (const [owner, key, value] of [[m, 'enabled', false], [t, 'hp', 0], [t.cable, 'enabled', false], [t, 'fire', 1]]) {
    const saved = owner[key];
    owner[key] = value;
    updatePower(s, site);
    assert.equal(phase(s), 'waiting', key);
    close(packagedIceHeat(m.batch), before);
    owner[key] = saved;
  }
  // A fire blocks the work even though this circuit still paid for the load.
  // Previewing the now-clear machine must neither spend nor mint that grant.
  const existing = availablePowerWork(s, site, t);
  refreshPower(s, site);
  observe(s);
  assert.equal(phase(s), 'heating');
  close(packagedIceHeat(m.batch), before);
  assert.equal(availablePowerWork(s, site, t), existing);
  const fresh = fixture();
  toggle(fresh, true);
  refreshPower(fresh, fresh.sites.surface);
  assert.equal(availablePowerWork(fresh, fresh.sites.surface, ice(fresh)), 0);
});

test('heat from storage and surplus can finish melting while the operator is away', () => {
  for (const extra of [{ heatStorage: true, iceStoredHeat: 4 }, { surplusHeat: true }]) {
    const s = fixture(1), site = s.sites.surface, t = ice(s);
    Object.assign(t.machine, extra);
    for (const b of site.tiles) if (b.building === 'battery') b.charge = 120;
    updatePower(s, site);
    assert.equal(t.machine.iceAwaitingUnload, true);
    assert.equal(phase(s), 'ready');
    assert.equal(t.machine.completed, 0);
    assert.equal(t.machine.autoHeat, undefined);
  }
});

test('an unclaimed automatic melt survives reload and rejects contradictory custody', () => {
  const s = fixture(1);
  toggle(s, true);
  step(s);
  assert.equal(phase(s), 'ready');
  const bytes = serialize(s);
  assert.ok(serialize(deserialize(bytes)) === bytes);
  for (const mutate of [
    m => delete m.iceAwaitingUnload, m => m.progress--, m => m.batch._iceHeat--,
    m => { m.progress = 0; m.batch = {}; }
  ]) {
    const copy = deserialize(bytes);
    mutate(ice(copy).machine);
    assert.throws(() => deserialize(serialize(copy)), /completed machine progress/);
  }
});

test('the final partial pulse records actual heat and separate handoff without issuing water', () => {
  const s = fixture(.25);
  startRecording(s);
  toggle(s, true);
  const view = observe(s).entities['tile:surface:12:10'];
  assert.equal(view.derived.autoHeat.phase, 'heating');
  step(s);
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse);
  const events = rows.filter(r => r.event).map(r => r.event);
  assert.equal(events.filter(e => e.id === 'production.auto_heat.configured').length, 1);
  const pulse = events.find(e => e.id === 'production.auto_heat.applied');
  close(pulse.allocated, 3); close(pulse.heatAdded, .25); close(pulse.excess, 1.7);
  assert.equal(events.find(e => e.id === 'production.ice.ready').source, 'automatic');
  assert.ok(rows.some(r => r.changes?.some(c => c.system === 'auto_heat')));
  assert.equal(ice(s).machine.output.water, undefined);
});

test('switching on during an existing heat wait releases its job without advancing time', () => {
  const s = fixture(90);
  for (let i = 0; i < 30 && !job(s)?.worker; i++) step(s);
  const assigned = job(s), worker = s.crew.find(c => c.job === assigned.id);
  assert.ok(worker);
  const tick = s.tick, before = structuredClone(ice(s).machine.batch);
  assert.ok(toggle(s, true).ok);
  assert.equal(s.tick, tick);
  assert.equal(job(s), undefined);
  assert.equal(worker.job, null);
  assert.deepEqual(ice(s).machine.batch, before);
  assert.ok(serialize(deserialize(serialize(s))) === serialize(s));
  assert.ok(toggle(s, false).ok);
  step(s);
  assert.ok(job(s));
});

test('daylight and battery reserve holds stop automatic heating and preserve paid work', () => {
  const s = fixture(), site = s.sites.surface, t = ice(s), m = t.machine;
  toggle(s, true);
  m.daylightOnly = true;
  m.productionStandby = true;
  s.tick = 220;
  const before = packagedIceHeat(m.batch);
  updatePower(s, site);
  assert.equal(phase(s), 'waiting');
  close(packagedIceHeat(m.batch), before);
  s.tick = 300;
  m.productionPowerReserve = { schema: 1, pauseAt: 20, resumeAt: 40, holding: true };
  updatePower(s, site);
  assert.equal(phase(s), 'waiting');
  close(packagedIceHeat(m.batch), before);
  m.productionPowerReserve.holding = false;
  s.tick++;
  updatePower(s, site);
  close(packagedIceHeat(m.batch), before + 1.95);
  assert.equal(m.progress, 20);
});
