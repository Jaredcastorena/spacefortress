import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, serialize, deserialize, step } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { totalResources, extract, add } from '../src/inventory.js';
import { positionOf } from '../src/spatial.js';
import { jobSupplyCandidate, assistJobSupplies, fetchMaterials } from '../src/construction.js';
import { supplyRunStatus } from '../src/supply-runs.js';
import { flightAirBudget } from '../src/workshop-supplies.js';
import { observe, startRecording, stopRecording, exportRecording, systemFor } from '../src/telemetry.js';

const game = () => createGame(74219, { regionSchema: 2 });
const command = (s, id, args) => {
  const result = executeAction(s, id, args, 'player');
  assert.equal(result.ok, true, result.message);
};
const configure = s => command(s, 'supply.policy.configure', { site: 'wreck', crewIds: ['crew-2', 'crew-4'],
  targets: { alloy: 1 }, homeReserve: {}, interval: 20, enabled: true });
const reserve = (s, minimum) => command(s, 'depot.reserve', { site: 'surface', x: 8, y: 10, z: 0, resource: 'air', minimum });
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);

test('standing flight air tracks current reachable stock, independent of observation and reload', () => {
  const s = game();
  assert.equal(flightAirBudget(s), null);
  configure(s);
  assert.equal(flightAirBudget(s), null);
  step(s);
  assert.equal(s.supplyRun.phase, 'loading');
  const before = serialize(s), budget = flightAirBudget(s), observed = observe(s).entities.colony.derived.supplyRun;
  assert.ok(budget.remaining >= 10 && budget.shortfall === 0);
  assert.deepEqual(observed.airBudget, budget);
  observed.airBudget.remaining = -1;
  assert.deepEqual(supplyRunStatus(s).airBudget, budget);
  assert.ok(serialize(s) === before);
  assert.deepEqual(flightAirBudget(deserialize(before)), budget);
  startRecording(s);
  reserve(s, 160);
  const shortage = flightAirBudget(s);
  assert.equal(shortage.reachable, 0);
  assert.equal(shortage.shortfall, shortage.remaining);
  assert.equal(systemFor('colony', ['derived', 'supplyRun', 'airBudget', 'shortfall']), 'flight_service');
  assert.ok(rows(s).some(row => row.changes?.some(c => c.system === 'flight_service' && c.path.at(-1) === 'shortfall')));
  stopRecording(s);
  command(s, 'supply.policy.enable', { policy: s.supplyPolicies.orders[0].id, enabled: false });
  assert.equal(flightAirBudget(s), null);
  assert.equal(Object.hasOwn(supplyRunStatus(s), 'airBudget'), false);
});

// Isolate competing claims during preparation without running a flight.
function preparing() {
  const s = game(), site = s.sites.surface, depot = at(site, 8, 10), scrubber = at(site, 7, 7);
  configure(s);
  reserve(s, depot.stock.air - 14);
  const crew = ['crew-2', 'crew-4'];
  s.supplyRun = { id: 'supply-9', phase: 'preparing', site: 'wreck', crewIds: crew, items: { alloy: 1 } };
  s.supplyPolicies.orders[0].runId = s.supplyRun.id;
  s.departure = { site: 'wreck', crew, stage: 'loading', target: { air: 11, food: 2, fuel: 2 } };
  return { s, site, depot, scrubber, c: s.crew[0] };
}

test('a scrubber pickup reduces available stock once, then becomes carried and delivered air', () => {
  const { s, depot, scrubber, c } = preparing();
  const destination = { kind: 'input', target: positionOf(scrubber) };
  const check = expected => {
    const b = flightAirBudget(s);
    assert.deepEqual([b.reachable, b.lifeSupportIncoming, b.lifeSupportMissing, b.shortfall, b.afterRefillShortfall], expected);
  };
  const stock = totalResources(s);
  check([14, 0, 10, 0, 7]);
  c.intent = { type: 'haul', target: positionOf(depot), source: 'stock', items: { air: 6 }, destination };
  check([8, 6, 0, 3, 3]);
  c.carry = extract(depot.stock, { air: 6 });
  c.delivery = destination;
  check([8, 6, 0, 3, 3]);
  add(scrubber.machine.input, c.carry);
  c.intent = c.carry = c.delivery = null;
  check([8, 0, 0, 3, 3]);
  assert.deepEqual(totalResources(s), stock);
});

test('a conditional home refill respects the recipe threshold, enabled state and held stock', () => {
  const { s, scrubber, depot } = preparing();
  scrubber.machine.input = { air: 5.01 };
  assert.equal(flightAirBudget(s).lifeSupportMissing, 0);
  scrubber.machine.input.air = 5;
  assert.equal(flightAirBudget(s).afterRefillShortfall, 2);
  scrubber.machine.enabled = false;
  assert.equal(flightAirBudget(s).afterRefillShortfall, 0);
  scrubber.machine.enabled = true;
  reserve(s, depot.stock.air);
  const b = flightAirBudget(s);
  assert.equal(b.afterRefillShortfall, b.remaining);
  assert.equal(b.shortfall, b.remaining);
});

