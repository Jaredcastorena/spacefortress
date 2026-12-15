import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { crewBufferPanel, crewBufferOrder } from '../src/crew-buffer-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const dock = { site: 'wreck', x: 4, y: 11, z: 0 };
const depot = { site: 'surface', x: 8, y: 10, z: 0 };

function fixture(target) {
  const state = createGame(74219), site = state.sites[target.site], tile = at(site, target.x, target.y, target.z);
  const owner = { site, tile, storage: tile.storage };
  const render = () => crewBufferPanel(state, target.site, tile);
  return { state, site, tile, owner, render };
}

test('a dock has a folded buffer before visitors and before its first cargo', () => {
  const { state, site, render } = fixture(dock), before = JSON.stringify(state), html = render();
  assert.ok(JSON.stringify(state) === before);
  assert.match(html, /<details data-crew-buffer data-panel-key="crew-buffer:wreck:4:11:0:imports">/);
  assert.match(html, /Crew supply buffer · Off/);
  assert.match(html, /this dock’s imports/);
  assert.match(html, /data-crew-buffer-form="imports" data-simulation-action="supply\.crew_buffer"/);
  assert.match(html, /min="1" max="64" step="1" required/);
  assert.match(html, /data-crew-buffer-focus="clear" formnovalidate disabled/);
  assert.equal(html.match(/0 \/ 0 \/ 0<\/dd>/g)?.length, 3);
  assert.doesNotMatch(html, /\bid=|<details[^>]*\bopen\b/);
  assert.equal(crewBufferPanel(state, dock.site, at(site, 5, 11)), '');
});

test('a depot reports its own targets, available supplies and surplus after locked minimums', () => {
  const { state, tile, render } = fixture(depot);
  tile.stock.water = 6.25;
  const minimum = executeAction(state, 'depot.reserve', { ...depot, resource: 'water', minimum: 1 }, 'player');
  assert.ok(minimum.ok, minimum.message);
  tile.crewBuffer = 2;
  const html = render();
  assert.match(html, /Crew supply buffer · 2 crew/);
  assert.match(html, /this depot’s stock/);
  assert.match(html, /Target \/ Available \/ Haulable/);
  assert.match(html, /data-buffer-resource="food">4 \//);
  assert.match(html, /data-buffer-resource="water">2 \/ 5\.25 \/ 3\.25<\/dd>/);
  assert.match(html, /data-buffer-resource="air">10 \//);
  assert.match(html, /data-crew-buffer-focus="count" value="2"/);
  assert.match(html, /data-crew-buffer-focus="clear" formnovalidate>/);
  assert.match(html, /priority tank fills/);
  assert.match(html, /safe drinking water or settlement readiness/);
});

function inspectorForm(target) {
  const f = fixture(target), selected = { ...target }, calls = [], inspector = { contains: () => true };
  const panel = { open: true, querySelector: () => ({ focus() {} }) }, field = { valueAsNumber: 2 };
  const data = { site: selected.site, x: String(selected.x), y: String(selected.y), z: String(selected.z),
    crewBufferForm: f.tile.building === 'stockpile' ? 'stock' : 'imports', count: '0' };
  const form = { dataset: data, elements: { 'buffer-count': field }, closest: selector => selector === '[data-crew-buffer]' ? panel : null };
  const context = { state: f.state, selected, siteId: selected.site, inspectorBuffer: f.owner,
    inspectorView: {}, deckView: { z: selected.z, matches: () => true }, inspectorOwner: f.state,
    inspectorPress: null, $: () => inspector, crewBufferOrder, toast() {}, refresh() {},
    executeAction(s, id, args, source) {
      calls.push({ id, args, source });
      return executeAction(s, id, args, source);
    }, result: r => assert.ok(r.ok, r.message) };
  runInNewContext(app.slice(app.indexOf("$('inspector').onsubmit ="), app.indexOf("$('inspector').onclick =")), context);
  const submit = (focus = 'set') => inspector.onsubmit({ target: form, preventDefault() {}, submitter: { dataset: { crewBufferFocus: focus } } });
  return { ...f, submit, context, panel, field, data, calls, selected };
}

test('the inspector sets and clears an empty dock through shared player commands with an explicit deck', () => {
  const { tile, submit, field, data, calls } = inspectorForm(dock);
  field.valueAsNumber = 64;
  submit();
  assert.equal(tile.crewBuffer, 64);
  submit('clear');
  assert.equal(calls.length, 1, 'stale displayed count must not overwrite a newer order');
  data.count = '64';
  field.valueAsNumber = NaN;
  submit('clear');
  assert.equal(Object.hasOwn(tile, 'crewBuffer'), false);
  assert.deepEqual(calls, [64, 0].map(count => ({ id: 'supply.crew_buffer', args: { ...dock, count }, source: 'player' })));
});

test('closed, stale and invalid buffer controls never reach dispatch', () => {
  const { tile, submit, field, context, panel, data, calls, selected } = inspectorForm(depot);
  for (const [object, key, invalid] of [[context, 'inspectorOwner', null], [context.deckView, 'z', 1],
    [selected, 'site', 'wreck'], [selected, 'x', 9], [data, 'y', '11'], [data, 'z', '1'],
    [data, 'crewBufferForm', 'imports'], [panel, 'open', false], [tile, 'storage', { ...tile.storage }],
    [context.inspectorBuffer, 'tile', { ...tile }]]) {
    const old = object[key];
    object[key] = invalid;
    submit();
    object[key] = old;
  }
  for (const value of [NaN, 0, -1, 1.5, 65]) { field.valueAsNumber = value; submit(); }
  assert.equal(calls.length, 0);
  field.valueAsNumber = 1;
  submit();
  assert.equal(tile.crewBuffer, 1);
});
