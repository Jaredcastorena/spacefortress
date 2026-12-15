import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { executeAction } from '../src/controls.js';
import { tileEntityId } from '../src/telemetry.js';
import { storageDetails } from '../src/industry-panels.js';
import { powerDetails } from '../src/power-panels.js';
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

test('only installed ice processors offer folded heat storage, independent of direct heating', () => {
  for (const id of ['surface', 'wreck']) {
    const { tile, panel } = fixture(id);
    Object.assign(tile.machine, { surplusHeat: true, iceStoredHeat: 12 });
    const html = panel();
    assert.ok(html.includes(`<details data-panel-key="production-heat-storage-${id}-12-10-0" data-production-heat-storage>`));
    assert.match(html, /data-heat-storage-focus="summary">Heat storage · Off/);
    assert.match(html, /data-simulation-action="production\.heat_storage" data-heat-storage-focus="toggle"/);
    assert.match(html, /aria-pressed="false">Enable heat storage/);
    assert.match(html, /Surplus heating · On/);
    assert.match(html, /Stored heat<\/dt><dd>12 \/ 160 kJ/);
    assert.doesNotMatch(html, /data-heat-storage-(preview|release|reason)/);
    assert.doesNotMatch(storageDetails(tile), /data-production-heat-storage/);
    tile.building = 'waterReclaimer';
    delete tile.machine;
    initializeStorage(tile);
    assert.doesNotMatch(panel(), /data-production-heat-storage/);
  }
});

test('heat previews distinguish local charge, circuit demand and passive transfer during an outage without spending heat', () => {
  const { state, site, tile, panel } = fixture();
  tile.machine.heatStorage = true;
  assert.match(panel(), /data-heat-storage-reason="waiting">Waiting for spare generation/);
  tile.circuit = 'preview';
  const entity = tileEntityId(site.id, tile.x, tile.y, tile.z ?? 0);
  const circuit = { id: tile.circuit, output: 8, demand: 8, used: 8, battery: 0, capacity: 0, curtailed: 0,
    heatStores: [{ entity: 'another', kw: 1.5 }, { entity, kw: 2 }] };
  site.circuits.push(circuit);
  assert.match(panel(), /data-heat-storage-preview>Estimated charge next tick · 2 kW adds 1\.3 kJ/);
  assert.match(powerDetails(site, tile), /data-heat-storage-load>Heat storage uses 3\.5 kW/);
  delete circuit.heatStores;
  circuit.output = circuit.demand = circuit.used = 0;
  tile.powered = false;
  Object.assign(tile.machine, { iceStoredHeat: 12, batch: { ice: 2 } });
  const before = JSON.stringify(state), html = panel();
  assert.match(html, /data-heat-storage-release>Estimated transfer to ice next tick · 8 kJ/);
  assert.match(html, /Crew need power to finish the batch/);
  assert.doesNotMatch(html, /data-heat-storage-preview/);
  assert.doesNotMatch(powerDetails(site, tile), /data-heat-storage-load/);
  assert.ok(JSON.stringify(state) === before);
  tile.machine.enabled = false;
  assert.match(panel(), /data-heat-storage-reason="paused">Paused by player/);
  assert.doesNotMatch(panel(), /data-heat-storage-release/);
});

function button(html) {
  const markup = html.match(/<button [^>]*data-action="production-heat-storage"[^>]*>/)[0];
  const dataset = Object.fromEntries([...markup.matchAll(/data-([a-z-]+)="([^"]*)"/g)]
    .map(([, key, value]) => [key.replace(/-([a-z])/g, (_, char) => char.toUpperCase()), value]));
  return { dataset, closest() { return this; } };
}

test('heat storage clicks preserve reserve edits and reject stale settings, decks and machines', () => {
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
  assert.equal(tile.machine.heatStorage, true);
  const disable = button(panel(draft));
  context.selected = { ...target, z: 1 };
  inspector.onclick({ target: disable });
  assert.equal(calls.length, 1);
  context.selected = target;
  inspector.onclick({ target: disable });
  assert.deepEqual(calls, [true, false].map(enabled => ['production.heat_storage', { ...target, enabled }, 'player']));
  assert.equal(tile.machine.heatStorage === true, false);
  assert.equal(draft.pauseAt, '32');
  assert.equal(draft.dirty, true);
  tile.machine = { ...tile.machine };
  inspector.onclick({ target: enable });
  assert.equal(calls.length, 2);
});
