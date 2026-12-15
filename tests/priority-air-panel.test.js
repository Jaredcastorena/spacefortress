import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { airlockControlOwner, airlockId } from '../src/airlock-access.js';
import { gasDetails } from '../src/gas-panels.js';
import { constructionStopDetails } from '../src/supply-run-panels.js';

function fixture() {
  const state = createGame(74219), site = state.sites.wreck, tile = at(site, 5, 11);
  Object.assign(tile, { building: 'gasTank', terrain: 'floor', hp: 100 });
  initializeStorage(tile);
  return { state, site, tile };
}

test('a new tank has a folded, uncommitted 60-unit suggestion alongside normal refill', () => {
  const { site, tile } = fixture(), before = JSON.stringify(tile), html = gasDetails(site, tile);
  assert.match(html, /Pause gas tank refill/);
  assert.match(html, /<details data-panel-key="priority-air-wreck-5-11-0" data-priority-air>/);
  assert.match(html, /Priority delivery · Off/);
  assert.match(html, /data-priority-air-form data-simulation-action="gas\.prioritize_air"/);
  assert.match(html, /name="priority-air-amount" min="1" max="80" step="1" value="60" required/);
  assert.match(html, /data-priority-air-clear formnovalidate disabled/);
  assert.match(html, /reserves no supplies/);
  assert.match(html, /normal refills in place/);
  assert.equal(JSON.stringify(tile), before);
});

test('a paused request retains its fractional remainder and airlock ownership locks edits', () => {
  const { site, tile } = fixture();
  Object.assign(tile.machine, { priorityAir: 7.25, enabled: false });
  const paused = gasDetails(site, tile);
  assert.match(paused, /Priority delivery · 7.25 units left/);
  assert.match(paused, /Refill paused/);
  assert.match(paused, /Replace priority/);
  assert.doesNotMatch(paused, /data-priority-air-clear[^>]*disabled/);
  const controller = at(site, 6, 11);
  controller.airlock = { binding: 2, phase: 'idle', cycle: 1 };
  tile.airlockOwner = { controller: airlockId(site, controller), binding: 2 };
  const locked = gasDetails(site, tile);
  assert.match(locked, /data-priority-air-wait>Airlock control/);
  assert.match(locked, /name="priority-air-amount"[^>]*disabled/);
  assert.match(locked, /data-priority-air-set disabled/);
  assert.match(locked, /data-priority-air-clear formnovalidate disabled/);
});

test('a priority delivery names its hauler and destination without extending the construction stop', () => {
  const s = { crew: [{ id: 'crew-2', name: 'A & B' }] };
  const stop = { remaining: 3, deadline: 90, plans: [], jobs: [] };
  const render = () => constructionStopDetails(s, { site: 'wreck', buildWait: 10, constructionStop: stop });
  assert.doesNotMatch(render(), /data-stop-air-haul/);
  for (const [phase, label] of [['ready', 'Ready to haul'], ['pickup', 'Collecting mix'], ['delivery', 'Delivering mix']]) {
    stop.airHaul = { crew: 'crew-2', tank: 'tile:wreck:5:11', remaining: 52, phase };
    const html = render();
    assert.match(html, /3 ticks · recall at tick 90/);
    assert.ok(html.includes(`data-stop-air-haul>A &amp; B · ${label} · Tank 5, 11 · Z 0 · 52 units left`));
  }
});

test('set and clear share a guarded submission and stale delivery progress requires a fresh view', () => {
  const { state, site, tile } = fixture(), calls = [], inspector = { contains: () => true };
  const field = { value: '60' }, data = { site: site.id, x: '5', y: '11', z: '0', remaining: '0' };
  const panel = { querySelector: () => ({ focus() {} }) };
  const form = { dataset: data, elements: { 'priority-air-amount': field },
    closest: selector => selector === '[data-priority-air-form]' ? form : selector === '[data-priority-air]' ? panel : null };
  const context = {
    state, at, airlockControlOwner, siteId: site.id, selected: { site: site.id, x: 5, y: 11, z: 0 },
    $: () => inspector, deckView: { z: 0, matches: () => true }, inspectorView: {}, inspectorOwner: null,
    inspectorTank: { tile, machine: tile.machine }, inspectorPress: null, toast() {}, refresh() {}, result() {},
    setPriorityAir: (owner, ...args) => { assert.equal(owner, state); calls.push(args); },
  };
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  runInNewContext(app.slice(app.indexOf("$('inspector').onsubmit ="), app.indexOf("$('inspector').onclick =")), context);
  const submit = (clear = false) => inspector.onsubmit({ target: form, preventDefault() {},
    submitter: { hasAttribute: name => clear && name === 'data-priority-air-clear' } });
  submit();
  context.inspectorOwner = state;
  for (const invalid of ['', '0', '80.1', '81', '7.5']) { field.value = invalid; submit(); }
  field.value = '80';
  data.z = '1';
  submit();
  data.z = '0';
  assert.equal(calls.length, 0);
  submit();
  tile.machine.priorityAir = 52;
  submit(true);
  assert.equal(calls.length, 1);
  data.remaining = '52';
  field.value = '';
  submit(true);
  assert.deepEqual(calls, [['wreck', 5, 11, 80, 0], ['wreck', 5, 11, 0, 0]]);
});
