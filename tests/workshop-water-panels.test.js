import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { at, createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { storageDetails, syncProductionOrderForm } from '../src/industry-panels.js';
import { workshopWaterDemand } from '../src/workshop-supplies.js';

function install(s, site, building) {
  const t = at(s.sites[site], 12, 10);
  Object.assign(t, { terrain:'floor', building, hp:100 });
  delete t.machine;
  initializeStorage(t);
  return t;
}

test('Supply workshops appears only in local and remote water producer menus', () => {
  const s = createGame(74219);
  for (const site of ['surface', 'wreck']) {
    for (const building of ['iceProcessor', 'waterReclaimer', 'atmosphere', 'farm', 'refinery', 'fuelSynthesizer']) {
      const html = storageDetails(install(s, site, building), s, site);
      const menu = html.match(/<select name="production-mode"[^>]*>([\s\S]*?)<\/select>/)?.[1];
      assert.ok(menu);
      assert.equal(/value="water"[^>]*>Supply workshops<\/option>/.test(menu), ['iceProcessor', 'waterReclaimer'].includes(building));
      assert.equal((html.match(/data-production-form/g)||[]).length, 1);
      assert.doesNotMatch(html, /data-workshop-water/);
    }
  }
});

test('the folded workshop budget distinguishes missing water from coverage and leaves the colony unchanged', () => {
  const s = createGame(74219), site = 'surface';
  for (const building of ['iceProcessor', 'waterReclaimer']) {
    const t = install(s, site, building);
    for (const limit of [0, 100]) {
      const result = executeAction(s, 'production.order', {site, x:t.x, y:t.y, z:0, mode:'water', limit}, 'player');
      assert.ok(result.ok, result.message);
      const before = JSON.stringify(s);
      const d = workshopWaterDemand(s, site, t), html = storageDetails(t, s, site);
      assert.ok(JSON.stringify(s) === before);
      assert.match(html, /<option value="water" selected>Supply workshops<\/option>/);
      assert.match(html, /<span data-supply-limit>Extra water to keep<\/span><input name="production-limit"[^>]* required min="0" max="1000" step="1"/);
      const folded = html.match(/<details data-panel-key="workshop-water-12-10-0" data-workshop-water>[\s\S]*?<\/details>/)?.[0];
      assert.ok(folded);
      assert.ok(d.requests > 0 && d.coverage.stock > 0);
      assert.equal(d.missing > 0, limit === 100);
      assert.ok(folded.includes(d.missing ? `${d.missing} water to make` : 'Water covered'));
      for (const [name, n] of [['Unfilled inputs', d.requests], ['Extra target', limit], ['Total needed', d.required], ['Covered', d.available], ['Stored', d.coverage.stock]])
        assert.ok(folded.includes(`<dt>${name}</dt><dd>${n}</dd>`), name);
      assert.doesNotMatch(folded, /undefined|NaN|tile:/);
    }
  }
});

test('water order editing keeps the draft and passes the numeric limit and selected floor to production', () => {
  const caption = {}, label = {querySelector: query => query === '[data-supply-limit]' ? caption : null};
  const mode = {value:'stock'}, limit = {value:'23', closest:() => label};
  const form = {elements:{'production-mode':mode, 'production-limit':limit}};
  for (const next of ['water', 'continuous', 'stock', 'batches', 'water']) {
    mode.value = next;
    syncProductionOrderForm(form);
    assert.equal(caption.textContent, next === 'water' ? 'Extra water to keep' : 'Batch count / stock target');
    assert.equal(label.hidden, next === 'continuous');
    assert.equal(limit.disabled, next === 'continuous');
    assert.equal(limit.required, next !== 'continuous');
    assert.equal(limit.value, '23');
  }
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const inspector = {contains:() => true}, calls = [];
  vm.runInNewContext(app.slice(app.indexOf("$('inspector').onsubmit ="), app.indexOf("$('inspector').onclick =")), {
    $:() => inspector, deckView:{matches:() => true}, inspectorView:{}, state:{}, siteId:'wreck',
    selected:{x:4,y:5,z:1}, document:{activeElement:{blur(){}}}, setProductionOrder:(s,...args) => calls.push(args), result(){}
  });
  inspector.onsubmit({target:{closest:selector => selector === '[data-production-form]' ? form : null}, preventDefault(){}});
  assert.deepEqual(calls, [['wreck', 4, 5, 'water', 23, 1]]);
});

test('atmosphere processors separate flight and life support controls and expose the folded budget off-world', () => {
  const s = createGame(74219);
  for (const site of ['surface','wreck']) {
    const t = install(s,site,'atmosphere');
    const result = executeAction(s,'production.order',{site,x:t.x,y:t.y,z:0,mode:'air',limit:7},'player');
    assert.ok(result.ok,result.message);
    const html = storageDetails(t,s,site);
    assert.match(html, /<option value="air" selected>Supply life support/);
    assert.equal(html.includes('value="dispatch"'),site==='surface');
    assert.match(html, /Extra air to keep/);
    assert.match(html, /data-workshop-air>/);
    assert.match(html, /<dt>Extra target<\/dt><dd>7<\/dd>/);
    assert.doesNotMatch(html, /data-workshop-water>/);
  }
});
