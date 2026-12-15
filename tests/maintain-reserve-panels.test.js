import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { at, createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { storageDetails } from '../src/industry-panels.js';
import { createSupplyPolicyDrafts, supplyPolicyDetails } from '../src/supply-policy-panels.js';

const crewIds = ['crew-2', 'crew-4'];
function act(s, id, args) {
  const result = executeAction(s, id, args, 'player');
  assert.ok(result.ok, result.message);
}
function configure(s) {
  act(s, 'supply.policy.configure', {
    site: 'wreck', crewIds, targets: { air: 100 }, homeReserve: { air: 30 }, interval: 60, enabled: true, maintainReserve: true
  });
}

test('replenishing reserves defaults off and follows the selected policy and its pause state', () => {
  const s = createGame(74219), drafts = createSupplyPolicyDrafts();
  const render = () => supplyPolicyDetails(s, 'surface', drafts.select(s, 'wreck'));
  const initial = render();
  assert.match(initial, /<details data-panel-key="policy-editor">/);
  assert.match(initial, /name="policy-maintain-reserve" data-policy-focus="maintain-reserve" type="checkbox"\s*>Replenish home reserves/);
  assert.doesNotMatch(initial, /data-policy-maintain-reserve/);
  configure(s);
  const edited = render();
  assert.match(edited, /name="policy-maintain-reserve"[^>]*checked/);
  assert.doesNotMatch(edited, /name="policy-prepare-next"[^>]*checked/);
  assert.match(edited, /data-policy-maintain-reserve>.*<dd>On<\/dd>/);
  s.supplyPolicies.orders[0].enabled = false;
  assert.match(render(), /data-policy-maintain-reserve>.*<dd>Paused<\/dd>/);
  assert.equal(drafts.select(s, '').maintainReserve, undefined);
});

test('reserve checkbox keeps gaps for omitted return, wait and follow-up choices', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const state = createGame(74219), drafts = createSupplyPolicyDrafts(), draft = drafts.select(state, 'wreck'), calls = [];
  Object.assign(draft, { crewIds, targets: { air: 100 }, homeReserve: { air: 30 } });
  const context = { state, inspectorOwner: state, supplyPolicyDrafts: drafts,
    configureSupplyPolicy: (...args) => { calls.push(args.slice(8)); return { ok: false }; }, result() {} };
  const inputStart = app.indexOf("  const policyForm = e.target.closest('[data-policy-form]');", app.indexOf("$('inspector').addEventListener('input'"));
  const clickStart = app.indexOf("  if (action.startsWith('policy-')");
  const input = runInNewContext('e => {' + app.slice(inputStart, app.indexOf('  const supplyForm =', inputStart)) + '}', context);
  const click = runInNewContext("button => { const action = 'policy-configure';" + app.slice(clickStart, app.indexOf("  if (action.startsWith('supply-')", clickStart)) + '}', context);
  const button = { disabled: false };
  const checkbox = { name: 'policy-maintain-reserve', checked: true, closest: () => form };
  const next = { checked: false }, wait = { value: '0', setCustomValidity() {} };
  const form = { dataset: {}, closest: () => ({ querySelector: () => button }), elements: {
    'policy-interval': { value: '60' }, 'policy-haul-wait': wait, 'policy-enabled': { checked: true },
    'policy-prepare-next': next, 'policy-maintain-reserve': checkbox,
    'policy-resource': { value: 'air' }, 'policy-target': { value: '100' }, 'policy-reserve': { value: '30' }
  } };
  const submit = () => { input({ target: checkbox }); click(button); return structuredClone(calls.pop()); };
  assert.deepEqual(submit(), [undefined, undefined, undefined, true]);
  draft.returnPlan = { targets: { ore: 2 }, reserve: {} };
  wait.value = '4';
  next.checked = true;
  assert.deepEqual(submit(), [draft.returnPlan, 4, true, true]);
  checkbox.checked = false;
  assert.deepEqual(submit(), [draft.returnPlan, 4, true]);
  assert.equal(Object.hasOwn(draft, 'maintainReserve'), false);
});

test('folded flight and life support panels separate home reserves from trips and show inbound stock once', () => {
  for (const mode of ['dispatch', 'air']) {
    const s = createGame(74219), t = at(s.sites.surface, 12, 10);
    Object.assign(t, { building: 'atmosphere', terrain: 'floor', hp: 100 });
    delete t.machine;
    initializeStorage(t);
    configure(s);
    act(s, 'production.order', { site: 'surface', x: t.x, y: t.y, z: 0, mode, limit: 0 });
    function render() {
      const before = JSON.stringify(s);
      const panel = storageDetails(t, s, 'surface').match(/<details data-panel-key="[^"]+" data-(?:flight-supply|workshop-air)>[\s\S]*?<\/details>/)?.[0];
      assert.ok(JSON.stringify(s) === before, 'inspection preserves state');
      assert.ok(panel);
      assert.match(panel, /Home reserve target<\/dt><dd>30<\/dd>/);
      assert.doesNotMatch(panel, /Shuttle busy|No request|supply-policy-|<button|<form/);
      return panel;
    }
    assert.match(render(), /Flight and reserve<\/dt>/);
    s.supplyRun = { id: 'supply-9', site: 'wreck', phase: 'returning', crewIds, items: {}, jobId: null, returnFreight: { items: { air: 2 } } };
    s.mission = { site: 'wreck', crew: crewIds, phase: 'returning', returnFuel: 0 };
    s.shuttle.freight.air = 2;
    s.supplyPolicies.orders[0].runId = s.supplyRun.id;
    const returning = render();
    assert.doesNotMatch(returning, /Next trip estimate|Flight target|Flight and reserve|Departure supplies/);
    assert.match(returning, /incoming freight<\/dt><dd>2<\/dd>/i);
    assert.equal(returning.match(/incoming freight/gi).length, 1);
  }
});
