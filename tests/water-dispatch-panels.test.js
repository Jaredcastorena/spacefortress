import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { storageDetails, syncProductionOrderForm } from '../src/industry-panels.js';
import { createSupplyPolicyDrafts, supplyPolicyDetails } from '../src/supply-policy-panels.js';
import { workshopWaterDemand } from '../src/workshop-supplies.js';

const crewIds = ['crew-2', 'crew-4'];
function install(s, site, building) {
  const t = at(s.sites[site], 12, 10);
  Object.assign(t, { building, terrain: 'floor', hp: 100 });
  delete t.machine;
  initializeStorage(t);
  return t;
}

function act(s, id, args) {
  const result = executeAction(s, id, args, 'player');
  assert.ok(result.ok, result.message);
}

function setup(building) {
  const s = createGame(74219), t = install(s, 'surface', building);
  act(s, 'supply.policy.configure', {
    site: 'wreck', crewIds, targets: { water: 100 }, homeReserve: { water: 60 },
    enabled: true, interval: 60, prepareNext: true, maintainReserve: true
  });
  act(s, 'production.order', { site: 'surface', x: t.x, y: t.y, z: 0, mode: 'waterDispatch', limit: 7 });
  function render() {
    const before = JSON.stringify(s);
    const html = storageDetails(t, s, 'surface');
    assert.ok(JSON.stringify(s) === before, 'inspection preserves state');
    assert.match(html, /<option value="waterDispatch" selected>Supply workshops and flights<\/option>/);
    assert.match(html, /<span data-supply-limit>Extra water to keep<\/span><input name="production-limit"[^>]* required min="0" max="1000" step="1" value="7"/);
    const panel = html.match(/<details data-panel-key="workshop-water-12-10-0" data-workshop-water>[\s\S]*?<\/details>/)?.[0];
    assert.ok(panel);
    assert.match(panel, /<summary>Supply workshops and flights · [\d.]+ water to make/);
    assert.match(panel, /Home reserve target<\/dt><dd>60<\/dd>/);
    assert.doesNotMatch(panel, /Active flight|Departure supplies|Fuel held for return|breathing mix|waterDispatch|<form|<button/);
    return panel;
  }
  return { s, t, render };
}

test('only home water producers offer both supply choices and retain the extra amount', () => {
  const s = createGame(74219);
  for (const site of ['surface', 'wreck']) {
    for (const building of ['waterReclaimer', 'iceProcessor', 'atmosphere', 'farm', 'fuelSynthesizer', 'refinery']) {
      const html = storageDetails(install(s, site, building), s, site);
      const menu = html.match(/<select name="production-mode"[^>]*>([\s\S]*?)<\/select>/)?.[1];
      assert.ok(menu);
      const water = ['iceProcessor', 'waterReclaimer'].includes(building);
      assert.equal(menu.includes('value="waterDispatch"'), water && site === 'surface');
      assert.equal(menu.includes('value="water"'), water);
      assert.doesNotMatch(html, /data-workshop-water/);
    }
  }
  const caption = {}, label = { querySelector: () => caption };
  const limit = { value: '23', closest: () => label };
  for (const value of ['continuous', 'waterDispatch', 'water']) {
    syncProductionOrderForm({ elements: { 'production-mode': { value }, 'production-limit': limit } });
    assert.equal(label.hidden, value === 'continuous');
    assert.equal(limit.disabled, value === 'continuous');
    assert.equal(limit.required, value !== 'continuous');
    assert.equal(limit.value, '23');
    if (value !== 'continuous') assert.equal(caption.textContent, 'Extra water to keep');
  }
  const policy = supplyPolicyDetails(s, 'surface', createSupplyPolicyDrafts().select(s, 'wreck'));
  assert.match(policy, /For water, choose Supply workshops and flights/);
});

test('combined water panels separate recipe inputs, cargo, home reserve and extra stock', () => {
  for (const building of ['iceProcessor', 'waterReclaimer']) {
    const { s, t, render } = setup(building), panel = render();
    const d = workshopWaterDemand(s, 'surface', t);
    assert.ok(d.requests > 0 && d.flight.cargo > 0);
    for (const [name, value] of [
      ['Unfilled inputs', d.requests], ['Cargo', d.flight.cargo], ['Flight and reserve', d.flight.target],
      ['Extra target', 7], ['Missing at dock', d.flight.missing], ['Total needed', d.required], ['Covered', d.available]
    ]) {
      assert.ok(panel.includes('<dt>' + name + '</dt><dd>' + Number(value.toFixed(3)) + '</dd>'), name);
    }
    act(s, 'production.order', { site: 'surface', x: t.x, y: t.y, z: 0, mode: 'water', limit: 7 });
    const local = storageDetails(t, s, 'surface');
    assert.match(local, /<summary>Supply workshops · /);
    assert.doesNotMatch(local, /Home reserve target|Flight and reserve|Missing at dock|<dt>Cargo/);
  }
});

test('loading counts no passenger service and the next water forecast shows incoming freight once', () => {
  const { s, render } = setup('waterReclaimer');
  s.supplyRun = { id: 'supply-9', site: 'wreck', phase: 'loading', crewIds, items: { water: 1 }, jobId: null };
  s.supplyPolicies.orders[0].runId = s.supplyRun.id;
  assert.doesNotMatch(render(), /Next trip estimate|Flight and reserve|<dt>Cargo/);
  s.supplyRun.phase = 'returning';
  s.supplyRun.returnFreight = { items: { water: 2 } };
  s.mission = { site: 'wreck', crew: crewIds, phase: 'returning', returnFuel: 0 };
  s.shuttle.freight.water = 2;
  const panel = render();
  assert.match(panel, /Next trip estimate/);
  assert.match(panel, /Current trip<\/dt><dd>Returning<\/dd>/);
  assert.match(panel, /Incoming freight<\/dt><dd>2<\/dd>/);
  assert.equal(panel.match(/Incoming freight/g).length, 1);
});
