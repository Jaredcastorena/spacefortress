import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { at, createGame } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { storageDetails } from '../src/industry-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

test('only a selected scrubber offers the folded mix control alongside pause and supply links', () => {
  const state = createGame(188), site = state.sites.surface;
  const tile = site.tiles.find(t => t.building === 'scrubber'), before = JSON.stringify(state);
  const html = storageDetails(tile, state, site.id);
  assert.ok(html.includes(`<details data-panel-key="scrubber-surface-${tile.x}-${tile.y}-0" data-scrubber-supply>`));
  assert.match(html, /Breathing mix · Refills allowed/);
  assert.match(html, /data-simulation-action="life_support\.recycle_only"/);
  assert.match(html, /aria-pressed="false">Recycle only · Off/);
  assert.match(html, /Pause life support/);
  assert.match(html, /data-production-links/);
  assert.doesNotMatch(storageDetails(tile), /data-scrubber-supply/);
  assert.doesNotMatch(storageDetails(at(site, 13, 10), state, site.id), /data-scrubber-supply/);
  assert.ok(JSON.stringify(state) === before);
});

test('recycling can stay selected during a pause and explains custody, power and pressure limits', () => {
  const state = createGame(188), tile = state.sites.surface.tiles.find(t => t.building === 'scrubber');
  const { setRecycleOnly, setMachineEnabled } = controlBindings(() => state);
  assert.equal(setRecycleOnly(state, 'surface', tile.x, tile.y, true, 0).ok, true);
  assert.equal(setMachineEnabled(state, 'surface', tile.x, tile.y, false, 0).ok, true);
  const html = storageDetails(tile, state, 'surface');
  assert.match(html, /Resume life support/);
  assert.match(html, /Breathing mix · Recycle only/);
  assert.match(html, /aria-pressed="true">Recycle only · On/);
  assert.match(html, /Stored mix stays here\. Accepted deliveries can finish/);
  assert.match(html, /uses power to recycle CO₂ and filter smoke/);
  assert.match(html, /Falling pressure won’t switch refills back on/);
  assert.match(html, /data-production-links/);
});

function upperScrubber() {
  const state = createGame(188), site = state.sites.wreck;
  const blank = site.tiles.find(t => !t.building && !t.machine);
  site.levels.push({ z: 1, name: 'Upper' });
  for (let y = 0; y < site.size; y++) for (let x = 0; x < site.size; x++)
    site.tiles.push({ ...structuredClone(blank), x, y, z: 1, terrain: 'floor' });
  const tile = at(site, 6, 9, 1);
  tile.building = 'scrubber';
  initializeStorage(tile);
  const html = storageDetails(tile, state, site.id);
  const tag = html.match(/<button[^>]*data-action="recycle-only"[^>]*>/)[0];
  const dataset = Object.fromEntries([...tag.matchAll(/data-(action|site|x|y|z|enabled)="([^"]+)"/g)].map(([, k, v]) => [k, v]));
  const button = { dataset }, inspector = { contains: () => true }, calls = [];
  const { setRecycleOnly } = controlBindings(() => state);
  const context = {
    $: () => inspector, deckView: { z: 1, matches: () => true }, inspectorView: {}, inspectorPress: null,
    state, at, siteId: site.id, inspectorOwner: state, inspectorScrubber: { tile, machine: tile.machine },
    selected: { site: site.id, x: tile.x, y: tile.y, z: 1 }, result: r => assert.equal(r.ok, true),
    setRecycleOnly: (owner, ...args) => { calls.push(args); return setRecycleOnly(owner, ...args); },
  };
  vm.runInNewContext(app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;')), context);
  const click = () => inspector.onclick({ target: { closest: () => button } });
  return { tile, button, click, context, calls };
}

test('the rendered upper-deck action targets the shared player binding and rejects a repeated stale click', () => {
  const { tile, button, click, calls } = upperScrubber();
  click();
  assert.equal(tile.machine.recycleOnly, true);
  assert.equal(tile.machine.enabled, true);
  click();
  assert.deepEqual(calls, [['wreck', 6, 9, true, 1]]);
  button.dataset.enabled = 'false';
  click();
  assert.equal(Object.hasOwn(tile.machine, 'recycleOnly'), false);
  assert.deepEqual(calls[1], ['wreck', 6, 9, false, 1]);
  assert.match(app, /dataset\.recycleFocus.*e\.code === 'Space'.*e\.stopPropagation/);
  assert.match(app, /dataset\.recycleFocus === recycleFocus.*focus\(\{ preventScroll: true \}\)/);
});

test('stale owner, site, coordinates, deck, disabled button and replaced machine cannot change the mode', () => {
  const { tile, button, click, context, calls } = upperScrubber();
  context.inspectorOwner = null;
  click();
  context.inspectorOwner = context.state;
  for (const [key, value] of [['site', 'surface'], ['x', '7'], ['y', '8'], ['z', '0'], ['enabled', 'invalid']]) {
    const old = button.dataset[key];
    button.dataset[key] = value;
    click();
    button.dataset[key] = old;
  }
  button.disabled = true;
  click();
  button.disabled = false;
  context.deckView.z = 0;
  click();
  context.deckView.z = 1;
  tile.machine = structuredClone(tile.machine);
  click();
  assert.equal(calls.length, 0);
  assert.equal(Object.hasOwn(tile.machine, 'recycleOnly'), false);
});
