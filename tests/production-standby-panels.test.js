import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { BUILDINGS } from '../src/data.js';
import { executeAction } from '../src/controls.js';
import { storageDetails } from '../src/industry-panels.js';
import { createProductionPowerReserveDrafts, productionPowerReserveControlMatches } from '../src/production-power-reserve-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const target = { site: 'surface', x: 13, y: 10, z: 0 };
function fixture() {
  const state = createGame(145), site = state.sites.surface, tile = at(site, target.x, target.y);
  const panel = (reserveDraft = null) => storageDetails(tile, state, target.site, null, null, null, null, null, null, reserveDraft);
  return { state, site, tile, panel };
}

test('standby is folded, opt-in and read-only when inspected, alongside the separate reserve and manual switch', () => {
  const { state, site, tile, panel } = fixture(), before = JSON.stringify(state), html = panel();
  assert.match(html, /<details data-panel-key="production-standby-surface-13-10-0" data-production-standby>/);
  assert.match(html, /Auto standby · Off<\/summary>/);
  assert.match(html, /data-simulation-action="production.standby"/);
  assert.match(html, /aria-pressed="false">Enable standby/);
  assert.ok(html.includes(`${BUILDINGS[tile.building].demand} kW request`));
  assert.match(html, /Deliveries continue/);
  assert.match(html, /data-production-power-reserve>/);
  assert.match(html, /data-simulation-action="production.enable"/);
  assert.doesNotMatch(storageDetails(tile), /data-production-standby/);
  for (const type of ['scrubber', 'stockpile', 'battery']) {
    assert.doesNotMatch(storageDetails(site.tiles.find(t => t.building === type), state, target.site), /data-production-standby/);
  }
  assert.equal(JSON.stringify(state), before);
});

test('the inspector gives the physical reason for standby without attributing a manual pause to it', () => {
  const { state, tile, panel } = fixture();
  Object.assign(tile.machine.order, { mode: 'batches', limit: 1, remaining: 0 });
  assert.equal(executeAction(state, 'production.standby', { ...target, enabled: true }, 'player').ok, true);
  const before = JSON.stringify(state), html = panel();
  assert.match(html, /Auto standby · Waiting/);
  assert.match(html, /data-standby-reason="order_complete">No power requested · Requested batches complete/);
  assert.match(html, /aria-pressed="true">Disable standby/);
  assert.equal(JSON.stringify(state), before);
  assert.equal(executeAction(state, 'production.enable', { ...target, enabled: false }, 'player').ok, true);
  const paused = panel();
  assert.match(paused, /Auto standby · On/);
  assert.doesNotMatch(paused, /data-standby-reason/);
  assert.match(paused, /Resume production/);
});

function standbyButton(html) {
  const markup = html.match(/<button [^>]*data-action="production-standby"[^>]*>/)[0];
  const dataset = Object.fromEntries([...markup.matchAll(/data-([a-z-]+)="([^"]*)"/g)]
    .map(([, key, value]) => [key.replace(/-([a-z])/g, (_, char) => char.toUpperCase()), value]));
  return { dataset, closest() { return this; } };
}

test('standby clicks share the player dispatcher and reject stale settings, floors and replacement machines', () => {
  const { state, tile, panel } = fixture(), calls = [], inspector = { contains: () => true };
  const drafts = createProductionPowerReserveDrafts();
  const draft = drafts.current(state, target.site, target.x, target.y);
  Object.assign(draft, { dirty: true, pauseAt: '33' });
  const context = {
    state, inspectorOwner: state, inspectorView: {}, deckView: { matches: () => true }, $: () => inspector,
    siteId: target.site, selected: target, productionPowerReserveDrafts: drafts, productionPowerReserveControlMatches,
    result: response => assert.equal(response.ok, true),
    executeAction(s, id, args, source) {
      calls.push([id, { ...args }, source]);
      return executeAction(s, id, { ...args }, source);
    },
  };
  const guard = app.slice(app.indexOf('function currentProductionPowerReserveDraft(control)'), app.indexOf('const depotItemFilterDrafts'));
  const click = app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf("  if (action === 'production-power-reserve-clear')"));
  vm.runInNewContext(guard + click + '\n};', context);
  const button = standbyButton(panel(draft));
  inspector.onclick({ target: button });
  inspector.onclick({ target: button });
  const disable = standbyButton(panel(draft));
  context.selected = { ...target, z: 1 };
  inspector.onclick({ target: disable });
  context.selected = target;
  inspector.onclick({ target: disable });
  assert.deepEqual(calls, [true, false].map(enabled => ['production.standby', { ...target, enabled }, 'player']));
  assert.equal(draft.pauseAt, '33');
  assert.equal(draft.dirty, true);
  tile.machine = { ...tile.machine };
  inspector.onclick({ target: button });
  assert.equal(calls.length, 2);
});
