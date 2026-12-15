import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, order, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { add, extract, initializeStorage } from '../src/inventory.js';
import { inputBatchesWanted } from '../src/production.js';
import { positionOf, tileEntityId } from '../src/spatial.js';
import { lifeSupportSupplyDemand } from '../src/workshop-supplies.js';

const stock = tile => ({ ...positionOf(tile), kind: 'stock' });
const moveAir = (from, to, air) => add(to, extract(from, { air }));
function act(s, id, args) {
  const result = executeAction(s, id, args, 'test');
  assert.ok(result.ok, result.message);
}

function fixture(id = 'surface') {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites[id];
  function install(x, building) {
    const t = at(site, x, 8);
    Object.assign(t, { building, terrain: 'floor', powered: true, hp: 100 });
    delete t.machine;
    initializeStorage(t);
    return t;
  }
  const air = install(8, 'atmosphere'), depot = install(10, 'stockpile');
  const home = at(s.sites.surface, 8, 10);
  const other = id === 'surface' ? home : install(9, 'stockpile');
  const scrubber = id === 'surface' ? at(site, 7, 7) : install(7, 'scrubber');
  const set = (t, action, args) => act(s, action, { site: id, ...positionOf(t), ...args });
  const link = (t, inputs, outputs) => set(t, 'production.links', { inputs, outputs });
  const demand = ignore => lifeSupportSupplyDemand(s, id, air, ignore);
  const batches = () => inputBatchesWanted(s, site, air);
  link(air, null, [positionOf(depot)]);
  link(scrubber, [stock(depot)], null);
  set(air, 'production.order', { mode: 'air', limit: 0 });
  return { s, id, home, other, air, depot, scrubber, install, set, link, demand, batches };
}

test('an exclusive scrubber sees its empty depot even with abundant unrelated air at home', () => {
  const { s, id, other, air, depot, scrubber, link, demand, batches } = fixture();
  const saved = serialize(s), d = demand();
  assert.deepEqual([d.available, d.requests, d.flight.missing, d.missing, batches()], [160, 10, 0, 10, 1]);
  assert.deepEqual(d.route, {
    depot: tileEntityId(id, depot.x, depot.y, depot.z), requests: 10, available: 0,
    minimumGap: 0, transit: 0, output: 0, promised: 0, missing: 10, blocked: null,
  });
  assert.ok(serialize(s) === saved, 'quoting demand leaves inventory and orders unchanged');
  for (const inputs of [[stock(depot), stock(other)], [stock(other)], [], null]) {
    link(scrubber, inputs, null);
    assert.equal(demand().missing, 0);
  }
  link(scrubber, [stock(depot)], null);
  for (const outputs of [[positionOf(depot), positionOf(other)], [], null]) {
    link(air, null, outputs);
    const shared = demand();
    assert.equal(shared.route, undefined);
    assert.equal(shared.missing, 0);
  }
});

test('remote demand follows local links, the five-unit refill threshold and the site reserve', () => {
  const { home, other, air, scrubber, set, demand, batches } = fixture('wreck');
  moveAir(home.stock, other.stock, 25);
  set(air, 'production.order', { mode: 'air', limit: 3 });
  const d = demand();
  assert.ok(!Object.hasOwn(d, 'flight'));
  assert.deepEqual([d.available, d.required, d.route.requests, d.missing], [25, 13, 10, 10]);
  moveAir(other.stock, scrubber.machine.input, 5);
  assert.equal(demand().missing, 5);
  moveAir(other.stock, scrubber.machine.input, 0.25);
  assert.equal(demand().missing, 0);
  set(other, 'depot.hold', { resource: 'air', enabled: true });
  assert.equal(demand().missing, 3);
  moveAir(scrubber.machine.input, other.stock, 5.25);
  assert.deepEqual([demand().missing, batches()], [13, 2]);
});

