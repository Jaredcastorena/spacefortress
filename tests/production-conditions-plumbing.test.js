import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { extract, initializeStorage, totalResources } from '../src/inventory.js';
import { refreshPower } from '../src/power.js';
import { loadWater } from '../src/water-thermal.js';
import { initializePlumbingTile, newWaterPipe, waterNode, operatePlumbing, plumbingStatus } from '../src/plumbing.js';

// Synthetic adapter check: existing paid-pipe construction is covered elsewhere.
test('the shared start-condition demand also gates piped refill without discarding delivered water', () => {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface;
  for (const tile of site.tiles) if (tile.machine) tile.machine.enabled = false;
  for (let y = 9; y <= 11; y++) for (let x = 8; x <= 12; x++) at(site, x, y).cable = { enabled: true, hp: 100 };
  const install = (building, x, y) => {
    const tile = at(site, x, y); assert.equal(tile.building, null);
    tile.building = building; tile.hp = 100; initializeStorage(tile); initializePlumbingTile(tile); return tile;
  };
  const source = at(site, 10, 10); source.waterPipe = newWaterPipe();
  const outlet = install('waterOutlet', 11, 9), target = install('farm', 12, 9);
  assert.ok(extract(at(site, 8, 10).stock, { water: 2 }));
  loadWater(site, waterNode(source), 2); site.plumbing.loaded += 2;
  const before = totalResources(s).water;
  const condition = amount => assert.equal(executeAction(s, 'production.conditions', {
    site: 'surface', x: 12, y: 9, conditions: [{ resource: 'alloy', operator: 'at_least', amount }],
  }).ok, true);
  const run = () => { refreshPower(s, site); operatePlumbing(s); };
  condition(37); run();
  assert.equal(plumbingStatus(s, site, outlet).desiredCapacity, 0);
  assert.equal(target.machine.input.water || 0, 0); assert.equal(waterNode(source).water, 2);
  condition(36); run();
  assert.equal(target.machine.input.water, 0.5); assert.equal(waterNode(source).water, 1.5);
  condition(37); run();
  assert.equal(target.machine.input.water, 0.5); assert.equal(waterNode(source).water, 1.5);
  assert.ok(Math.abs(totalResources(s).water - before) < 1e-8);
});
