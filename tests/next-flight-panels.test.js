import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { at, createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { storageDetails } from '../src/industry-panels.js';
import { createSupplyPolicyDrafts, supplyPolicyDetails } from '../src/supply-policy-panels.js';
import { siteDefinition } from '../src/region.js';

const crewIds = ['crew-2', 'crew-4'];
function act(s, id, args) {
  const result = executeAction(s, id, args, 'player');
  assert.ok(result.ok, result.message);
}
function configure(s) {
  act(s, 'supply.policy.configure', {
    site: 'wreck', crewIds, targets: { air: 25 }, homeReserve: {}, interval: 60, enabled: true, prepareNext: true
  });
}

test('preparing a follow-up shipment defaults off and follows the selected standing order', () => {
  const s = createGame(74219), drafts = createSupplyPolicyDrafts();
  const render = () => supplyPolicyDetails(s, 'surface', drafts.select(s, 'wreck'));
  const initial = render();
  assert.match(initial, /<details data-panel-key="policy-editor">/);
  assert.match(initial, /name="policy-prepare-next" data-policy-focus="prepare-next" type="checkbox"\s*>Prepare next shipment while away/);
  assert.doesNotMatch(initial, /data-policy-prepare-next/);
  configure(s);
  const edited = render();
  assert.match(edited, /name="policy-prepare-next"[^>]*checked/);
  assert.match(edited, /data-policy-prepare-next>.*<dd>On<\/dd>/);
  s.supplyPolicies.orders[0].enabled = false;
  assert.match(render(), /data-policy-prepare-next>.*<dd>Paused<\/dd>/);
  assert.equal(drafts.select(s, '').prepareNext, undefined);
});

test('checkbox input preserves optional argument positions and omits unselected settings', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const state = createGame(74219), views = createSupplyPolicyDrafts(), draft = views.select(state, 'wreck'), calls = [];
  Object.assign(draft, { crewIds, targets: { air: 25 } });
  const context = { state, inspectorOwner: {}, supplyPolicyDrafts: views,
    configureSupplyPolicy: (...args) => { calls.push(args); return { ok: false }; }, result() {} };
  const inputStart = app.indexOf("  const policyForm = e.target.closest('[data-policy-form]');", app.indexOf("$('inspector').addEventListener('input'"));
  const clickStart = app.indexOf("  if (action.startsWith('policy-')");
  const input = runInNewContext(`e => { ${app.slice(inputStart, app.indexOf('  const supplyForm =', inputStart))} }`, context);
  const click = runInNewContext(`button => { const action = 'policy-configure'; ${app.slice(clickStart, app.indexOf("  if (action.startsWith('supply-')", clickStart))} }`, context);
  const button = { disabled: false };
  const checkbox = { name: 'policy-prepare-next', checked: true, closest: () => form };
  const wait = { value: '0', setCustomValidity() {} };
  const form = { dataset: {}, closest: () => ({ querySelector: () => button }), elements: {
    'policy-interval': { value: '60' }, 'policy-haul-wait': wait, 'policy-enabled': { checked: true },
    'policy-prepare-next': checkbox, 'policy-resource': { value: 'air' }, 'policy-target': { value: '25' }, 'policy-reserve': { value: '0' }
  } };
  const submit = () => { input({ target: checkbox }); click(button); };
  submit();
  assert.equal(draft.prepareNext, undefined);
  assert.equal(calls.length, 0);
  context.inspectorOwner = state;
  submit();
  assert.deepEqual(calls[0].slice(8), [undefined, undefined, true]);
  draft.returnPlan = { targets: { ore: 2 }, reserve: {} };
  submit();
  assert.deepEqual(structuredClone(calls[1].slice(8)), [draft.returnPlan, undefined, true]);
  wait.value = '4';
  submit();
  assert.deepEqual(structuredClone(calls[2].slice(8)), [draft.returnPlan, 4, true]);
  checkbox.checked = false;
  submit();
  assert.deepEqual(structuredClone(calls[3].slice(8)), [draft.returnPlan, 4]);
  assert.equal(Object.hasOwn(draft, 'prepareNext'), false);
});

for (const mode of ['dispatch', 'air']) test(`${mode} shows a folded estimate only for the matching trip`, () => {
  const s = createGame(74219), t = at(s.sites.surface, 12, 10);
  Object.assign(t, { building: 'atmosphere', terrain: 'floor', hp: 100 });
  delete t.machine;
  initializeStorage(t);
  configure(s);
  act(s, 'production.order', { site: 'surface', x: t.x, y: t.y, z: 0, mode, limit: 0 });
  s.supplyRun = { id: 'supply-9', site: 'wreck', phase: 'outbound', crewIds, items: { air: 1 }, jobId: null };
  s.mission = { site: 'wreck', crew: crewIds, phase: 'outbound', returnFuel: 2 };
  s.shuttle.supplies.fuel = 2;
  s.supplyPolicies.orders[0].runId = s.supplyRun.id;
  function render() {
    const before = JSON.stringify(s);
    const panel = storageDetails(t, s, 'surface').match(/<details data-panel-key="[^"]+" data-(?:flight-supply|workshop-air)>[\s\S]*?<\/details>/)?.[0];
    assert.ok(JSON.stringify(s) === before, 'inspecting the estimate preserves state');
    assert.ok(panel);
    assert.doesNotMatch(panel, /supply-9|crew-\d|supply-policy-|<button|<form|Active flight/);
    return panel;
  }
  const outbound = render();
  assert.ok(outbound.includes(`<dt>Next trip estimate</dt><dd>${siteDefinition(s, 'wreck').name}</dd>`));
  assert.match(outbound, /Current trip<\/dt><dd>Outbound/);
  assert.match(outbound, /Fuel held for return<\/dt><dd>2<\/dd>/);
  assert.doesNotMatch(outbound, /Shuttle busy/);
  s.supplyRun.phase = s.mission.phase = 'returning';
  s.shuttle.supplies.fuel = s.mission.returnFuel = 0;
  s.supplyRun.returnFreight = { items: { air: 2 } };
  s.shuttle.freight.air = 2;
  const returning = render();
  assert.match(returning, /Current trip<\/dt><dd>Returning/);
  assert.match(returning, /Fuel held for return<\/dt><dd>0<\/dd>/);
  assert.match(returning, /incoming freight<\/dt><dd>2<\/dd>/i);
  assert.equal(returning.match(/incoming freight/gi).length, 1);
  if (mode === 'dispatch') {
    assert.match(returning, /Supply flights · Next trip/);
    assert.match(returning, /In transit<\/dt><dd>2<\/dd>/);
  }
  s.supplyPolicies.orders[0].runId = null;
  assert.doesNotMatch(render(), /Next trip estimate|Fuel held for return/);
});
