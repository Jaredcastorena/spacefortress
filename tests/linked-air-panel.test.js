import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage, add, extract } from '../src/inventory.js';
import { storageDetails } from '../src/industry-panels.js';
import { positionOf } from '../src/spatial.js';

function fixture() {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface;
  function install(x, building) {
    const t = at(site, x, 8);
    Object.assign(t, { terrain: 'floor', building, hp: 100, powered: true });
    initializeStorage(t);
    return t;
  }
  const air = install(8, 'atmosphere'), depot = install(10, 'stockpile'), old = at(site, 8, 10);
  function act(id, tile, args) {
    const r = executeAction(s, id, { site: site.id, ...positionOf(tile), ...args }, 'player');
    assert.ok(r.ok, r.message);
  }
  act('production.links', air, { inputs: null, outputs: [positionOf(depot)] });
  act('production.links', at(site, 7, 7), { inputs: [{ ...positionOf(depot), kind: 'stock' }], outputs: null });
  act('production.order', air, { mode: 'air', limit: 0 });
  const render = () => storageDetails(air, s, site.id).match(/<details data-panel-key="workshop-air-[^"]+" data-workshop-air>[\s\S]*?<\/details>/)[0];
  const move = amount => add(depot.stock, extract(old.stock, { air: amount }));
  return { s, air, depot, render, move, act };
}

test('the folded air order separates a linked scrubber shortage from unrelated stocked air', () => {
  const { s, render, move } = fixture();
  const before = JSON.stringify(s), html = render();
  assert.ok(JSON.stringify(s) === before);
  assert.match(html, /<summary>Supply life support · 10 air to make<\/summary>/);
  assert.match(html, /data-air-route="tile:surface:10:8">Floor 0 · 10 \/ 8/);
  assert.match(html, /Linked refills<\/dt><dd>10</);
  assert.match(html, /Linked route<\/dt><dd>10 to make</);
  assert.match(html, /Site coverage<\/dt><dd>160</);
  assert.match(html, /cannot draw air from other stores/);
  move(10);
  assert.match(render(), /Air for pickup<\/dt><dd>10</);
  assert.match(render(), /Linked route<\/dt><dd>Covered</);
});

test('a depot buffer and locked reserve add a visible gap before pickup', () => {
  const { depot, act, move, render } = fixture();
  move(3);
  act('depot.reserve', depot, { resource: 'air', minimum: 2 });
  act('supply.crew_buffer', depot, { count: 1 });
  const html = render();
  assert.match(html, /Reserve and buffer gap<\/dt><dd>4</);
  assert.match(html, /Linked route<\/dt><dd>14 to make</);
  assert.match(html, /Air for pickup<\/dt><dd>0</);
});

test('the summary names a blocked linked route even when site stock exceeds total demand', () => {
  const { depot, act, move, render } = fixture();
  function blocked(reason) {
    const html = render();
    assert.ok(html.includes(`<summary>Supply life support · Linked route blocked · ${reason}</summary>`));
    assert.ok(html.includes(`Linked route</dt><dd>${reason}</dd>`));
    assert.doesNotMatch(html, /Air covered|Water refused/);
  }
  move(1);
  depot.storage.limits.air = 1;
  blocked('No free space');
  delete depot.storage.limits.air;
  act('depot.hold', depot, { resource: 'air', enabled: true });
  blocked('Withdrawals held');
  act('depot.hold', depot, { resource: 'air', enabled: false });
  act('depot.accept', depot, { resource: 'air', enabled: false });
  blocked('Air refused');
  depot.building = null;
  blocked('Depot missing');
});

test('an unrestricted output retains the ordinary air summary without route details', () => {
  const { air, act, render } = fixture();
  act('production.links', air, { inputs: null, outputs: null });
  const html = render();
  assert.match(html, /<summary>Supply life support · Air covered<\/summary>/);
  assert.doesNotMatch(html, /data-air-route|Linked refills|Linked route/);
});
