import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { at, createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { packagedIce } from '../src/packaged-water.js';
import { MELTING_KELVIN } from '../src/water-thermal.js';
import { storageDetails } from '../src/industry-panels.js';
import { createProductionPowerReserveDrafts, productionPowerReserveControlMatches } from '../src/production-power-reserve-panels.js';

const target = { site: 'surface', x: 12, y: 10, z: 0 };
function fixture(siteId = target.site) {
  const state = createGame(74219), site = state.sites[siteId], tile = at(site, target.x, target.y);
  Object.assign(tile, { terrain: 'floor', building: 'iceProcessor', hp: 100, powered: true });
  delete tile.machine;
  initializeStorage(tile);
  const panel = draft => storageDetails(tile, state, siteId, null, null, null, null, null, null, draft);
  return { state, tile, panel };
}

test('only installed ice processors offer folded automatic heating alongside the other heat options', () => {
  for (const site of ['surface', 'wreck']) {
    const { state, tile, panel } = fixture(site);
    Object.assign(tile.machine, { surplusHeat: true, heatStorage: true });
    const before = JSON.stringify(state), html = panel();
    assert.ok(html.includes(`<details data-panel-key="production-auto-heat-${site}-12-10-0" data-production-auto-heat>`));
    assert.match(html, /data-auto-heat-focus="summary">Automatic heating · Off/);
    assert.match(html, /data-auto-heat-phase="off"/);
    assert.match(html, /data-simulation-action="production\.auto_heat" data-auto-heat-focus="toggle"/);
    assert.match(html, /aria-pressed="false">Enable automatic heating/);
    assert.match(html, /normal 3 kW supply/);
    assert.match(html, /operator must return to release the water/);
    assert.match(html, /Surplus heating · On/);
    assert.match(html, /Heat storage · On/);
    assert.ok(JSON.stringify(state) === before);
    assert.doesNotMatch(storageDetails(tile), /data-production-auto-heat/);
    tile.building = 'waterReclaimer';
    delete tile.machine;
    initializeStorage(tile);
    assert.doesNotMatch(panel(), /data-production-auto-heat/);
  }
});

test('the panel distinguishes loading, operator work, unattended heat, waiting and final operator work', () => {
  const { state, tile, panel } = fixture(), m = tile.machine;
  m.autoHeat = true;
  assert.match(panel(), /data-auto-heat-phase="loading"/);
  m.batch = packagedIce(2, 2 * MELTING_KELVIN - 40);
  m.progress = 12;
  const labor = panel();
  assert.match(labor, /data-auto-heat-phase="labor"/);
  assert.match(labor, /Work remaining<\/dt><dd>8</);
  assert.match(labor, /Heat remaining<\/dt><dd>40 kJ</);
  m.progress = 20;
  const before = JSON.stringify(state), heating = panel();
  assert.match(heating, /data-auto-heat-phase="heating"/);
  assert.match(heating, /Work remaining<\/dt><dd>0</);
  assert.ok(JSON.stringify(state) === before);
  m.enabled = false;
  const paused = panel();
  assert.match(paused, /Automatic heating · On/);
  assert.match(paused, /data-auto-heat-phase="waiting"/);
  m.enabled = true;
  m.batch = packagedIce(2, 2 * MELTING_KELVIN);
  m.iceAwaitingUnload = true;
  const ready = panel();
  assert.match(ready, /data-auto-heat-phase="ready"/);
  assert.match(ready, /Heat remaining<\/dt><dd>0 kJ</);
  assert.equal(m.output.water ?? 0, 0);
});

test('the toggle preserves reserve edits, targets the current owner and dispatches shared player actions once', () => {
  const { state, tile, panel } = fixture(), inspector = { contains: () => true }, calls = [];
  const drafts = createProductionPowerReserveDrafts(), draft = drafts.current(state, target.site, target.x, target.y);
  Object.assign(draft, { dirty: true, pauseAt: '34' });
  function button() {
    const tag = panel(draft).match(/<button [^>]*data-action="production-auto-heat"[^>]*>/)[0];
    const dataset = Object.fromEntries([...tag.matchAll(/data-([a-z-]+)="([^"]*)"/g)]
      .map(([, key, value]) => [key.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase()), value]));
    return { dataset, closest() { return this; } };
  }
  const context = {
    state, selected: target, siteId: target.site, inspectorOwner: null, inspectorPress: null, inspectorView: {},
    deckView: { matches: () => true }, $: () => inspector, productionPowerReserveDrafts: drafts, productionPowerReserveControlMatches,
    result: r => assert.ok(r.ok, r.message), executeAction(s, id, args, source) {
      calls.push([id, { ...args }, source]);
      return executeAction(s, id, { ...args }, source);
    }
  };
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const guard = app.slice(app.indexOf('function currentProductionPowerReserveDraft(control)'), app.indexOf('const depotItemFilterDrafts'));
  const click = app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;'));
  runInNewContext(guard + click, context);
  const on = button();
  inspector.onclick({ target: on });
  context.inspectorOwner = state;
  context.selected = { ...target, z: 1 };
  inspector.onclick({ target: on });
  context.selected = target;
  assert.equal(calls.length, 0);
  inspector.onclick({ target: on });
  inspector.onclick({ target: on });
  assert.equal(tile.machine.autoHeat, true);
  inspector.onclick({ target: button() });
  assert.equal(Object.hasOwn(tile.machine, 'autoHeat'), false);
  tile.machine = { ...tile.machine };
  inspector.onclick({ target: on });
  assert.deepEqual(calls, [true, false].map(enabled => ['production.auto_heat', { ...target, enabled }, 'player']));
  assert.equal(draft.pauseAt, '34');
  assert.ok(draft.dirty);
});
