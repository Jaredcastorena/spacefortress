import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS, VERSION } from '../src/data.js';
import { tileAt } from '../src/spatial.js';
import { initializeStorage } from '../src/inventory.js';
import { initializeElectrical, previewPower, refreshPower, updatePower, fuseConditions, BATTERY_CAPACITY } from '../src/power.js';
import { buildPowerTopology } from '../src/power-topology.js';
import { REACTOR, reactorBlock, reactorOutput, releaseReactorHeat, validateReactors } from '../src/reactors.js';
import { REACTOR_RESERVE_RULES, reactorReserveStatus, reactorReservePlan, commitReactorReserves, setReactorReserve } from '../src/reactor-reserve.js';

// Prepared finite component fixtures isolate topology, control and energy
// commits. They are not generated colonies or a sustained-settlement claim.
function blank(decks = [0]) {
  const site = { id: 'surface', kind: 'surface', size: 9, levels: decks.map(z => ({ z })), tiles: [], rooms: [], thermal: { ambient: 20 },
    energy: { initial: 0, generated: 0, consumed: 0, curtailed: 0, discarded: 0, injected: 0 },
    reactorLedger: { fuelUsed: 0, generated: 0, heatMade: 0, toRooms: 0, radiated: 0, discarded: 0 } };
  for (const z of decks) for (let y = 0; y < site.size; y++) for (let x = 0; x < site.size; x++) {
    site.tiles.push({ x, y, z, terrain: 'floor', building: null, hp: 100, cable: null });
  }
  const s = { version: VERSION, tick: 0, rng: 917, sites: { surface: site }, crew: [], jobs: [], log: [] };
  return { s, site };
}
function device(f, x, y, building, z = 0, charge = 0) {
  const tile = tileAt(f.site, { x, y, z });
  tile.building = building; initializeStorage(tile); initializeElectrical(tile);
  if (building === 'reactor') tile.machine.input.fuel = 1;
  if (building === 'battery') { tile.charge = charge; f.site.energy.initial += charge; }
  return tile;
}
function fixture(charge = 60, decks = [0]) {
  const f = blank(decks);
  f.reactor = device(f, 3, 2, 'reactor'); f.bank = device(f, 3, 4, 'battery', 0, charge);
  f.bridge = tileAt(f.site, { x: 3, y: 3, z: 0 }); f.bridge.cable = { enabled: true, hp: 100 };
  refreshPower(f.s, f.site, false); return f;
}
const status = f => reactorReserveStatus(f.s, f.site.id, f.reactor.x, f.reactor.y, f.reactor.z);
const configure = (f, enabled = true, startAt = 25, stopAt = 75) =>
  setReactorReserve(f.s, f.site.id, f.reactor.x, f.reactor.y, enabled, startAt, stopAt, f.reactor.z);
const policy = f => f.reactor.reactorReserve;
const commit = f => commitReactorReserves(f.s, f.site, reactorReservePlan(f.site, buildPowerTopology(f.site)));
const tick = f => { f.s.tick++; updatePower(f.s, f.site); };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const source = (plan, tile) => plan.networks.find(n => n.tiles.includes(tile)).sources.get(tile);
function energyBalance(f) {
  const e = f.site.energy, stored = f.site.tiles.filter(t => t.building === 'battery').reduce((sum, t) => sum + t.charge, 0);
  near(stored + e.consumed + e.curtailed + e.discarded, e.initial + e.generated + e.injected);
  validateReactors(f.s);
}

test('optional absence preserves manual reactor output and exposes detached unconfigured diagnostics', () => {
  const f = fixture(), before = JSON.stringify(f.s), d = status(f);
  assert.deepEqual(d, { configured: false, policy: null, running: false, circuit: f.reactor.circuit,
    charge: 60, capacity: 120, percentage: 50, connectedBatteries: 1, assessment: 'unconfigured', nextRunning: null });
  const plan = previewPower(f.s, f.site);
  assert.deepEqual(plan.reactorReserves.get(f.reactor), d); assert.equal(source(plan, f.reactor), REACTOR.supply);
  commitReactorReserves(f.s, f.site, plan.reactorReserves); assert.equal(JSON.stringify(f.s), before);
  tick(f); assert.equal(Object.hasOwn(f.reactor, 'reactorReserve'), false);
  near(f.reactor.machine.input.fuel, 1 - REACTOR.fuelRate); near(f.site.reactorLedger.generated, REACTOR.supply); energyBalance(f);
  assert.equal(reactorReserveStatus(f.s, 'missing', 3, 2), null);
  assert.equal(reactorReserveStatus(f.s, 'surface', 3, 4), null);
  assert.equal(reactorReserveStatus(f.s, 'surface', 3, 2, 9), null);
});

