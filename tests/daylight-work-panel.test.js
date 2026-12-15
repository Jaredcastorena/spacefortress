import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage } from '../src/inventory.js';
import { executeAction } from '../src/controls.js';
import { daylightStatus } from '../src/daylight.js';
import { storageDetails } from '../src/industry-panels.js';
import { createProductionPowerReserveDrafts, productionPowerReserveControlMatches } from '../src/production-power-reserve-panels.js';

const target = { site: 'surface', x: 13, y: 10, z: 0 };
function refinery() {
  const state = createGame(145, { regionSchema: 2 }), site = state.sites.surface, tile = at(site, target.x, target.y);
  const render = draft => storageDetails(tile, state, site.id, null, null, null, null, null, null, draft);
  return { state, site, tile, render };
}

test('daylight-only work starts off inside the existing standby panel on staffed workshops', () => {
  const { state, site, tile, render } = refinery(), before = JSON.stringify(state), html = render();
  const standby = html.match(/<details data-panel-key="production-standby-surface-13-10-0" data-production-standby>[\s\S]*?<\/details>/)[0];
  assert.match(standby, /Auto standby · Off<\/summary>/);
  assert.match(standby, /data-action="production-standby"/);
  assert.match(standby, /data-action="production-daylight" data-simulation-action="production.daylight" data-standby-focus="daylight"/);
  assert.match(standby, /aria-pressed="false">Daylight only · Off/);
  assert.match(standby, /Local daylight · sunset in 220 ticks/);
  assert.match(standby, /Paid batches wait. Deliveries continue/);
  assert.equal(html.match(/data-action="production-daylight"/g).length, 1);
  assert.doesNotMatch(storageDetails(tile), /production-daylight/);
  for (const building of ['scrubber', 'battery', 'stockpile']) {
    assert.doesNotMatch(storageDetails(site.tiles.find(t => t.building === building), state, site.id), /production-daylight/);
  }
  assert.ok(JSON.stringify(state) === before);
});

test('the next transition and night hold follow the local clock independently of standby', () => {
  const { state, render } = refinery();
  const r = executeAction(state, 'production.daylight', { ...target, enabled: true }, 'player');
  assert.ok(r.ok, r.message);
  state.tick = 219;
  assert.match(render(), /Local daylight · sunset in 1 tick<\/p>/);
  state.tick = 220;
  const night = render();
  assert.match(night, /Auto standby · Off · Night hold/);
  assert.match(night, /Local night · sunrise in 80 ticks/);
  assert.match(night, /Waiting for local sunrise/);
  assert.match(night, /aria-pressed="true">Daylight only · On/);
  assert.doesNotMatch(night, /data-standby-reason/);
  state.tick = 300;
  assert.match(render(), /Auto standby · Off · Daylight only/);
  assert.doesNotMatch(render(), /Night hold/);
});

test('a remote ice processor shows its own night and keeps both heat switches', () => {
  const state = createGame(13), home = daylightStatus(state).planetId;
  const site = Object.values(state.sites).find(t => daylightStatus(state, t).planetId !== home);
  const clock = daylightStatus(state, site), tile = at(site, 8, 8);
  state.tick = (clock.daylightTicks + 1 - clock.offset + clock.period) % clock.period;
  assert.ok(daylightStatus(state).daylight);
  Object.assign(tile, { terrain: 'floor', building: 'iceProcessor', hp: 100 });
  delete tile.machine;
  initializeStorage(tile);
  tile.machine.daylightOnly = true;
  const html = storageDetails(tile, state, site.id);
  assert.ok(html.includes(`Local night · sunrise in ${daylightStatus(state, site).ticksUntilChange} ticks`));
  assert.match(html, /Ice heating and heat storage also stop/);
  for (const action of ['production-daylight', 'production-surplus-heat', 'production-heat-storage'])
    assert.ok(html.includes(`data-action="${action}"`));
});

test('inspector clicks use the shared command once, reject stale controls and retain reserve edits', () => {
  const { state, tile, render } = refinery(), inspector = { contains: () => true }, calls = [];
  const drafts = createProductionPowerReserveDrafts(), draft = drafts.current(state, target.site, target.x, target.y);
  Object.assign(draft, { dirty: true, pauseAt: '33' });
  function control() {
    const markup = render(draft).match(/<button [^>]*data-action="production-daylight"[^>]*>/)[0];
    const dataset = Object.fromEntries([...markup.matchAll(/data-([a-z-]+)="([^"]*)"/g)]
      .map(([, key, value]) => [key.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase()), value]));
    return { dataset, closest() { return this; } };
  }
  const context = { state, siteId: target.site, selected: target, inspectorOwner: null, inspectorPress: null,
    inspectorView: {}, deckView: { matches: () => true }, $: () => inspector,
    productionPowerReserveDrafts: drafts, productionPowerReserveControlMatches,
    result: r => assert.ok(r.ok, r.message), executeAction(s, id, args, source) {
      calls.push([id, { ...args }, source]);
      return executeAction(s, id, { ...args }, source);
    } };
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const guard = app.slice(app.indexOf('function currentProductionPowerReserveDraft(control)'), app.indexOf('const depotItemFilterDrafts'));
  const click = app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;'));
  runInNewContext(guard + click, context);
  const on = control();
  inspector.onclick({ target: on });
  context.inspectorOwner = state;
  for (const stale of [{ z: 1 }, { site: 'wreck' }, { x: 12 }]) {
    context.selected = { ...target, ...stale };
    inspector.onclick({ target: on });
  }
  assert.equal(calls.length, 0);
  context.selected = target;
  inspector.onclick({ target: on });
  inspector.onclick({ target: on });
  inspector.onclick({ target: control() });
  const stale = control();
  tile.machine = { ...tile.machine };
  inspector.onclick({ target: stale });
  assert.deepEqual(calls, [true, false].map(enabled => ['production.daylight', { ...target, enabled }, 'player']));
  assert.equal(draft.pauseAt, '33');
  assert.ok(draft.dirty);
});
