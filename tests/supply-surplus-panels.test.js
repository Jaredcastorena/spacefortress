import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { supplyPolicyStatus } from '../src/supply-policies.js';
import { createSupplyPolicyDrafts, setSupplyPolicyReturnResource, supplyPolicyDetails, restoreSupplyPolicyFocus } from '../src/supply-policy-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const crew = s => s.crew.slice(0, 2).map(c => c.id);
const field = (html, label) => html.match(new RegExp(`<dt>${label}<\\/dt><dd>([^<]*)<\\/dd>`))?.[1];
const countText = map => Object.entries(map).filter(([,n]) => n > 0).map(([r,n]) => `${r} ${n}`).join(' · ') || 'None';
const configured = (returnPlan = { targets: { alloy: 100 }, reserve: { alloy: 2 } }) => {
  const s = createGame(188), args = { site: 'wreck', crewIds: crew(s), targets: { alloy: 4 }, homeReserve: { alloy: 5 }, interval: 60, enabled: true };
  if (returnPlan) args.returnPlan = returnPlan;
  const result = executeAction(s, 'supply.policy.configure', args, 'player');
  assert.equal(result.ok, true, result.message);
  return { s, policy: s.supplyPolicies.orders[0] };
};
const clickHandler = context => {
  const start = app.indexOf("  if (action.startsWith('policy-')"), end = app.indexOf("  if (action.startsWith('supply-')", start);
  assert.ok(start >= 0 && end > start);
  return runInNewContext(`(button => { const action = button.dataset.action; ${app.slice(start, end)} })`, context);
};

test('surplus editor starts collapsed and permits a return-only policy without mutating the colony', () => {
  const s = createGame(188), view = createSupplyPolicyDrafts(), draft = view.select(s, 'wreck');
  draft.crewIds = crew(s);
  const before = serialize(s), empty = supplyPolicyDetails(s, 'surface', draft);
  assert.equal(Object.hasOwn(draft, 'returnPlan'), false);
  assert.match(empty, /<details data-panel-key="policy-returns"><summary data-policy-focus="return-summary">Collect surplus for home · optional/);
  assert.doesNotMatch(empty, /<details[^>]*\sopen[\s>]/);
  assert.match(empty, /data-action="policy-configure"[^>]*disabled/);
  assert.equal(setSupplyPolicyReturnResource(draft, 'alloy', 20, 3), true);
  const html = supplyPolicyDetails(s, 'surface', draft);
  assert.match(html, /data-policy-form="return"/);
  assert.match(html, /alloy · home target 20 · keep destination 3/);
  assert.match(html, /data-action="policy-configure"[^>]* >Create standing order/);
  assert.match(html, /pickup-only trip with no outward cargo/);
  assert.deepEqual(draft.targets, {}); assert.deepEqual(draft.homeReserve, {});
  assert.equal(serialize(s), before);
});

test('return drafts copy both maps and reset on destination or colony replacement', () => {
  const { s, policy } = configured(), view = createSupplyPolicyDrafts(), draft = view.select(s, 'wreck'), before = serialize(s);
  assert.notEqual(draft.returnPlan, policy.returnPlan);
  assert.notEqual(draft.returnPlan.targets, policy.returnPlan.targets);
  assert.notEqual(draft.returnPlan.reserve, policy.returnPlan.reserve);
  draft.returnPlan.targets.alloy = 80; draft.returnPlan.reserve.alloy = 7;
  assert.equal(policy.returnPlan.targets.alloy, 100); assert.equal(policy.returnPlan.reserve.alloy, 2);
  assert.equal(view.current(s), draft);
  assert.equal(Object.hasOwn(view.select(s, 'comet'), 'returnPlan'), false);
  assert.equal(view.select(s, 'wreck').returnPlan.targets.alloy, 100);
  assert.equal(Object.hasOwn(view.current(createGame(188)), 'returnPlan'), false);
  assert.equal(serialize(s), before);
});

test('home target and remote reserve edits reject invalid values atomically and can clear collection', () => {
  const draft = { targets: { food: 2 }, homeReserve: { food: 5 } }, before = JSON.stringify(draft);
  for (const [resource, target, reserve] of [['food', '', 0], ['food', 2, ''], ['food', -1, 0], ['food', Infinity, 0], ['food', 2, -1], ['keepsakes', 0.5, 1], ['keepsakes', 1, 0.5], ['unknown', 1, 0]]) {
    assert.equal(setSupplyPolicyReturnResource(draft, resource, target, reserve), false);
    assert.equal(JSON.stringify(draft), before);
  }
  assert.equal(setSupplyPolicyReturnResource(draft, 'alloy', '1.25', '0.5'), true);
  assert.deepEqual(draft.returnPlan, { targets: { alloy: 1.25 }, reserve: { alloy: 0.5 } });
  assert.equal(setSupplyPolicyReturnResource(draft, 'alloy', 0, 0.5), true);
  assert.deepEqual(draft.returnPlan.targets, {});
  assert.deepEqual(draft.targets, { food: 2 }); assert.deepEqual(draft.homeReserve, { food: 5 });
});