test('configuration validates every argument atomically and preserves reactor controls and fuel custody', () => {
  const f = fixture(); f.reactor.machine.enabled = false; f.reactor.reactor.output = 37;
  f.s.crew = [{ id: 'carrier', carry: { fuel: 0.4 } }]; f.s.jobs = [{ id: 'fuel-haul', kind: 'haul', items: { fuel: 0.3 } }];
  refreshPower(f.s, f.site, false);
  for (const args of [[true, -1, 75], [true, 25, 101], [true, 75, 75], [true, 76, 75], [true, 1.5, 75], [true, 25, NaN], [true, '25', 75], [1, 25, 75], [false, -1, 75]]) {
    const before = JSON.stringify(f.s); assert.equal(configure(f, ...args).ok, false); assert.equal(JSON.stringify(f.s), before);
  }
  const controls = { enabled: f.reactor.machine.enabled, output: f.reactor.reactor.output, input: structuredClone(f.reactor.machine.input), crew: structuredClone(f.s.crew), jobs: structuredClone(f.s.jobs) };
  assert.equal(configure(f).ok, true); assert.deepEqual(policy(f), { schema: 1, startAt: 25, stopAt: 75, running: false });
  assert.equal(f.reactor.machine.enabled, controls.enabled); assert.equal(f.reactor.reactor.output, controls.output);
  assert.deepEqual(f.reactor.machine.input, controls.input); assert.deepEqual(f.s.crew, controls.crew); assert.deepEqual(f.s.jobs, controls.jobs);
  assert.deepEqual(REACTOR_RESERVE_RULES, { schema: 1, minPercentage: 0, maxPercentage: 100, defaultStartAt: 25, defaultStopAt: 75 });
  assert.ok(Object.isFrozen(REACTOR_RESERVE_RULES));
});

test('inclusive thresholds and hysteresis retain the committed demand between boundaries', () => {
  const f = fixture(30); assert.equal(configure(f).ok, true); assert.equal(policy(f).running, true);
  assert.equal(status(f).assessment, 'start_threshold');
  f.bank.charge = 60; commit(f); assert.equal(policy(f).running, true); assert.equal(status(f).assessment, 'hysteresis');
  f.bank.charge = 90; commit(f); assert.equal(policy(f).running, false); assert.equal(status(f).assessment, 'stop_threshold');
  f.bank.charge = 60; commit(f); assert.equal(policy(f).running, false);
  f.bank.charge = 30 + 1e-10; commit(f); assert.equal(policy(f).running, false);
  f.bank.charge = 30; commit(f); assert.equal(policy(f).running, true);
  f.bank.charge = 90 - 1e-10; commit(f); assert.equal(policy(f).running, true);
  f.bank.charge = 90; commit(f); assert.equal(policy(f).running, false);
});

test('reconfiguration retains the prior latch in the gap, while removal restores manual generation', () => {
  const f = fixture(0); configure(f); f.bank.charge = 60;
  assert.equal(configure(f, true, 10, 90).ok, true); assert.equal(policy(f).running, true);
  assert.equal(configure(f, true, 0, 40).ok, true); assert.equal(policy(f).running, false);
  assert.equal(configure(f, true, 10, 90).ok, true); assert.equal(policy(f).running, false);
  const fuel = f.reactor.machine.input.fuel, heat = f.reactor.reactor.heat, energy = structuredClone(f.site.energy);
  assert.equal(configure(f, false).ok, true); assert.equal(Object.hasOwn(f.reactor, 'reactorReserve'), false);
  assert.equal(source(previewPower(f.s, f.site), f.reactor), REACTOR.supply);
  assert.equal(f.reactor.machine.input.fuel, fuel); assert.equal(f.reactor.reactor.heat, heat); assert.deepEqual(f.site.energy, energy);
});

