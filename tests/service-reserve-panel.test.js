import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { executeAction, controlBindings } from '../src/controls.js';
import { extract, syncResources } from '../src/inventory.js';
import { createSupplyPolicyDrafts, supplyPolicyDetails, restoreSupplyPolicyFocus } from '../src/supply-policy-panels.js';

const settings = {
  site: 'wreck', crewIds: ['crew-2', 'crew-4'], targets: { alloy: 1 },
  homeReserve: { air: 155, water: 4 }, interval: 60, enabled: true
};
function configured(options) {
  const state = createGame(74219);
  const r = executeAction(state, 'supply.policy.configure', { ...settings, ...options }, 'player');
  assert.ok(r.ok, r.message);
  return state;
}

test('the folded editor defaults to cargo only, independently of workshop replenishment', () => {
  const state = configured({ maintainReserve: true }), drafts = createSupplyPolicyDrafts();
  const draft = drafts.select(state, 'wreck'), html = supplyPolicyDetails(state, 'surface', draft);
  assert.doesNotMatch(html, /<details[^>]* open|data-policy-service-reserve/);
  assert.match(html, /name="policy-protect-service-reserve" data-policy-focus="protect-service-reserve" type="checkbox"\s*>Protect home reserves from flight costs/);
  assert.match(html, /limits cargo only/);
  assert.match(html, /Keep at home applies to<\/dt><dd>Cargo only/);
  assert.match(html, /name="policy-maintain-reserve"[^>]*checked/);
  assert.equal(Object.hasOwn(draft, 'protectServiceReserve'), false);
});

test('the saved next-load preview reports flight shortages without matching cargo and ignores draft edits', () => {
  const state = configured({ protectServiceReserve: true, homeReserve: { ...settings.homeReserve, food: 5 } });
  const drafts = createSupplyPolicyDrafts(), draft = drafts.select(state, 'wreck');
  assert.equal(draft.protectServiceReserve, true);
  assert.match(supplyPolicyDetails(state, 'surface', draft), /name="policy-protect-service-reserve"[^>]*checked/);
  delete draft.protectServiceReserve;
  draft.homeReserve.air = 1;
  const before = JSON.stringify(state), html = supplyPolicyDetails(state, 'surface', draft);
  assert.ok(JSON.stringify(state) === before);
  assert.doesNotMatch(html, /name="policy-protect-service-reserve"[^>]*checked/);
  assert.match(html, /Keep at home applies to<\/dt><dd>Cargo and flight costs/);
  const preview = html.match(/<details data-panel-key="policy-preview-[^"]+">[\s\S]*?<\/details>/)[0];
  assert.match(preview, /data-policy-service-reserve/);
  assert.match(preview, /data-service-reserve-resource="air"><strong>air · 5 short/);
  assert.match(preview, /Keep 155 \+ flight 10 = 165 needed · 160 reachable/);
  assert.match(preview, /data-service-reserve-resource="food"><strong>food · Covered/);
  assert.doesNotMatch(preview, /data-service-reserve-resource="water"/);
  assert.equal(drafts.select(state, 'wreck').protectServiceReserve, true);
  assert.equal(drafts.select(state, 'comet').protectServiceReserve, undefined);
  assert.equal(drafts.reset(state).protectServiceReserve, undefined);
});

test('prepaid air leaves no flight cost to protect against an unrelated water reserve', () => {
  const state = configured({ protectServiceReserve: true });
  state.shuttle.supplies = extract(at(state.sites.surface, 8, 10).stock, { air: 10 });
  syncResources(state);
  const html = supplyPolicyDetails(state, 'wreck');
  assert.match(html, /No remaining flight cost overlaps a home reserve/);
  assert.doesNotMatch(html, /data-service-reserve-resource=/);
});

test('the editor passes a sparse trailing option, preserves earlier choices and clears protection on edit', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const state = createGame(74219), drafts = createSupplyPolicyDrafts(), calls = [];
  Object.assign(drafts.select(state, 'wreck'), structuredClone(settings));
  const bindings = controlBindings(() => state);
  const context = { state, inspectorOwner: state, supplyPolicyDrafts: drafts,
    configureSupplyPolicy(owner, ...args) {
      const values = structuredClone(args);
      calls.push(values.slice(7));
      return bindings.configureSupplyPolicy(owner, ...values);
    }, result: r => assert.ok(r.ok, r.message) };
  const start = app.indexOf("  const policyForm = e.target.closest('[data-policy-form]');", app.indexOf("$('inspector').addEventListener('input'"));
  const clickStart = app.indexOf("  if (action.startsWith('policy-')");
  const input = runInNewContext('e => {' + app.slice(start, app.indexOf('  const supplyForm =', start)) + '}', context);
  const click = runInNewContext("button => { const action = 'policy-configure';" +
    app.slice(clickStart, app.indexOf("  if (action.startsWith('supply-')", clickStart)) + '}', context);
  const button = { disabled: false }, build = { value: '0' }, maintain = { checked: false };
  const checkbox = { name: 'policy-protect-service-reserve', checked: true, closest: () => form,
    dataset: { policyFocus: 'protect-service-reserve' }, focus() { this.focused = true; } };
  const form = { dataset: {}, closest: () => ({ querySelector: () => button }), elements: {
    'policy-interval': { value: '60' }, 'policy-enabled': { checked: true },
    'policy-haul-wait': { value: '0', setCustomValidity() {} }, 'policy-build-wait': build,
    'policy-maintain-reserve': maintain, 'policy-protect-service-reserve': checkbox,
    'policy-resource': { value: 'alloy' }, 'policy-target': { value: '1' }, 'policy-reserve': { value: '0' }
  } };
  const submit = () => { input({ target: checkbox }); click(button); return calls.pop(); };
  assert.deepEqual(submit(), [undefined, undefined, undefined, undefined, undefined, true]);
  assert.equal(state.supplyPolicies.orders[0].protectServiceReserve, true);
  maintain.checked = true;
  build.value = '12';
  assert.deepEqual(submit(), [undefined, undefined, undefined, true, 12, true]);
  checkbox.checked = false;
  assert.deepEqual(submit(), [undefined, undefined, undefined, true, 12]);
  assert.equal(Object.hasOwn(state.supplyPolicies.orders[0], 'protectServiceReserve'), false);
  assert.equal(Object.hasOwn(drafts.current(state), 'protectServiceReserve'), false);
  maintain.checked = false;
  build.value = '0';
  assert.deepEqual(submit(), []);
  restoreSupplyPolicyFocus({ querySelectorAll: () => [checkbox] }, 'protect-service-reserve');
  assert.equal(checkbox.focused, true);
});
