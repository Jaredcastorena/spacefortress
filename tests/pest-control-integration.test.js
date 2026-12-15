import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, deserialize, serialize, step } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { add, extract, initializeStorage, syncResources, totalResources } from '../src/inventory.js';
import { initializeElectrical } from '../src/power.js';
import { pestControl } from '../src/pest-control.js';
import { positionOf, tileAt, tileEntityId } from '../src/spatial.js';
import { exportRecording, observe, startRecording, stopRecording } from '../src/telemetry.js';

const action = 'construction.trap.plan';
const view = s => pestControl(s, 'surface');
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const tileId = t => tileEntityId('surface', t.x, t.y, t.z);
const status = observation => observation.entities['site:surface'].derived.pestControl;

// Reconstruct the site status from this short recording, including transitions
// such as an offered placement disappearing or a bait supply running out.
function finishRecording(s) {
  assert.equal(stopRecording(s).reason, 'stopped');
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse);
  const reconstructed = structuredClone(rows[0].observation.entities['site:surface'].derived.pestControl);
  const changes = rows.flatMap(row => row.changes || []).filter(c =>
    c.entity === 'site:surface' && c.path[0] === 'derived' && c.path[1] === 'pestControl');
  assert.ok(changes.length > 0);
  for (const c of changes) {
    assert.equal(c.system, 'pest_control');
    const parent = c.path.slice(2, -1).reduce((item, key) => item[key], reconstructed);
    const key = c.path.at(-1);
    if (c.op === 'remove') delete parent[key];
    else parent[key] = c.value;
  }
  assert.deepEqual(reconstructed, view(s));
  return rows;
}

test('a preventive offer is detached and the dispatcher rejects extra or malformed arguments without mutation', () => {
  const s = createGame(74219), before = digest(s);
  const offered = view(s), observed = status(observe(s));
  assert.equal(offered.pests, 0);
  assert.equal(offered.status, 'ready');
  assert.deepEqual(observed, offered);
  observed.proposal.x = -1;
  observed.traps.push({ status: 'ready' });
  assert.deepEqual(view(s), offered);
  const args = { site: 'surface', proposal: offered.proposal.key };
  for (const invalid of [{ ...args, x: 8 }, { ...args, cost: {} }, { ...args, proposal: offered.proposal }, { site: args.site }]) {
    const result = executeAction(s, action, invalid, 'player');
    assert.equal(result.code, 'invalid_arguments');
    assert.equal(digest(s), before);
  }
});

test('player and agent queue the same unpaid trap plan, reject reuse and resume from the saved order', () => {
  const s = createGame(74219), other = createGame(74219), agent = createAgentInterface(() => other);
  const offer = status(agent.observe()).proposal, args = { site: 'surface', proposal: offer.key };
  const before = totalResources(s), rng = s.rng, tile = tileAt(s.sites.surface, positionOf(offer));
  const stock = structuredClone(at(s.sites.surface, 8, 10).stock);
  assert.ok(agent.actions().some(a => a.id === action));
  assert.equal(startRecording(s).active, true);
  const result = controlBindings(() => s).planTrap(s, args.site, args.proposal);
  assert.ok(result.ok, result.message);
  assert.deepEqual(agent.act(action, args), result);
  assert.equal(digest(other), digest(s));
  assert.equal(result.created.length, 1);
  assert.deepEqual(result.cost, { alloy: 3 });
  const plans = s.constructionPlans.plans;
  assert.deepEqual(plans.map(p => p.id), result.created);
  assert.equal(plans[0].building, 'trap');
  assert.equal(plans[0].site, args.site);
  assert.deepEqual(positionOf(plans[0]), positionOf(offer));
  assert.ok(plans[0].enabled);
  assert.ok(!tile.building);
  assert.equal(s.jobs.length, 0);
  assert.deepEqual(totalResources(s), before);
  assert.deepEqual(at(s.sites.surface, 8, 10).stock, stock);
  assert.equal(s.rng, rng);
  assert.equal(view(s).status, 'planned');
  assert.equal(view(s).proposal, null);

  const stale = executeAction(s, action, args, 'player');
  assert.equal(stale.reason, 'trap_changed');
  assert.equal(digest(s), digest(other));
  const rows = finishRecording(s);
  const events = rows.filter(r => r.event).map(r => r.event);
  const issued = events.filter(e => e.id === 'construction.trap.planned');
  assert.equal(issued.length, 1);
  assert.equal(issued[0].site, 'site:surface');
  assert.equal(issued[0].entity, tileId(offer));
  assert.deepEqual(issued[0].created, result.created);
  assert.deepEqual(issued[0].cost, result.cost);
  assert.equal(events.filter(e => e.id === 'construction.plan.created').length, 1);
  assert.deepEqual(rows.filter(r => r.kind === 'action.result').map(r => r.result.code), ['applied', 'simulation_rejected']);
  const copy = deserialize(serialize(s));
  assert.equal(digest(copy), digest(s));
  assert.deepEqual(view(copy), view(s));
  step(copy);
  step(other);
  assert.equal(digest(copy), digest(other));
});

