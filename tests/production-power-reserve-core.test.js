import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { tileAt, positionOf } from '../src/spatial.js';
import { initializeElectrical, initializePower, BATTERY_CAPACITY } from '../src/power.js';
import { startRecording, exportRecording } from '../src/telemetry.js';
import {
  POWER_RESERVE_RULES, supportsProductionPowerReserve, productionPowerHeld,
  productionPowerReserveStatus, setProductionPowerReserve, clearProductionPowerReserve, updateProductionPowerReserves,
} from '../src/production-power-reserve.js';

function blankSite(id = 'surface') {
  const site = { id, size: 9, levels: [{ z: 0 }, { z: 1 }], tiles: [] };
  for (const { z } of site.levels) for (let y = 0; y < site.size; y++) for (let x = 0; x < site.size; x++) {
    site.tiles.push({ x, y, z, terrain: 'floor', building: null, hp: 100, cable: null });
  }
  return site;
}
function device(site, x, y, building, z = 0) {
  const tile = tileAt(site, { x, y, z }); tile.building = building; initializeElectrical(tile);
  if (supportsProductionPowerReserve({ ...tile, machine: {} })) tile.machine = { enabled: true, input: {}, output: {}, batch: {}, progress: 0, order: { mode: 'continuous', limit: 0, remaining: 0, priority: 1 } };
  return tile;
}
function fixture(charge = 48) {
  const site = blankSite(), s = { tick: 0, rng: 17, sites: { surface: site } };
  initializePower(s, site);
  const machine = device(site, 4, 3, 'refinery'), bank = device(site, 4, 5, 'battery'), bridge = tileAt(site, { x: 4, y: 4, z: 0 });
  bridge.cable = { hp: 100, enabled: true }; bank.charge = charge; site.energy.initial = charge;
  return { s, site, machine, bank, bridge };
}
const configure = (f, pauseAt = 20, resumeAt = 60) => setProductionPowerReserve(f.s, f.site.id, f.machine.x, f.machine.y, pauseAt, resumeAt, f.machine.z);
const clear = f => clearProductionPowerReserve(f.s, f.site.id, f.machine.x, f.machine.y, f.machine.z);
const status = f => productionPowerReserveStatus(f.s, f.site.id, f.machine.x, f.machine.y, f.machine.z);
const policy = f => f.machine.machine.productionPowerReserve;
const preserveMachine = tile => { const { productionPowerReserve, ...retained } = tile.machine; return structuredClone(retained); };

test('only real powered staffed workstations accept an optional reserve', () => {
  for (const building of ['refinery', 'grainMill', 'galley', 'toolbench', 'fuelSynthesizer', 'waterReclaimer']) {
    assert.equal(supportsProductionPowerReserve({ building, machine: {} }), true, building);
  }
  for (const building of ['scrubber', 'reactor', 'gasTank', 'waterTank', 'bilgePump', 'waterPump', 'heater', 'battery', 'solar', 'stockpile', 'toString']) {
    assert.equal(supportsProductionPowerReserve({ building, machine: {} }), false, building);
  }
  for (const machine of [null, [], false, 'machine']) assert.equal(supportsProductionPowerReserve({ building: 'refinery', machine }), false);
  assert.equal(supportsProductionPowerReserve(null), false);
  assert.equal(productionPowerHeld(null), false);
  assert.equal(POWER_RESERVE_RULES.defaultPauseAt, 20); assert.equal(POWER_RESERVE_RULES.defaultResumeAt, 60);
});

