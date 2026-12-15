import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { controlBindings } from '../src/controls.js';
import { ORE_FILTERS } from '../src/depot-ore-filters.js';
import { storageDetails } from '../src/industry-panels.js';
import { depotOreFilterDetails } from '../src/ore-panels.js';
import { at, createGame, serialize } from '../src/simulation.js';

const site = 'surface', selected = { x: 8, y: 10, z: 0 };
const owner = { site, x: '8', y: '10', z: '0' };
function fixture() {
  const state = createGame(188);
  return { state, tile: at(state.sites[site], selected.x, selected.y) };
}

test('depot offers every grade plus unrestricted deliveries in one folded read-only panel', () => {
  const { state, tile } = fixture(), before = serialize(state);
  const panel = depotOreFilterDetails(tile, site);
  assert.ok(storageDetails(tile, state, site).includes(panel));
  assert.ok(panel.startsWith('<details data-panel-key="depot-ore-filter"'));
  assert.ok(panel.includes('Ore deliveries · Any</summary>'));
  assert.ok(!panel.includes(' open'));
  assert.equal((panel.match(/aria-pressed="true"/g) || []).length, 1);
  const rules = [...panel.matchAll(/data-simulation-action="depot\.ore_filter" data-filter="([^"]*)"/g)];
  assert.deepEqual(rules.map(match => match[1]), ['', ...ORE_FILTERS]);
  assert.equal(depotOreFilterDetails({ building: 'refinery' }, site), '');
  assert.equal(serialize(state) === before, true);
});

test('mismatched stock blocks all ore, with independent guidance for ordinary resource acceptance', () => {
  const tile = { building: 'stockpile', storage: { accepted: ['ore'], oreFilter: 'starfall' },
    stock: { ore: 2, _ore: { starfall: 1, pooled: 1 } } };
  const waiting = depotOreFilterDetails(tile, site);
  assert.match(waiting, /Ore deliveries · Starfall · Waiting/);
  assert.match(waiting, /2 · Mixed · Outside filter/);
  assert.match(waiting, /All new ore deliveries wait/);
  assert.match(waiting, /cannot separate a blend/);
  tile.storage.oreFilter = 'mixed';
  tile.storage.accepted = [];
  const matched = depotOreFilterDetails(tile, site);
  assert.match(matched, /2 · Mixed · Matches filter/);
  assert.match(matched, /Ore deliveries are off/);
  assert.doesNotMatch(matched, /Waiting/);
  tile.stock = { ore: 1 };
  assert.match(depotOreFilterDetails(tile, site), /1 · Pooled · Outside filter/);
  tile.stock = {};
  assert.match(depotOreFilterDetails(tile, site), /<dt>Stored ore<\/dt><dd>Empty/);
});

test('clicks use the player binding, reject stale owners and clear with Any', () => {
  const { state, tile } = fixture(), results = [];
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const start = app.indexOf("if (action === 'depot-ore-filter')");
  const end = app.indexOf("if (action === 'depot-priority'", start);
  assert.ok(start >= 0 && end > start);
  assert.ok(app.includes('setDepotOreFilter,'));
  const click = new vm.Script(`(() => { ${app.slice(start, end)} })()`);
  const dispatch = (filter, dataset = owner) => click.runInNewContext({
    action: 'depot-ore-filter', state, inspectorOwner: state, siteId: site, selected,
    button: { dataset: { filter }, closest: selector => selector === '[data-depot-ore-filter]' ? { dataset } : null },
    setDepotOreFilter: controlBindings(() => state).setDepotOreFilter, result: r => results.push(r.ok),
  });
  dispatch('mixed', { ...owner, z: '1' });
  dispatch('mixed', { ...owner, site: 'other' });
  assert.equal(results.length, 0);
  dispatch('miststone');
  assert.equal(tile.storage.oreFilter, 'miststone');
  assert.match(depotOreFilterDetails(tile, site), /aria-pressed="true">Miststone/);
  dispatch('');
  assert.equal(Object.hasOwn(tile.storage, 'oreFilter'), false);
  assert.deepEqual(results, [true, true]);
});