test('policy decisions measure actual intact same-circuit banks and ignore cached totals or other decks', () => {
  const f = fixture(30, [0, 1]), other = device(f, 7, 7, 'battery', 0, 120), upper = device(f, 3, 4, 'battery', 1, 120);
  const second = device(f, 4, 3, 'battery', 0, 90); second.hp = 1;
  f.site.power = { battery: 9999, capacity: 1 }; f.site.circuits = [{ battery: 9999, capacity: 1 }];
  f.reactor.circuit = 'invented'; other.circuit = 'invented'; upper.circuit = 'invented';
  const before = JSON.stringify(f.s), d = status(f);
  assert.equal(d.charge, 120); assert.equal(d.capacity, 2 * BATTERY_CAPACITY); assert.equal(d.percentage, 50); assert.equal(d.connectedBatteries, 2);
  assert.notEqual(d.circuit, 'invented'); assert.equal(JSON.stringify(f.s), before);
  second.hp = 0; assert.equal(status(f).capacity, 120); assert.equal(status(f).charge, 30);
  f.bridge.cable.enabled = false; assert.equal(status(f).capacity, 0); assert.equal(status(f).connectedBatteries, 0);
  // A tile at the same x/y on a different deck never becomes the default target.
  assert.equal(reactorReserveStatus(f.s, 'surface', 3, 2, 1), null);
});

test('missing or broken banks fail closed without changing manual enable or a heat trip', () => {
  const f = fixture(0); configure(f); assert.equal(policy(f).running, true);
  f.bank.hp = 0; f.reactor.reactor.tripped = true;
  const d = status(f); assert.equal(d.assessment, 'no_battery'); assert.equal(d.percentage, null); assert.equal(d.nextRunning, false);
  commit(f); assert.equal(policy(f).running, false); assert.equal(f.reactor.reactor.tripped, true); assert.equal(f.reactor.machine.enabled, true);
  f.reactor.reactor.tripped = false; refreshPower(f.s, f.site, false);
  assert.match(f.reactor.powerStatus, /battery/i); assert.equal(source(previewPower(f.s, f.site), f.reactor), 0);
  assert.equal(f.reactor.machine.input.fuel, 1); assert.equal(f.reactor.reactor.heat, 0);
});

test('previews and diagnostic refresh predict demand without committing latches, fuel, heat or charge', () => {
  const f = fixture(60); configure(f); f.bank.charge = 30;
  refreshPower(f.s, f.site, false); const before = JSON.stringify(f.s);
  for (let n = 0; n < 3; n++) {
    const plan = previewPower(f.s, f.site), d = plan.reactorReserves.get(f.reactor);
    assert.equal(d.nextRunning, true); assert.equal(d.running, false); assert.equal(source(plan, f.reactor), REACTOR.supply);
    d.policy.running = true; d.charge = 999; assert.equal(policy(f).running, false); assert.equal(status(f).charge, 30);
    refreshPower(f.s, f.site, false);
  }
  assert.equal(JSON.stringify(f.s), before);
});

test('final commit precedes charge transfers and a newly crossed stop threshold waits for the next advance', () => {
  const f = fixture(29); f.reactor.reactorReserve = { schema: 1, startAt: 25, stopAt: 75, running: false };
  tick(f); assert.equal(policy(f).running, true); assert.equal(f.bank.charge, 49);
  // Prepared bank value makes this next allocation cross stop without editing the clock.
  f.site.energy.injected += 89 - f.bank.charge; f.bank.charge = 89;
  tick(f); assert.equal(policy(f).running, true); assert.equal(f.bank.charge, 109);
  const fuel = f.reactor.machine.input.fuel, heat = f.reactor.reactor.heat;
  const plan = previewPower(f.s, f.site); assert.equal(plan.reactorReserves.get(f.reactor).nextRunning, false);
  assert.equal(policy(f).running, true); assert.equal(source(plan, f.reactor), 0);
  tick(f); assert.equal(policy(f).running, false); assert.equal(f.bank.charge, 109);
  assert.equal(f.reactor.machine.input.fuel, fuel); assert.equal(f.reactor.reactor.heat, heat); energyBalance(f);
});

