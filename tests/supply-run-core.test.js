import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, startSupplyRun, cancelSupplyRun, cancelJob, step, serialize, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { supplyRunStatus, updateSupplyRun, supplyRunEvent } from '../src/supply-runs.js';
import { totalResources } from '../src/inventory.js';
import { FOOD_LIFETIME, storeLots } from '../src/food-lots.js';

const crewIds = ['crew-2', 'crew-4'];
function colony() {
  const s = createGame(74219, { regionSchema: 2 });
  for (const tile of s.sites.surface.tiles) if (tile.machine && tile.building !== 'scrubber')
    assert.equal(executeAction(s, 'production.enable', { site: 'surface', x: tile.x, y: tile.y, enabled: false }, 'test').ok, true);
  for (const c of s.crew) {
    assert.equal(executeAction(s, 'crew.labor', { crew: c.id, labor: 'hauling', enabled: c.id === 'crew-4' }, 'test').ok, true);
    assert.equal(executeAction(s, 'crew.possessions.collect', { crew: c.id, enabled: false }, 'test').ok, true);
  }
  return s;
}
function until(s, done, limit = 300) {
  for (let i = 0; i < limit && !done(); i++) step(s);
  assert.ok(done(), `Bounded stop at tick ${s.tick}: ${JSON.stringify(supplyRunStatus(s))}`);
}
const start = (s, items = { alloy: 1 }) => assert.equal(startSupplyRun(s, 'wreck', crewIds, items).ok, true);

test('supply admission rejects bad requests and unreachable payment atomically', () => {
  const requests = [
    ['surface', crewIds, { alloy: 1 }], ['unknown', crewIds, { alloy: 1 }],
    ['wreck', undefined, { alloy: 1 }], ['wreck', ['crew-2'], { alloy: 1 }],
    ['wreck', ['crew-2', 'crew-2'], { alloy: 1 }], ['wreck', ['crew-2', 'absent'], { alloy: 1 }],
    ['wreck', crewIds, {}], ['wreck', crewIds, { alloy: -1 }],
    ['wreck', crewIds, { alloy: 19 }], ['wreck', crewIds, { medicine: 18 }],
    ['wreck', crewIds, { food: 1, _food: [] }], ['wreck', crewIds, { keepsakes: .5 }],
  ];
  for (const args of requests) {
    const s = colony(), before = serialize(s);
    assert.equal(startSupplyRun(s, ...args).ok, false, JSON.stringify(args));
    assert.equal(serialize(s), before, 'rejection preserves IDs, cargo, RNG and prior state');
  }
  const s = colony(); s.sites.wreck.tiles.find(t => t.building === 'dock').hp = 0;
  const before = serialize(s); assert.equal(startSupplyRun(s, 'wreck', crewIds, { alloy: 1 }).ok, false); assert.equal(serialize(s), before);
});

test('native loading and preflight prove their own transitions without reserving a second inventory', () => {
  const s = colony(), before = totalResources(s).alloy;
  start(s); const job = s.jobs.find(j => j.id === s.supplyRun.jobId);
  assert.equal(job.kind, 'loadCargo'); assert.equal(s.supplyRun.loadedAt, null);
  assert.equal(s.shuttle.freight.alloy || 0, 0); assert.equal(totalResources(s).alloy, before);
  const first = serialize(s);
  assert.equal(startSupplyRun(s, 'wreck', crewIds, { alloy: 1 }).code, 'supply_busy'); assert.equal(serialize(s), first);
  until(s, () => s.supplyRun.phase === 'preparing');
  assert.equal(s.shuttle.freight.alloy, 1); assert.ok(s.supplyRun.loadedAt > 0); assert.equal(s.supplyRun.jobId, null);
  assert.deepEqual(s.departure.crew, crewIds); assert.equal(s.supplyRun.deliveredAt, null);
  until(s, () => s.supplyRun.phase === 'outbound');
  assert.equal(s.mission.phase, 'outbound'); assert.ok(crewIds.every(id => s.crew.find(c => c.id === id).site === 'transit'));
  assert.equal(totalResources(s).alloy, before); assert.equal(s.supplyRun.returnedAt, null);
});

