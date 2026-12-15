import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { jobSupplyCandidate, assistJobSupplies } from '../src/construction.js';
import { totalResources } from '../src/inventory.js';
import { jobSupplyScope, jobSupplyStatus, shuttleSupplyTeams } from '../src/job-supply.js';
import { validateJobSupplyAssistance } from '../src/job-supply-persistence.js';
import { exportRecording, observe, startRecording, stopRecording, systemFor } from '../src/telemetry.js';

const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const game = () => createGame(74219, { regionSchema: 2 });
const act = (s, id, args) => {
  const r = executeAction(s, id, args, 'test');
  assert.equal(r.ok, true, r.message);
};
const assistance = (s, enabled, scope = 'shuttle') => act(s, 'logistics.assistance', { enabled, scope });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);

function freight() {
  const s = game();
  act(s, 'production.enable', { site: 'surface', x: 7, y: 9, z: 0, enabled: false });
  act(s, 'freight.load', { items: { alloy: 12 } });
  assistance(s, true);
  const job = s.jobs.find(j => j.kind === 'loadCargo');
  assert.equal(job.sources.length, 1);
  return { s, site: s.sites.surface, job };
}

test('players and agents share the optional scope, typed transitions and default reset', () => {
  const s = game(), twin = deserialize(serialize(s)), before = digest(s);
  const api = createAgentInterface(() => twin), player = controlBindings(() => s);
  const scopes = api.definitions().jobSupplyScopes;
  assert.deepEqual(Object.keys(scopes), ['all', 'shuttle']);
  scopes.shuttle = 'changed';
  assert.notEqual(api.definitions().jobSupplyScopes.shuttle, scopes.shuttle);
  startRecording(s);
  for (const scope of [null, false, 0, {}, [], 'freight', 'constructor', '__proto__']) {
    assert.equal(executeAction(s, 'logistics.assistance', { enabled: true, scope }, 'test').ok, false);
    assert.equal(digest(s), before);
  }
  for (const [enabled, scope] of [[true, 'all'], [true, 'shuttle'], [true, 'shuttle'], [false, 'shuttle']]) {
    assert.equal(player.setJobSupplyAssistance(s, enabled, scope).ok, true);
    assert.equal(api.act('logistics.assistance', { enabled, scope }).ok, true);
    assert.equal(digest(s), digest(twin));
    assert.equal(observe(s).entities.colony.derived.jobSupplyScope, enabled ? scope : 'all');
  }
  assert.equal(systemFor('colony', ['jobSupplyScope']), 'job_supplies');
  assert.equal(systemFor('colony', ['derived', 'jobSupplyScope']), 'job_supplies');
  assert.deepEqual(events(s).filter(e => e.id === 'logistics.job_supplies.changed')
    .map(e => [e.previous, e.next, e.previousScope, e.scope]), [
    [false, true, 'all', 'all'], [true, true, 'all', 'shuttle'], [true, false, 'shuttle', 'all'],
  ]);
  stopRecording(s);
  assert.equal(digest(s), before);
});

test('a shuttle restriction rejects stale building approaches and the unscoped command restores them', () => {
  const s = game(), site = s.sites.surface, c = s.crew[1];
  act(s, 'job.order', { site: 'surface', x: 9, y: 8, z: 0, kind: 'build', building: 'iceProcessor' });
  const job = s.jobs.find(j => j.kind === 'build');
  assistance(s, true, 'all');
  const stale = jobSupplyCandidate(s, c, site);
  assert.equal(stale?.jobId, job.id);
  const stock = totalResources(s);
  assistance(s, true);
  const state = digest(s);
  assert.equal(jobSupplyStatus(s, job).eligible, false);
  assert.equal(jobSupplyCandidate(s, c, site), null);
  assert.equal(assistJobSupplies(s, c, site, stale), false);
  assert.deepEqual(shuttleSupplyTeams(s, site.id), []);
  assert.equal(digest(s), state);
  act(s, 'logistics.assistance', { enabled: true });
  assert.equal(jobSupplyScope(s), 'all');
  assert.equal(Object.hasOwn(s, 'jobSupplyScope'), false);
  assert.equal(jobSupplyCandidate(s, c, site)?.jobId, job.id);
  assert.deepEqual(totalResources(s), stock);
});