test('automatic demand never overrides manual, damage, fire, zero output, fuel or thermal safety', () => {
  const cases = [
    [f => { f.reactor.machine.enabled = false; }, /Paused/],
    [f => { f.reactor.hp = 0; }, /repair/],
    [f => { f.reactor.fire = { intensity: 1 }; }, /Fire/],
    [f => { f.reactor.reactor.output = 0; }, /zero/],
    [f => { f.reactor.machine.input = {}; }, /fuel/],
    [f => { f.reactor.reactor.tripped = true; }, /Overheat/],
    [f => { f.reactor.reactor.heat = (REACTOR.tripTemperature - 20) * REACTOR.capacity; }, /Overheat/],
  ];
  for (const [mutate, reason] of cases) {
    const f = fixture(0); configure(f);
    // An intact cable retains this physical connection even when the reactor
    // itself is broken; automatic demand must remain independent of its safety.
    f.reactor.cable = { enabled: true, hp: 100 }; mutate(f);
    const d = status(f); assert.equal(d.nextRunning, true);
    const fuel = f.reactor.machine.input.fuel || 0, heat = f.reactor.reactor.heat;
    assert.match(reactorBlock(f.site, f.reactor, d), reason); assert.equal(reactorOutput(f.site, f.reactor, d), 0);
    tick(f); assert.equal(f.reactor.machine.input.fuel || 0, fuel); assert.equal(f.reactor.reactor.heat, heat);
    if (reason.source === 'Overheat') assert.equal(f.reactor.reactor.tripped, true);
  }
});

test('multiple reactors share actual multi-bank percentages and solar cannot forecast a different latch', () => {
  const f = fixture(31.2), second = device(f, 2, 3, 'reactor'), bank = device(f, 4, 3, 'battery', 0, 31.2), solar = device(f, 4, 2, 'solar');
  configure(f); assert.equal(setReactorReserve(f.s, 'surface', second.x, second.y, true, 25, 75).ok, true);
  let plan = previewPower(f.s, f.site);
  near(plan.reactorReserves.get(f.reactor).percentage, 26); near(plan.reactorReserves.get(second).percentage, 26);
  assert.equal(source(plan, f.reactor), 0); assert.equal(source(plan, second), 0); assert.equal(source(plan, solar), BUILDINGS.solar.output);
  f.bank.charge = 30; bank.charge = 30; plan = previewPower(f.s, f.site);
  assert.equal(source(plan, f.reactor), REACTOR.supply); assert.equal(source(plan, second), REACTOR.supply);
  assert.equal(plan.reactorReserves.get(f.reactor).nextRunning, true); assert.equal(plan.reactorReserves.get(second).nextRunning, true);
  assert.equal(policy(f).running, false); assert.equal(second.reactorReserve.running, false);
});

test('an overloaded fuse discards the start prediction and commits only the final isolated no-bank plan', () => {
  const f = fixture(0); f.bridge.cable = null; f.bridge.building = 'fuseBox'; initializeElectrical(f.bridge);
  Object.assign(f.bridge.protection, { enabled: true, direction: 's', rating: 4 });
  f.reactor.reactorReserve = { schema: 1, startAt: 25, stopAt: 75, running: false };
  const plan = previewPower(f.s, f.site), d = plan.reactorReserves.get(f.reactor);
  assert.equal(d.nextRunning, true); assert.equal(source(plan, f.reactor), REACTOR.supply);
  assert.equal(fuseConditions(f.s, f.site, f.bridge, plan).wouldBlow, true);
  const input = structuredClone(f.reactor.machine.input); tick(f);
  assert.equal(f.bridge.protection.blown, true); assert.equal(policy(f).running, false);
  assert.equal(status(f).assessment, 'no_battery'); assert.equal(f.bank.charge, 0);
  assert.deepEqual(f.reactor.machine.input, input); assert.equal(f.reactor.reactor.heat, 0);
  assert.equal(f.site.reactorLedger.generated, 0); assert.equal(f.site.energy.generated, 0); energyBalance(f);
});

test('finite fuel, electrical storage, curtailment and reactor heat remain independently balanced', () => {
  const f = fixture(0); f.reactor.machine.input.fuel = REACTOR.fuelRate / 4; configure(f);
  tick(f); assert.equal(f.reactor.machine.input.fuel || 0, 0);
  near(f.site.reactorLedger.generated, REACTOR.supply / 4); near(f.bank.charge, REACTOR.supply / 4);
  near(f.reactor.reactor.heat, REACTOR.heat / 4); near(f.site.reactorLedger.heatMade, REACTOR.heat / 4);
  const energy = structuredClone(f.site.energy), heat = f.reactor.reactor.heat;
  tick(f); assert.deepEqual(f.site.energy, energy); assert.equal(f.reactor.reactor.heat, heat); energyBalance(f);
});

test('reactor removal deletes its optional reserve with its heat owner', () => {
  const f = fixture(0); configure(f); assert.ok(policy(f));
  releaseReactorHeat(f.s, f.site, f.reactor);
  assert.equal(Object.hasOwn(f.reactor, 'reactorReserve'), false); assert.equal(Object.hasOwn(f.reactor, 'reactor'), false);
});
