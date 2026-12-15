import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { createSupplyPolicyDrafts, restoreSupplyPolicyFocus, supplyPolicyDetails } from '../src/supply-policy-panels.js';
import { canStartSupplyRun, createSupplyRunDrafts, restoreSupplyRunFocus, supplyRunDetails, validBuildWait } from '../src/supply-run-panels.js';

const crewIds = ['crew-2', 'crew-4'];
const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

test('construction stops default off in both folded editors and preserve a saved destination setting', () => {
  const state = createGame(74219), drafts = createSupplyPolicyDrafts();
  const direct = supplyRunDetails(state);
  assert.match(direct, /<details data-panel-key="supply-run" data-supply-run>/);
  assert.match(direct, /name="supply-build-wait" data-supply-focus="build-wait" type="number" min="0" max="240" step="1" value="0"/);
  const render = () => supplyPolicyDetails(state, 'surface', drafts.select(state, 'wreck'));
  assert.match(render(), /<details data-panel-key="policy-editor">/);
  assert.match(render(), /name="policy-build-wait" data-policy-focus="build-wait" type="number" min="0" max="240" step="1" value="0"/);
  const result = executeAction(state, 'supply.policy.configure', {
    site: 'wreck', crewIds, targets: { alloy: 1 }, homeReserve: {}, interval: 60, enabled: true, buildWait: 240
  }, 'player');
  assert.ok(result.ok, result.message);
  const saved = render();
  assert.match(saved, /name="policy-build-wait"[^>]*value="240"/);
  assert.match(saved, /data-policy-build-wait>.*<dd>Up to 240 ticks<\/dd>/);
  assert.equal(drafts.select(state, '').buildWait, undefined);
});

function editor(standing) {
  const state = createGame(74219), supplyPolicyDrafts = createSupplyPolicyDrafts(), supplyRunDraft = createSupplyRunDrafts();
  const draft = standing ? supplyPolicyDrafts.select(state, 'wreck') : supplyRunDraft(state);
  Object.assign(draft, { site: 'wreck', crewIds }, standing ? { targets: { alloy: 1 } } : { items: { alloy: 1 } });
  const calls = [], button = { disabled: false }, field = { value: '0', closest: () => form,
    dataset: { [standing ? 'policyFocus' : 'supplyFocus']: 'build-wait' }, focus() { this.focused = true; } };
  const form = { dataset: {}, closest: () => ({ querySelector: () => button }), elements: standing ? {
    'policy-resource': { value: 'alloy' }, 'policy-target': { value: '1' }, 'policy-reserve': { value: '0' },
    'policy-interval': { value: '60' }, 'policy-enabled': { checked: true },
    'policy-haul-wait': { value: '0', setCustomValidity() {} }, 'policy-build-wait': field
  } : {
    'supply-site': { value: 'wreck' }, 'supply-resource': { value: 'alloy' }, 'supply-amount': { value: '1' },
    'supply-build-wait': field
  } };
  const context = { state, inspectorOwner: state, supplyRunDraft, supplyPolicyDrafts, canStartSupplyRun, validBuildWait,
    action: standing ? 'policy-configure' : 'supply-start', result() {},
    configureSupplyPolicy: (...args) => calls.push(args.slice(8)), startSupplyRun: (...args) => calls.push(args.slice(4)) };
  const start = app.indexOf(standing ? '  const policyForm =' : '  const supplyForm =', app.indexOf("$('inspector').addEventListener('input'"));
  const end = app.indexOf(standing ? '  const supplyForm =' : "  if (e.target.closest('[data-suit-release-form]'))", start);
  const clickStart = app.indexOf(standing ? "  if (action.startsWith('policy-')" : "  if (action.startsWith('supply-')");
  const clickEnd = app.indexOf(standing ? "  if (action.startsWith('supply-')" : "  if(action==='atlas-sector')", clickStart);
  const input = runInNewContext('e => {' + app.slice(start, end) + '}', context);
  const click = runInNewContext('button => {' + app.slice(clickStart, clickEnd) + '}', context);
  const restore = standing ? restoreSupplyPolicyFocus : restoreSupplyRunFocus;
  restore({ querySelectorAll: () => [field] }, 'build-wait');
  assert.equal(field.focused, true);
  return { draft, submit(value, disabled = false) {
    field.value = value;
    input({ target: field });
    assert.equal(button.disabled, disabled);
    click(button);
    return structuredClone(calls.pop());
  } };
}

test('a direct stop validates ticks and keeps the optional return reserve slot empty', () => {
  const { draft, submit } = editor(false);
  for (const invalid of ['', '-1', '0.5', '241']) assert.equal(submit(invalid, true), undefined);
  assert.deepEqual(submit('1'), [undefined, undefined, 1]);
  draft.returnItems = { food: 1 };
  assert.deepEqual(submit('240'), [{ food: 1 }, undefined, 240]);
  assert.deepEqual(submit('0'), [{ food: 1 }]);
});

test('a standing stop can outlast the check interval and omits trailing defaults', () => {
  const { submit } = editor(true);
  for (const invalid of ['', '-1', '1.5', '241']) assert.equal(submit(invalid, true), undefined);
  assert.deepEqual(submit('240'), [undefined, undefined, undefined, undefined, 240]);
  assert.deepEqual(submit('0'), []);
});

test('a live stop shows the destination work and countdown only while building', () => {
  const state = createGame(74219);
  state.tick = 34;
  state.supplyRun = { id: 'run-1', site: 'wreck', crewIds, phase: 'building', items: { alloy: 1 },
    deliveredAt: 30, updatedAt: 30, buildWait: 20, jobId: null };
  state.jobs.push({ id: 'job-55', kind: 'build', site: 'wreck' }, { id: 'job-56', kind: 'build', site: 'surface' });
  const report = supplyRunDetails(state, 'wreck');
  assert.match(report, /Supply run · Construction stop/);
  assert.match(report, /16 ticks · recall at tick 50/);
  assert.match(report, /Ready plans<\/dt><dd>None/);
  assert.match(report, /Build jobs<\/dt><dd>job-55<\/dd>/);
  state.supplyRun.phase = 'returning';
  assert.doesNotMatch(supplyRunDetails(state, 'wreck'), /Time left|Ready plans|Build jobs/);
});
