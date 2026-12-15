import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { RESOURCES } from '../src/data.js';
import { quantity, totalResources } from '../src/inventory.js';
import { dockAt, routeFuel } from '../src/expedition.js';

const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const act = (s, id, args = {}) => { const result = executeAction(s, id, args, 'test'); assert.equal(result.ok, true, `${id}: ${result.message}`); return result; };
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-8, `${label}: ${a} != ${b}`);
const phases = ['loading', 'preparing', 'outbound', 'unloading', 'loading_return', 'returning', 'unloading_home', 'complete'];

test('original-stock supply run performs paid outward delivery, return loading, crew return and physical home unloading', () => {
  const s = createGame(74219, { regionSchema: 2 }), initial = serialize(s), initialFuel = totalResources(s).fuel;
  const request = { site: 'wreck', crewIds: ['crew-2', 'crew-4'], items: { food: 2, air: 2, water: 2, components: 1 }, returnItems: { components: 1 } };
  // Return one actually delivered component. No supplies, passengers, positions,
  // needs or work progress are edited after creation; remote production is not
  // claimed by this transport-focused journey.
  const cap = 240, milestones = [], jobs = new Map();
  let lastPhase, continuation, failure;
  function inspect() {
    const run = s.supplyRun;
    assert.ok(!['interrupted', 'cancelled'].includes(run.phase), `first stop at ${s.tick}: ${run.phase}/${run.reason}`);
    if (run.phase !== lastPhase) {
      lastPhase = run.phase;
      milestones.push({ tick: s.tick, phase: run.phase, job: run.jobId, returnedAt: run.returnedAt, returnFreight: structuredClone(run.returnFreight) });
      const bytes = serialize(s), copy = deserialize(bytes); assert.equal(digest(copy), digest(s));
      continuation = run.phase === 'complete' ? null : copy;
    }
    const job = s.jobs.find(value => value.id === run.jobId);
    if (!job) return;
    const manifest = ['loading_return', 'unloading_home'].includes(run.phase) ? request.returnItems : request.items;
    const row = jobs.get(run.phase) || { id: job.id, kind: job.kind, site: job.site, worked: false };
    assert.equal(row.id, job.id, 'one native job per freight phase'); row.worked ||= job.remaining < job.work; jobs.set(run.phase, row);
    for (const resource of RESOURCES) {
      const owned = (job.materials[resource] || 0) + job.sources.reduce((sum, source) => sum + (source.items[resource] || 0), 0)
        + s.crew.filter(crew => crew.delivery?.job === job.id).reduce((sum, crew) => sum + (crew.carry?.[resource] || 0), 0);
      close(owned, manifest[resource] || 0, `${run.phase} physical ${resource} custody`);
    }
  }
  try {
    act(s, 'supply.start', request); inspect();
    for (let tick = 0; tick < cap && s.supplyRun.phase !== 'complete'; tick++) {
      const saved = continuation; continuation = null;
      act(s, 'simulation.step', { ticks: 1 });
      if (saved) { act(saved, 'simulation.step', { ticks: 1 }); assert.equal(digest(saved), digest(s), 'saved phase continues identically for its next tick'); }
      inspect();
    }
    assert.equal(s.supplyRun.phase, 'complete', `first stop at cap ${cap}: ${s.supplyRun.phase}`);
    assert.deepEqual(milestones.map(item => item.phase), phases);
    const run = s.supplyRun, stamps = [run.createdAt, run.loadedAt, run.deliveredAt, run.returnFreight.loadedAt, run.returnedAt, run.returnFreight.deliveredAt];
    assert.ok(stamps.every((value, index) => index === 0 || value > stamps[index - 1]), 'each paid stage finishes after the preceding proof');
    assert.equal(run.jobId, null); assert.equal(run.updatedAt, run.returnFreight.deliveredAt);
    assert.equal(s.mission, null); assert.equal(s.departure, null);
    assert.ok(request.crewIds.every(id => s.crew.some(crew => crew.id === id && crew.site === 'surface' && crew.health > 0)));
    assert.equal(dockAt(s.sites.wreck).imports.components || 0, 0, 'delivered component leaves its actual remote owner');
    assert.equal(quantity(s.shuttle.freight), 0, 'return cargo is unloaded before completion');
    close(initialFuel - totalResources(s).fuel, routeFuel(s, 'wreck'), 'existing finite round-trip propulsion cost');
    for (const [phase, kind, site] of [['loading', 'loadCargo', 'surface'], ['unloading', 'unloadCargo', 'wreck'], ['loading_return', 'loadCargo', 'wreck'], ['unloading_home', 'unloadCargo', 'surface']]) {
      const job = jobs.get(phase); assert.ok(job?.worked, `${phase} uses staffed paid freight work`); assert.equal(job.kind, kind); assert.equal(job.site, site);
    }
    assert.equal(new Set([...jobs.values()].map(job => job.id)).size, 4);
    assert.equal(digest(deserialize(serialize(s))), digest(s));
  } catch (error) { failure = error.message; throw error; }
  finally {
    const directory = process.env.SPACEFORTRESS_RETURN_EVIDENCE;
    if (directory) {
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, 'input.json'), initial); writeFileSync(join(directory, 'endpoint.json'), serialize(s));
      writeFileSync(join(directory, 'journey.json'), JSON.stringify({ cap, tick: s.tick, request, milestones, jobs: [...jobs], failure: failure || null }, null, 2) + '\n');
    }
  }
});
