import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { RECIPES } from '../src/data.js';
import { totalResources } from '../src/inventory.js';
import { extractionStockDemand } from '../src/extraction-stock.js';
import { extractionOrderStatus } from '../src/extraction-orders.js';
import { executeAction, createAgentInterface } from '../src/controls.js';
import { startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';

const source = { site: 'surface', x: 17, y: 14, z: 0 };
const policy = { resource: 'ore', target: 3 };
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
function act(s, id, args = {}) {
  const result = executeAction(s, id, args, 'test');
  assert.equal(result.ok, true, `${id}: ${result.message}`); return result;
}
function preparedSource() {
  const s = createGame(13, { regionSchema: 2 }), tile = at(s.sites.surface, source.x, source.y);
  assert.ok(!tile.building && ['ground', 'rock', 'ore'].includes(tile.terrain));
  // Declared finite seam; no inventory, worker, skill, clock or need grants.
  tile.deposit = { resource: 'ore', remaining: 12 };
  assert.equal(digest(deserialize(serialize(s))), digest(s)); return s;
}

test('stock extraction shared controls are strict, detached and labeled without resource grants', () => {
  const s = preparedSource(), api = createAgentInterface(() => s);
  assert.equal(TELEMETRY_VERSION, 108); assert.equal(api.observe().schemaVersion, 108);
  for (const id of ['extraction.configure', 'extraction.area']) {
    const schema = api.actions().find(action => action.id === id).parameters;
    assert.ok(schema.properties.mode.enum.includes('stock'));
    assert.equal(schema.properties.stock.additionalProperties, false);
  }
  const definition = api.definitions().extractionStock; definition.resources.push('food');
  assert.deepEqual(api.definitions().extractionStock.resources, ['ore', 'ice']);
  startRecording(s); const before = digest(s), quantities = totalResources(s);
  for (const stock of [undefined, null, {}, { resource: 'fuel', target: 3 }, { resource: 'ore', target: 0 },
    { resource: 'ore', target: 1.5 }, { resource: 'ore', target: 1001 }, { ...policy, extra: true }]) {
    assert.equal(executeAction(s, 'extraction.configure', { ...source, mode: 'stock', stock }, 'test').ok, false);
    assert.equal(digest(s), before);
  }
  assert.equal(executeAction(s, 'extraction.configure', { ...source, mode: 'stock', stock: policy, count: 1 }, 'test').ok, false);
  assert.equal(digest(s), before);
  const result = act(s, 'extraction.configure', { ...source, mode: 'stock', stock: policy, priority: 5 });
  assert.deepEqual(totalResources(s), quantities);
  const frozen = digest(s), view = api.observe(), entity = view.entities[result.order];
  assert.equal(entity.derived.stockDemand.target, 3); assert.equal(entity.derived.stockDemand.missing, 3);
  entity.stock.target = 999; entity.derived.stockDemand.coverage.stock = 999;
  assert.equal(digest(s), frozen);
  assert.ok(rows(s).some(row => row.changes?.some(change => change.system === 'extraction_orders')));
  assert.ok(rows(s).some(row => row.event?.id === 'extraction.order.configured'));
  assert.equal(digest(deserialize(serialize(s))), digest(s));
});

test('native finite stock extraction waits and resumes above a physical depot reserve within a fixed budget', () => {
  const s = preparedSource(), initial = serialize(s), plain = deserialize(initial), cap = 64;
  const initialOre = totalResources(s).ore || 0, actions = [], timeline = [];
  let continued = null, heldSave = null, reserved = false, orderId;
  startRecording(s, { maxRecords: 20000, maxBytes: 40_000_000 });
  function both(id, args) {
    const result = act(s, id, args); act(plain, id, args); if (continued) act(continued, id, args);
    actions.push({ id, args }); assert.equal(digest(s), digest(plain));
    if (continued) assert.equal(digest(s), digest(continued), 'saved waiting state continues exactly');
    return result;
  }
  try {
    for (const tile of s.sites.surface.tiles) if (tile.machine && !RECIPES[tile.building]?.lifeSupport) {
      both('production.enable', { site: 'surface', x: tile.x, y: tile.y, z: tile.z ?? 0, enabled: false });
    }
    orderId = both('extraction.configure', { ...source, mode: 'stock', stock: policy, priority: 5 }).order;
    for (let tick = 0; tick < cap; tick++) {
      both('simulation.step', { ticks: 1 });
      const record = s.extractionOrders.orders.find(record => record.id === orderId), depot = at(s.sites.surface, 8, 10);
      assert.ok(record.completed <= (reserved ? 2 : 1), 'satisfied usable target must not over-schedule mining');
      assert.ok(s.crew.every(c => c.health > 0));
      timeline.push({ tick: s.tick, completed: record.completed, job: record.jobId,
        depotOre: depot.stock.ore || 0, reserved, demand: extractionStockDemand(s, 'surface', policy) });
      if (!reserved && record.completed === 1 && (depot.stock.ore || 0) >= 3) {
        assert.equal(extractionOrderStatus(s, record).state, 'waiting_stock');
        heldSave = serialize(s); continued = deserialize(heldSave); assert.equal(digest(continued), digest(s));
        // Protect the physically mined/returned ore; no stock is created or consumed.
        both('depot.reserve', { site: 'surface', x: 8, y: 10, z: 0, resource: 'ore', minimum: 3 });
        assert.equal(extractionStockDemand(s, 'surface', policy).missing, 3); reserved = true;
      }
      if (reserved && record.completed === 2) break;
    }
    const record = s.extractionOrders.orders.find(record => record.id === orderId);
    assert.equal(reserved, true, `first batch did not reach its depot within the fixed ${cap}-tick cap`);
    assert.equal(record.completed, 2, `second mining batch unfinished within the fixed ${cap}-tick cap`);
    assert.equal(record.remaining, 2); assert.equal(record.enabled, true); assert.equal(record.jobId, null);
    assert.equal(extractionOrderStatus(s, record).state, 'waiting_stock');
    assert.equal(at(s.sites.surface, source.x, source.y).deposit.remaining, 6);
    assert.equal(totalResources(s).ore, initialOre + 6);
    assert.equal(at(s.sites.surface, 8, 10).storage.withdrawalReserves.ore, 3);
    const scheduled = rows(s).flatMap(row => row.event ? [row.event] : []).filter(event => event.id === 'extraction.order.scheduled' && event.order === orderId);
    assert.equal(scheduled.length, 2); assert.ok(scheduled.every(event => event.stockDemand.missing === 3));
    assert.equal(rows(s).at(-1).active, true, 'bounded trace must remain recorded');
    const replay = deserialize(initial);
    for (const row of rows(s).filter(row => row.kind === 'action.requested')) act(replay, row.action.id, row.action.args);
    assert.equal(digest(replay), digest(s)); assert.equal(digest(deserialize(serialize(s))), digest(s));
  } finally {
    const dir = process.env.SPACEFORTRESS_EXTRACTION_STOCK_EVIDENCE;
    if (dir) {
      mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/initial.json`, initial);
      writeFileSync(`${dir}/actions.json`, JSON.stringify(actions, null, 2) + '\n');
      writeFileSync(`${dir}/timeline.json`, JSON.stringify(timeline) + '\n');
      if (heldSave) writeFileSync(`${dir}/held.json`, heldSave);
      writeFileSync(`${dir}/terminal.json`, serialize(s));
      writeFileSync(`${dir}/result.json`, JSON.stringify({ tick: s.tick, cap, reserved, orderId,
        order: s.extractionOrders?.orders.find(record => record.id === orderId),
        limitation: 'Declared twelve-ore seam; native extraction/hauling and a player-configured reserve. No production consumption, full construction chain or sustained settlement claim.' }, null, 2) + '\n');
    }
  }
});
