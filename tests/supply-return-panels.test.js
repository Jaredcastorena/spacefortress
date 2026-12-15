import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, serialize } from '../src/simulation.js';
import { expeditionCandidates } from '../src/expedition-readiness.js';
import { createSupplyRunDrafts, addSupplyRunItem, addSupplyRunReturnItem, supplyRunDetails, restoreSupplyRunFocus } from '../src/supply-run-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const selected = s => expeditionCandidates(s).filter(c => c.eligible).slice(0, 2).map(c => c.id);
const run = (s, phase, overrides = {}) => ({
  id: 'supply-return-panel', site: 'wreck', crewIds: selected(s), items: { alloy: 1 }, phase,
  createdAt: 0, loadedAt: 4, deliveredAt: 12, returnedAt: null, updatedAt: 30, jobId: null, reason: null,
  returnFreight: { items: { food: 2 }, loadedAt: null, deliveredAt: null }, ...overrides,
});
const clickHandler = context => {
  const start = app.indexOf("  if (action.startsWith('supply-')");
  const end = app.indexOf("  if(action==='atlas-sector')", start);
  assert.ok(start >= 0 && end > start, 'supply click handlers remain available for the UI boundary check');
  return runInNewContext(`(button => { const action = button.dataset.action; ${app.slice(start, end)} })`, context);
};

