import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, deserialize, serialize, setLabor, step } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { setMachineEnabled } from '../src/industry.js';
import { productionEligibility, operateMachine } from '../src/production.js';
import { refreshPower } from '../src/power.js';
import { availablePowerWork } from '../src/power-work.js';
import { packagedIce, packagedIceHeat, packagedWaterHeat, packagedIceStatus } from '../src/packaged-water.js';
import { waterHeatAt, MELTING_KELVIN } from '../src/water-thermal.js';
import { exportRecording, startRecording, stopRecording } from '../src/telemetry.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`);
const targetHeat = 2 * MELTING_KELVIN;
const processor = s => at(s.sites.surface, 12, 10);
function fixture(input) {
  const s = createGame(), site = s.sites.surface, tile = processor(s);
  for (const t of site.tiles) if (t.machine && t.building !== 'scrubber')
    setMachineEnabled(s, site.id, t.x, t.y, false);
  for (const c of s.crew) setLabor(s, c.id, 'hauling', false);
  tile.building = 'iceProcessor';
  tile.cable = {hp: 100, enabled: true};
  initializeStorage(tile);
  tile.machine.input = input;
  refreshPower(s, site);
  return s;
}
function until(s, condition, limit = 200) {
  for (let i = 0; i < limit && !condition(); i++) step(s);
  assert.ok(condition(), `Stopped at tick ${s.tick}: ${processor(s).machine.status}`);
}
const job = s => s.jobs.find(j => j.kind === 'operate' && j.site === 'surface' && j.x === 12 && j.y === 10);

test('a cold batch retains paid heat and finished labor through pause, save and a fresh operator grant', () => {
  const initialHeat = waterHeatAt(2, MELTING_KELVIN - 15);
  const s = fixture(packagedIce(2, initialHeat)), t = processor(s), m = t.machine;
  until(s, () => m.batch.ice > 0);
  close(packagedIceHeat(m.batch), initialHeat + 1.95);
  assert.equal(packagedIceStatus(m.batch).phase, 'solid');
  const operator = s.crew.find(c => c.id === job(s).worker);
  const firstProgress = m.progress;
  refreshPower(s, s.sites.surface);
  assert.equal(availablePowerWork(s, s.sites.surface, t), 0);
  operateMachine(s, operator, job(s), s.sites.surface);
  close(packagedIceHeat(m.batch), initialHeat + 1.95);
  assert.equal(m.progress, firstProgress);

  until(s, () => m.progress === 20);
  const holdHeat = packagedIceHeat(m.batch);
  assert.equal(packagedIceStatus(m.batch).phase, 'mixed');
  assert.equal(job(s).remaining, 0);
  assert.equal(m.completed, 0);
  const status = productionEligibility(s, s.sites.surface, t).iceProcessing;
  close(status.heatRemaining, targetHeat - holdHeat);
  assert.equal(status.laborRemaining, 0);
  close(status.heatPerTick, 1.95);
  const resumed = deserialize(serialize(s)), rt = processor(resumed);
  const rm = rt.machine, rsite = resumed.sites.surface;
  assert.equal(job(resumed).remaining, 0);
  assert.equal(availablePowerWork(resumed, rsite, rt), 0);
  assert.ok(setMachineEnabled(resumed, rsite.id, rt.x, rt.y, false).ok);
  step(resumed, 3);
  assert.equal(rm.progress, 20);
  assert.equal(packagedIceHeat(rm.batch), holdHeat);
  assert.ok(setMachineEnabled(resumed, rsite.id, rt.x, rt.y, true).ok);

  let pulses = 0, previous = holdHeat;
  for (let i = 0; i < 200 && !rm.completed; i++) {
    step(resumed);
    const next = rm.completed ? packagedWaterHeat(rm.output) : packagedIceHeat(rm.batch);
    if (next !== previous) {
      pulses++;
      close(next - previous, Math.min(1.95, targetHeat - previous));
      previous = next;
    }
  }
  assert.equal(pulses, Math.ceil((targetHeat - holdHeat) / 1.95));
  assert.equal(rm.completed, 1);
  assert.equal(rm.output.water, 2);
  close(packagedWaterHeat(rm.output), targetHeat);
  deserialize(serialize(resumed));
});

test('nearly melted ice takes just its remaining heat and still needs the full operator work', () => {
  const s = fixture(packagedIce(2, targetHeat - .25)), t = processor(s), m = t.machine;
  const operator = s.crew[6];
  for (const c of s.crew) setLabor(s, c.id, 'production', c === operator);
  Object.assign(operator, {x: 12, y: 9});
  startRecording(s, {maxRecords: 2000, maxBytes: 32_000_000});
  until(s, () => m.progress > 0, 6);
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse);
  assert.equal(rows.at(-1).active, true);
  stopRecording(s);
  const heat = rows.filter(r => r.event?.id === 'production.ice.heated').map(r => r.event);
  assert.equal(heat.length, 1);
  assert.equal(heat[0].actor, operator.id);
  assert.equal(heat[0].job, job(s).id);
  assert.equal(heat[0].entity, 'tile:surface:12:10');
  assert.equal(heat[0].allocated, 3);
  close(heat[0].heatAdded, .25);
  close(heat[0].heatBefore + heat[0].heatAdded, heat[0].heatAfter);
  close(heat[0].heatAfter, targetHeat);
  close(packagedIceHeat(m.batch), targetHeat);
  assert.ok(m.progress < 20 && job(s).remaining > 0);
  assert.equal(m.output.water, undefined);
  until(s, () => m.completed === 1);
  assert.equal(m.output.water, 2);
  close(packagedWaterHeat(m.output), targetHeat);
});