test('configured preview distinguishes raw remote reserve, protected floor and actual home arrivals', () => {
  const { s } = configured(), before = serialize(s), status = supplyPolicyStatus(s)[0], html = supplyPolicyDetails(s);
  assert.match(html, /data-policy-return-settings/);
  assert.equal(field(html, 'Keep at destination'), 'alloy 2');
  assert.match(html, /data-policy-return-preview/);
  assert.equal(field(html, 'Protected destination minimum'), 'alloy 4');
  for (const [label, key] of [
    ['Home uncommitted stock', 'homeAvailable'], ['Stock in transit at home', 'homeStockTransit'], ['Actual inbound cargo at home', 'homeInbound'],
    ['Home stock with arrivals', 'homeEffective'], ['Remaining home deficit', 'deficit'], ['Reachable destination stock', 'remoteReachable'], ['Destination stock available to export', 'exportable'],
  ]) assert.equal(field(html, label), countText(status.preview.returns[key]), label);
  assert.equal(field(html, 'Return cargo space'), `${status.preview.returns.free} units`);
  assert.match(html, /Actual stock is checked again before return loading/);
  assert.equal(serialize(s), before);
});

test('delivery-only policy keeps absent return settings and has no phantom return preview or history', () => {
  const { s, policy } = configured(null), view = createSupplyPolicyDrafts(), draft = view.select(s, 'wreck');
  assert.equal(Object.hasOwn(draft, 'returnPlan'), false);
  policy.lastRun = { id: 'legacy-complete', phase: 'complete', at: 30, reason: null, deliveredAt: 20, returnedAt: 30 };
  const html = supplyPolicyDetails(s, 'surface', draft);
  assert.doesNotMatch(html, /data-policy-return-settings|data-policy-return-preview/);
  assert.match(html, /Last trip: complete · delivered tick 20 · home tick 30/);
  assert.doesNotMatch(html, /return cargo delivered home tick|pickup reached destination tick/);
});

test('pickup outcome reports arrival, loaded cargo and home delivery only from their separate proofs', () => {
  const { s, policy } = configured();
  policy.lastRun = { id: 'pickup-outcome', phase: 'interrupted', at: 30, reason: 'freight_short', deliveredAt: null, returnedAt: 28, returnOutcome: { pickupArrivedAt: 12, loadedAt: 18, deliveredAt: null } };
  let html = supplyPolicyDetails(s);
  assert.match(html, /pickup reached destination tick 12 · return cargo loaded tick 18 · crew home tick 28/);
  assert.doesNotMatch(html, /outward delivered tick|return cargo delivered home tick/);
  policy.lastRun.phase = 'complete'; policy.lastRun.reason = null; policy.lastRun.returnOutcome.deliveredAt = 30;
  html = supplyPolicyDetails(s);
  assert.match(html, /return cargo delivered home tick 30/);
  assert.doesNotMatch(html, /outward delivered tick/);
});

test('two-way outcome retains outward proof without inventing pickup arrival or home cargo delivery', () => {
  const { s, policy } = configured();
  policy.lastRun = { id: 'two-way-outcome', phase: 'cancelled', at: 25, reason: 'player', deliveredAt: 20, returnedAt: null, returnOutcome: { pickupArrivedAt: null, loadedAt: null, deliveredAt: null } };
  const before = serialize(s), html = supplyPolicyDetails(s);
  assert.match(html, /Last trip: cancelled · player · outward delivered tick 20/);
  assert.doesNotMatch(html, /pickup reached destination tick|return cargo loaded tick|crew home tick|return cargo delivered home tick/);
  assert.equal(serialize(s), before);
});