test('the flight counts its real loading parcels, never the quoted cost or outbound freight', () => {
  const { s, depot, c } = preparing();
  const job = { id: 'job-21', site: 'surface', kind: 'loadShuttle', cost: { air: 11 },
    sources: [{ items: extract(depot.stock, { air: 8 }) }], materials: {} };
  s.jobs.push(job);
  s.shuttle.freight = { air: 11 };
  const paid = flightAirBudget(s);
  assert.deepEqual([paid.committed, paid.remaining, paid.reachable, paid.shortfall, paid.afterRefillShortfall], [8, 3, 6, 0, 3]);
  c.carry = extract(job.sources[0].items, { air: 6 });
  c.delivery = { kind: 'job', job: job.id };
  assert.deepEqual(flightAirBudget(s), paid);
  add(job.materials, c.carry);
  c.carry = c.delivery = null;
  assert.deepEqual(flightAirBudget(s), paid);
  add(s.shuttle.supplies, job.materials);
  add(s.shuttle.supplies, job.sources[0].items);
  s.jobs.pop();
  const aboard = flightAirBudget(s);
  assert.deepEqual([aboard.aboard, aboard.committed, aboard.remaining], [8, 0, 3]);
  s.departure.target.air++;
  assert.equal(flightAirBudget(s).remaining, 4);
  s.supplyRun.phase = 'outbound';
  assert.equal(flightAirBudget(s), null);
});

function pickup(units = 6) {
  const s = game(), site = s.sites.surface;
  command(s, 'freight.load', { items: { alloy: units } });
  command(s, 'logistics.assistance', { enabled: true, scope: 'shuttle' });
  const job = s.jobs.find(j => j.kind === 'loadCargo'), helper = s.crew[0], loader = s.crew[4];
  const position = positionOf(at(site, 8, 10));
  Object.assign(helper, position);
  Object.assign(loader, position, { job: job.id });
  job.worker = loader.id;
  return { s, job, site, helper, loader, candidate: () => jobSupplyCandidate(s, helper, site, new Map()) };
}

test('a present loader takes the last load without a helper causing a second trip', () => {
  const { s, job, site, helper, loader, candidate } = pickup();
  loader.x++;
  const stale = candidate();
  assert.equal(stale?.jobId, job.id);
  loader.x--;
  const before = serialize(s), stock = totalResources(s);
  assert.equal(candidate(), null);
  assert.equal(assistJobSupplies(s, helper, site, stale, new Map()), false);
  assert.ok(serialize(s) === before);
  startRecording(s);
  fetchMaterials(s, loader, job, site);
  assert.equal(loader.carry.alloy, 6);
  assert.equal(totalResources(s).alloy, stock.alloy);
  const e = rows(s).find(r => r.event?.id === 'job.supply.picked_up').event;
  assert.deepEqual([e.actor, e.role, e.sourceRemaining], [loader.id, 'assigned', 0]);
  stopRecording(s);
});

test('two loads allow a helper pickup and leave the last load for the assigned worker', () => {
  const { s, site, job, helper, loader, candidate } = pickup(12);
  startRecording(s);
  assert.equal(assistJobSupplies(s, helper, site, candidate(), new Map()), true);
  assert.equal(helper.carry.alloy, 6);
  const other = s.crew[1];
  Object.assign(other, positionOf(loader));
  assert.equal(jobSupplyCandidate(s, other, site, new Map()), null);
  fetchMaterials(s, loader, job, site);
  assert.deepEqual(rows(s).filter(r => r.event?.id === 'job.supply.picked_up')
    .map(r => [r.event.role, r.event.sourceRemaining]), [['helper', 6], ['assigned', 0]]);
  stopRecording(s);
});

test('no pickup priority for absent, unavailable or already processed workers or broad assistance', () => {
  const { s, job, loader, candidate } = pickup();
  for (const change of [{ x: 11 }, { z: 1 }, { job: null }, { energy: 0 }, { carry: { alloy: 1 } },
    { airlockTraversal: {} }, { oxygen: 0 }, { intent: { type: 'haul' } }]) {
    const saved = { ...loader };
    Object.assign(loader, change);
    assert.equal(candidate()?.jobId, job.id, JSON.stringify(change));
    for (const key of Object.keys(change)) loader[key] = saved[key];
  }
  s.crew.reverse();
  assert.equal(candidate()?.jobId, job.id);
  s.crew.reverse();
  command(s, 'logistics.assistance', { enabled: true });
  assert.equal(candidate()?.jobId, job.id);
});
