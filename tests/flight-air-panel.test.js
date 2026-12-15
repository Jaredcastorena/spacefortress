import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { at, createGame } from '../src/simulation.js';
import { extract, syncResources } from '../src/inventory.js';
import { executeAction } from '../src/controls.js';
import { freightDetails, homeFlightAirPlan } from '../src/outpost-panels.js';
import { currentOutpost } from './helpers/current-outpost.js';

const button = (html, action) => html.match(new RegExp(`<button[^>]*data-action="${action}"[^>]*>`))?.[0];
const cargo = { air: 10, alloy: 2 };
function home(aboard = 9) {
  const s = createGame(74219, { regionSchema: 2 }), stock = at(s.sites.surface, 8, 10).stock;
  s.shuttle.supplies = extract(stock, { air: aboard });
  syncResources(s);
  return { s, stock, render: (items = cargo) => freightDetails(s, 'surface', { load: { items } }) };
}

test('the folded home manifest separates service air from cargo without committing stock', () => {
  const { s, render } = home(), before = JSON.stringify(s), html = render();
  assert.ok(JSON.stringify(s) === before);
  const load = html.split('<details data-panel-key="freight-surface-load">')[1].split('</details>')[0];
  assert.match(load, /Service aboard<\/dt><dd>9 \/ 10/);
  assert.match(load, /data-freight-flight-air-top-up>1</);
  assert.match(load, /data-freight-flight-air-cargo>10</);
  assert.match(load, /Combined pickup<\/dt><dd>11</);
  assert.match(load, /Home life support.*Partly filled suits/);
  assert.match(button(load, 'freight-load-air'), /data-site="surface" data-simulation-action="freight.load"/);
  assert.doesNotMatch(button(load, 'freight-load-air'), /disabled/);
  assert.doesNotMatch(button(load, 'freight-load'), /disabled/);
  assert.equal(html.match(/data-action="freight-load-air"/g).length, 1);
  assert.doesNotMatch(button(render({ air: 18 }), 'freight-load-air'), /disabled/);
  assert.match(button(render({ air: 19 }), 'freight-load-air'), /disabled/);
});

test('a combined shortfall blocks only the opt-in order', () => {
  const { s, stock, render } = home();
  const r = executeAction(s, 'depot.reserve', {
    site: 'surface', x: 8, y: 10, z: 0, resource: 'air', minimum: stock.air - 10
  }, 'player');
  assert.ok(r.ok, r.message);
  const html = render();
  assert.match(html, /data-freight-flight-air-shortfall>1</);
  assert.match(button(html, 'freight-load-air'), /disabled/);
  assert.doesNotMatch(button(html, 'freight-load'), /disabled/);
});

test('no opt-in order for empty, full, busy, away or remote manifests', () => {
  const { s, render } = home();
  assert.match(button(render({}), 'freight-load-air'), /disabled/);
  assert.match(button(home(10).render(), 'freight-load-air'), /disabled/);
  const job = executeAction(s, 'freight.load', { items: { alloy: 1 } }, 'player');
  assert.ok(job.ok, job.message);
  assert.match(button(render(), 'freight-load-air'), /disabled/);
  assert.doesNotMatch(render(), /data-freight-flight-air-pending/);
  const away = currentOutpost();
  for (const site of ['surface', 'wreck']) {
    const html = freightDetails(away, site, { load: { items: cargo } });
    assert.doesNotMatch(html, /data-freight-flight-air|freight-load-air/);
    assert.ok(button(html, 'freight-load'));
  }
});

test('the inspector rechecks the berth, live deficit and draft, then submits just the requested cargo with topUpAir', () => {
  const { s, render } = home(), draft = { items: { ...cargo } }, calls = [], results = [];
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const inspector = { contains: () => true }, panel = { open: true, querySelector: () => ({ focus() {} }) };
  const control = { dataset: { site: 'surface', action: 'freight-load-air',
    airPlan: homeFlightAirPlan(s, draft.items).proposal }, closest: () => panel };
  const context = {
    state: s, siteId: 'surface', selected: null, at, inspectorOwner: null, inspectorPress: null, inspectorView: {},
    $: () => inspector, deckView: { z: 0, matches: () => true }, freightDraft: () => draft, homeFlightAirPlan,
    executeAction(state, id, args, source) {
      const request = structuredClone(args);
      calls.push({ id, request, source });
      return executeAction(state, id, request, source);
    }, result: r => results.push(r)
  };
  runInNewContext(app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;')), context);
  const click = () => inspector.onclick({ target: { closest: () => control } });
  click();
  context.inspectorOwner = s;
  for (const [object, key, stale] of [[context, 'siteId', 'wreck'], [panel, 'open', false],
    [context, 'selected', { site: 'surface', x: 8, y: 10 }], [draft.items, 'alloy', 1], [s.shuttle.supplies, 'air', 8]]) {
    const old = object[key];
    object[key] = stale;
    click();
    object[key] = old;
  }
  assert.equal(calls.length, 0);
  assert.deepEqual(draft.items, cargo);
  context.selected = { site: 'surface', x: 16, y: 11, z: 0 };
  click();
  assert.ok(results.at(-1).ok, results.at(-1).message);
  assert.deepEqual(calls, [{ id: 'freight.load', request: { items: cargo, site: 'surface', topUpAir: true }, source: 'player' }]);
  assert.equal(Object.keys(draft.items).length, 0);
  assert.match(render({}), /data-freight-flight-air-pending>Flight air in progress · 1 for service/);
});
