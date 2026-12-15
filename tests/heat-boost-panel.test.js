import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { at, createGame, updateRooms } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { neighbors } from '../src/geometry.js';
import { climateBoostStatus, refreshPower } from '../src/power.js';
import { climateDetails } from '../src/thermal-panels.js';

function coldRoom() {
  const state = createGame(74219), site = state.sites.wreck, tile = at(site, 10, 8);
  Object.assign(tile, { terrain: 'floor', building: 'climate', hp: 100 });
  for (const [x, y] of neighbors(10, 8)) Object.assign(at(site, x, y), { terrain: 'deck', building: 'wall', hp: 100 });
  at(site, 10, 9).cable = { enabled: true, hp: 100 };
  for (const [x, y] of [[10, 10], [11, 9]]) Object.assign(at(site, x, y), { terrain: 'deck', building: 'solar', hp: 100 });
  updateRooms(site);
  refreshPower(state, site);
  return { state, site, tile, controls: controlBindings(() => state) };
}

test('a climate unit keeps its target and pause controls beside the folded opt-in and measured heat gap', () => {
  const { state, site, tile } = coldRoom(), before = JSON.stringify(state);
  const html = climateDetails(tile, site), { heatToSafe } = climateBoostStatus(site, tile);
  assert.ok(heatToSafe > 0);
  assert.match(html, /name="climate-target"[^>]*value="20"/);
  assert.match(html, /Pause climate control/);
  assert.match(html, /<details data-panel-key="heat-boost-wreck-10-8-0" data-heat-boost>/);
  assert.match(html, /Heat boost · Off/);
  assert.match(html, /data-heat-boost-preview>0 \/ 5 kW/);
  assert.ok(html.includes(`data-heat-shortfall>${Number(heatToSafe.toFixed(2))} heat units`));
  assert.match(html, /toward 20 °C.*battery charging come first.*never drains batteries or speeds up cooling/);
  assert.equal(climateDetails(at(site, 10, 9), site), '');
  assert.ok(JSON.stringify(state) === before);
});

test('spare solar appears as a preview and a paused unit retains the boost setting', () => {
  const { state, site, tile, controls } = coldRoom();
  assert.equal(controls.setHeatBoost(state, site.id, 10, 8, true, 0).ok, true);
  const on = climateDetails(tile, site);
  assert.match(on, /Heat boost · On/);
  assert.match(on, /data-heat-boost-preview>5 \/ 5 kW/);
  assert.match(on, /data-heat-boost-status>Spare generation available/);
  assert.equal(controls.setClimate(state, site.id, 10, 8, 16, false, 0).ok, true);
  const paused = climateDetails(tile, site);
  assert.match(paused, /Resume climate control/);
  assert.match(paused, /data-heat-boost-preview>0 \/ 5 kW/);
  assert.match(paused, /toward 16 °C/);
  assert.match(paused, /data-heat-boost-focus="toggle" aria-pressed="true"/);
});

test('missing compartments and already warm rooms omit the heat shortfall', () => {
  const { state, site, tile, controls } = coldRoom();
  tile.terrain = 'deck';
  updateRooms(site);
  assert.equal(controls.setHeatBoost(state, site.id, 10, 8, true, 0).ok, true);
  const absent = climateDetails(tile, site);
  assert.match(absent, /Needs a sealed compartment/);
  assert.doesNotMatch(absent, /data-heat-shortfall/);
  const home = state.sites.surface, warm = at(home, 12, 10);
  warm.building = 'climate';
  refreshPower(state, home);
  assert.equal(climateBoostStatus(home, warm).heatToSafe, 0);
  assert.doesNotMatch(climateDetails(warm, home), /data-heat-shortfall/);
});

test('the inspector checks owner, deck, tile, controller and previous setting before dispatch', () => {
  const { state, site, tile, controls } = coldRoom(), inspector = { contains: () => true }, calls = [];
  const tag = climateDetails(tile, site).match(/<button[^>]*data-action="heat-boost"[^>]*>/)[0];
  assert.match(tag, /data-simulation-action="climate\.heat_boost"/);
  const dataset = Object.fromEntries([...tag.matchAll(/data-(action|site|x|y|z|enabled)="([^"]+)"/g)].map(([, k, v]) => [k, v]));
  const button = { dataset };
  const context = {
    $: () => inspector, at, state, siteId: site.id, selected: { site: site.id, x: 10, y: 8, z: 0 },
    deckView: { z: 0, matches: () => true }, inspectorView: {}, inspectorPress: null, inspectorOwner: null,
    inspectorClimate: { tile, control: tile.climate }, result: r => assert.equal(r.ok, true),
    setHeatBoost: (owner, ...args) => { calls.push(args); return controls.setHeatBoost(owner, ...args); },
  };
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  runInNewContext(app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;')), context);
  const click = () => inspector.onclick({ target: { closest: () => button } });
  click();
  context.inspectorOwner = state;
  context.deckView.z = 1;
  click();
  context.deckView.z = 0;
  context.selected.x = 11;
  click();
  context.selected.x = 10;
  button.disabled = true;
  click();
  button.disabled = false;
  context.inspectorClimate.control = {};
  click();
  assert.equal(calls.length, 0);
  context.inspectorClimate.control = tile.climate;
  click();
  click();
  assert.deepEqual(calls, [['wreck', 10, 8, true, 0]]);
  assert.match(app, /dataset\.heatBoostFocus === heatBoostFocus.*focus\(\{ preventScroll: true \}\)/);
});
