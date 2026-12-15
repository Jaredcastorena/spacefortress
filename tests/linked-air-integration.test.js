import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, serialize } from '../src/simulation.js';
import { createAgentInterface } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { positionOf } from '../src/spatial.js';
import { startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

test('linking the scrubber wakes the upstream water order and records changes to the depot route', () => {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface;
  const api = createAgentInterface(() => s);
  const install = (x, building) => {
    const t = Object.assign(at(site, x, 8), { terrain: 'floor', building, powered: true, hp: 100 });
    initializeStorage(t);
    return t;
  };
  const processor = install(8, 'atmosphere'), melt = install(9, 'iceProcessor'), depot = install(10, 'stockpile');
  const act = (id, tile, args) => {
    const r = api.act(id, { site: site.id, ...positionOf(tile), ...args });
    assert.ok(r.ok, r.message);
  };
  act('production.enable', at(site, 7, 9), { enabled: false });
  act('production.order', melt, { mode: 'water', limit: 0 });
  act('production.order', processor, { mode: 'air', limit: 0 });
  act('depot.reserve', at(site, 8, 10), { resource: 'water', minimum: 40 });
  assert.equal(api.definitions().lifeSupportSupply.schema, 2);
  const budgets = () => {
    const { entities } = api.observe();
    const air = entities['tile:surface:8:8'].derived.production.lifeSupportSupply;
    const water = entities['tile:surface:9:8'].derived.production.workshopWater;
    return [air.missing, water.missing, air.route?.blocked];
  };
  startRecording(s);
  act('production.links', processor, { inputs: null, outputs: [positionOf(depot)] });
  assert.deepEqual(budgets(), [0, 0, null]);
  act('production.links', at(site, 7, 7), { inputs: [{ ...positionOf(depot), kind: 'stock' }], outputs: null });
  assert.deepEqual(budgets(), [10, 1, null]);
  const before = serialize(s);
  api.observe().entities['tile:surface:8:8'].derived.production.lifeSupportSupply.route.missing = 99;
  assert.equal(api.observe().entities['tile:surface:8:8'].derived.production.lifeSupportSupply.route.missing, 10);
  assert.ok(before === serialize(s));
  act('depot.hold', depot, { resource: 'air', enabled: true });
  assert.deepEqual(budgets(), [0, 0, 'withdrawal_hold']);
  act('depot.hold', depot, { resource: 'air', enabled: false });
  assert.deepEqual(budgets(), [10, 1, null]);
  act('production.links', processor, { inputs: null, outputs: null });
  assert.deepEqual(budgets(), [0, 0, undefined]);
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse);
  stopRecording(s);
  assert.equal(rows.at(-1).reason, null);
  const route = rows.flatMap(r => r.changes || []).filter(c => c.system === 'life_support_route');
  assert.ok(route.every(c => c.entity === 'tile:surface:8:8'));
  assert.equal(route[0].op, 'add');
  assert.equal(route[0].value.depot, 'tile:surface:10:8');
  assert.ok(route.some(c => c.path.at(-1) === 'blocked' && c.value === 'withdrawal_hold'));
  assert.equal(route.at(-1).op, 'remove');
  assert.equal(at(site, 8, 10).stock.air, 160);
});
