import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, serialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { exportRecording, startRecording, stopRecording } from '../src/telemetry.js';

// Two native five-ore cells. On tick one rotation visits the second slot first.
const preferred = { site: 'surface', x: 17, y: 7, z: 0, priority: 5 };
const fallback = { site: 'surface', x: 18, y: 8, z: 0, priority: 3 };
const fresh = () => createGame(74219, { regionSchema: 2 });
const request = (source, target) => ({ ...source, mode: 'stock', stock: { resource: 'ore', target } });
function ok(result) {
  assert.ok(result.ok, result.message);
  return result;
}
const tick = s => ok(executeAction(s, 'simulation.step', { ticks: 1 }, 'player'));

test('player and agent see detached source ranks and record both choices against the starting group', () => {
  const player = fresh(), agent = fresh();
  const controls = controlBindings(() => player), api = createAgentInterface(() => agent);
  const ids = [preferred, fallback].map(source => {
    const args = request(source, 8);
    const result = ok(controls.configureExtractionOrder(player, args.site, args.x, args.y,
      args.mode, undefined, args.priority, args.z, args.stock));
    assert.equal(ok(api.act('extraction.configure', args)).order, result.order);
    return result.order;
  });
  const ranks = id => api.observe().entities[id].derived.stockSources;
  const ready = { selected: 2, active: 0, ready: 2, depleted: 0, bestPriority: 5, higherReady: 0, candidate: true };
  assert.deepEqual(ranks(ids[0]), ready);
  const other = ranks(ids[1]);
  assert.deepEqual(other, { ...ready, higherReady: 1 });
  other.bestPriority = 1;
  assert.equal(ranks(ids[1]).bestPriority, 5);
  assert.ok(serialize(player) === serialize(agent));

  startRecording(player);
  tick(player);
  ok(api.act('simulation.step', { ticks: 1 }));
  const rows = exportRecording(player).trim().split('\n').map(JSON.parse);
  stopRecording(player);
  assert.ok(serialize(player) === serialize(agent), 'recorded and unrecorded actions agree');
  const scheduled = rows.filter(row => row.event?.id === 'extraction.order.scheduled').map(row => row.event);
  assert.deepEqual(scheduled.map(event => event.order), ids);
  assert.deepEqual(scheduled.map(event => event.stockSelection), [
    { priority: 5, readyAtStart: 2, higherAtStart: 0 },
    { priority: 3, readyAtStart: 2, higherAtStart: 1 },
  ]);
  assert.deepEqual(scheduled.map(event => event.stockDemand.missing), [8, 3]);
  assert.ok(rows.some(row => row.changes?.some(change => change.entity === ids[1] &&
    change.system === 'extraction_orders' && change.path.join('.') === 'derived.stockSources.active' && change.value === 2)));
});

test('editing then pausing the preferred order leaves its original mine covering the target across reload', () => {
  const s = fresh(), api = createAgentInterface(() => s);
  const configure = source => ok(api.act('extraction.configure', request(source, 5))).order;
  const high = configure(preferred), other = configure(fallback);
  tick(s);
  const mines = s.jobs.filter(j => j.kind === 'mine');
  assert.equal(mines.length, 1, 'one ore source covers the target');
  const [mine] = mines;
  assert.equal(api.observe().entities[high].jobId, mine.id);
  assert.equal(configure({ ...preferred, priority: 1 }), high);
  ok(api.act('extraction.enable', { order: high, enabled: false }));
  const entities = api.observe().entities, active = entities[high], waiting = entities[other].derived;
  assert.deepEqual([active.enabled, active.priority, active.jobId, mine.priority], [false, 1, mine.id, 5]);
  assert.deepEqual(active.derived.stockSources, {
    selected: 2, active: 1, ready: 1, depleted: 0, bestPriority: 3, higherReady: 1, candidate: false,
  });
  assert.deepEqual([waiting.state, waiting.stockSources.candidate, waiting.stockDemand.coverage.mining], ['waiting_stock', true, 5]);
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(!bytes.includes('"stockSources"') && !bytes.includes('"stockSelection"'));
  assert.ok(serialize(restored) === bytes);
  tick(s);
  tick(restored);
  assert.ok(serialize(restored) === serialize(s));
  assert.deepEqual(restored.jobs.filter(j => j.kind === 'mine').map(j => [j.id, j.priority]), [[mine.id, 5]]);
});