test('optional return manifest remains collapsed, independent and outside simulation state', () => {
  const s = createGame(188), draft = createSupplyRunDrafts()(s), before = serialize(s);
  draft.site = 'wreck'; draft.crewIds = selected(s);
  assert.equal(addSupplyRunItem(draft, 'alloy', 1), true);
  assert.equal(addSupplyRunReturnItem(draft, 'food', 2), true);
  const html = supplyRunDetails(s, 'surface', draft);
  assert.match(html, /<details data-panel-key="supply-return"><summary data-supply-focus="return-summary">Return cargo · optional · 2 units/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.match(html, /data-supply-form="return"/);
  assert.match(html, /data-supply-return-manifest/);
  assert.match(html, /data-action="supply-return-draft-remove"[^>]*data-resource="food"/);
  assert.match(html, /Start supply run · 1 units out · 2 units back/);
  assert.deepEqual(draft.items, { alloy: 1 });
  assert.deepEqual(draft.returnItems, { food: 2 });
  assert.equal(serialize(s), before);
});

test('unused or emptied return draft retains delivery-only start and replacement resets it', () => {
  const drafts = createSupplyRunDrafts(), s = createGame(188), draft = drafts(s);
  assert.equal(Object.hasOwn(draft, 'returnItems'), false);
  draft.site = 'wreck'; draft.crewIds = selected(s); addSupplyRunItem(draft, 'alloy', 1);
  addSupplyRunReturnItem(draft, 'alloy', 2); delete draft.returnItems.alloy;
  const html = supplyRunDetails(s, 'surface', draft);
  assert.match(html, /No return cargo selected/);
  assert.match(html, /Start supply run · 1 units<\/button>/);
  assert.equal(drafts(s), draft);
  assert.deepEqual(drafts(createGame(188)), { site: '', crewIds: [], items: {}, resource: 'alloy', amount: 1 });
});

test('return manifest additions reject invalid values without changing either draft manifest', () => {
  const draft = { items: { alloy: 3 }, resource: 'alloy', amount: 3 };
  for (const [resource, amount] of [['food', 0], ['food', -1], ['food', Infinity], ['unknown', 1], ['keepsakes', 0.5]]) {
    const before = JSON.stringify(draft);
    assert.equal(addSupplyRunReturnItem(draft, resource, amount), false);
    assert.equal(JSON.stringify(draft), before);
  }
  assert.equal(addSupplyRunReturnItem(draft, 'alloy', '1.25'), true);
  assert.equal(addSupplyRunReturnItem(draft, 'alloy', '0.75'), true);
  assert.deepEqual(draft.returnItems, { alloy: 2 });
  assert.deepEqual(draft.items, { alloy: 3 });
  assert.equal(draft.resource, 'alloy'); assert.equal(draft.amount, 3);
});

test('return status separates destination loading, crew arrival and actual home delivery', () => {
  const s = createGame(188);
  s.supplyRun = run(s, 'loading_return');
  let before = serialize(s), html = supplyRunDetails(s);
  assert.match(html, /Loading return cargo at destination/);
  assert.match(html, /Requested return cargo<\/dt><dd>2 food/);
  assert.match(html, /Delivery confirmed<\/dt><dd>Tick 12/);
  assert.doesNotMatch(html, /Return cargo loaded<|Crew home confirmed<|Return delivery confirmed</);
  assert.equal(serialize(s), before);
  s.supplyRun = run(s, 'unloading_home', { returnedAt: 28, returnFreight: { items: { food: 2 }, loadedAt: 18, deliveredAt: null } });
  before = serialize(s); html = supplyRunDetails(s);
  assert.match(html, /Unloading return cargo at home/);
  assert.match(html, /Return cargo loaded<\/dt><dd>Tick 18/);
  assert.match(html, /Crew home confirmed<\/dt><dd>Tick 28/);
  assert.doesNotMatch(html, /Return delivery confirmed<|Delivered both ways/);
  assert.equal(serialize(s), before);
  s.supplyRun.phase = 'complete'; s.supplyRun.returnFreight.deliveredAt = 30;
  html = supplyRunDetails(s);
  assert.match(html, /Delivered both ways · crew home/);
  assert.match(html, /Return delivery confirmed<\/dt><dd>Tick 30/);
});

test('interrupted return loading retains outward proof without claiming return cargo delivery', () => {
  const s = createGame(188);
  s.supplyRun = run(s, 'interrupted', { reason: 'freight_short' });
  const html = supplyRunDetails(s);
  assert.match(html, /Requested return cargo/);
  assert.match(html, /Delivery confirmed<\/dt><dd>Tick 12/);
  assert.doesNotMatch(html, /Return delivery confirmed<|Crew home confirmed<|Delivered both ways/);
  delete s.supplyRun.returnFreight; s.supplyRun.phase = 'complete'; s.supplyRun.returnedAt = 28;
  const legacy = supplyRunDetails(s);
  assert.match(legacy, /Delivered · crew home/);
  assert.match(legacy, /Return confirmed<\/dt><dd>Tick 28/);
  assert.doesNotMatch(legacy, /Requested return cargo|Return delivery confirmed</);
});

test('supply click boundary sends a detached return manifest only when nonempty', () => {
  const state = {}, draft = { site: 'wreck', crewIds: ['crew-1', 'crew-2'], items: { alloy: 1 } }, calls = [];
  const click = clickHandler({ state, inspectorOwner: state, supplyRunDraft: () => draft, startSupplyRun: (...args) => { calls.push(args); return { ok: true }; }, result() {} });
  const button = { dataset: { action: 'supply-start' }, disabled: false };
  click(button); assert.equal(calls[0].length, 4);
  draft.returnItems = {}; click(button); assert.equal(calls[1].length, 4);
  draft.returnItems.food = 2; click(button); assert.equal(calls[2].length, 5);
  assert.equal(JSON.stringify(calls[2][4]), JSON.stringify({ food: 2 }));
  assert.notEqual(calls[2][4], draft.returnItems); assert.notEqual(calls[2][3], draft.items); assert.notEqual(calls[2][2], draft.crewIds);
  calls[2][4].food = 10; assert.equal(draft.returnItems.food, 2);
});

test('stale or disabled supply controls cannot replace drafts, start or cancel another run', () => {
  const state = { supplyRun: { id: 'current-run' } }, calls = [], draft = { returnItems: { food: 2 } };
  const context = { state, inspectorOwner: {}, supplyRunDraft: () => draft, startSupplyRun: () => calls.push('start'), cancelSupplyRun: () => calls.push('cancel'), refresh() {}, result() {} };
  let click = clickHandler(context);
  click({ dataset: { action: 'supply-return-draft-remove', resource: 'food' }, disabled: false });
  click({ dataset: { action: 'supply-start' }, disabled: false });
  assert.deepEqual(draft.returnItems, { food: 2 }); assert.deepEqual(calls, []);
  context.inspectorOwner = state; click = clickHandler(context);
  click({ dataset: { action: 'supply-start' }, disabled: true });
  click({ dataset: { action: 'supply-cancel' }, closest: () => ({ dataset: { supplyRunId: 'old-run' } }) });
  assert.deepEqual(calls, []);
  click({ dataset: { action: 'supply-cancel' }, closest: () => ({ dataset: { supplyRunId: 'current-run' } }) });
  assert.deepEqual(calls, ['cancel']);
});

test('return editor focus restores its controls and falls back after the editor closes', () => {
  let focused;
  const control = key => ({ dataset: { supplyFocus: key }, focus: () => { focused = key; } });
  const controls = [control('summary'), control('return-add'), control('return-remove:food')];
  restoreSupplyRunFocus({ querySelectorAll: () => controls }, 'return-add'); assert.equal(focused, 'return-add');
  restoreSupplyRunFocus({ querySelectorAll: () => controls }, 'return-remove:food'); assert.equal(focused, 'return-remove:food');
  restoreSupplyRunFocus({ querySelectorAll: () => [controls[0]] }, 'return-add'); assert.equal(focused, 'summary');
});
