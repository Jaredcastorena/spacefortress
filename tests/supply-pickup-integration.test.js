import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGame, serialize, deserialize, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { RESOURCES } from '../src/data.js';
import { totalResources, quantity } from '../src/inventory.js';
import { routeFuel } from '../src/expedition.js';

const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const act = (s, id, args = {}) => { const result = executeAction(s, id, args, 'test'); assert.equal(result.ok, true, `${id}: ${result.message}`); return result; };
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-8, `${label}: ${a} != ${b}`);

test('original-stock pickup trip extracts finite remote salvage and physically unloads selected cargo at home', () => {
  const s = createGame(74219, { regionSchema: 2 }), initial = serialize(s), initialFuel = totalResources(s).fuel;
  const request = { site: 'wreck', crewIds: ['crew-2', 'crew-4'], items: {}, returnItems: { alloy: 1 } };
  const target = { site: 'wreck', x: 7, y: 7, kind: 'mine' }, cap = 240;
  assert.equal(at(s.sites.wreck, target.x, target.y).building, 'salvage');
  const milestones = [], jobs = new Map(), actions = [];
  let lastPhase, continuation, miningJob, failure;
  const command = (id, args) => { actions.push({ tick: s.tick, id, args: structuredClone(args) }); return act(s, id, args); };
  function inspect() {
    const run = s.supplyRun;
    assert.ok(!['interrupted', 'cancelled'].includes(run.phase), `first stop at ${s.tick}: ${run.phase}/${run.reason}`);
    assert.equal(run.loadedAt, null); assert.equal(run.deliveredAt, null);
    assert.ok(!s.jobs.some(job => job.kind === 'loadCargo' && job.site === 'surface'), 'no outward freight job');
    if (run.phase !== lastPhase) {
      lastPhase = run.phase; milestones.push({ tick: s.tick, phase: run.phase, pickupTrip: structuredClone(run.pickupTrip), returnFreight: structuredClone(run.returnFreight) });
      const copy = deserialize(serialize(s)); assert.equal(digest(copy), digest(s));
      continuation = run.phase === 'complete' ? null : copy;
    }
    const job = s.jobs.find(value => value.id === run.jobId);
    if (!job) return;
    const row = jobs.get(run.phase) || { id: job.id, kind: job.kind, site: job.site, sources: structuredClone(job.sources), worked: false };
    assert.equal(row.id, job.id); row.worked ||= job.remaining < job.work; jobs.set(run.phase, row);
    for (const resource of RESOURCES) {
      const owned = (job.materials[resource] || 0) + job.sources.reduce((sum, source) => sum + (source.items[resource] || 0), 0)
        + s.crew.filter(crew => crew.delivery?.job === job.id).reduce((sum, crew) => sum + (crew.carry?.[resource] || 0), 0);
      close(owned, request.returnItems[resource] || 0, `${run.phase} physical ${resource} custody`);
    }
  }
  try {
    // Keep the selected alloy for the explicit freight order instead of the
    // separate automatic salvage collector. This is an ordinary player action.
    command('expedition.cargo', { resource: 'alloy', enabled: false });
    command('supply.start', request); inspect();
    for (let tick = 0; tick < cap && s.supplyRun.phase !== 'complete'; tick++) {
      const saved = continuation; continuation = null;
      act(s, 'simulation.step', { ticks: 1 });
      if (saved) { act(saved, 'simulation.step', { ticks: 1 }); assert.equal(digest(saved), digest(s), 'phase save continues identically'); }
      if (s.supplyRun.phase === 'loading_return' && !miningJob) {
        const result = command('job.order', target); miningJob = result.job;
        assert.equal(typeof miningJob, 'string', 'shared actions return the stable job ID');
      }
      inspect();
    }
    assert.equal(s.supplyRun.phase, 'complete', `first stop at cap ${cap}: ${s.supplyRun.phase}`);
    assert.deepEqual(milestones.map(row => row.phase), ['preparing', 'outbound', 'loading_return', 'returning', 'unloading_home', 'complete']);
    assert.notEqual(at(s.sites.wreck, target.x, target.y).building, 'salvage');
    assert.ok(!s.jobs.some(job => job.id === miningJob));
    const remote = jobs.get('loading_return'), home = jobs.get('unloading_home');
    assert.ok(remote?.worked && home?.worked); assert.notEqual(remote.id, home.id);
    assert.deepEqual([remote.kind, remote.site, home.kind, home.site], ['loadCargo', 'wreck', 'unloadCargo', 'surface']);
    assert.ok(remote.sources.some(source => source.kind === 'drop' && source.x === target.x && source.y === target.y && source.items.alloy === 1));
    const run = s.supplyRun, stamps = [run.createdAt, run.pickupTrip.arrivedAt, run.returnFreight.loadedAt, run.returnedAt, run.returnFreight.deliveredAt];
    assert.ok(stamps.every((value, i) => i === 0 || value > stamps[i - 1]));
    assert.equal(run.jobId, null); assert.equal(run.updatedAt, run.returnFreight.deliveredAt);
    assert.equal(s.mission, null); assert.equal(s.departure, null); assert.equal(quantity(s.shuttle.freight), 0);
    assert.ok(request.crewIds.every(id => s.crew.some(crew => crew.id === id && crew.site === 'surface' && crew.health > 0)));
    close(initialFuel - totalResources(s).fuel, routeFuel(s, 'wreck'), 'paid finite propulsion');
    assert.equal(digest(deserialize(serialize(s))), digest(s));
  } catch (error) { failure = error.message; throw error; }
  finally {
    if (process.env.SPACEFORTRESS_PICKUP_EVIDENCE) {
      const dir = process.env.SPACEFORTRESS_PICKUP_EVIDENCE; mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'input.json'), initial); writeFileSync(join(dir, 'endpoint.json'), serialize(s));
      writeFileSync(join(dir, 'journey.json'), JSON.stringify({ cap, tick: s.tick, actions, milestones, jobs: [...jobs], failure: failure || null }, null, 2) + '\n');
    }
  }
});
