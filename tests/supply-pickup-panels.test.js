import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, serialize } from '../src/simulation.js';
import { createSupplyRunDrafts, addSupplyRunReturnItem, supplyRunDetails } from '../src/supply-run-panels.js';

const draftFor = s => Object.assign(createSupplyRunDrafts()(s), { site: 'wreck', crewIds: ['crew-2', 'crew-4'] });
const startButton = html => html.match(/<button data-action="supply-start"[^>]*>[^<]*<\/button>/)[0];

test('pickup-only editor enables an empty outward manifest only with return cargo and stays collapsed', () => {
  const s = createGame(74219), draft = draftFor(s), before = serialize(s);
  assert.match(startButton(supplyRunDetails(s, 'surface', draft)), /disabled/);
  assert.equal(addSupplyRunReturnItem(draft, 'alloy', 1), true);
  const html = supplyRunDetails(s, 'surface', draft);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.doesNotMatch(startButton(html), /disabled/);
  assert.match(startButton(html), /Start pickup trip · 1 units home/);
  assert.match(html, /without an outward delivery/);
  assert.deepEqual(draft.items, {}); assert.equal(serialize(s), before);
});

test('existing start handler forwards detached empty outward and positive return manifests', () => {
  const s = createGame(74219), draft = draftFor(s); addSupplyRunReturnItem(draft, 'alloy', 1);
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const start = app.indexOf("  if (action.startsWith('supply-')"), end = app.indexOf("  if(action==='atlas-sector')", start);
  assert.ok(start >= 0 && end > start);
  const calls = [], context = { state: s, inspectorOwner: s, supplyRunDraft: () => draft,
    startSupplyRun: (...args) => { calls.push(args); return { ok: true }; }, result: () => {} };
  const click = runInNewContext(`(button => { const action = button.dataset.action; ${app.slice(start, end)} })`, context);
  click({ dataset: { action: 'supply-start' }, disabled: false });
  assert.equal(calls.length, 1); assert.equal(calls[0][0], s);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].slice(1))), ['wreck', ['crew-2', 'crew-4'], {}, { alloy: 1 }]);
  draft.returnItems.alloy = 2; assert.equal(calls[0][4].alloy, 1);
  context.inspectorOwner = {}; click({ dataset: { action: 'supply-start' }, disabled: false });
  assert.equal(calls.length, 1);
});

test('pickup report distinguishes arrival and home delivery without reporting an outward delivery', () => {
  const s = createGame(74219);
  s.supplyRun = { id: 'supply-panel', site: 'wreck', crewIds: ['crew-2', 'crew-4'], items: {}, phase: 'loading_return',
    createdAt: 0, updatedAt: 12, jobId: null, loadedAt: null, deliveredAt: null, returnedAt: null, reason: null,
    pickupTrip: { arrivedAt: 12 }, returnFreight: { items: { alloy: 1 }, loadedAt: null, deliveredAt: null } };
  let html = supplyRunDetails(s);
  assert.match(html, /Collect remote goods · no outward cargo/);
  assert.match(html, /Pickup arrival confirmed<\/dt><dd>Tick 12/);
  assert.doesNotMatch(html, /Requested delivery|<dt>Delivery confirmed|Delivered both ways|Return delivery confirmed/);
  Object.assign(s.supplyRun, { phase: 'complete', returnedAt: 20 });
  Object.assign(s.supplyRun.returnFreight, { loadedAt: 15, deliveredAt: 24 });
  html = supplyRunDetails(s); assert.match(html, /Collected · cargo home/);
  assert.match(html, /Return delivery confirmed<\/dt><dd>Tick 24/);
});
