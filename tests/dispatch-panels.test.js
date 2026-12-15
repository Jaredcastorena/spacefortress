import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { dispatchDemand } from '../src/dispatch-demand.js';
import { storageDetails, syncProductionOrderForm } from '../src/industry-panels.js';

function workshop(s, building, site = 'surface') {
  const t = at(s.sites[site], 12, 10);
  Object.assign(t, {building, terrain:'floor', hp:100});
  delete t.machine;
  initializeStorage(t);
  return t;
}

test('Supply flights shares the production menu and appears only on supported home workshops', () => {
  const s = createGame(188);
  for (const site of ['surface', 'wreck']) {
    for (const building of ['atmosphere', 'farm', 'fuelSynthesizer', 'galley', 'refinery']) {
      const t = workshop(s, building, site), html = storageDetails(t, s, site);
      const available = site === 'surface' && ['atmosphere', 'farm', 'fuelSynthesizer'].includes(building);
      assert.equal(/<option value="dispatch"[^>]*>Supply flights<\/option>/.test(html), available, site + '/' + building);
      assert.equal((html.match(/data-production-form/g) || []).length, 1);
      assert.doesNotMatch(html, /data-flight-supply/);
    }
  }
});

test('folded flight details reflect an active standing order, a busy shuttle and a paused order', () => {
  const s = createGame(188), t = workshop(s, 'atmosphere');
  const act = (id, args) => {
    const result = executeAction(s, id, args, 'player');
    assert.equal(result.ok, true, result.message);
    return result;
  };
  const {policy} = act('supply.policy.configure', {
    site:'wreck', crewIds:s.crew.slice(0,2).map(c => c.id), targets:{air:100}, homeReserve:{air:3}, interval:60, enabled:true
  });
  act('production.order', {site:'surface', x:t.x, y:t.y, z:0, mode:'dispatch', limit:0});
  const render = () => storageDetails(t, s, 'surface');
  const d = dispatchDemand(s, t), before = JSON.stringify(s), html = render();
  assert.equal(JSON.stringify(s) === before, true);
  assert.match(html, /<option value="dispatch" selected>Supply flights/);
  assert.match(html, /<label hidden><span data-supply-limit>Batch count \/ stock target<\/span><input name="production-limit"[^>]* disabled/);
  const panel = html.match(/<details data-panel-key="flight-supply-12-10-0" data-flight-supply>[\s\S]*?<\/details>/)?.[0];
  assert.ok(panel);
  assert.ok(d.cargo > 0);
  assert.match(panel, /<dt>Home reserve<\/dt><dd>3<\/dd>/);
  for (const [label, value] of [['Departure supplies', d.service], ['Cargo', d.cargo], ['Reachable', d.reachable],
    ['In transit', d.transit], ['Planned output', d.promised]]) {
    assert.ok(panel.includes(`<dt>${label}</dt><dd>${Number(value.toFixed(3))}</dd>`), label);
  }
  assert.doesNotMatch(panel.replace(/<[^>]+>/g, ''), /supply-policy-|crew-|job-/);
  s.departure = {site:'wreck', crew:s.crew.slice(0,2).map(c => c.id), stage:'loading'};
  assert.match(render(), /Supply flights · Shuttle busy/);
  delete s.departure;
  act('supply.policy.enable', {policy, enabled:false});
  assert.match(render(), /Supply flights · No request for breathing mix/);
});

test('switching to flight production preserves the typed amount but submits zero on the selected floor', () => {
  const mode = {value:'dispatch'}, label = {}, limit = {value:'17', closest:() => label};
  const form = {elements:{'production-mode':mode, 'production-limit':limit}};
  syncProductionOrderForm(form);
  assert.ok(label.hidden && limit.disabled && !limit.required);
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const calls = [], inspector = {contains:() => true};
  vm.runInNewContext(app.slice(app.indexOf("$('inspector').onsubmit ="), app.indexOf("$('inspector').onclick =")), {
    $:() => inspector, deckView:{matches:() => true}, inspectorView:{}, state:{}, siteId:'surface',
    selected:{x:4,y:5,z:1}, document:{activeElement:{blur(){}}}, setProductionOrder:(s, ...args) => calls.push(args), result(){}
  });
  inspector.onsubmit({target:{closest:selector => selector === '[data-production-form]' ? form : null}, preventDefault(){}});
  assert.deepEqual(calls, [['surface', 4, 5, 'dispatch', 0, 1]]);
  mode.value = 'stock';
  syncProductionOrderForm(form);
  assert.ok(!label.hidden && !limit.disabled && limit.required);
  assert.equal(limit.value, '17');
});