test('cancelling automation leaves its paid freight job available for ordinary completion', () => {
  const s = colony(); start(s);
  const jobId = s.supplyRun.jobId, before = totalResources(s).alloy;
  assert.equal(cancelSupplyRun(s).ok, true); assert.equal(s.supplyRun.phase, 'cancelled');
  assert.ok(s.jobs.some(j => j.id === jobId));
  until(s, () => !s.jobs.some(j => j.id === jobId));
  assert.equal(s.shuttle.freight.alloy, 1); assert.equal(totalResources(s).alloy, before);
  assert.equal(s.departure, null); assert.equal(s.mission, null); assert.equal(s.supplyRun.loadedAt, null);
  assert.equal(cancelSupplyRun(s).ok, false);
});

test('cancelled native freight never masquerades as a successful load', () => {
  const s = colony(); start(s); const before = totalResources(s).alloy, jobId = s.supplyRun.jobId;
  cancelJob(s, jobId); assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'freight_cancelled');
  step(s); assert.equal(s.supplyRun.loadedAt, null); assert.equal(s.departure, null);
  assert.equal(totalResources(s).alloy, before); assert.equal(s.shuttle.freight.alloy || 0, 0);
});

test('unexplained owned job disappearance stops automation instead of launching', () => {
  const s = colony(); start(s); s.jobs = s.jobs.filter(j => j.id !== s.supplyRun.jobId);
  updateSupplyRun(s, {});
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'freight_missing');
  assert.equal(s.supplyRun.loadedAt, null); assert.equal(s.departure, null);
});

test('selected crew becoming unavailable pauses native preparation without substituting passengers', () => {
  const s = colony(); start(s); s.crew.find(c => c.id === 'crew-2').life.policy = 'rest';
  until(s, () => s.supplyRun.phase === 'preparing');
  assert.equal(s.departure, null); assert.equal(supplyRunStatus(s).blocked, 'crew_unavailable');
  const updatedAt = s.supplyRun.updatedAt; step(s, 3);
  assert.equal(s.supplyRun.updatedAt, updatedAt); assert.equal(s.supplyRun.phase, 'preparing');
  assert.deepEqual(s.supplyRun.crewIds, crewIds); assert.equal(s.mission, null);
});

test('reserved food spoilage interrupts the order while native material custody survives', () => {
  const s = colony(); storeLots(at(s.sites.surface, 8, 10).stock, [{ amount: 4, age: FOOD_LIFETIME - .001 }]);
  start(s, { food: 1 }); const jobId = s.supplyRun.jobId;
  step(s);
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'freight_spoiled');
  assert.ok(s.jobs.some(j => j.id === jobId), 'automation interruption does not cancel native replacement work');
  assert.equal(s.supplyRun.loadedAt, null); assert.equal(s.departure, null);
});

test('unrelated freight completion and a returned event cannot forge delivery success', () => {
  const s = colony(); start(s); const before = structuredClone(s.supplyRun);
  supplyRunEvent(s, 'freight.loaded', { entity: 'job-unrelated', site: 'site:surface', cargo: { alloy: 1 } });
  assert.deepEqual(s.supplyRun, before);
  supplyRunEvent(s, 'expedition.returned', { site: 'site:wreck', crewIds, returnCrewIds: crewIds, returned: crewIds });
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.returnedAt, null); assert.equal(s.supplyRun.deliveredAt, null);
});

test('status is detached and read-only while a native job is blocked', () => {
  const s = colony(); start(s); const job = s.jobs.find(j => j.id === s.supplyRun.jobId);
  job.blockedReason = 'Waiting for hauling labor';
  const before = serialize(s), status = supplyRunStatus(s);
  assert.equal(status.active, true); assert.equal(status.blocked, 'freight_work'); assert.match(status.message, /hauling/);
  status.items.alloy = 100; status.crewIds.pop();
  assert.equal(supplyRunStatus(s).items.alloy, 1); assert.equal(serialize(s), before);
});
