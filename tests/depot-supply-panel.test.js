import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { add, extract, initializeStorage } from '../src/inventory.js';
import { storageDetails, syncProductionOrderForm } from '../src/industry-panels.js';
import { positionOf } from '../src/spatial.js';

function install(site, x, building) {
  const tile = at(site, x, 8);
  Object.assign(tile, { terrain: 'floor', building, powered: true, hp: 100 });
  delete tile.machine;
  initializeStorage(tile);
  return tile;
}

function fixture(building = 'atmosphere') {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface;
  const machine = install(site, 8, building), depot = install(site, 10, 'stockpile'), old = at(site, 8, 10);
  const act = (id, tile, args) => {
    const r = executeAction(s, id, { site: site.id, ...positionOf(tile), ...args }, 'player');
    assert.ok(r.ok, r.message);
  };
  act('production.order', machine, { mode: 'depotSupply', limit: 3 });
  const link = (...stores) => act('production.links', machine, { inputs: null, outputs: stores.map(t => positionOf(t)) });
  const render = () => storageDetails(machine, s, site.id);
  const report = () => render().match(/<details data-panel-key="depot-supply-[^"]+" data-depot-supply>[\s\S]*?<\/details>/)[0];
  return { s, site, machine, depot, old, act, link, render, report };
}

test('only water and breathing mix producers offer depot refills at home and away', () => {
  const s = createGame(74219);
  for (const site of [s.sites.surface, s.sites.wreck]) {
    for (const building of ['iceProcessor', 'waterReclaimer', 'atmosphere', 'farm', 'refinery', 'scrubber']) {
      const html = storageDetails(install(site, 8, building), s, site.id);
      const eligible = ['iceProcessor', 'waterReclaimer', 'atmosphere'].includes(building);
      assert.equal(/<option value="depotSupply"[^>]*>Refill a depot<\/option>/.test(html), eligible);
      assert.doesNotMatch(html, /data-depot-supply>/);
    }
  }
});

test('selecting depot refill reveals the extra amount and preserves the entry', () => {
  const caption = {}, label = { querySelector: () => caption };
  const mode = { value: 'continuous' }, limit = { value: '17', closest: () => label };
  const form = { elements: { 'production-mode': mode, 'production-limit': limit } };
  syncProductionOrderForm(form);
  assert.ok(label.hidden);
  mode.value = 'depotSupply';
  syncProductionOrderForm(form);
  assert.equal(caption.textContent, 'Extra to keep at depot');
  assert.equal(label.hidden, false);
  assert.ok(limit.required && !limit.disabled);
  assert.equal(limit.value, '17');
});

test('an unbound order keeps its extra target and points to the existing route editor', () => {
  for (const building of ['waterReclaimer', 'iceProcessor']) {
    const { depot, old, link, render, report } = fixture(building);
    const html = render();
    assert.match(html, /<option value="depotSupply" selected>Refill a depot<\/option>/);
    assert.match(html, /Extra to keep at depot<\/span><input name="production-limit"[^>]*required min="0" max="1000" step="1" value="3"/);
    assert.equal(html.match(/data-production-links>/g)?.length, 1);
    assert.match(report(), /Choose one output depot/);
    assert.match(report(), /Extra water<\/dt><dd>3</);
    assert.match(report(), /Supply routes.*Chosen stores only/);
    assert.doesNotMatch(report(), /Target covered|Stored after claims/);
    link(depot, old);
    assert.match(report(), /Choose one output depot/);
    link(depot);
    assert.match(report(), /Refill a depot · 3 water to make/);
  }
});

test('a folded report separates protected stock, new scrubber requests and space-limited work', () => {
  const { s, site, depot, old, act, link, report } = fixture();
  link(depot);
  act('depot.reserve', depot, { resource: 'air', minimum: 2 });
  act('supply.crew_buffer', depot, { count: 1 });
  const before = JSON.stringify(s), html = report();
  assert.ok(JSON.stringify(s) === before);
  assert.match(html, /data-supply-depot="tile:surface:10:8">Floor 0 · 10 \/ 8/);
  assert.match(html, /Locked minimum<\/dt><dd>2</);
  assert.match(html, /Crew buffer<\/dt><dd>5</);
  assert.match(html, /Linked requests<\/dt><dd>0</);
  assert.match(html, /Refill a depot · 10 air to make/);
  add(depot.stock, extract(old.stock, { air: 10 }));
  assert.match(report(), /Target covered/);
  act('production.links', at(site, 7, 7), { inputs: [{ ...positionOf(depot), kind: 'stock' }], outputs: null });
  depot.storage.limits.air = 12;
  const limited = report();
  assert.match(limited, /Linked requests<\/dt><dd>10</);
  assert.match(limited, /Total target<\/dt><dd>20</);
  assert.match(limited, /Expected total<\/dt><dd>10</);
  assert.match(limited, /Shortfall<\/dt><dd>10</);
  assert.match(limited, /To make now<\/dt><dd>2</);
  depot.storage.limits.air = 10;
  assert.match(report(), /No free space/);
});

test('expected coverage includes finished and committed output before arrival', () => {
  const { machine, depot, old, link, report } = fixture();
  link(depot);
  add(machine.machine.output, extract(old.stock, { air: 1 }));
  machine.machine.batch = extract(old.stock, { water: 1 });
  const html = report();
  assert.match(html, /Stored after claims<\/dt><dd>0</);
  assert.match(html, /Finished output<\/dt><dd>1</);
  assert.match(html, /Planned output<\/dt><dd>10</);
  assert.match(html, /Expected total<\/dt><dd>11</);
  assert.match(html, /Target covered/);
});

test('held, refused and missing depots explain their blocker', () => {
  const { depot, act, link, report } = fixture();
  link(depot);
  act('depot.hold', depot, { resource: 'air', enabled: true });
  assert.match(report(), /Withdrawals held/);
  act('depot.hold', depot, { resource: 'air', enabled: false });
  act('depot.accept', depot, { resource: 'air', enabled: false });
  assert.match(report(), /Depot refuses air/);
  depot.building = null;
  assert.match(report(), /Depot missing/);
});