test('the withdrawal minimum and crew buffer add once, subject to linked depot limits and holds', () => {
  const { other, depot, set, demand, batches } = fixture();
  const policy = (key, args) => set(depot, 'depot.' + key, { resource: 'air', ...args });
  moveAir(other.stock, depot.stock, 3);
  policy('reserve', { minimum: 2 });
  set(depot, 'supply.crew_buffer', { count: 1 });
  const check = (gap, available, missing) => {
    const d = demand();
    assert.deepEqual([d.route.minimumGap, d.route.available, d.route.missing, d.missing], [gap, available, missing, missing]);
  };
  check(4, 0, 14);
  moveAir(other.stock, depot.stock, 6);
  check(0, 2, 8);
  policy('limit', { limit: 12 });
  check(0, 2, 3);
  const blocked = reason => {
    const d = demand();
    assert.deepEqual([d.route.requests, d.route.blocked, d.route.missing, batches()], [10, reason, 0, 0]);
  };
  policy('limit', { limit: 9 });
  blocked('full');
  policy('limit', { limit: null });
  policy('hold', { enabled: true });
  blocked('withdrawal_hold');
  policy('hold', { enabled: false });
  policy('accept', { enabled: false });
  blocked('not_accepted');
  depot.building = null;
  blocked('missing_depot');
});

test('a route does not charge twice for the same site and flight requirements or suppress them when blocked', () => {
  const { s, other, depot, set, demand, batches } = fixture();
  set(other, 'depot.reserve', { resource: 'air', minimum: 160 });
  assert.equal(demand().missing, 10);
  act(s, 'supply.policy.configure', {
    site: 'wreck', crewIds: ['crew-2', 'crew-4'], targets: { alloy: 1 }, homeReserve: {}, interval: 5, enabled: true,
  });
  const d = demand();
  assert.deepEqual([d.route.missing, d.flight.missing, d.required, d.missing], [10, 10, 20, 20]);
  set(depot, 'depot.hold', { resource: 'air', enabled: true });
  const held = demand();
  assert.deepEqual([held.route.blocked, held.route.missing, held.missing, batches()], ['withdrawal_hold', 0, 20, 2]);
});

test('two scrubbers share one forecast per linked batch and its remaining delivery space', () => {
  const { s, id, install, depot, other, set, link, demand } = fixture();
  const second = install(9, 'atmosphere'), consumer = install(11, 'scrubber');
  link(consumer, [stock(depot)], null);
  link(second, null, [positionOf(depot)]);
  assert.equal(demand().missing, 20);
  second.machine.input = extract(other.stock, { water: 1 });
  const queued = order(s, id, second.x, second.y, 'operate', 'atmosphere', 0);
  assert.ok(queued.ok, queued.message);
  assert.equal(demand().route.promised, 10);
  assert.equal(demand(second).route.promised, 0);
  second.machine.batch = extract(second.machine.input, { water: 1 });
  assert.equal(demand(second).route.promised, 10);
  assert.equal(demand().missing, 10);
  set(depot, 'depot.limit', { resource: 'air', limit: 14 });
  assert.equal(demand().missing, 4);
  link(second, null, [positionOf(other)]);
  const d = demand();
  assert.deepEqual([d.coverage.promised, d.route.promised, d.missing], [10, 0, 14]);
});

test('one parcel counts once from producer output through pickup, storage and scrubber delivery', () => {
  const { s, air, depot, other, scrubber, demand } = fixture(), crew = s.crew[0];
  function check(output, transit, available, requests = 10) {
    const { route, missing } = demand();
    assert.deepEqual([route.output, route.transit, route.available, route.requests, route.missing, missing],
      [output, transit, available, requests, 5, 5]);
  }
  const pickup = (source, tile, kind, target) => {
    crew.intent = { type: 'haul', source, target: positionOf(tile), items: { air: 5 }, destination: { kind, target: positionOf(target) } };
  };
  const carry = from => {
    crew.carry = extract(from, { air: 5 });
    crew.delivery = crew.intent.destination;
    crew.intent = null;
  };
  const deliver = to => {
    add(to, crew.carry);
    crew.carry = crew.delivery = null;
  };
  moveAir(other.stock, air.machine.output, 5);
  check(5, 0, 0);
  pickup('output', air, 'stock', depot);
  check(0, 5, 0);
  carry(air.machine.output);
  check(0, 5, 0);
  deliver(depot.stock);
  check(0, 0, 5);
  pickup('stock', depot, 'input', scrubber);
  check(0, 0, 0, 5);
  carry(depot.stock);
  check(0, 0, 0, 5);
  deliver(scrubber.machine.input);
  check(0, 0, 0, 5);
});
