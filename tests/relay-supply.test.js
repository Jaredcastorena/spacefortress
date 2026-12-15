import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { totalResources } from '../src/inventory.js';
import { executeAction } from '../src/controls.js';
import { supplyPolicyPreview } from '../src/supply-stock.js';
import { createRelayColony, relayOrders } from '../tools/relay-supply.mjs';

test('the relay opening replays with agent controls and uses only starter resources', () => {
  const replay = createGame(74219, { regionSchema: 2 });
  const initial = totalResources(replay);
  const opening = createRelayColony();
  const orders = relayOrders();
  assert.equal(orders.length, 9);
  for (const { id, args } of orders) {
    const result = executeAction(replay, id, args, 'agent');
    assert.ok(result.ok, id + ': ' + result.message);
  }
  assert.equal(opening.tick, 0);
  assert.deepEqual(totalResources(opening), initial);
  assert.ok(serialize(opening) === serialize(replay), 'exact player and agent parity');
  assert.deepEqual(opening.jobs.map(j => [j.kind, j.building, j.cost]),
    [['build', 'battery', { alloy: 4, components: 1 }]]);
});

test('a reloaded opening has an unstarted route, a paid battery job and night settings', () => {
  const s = deserialize(serialize(createRelayColony()));
  const tile = (x, y) => at(s.sites.surface, x, y);
  assert.equal(tile(10, 12).doorMode, 'quick');
  assert.equal(tile(7, 7).machine.meteredAir, true);
  assert.notEqual(tile(12, 8).building, 'battery');
  assert.equal(s.jobs[0].building, 'battery');
  for (const t of [tile(7, 9), tile(13, 10)]) {
    assert.equal(t.machine.daylightOnly, true);
    assert.equal(t.machine.productionStandby, true);
  }
  assert.equal(s.jobSupplyAssistance, true);
  assert.equal(s.jobSupplyScope, 'shuttle');
  const [route] = s.supplyPolicies.orders;
  assert.equal(route.site, 'wreck');
  assert.equal(route.completed, 0);
  assert.equal(route.runId, null);
  assert.ok(route.enabled && route.prepareNext && route.protectServiceReserve);
  assert.deepEqual(route.crewIds, ['crew-2', 'crew-4']);
  assert.deepEqual(route.targets, { air: 25, food: 2, water: 2, components: 1 });
  assert.deepEqual(route.homeReserve, { air: 30, food: 8, fuel: 4 });
  assert.equal(route.interval, 60);
  assert.deepEqual(supplyPolicyPreview(s, route).manifest, { air: 18 });
});

test('the relay generator writes the opening once and refuses to overwrite it', t => {
  const dir = mkdtempSync(join(tmpdir(), 'relay-save-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'relay colony.json');
  const tool = fileURLToPath(new URL('../tools/relay-supply.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8' });
  assert.match(run().stderr, /Usage:/);
  const first = run(file);
  assert.equal(first.status, 0, first.stderr);
  const original = readFileSync(file, 'utf8');
  assert.ok(original === serialize(createRelayColony()), 'portable opening save');
  const second = run(file);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /already exists/);
  assert.ok(readFileSync(file, 'utf8') === original);
});
