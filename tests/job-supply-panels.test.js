import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { jobSupplyDetails, jobSupplyFormAction, restoreJobSupplyFocus } from '../src/job-supply-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
function form(checked = false) {
  const panel = { tagName: 'FORM', dataset: { jobSupplyForm: '', simulationAction: 'logistics.assistance' } };
  const field = { form: panel, name: 'enabled', type: 'checkbox', checked, disabled: false };
  panel.elements = { namedItem: name => name === 'enabled' ? field : null };
  panel.closest = selector => selector === '[data-job-supply-form]' ? panel : null;
  return { panel, field };
}

test('global logistics is folded and an absent assistance policy remains absent on inspection', () => {
  const s = Object.freeze({}), html = jobSupplyDetails(s);
  assert.match(html, /<details data-panel-key="job-supplies" data-job-supply-panel><summary[^>]*>Logistics<\/summary>/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.match(html, /data-job-supply-status="disabled">Off by default/);
  assert.match(html, /Global policy, applies to all sites/);
  assert.match(html, /data-simulation-action="logistics.assistance"/);
  assert.match(html, /name="enabled"[^>]*type="checkbox"/);
  assert.doesNotMatch(html, /<input[^>]*checked/);
  assert.equal(Object.hasOwn(s, 'jobSupplyAssistance'), false);
});

test('enabled inspection explains hauling priority, actual work and cargo preservation without changing state', () => {
  const s = Object.freeze({ jobSupplyAssistance: true }), before = JSON.stringify(s), html = jobSupplyDetails(s);
  assert.match(html, /data-job-supply-status="enabled">Enabled/);
  assert.match(html, /<input[^>]*checked/);
  assert.match(html, /already paid for by jobs/);
  assert.match(html, /assigned worker performs the actual work/);
  assert.match(html, /normal hauling wins ties/);
  assert.match(html, /Turning assistance off prevents new pickups/);
  assert.match(html, /Cargo already carried stays with its carrier for delivery or recovery/);
  assert.equal(JSON.stringify(s), before);
  assert.equal(jobSupplyDetails(null), '');
});

test('the form passes exact booleans to the shared action and returns its result', () => {
  const calls = [], response = { ok: true };
  for (const enabled of [true, false]) {
    const { panel, field } = form(enabled);
    assert.equal(jobSupplyFormAction(panel, { setJobSupplyAssistance(value) { calls.push(value); return response; } }), response);
    assert.equal(field.checked, enabled);
  }
  assert.deepEqual(calls, [true, false]);
  const rejected = { ok: false, message: 'Shared action rejected this request.' };
  assert.equal(jobSupplyFormAction(form(true).panel, { setJobSupplyAssistance: () => rejected }), rejected);
});

test('malformed, disabled, missing and unrelated controls never dispatch', () => {
  const changes = [
    f => { f.panel.tagName = 'DIV'; },
    f => { delete f.panel.dataset.jobSupplyForm; },
    f => { f.panel.dataset.jobSupplyForm = 'true'; },
    f => { f.panel.dataset.simulationAction = 'other'; },
    f => { f.panel.elements = {}; },
    f => { f.panel.elements.namedItem = 'enabled'; },
    f => { f.panel.elements.namedItem = () => null; },
    f => { f.panel.elements.namedItem = () => [f.field, f.field]; },
    f => { f.field.form = {}; },
    f => { f.field.name = 'other'; },
    f => { f.field.type = 'text'; },
    f => { f.field.disabled = true; },
    ...['true', 'false', 0, 1, null, undefined].map(value => f => { f.field.checked = value; })
  ];
  let calls = 0;
  const actions = { setJobSupplyAssistance: () => { calls++; return { ok: true }; } };
  for (const change of changes) {
    const f = form(true); change(f);
    assert.equal(jobSupplyFormAction(f.panel, actions).code, 'invalid_job_supply_control');
  }
  assert.equal(jobSupplyFormAction(null, actions).ok, false);
  assert.equal(jobSupplyFormAction(form().panel, {}).ok, false);
  assert.equal(calls, 0);
});

test('focus returns to an available control without opening a folded section', () => {
  const calls = [];
  let folded = false;
  const controls = ['summary', 'enabled', 'apply'].map(key => ({
    dataset: { jobSupplyFocus: key }, disabled: false,
    closest: () => folded ? {} : null,
    focus: options => calls.push({ key, options })
  }));
  const inspector = { querySelectorAll: () => controls };
  restoreJobSupplyFocus(inspector, 'apply');
  assert.deepEqual(calls, [{ key: 'apply', options: { preventScroll: true } }]);
  folded = true;
  restoreJobSupplyFocus(inspector, 'enabled');
  assert.equal(calls.length, 1);
  controls[2].disabled = true;
  restoreJobSupplyFocus(inspector, 'apply');
  assert.equal(calls.at(-1).key, 'summary');
  restoreJobSupplyFocus(inspector, null);
  assert.equal(calls.length, 2);
});

function submitHarness({ checked = true, ownerMatches = true, viewMatches = true, attached = true, disabled = false } = {}) {
  const { panel } = form(checked), state = {}, calls = [], results = [], focus = [];
  const inspector = { contains: target => attached && target === panel };
  const event = { target: panel, submitter: { disabled }, preventDefault() { this.prevented = true; } };
  const start = app.indexOf("$('inspector').onsubmit = e => {") + "$('inspector').onsubmit = e => {".length;
  const end = app.indexOf("  const reactorReserveForm=", start);
  assert.ok(start > 0 && end > start);
  vm.runInNewContext(`(e => {${app.slice(start, end)}})(event)`, {
    event, state, inspectorOwner: ownerMatches ? state : {}, inspectorView: {}, inspectorPress: {},
    deckView: { matches: () => viewMatches }, $: () => inspector,
    document: { activeElement: { blur() {} } }, jobSupplyFormAction,
    setJobSupplyAssistance(owner, enabled) { assert.equal(owner, state); calls.push(enabled); return { ok: true }; },
    result: response => results.push(response), restoreJobSupplyFocus: (_, key) => focus.push(key)
  });
  return { event, calls, results, focus };
}

test('inspector submission uses the shared binding and rejects stale or disabled forms', () => {
  for (const checked of [true, false]) {
    const result = submitHarness({ checked });
    assert.equal(result.event.prevented, true);
    assert.deepEqual(result.calls, [checked]);
    assert.equal(result.results[0].ok, true);
    assert.deepEqual(result.focus, ['apply']);
  }
  for (const options of [{ ownerMatches: false }, { viewMatches: false }, { attached: false }, { disabled: true }]) {
    const result = submitHarness(options);
    assert.equal(result.event.prevented, true);
    assert.deepEqual(result.calls, []);
  }
});

test('home and remote Colony inspectors share the folded panel and retain active form edits', () => {
  assert.match(app, /freightDetails\(state,'surface',siteFreightDrafts\('surface'\)\)\}\$\{jobSupplyDetails\(state\)\}/);
  assert.match(app, /freightDetails\(state,siteId,siteFreightDrafts\(siteId\)\) \+ jobSupplyDetails\(state\)/);
  const refreshGuard = app.split('\n').find(line => line.includes('if (!inspectorPress && (nextInspectorKey'));
  assert.ok(refreshGuard.includes('[data-job-supply-form]'));
  assert.match(app, /const jobSupplyFocus=nextInspectorKey===inspectorKey\?document.activeElement.dataset\?\.jobSupplyFocus:null/);
  assert.match(app, /restoreJobSupplyFocus\(\$\('inspector'\), jobSupplyFocus\)/);
  assert.match(app, /details.open = openPanels.get\(details.dataset.panelKey\)/);
});
