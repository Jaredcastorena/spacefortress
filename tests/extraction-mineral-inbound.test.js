import test from 'node:test';
import assert from 'node:assert/strict';
import { inboundSupplyCounts } from '../src/supply-stock.js';
import { assayedOre } from '../src/ore-lots.js';

const pure = amount => assayedOre('miststone', amount);
const mixed = amount => ({ ore: amount, _ore: { miststone: amount / 2, starfall: amount / 2 } });
const inbound = (s, site) => inboundSupplyCounts(s, site, 'miststone').ore;

// Physical snapshots of one freight job. The cost, future pickup, unrelated
// carrier and mission salvage own none of its five inbound units.
function fixture(site, kind) {
  const job = {
    id: 'job-1', kind, site, cost: { ore: 5, ice: 3 },
    materials: { ...pure(1.25), ice: 1 },
    sources: [
      { kind: kind === 'unloadCargo' ? 'freight' : 'stock', items: pure(2.5) },
      { kind: 'drop', items: pure(0.25) },
      { kind: 'drop', items: { ice: 2 } },
    ],
  };
  return {
    jobs: [job], shuttle: { freight: {} }, mission: { cargo: pure(2) },
    crew: [
      { carry: pure(1), delivery: { kind: 'job', job: job.id } },
      { carry: pure(1), delivery: { kind: 'job', job: 'job-2' } },
      { intent: { type: 'haul', items: { ore: 1 } } },
    ],
  };
}

test('a split native unload counts each physical owner once even without a supply run', () => {
  const s = fixture('surface', 'unloadCargo');
  s.jobs[0].cost.ore = 15;
  const before = structuredClone(s);
  assert.equal(inbound(s, 'surface'), 5);
  assert.equal(inbound(s, 'wreck'), 0);
  assert.equal(inboundSupplyCounts(s, 'surface', 'emberite').ore, 0);
  assert.deepEqual(inboundSupplyCounts(s, 'surface', 'miststone'), inboundSupplyCounts(s, 'surface'));
  assert.deepEqual(s, before);
});

test('no pure slice of a blended job is credited, including a pooled recovery source or different carried grade', () => {
  for (const replace of [
    s => { s.jobs[0].materials = { ...mixed(1.25), ice: 1 }; },
    s => { s.jobs[0].sources[1].items = { ore: 0.25 }; },
    s => { s.crew[0].carry = assayedOre('starfall', 1); },
  ]) {
    const s = fixture('wreck', 'unloadCargo');
    replace(s);
    const all = inboundSupplyCounts(s, 'wreck');
    assert.equal(all.ore, 5);
    assert.equal(all.ice, 3);
    for (const mineral of ['miststone', 'starfall', 'mixed', 'pooled'])
      assert.deepEqual(inboundSupplyCounts(s, 'wreck', mineral), { ...all, ore: 0 });
  }
});

for (const homeward of [false, true]) {
  const [origin, destination] = homeward ? ['wreck', 'surface'] : ['surface', 'wreck'];
  const loading = homeward ? 'loading_return' : 'loading';
  const transit = homeward ? ['returning', 'unloading_home'] : ['preparing', 'outbound', 'unloading'];
  const run = items => ({ site: 'wreck', phase: loading, jobId: 'job-1', ...(homeward ? { returnFreight: { items } } : { items }) });

  test(`${loading} checks the whole staged blend and pre-existing hold without crediting extra ore`, () => {
    const s = fixture(origin, 'loadCargo'), items = { ore: 5, ice: 3 };
    s.supplyRun = run(items);
    s.shuttle.freight = pure(2);
    assert.equal(inbound(s, destination), 5);
    assert.equal(inbound(s, origin), 0);
    items.ore = 3;
    assert.equal(inbound(s, destination), 3);
    s.shuttle.freight = assayedOre('duskshale', 2);
    assert.equal(inbound(s, destination), 0);
    s.shuttle.freight = {};
    s.jobs[0].sources[0].items = mixed(2.5);
    assert.equal(inbound(s, destination), 0);
    assert.equal(inboundSupplyCounts(s, destination).ore, 5);
    s.jobs[0].sources[0].items = pure(2.5);
    s.supplyRun.phase = 'interrupted';
    assert.equal(inbound(s, destination), 0);
  });

  test(`${destination} transit follows only physical, matching, manifest-covered ore until native unloading takes over`, () => {
    const s = fixture(destination, 'unloadCargo');
    s.supplyRun = run({ ore: 5, ice: 3 });
    const jobs = s.jobs;
    s.jobs = [];
    s.supplyRun.jobId = null;
    for (const phase of transit) {
      s.supplyRun.phase = phase;
      s.shuttle.freight = pure(8);
      assert.equal(inbound(s, destination), 5);
      s.shuttle.freight = pure(1.5);
      assert.equal(inbound(s, destination), 1.5);
      s.shuttle.freight = { ...mixed(8), ice: 4 };
      assert.equal(inbound(s, destination), 0);
      assert.equal(inboundSupplyCounts(s, destination, 'miststone').ice, 3);
      assert.equal(inboundSupplyCounts(s, destination).ore, 5);
      s.shuttle.freight = { ore: 5 };
      assert.equal(inbound(s, destination), 0);
    }
    s.jobs = jobs;
    s.shuttle.freight = pure(3);
    s.supplyRun.jobId = jobs[0].id;
    assert.equal(inbound(s, destination), 5);
    s.supplyRun.phase = 'cancelled';
    assert.equal(inbound(s, destination), 5);
    s.jobs = [];
    assert.equal(inbound(s, destination), 0);
  });
}
