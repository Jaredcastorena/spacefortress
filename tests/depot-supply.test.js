import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, serialize } from '../src/simulation.js';
import { createAgentInterface } from '../src/controls.js';
import { add, extract, initializeStorage } from '../src/inventory.js';
import { positionOf } from '../src/spatial.js';
import { inputBatchesWanted, productionBlock } from '../src/production.js';
import { depotSupplyDemand } from '../src/workshop-supplies.js';
import { crewBufferStatus } from '../src/crew-buffer.js';
import { drinkFromTile } from '../src/hydration.js';
import { refillSuitFromSupply } from '../src/suit-supply.js';
import { exportRecording, startRecording, stopRecording } from '../src/telemetry.js';

function setup() {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface;
  const api = createAgentInterface(() => s);
  const install = (x, building) => {
    const tile = at(site, x, 8);
    Object.assign(tile, { terrain: 'floor', building, hp: 100, powered: true });
    initializeStorage(tile);
    return tile;
  };
  const processor = install(8, 'atmosphere'), ice = install(9, 'iceProcessor');
  const depot = install(10, 'stockpile'), reclaimer = install(11, 'waterReclaimer');
  const store = at(site, 8, 10), scrubber = at(site, 7, 7);
  const act = (tile, id, args) => {
    const result = api.act(id, { site: site.id, ...positionOf(tile), ...args });
    assert.ok(result.ok, result.message);
  };
  const links = (t, inputs, outputs) => act(t, 'production.links', {
    inputs: inputs?.map(tile => ({ ...positionOf(tile), kind: 'stock' })) ?? null,
    outputs: outputs?.map(positionOf) ?? null,
  });
  const set = (t, limit) => act(t, 'production.order', { mode: 'depotSupply', limit });
  const forecast = t => depotSupplyDemand(s, site.id, t);
  const batches = t => inputBatchesWanted(s, site, t);
  return { s, api, site, processor, ice, reclaimer, depot, store, scrubber, links, act, set, forecast, batches };
}

test('personal drinking and suit refills wake production with no workshop requests', () => {
  const { s, site, processor, reclaimer, store, depot, links, act, set, forecast, batches } = setup();
  add(depot.stock, extract(store.stock, { water: 2, air: 5 }));
  act(depot, 'depot.reserve', { resource: 'water', minimum: 1 });
  act(depot, 'supply.crew_buffer', { count: 1 });
  for (const t of [processor, reclaimer]) {
    links(t, null, [depot]);
    set(t, 0);
    assert.equal(batches(t), 0);
  }
  const c = Object.assign(s.crew[0], positionOf(depot), { hydration: 20, oxygen: 60 });
  const { resources } = crewBufferStatus(s, site.id, depot);
  assert.deepEqual([resources.water.haulable, resources.air.haulable], [0, 0]);
  assert.equal(drinkFromTile(s, c, site, depot).amount, 0.25);
  assert.equal(refillSuitFromSupply(s, site, c, depot), true);
  const water = forecast(reclaimer), air = forecast(processor);
  assert.deepEqual([water.minimum, water.crew, water.requests, water.available, water.missing], [1, 1, 0, 1.75, 0.25]);
  assert.equal(air.missing, 5 - (depot.stock.air || 0));
  assert.deepEqual([batches(reclaimer), batches(processor)], [1, 1]);
  assert.deepEqual([store.stock.water, store.stock.air], [38, 155]);
});

test('one depot supports nested water and air orders without a cycle or a second claim on stock', () => {
  const { s, api, ice, processor, depot, store, scrubber, act, links, set, forecast } = setup();
  links(ice, null, [depot]);
  links(processor, [depot], [depot]);
  links(scrubber, [depot], null);
  set(processor, 0);
  set(ice, 2);
  assert.deepEqual([forecast(processor).required, forecast(ice).required], [10, 3]);
  startRecording(s);
  act(depot, 'supply.crew_buffer', { count: 1 });
  assert.deepEqual([forecast(processor).required, forecast(ice).required], [15, 5]);
  const before = serialize(s);
  const view = api.observe().entities['tile:surface:9:8'].derived.production.depotSupply;
  assert.deepEqual(view, forecast(ice));
  view.crew = 99;
  assert.equal(forecast(ice).crew, 1);
  assert.ok(serialize(s) === before);
  links(processor, [depot, store], [depot]);
  assert.equal(forecast(ice).required, 3);
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse);
  stopRecording(s);
  assert.equal(rows.at(-1).reason, null);
  const changes = rows.flatMap(row => row.changes || []).filter(c => c.system === 'depot_supply');
  assert.ok(changes.some(c => c.entity === 'tile:surface:9:8' && c.path.at(-1) === 'requests' && c.value === 2));
  assert.ok(changes.some(c => c.entity === 'tile:surface:8:8' && c.path.at(-1) === 'crew' && c.value === 5));
});

