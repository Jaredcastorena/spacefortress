import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { freightDetails } from '../src/outpost-panels.js';
import { flightSuitStatus } from '../src/freight.js';
import { flightSuitPanel, updateFlightSuitPanel, flightSuitOrder, flightSuitSnapshotDetails } from '../src/flight-suit-panels.js';
import { currentOutpost } from './helpers/current-outpost.js';

const game = () => createGame(74219, { regionSchema: 2 });
const items = { air: 10, alloy: 2 };
const suitPlan = { crewIds: ['crew-0', 'crew-6'], exposureTicks: 120, homeAirMinimum: 25.5 };
const values = { first: 'crew-0', second: 'crew-6', exposure: '120', minimum: '25.5' };
const disabled = /data-action="freight-load-suits"[^>]*disabled/;

test('suit planning starts folded, unselected and exclusive to the home loading manifest', () => {
  const s = game(), away = currentOutpost();
  const render = (state, site) => freightDetails(state, site, { load: { items } });
  const html = render(s, 'surface');
  assert.match(html, /<details data-flight-suit data-panel-key="freight-surface-suits">/);
  assert.match(html, /Choose launch crew separately/);
  assert.match(html, /minimum checks reachable home air when ordering/);
  assert.match(html, disabled);
  assert.equal(html.match(/data-action="freight-load-suits"/g).length, 1);
  for (const action of ['freight-load', 'freight-load-air'])
    assert.doesNotMatch(html, new RegExp(`data-action="${action}"[^>]*disabled`));
  for (const site of ['surface', 'wreck']) assert.doesNotMatch(render(away, site), /data-flight-suit\b/);
});

test('the preview quotes both suits, target, home remainder and minimum shortfall without reserving supplies', () => {
  const s = game(), draft = { items, flightSuits: { ...values } };
  s.crew[0].name = '<Pilot>';
  const before = JSON.stringify(s), status = flightSuitStatus(s, items, suitPlan), html = flightSuitPanel(s, draft);
  assert.ok(status.ok, status.message);
  assert.ok(JSON.stringify(s) === before);
  assert.match(html, /&lt;Pilot&gt;/);
  assert.doesNotMatch(html, disabled);
  assert.equal(html.match(/data-suit-oxygen=/g).length, 2);
  assert.ok(html.includes(`data-suit-target>${status.currentTarget} → ${status.target}<`));
  assert.ok(html.includes(`data-suit-home-after>${status.homeAirAfter}<`));
  draft.flightSuits.minimum = '1000';
  const short = flightSuitPanel(s, draft);
  assert.match(short, disabled);
  assert.ok(short.includes(`data-suit-shortfall>${1000 - status.homeAirAfter}<`));
  draft.flightSuits = { ...values, second: '', exposure: '600', minimum: '0' };
  assert.doesNotMatch(flightSuitPanel(s, draft), disabled);
  assert.match(flightSuitPanel(s, { ...draft, items: {} }), disabled);
});

test('blank, duplicated, absent or dead crew and invalid limits cannot order a shipment', () => {
  const s = game();
  for (const changes of [{ first: '' }, { second: 'crew-0' }, { second: 'missing' }, { exposure: '' },
    { exposure: '-1' }, { exposure: '0.5' }, { exposure: '601' }, { minimum: '' }, { minimum: '-1' },
    { minimum: '1001' }, { minimum: 'NaN' }]) {
    assert.match(flightSuitPanel(s, { items, flightSuits: { ...values, ...changes } }), disabled);
  }
  s.crew[0].health = 0;
  const html = flightSuitPanel(s, { items, flightSuits: values });
  assert.match(html, disabled);
  assert.doesNotMatch(html, /option value="crew-0"/);
});

test('the inspector guards edits, oxygen and berth, then sends the shared order and displays its original snapshot', () => {
  const state = game(), draft = { items: { ...items } }, preview = {}, fields = { ...values };
  const panel = { open: true, querySelector(selector) {
    if (selector === 'summary') return { focus() {} };
    if (selector === '[data-flight-suit-preview]') return preview;
    return { value: fields[selector.match(/flight-suit-(\w+)/)[1]] };
  } };
  updateFlightSuitPanel(state, draft, panel);
  const proposal = preview.innerHTML.match(/data-suit-proposal="([^"]+)"/)[1].replaceAll('&quot;', '"');
  const button = { dataset: { action: 'freight-load-suits', site: 'surface', suitProposal: proposal }, closest: () => panel };
  const inspector = { contains: () => true }, calls = [], results = [];
  const context = { state, siteId: 'surface', selected: null, at, inspectorOwner: null, inspectorView: {}, inspectorPress: null,
    deckView: { z: 0, matches: () => true }, $: () => inspector, freightDraft: () => draft, flightSuitOrder,
    executeAction(s, id, args, source) { calls.push({ id, args, source }); return executeAction(s, id, args, source); },
    result: r => results.push(r) };
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  runInNewContext(app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;')), context);
  const click = () => inspector.onclick({ target: { closest: () => button } });
  click();
  context.inspectorOwner = state;
  for (const [object, key, stale] of [[context, 'siteId', 'wreck'], [panel, 'open', false], [fields, 'exposure', '121'],
    [draft.items, 'alloy', 1], [state.crew[0], 'oxygen', 15], [state.crew[6], 'site', 'wreck'],
    [draft.flightSuits, 'second', 'crew-1'], [button.dataset, 'suitProposal', 'old']]) {
    const old = object[key];
    object[key] = stale;
    click();
    object[key] = old;
  }
  assert.equal(calls.length, 0);
  assert.deepEqual(draft.items, items);
  click();
  assert.ok(results.at(-1).ok, results.at(-1).message);
  assert.deepEqual(calls, [{ id: 'freight.load', args: { site: 'surface', items, topUpAir: true, suitPlan }, source: 'player' }]);
  assert.equal(Object.keys(draft.items).length, 0);
  const job = state.jobs.find(j => j.flightSuitPlan), snapshot = flightSuitSnapshotDetails(state, job);
  assert.match(snapshot, /data-flight-suit-snapshot/);
  assert.match(snapshot, /120 ticks per person · 25.5 minimum home air/);
  state.crew[0].oxygen = 7;
  assert.equal(flightSuitSnapshotDetails(state, job), snapshot);
  assert.ok(freightDetails(state, 'surface').includes(snapshot));
});
