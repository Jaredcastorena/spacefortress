import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize, recall } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction, actionCatalog } from '../src/controls.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { currentOutpost } from './helpers/current-outpost.js';

const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const game = () => createGame(74219, { regionSchema: 2 });
const request = { site: 'wreck', crewIds: ['crew-2', 'crew-4'], items: {}, returnItems: { alloy: 1 } };
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);

test('pickup controls, observations and recording share deterministic rules with no outward proof', () => {
  const player = game(), agent = game(), silent = game(); startRecording(player);
  assert.equal(controlBindings(() => player).startSupplyRun(player, request.site, request.crewIds, request.items, request.returnItems).ok, true);
  assert.equal(createAgentInterface(() => agent).act('supply.start', request).ok, true);
  assert.equal(executeAction(silent, 'supply.start', request).ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(hash(player), hash(silent));
  assert.equal(actionCatalog().find(action => action.id === 'supply.start').parameters.properties.items.minProperties, 0);
  const status = observe(player).entities.colony.derived.supplyRun;
  assert.deepEqual(status.pickupTrip, { arrivedAt: null }); assert.equal(status.loadedAt, null); assert.equal(status.deliveredAt, null);
  status.pickupTrip.arrivedAt = 99; assert.equal(player.supplyRun.pickupTrip.arrivedAt, null);
  for (const s of [player, agent, silent]) assert.equal(executeAction(s, 'simulation.step', { ticks: 2 }).ok, true);
  assert.equal(hash(player), hash(agent)); assert.equal(hash(player), hash(silent));
  const records = rows(player), events = records.flatMap(row => row.event ? [row.event] : []);
  assert.deepEqual(events.find(event => event.id === 'supply.started').pickupTrip, { arrivedAt: null });
  assert.ok(!events.some(event => event.id === 'supply.delivered'));
  const replay = deserialize(JSON.stringify(records[0].initialState));
  for (const row of records) if (row.kind === 'action.requested') assert.equal(executeAction(replay, row.action.id, row.action.args).ok, true);
  assert.equal(hash(replay), hash(player));
  assert.equal(hash(deserialize(serialize(player))), hash(player));
});

test('empty trips and invalid pickup requests reject atomically and record rejected action results', () => {
  const s = game(); startRecording(s);
  for (const returnItems of [undefined, null, {}, { unknown: 1 }, { alloy: -1 }]) {
    const before = hash(s); assert.equal(executeAction(s, 'supply.start', { ...request, returnItems }).ok, false);
    assert.equal(hash(s), before);
  }
  assert.equal(rows(s).filter(row => row.kind === 'action.result' && row.result?.ok === false).length, 5);
  assert.equal(s.supplyRun, undefined); assert.equal(s.jobs.length, 0);
});

test('native safety recall after confirmed pickup loading keeps automation and actual cargo', () => {
  // Supplied current-trip boundary, not a claimed prior voyage. Its one unit
  // of cargo is moved from finite existing local stock, with no resource grant.
  const s = currentOutpost(), pile = s.sites.wreck.tiles.find(tile => tile.drop?.alloy >= 1);
  add(s.shuttle.freight, extract(pile.drop, { alloy: 1 })); syncResources(s);
  s.supplyRun = { id: `supply-${s.nextId++}`, site: 'wreck', crewIds: [...s.mission.crew], items: {}, phase: 'returning',
    createdAt: 0, updatedAt: 0, jobId: null, loadedAt: null, deliveredAt: null, returnedAt: null, reason: null,
    pickupTrip: { arrivedAt: 0 }, returnFreight: { items: { alloy: 1 }, loadedAt: 0, deliveredAt: null } };
  const before = totalResources(s); startRecording(s);
  assert.equal(recall(s, 'safety_margin').ok, true); assert.equal(s.supplyRun.phase, 'returning');
  assert.equal(s.supplyRun.reason, null); assert.equal(s.mission.phase, 'boarding');
  assert.deepEqual(totalResources(s), before);
  assert.ok(!rows(s).some(row => row.event?.id === 'supply.interrupted'));
  assert.equal(hash(deserialize(serialize(s))), hash(s));
});
