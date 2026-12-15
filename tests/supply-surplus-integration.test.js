import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGame, serialize, deserialize, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { RESOURCES } from '../src/data.js';
import { extract, add, syncResources, totalResources, quantity } from '../src/inventory.js';
import { dockAt, routeFuel } from '../src/expedition.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const act = (s, id, args = {}) => { const result = executeAction(s, id, args, 'test'); assert.equal(result.ok, true, `${id}: ${result.message}`); return result; };
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-8, `${label}: ${a} != ${b}`);

test('standing surplus order completes one native pickup and home unload while retaining its remote floor', () => {
  const s = createGame(74219, { regionSchema: 2 }), home = at(s.sites.surface, 8, 10), dock = dockAt(s.sites.wreck);
  const before = totalResources(s), parcel = extract(home.stock, { alloy: 5 }); assert.ok(parcel);
  // Explicit supplied boundary: finite starting alloy is relocated to the
  // remote dock once. No prior base-building or delivery voyage is claimed.
  add(dock.imports, parcel); syncResources(s); assert.deepEqual(totalResources(s), before);
  const initial = serialize(s), initialFuel = totalResources(s).fuel, cap = 240;
  const request = { site: 'wreck', crewIds: ['crew-2', 'crew-4'], targets: {}, homeReserve: {}, interval: 60, enabled: true,
    includeConstruction: false, returnPlan: { targets: { alloy: home.stock.alloy + 2 }, reserve: { alloy: 2 } } };
  const milestones = [], jobs = new Map(); let lastPhase, continuation, failure, recordingAt = null;
  function inspect() {
    const run = s.supplyRun; if (!run) return;
    assert.ok(!['interrupted', 'cancelled'].includes(run.phase), `first stop at ${s.tick}: ${run.phase}/${run.reason}`);
    assert.equal(run.loadedAt, null); assert.equal(run.deliveredAt, null);
    assert.deepEqual(run.returnFreight.items, { alloy: 2 }); assert.equal(run.returnReserve.alloy, 2);
    assert.ok(dock.imports.alloy >= 2, 'the requested withdrawal leaves the remote minimum');
    if (run.phase !== lastPhase) {
      lastPhase = run.phase; milestones.push({ tick: s.tick, phase: run.phase, run: run.id, remoteAlloy: dock.imports.alloy });
      const copy = deserialize(serialize(s)); assert.equal(digest(copy), digest(s));
      continuation = run.phase === 'complete' ? null : copy;
    }
    if (run.phase === 'unloading_home' && recordingAt === null) { startRecording(s); recordingAt = s.tick; }
    const job = s.jobs.find(value => value.id === run.jobId); if (!job) return;
    const row = jobs.get(run.phase) || { id: job.id, kind: job.kind, site: job.site, sources: structuredClone(job.sources), worked: false };
    assert.equal(row.id, job.id); row.worked ||= job.remaining < job.work; jobs.set(run.phase, row);
    for (const resource of RESOURCES) {
      const owned = (job.materials[resource] || 0) + job.sources.reduce((sum, source) => sum + (source.items[resource] || 0), 0)
        + s.crew.filter(crew => crew.delivery?.job === job.id).reduce((sum, crew) => sum + (crew.carry?.[resource] || 0), 0);
      close(owned, run.returnFreight.items[resource] || 0, `${run.phase} actual ${resource} custody`);
    }
  }
  try {
    act(s, 'supply.policy.configure', request);
    assert.equal(s.supplyPolicies.orders[0].completed, 0); assert.equal(s.supplyRun, undefined);
    for (let tick = 0; tick < cap && s.supplyPolicies.orders[0].completed < 1; tick++) {
      const saved = continuation; continuation = null;
      act(s, 'simulation.step', { ticks: 1 });
      if (saved) { act(saved, 'simulation.step', { ticks: 1 }); assert.equal(digest(saved), digest(s), 'phase save continues identically'); }
      inspect();
    }
    const policy = s.supplyPolicies.orders[0], run = s.supplyRun;
    assert.equal(policy.completed, 1, `first stop at cap ${cap}`); assert.equal(run.phase, 'complete');
    assert.deepEqual(milestones.map(row => row.phase), ['preparing', 'outbound', 'loading_return', 'returning', 'unloading_home', 'complete']);
    assert.equal(policy.runId, null); assert.equal(policy.enabled, true); assert.equal(policy.nextTick, s.tick + request.interval);
    assert.deepEqual(policy.lastRun.returnOutcome, { pickupArrivedAt: run.pickupTrip.arrivedAt, loadedAt: run.returnFreight.loadedAt, deliveredAt: run.returnFreight.deliveredAt });
    assert.equal(policy.lastRun.deliveredAt, null); assert.equal(policy.lastRun.at, run.returnFreight.deliveredAt);
    assert.equal(dock.imports.alloy, 3); assert.equal(quantity(s.shuttle.freight), 0);
    const remote = jobs.get('loading_return'), unload = jobs.get('unloading_home');
    assert.ok(remote?.worked && unload?.worked); assert.notEqual(remote.id, unload.id);
    assert.deepEqual([remote.kind, remote.site, unload.kind, unload.site], ['loadCargo', 'wreck', 'unloadCargo', 'surface']);
    assert.ok(remote.sources.some(source => source.kind === 'imports' && source.items.alloy === 2));
    assert.ok(request.crewIds.every(id => s.crew.some(crew => crew.id === id && crew.site === 'surface' && crew.health > 0)));
    close(initialFuel - totalResources(s).fuel, routeFuel(s, 'wreck'), 'finite paid propulsion');
    assert.equal(digest(deserialize(serialize(s))), digest(s));
    const records = exportRecording(s).trim().split('\n').map(JSON.parse), completed = records.filter(row => row.event?.id === 'supply.policy.run_finished');
    assert.equal(completed.length, 1); assert.deepEqual(completed[0].event.outcome, policy.lastRun);
    const replay = deserialize(JSON.stringify(records[0].initialState));
    for (const row of records) if (row.kind === 'action.requested') assert.equal(executeAction(replay, row.action.id, row.action.args).ok, true);
    assert.equal(digest(replay), digest(s));
  } catch (error) { failure = error.message; throw error; }
  finally {
    if (process.env.SPACEFORTRESS_SURPLUS_EVIDENCE) {
      const dir = process.env.SPACEFORTRESS_SURPLUS_EVIDENCE; mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'input.json'), initial); writeFileSync(join(dir, 'endpoint.json'), serialize(s));
      writeFileSync(join(dir, 'journey.json'), JSON.stringify({ cap, tick: s.tick, request, milestones, jobs: [...jobs], recordingAt, failure: failure || null }, null, 2) + '\n');
      if (recordingAt !== null) writeFileSync(join(dir, 'home-unload.jsonl'), exportRecording(s));
    }
  }
});
