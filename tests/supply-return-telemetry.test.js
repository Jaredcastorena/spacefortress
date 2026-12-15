import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize, loadFreight, recall } from '../src/simulation.js';
import { executeAction, controlBindings, createAgentInterface, actionCatalog } from '../src/controls.js';
import { observe, startRecording, exportRecording, systemFor, TELEMETRY_VERSION } from '../src/telemetry.js';
import { totalResources, extract, add, syncResources } from '../src/inventory.js';
import { dockAt } from '../src/expedition.js';
import { currentOutpost } from './helpers/current-outpost.js';

const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const game = () => createGame(74219, { regionSchema: 2 });
const request = { site: 'wreck', crewIds: ['crew-2', 'crew-4'], items: { water: 2, components: 1 }, returnItems: { components: 1 } };
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);

test('return manifest uses the same player and agent action, detached observations and deterministic recording', () => {
  const player = game(), agent = game(), silent = game();
  startRecording(player); startRecording(agent);
  assert.equal(controlBindings(() => player).startSupplyRun(player, request.site, request.crewIds, request.items, request.returnItems).ok, true);
  assert.equal(createAgentInterface(() => agent).act('supply.start', request).ok, true);
  assert.equal(executeAction(silent, 'supply.start', request).ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(hash(player), hash(silent));
  const catalog = actionCatalog().find(action => action.id === 'supply.start');
  assert.ok(catalog.parameters.properties.returnItems);
  assert.ok(!catalog.parameters.required.includes('returnItems'));
  const observation = observe(player), status = observation.entities.colony.derived.supplyRun;
  assert.equal(observation.schemaVersion, TELEMETRY_VERSION);
  assert.deepEqual(status.returnFreight, { items: { components: 1 }, loadedAt: null, deliveredAt: null });
  status.returnFreight.items.components = 999;
  assert.equal(player.supplyRun.returnFreight.items.components, 1);
  assert.equal(systemFor('colony', ['supplyRun', 'returnFreight']), 'supply_runs');
  for (const s of [player, agent, silent]) assert.equal(executeAction(s, 'simulation.step', { ticks: 2 }).ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(hash(player), hash(silent));
  const records = rows(player), started = records.find(row => row.event?.id === 'supply.started');
  assert.deepEqual(started.event.returnFreight.items, request.returnItems);
  assert.ok(records.some(row => row.changes?.some(change => change.system === 'supply_runs')));
  const replay = deserialize(JSON.stringify(records[0].initialState));
  for (const row of records) if (row.kind === 'action.requested') assert.equal(executeAction(replay, row.action.id, row.action.args).ok, true);
  assert.equal(hash(replay), hash(player));
  for (const s of [player, agent, silent]) assert.equal(executeAction(s, 'supply.cancel').ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(hash(player), hash(silent));
  assert.equal(hash(deserialize(serialize(player))), hash(player));
});

test('invalid return manifests are rejected without reserving outward cargo and are labelled in recording', () => {
  const s = game(); startRecording(s);
  for (const returnItems of [null, {}, { water: -1 }, { unknown: 1 }, { tools: .5 }, { alloy: 1000 }]) {
    const before = hash(s), result = executeAction(s, 'supply.start', { ...request, returnItems });
    assert.equal(result.ok, false); assert.equal(hash(s), before);
  }
  const records = rows(s);
  assert.equal(records.filter(row => row.kind === 'action.requested' && row.action?.id === 'supply.start').length, 6);
  assert.equal(records.filter(row => row.kind === 'action.result' && row.result?.ok === false).length, 6);
  assert.equal(s.jobs.length, 0); assert.equal(s.supplyRun, undefined);
});

test('native safety recall preserves its initiating reason while cancelling pending return freight', () => {
  // Supplied tick-zero boundary: move finite existing material into the dock
  // to represent outward delivery. This does not claim a prior native voyage.
  const s = currentOutpost(), site = s.sites.wreck, dock = dockAt(site), pile = site.tiles.find(tile => tile.drop?.components >= 1);
  const parcel = extract(pile.drop, { components: 1 }); assert.ok(parcel); add(dock.imports, parcel); syncResources(s);
  s.supplyRun = { id: `supply-${s.nextId++}`, site: 'wreck', crewIds: [...s.mission.crew], items: { components: 1 },
    phase: 'loading_return', createdAt: 0, updatedAt: 0, jobId: null, loadedAt: 0, deliveredAt: 0, returnedAt: null, reason: null,
    returnFreight: { items: { alloy: 1 }, loadedAt: null, deliveredAt: null } };
  const loaded = loadFreight(s, { alloy: 1 }, 'wreck'); assert.equal(loaded.ok, true, loaded.message); s.supplyRun.jobId = loaded.job.id;
  assert.equal(hash(deserialize(serialize(s))), hash(s));
  const before = totalResources(s); startRecording(s);
  assert.equal(recall(s, 'safety_margin').ok, true);
  assert.equal(s.supplyRun.phase, 'interrupted'); assert.equal(s.supplyRun.reason, 'safety_recall');
  assert.equal(s.supplyRun.deliveredAt, 0); assert.equal(s.supplyRun.returnFreight.loadedAt, null);
  assert.equal(s.jobs.some(job => job.id === loaded.job.id), false);
  assert.equal(totalResources(s).alloy, before.alloy); assert.equal(totalResources(s).components, before.components);
  const events = rows(s).flatMap(row => row.event ? [row.event] : []);
  assert.equal(events.filter(event => event.id === 'supply.interrupted' && event.reason === 'safety_recall').length, 1);
  assert.equal(events.filter(event => event.id === 'freight.cancelled' && event.entity === loaded.job.id).length, 1);
  assert.equal(hash(deserialize(serialize(s))), hash(s));
});
