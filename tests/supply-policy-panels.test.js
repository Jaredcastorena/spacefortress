import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, serialize, startSupplyRun } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { updateSupplyPolicies } from '../src/supply-policies.js';
import { freightDetails } from '../src/outpost-panels.js';
import { createSupplyPolicyDrafts, setSupplyPolicyResource, supplyPolicyDetails, restoreSupplyPolicyFocus } from '../src/supply-policy-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const args = s => ({ site: 'wreck', crewIds: s.crew.slice(0, 2).map(c => c.id), targets: { alloy: 2 }, homeReserve: { alloy: 5 }, interval: 60, enabled: true });
const configured = () => { const s = createGame(188); assert.equal(executeAction(s, 'supply.policy.configure', args(s), 'player').ok, true); return s; };

test('standing editor is collapsed within freight and preview never initializes or mutates a policy', () => {
  const s = createGame(188), before = serialize(s), draft = createSupplyPolicyDrafts().current(s);
  const html = freightDetails(s, 'surface', { policy: draft });
  assert.match(html, /<details data-panel-key="supply-policies" data-supply-policies><summary/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.match(html, /No standing supply orders/);
  assert.match(html, /No targets selected/);
  assert.match(html, /two crew · 0 selected/);
  assert.match(html, /data-action="policy-configure"[^>]*disabled/);
  assert.equal(Object.hasOwn(s, 'supplyPolicies'), false);
  assert.equal(serialize(s), before);
});

test('configured status shows explicit targets, reserves and derived next load without changing state', () => {
  const s = configured(), before = serialize(s), policy = s.supplyPolicies.orders[0];
  const draft = createSupplyPolicyDrafts().select(s, 'wreck'), html = supplyPolicyDetails(s, 'surface', draft);
  assert.ok(html.includes(`data-supply-policy="${policy.id}"`));
  assert.match(html, /Local stock targets<\/dt><dd>alloy 2/);
  assert.match(html, /Keep at home<\/dt><dd>alloy 5/);
  assert.match(html, /Check interval<\/dt><dd>60 ticks/);
  assert.match(html, /Current stock & next load/);
  assert.match(html, /Next finite load/);
  assert.match(html, /Save future settings/);
  assert.doesNotMatch(html, /data-policy-current-trip/);
  assert.equal(serialize(s), before);
  assert.match(supplyPolicyDetails(s, 'wreck'), /Standing supply orders · 1/);
  assert.equal(supplyPolicyDetails(s, 'universe'), '');
});

test('pause, edit and remove keep an existing native trip and its freight job intact', () => {
  const s = configured(), policy = s.supplyPolicies.orders[0];
  updateSupplyPolicies(s, { startSupplyRun });
  assert.ok(policy.runId);
  const run = JSON.stringify(s.supplyRun), job = s.supplyRun.jobId;
  assert.match(supplyPolicyDetails(s), /Pausing, editing or removing this policy leaves that trip running/);
  assert.equal(executeAction(s, 'supply.policy.enable', { policy: policy.id, enabled: false }, 'player').ok, true);
  assert.match(supplyPolicyDetails(s), /Future trips are paused/);
  assert.equal(executeAction(s, 'supply.policy.configure', { ...args(s), targets: { food: 3 }, homeReserve: { food: 6 }, interval: 120, enabled: false }, 'player').ok, true);
  assert.equal(JSON.stringify(s.supplyRun), run);
  assert.match(supplyPolicyDetails(s), /food 3/);
  assert.match(supplyPolicyDetails(s), /Current trips keep their original crew and cargo/);
  assert.equal(executeAction(s, 'supply.policy.remove', { policy: policy.id }, 'player').ok, true);
  assert.equal(JSON.stringify(s.supplyRun), run);
  assert.ok(s.jobs.some(j => j.id === job));
  assert.match(supplyPolicyDetails(s), /No standing supply orders/);
});

test('cancelled owned trip appears paused with its actual outcome and no invented delivery', () => {
  const s = configured(); updateSupplyPolicies(s, { startSupplyRun });
  assert.equal(executeAction(s, 'supply.cancel', {}, 'player').ok, true);
  assert.equal(s.supplyPolicies.orders[0].enabled, false);
  const html = supplyPolicyDetails(s);
  assert.match(html, /Last trip: cancelled · player/);
  assert.match(html, /Enable future trips/);
  assert.doesNotMatch(html, /delivered tick|home tick|data-policy-current-trip/);
});

test('draft edits are detached, finite, explicit and reset on colony replacement', () => {
  const s = configured(), view = createSupplyPolicyDrafts(), draft = view.select(s, 'wreck'), before = serialize(s);
  assert.equal(setSupplyPolicyResource(draft, 'alloy', '0.001', '0'), true);
  assert.equal(draft.targets.alloy, 0.001); assert.equal('alloy' in draft.homeReserve, false);
  assert.equal(setSupplyPolicyResource(draft, 'food', '0', '5'), true);
  assert.equal('food' in draft.targets, false); assert.equal(draft.homeReserve.food, 5);
  const unchanged = JSON.stringify(draft);
  for (const [resource, target, reserve] of [['food', '', 0], ['food', 1, ''], ['food', -1, 0], ['food', 1, Infinity], ['keepsakes', 0.5, 0], ['nope', 1, 0]]) assert.equal(setSupplyPolicyResource(draft, resource, target, reserve), false);
  assert.equal(JSON.stringify(draft), unchanged);
  assert.equal(serialize(s), before);
  assert.equal(view.current(s), draft);
  const replaced = view.current(createGame(188));
  assert.equal(replaced.site, ''); assert.deepEqual(replaced.targets, {}); assert.deepEqual(replaced.crewIds, []);
});

test('policy focus survives rerenders and removed controls return to the standing summary', () => {
  let focused;
  const element = key => ({ dataset: { policyFocus: key }, focus: () => { focused = key; } });
  const inspector = { querySelectorAll: () => [element('summary'), element('enable:supply-policy-1')] };
  restoreSupplyPolicyFocus(inspector, 'enable:supply-policy-1'); assert.equal(focused, 'enable:supply-policy-1');
  restoreSupplyPolicyFocus(inspector, 'remove:supply-policy-1'); assert.equal(focused, 'summary');
  assert.match(app, /configureSupplyPolicy\(state, draft\.site, \[\.\.\.draft\.crewIds\], \{ \.\.\.draft\.targets \}, \{ \.\.\.draft\.homeReserve \}, Number\(draft\.interval\), draft\.enabled, draft\.includeConstruction===true\)/);
  assert.match(app, /restoreSupplyPolicyFocus\(\$\('inspector'\), policyFocus\)/);
  assert.match(app, /e\.target\.dataset\.policyFocus.*e\.code === 'Space'.*e\.stopPropagation\(\)/);
  assert.match(app, /\[data-policy-form\]/);
});