test('unconfigured colonies remain unchanged while inspection measures physical banks', () => {
  const f = fixture(), before = JSON.stringify(f.s);
  updateProductionPowerReserves(f.s);
  const view = status(f);
  assert.equal(JSON.stringify(f.s), before);
  assert.equal(view.configured, false); assert.equal(view.policy, null); assert.equal(view.holding, false);
  assert.equal(view.assessment, 'unconfigured'); assert.equal(view.nextHolding, false);
  assert.equal(view.charge, 48); assert.equal(view.capacity, 120); assert.equal(view.percentage, 40);
  assert.equal(view.connectedBatteries, 1); assert.equal(productionPowerHeld(f.machine), false);
  assert.equal(productionPowerReserveStatus(f.s, 'missing', 4, 3), null);
  assert.equal(productionPowerReserveStatus(f.s, 'surface', 4, 3, 9), null);
});

test('inclusive pause and resume thresholds retain the latch between thresholds', () => {
  const f = fixture(24);
  assert.equal(configure(f).ok, true); assert.equal(policy(f).holding, true);
  assert.equal(status(f).assessment, 'pause_threshold');
  f.bank.charge = 48; updateProductionPowerReserves(f.s);
  assert.equal(policy(f).holding, true); assert.equal(status(f).assessment, 'hysteresis');
  f.bank.charge = 72; updateProductionPowerReserves(f.s);
  assert.equal(policy(f).holding, false); assert.equal(status(f).assessment, 'resume_threshold');
  f.bank.charge = 48; updateProductionPowerReserves(f.s);
  assert.equal(policy(f).holding, false);
  f.bank.charge = 24; updateProductionPowerReserves(f.s);
  assert.equal(policy(f).holding, true);
});

test('threshold comparisons use actual percentages without rounding or epsilon', () => {
  const f = fixture(24 + 1e-10); configure(f);
  assert.equal(policy(f).holding, false, 'fractionally above pause remains running');
  f.bank.charge = 24; updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, true);
  f.bank.charge = 72 - 1e-10; updateProductionPowerReserves(f.s);
  assert.equal(policy(f).holding, true, 'fractionally below resume remains held');
  f.bank.charge = 72; updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, false);
  assert.equal(configure(f, 0, 100).ok, true);
  f.bank.charge = 0; updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, true);
  f.bank.charge = BATTERY_CAPACITY; updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, false);
});

test('new policies start running in band and reconfiguration preserves the existing in-band latch', () => {
  const f = fixture(48); configure(f); assert.equal(policy(f).holding, false);
  f.bank.charge = 12; updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, true);
  f.bank.charge = 48; configure(f, 10, 70); assert.equal(policy(f).holding, true);
  clear(f); configure(f, 10, 70); assert.equal(policy(f).holding, false);
});

test('invalid thresholds, positions and unsupported owners are atomic', () => {
  const f = fixture(24); configure(f); const before = JSON.stringify(f.s);
  for (const [pause, resume] of [[-1, 60], [20, 101], [60, 20], [20, 20], [1.5, 60], [20, 60.5], ['20', 60], [20, NaN], [null, 60], [20, Infinity]]) {
    assert.equal(configure(f, pause, resume).ok, false); assert.equal(JSON.stringify(f.s), before);
  }
  for (const [site, x, y, z] of [['missing', 4, 3, 0], ['surface', 4.5, 3, 0], ['surface', 4, 3, 9], ['surface', 4, 5, 0]]) {
    assert.equal(setProductionPowerReserve(f.s, site, x, y, 20, 60, z).ok, false);
    assert.equal(clearProductionPowerReserve(f.s, site, x, y, z).ok, false);
    assert.equal(JSON.stringify(f.s), before);
  }
});