test('a capture records both physical bait sources and leaves held and reserved food untouched', () => {
  // Stage the tick immediately before capture. The existing stock supplies
  // all three depots and only 3/16 + 1/16 food is free for the trap.
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface;
  const first = at(site, 8, 10), second = at(site, 11, 8), held = at(site, 10, 8), trap = at(site, 8, 9);
  for (const tile of [second, held, trap]) {
    tile.building = tile === trap ? 'trap' : 'stockpile';
    initializeStorage(tile);
    initializeElectrical(tile);
  }
  add(second.stock, extract(first.stock, { food: 1.0625 }));
  add(held.stock, extract(first.stock, { food: 3 }));
  syncResources(s);
  const configure = (tile, id, args) => {
    const result = executeAction(s, id, { site: site.id, ...positionOf(tile), resource: 'food', ...args }, 'test');
    assert.ok(result.ok, result.message);
  };
  const minimum = first.stock.food - .1875;
  configure(first, 'depot.reserve', { minimum });
  configure(second, 'depot.reserve', { minimum: 1 });
  configure(held, 'depot.hold', { enabled: true });
  const pest = { id: `tibble-${s.nextId++}`, species: 'tibble', site: site.id, ...positionOf(first), health: 100, fed: 30, age: 0 };
  s.creatures.push(pest);
  s.tick = 9;
  const before = totalResources(s).food;
  assert.equal(view(s).traps[0].bait, .25);
  assert.equal(view(s).readyTraps, 1);
  assert.equal(startRecording(s).active, true);
  step(s);
  const rows = finishRecording(s), events = rows.flatMap(row => row.event ? [row.event] : []);
  assert.equal(s.tick, 10);
  assert.equal(s.stats.trapped, 1);
  assert.ok(!s.creatures.some(c => c.id === pest.id));
  assert.equal(totalResources(s).food, before - .25);
  assert.deepEqual([first.stock.food, second.stock.food, held.stock.food], [minimum, 1, 3]);
  assert.equal(view(s).readyTraps, 0);
  const spent = events.filter(e => e.id === 'pest.bait_spent');
  assert.equal(spent.length, 1);
  assert.equal(spent[0].entity, tileId(trap));
  assert.equal(spent[0].pest, pest.id);
  assert.equal(spent[0].food, .25);
  assert.equal(spent[0].sources.length, 2);
  assert.deepEqual(Object.fromEntries(spent[0].sources.map(src => [src.entity, src.food])),
    { [tileId(first)]: .1875, [tileId(second)]: .0625 });
  assert.deepEqual(events.filter(e => e.id === 'pest.captured'),
    [{ id: 'pest.captured', entity: pest.id, target: tileId(trap), food: .25 }]);
});
