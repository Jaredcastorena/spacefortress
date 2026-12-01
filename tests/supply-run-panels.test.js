import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { expeditionCandidates } from '../src/expedition-readiness.js';
import { freightDetails } from '../src/outpost-panels.js';
import { createSupplyRunDrafts, addSupplyRunItem, supplyRunDetails, restoreSupplyRunFocus } from '../src/supply-run-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const crew = s => expeditionCandidates(s).filter(c => c.eligible).slice(0, 2).map(c => c.id);
const selectedDraft = s => ({ site: 'wreck', crewIds: crew(s), items: { alloy: 1 }, resource: 'alloy', amount: 1 });

test('finite supply editor starts collapsed inside freight and cannot assume crew or manifest', () => {
  const s = createGame(188), before = serialize(s), draft = createSupplyRunDrafts()(s);
  const html = freightDetails(s, 'surface', { supply: draft });
  assert.match(html, /data-panel-key="freight-surface"/);
  assert.match(html, /summary data-supply-focus="freight-summary"/);
  assert.match(html, /<details data-panel-key="supply-run" data-supply-run><summary/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.match(html, /Choose an existing dock/);
  assert.match(html, /two crew · 0 selected/);
  assert.match(html, /No materials selected/);
  assert.match(html, /data-action="supply-start"[^>]*disabled/);
  assert.equal(supplyRunDetails(s, 'wreck', draft), '');
  assert.equal(serialize(s), before);
  assert.equal(Object.hasOwn(s, 'supplyRun'), false);
});

test('explicit destination, crew and manifest enable the shared supply command without state mutation', () => {
  const s = createGame(188), draft = selectedDraft(s), before = serialize(s);
  const html = supplyRunDetails(s, 'surface', draft);
  assert.match(html, /value="wreck" selected/);
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 2);
  assert.match(html, /alloy · 1/);
  assert.match(html, /data-action="supply-start" data-simulation-action="supply.start" data-supply-focus="start" >Start supply run · 1 units/);
  assert.equal(serialize(s), before);
  assert.match(supplyRunDetails(s, 'surface', { ...draft, items: { alloy: 0.001 } }), /alloy · 0\.001/);
  assert.match(app, /startSupplyRun\(state, draft\.site, \[\.\.\.draft\.crewIds\], \{ \.\.\.draft\.items \}\)/);
  assert.match(app, /cancelSupplyRun\(state\)/);
});

test('native loading status renders the owned job and cancellation preserves physical work', () => {
  const s = createGame(188), draft = selectedDraft(s);
  assert.equal(executeAction(s, 'supply.start', { site: draft.site, crewIds: draft.crewIds, items: draft.items }, 'player').ok, true);
  const id = s.supplyRun.id, job = s.supplyRun.jobId, before = serialize(s);
  const html = supplyRunDetails(s);
  assert.ok(html.includes(`data-supply-run-id="${id}"`));
  assert.match(html, /Loading at home/);
  assert.match(html, /Workers are loading the selected supplies/);
  assert.match(html, /data-simulation-action="supply.cancel"/);
  assert.doesNotMatch(html, /data-supply-form/);
  assert.equal(serialize(s), before);
  assert.match(supplyRunDetails(s, 'wreck'), /Loading at home/);
  assert.equal(executeAction(s, 'supply.cancel', {}, 'player').ok, true);
  assert.ok(s.jobs.some(j => j.id === job));
  const cancelled = supplyRunDetails(s);
  assert.match(cancelled, /Automation cancelled/);
  assert.match(cancelled, /Existing freight work and travel remain available for manual control/);
  assert.doesNotMatch(cancelled, /data-action="supply-cancel"/);
  assert.match(cancelled, /data-supply-form/);
});

test('delivered then interrupted status retains delivery proof without claiming crew returned', () => {
  const s = createGame(188);
  s.supplyRun = { id: 'supply-ui-fixture', site: 'wreck', crewIds: crew(s), items: { food: 2 }, phase: 'interrupted', createdAt: 0, updatedAt: 25, jobId: null, loadedAt: 8, deliveredAt: 20, returnedAt: null, reason: 'crew_unavailable' };
  const before = serialize(s), html = supplyRunDetails(s);
  assert.match(html, /Delivery confirmed<\/dt><dd>Tick 20/);
  assert.match(html, /Supply run interrupted: crew unavailable/);
  assert.doesNotMatch(html, /Return confirmed|Delivered · crew home/);
  assert.equal(serialize(s), before);
});

test('drafts persist on the same colony, reset on replacement and reject invalid finite manifests', () => {
  const drafts = createSupplyRunDrafts(), s = createGame(188), first = drafts(s);
  first.site = 'wreck'; first.crewIds.push('crew-1');
  assert.equal(addSupplyRunItem(first, 'alloy', '1.25'), true);
  assert.equal(addSupplyRunItem(first, 'alloy', '0.75'), true);
  assert.equal(first.items.alloy, 2);
  const before = JSON.stringify(first);
  for (const [resource, units] of [['alloy', 0], ['alloy', -1], ['alloy', Infinity], ['nope', 1], ['keepsakes', 0.5]]) assert.equal(addSupplyRunItem(first, resource, units), false);
  assert.equal(JSON.stringify(first), before);
  assert.equal(drafts(s), first);
  assert.deepEqual(drafts(createGame(188)), { site: '', crewIds: [], items: {}, resource: 'alloy', amount: 1 });
  assert.match(app, /\[data-freight-form\], \[data-supply-form\], \[data-airlock-form\]/);
});

test('focus returns to a surviving control or the panel summary after a command changes the panel', () => {
  let focused = null;
  const control = (key, disabled = false) => ({ dataset: { supplyFocus: key }, disabled, focus: () => { focused = key; } });
  const inspector = { querySelectorAll: () => [control('summary'), control('crew:one'), control('start', true)] };
  restoreSupplyRunFocus(inspector, 'crew:one'); assert.equal(focused, 'crew:one');
  restoreSupplyRunFocus(inspector, 'start'); assert.equal(focused, 'summary');
  restoreSupplyRunFocus(inspector, 'cancel'); assert.equal(focused, 'summary');
  assert.match(app, /restoreSupplyRunFocus\(\$\('inspector'\), supplyFocus\)/);
  assert.match(app, /e\.target\.dataset\.supplyFocus.*e\.code === 'Space'.*e\.stopPropagation\(\)/);
});
