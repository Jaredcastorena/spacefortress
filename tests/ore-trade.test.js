import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { extractTile } from '../src/extraction.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { passablePosition } from '../src/navigation.js';
import { horizontalNeighbors, positionOf } from '../src/spatial.js';
import { startRecording, exportRecording } from '../src/telemetry.js';
import { outsideTemperature } from '../src/thermal.js';
import { completeTradeJob, tradeStatus, updateTrade, validateTrade } from '../src/trade.js';

// Stage arrival and delivery as in the trade persistence tests. Deplete two
// native seams and project either one or both to historical ungraded stock.
function delivered(graded = true) {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface;
  const stock = site.tiles.find(tile => tile.building === 'stockpile').stock;
  const seams = site.tiles.filter(tile => tile.terrain === 'ore' && !tile.building && !tile.deposit);
  const first = extractTile(seams[0], site), second = extractTile(seams[1], site);
  add(stock, graded ? first.output : { ore: first.output.ore });
  add(stock, { ore: second.output.ore });
  syncResources(s);
  assert.equal(executeAction(s, 'trade.contact').ok, true);
  s.tick = s.trade.visitor.arrivesAt;
  for (const current of Object.values(s.sites)) {
    current.atmosphere.tick = s.tick;
    current.thermal.ambient = outsideTemperature(current, s.tick);
  }
  updateTrade(s, () => assert.fail('no pending jobs'));
  const order = executeAction(s, 'trade.order', { offer: 'export-ore' });
  assert.equal(order.ok, true, order.message);
  const job = s.jobs.find(candidate => candidate.id === order.job);
  assert.equal(job.sources.length, 1);
  add(job.materials, extract(job.sources[0].items, job.cost));
  const crew = s.crew.find(person => person.id === job.worker) || s.crew.find(person => !person.job && !person.carry);
  Object.assign(crew, horizontalNeighbors(positionOf(job)).find(p => passablePosition(site, p)));
  crew.job = job.id; crew.intent = null; job.worker = crew.id; job.remaining = 0;
  syncResources(s);
  return { s, crew, job, stock, grade: first.assay.id };
}

function finish({ s, crew, job }) {
  assert.equal(completeTradeJob(s, crew, job), true);
  s.jobs = s.jobs.filter(other => other !== job);
  crew.job = null; syncResources(s);
  return s.trade.history[0];
}

test('ore exchange consumes the delivered blend once and retains a detached receipt across reload', () => {
  const fixture = delivered(), { s, stock, job, grade } = fixture;
  const expected = { oreComposition: { [grade]: 3, pooled: 3 } };
  assert.deepEqual(job.materials, { ore: 6, _ore: expected.oreComposition });
  assert.deepEqual(stock._ore, { [grade]: 2, pooled: 2 });
  const before = totalResources(s), paid = job.materials._ore;
  startRecording(s);
  const exchange = finish(fixture);
  const event = exportRecording(s).trim().split('\n').map(JSON.parse).find(row => row.event?.id === 'trade.exchanged').event;
  assert.deepEqual(event.receipt, expected);
  assert.deepEqual(job.materials, {});
  assert.deepEqual(exchange.cost, { ore: 6 });
  assert.deepEqual(exchange.output, { alloy: 3 });
  assert.equal(s.trade.visitor.received.ore, 6);
  assert.equal(Object.hasOwn(s.trade.visitor.received, '_ore'), false);
  assert.equal(totalResources(s).ore, before.ore - 6);
  assert.equal(totalResources(s).alloy, before.alloy + 3);
  assert.notEqual(exchange.receipt.oreComposition, paid);
  tradeStatus(s).history[0].receipt.oreComposition.pooled = 0;
  for (const current of [s, deserialize(serialize(s))]) {
    const { receipt } = current.trade.history[0];
    assert.deepEqual(receipt, expected);
    assert.ok(Object.isFrozen(receipt) && Object.isFrozen(receipt.oreComposition));
  }
});

test('invalid ore custody cannot trigger payment or mint alloy', () => {
  const fixture = delivered(), { s, job, crew } = fixture;
  for (const value of [{ pooled: 6 }, { starfall: 5 }, { unknown: 6 }, { starfall: -1, pooled: 7 }]) {
    job.materials._ore = value;
    const before = serialize(s);
    assert.equal(completeTradeJob(s, crew, job), false);
    assert.ok(serialize(s) === before);
  }
});

test('only current ore sales admit valid historical blends and ungraded receipts stay empty', () => {
  const fixture = delivered(false), { s } = fixture;
  const exchange = finish(fixture);
  assert.deepEqual(exchange.receipt, {});
  s.version = 133;
  validateTrade(s);
  exchange.receipt = { oreComposition: { starfall: 6 } };
  assert.throws(() => validateTrade(s), /exchange receipt/);
  s.version = 134;
  for (const receipt of [
    { _ore: { starfall: 6 } }, { oreComposition: { starfall: 6 }, ore: 6 },
    { oreComposition: { pooled: 6 } }, { oreComposition: { starfall: 5 } },
    { oreComposition: { foreign: 6 } }, { oreComposition: { starfall: 7, pooled: -1 } },
    Object.defineProperty({}, 'oreComposition', { value: { starfall: 6 } }),
    { get oreComposition() { assert.fail('receipt accessor evaluated'); } },
  ]) {
    exchange.receipt = receipt;
    assert.throws(() => validateTrade(s), /exchange receipt/);
  }
});
