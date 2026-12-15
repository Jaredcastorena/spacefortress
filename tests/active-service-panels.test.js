import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { extract, initializeStorage, syncResources } from '../src/inventory.js';
import { storageDetails } from '../src/industry-panels.js';
import { siteDefinition } from '../src/region.js';

function activeProcessor(mode) {
  const s = createGame(74219), t = at(s.sites.surface, 12, 10);
  Object.assign(t, { building: 'atmosphere', terrain: 'floor', hp: 100 });
  delete t.machine;
  initializeStorage(t);
  const crewIds = ['crew-2', 'crew-4'];
  const act = (id, args) => {
    const result = executeAction(s, id, args, 'player');
    assert.ok(result.ok, result.message);
  };
  act('supply.policy.configure', {
    site: 'wreck', crewIds, targets: { alloy: 1 }, homeReserve: {}, interval: 60, enabled: true
  });
  act('production.order', { site: 'surface', x: t.x, y: t.y, z: 0, mode, limit: 0 });
  s.supplyRun = { id: 'supply-9', site: 'wreck', phase: 'loading', crewIds, items: { alloy: 1 } };
  s.supplyPolicies.orders[0].runId = s.supplyRun.id;
  function render() {
    const before = JSON.stringify(s);
    const html = storageDetails(t, s, 'surface');
    assert.ok(JSON.stringify(s) === before, 'rendering leaves the colony unchanged');
    const panel = html.match(/<details data-panel-key="[^"]+" data-(?:flight-supply|workshop-air)>[\s\S]*?<\/details>/)?.[0];
    assert.ok(panel);
    assert.doesNotMatch(panel, /supply-9|crew-\d|supply-policy-|<button|<form/);
    return panel;
  }
  return { s, render };
}

function checkAmounts(panel, values) {
  const labels = ['Departure supplies', 'Aboard', 'Set aside for loading', 'Still to source', 'Extra to make for flight'];
  labels.forEach((label, i) => {
    assert.ok(panel.includes(`<dt>${label}</dt><dd>${values[i]}</dd>`), `${label} should show ${values[i]}`);
  });
  assert.doesNotMatch(panel, /<dt>(Cargo|Home reserve|Flight target)<\/dt>/);
}

test('Supply flights distinguishes a matching loading run from unrelated shuttle work', () => {
  const { s, render } = activeProcessor('dispatch');
  const panel = render();
  assert.match(panel, /Supply flights · Air supply planned/);
  assert.ok(panel.includes(`${siteDefinition(s, 'wreck').name} · Loading at home`));
  checkAmounts(panel, [10, 0, 0, 10, 0]);
  s.supplyPolicies.orders[0].runId = null;
  const unrelated = render();
  assert.match(unrelated, /Supply flights · Shuttle busy/);
  assert.doesNotMatch(unrelated, /Active flight|Departure supplies/);
});

test('Supply flights separates aboard, loading and uncovered amounts during preparation', () => {
  const { s, render } = activeProcessor('dispatch');
  for (const t of s.sites.surface.tiles) if (t.stock?.air) extract(t.stock, { air: t.stock.air });
  s.supplyRun.phase = 'preparing';
  s.departure = { site: 'wreck', crew: s.supplyRun.crewIds, stage: 'loading', target: { air: 11 } };
  s.shuttle.supplies.air = 2.987;
  s.jobs.push({ id: 'job-91', kind: 'loadShuttle', site: 'surface', x: 16, y: 11, z: 0,
    cost: { air: 1.5 }, materials: { air: 1.5 }, sources: [] });
  syncResources(s);
  const panel = render();
  assert.match(panel, /Supply flights · 6.513 air to make/);
  assert.match(panel, /Preparing departure/);
  checkAmounts(panel, [11, 2.987, 1.5, 6.513, 6.513]);
  s.shuttle.supplies.air = 9.5;
  assert.match(render(), /Supply flights · Air set aside/);
  s.jobs.pop();
  s.shuttle.supplies.air = 11;
  assert.match(render(), /Supply flights · Air aboard/);
});

test('Supply life support keeps the flight breakdown visible after boarding supplies are covered', () => {
  const { s, render } = activeProcessor('air');
  s.supplyRun.phase = 'preparing';
  s.departure = { site: 'wreck', crew: s.supplyRun.crewIds, stage: 'boarding', target: { air: 11 } };
  s.shuttle.supplies.air = 11;
  const panel = render();
  assert.match(panel, /Supply life support/);
  assert.match(panel, /Life support refills/);
  assert.match(panel, /Boarding/);
  checkAmounts(panel, [11, 11, 0, 0, 0]);
});
