import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createGame, at, step, serialize, deserialize } from '../src/simulation.js';
import { initializeStorage, syncResources, totalResources } from '../src/inventory.js';
import { initializeElectrical, refreshPower, validatePower } from '../src/power.js';
import { validateReactors } from '../src/reactors.js';
import { reactorReserveStatus } from '../src/reactor-reserve.js';
import { executeAction, createAgentInterface } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION, tileEntityId } from '../src/telemetry.js';

const target = { site: 'surface', x: 12, y: 11, z: 0 };
const reactor = s => at(s.sites.surface, target.x, target.y);
const status = s => reactorReserveStatus(s, target.site, target.x, target.y, target.z);
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const events = s => rows(s).flatMap(row => row.event ? [row.event] : []);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
function act(s, id, args = {}) {
  const result = executeAction(s, id, args, 'test');
  assert.equal(result.ok, true, `${id}: ${result.message}`); return result;
}
function preparedCircuit() {
  const s = createGame(13, { regionSchema: 2 }), site = s.sites.surface;
  // Explicitly prepared installed hardware and failed solar panels isolate
  // reserve control. This is not a fresh construction or night-endurance run.
  for (const tile of site.tiles) {
    if (tile.machine) tile.machine.enabled = tile.building === 'scrubber';
    if (tile.building === 'solar') tile.hp = 0;
  }
  for (const [kind, x, y] of [['reactor', 12, 11], ['radiator', 12, 13]]) {
    const tile = at(site, x, y); tile.building = kind; tile.hp = 100;
    initializeStorage(tile); initializeElectrical(tile);
  }
  for (let x = 8; x <= 12; x++) at(site, x, 11).cable = { enabled: true, hp: 100 };
  for (const crew of s.crew) for (const labor of Object.keys(crew.labors)) crew.labors[labor] = false;
  const fuelBefore = totalResources(s).fuel;
  at(site, 8, 10).stock.fuel -= 2; reactor(s).machine.input.fuel = 2;
  syncResources(s); assert.equal(totalResources(s).fuel, fuelBefore);
  refreshPower(s, site); act(s, 'reactor.configure', { ...target, percent: 25, enabled: true });
  const measured = status(s);
  assert.equal(measured.charge, 100); assert.equal(measured.capacity, 120);
  assert.equal(site.circuits.find(c => c.id === measured.circuit).demand, 3);
  assert.equal(serialize(deserialize(serialize(s))), serialize(s));
  return s;
}

test('shared reactor reserve controls are strict, detached, labeled and preserve manual controls and fuel', () => {
  const s = preparedCircuit(), api = createAgentInterface(() => s), tile = reactor(s);
  assert.equal(TELEMETRY_VERSION, 108); assert.equal(api.observe().schemaVersion, 108);
  const definition = api.definitions().reactorReserve;
  definition.defaultStartAt = 99; assert.equal(api.definitions().reactorReserve.defaultStartAt, 25);
  const catalog = api.actions().find(action => action.id === 'reactor.reserve');
  assert.ok(catalog); startRecording(s);
  const before = serialize(s);
  for (const bad of [{ startAt: 90, stopAt: 80 }, { startAt: 85.5, stopAt: 90 }, { startAt: 85, stopAt: 101 }, { startAt: 85, stopAt: 90, extra: true }, { startAt: 85, stopAt: 90, enabled: 'yes' }]) {
    assert.equal(executeAction(s, 'reactor.reserve', { ...target, enabled: true, ...bad }, 'test').ok, false);
    assert.equal(serialize(s), before);
  }
  act(s, 'reactor.reserve', { ...target, enabled: true, startAt: 85, stopAt: 90 });
  const frozen = serialize(s), view = observe(s).entities[tileEntityId(target.site, target.x, target.y, target.z)];
  assert.equal(view.derived.reactorReserve.nextRunning, true);
  view.derived.reactorReserve.policy.running = false; view.reactorReserve.startAt = 0;
  assert.equal(serialize(s), frozen);
  assert.ok(rows(s).some(row => row.changes?.some(change => change.system === 'reactor_reserve')));
  assert.equal(events(s).filter(event => event.id === 'reactor.reserve.configured').length, 1);
  act(s, 'reactor.configure', { ...target, percent: 0, enabled: false });
  const custody = JSON.stringify([tile.machine.input, tile.machine.output, s.crew.map(c => [c.carry, c.delivery])]);
  act(s, 'reactor.reserve', { ...target, enabled: false, startAt: 85, stopAt: 90 });
  assert.equal(Object.hasOwn(tile, 'reactorReserve'), false);
  assert.equal(tile.machine.enabled, false); assert.equal(tile.reactor.output, 0);
  assert.equal(JSON.stringify([tile.machine.input, tile.machine.output, s.crew.map(c => [c.carry, c.delivery])]), custody);
  assert.equal(events(s).filter(event => event.id === 'reactor.reserve.removed').length, 1);
});