test('configure, latch changes and removal preserve manual switches and paid material work', () => {
  const f = fixture(24), machine = f.machine.machine;
  Object.assign(machine, { enabled: false, recipeId: 'retained', batchRecipeId: 'paid', progress: 7, input: { ore: 2 }, output: { alloy: 4 }, batch: { ore: 1 }, order: { mode: 'batches', limit: 3, remaining: 2, priority: 4 } });
  const before = preserveMachine(f.machine), energy = structuredClone(f.site.energy), rng = f.s.rng;
  configure(f); assert.deepEqual(preserveMachine(f.machine), before);
  assert.equal(f.bank.charge, 24); assert.deepEqual(f.site.energy, energy); assert.equal(f.s.rng, rng);
  f.bank.charge = 72; updateProductionPowerReserves(f.s); assert.deepEqual(preserveMachine(f.machine), before);
  clear(f); assert.deepEqual(preserveMachine(f.machine), before); assert.equal(Object.hasOwn(machine, 'productionPowerReserve'), false);
  assert.equal(f.bank.charge, 72); assert.deepEqual(f.site.energy, energy); assert.equal(f.s.rng, rng);
  const removed = JSON.stringify(f.s); clear(f); assert.equal(JSON.stringify(f.s), removed, 'repeated removal is a no-op');
});

test('status is detached and never reconciles the saved latch with post-transfer charge', () => {
  const f = fixture(24); configure(f); f.bank.charge = 72;
  const before = JSON.stringify(f.s), view = status(f);
  assert.equal(view.holding, true); assert.equal(view.nextHolding, false); assert.equal(view.assessment, 'resume_threshold');
  view.policy.holding = false; view.policy.pauseAt = 99; view.charge = 0;
  status(f); assert.equal(JSON.stringify(f.s), before);
  updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, false); assert.equal(f.bank.charge, 72);
});

test('measurement counts connected live banks at full capacity and excludes cached, cargo, dead and foreign energy', () => {
  const f = fixture(24), second = device(f.site, 5, 4, 'battery'), dead = device(f.site, 5, 3, 'battery'), remote = blankSite('remote');
  second.hp = 1; second.charge = 96; dead.hp = 0; dead.charge = 120; dead.cable = { hp: 100, enabled: true };
  f.s.sites.remote = remote; initializePower(f.s, remote); device(remote, 4, 4, 'battery').charge = 120;
  f.machine.machine.input.cells = 99; f.site.power.battery = 9000; f.site.energy.curtailed = 9000;
  const view = status(f);
  assert.equal(view.charge, 120); assert.equal(view.capacity, 240); assert.equal(view.percentage, 50); assert.equal(view.connectedBatteries, 2);
  f.bank.hp = 0; second.hp = 0; configure(f);
  assert.equal(status(f).capacity, 0); assert.equal(status(f).percentage, null); assert.equal(status(f).assessment, 'no_battery'); assert.equal(policy(f).holding, true);
});

test('solar generation and disconnected stored energy cannot satisfy a reserve without a local bank', () => {
  const f = fixture(120); f.bridge.cable.enabled = false;
  device(f.site, 4, 2, 'solar'); configure(f);
  assert.equal(status(f).charge, 0); assert.equal(status(f).capacity, 0); assert.equal(policy(f).holding, true);
  f.bridge.cable.enabled = true; updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, false);
  f.bridge.cable.hp = 0; updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, true);
});

test('protection isolation uses native contact topology and recognizes a real cable bypass', () => {
  const f = fixture(120); f.bridge.cable = null; f.bridge.building = 'breaker'; initializeElectrical(f.bridge);
  Object.assign(f.bridge.protection, { direction: 'n', enabled: false, mode: 'wet_fault' });
  configure(f); assert.equal(status(f).connectedBatteries, 0); assert.equal(policy(f).holding, true);
  f.bridge.protection.enabled = true; updateProductionPowerReserves(f.s); assert.equal(status(f).connectedBatteries, 1); assert.equal(policy(f).holding, false);
  f.bridge.protection.enabled = false;
  for (const y of [3, 4]) tileAt(f.site, { x: 5, y, z: 0 }).cable = { hp: 100, enabled: true };
  updateProductionPowerReserves(f.s); assert.equal(status(f).connectedBatteries, 1); assert.equal(policy(f).holding, false);
});

