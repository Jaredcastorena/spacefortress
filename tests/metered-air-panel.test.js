import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { at, createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { fillRoom, roomAt } from '../src/atmosphere.js';
import { airlockControlOwner, airlockId } from '../src/airlock-access.js';
import { storageDetails } from '../src/industry-panels.js';

const target = { site: 'surface', x: 7, y: 7, z: 0 };
function fixture() {
  const state = createGame(188), site = state.sites.surface;
  const tile = at(site, target.x, target.y), room = roomAt(site, target.x, target.y);
  tile.powered = true;
  fillRoom(room);
  const render = () => storageDetails(tile, state, site.id);
  const set = (id, enabled) => {
    const r = executeAction(state, id, { ...target, enabled }, 'player');
    assert.ok(r.ok, r.message);
  };
  return { state, site, tile, room, render, set };
}

test('the optional meter shares the existing scrubber panel and reports a cap without consuming mix', () => {
  const { state, site, render } = fixture(), before = JSON.stringify(state), html = render();
  const panel = html.match(/<details data-panel-key="scrubber-surface-7-7-0" data-scrubber-supply>[\s\S]*?<\/details>/)[0];
  assert.match(panel, /Breathing mix · Refills allowed/);
  assert.match(panel, /data-action="meter-air" data-simulation-action="life_support\.meter_air"/);
  assert.match(panel, /data-air-meter-state="off">Meter off · Cap 2 air per tick/);
  assert.match(panel, /data-recycle-focus="meter" aria-pressed="false"/);
  assert.match(panel, /data-action="recycle-only"/);
  assert.match(panel, /Pressure and stock still limit use/);
  assert.doesNotMatch(storageDetails(at(site, 13, 10), state, site.id), /data-action="meter-air"/);
  assert.ok(JSON.stringify(state) === before);
});

test('the current cap follows machine condition and bypasses the meter when breathing is blocked', () => {
  const { tile, room, render, set } = fixture();
  set('life_support.meter_air', true);
  assert.match(render(), /data-air-meter-state="limited">Metered · Cap 0\.1 air per tick/);
  tile.hp = 50;
  assert.match(render(), /Cap 0\.05 air per tick/);
  fillRoom(room, 40);
  const html = render();
  assert.match(html, /Breathing mix · Meter bypassed/);
  assert.match(html, /data-air-meter-state="bypass">Meter bypassed · Cap 1 air per tick/);
  assert.match(html, /aria-pressed="true">Meter breathing mix · On/);
});

test('recycle only and loss of power suspend the meter while retaining the switch', () => {
  const { tile, render, set } = fixture();
  set('life_support.meter_air', true);
  set('life_support.recycle_only', true);
  const html = render();
  assert.match(html, /Breathing mix · Recycle only/);
  assert.match(html, /data-air-meter-state="suspended">Meter suspended · Cap 0 air per tick/);
  assert.match(html, /aria-pressed="true">Meter breathing mix · On/);
  set('life_support.recycle_only', false);
  assert.match(render(), /Breathing mix · Metered/);
  tile.powered = false;
  assert.match(render(), /Breathing mix · Meter suspended/);
});

test('the inspector dispatches guarded player toggles and rejects stale or airlock-owned equipment', () => {
  const { state, site, tile, render } = fixture(), inspector = { contains: () => true }, calls = [];
  const control = () => {
    const tag = render().match(/<button[^>]*data-action="meter-air"[^>]*>/)[0];
    const dataset = Object.fromEntries([...tag.matchAll(/data-(action|site|x|y|z|enabled)="([^"]+)"/g)].map(([, k, v]) => [k, v]));
    return { dataset };
  };
  const context = {
    $: () => inspector, deckView: { z: 0, matches: () => true }, inspectorView: {}, inspectorOwner: null, inspectorPress: null,
    state, at, siteId: site.id, inspectorScrubber: { tile, machine: tile.machine }, selected: target, airlockControlOwner,
    result: r => assert.ok(r.ok, r.message), executeAction(s, id, args, source) {
      calls.push([id, { ...args }, source]);
      return executeAction(s, id, { ...args }, source);
    }
  };
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  runInNewContext(app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;')), context);
  const click = button => inspector.onclick({ target: { closest: () => button } });
  const on = control();
  click(on);
  context.inspectorOwner = state;
  for (const [object, key, stale] of [[context.deckView, 'z', 1], [on.dataset, 'x', '8'], [on.dataset, 'site', 'wreck'],
    [on, 'disabled', true], [tile, 'machine', { ...tile.machine }]]) {
    const old = object[key];
    object[key] = stale;
    click(on);
    object[key] = old;
  }
  assert.equal(calls.length, 0);
  click(on);
  click(on);
  click(control());
  const controller = at(site, 8, 8);
  controller.airlock = { binding: 2, cycle: 1, phase: 'idle' };
  tile.airlockOwner = { controller: airlockId(site, controller), binding: 2 };
  assert.match(render(), /data-action="meter-air"[^>]*disabled/);
  click(on);
  assert.deepEqual(calls, [true, false].map(enabled => ['life_support.meter_air', { ...target, enabled }, 'player']));
});