test('finite reactor charge cycles stop and restart through shared ticks with exact saved continuation and replay', () => {
  const s = preparedCircuit(), initial = serialize(s), plain = deserialize(initial), cap = 12;
  const fuelBefore = totalResources(s).fuel, ledgerBefore = structuredClone(s.sites.surface.reactorLedger);
  const trace = []; let heldSave = null, continued = null;
  startRecording(s);
  const args = { ...target, enabled: true, startAt: 85, stopAt: 90 };
  act(s, 'reactor.reserve', args); act(plain, 'reactor.reserve', args);
  trace.push({ id: 'reactor.reserve', args });
  try {
    for (let i = 0; i < cap; i++) {
      const before = status(s), fuel = reactor(s).machine.input.fuel;
      const generated = s.sites.surface.reactorLedger.generated, heatMade = s.sites.surface.reactorLedger.heatMade;
      act(s, 'simulation.step', { ticks: 1 }); step(plain); if (continued) step(continued);
      trace.push({ id: 'simulation.step', args: { ticks: 1 }, tick: s.tick, reserve: status(s), fuel: reactor(s).machine.input.fuel });
      assert.equal(serialize(s), serialize(plain), 'recording preserves the ordinary simulation');
      if (continued) assert.equal(serialize(s), serialize(continued), 'held save continues exactly');
      if (!before.nextRunning) {
        assert.equal(reactor(s).machine.input.fuel, fuel);
        assert.equal(s.sites.surface.reactorLedger.generated, generated);
        assert.equal(s.sites.surface.reactorLedger.heatMade, heatMade);
      }
      validatePower(s, s.sites.surface); validateReactors(s);
      assert.ok(s.crew.every(c => c.health > 0));
      if (!reactor(s).reactorReserve.running && !heldSave) {
        heldSave = serialize(s); continued = deserialize(heldSave); assert.equal(serialize(continued), heldSave);
      }
      const transitions = events(s);
      if (transitions.filter(e => e.id === 'reactor.reserve.stopped').length >= 2 && transitions.some(e => e.id === 'reactor.reserve.started')) break;
    }
    const transitions = events(s), ledger = s.sites.surface.reactorLedger;
    assert.ok(heldSave); assert.ok(s.tick <= cap);
    assert.ok(transitions.filter(e => e.id === 'reactor.reserve.stopped').length >= 2);
    assert.ok(transitions.some(e => e.id === 'reactor.reserve.started'));
    const used = ledger.fuelUsed - ledgerBefore.fuelUsed, generated = ledger.generated - ledgerBefore.generated;
    close(totalResources(s).fuel, fuelBefore - used); close(generated, used / .02 * 40);
    close(ledger.heatMade - ledgerBefore.heatMade, generated / 40 * 24);
    const frozen = serialize(s); observe(s); status(s); refreshPower(s, s.sites.surface); assert.equal(serialize(s), frozen);
    const replay = deserialize(initial);
    for (const row of rows(s).filter(row => row.kind === 'action.requested')) act(replay, row.action.id, row.action.args);
    assert.equal(serialize(replay), serialize(s)); assert.equal(serialize(deserialize(serialize(s))), serialize(s));
  } finally {
    const dir = process.env.SPACEFORTRESS_REACTOR_RESERVE_EVIDENCE;
    if (dir) {
      mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/initial.json`, initial);
      writeFileSync(`${dir}/actions.json`, JSON.stringify(trace, null, 2) + '\n');
      if (heldSave) writeFileSync(`${dir}/held.json`, heldSave);
      writeFileSync(`${dir}/terminal.json`, serialize(s));
      writeFileSync(`${dir}/result.json`, JSON.stringify({ tick: s.tick, cap, reserve: status(s), ledger: s.sites.surface.reactorLedger, limitation: 'Prepared installed hardware, failed solar and finite transferred fuel; not fresh construction or sustained night endurance.' }, null, 2) + '\n');
    }
  }
});