test('upper-floor batteries count only through an active physical power riser', () => {
  const f = fixture(24), upper = tileAt(f.site, { x: 4, y: 4, z: 1 }), bank = device(f.site, 4, 5, 'battery', 1);
  bank.charge = 96; upper.cable = { hp: 100, enabled: true };
  configure(f); assert.equal(policy(f).holding, true); assert.equal(status(f).capacity, 120);
  const link = { id: 'utility-1', kind: 'power', lower: positionOf(f.bridge), upper: positionOf(upper), hp: 100, enabled: true };
  f.site.utilityLinks = [link]; f.bridge.risers = { power: link.id }; upper.risers = { power: link.id };
  assert.equal(status(f).capacity, 240); assert.equal(status(f).percentage, 50);
  bank.charge = 120; f.bank.charge = 120; updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, false);
  link.enabled = false; f.bank.charge = 24; updateProductionPowerReserves(f.s); assert.equal(policy(f).holding, true); assert.equal(status(f).capacity, 120);
  link.enabled = true; upper.cable.enabled = false; assert.equal(status(f).capacity, 120);
});

test('one update assesses all configured machines and sites without changing charge or unrelated machines', () => {
  const a = fixture(24), b = fixture(96); b.site.id = 'remote'; a.s.sites.remote = b.site; b.s = a.s;
  const extra = device(a.site, 5, 3, 'fabricator');
  configure(a); configure(b); a.bank.charge = 96; b.bank.charge = 24;
  const energy = Object.values(a.s.sites).map(site => structuredClone(site.energy));
  updateProductionPowerReserves(a.s);
  assert.equal(policy(a).holding, false); assert.equal(policy(b).holding, true);
  assert.equal(Object.hasOwn(extra.machine, 'productionPowerReserve'), false);
  assert.equal(a.bank.charge, 96); assert.equal(b.bank.charge, 24); assert.equal(a.s.rng, 17);
  assert.deepEqual(Object.values(a.s.sites).map(site => site.energy), energy);
});

test('semantic events carry detached physical assessments and appear only for native transitions', () => {
  const s = createGame(), site = s.sites.surface, machine = site.tiles.find(tile => tile.building === 'refinery');
  const f = { s, site, machine }, banks = site.tiles.filter(tile => tile.building === 'battery');
  banks.forEach(bank => { bank.charge = 24; }); startRecording(s); configure(f);
  status(f); status(f); updateProductionPowerReserves(s);
  banks.forEach(bank => { bank.charge = 48; }); updateProductionPowerReserves(s);
  banks.forEach(bank => { bank.charge = 72; }); updateProductionPowerReserves(s);
  banks.forEach(bank => { bank.charge = 24; }); updateProductionPowerReserves(s);
  clear(f); clear(f);
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse).filter(row => row.event?.id.startsWith('production.power_reserve.'));
  assert.deepEqual(rows.map(row => row.event.id), ['production.power_reserve.configured', 'production.power_reserve.changed', 'production.power_reserve.changed', 'production.power_reserve.removed']);
  const events = rows.map(row => row.event);
  assert.equal(events[0].before, null); assert.deepEqual(events[0].after, { schema: 1, pauseAt: 20, resumeAt: 60, holding: true });
  assert.equal(events[1].before.holding, true); assert.equal(events[1].after.holding, false); assert.equal(events[1].percentage, 60);
  assert.equal(events[2].before.holding, false); assert.equal(events[2].after.holding, true); assert.equal(events[2].percentage, 20);
  assert.equal(events[3].before.holding, true); assert.equal(events[3].after, null);
  for (const event of events) {
    assert.equal(event.entity, `tile:${site.id}:${machine.x}:${machine.y}`); assert.equal(event.site, `site:${site.id}`);
    assert.deepEqual({ x: event.x, y: event.y, z: event.z }, positionOf(machine));
    assert.equal(typeof event.circuit, 'string'); assert.ok(event.capacity > 0); assert.ok(event.connectedBatteries > 0);
  }
  assert.ok(rows.every(row => row.command === null), 'autonomous updates do not issue nested commands');
});