test('only two helpers approach twelve units, without reserving cargo or blocking a local pickup', () => {
  const { s, site, job } = freight(), source = job.sources[0];
  const [first, second, third] = s.crew.slice(1);
  for (const c of [first, second, third]) Object.assign(c, { x: 11, y: 10, z: 0 });
  const stock = totalResources(s), walking = new Map();
  const stale = jobSupplyCandidate(s, third, site, walking);
  startRecording(s);
  for (const c of [first, second]) {
    const candidate = jobSupplyCandidate(s, c, site, walking);
    assert.equal(candidate?.jobId, job.id);
    assert.equal(assistJobSupplies(s, c, site, candidate, walking), true);
  }
  assert.equal(walking.get(source), 2);
  assert.equal(jobSupplyCandidate(s, third, site, walking), null);
  assert.equal(assistJobSupplies(s, third, site, stale, walking), false);
  assert.equal(jobSupplyCandidate(s, third, site, new Map())?.jobId, job.id);
  assert.equal(source.items.alloy, 12);
  assert.deepEqual(events(s).filter(e => e.id === 'job.supply.approach')
    .map(e => [e.actor, e.walking, e.remaining]), [[first.id, 1, 12], [second.id, 2, 12]]);
  Object.assign(third, { x: source.x, y: source.y, z: source.z ?? 0 });
  assert.equal(assistJobSupplies(s, third, site, stale, walking), true);
  assert.equal(assistJobSupplies(s, third, site, stale, walking), false);
  assert.equal(third.carry.alloy, 6);
  assert.equal(source.items.alloy, 6);
  const [view] = shuttleSupplyTeams(s, site.id);
  assert.deepEqual(view.carrierIds, [third.id]);
  view.inTransit.alloy = view.reserved.alloy = 100;
  view.carrierIds.length = 0;
  assistance(s, false);
  const [paused] = shuttleSupplyTeams(s, site.id);
  assert.equal(paused.enabled, false);
  assert.equal(paused.inTransit.alloy, 6);
  assert.equal(paused.reserved.alloy, 6);
  assert.deepEqual(paused.carrierIds, [third.id]);
  assert.deepEqual(totalResources(s), stock);
  stopRecording(s);
});

test('the source estimate accounts for whole items and is independent per pickup', () => {
  const { s, site, job } = freight(), c = s.crew[1], source = job.sources[0];
  Object.assign(c, { x: 11, y: 10, z: 0 });
  // Synthetic packing boundary. A half unit of spare room cannot fit a whole tool.
  source.items = { air: 5.5, tools: 7 };
  const walking = new Map([[source, 2]]);
  assert.equal(jobSupplyCandidate(s, c, site, walking)?.sourceIndex, 0);
  source.items.tools = 6;
  assert.equal(jobSupplyCandidate(s, c, site, walking), null);
  source.items.tools = 7;
  walking.set(source, 3);
  assert.equal(jobSupplyCandidate(s, c, site, walking), null);
  job.sources.push({ ...source, x: 9, items: { alloy: 1 } });
  assert.equal(jobSupplyCandidate(s, c, site, walking)?.sourceIndex, 1);
  assert.deepEqual(source.items, { air: 5.5, tools: 7 });
});

test('shuttle scope survives reload only when explicitly enabled on a current save', () => {
  const s = game();
  assistance(s, true);
  assert.equal(digest(deserialize(serialize(s))), digest(s));
  for (const version of [129, 142, 143])
    assert.throws(() => deserialize(serialize({ ...s, version })), /job supply assistance/i);
  for (const invalid of [{ jobSupplyScope: 'all' }, { jobSupplyScope: true }, { jobSupplyAssistance: false },
    { jobSupplyAssistance: undefined }, { crew: [{ jobSupplyScope: 'shuttle' }] }, { 'job-supply_scope': 'shuttle' }])
    assert.throws(() => validateJobSupplyAssistance({ ...s, ...invalid }), /job supply assistance/i);
  let read = false;
  const hidden = Object.defineProperty({ ...s }, 'jobSupplyScope', { get() { read = true; } });
  assert.throws(() => validateJobSupplyAssistance(hidden), /job supply assistance/i);
  assert.equal(read, false);
});

test('ordinary ticks share freight, preserve carried parcels when disabled and resume deterministically', () => {
  const { s, job } = freight();
  startRecording(s);
  let team;
  for (let n = 0; n < 12; n++) {
    step(s);
    team = shuttleSupplyTeams(s, 'surface').find(t => t.jobId === job.id);
    assert.ok(team);
    assert.equal((team.inTransit.alloy || 0) + (team.reserved.alloy || 0) + (team.staged.alloy || 0), 12);
    if (team.carrierIds.length === 2) break;
  }
  assert.equal(new Set(team.carrierIds).size, 2);
  const trace = events(s).filter(e => e.job === job.id);
  assert.ok(trace.some(e => e.id === 'job.supply.approach'));
  assert.equal(trace.filter(e => e.id === 'job.supply.picked_up').length, 2);
  stopRecording(s);
  const enabled = deserialize(serialize(s));
  assert.equal(digest(enabled), digest(s));
  assistance(s, false);
  const resumed = deserialize(serialize(s));
  assert.deepEqual(shuttleSupplyTeams(resumed, 'surface')[0].carrierIds, team.carrierIds);
  for (let n = 0; n < 30 && s.jobs.some(j => j.id === job.id); n++) {
    step(s);
    step(resumed);
    assert.equal(digest(s), digest(resumed));
  }
  assert.equal(s.shuttle.freight.alloy, 12);
  assert.equal(s.jobs.some(j => j.id === job.id), false);
});