test('configure handler sends detached return settings only with a nonempty home target', () => {
  const s = createGame(188), views = createSupplyPolicyDrafts(), draft = views.select(s, 'wreck'), calls = [];
  draft.crewIds = crew(s); draft.targets = { alloy: 3 };
  const click = clickHandler({ state: s, inspectorOwner: s, supplyPolicyDrafts: views, configureSupplyPolicy: (...args) => { calls.push(args); return { ok: false }; }, result() {} });
  const button = { dataset: { action: 'policy-configure' }, disabled: false };
  click(button); assert.equal(calls[0].length, 8);
  setSupplyPolicyReturnResource(draft, 'alloy', 20, 2); click(button); assert.equal(calls[1].length, 9);
  assert.equal(JSON.stringify(calls[1][8]), JSON.stringify({ targets: { alloy: 20 }, reserve: { alloy: 2 } }));
  assert.notEqual(calls[1][8].targets, draft.returnPlan.targets); assert.notEqual(calls[1][8].reserve, draft.returnPlan.reserve);
  calls[1][8].targets.alloy = 0; assert.equal(draft.returnPlan.targets.alloy, 20);
  setSupplyPolicyReturnResource(draft, 'alloy', 0, 2); click(button); assert.equal(calls[2].length, 8);
});

test('policy handlers reject stale owners, changed runs and removed edited policies', () => {
  const { s, policy } = configured(), views = createSupplyPolicyDrafts(), draft = views.select(s, 'wreck'), calls = [];
  const context = { state: s, inspectorOwner: {}, supplyPolicyDrafts: views, setSupplyPolicyEnabled: () => { calls.push('enable'); return { ok: false }; }, configureSupplyPolicy: () => calls.push('configure'), result() {} };
  const button = { dataset: { action: 'policy-enable', policy: policy.id, enabled: 'false' }, disabled: false, closest: () => ({ dataset: { supplyPolicy: policy.id, policyRun: '' } }) };
  let click = clickHandler(context); click(button); assert.deepEqual(calls, []);
  context.inspectorOwner = s; policy.runId = 'new-run'; click = clickHandler(context); click(button); assert.deepEqual(calls, []);
  button.closest = () => ({ dataset: { supplyPolicy: policy.id, policyRun: 'new-run' } });
  button.disabled = true; click(button); assert.deepEqual(calls, []);
  button.disabled = false; click(button); assert.deepEqual(calls, ['enable']);
  s.supplyPolicies.orders = []; click({ dataset: { action: 'policy-configure' }, disabled: false });
  assert.equal(draft.policy, policy.id); assert.deepEqual(calls, ['enable']);
});

test('surplus input and submit use their own draft fields and restore the return editor focus', () => {
  const s = createGame(188), views = createSupplyPolicyDrafts(), draft = views.select(s, 'wreck'), focus = [];
  const form = { dataset: { policyForm: 'return' }, elements: { 'policy-return-resource': { value: 'alloy' }, 'policy-return-target': { value: '20' }, 'policy-return-reserve': { value: '3' } } };
  const context = { state: s, inspectorOwner: s, supplyPolicyDrafts: views, setSupplyPolicyReturnResource, document: { activeElement: { blur() {} } }, $: () => ({}), refresh() {}, restoreSupplyPolicyFocus: (_, key) => focus.push(key), toast: () => assert.fail('valid fields rejected') };
  const inputStart = app.indexOf("$('inspector').addEventListener('input'"), start = app.indexOf("  const policyForm = e.target.closest('[data-policy-form]');", inputStart), end = app.indexOf('  const supplyForm =', start);
  const input = runInNewContext(`(e => { ${app.slice(start, end)} })`, context);
  input({ target: { closest: () => form } }); assert.equal(draft.returnTarget, '20'); assert.equal(draft.returnReserve, '3'); assert.equal(draft.site, 'wreck');
  const submitStart = app.indexOf("$('inspector').onsubmit"), submit = app.indexOf("  const policyForm = e.target.closest('[data-policy-form]');", submitStart), submitEnd = app.indexOf('  const supplyForm =', submit);
  runInNewContext(`(e => { ${app.slice(submit, submitEnd)} })`, context)({ target: { closest: () => form }, preventDefault() {}, submitter: { disabled: false } });
  assert.deepEqual(draft.returnPlan, { targets: { alloy: 20 }, reserve: { alloy: 3 } }); assert.deepEqual(focus, ['set-return-resource']);
  assert.deepEqual(draft.targets, {}); assert.deepEqual(draft.homeReserve, {});
});

test('surplus controls retain focus and missing controls return to the standing summary', () => {
  let focused;
  const control = key => ({ dataset: { policyFocus: key }, focus: () => { focused = key; } });
  restoreSupplyPolicyFocus({ querySelectorAll: () => [control('summary'), control('set-return-resource')] }, 'set-return-resource');
  assert.equal(focused, 'set-return-resource');
  restoreSupplyPolicyFocus({ querySelectorAll: () => [control('summary')] }, 'return-preview:deleted'); assert.equal(focused, 'summary');
});
