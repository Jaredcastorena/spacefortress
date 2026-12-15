import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, serialize } from '../src/simulation.js';
import { batteryCoverage, destinationPower, previewPower, refreshPower, updatePower } from '../src/power.js';
import { observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

// Controlled circuits for individual allocations. The supply journey is verified
// separately with construction plans, paid jobs and a real shuttle delivery.
function station() {
  const s = createGame(74219), site = s.sites.wreck;
  const panel = at(site, 5, 10), bank = at(site, 5, 11), life = at(site, 6, 11);
  for (const [tile, building] of [[panel, 'solar'], [bank, 'battery'], [life, 'scrubber']]) {
    Object.assign(tile, { terrain:'floor', building, hp:100 });
  }
  refreshPower(s, site);
  return { s, site, bank, panel, life };
}

function finish(s) {
  const status = stopRecording(s);
  assert.equal(status.reason, 'stopped');
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse);
  return rows.filter(r => r.event?.id === 'power.battery.transferred');
}

test('destination inspection uses the actual site, living visitors and detached per-circuit forecasts', () => {
  const s = createGame(74219);
  for (const id of ['wreck', 'surface', 'unknown']) assert.equal(destinationPower(s, id), null);
  const { s: colony, site, bank } = station();
  const spare = at(site, 11, 8);
  Object.assign(spare, { terrain:'floor', building:'battery', hp:100, charge:120 });
  colony.crew[0].site = colony.crew[1].site = 'wreck';
  colony.crew[1].health = 0;
  refreshPower(colony, site);
  const before = serialize(colony), view = destinationPower(colony, 'wreck');
  assert.deepEqual(view.crewIds, [colony.crew[0].id]);
  assert.equal(view.site, 'wreck');
  assert.equal(view.daylight, true);
  assert.equal(view.ticksUntilChange, 220);
  assert.equal(view.circuits.length, 2);
  const live = view.circuits.find(c => c.id === bank.circuit);
  const isolated = view.circuits.find(c => c.id === spare.circuit);
  assert.deepEqual([live.output, live.demand, live.used, live.charging, live.discharging], [4,3,3,1,0]);
  assert.deepEqual([live.battery, live.usableKJ, live.nightTicks, live.covered, live.energyGapKJ], [0,0,80,0,240]);
  assert.deepEqual([isolated.output, isolated.demand, isolated.battery, isolated.usableKJ], [0,0,120,120]);
  live.used = 999;
  view.crewIds.length = 0;
  assert.equal(serialize(colony), before);
  assert.equal(destinationPower(colony, 'wreck').circuits.find(c => c.id === bank.circuit).used, 3);
});

test('only committed bank changes emit transfers, including partial charging and darkness', () => {
  const { s, site, bank } = station();
  bank.charge = 119.5;
  refreshPower(s, site);
  const before = serialize(s);
  startRecording(s);
  previewPower(s, site);
  assert.equal(destinationPower(s, 'wreck').circuits[0].charging, 0.5);
  refreshPower(s, site);
  observe(s);
  assert.equal(serialize(s), before);
  updatePower(s, site);
  assert.equal(bank.charge, 120);
  s.tick++;
  updatePower(s, site);
  assert.equal(bank.charge, 120);
  s.tick = 220;
  refreshPower(s, site);
  const info = destinationPower(s, 'wreck');
  assert.equal(info.daylight, false);
  assert.deepEqual([info.circuits[0].discharging, info.circuits[0].covered], [3,40]);
  updatePower(s, site);
  const rows = finish(s);
  assert.deepEqual(rows.map(({tick,event:e}) => [tick,e.direction,e.beforeKJ,e.afterKJ,e.amountKJ]),
    [[0,'charge',119.5,120,0.5],[220,'discharge',120,117,3]]);
  for (const {event:e} of rows) {
    assert.equal(e.site, 'site:wreck');
    assert.equal(e.entity, 'tile:wreck:5:11');
    assert.equal(e.circuit, bank.circuit);
  }
});

test('an undersized or disconnected bank neither serves a partial load nor reports a withdrawal', () => {
  const { s, site, bank } = station();
  s.tick = 220;
  bank.hp = 10;
  bank.charge = 120;
  refreshPower(s, site);
  startRecording(s);
  for (const hp of [10, 0]) {
    bank.hp = hp;
    updatePower(s, site);
    const status = destinationPower(s, 'wreck').circuits.find(c => c.demand === 3);
    assert.equal(status.used, 0);
    assert.equal(status.discharging, 0);
    assert.equal(status.covered, 0);
    assert.equal(status.usableKJ, hp ? 120 : 0);
    if (hp) assert.equal(status.limit, 'rate');
    assert.equal(bank.charge, 120);
  }
  assert.deepEqual(finish(s), []);
});

test('the battery-only night estimate matches actual paid work until the next unmet demand', () => {
  const { s, site, bank, life } = station();
  s.tick = 219;
  bank.charge = 7;
  refreshPower(s, site);
  const forecast = batteryCoverage(s, site)[0];
  assert.equal(forecast.covered, 2);
  startRecording(s);
  const powered = [];
  for (let i = 0; i < 3; i++) {
    s.tick++;
    updatePower(s, site);
    powered.push(life.powered);
  }
  assert.deepEqual(powered, [true, true, false]);
  assert.deepEqual(finish(s).map(r=>r.event.amountKJ), [3,3]);
  assert.equal(bank.charge, 1);
  assert.equal(site.energy.consumed, 6);
});
