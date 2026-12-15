import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { executeAction } from '../src/controls.js';
import { tileEntityId } from '../src/telemetry.js';
import { storageDetails } from '../src/industry-panels.js';
import { createProductionPowerReserveDrafts, productionPowerReserveControlMatches } from '../src/production-power-reserve-panels.js';

const target = { site: 'surface', x: 12, y: 10, z: 0 };
function fixture(siteId = target.site) {
  const state = createGame(74219), site = state.sites[siteId], tile = at(site, target.x, target.y);
  Object.assign(tile, { terrain: 'floor', building: 'iceProcessor', hp: 100 });
  delete tile.machine;
  initializeStorage(tile);
  const panel = draft => storageDetails(tile, state, siteId, null, null, null, null, null, null, draft);
  return { state, site, tile, panel };
}

test('surplus heating starts folded and off on local and remote ice processors only', () => {
  for (const id of ['surface', 'wreck']) {
    const { state, tile, panel } = fixture(id), before = JSON.stringify(state), html = panel();
    assert.ok(html.includes(`<details data-panel-key="production-surplus-heat-${id}-12-10-0" data-production-surplus-heat>`));
    assert.match(html, /data-surplus-heat-focus="summary">Surplus heating · Off/);
    assert.match(html, /data-simulation-action="production\.surplus_heat" data-surplus-heat-focus="toggle"/);
    assert.match(html, /aria-pressed="false">Enable surplus heating/);
    assert.match(html, /up to 3 kW left after other loads and battery charging/);
    assert.match(html, /data-production-standby>/);
    assert.match(html, /data-production-power-reserve>/);
    assert.doesNotMatch(html, /data-surplus-heat-(preview|reason)/);
    assert.doesNotMatch(storageDetails(tile), /data-production-surplus-heat/);
    assert.ok(JSON.stringify(state) === before);
    tile.building = 'waterReclaimer';
    delete tile.machine;
    initializeStorage(tile);
    assert.doesNotMatch(panel(), /data-production-surplus-heat/);
  }
});

test('the enabled heater distinguishes waiting from an estimated share of excess generation without spending it', () => {
  const { state, site, tile, panel } = fixture();
  tile.machine.surplusHeat = true;
  const waiting = panel();
  assert.match(waiting, /Surplus heating · On/);
  assert.match(waiting, /data-surplus-heat-reason="batch">Waiting for an operator to load ice/);
  assert.doesNotMatch(waiting, /data-surplus-heat-preview/);
  tile.machine.batch = { ice: 2 };
  tile.powered = true;
  tile.circuit = 'preview';
  const entity = tileEntityId(site.id, tile.x, tile.y, tile.z ?? 0);
  site.circuits.push({ id: tile.circuit, iceHeaters: [{ entity, kw: 2 }] });
  const before = JSON.stringify(state), html = panel();
  assert.match(html, /data-surplus-heat-preview>Next tick estimate · 2 kW for \+1\.3 kJ of heat\. Circuit protection/);
  assert.doesNotMatch(html, /data-surplus-heat-reason/);
  assert.ok(JSON.stringify(state) === before);
  tile.machine.enabled = false;
  assert.match(panel(), /data-surplus-heat-reason="paused">Paused by player/);
  assert.doesNotMatch(panel(), /data-surplus-heat-preview/);
});

function button(html) {
  const markup = html.match(/<button [^>]*data-action="production-surplus-heat"[^>]*>/)[0];
  const dataset = Object.fromEntries([...markup.matchAll(/data-([a-z-]+)="([^"]*)"/g)]
    .map(([, key, value]) => [key.replace(/-([a-z])/g, (_, char) => char.toUpperCase()), value]));
  return { dataset, closest() { return this; } };
}

test('heater clicks use the player action, preserve reserve edits and reject stale owners, floors and settings', () => {
  const { state, tile, panel } = fixture(), calls = [], inspector = { contains: () => true };
  const drafts = createProductionPowerReserveDrafts(), draft = drafts.current(state, target.site, target.x, target.y);
  Object.assign(draft, { dirty: true, pauseAt: '32' });
  const context = {
    state, inspectorOwner: state, inspectorView: {}, deckView: { matches: () => true }, $: () => inspector,
    siteId: target.site, selected: target, productionPowerReserveDrafts: drafts, productionPowerReserveControlMatches,
    result: r => assert.equal(r.ok, true, r.message),
    executeAction(s, id, args, source) {
      calls.push([id, { ...args }, source]);
      return executeAction(s, id, { ...args }, source);
    },
  };
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const guard = app.slice(app.indexOf('function currentProductionPowerReserveDraft(control)'), app.indexOf('const depotItemFilterDrafts'));
  const click = app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf("  if (action === 'production-power-reserve-clear')"));
  vm.runInNewContext(guard + click + '\n};', context);
  const enable = button(panel(draft));
  inspector.onclick({ target: enable });
  inspector.onclick({ target: enable });
  assert.equal(tile.machine.surplusHeat, true);
  const disable = button(panel(draft));
  context.selected = { ...target, z: 1 };
  inspector.onclick({ target: disable });
  assert.equal(calls.length, 1);
  context.selected = target;
  inspector.onclick({ target: disable });
  assert.deepEqual(calls, [true, false].map(enabled => ['production.surplus_heat', { ...target, enabled }, 'player']));
  assert.equal(tile.machine.surplusHeat, undefined);
  assert.equal(draft.pauseAt, '32');
  assert.equal(draft.dirty, true);
  tile.machine = { ...tile.machine };
  inspector.onclick({ target: enable });
  assert.equal(calls.length, 2);
});