test('shared outlet counts one operation or paid batch and subtracts its space once', () => {
  const { s, ice, reclaimer, store, depot, act, links, set, forecast, batches } = setup();
  for (const t of [ice, reclaimer]) {
    links(t, null, [depot]);
    set(t, 3);
  }
  act(depot, 'depot.limit', { resource: 'water', limit: 3 });
  const check = (promised, space) => {
    const d = forecast(ice);
    assert.deepEqual([d.promised, d.space, d.missing], [promised, space, space]);
  };
  check(0, 3);
  s.jobs.push({ kind: 'operate', site: 'surface', ...positionOf(reclaimer), sources: [] });
  check(0.5, 2.5);
  reclaimer.machine.batch = { waste: 1 };
  check(0.5, 2.5);
  add(ice.machine.output, extract(store.stock, { water: 2 }));
  check(0.5, 0.5);
  assert.equal(batches(ice), 1);
  links(reclaimer, null, [store]);
  check(0, 1);
});

test('output, depot delivery and onward input each count a moving water parcel once', () => {
  const { s, ice, processor, store, depot, act, links, set, forecast } = setup();
  const c = s.crew[0];
  links(ice, null, [depot]);
  links(processor, [depot], null);
  set(ice, 1);
  act(depot, 'depot.limit', { resource: 'water', limit: 4 });
  add(ice.machine.output, extract(store.stock, { water: 2 }));
  const check = (output, transit, available, requests, space) => {
    const d = forecast(ice);
    assert.deepEqual([d.output, d.transit, d.available, d.requests, d.space, d.missing],
      [output, transit, available, requests, space, 1]);
  };
  const claim = (source, t, kind, dest) => {
    c.intent = { type: 'haul', source, target: positionOf(t), items: { water: 2 },
      destination: { kind, target: positionOf(dest) } };
  };
  const pickup = inventory => {
    c.carry = extract(inventory, { water: 2 });
    c.delivery = c.intent.destination;
    c.intent = null;
  };
  const deliver = inventory => {
    add(inventory, c.carry);
    c.carry = c.delivery = null;
  };
  check(2, 0, 0, 2, 2);
  claim('output', ice, 'stock', depot);
  check(0, 2, 0, 2, 2);
  pickup(ice.machine.output);
  check(0, 2, 0, 2, 2);
  deliver(depot.stock);
  check(0, 0, 2, 2, 2);
  claim('stock', depot, 'input', processor);
  check(0, 0, 0, 0, 2);
  pickup(depot.stock);
  check(0, 0, 0, 0, 4);
  deliver(processor.machine.input);
  check(0, 0, 0, 0, 4);
});

test('a lost outlet stops new work while a paid batch can finish', () => {
  const { s, site, processor, store, depot, act, links, set, forecast, batches } = setup();
  set(processor, 12);
  for (const outlets of [null, [], [depot, store]]) {
    links(processor, null, outlets);
    assert.equal(forecast(processor).blocked, 'choose_depot');
    assert.equal(batches(processor), 0);
  }
  links(processor, null, [depot]);
  for (const [id, args, reason] of [
    ['depot.hold', { enabled: true }, 'withdrawal_hold'],
    ['depot.accept', { enabled: false }, 'not_accepted'],
    ['depot.limit', { limit: 0 }, 'full'],
  ]) {
    act(depot, id, { resource: 'air', ...args });
    assert.equal(forecast(processor).blocked, reason);
    assert.equal(batches(processor), 0);
    act(depot, id, { resource: 'air', ...(id === 'depot.limit' ? { limit: null } : { enabled: !args.enabled }) });
  }
  assert.equal(batches(processor), 2);
  processor.machine.batch = extract(store.stock, { water: 1 });
  depot.building = null;
  assert.equal(forecast(processor).blocked, 'missing_depot');
  assert.equal(batches(processor), 0);
  assert.equal(productionBlock(s, site, processor), null);
});
