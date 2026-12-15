import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { controlBindings } from '../src/controls.js';
import { jobSupplyDetails, jobSupplyFormAction } from '../src/job-supply-panels.js';
import { freightDetails } from '../src/outpost-panels.js';
import { currentOutpost } from './helpers/current-outpost.js';

function form(checked, value) {
  const panel = { tagName: 'FORM', dataset: { jobSupplyForm: '', simulationAction: 'logistics.assistance' } };
  const enabled = { name: 'enabled', type: 'checkbox', form: panel, checked };
  const scope = value === undefined ? null : { name: 'scope', type: 'select-one', form: panel, value };
  panel.elements = { namedItem: name => ({ enabled, scope })[name] };
  return panel;
}

test('Logistics preserves legacy all-jobs submissions and guards the optional scope', () => {
  const s = createGame(74219), bindings = controlBindings(() => s);
  const submit = panel => jobSupplyFormAction(panel, {
    setJobSupplyAssistance: (...args) => bindings.setJobSupplyAssistance(s, ...args)
  });
  assert.match(jobSupplyDetails(s), /value="all" selected/);
  assert.ok(submit(form(true, 'shuttle')).ok);
  assert.match(jobSupplyDetails(s), /data-job-supply-focus="scope"[^>]*>[^]*?value="shuttle" selected/);
  for (const patch of [{ disabled: true }, { form: {} }, { type: 'text' }, { value: 'other' }]) {
    const panel = form(true, 'all');
    Object.assign(panel.elements.namedItem('scope'), patch);
    assert.equal(submit(panel).code, 'invalid_job_supply_control');
    assert.equal(s.jobSupplyScope, 'shuttle');
  }
  assert.ok(submit(form(false, 'shuttle')).ok);
  assert.equal(s.jobSupplyScope, undefined);
  assert.ok(submit(form(true)).ok);
  assert.equal(s.jobSupplyAssistance, true);
  assert.match(jobSupplyDetails(s), /value="all" selected/);
});

test('folded departure progress shows physical parcels and escapes worker and carrier names', () => {
  const s = createGame(74219), [worker, carrier] = s.crew;
  assert.doesNotMatch(freightDetails(s, 'surface'), /data-shuttle-team/);
  worker.name = 'Nia & Kai';
  Object.assign(carrier, { name: '<Tess>', carry: { food: 2 }, delivery: { kind: 'job', job: 'job-91' } });
  s.jobs.push({ id: 'job-91', kind: 'loadShuttle', site: 'surface', x: 16, y: 11, z: 0, remaining: 3,
    worker: worker.id, cost: { fuel: 1, food: 2, air: 11 }, sources: [{ items: { fuel: 1 } }], materials: { air: 11 } });
  const before = JSON.stringify(s), html = freightDetails(s, 'surface');
  assert.match(html, /<details data-panel-key="shuttle-team-job-91" data-shuttle-team="job-91">/);
  assert.match(html, /Nia &amp; Kai/);
  assert.match(html, /data-shuttle-carriers>&lt;Tess&gt;/);
  assert.match(html, /data-shuttle-reserved>1 fuel</);
  assert.match(html, /data-shuttle-carried>2 food</);
  assert.match(html, /data-shuttle-staged>11 breathing mix</);
  assert.match(html, /go aboard when the assigned worker finishes loading/);
  assert.equal(JSON.stringify(s), before);
});

test('remote loading and unloading show only local teams and keep freight cancellation available', () => {
  const s = currentOutpost();
  for (const kind of ['loadCargo', 'unloadCargo']) {
    s.jobs.push({ id: 'job-92', kind, site: 'wreck', cost: { alloy: 1 }, sources: [], materials: { alloy: 1 } });
    const html = freightDetails(s, 'wreck');
    assert.match(html, /data-shuttle-staged>1 alloy/);
    assert.match(html, kind === 'loadCargo' ? /Freight loading/ : /Freight unloading/);
    assert.match(html, /data-action="cancel" data-job="job-92"/);
    assert.doesNotMatch(freightDetails(s, 'surface'), /data-shuttle-team="job-92"/);
    s.jobs.pop();
  }
});
