import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, serialize, startSupplyRun } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { updateSupplyPolicies } from '../src/supply-policies.js';
import { createSupplyPolicyDrafts, supplyPolicyDetails, restoreSupplyPolicyFocus } from '../src/supply-policy-panels.js';

const crewIds = s => s.crew.slice(0, 2).map(c => c.id);
const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

test('wait defaults off in the folded editor and must fit strictly inside the check interval', () => {
  const s = createGame(188), drafts = createSupplyPolicyDrafts(), draft = drafts.select(s, 'wreck');
  Object.assign(draft, { crewIds: crewIds(s), targets: { alloy: 2 } });
  const render = () => supplyPolicyDetails(s, 'surface', draft);
  const save = () => render().match(/<button data-action="policy-configure"[^>]*>/)[0];
  assert.equal(Object.hasOwn(draft, 'haulWait'), false);
  assert.match(render(), /<details data-panel-key="policy-editor">/);
  assert.match(render(), /name="policy-haul-wait" data-policy-focus="haul-wait" type="number" min="0" max="86399" step="1" value="0"/);
  assert.doesNotMatch(save(), /disabled/);
  for (const wait of ['', -1, '1.5', '60', 61, 'invalid']) {
    draft.haulWait = wait;
    assert.match(save(), /disabled/);
  }
  draft.interval = '86400';
  draft.haulWait = '86399';
  assert.doesNotMatch(save(), /disabled/);
  draft.haulWait = '86400';
  assert.match(save(), /disabled/);
});

test('live schedule edits preserve focus, stale-owner guards and the optional return plan argument', () => {
  const state = createGame(188), views = createSupplyPolicyDrafts(), draft = views.select(state, 'wreck'), calls = [];
  Object.assign(draft, { crewIds: crewIds(state), targets: { alloy: 2 } });
  const context = { state, inspectorOwner: {}, supplyPolicyDrafts: views,
    configureSupplyPolicy: (...args) => { calls.push(args); return { ok: false }; }, result() {} };
  const inputStart = app.indexOf("  const policyForm = e.target.closest('[data-policy-form]');", app.indexOf("$('inspector').addEventListener('input'"));
  const clickStart = app.indexOf("  if (action.startsWith('policy-')");
  const input = runInNewContext(`e => { ${app.slice(inputStart, app.indexOf('  const supplyForm =', inputStart))} }`, context);
  const click = runInNewContext(`button => { const action = button.dataset.action; ${app.slice(clickStart, app.indexOf("  if (action.startsWith('supply-')", clickStart))} }`, context);
  const button = { dataset: { action: 'policy-configure' }, disabled: false };
  const wait = { value: '9', name: 'policy-haul-wait', dataset: { policyFocus: 'haul-wait' },
    closest: () => form, setCustomValidity(message) { this.message = message; }, focus() { this.focused = true; } };
  const form = { dataset: {}, closest: () => ({ querySelector: () => button }), elements: {
    'policy-interval': { value: '9' }, 'policy-haul-wait': wait, 'policy-enabled': { checked: true },
    'policy-resource': { value: 'alloy' }, 'policy-target': { value: '2' }, 'policy-reserve': { value: '0' }
  } };
  input({ target: wait }); click(button);
  assert.equal(draft.haulWait, undefined); assert.equal(calls.length, 0);
  context.inspectorOwner = state;
  input({ target: wait }); click(button);
  assert.ok(wait.message); assert.ok(button.disabled); assert.equal(calls.length, 0);
  form.elements['policy-interval'].value = '10';
  input({ target: wait }); click(button);
  assert.equal(wait.message, ''); assert.equal(views.current(state).haulWait, '9');
  assert.deepEqual(calls[0].slice(8), [undefined, 9]);
  restoreSupplyPolicyFocus({ querySelectorAll: () => [wait] }, 'haul-wait');
  assert.equal(wait.focused, true);
  draft.returnPlan = { targets: { alloy: 3 }, reserve: { alloy: 2 } };
  click(button);
  assert.deepEqual(structuredClone(calls[1].slice(8)), [draft.returnPlan, 9]);
  assert.notEqual(calls[1][8].targets, draft.returnPlan.targets);
  wait.value = '0'; input({ target: wait }); click(button);
  assert.equal(calls[2].length, 9); assert.equal(Object.hasOwn(draft, 'haulWait'), false);
  delete draft.returnPlan; click(button); assert.equal(calls[3].length, 8);
});

test('editing retains the wait while the absolute retry deadline appears only for a pending delivery', () => {
  const s = createGame(188), drafts = createSupplyPolicyDrafts();
  const configured = executeAction(s, 'supply.policy.configure', { site: 'wreck', crewIds: crewIds(s), targets: { alloy: 2 },
    homeReserve: { alloy: 5 }, interval: 60, enabled: true, haulWait: 5 }, 'player');
  assert.equal(configured.ok, true, configured.message);
  const draft = drafts.select(s, 'wreck');
  assert.equal(draft.haulWait, 5);
  assert.doesNotMatch(supplyPolicyDetails(s), /data-policy-haul-deadline/);
  s.tick = 9; s.crew[0].carry = { water: 1 };
  updateSupplyPolicies(s, { startSupplyRun });
  const before = serialize(s), html = supplyPolicyDetails(s, 'surface', draft);
  assert.match(html, /data-policy-haul-wait>.*5 ticks/);
  assert.match(html, /name="policy-haul-wait"[^>]*value="5"/);
  assert.match(html, /data-policy-haul-deadline="14"[^>]*>[^<]*through tick 14/);
  assert.match(html, /Next assessment<\/dt><dd>Tick 69/);
  assert.equal(serialize(s), before);
  assert.equal(drafts.reset(s).haulWait, undefined);
});
