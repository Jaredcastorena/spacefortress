import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { executeAction, controlBindings, createAgentInterface, actionCatalog } from '../src/controls.js';
import { totalResources, quantity } from '../src/inventory.js';
import { materialsReady } from '../src/construction.js';
import { routeFuel } from '../src/expedition.js';
import { positionOf } from '../src/spatial.js';
import { TRADE, tradeStatus } from '../src/trade.js';
import { chronicleStatus } from '../src/chronicle.js';
import { observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';
import { depart } from './helpers/depart.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'saved state remains identical');
const act = (s, id, args = {}) => {
  const result = executeAction(s, id, args);
  assert.equal(result.ok, true, `${id}: ${result.message}`);
  return result;
};
const tick = s => act(s, 'simulation.step', { ticks: 1 });
const pad = s => s.sites.surface.tiles.find(t => t.building === 'shuttle' && t.z === 0);
const store = s => s.sites.surface.tiles.find(t => t.building === 'stockpile').stock;
const carrier = (s, job) => s.crew.find(c => c.delivery?.job === job.id);
const until = (s, label, predicate, limit = 100, advance = () => tick(s)) => {
  for (let n = 0; n < limit && !predicate(); n++) advance();
  assert.ok(predicate(), `${label} missing at tick ${s.tick}; ${s.crew[0].activity}`);
};
const resourceCounts = s => {
  const total = totalResources(s);
  return { alloy: total.alloy, components: total.components, cells: total.cells };
};
// Small generated region2 colony, original physical stores and ordinary controls.
// One hauler isolates each payment stage; no grants, teleportation or needs resets.
function colony({ workers = true, scrubber = true } = {}) {
  const s = createGame(74219, { regionSchema: 2 });
  for (const site of Object.values(s.sites)) for (const t of site.tiles) {
    if (t.machine && (t.building !== 'scrubber' || !scrubber)) act(s, 'production.enable', { site: site.id, ...positionOf(t), enabled: false });
  }
  for (const c of s.crew) {
    act(s, 'crew.routine', { crew: c.id, policy: 'work' });
    for (const labor of Object.keys(c.labors)) act(s, 'crew.labor', { crew: c.id, labor, enabled: workers && c.id === 'crew-0' && labor === 'hauling' });
  }
  return s;
}
function arrive(s, advance = () => tick(s)) {
  const before = resourceCounts(s), rng = s.rng;
  act(s, 'trade.contact');
  assert.equal(s.rng, rng, 'contact does not draw random numbers');
  assert.equal(s.trade.visitor.phase, 'inbound');
  for (let n = 0; n < TRADE.travelTicks; n++) advance();
  assert.equal(s.trade.visitor.phase, 'visiting');
  assert.deepEqual(resourceCounts(s), before, 'arrival does not grant merchant stock');
  assert.equal(s.trade.history.length, 0);
}
function order(s, offer = 'components') {
  const result = act(s, 'trade.order', { offer });
  const job = s.jobs.find(j => j.id === result.job);
  assert.equal(job.kind, 'trade');
  return job;
}
function recording(s) {
  const rows = []; let ticks = 0, initial;
  const flush = (restart = true) => {
    const chunk = exportRecording(s).trim().split('\n').map(JSON.parse), footer = chunk.at(-1);
    assert.equal(footer.active, true, `recording incomplete at tick ${s.tick}: ${footer.reason}`);
    assert.equal(footer.reason, null); assert.equal(footer.throughTick, s.tick);
    initial ??= chunk[0].initialState;
    rows.push(...chunk.filter(row => row.event || row.action));
    if (restart) { startRecording(s); ticks = 0; } else stopRecording(s);
  };
  assert.equal(startRecording(s).active, true);
  return { advance() { tick(s); if (++ticks === 4) flush(); }, finish() { flush(false); return { initial, rows }; } };
}

test('genuine schema85 migration preserves all prior state and leaves trade uninitialized', () => {
  const fixture = suffix => readFileSync(new URL(`./fixtures/trade-schema85.${suffix}`, import.meta.url));
  const gzip = fixture('json.gz'), raw = gunzipSync(gzip).toString(), provenance = JSON.parse(fixture('provenance.json'));
  assert.equal(hash(gzip), provenance.gzipSha256);
  assert.equal(hash(raw), '24d6358a2f0cf1998894b4af9b4e423bfc0d197ffdf3ecd4dd614e05d3cb20ce');
  assert.equal(hash(raw), provenance.jsonSha256);
  const old = JSON.parse(raw), s = deserialize(raw);
  assert.equal(old.version, 85); assert.equal(old.tick, 2);
  assert.equal(Object.hasOwn(s, 'trade'), false);
  old.version = VERSION; same(projectPreHydration(s), old); same(deserialize(serialize(s)), s);
  const before = serialize(s), rng = s.rng;
  tradeStatus(s); observe(s); createAgentInterface(() => s).definitions();
  assert.equal(serialize(s), before); assert.equal(s.rng, rng);
});

test('player and agent trade commands share strict schemas, state changes and rejection atomicity', () => {
  const player = colony(), agent = deserialize(serialize(player)), bindings = controlBindings(() => player), api = createAgentInterface(() => agent);
  const contact = actionCatalog().find(a => a.id === 'trade.contact'), exchange = actionCatalog().find(a => a.id === 'trade.order');
  assert.deepEqual(contact.parameters, { type: 'object', properties: {}, required: [], additionalProperties: false });
  assert.deepEqual(exchange.parameters.required, ['offer']);
  assert.deepEqual(exchange.parameters.properties.offer.enum, ['components', 'cells', 'export-food', 'export-ore', 'export-ice']);
  assert.equal(exchange.parameters.additionalProperties, false);
  assert.deepEqual(api.definitions().trade, TRADE);
  assert.equal(bindings.contactTrader(player).ok, true); assert.equal(api.act('trade.contact').ok, true); same(player, agent);
  act(player, 'simulation.step', { ticks: TRADE.travelTicks }); act(agent, 'simulation.step', { ticks: TRADE.travelTicks });
  startRecording(player); startRecording(agent);
  assert.equal(bindings.orderTrade(player, 'components').ok, true); assert.equal(api.act('trade.order', { offer: 'components' }).ok, true); same(player, agent);
  for (const [s, source] of [[player, 'player'], [agent, 'agent']]) {
    const row = exportRecording(s).trim().split('\n').map(JSON.parse).find(r => r.kind === 'action.requested');
    assert.equal(row.action.id, 'trade.order'); assert.equal(row.action.source, source);
    const before = serialize(s);
    for (const args of [{}, { offer: 'unknown' }, { offer: 1 }, { offer: 'cells', extra: true }, { offer: 'cells' }]) assert.equal(executeAction(s, 'trade.order', args).ok, false);
    assert.equal(executeAction(s, 'trade.contact', { extra: true }).ok, false);
    assert.equal(serialize(s), before, 'malformed and concurrent orders are atomic');
    stopRecording(s);
  }
});

test('a recorded exchange physically delivers alloy, works, drops finite goods and hauls them to storage', () => {
  // General hauling also fills machine inputs. Pause the scrubber at setup so
  // this bounded single-hauler scenario measures the purchased cargo route.
  const s = colony({ scrubber: false }), trace = recording(s), before = resourceCounts(s), stocked = store(s).components;
  arrive(s, trace.advance); const job = order(s), visitor = s.trade.visitor.id;
  assert.equal(job.tradeVisit, visitor); assert.equal(job.work, 8); assert.deepEqual(job.cost, { alloy: 4 });
  assert.equal(store(s).alloy, before.alloy - 4); assert.deepEqual(resourceCounts(s), before);
  assert.deepEqual(s.trade.visitor.stock, { components: 6, cells: 2, alloy: 12 });
  let carried = false, delivered = false, worked = false;
  until(s, 'paid exchange', () => s.trade.history.length === 1, 100, () => {
    if (carrier(s, job)) carried = true;
    if (job.materials.alloy === 4) delivered = true;
    if (job.remaining < job.work) worked = true;
    if (!materialsReady(job)) assert.equal(job.remaining, job.work, 'work cannot predate full payment delivery');
    assert.deepEqual(resourceCounts(s), before, 'reserved, carried and staged payment retains physical ownership');
    trace.advance();
  });
  assert.ok(carried && delivered && worked, 'ordinary job visits every payment and work phase');
  assert.equal(s.jobs.some(j => j.id === job.id), false);
  assert.deepEqual(resourceCounts(s), { alloy: before.alloy - 4, components: before.components + 2, cells: before.cells });
  assert.equal(pad(s).drop.components, 2); assert.equal(store(s).components, stocked);
  assert.deepEqual(s.trade.visitor.stock, { components: 4, cells: 2, alloy: 12 });
  until(s, 'purchased cargo stored', () => store(s).components === stocked + 2, 60, trace.advance);
  const { initial, rows } = trace.finish(), replay = deserialize(JSON.stringify(initial));
  for (const row of rows) if (row.kind === 'action.requested') executeAction(replay, row.action.id, row.action.args, 'test');
  same(s, replay); same(deserialize(serialize(s)), s);
  const events = rows.filter(r => r.event).map(r => r.event);
  assert.ok(events.some(e => e.id === 'job.completed' && e.entity === job.id));
  assert.ok(events.some(e => e.id === 'inventory.transferred' && e.resources?.components === 2 && e.from?.slot === 'drop'));
  assert.ok(events.some(e => e.id === 'inventory.transferred' && e.resources?.components === 2 && e.to?.slot === 'stock'));
  assert.ok(events.some(e => e.id.startsWith('trade.') && e.job === job.id));
});

test('eight-alloy cell payment uses multiple finite trips and resumes identically from a carried-payment save', () => {
  const s = colony(); arrive(s); const before = resourceCounts(s), job = order(s, 'cells');
  until(s, 'first payment pickup', () => !!carrier(s, job));
  assert.equal(carrier(s, job).carry.alloy, 6); assert.equal(quantity(job.materials), 0); assert.equal(job.remaining, job.work);
  const copy = deserialize(serialize(s)); same(copy, s);
  let partial = false;
  until(s, 'cell exchange', () => s.trade.history.length === 1, 100, () => {
    if (job.materials.alloy === 6) { partial = true; assert.equal(job.remaining, job.work); }
    const owned = (job.materials.alloy || 0) + job.sources.reduce((n, source) => n + (source.items.alloy || 0), 0) + s.crew.filter(c => c.delivery?.job === job.id).reduce((n, c) => n + (c.carry?.alloy || 0), 0);
    assert.equal(owned, 8); assert.equal(totalResources(s).alloy, before.alloy);
    tick(s); tick(copy);
  });
  assert.ok(partial, 'six units are delivered before the remaining two'); same(s, copy);
  assert.deepEqual(resourceCounts(s), { alloy: before.alloy - 8, components: before.components, cells: before.cells + 1 });
  assert.equal(s.trade.visitor.stock.cells, 1); assert.equal(pad(s).drop.cells, 1);
});

test('cancellation preserves payment at reservation, carrier and delivered stages without earning goods or reputation', () => {
  for (const phase of ['reserved', 'carried', 'delivered']) {
    const s = colony({ scrubber: false }); arrive(s); const before = resourceCounts(s), job = order(s);
    if (phase === 'carried') until(s, 'carried payment', () => !!carrier(s, job));
    if (phase === 'delivered') until(s, 'delivered payment', () => job.materials.alloy === 4);
    const c = carrier(s, job);
    act(s, 'job.cancel', { job: job.id });
    assert.equal(s.jobs.some(j => j.id === job.id), false); assert.deepEqual(resourceCounts(s), before);
    assert.equal(s.trade.reputation, 0); assert.equal(s.trade.history.length, 0); assert.equal(s.trade.visitor.stock.components, 6);
    if (phase === 'carried') { assert.equal(c.carry.alloy, 4); assert.equal(c.delivery, null); }
    if (phase === 'delivered') assert.equal(pad(s).drop.alloy, 4);
    same(deserialize(serialize(s)), s);
    until(s, `${phase} refund hauled to depot`, () => store(s).alloy === before.alloy, 60);
    assert.deepEqual(resourceCounts(s), before);
  }
});

test('visitor expiry cancels an unpaid reserved order, removes stock and preserves the refund across reload', () => {
  const s = colony({ workers: false }); arrive(s);
  const before = resourceCounts(s), job = order(s), expires = s.trade.visitor.expiresAt;
  assert.equal(expires - s.tick, TRADE.visitTicks);
  act(s, 'simulation.step', { ticks: TRADE.visitTicks - 1 });
  assert.equal(s.jobs.some(j => j.id === job.id), true); assert.equal(s.trade.visitor.phase, 'visiting');
  tick(s);
  assert.equal(s.tick, expires); assert.equal(s.trade.visitor, null); assert.equal(s.jobs.some(j => j.id === job.id), false);
  assert.deepEqual(resourceCounts(s), before); assert.equal(store(s).alloy, before.alloy);
  assert.equal(s.trade.reputation, 0); assert.equal(s.trade.history.length, 0);
  assert.equal(tradeStatus(s).phase, 'cooldown'); same(deserialize(serialize(s)), s);
  const serialized = serialize(s);
  assert.equal(executeAction(s, 'trade.order', { offer: 'components' }).ok, false);
  assert.equal(executeAction(s, 'trade.contact').ok, false); assert.equal(serialize(s), serialized);
});

test('three delivered exchanges exhaust finite component stock and persist the reduced next price', () => {
  const s = colony(); arrive(s); const before = resourceCounts(s);
  for (let count = 1; count <= 3; count++) {
    const job = order(s); assert.equal(job.cost.alloy, 4);
    until(s, `exchange ${count}`, () => s.trade.history.length === count, 100);
    assert.equal(s.trade.reputation, count); assert.equal(s.trade.visitor.stock.components, 6 - count * 2);
  }
  assert.deepEqual(resourceCounts(s), { alloy: before.alloy - 12, components: before.components + 6, cells: before.cells });
  const saved = serialize(s), copy = deserialize(saved); same(copy, s);
  assert.equal(tradeStatus(copy).offers.find(o => o.id === 'cells').cost.alloy, 7);
  assert.equal(executeAction(copy, 'trade.order', { offer: 'components' }).ok, false); assert.equal(serialize(copy), saved);
  const job = order(copy, 'cells'); assert.equal(job.cost.alloy, 7);
  until(copy, 'discounted exchange', () => copy.trade.history.length === 4, 100);
  assert.deepEqual(resourceCounts(copy), { alloy: before.alloy - 19, components: before.components + 6, cells: before.cells + 1 });
  assert.equal(new Set(copy.trade.history.map(entry => entry.id)).size, 4); same(deserialize(serialize(copy)), copy);
});

test('trade history and purchased cargo survive supplied travel, an in-flight reload and paid recall', () => {
  const s = colony({ scrubber: false }); arrive(s); const before = resourceCounts(s), job = order(s);
  until(s, 'pre-travel exchange', () => s.trade.history.length === 1, 100);
  until(s, 'pre-travel purchased goods stored', () => store(s).components === before.components + 2, 60);
  const history = structuredClone(s.trade.history), visit = s.trade.visitor.id;
  assert.equal(history[0].job, job.id);
  const beforeTravel = chronicleStatus(s), contact = beforeTravel.entries.find(entry => entry.kind === 'contact'), exchange = beforeTravel.entries.find(entry => entry.kind === 'trade');
  assert.equal(beforeTravel.total, 2); assert.equal(beforeTravel.counts.contact, 1); assert.equal(beforeTravel.counts.trade, 1);
  assert.equal(contact.subject, visit); assert.equal(contact.site, 'site:surface');
  assert.equal(exchange.subject, history[0].id); assert.deepEqual(exchange.actors, [history[0].actor]);
  assert.deepEqual(exchange.details, { faction: `faction:${TRADE.faction.id}`, visit, offer: history[0].offer, cost: history[0].cost, output: history[0].output });
  for (const mutate of [
    entry => { entry.details.cost.alloy += 1; },
    entry => { entry.details.output.components += 1; },
    entry => { entry.details.visit = 'trade-visit-2'; },
    entry => { entry.details.offer = 'cells'; },
    entry => { entry.actors = ['crew-1']; },
    entry => { entry.tick -= 1; },
  ]) {
    const forged = structuredClone(s);
    mutate(forged.chronicle.entries.find(entry => entry.id === exchange.id));
    assert.throws(() => deserialize(serialize(forged)), /chronicle/i, 'saved milestones must match the durable paid exchange');
  }
  // Original paid supplies and ordinary loading/boarding; every available crew
  // member may haul so the flight checks do not depend on one passenger's duty.
  for (const c of s.crew) act(s, 'crew.labor', { crew: c.id, labor: 'hauling', enabled: true });
  const loading = act(s, 'freight.load', { items: { components: 2 } }).job;
  until(s, 'purchased goods loaded', () => !s.jobs.some(j => j.id === loading), 100);
  assert.equal(s.shuttle.freight.components, 2); assert.equal(store(s).components, before.components);
  const fuel = totalResources(s).fuel, paidRoute = routeFuel(s, 'wreck');
  const result = depart(s, 'wreck'); assert.equal(result.ok, true, result.message);
  assert.equal(s.mission.phase, 'outbound'); assert.equal(s.mission.site, 'wreck');
  assert.ok(s.shuttle.supplies.fuel > 0, 'return propellant is physically aboard');
  assert.ok(s.mission.crew.every(id => s.crew.find(c => c.id === id).site === 'transit'));
  const copy = deserialize(serialize(s)); same(copy, s);
  const checkCustody = state => {
    assert.deepEqual(state.trade.history, history); assert.equal(state.trade.reputation, 1);
    const retained = chronicleStatus(state);
    assert.deepEqual(retained.entries.find(entry => entry.id === contact.id), contact);
    assert.deepEqual(retained.entries.find(entry => entry.id === exchange.id), exchange);
    assert.equal(state.shuttle.freight.components, 2);
    assert.deepEqual(resourceCounts(state), { alloy: before.alloy - 4, components: before.components + 2, cells: before.cells });
    if (state.trade.visitor) { assert.equal(state.trade.visitor.id, visit); assert.equal(state.trade.visitor.received.alloy, 4); }
  };
  checkCustody(s); checkCustody(copy);
  until(s, 'supplied wreck landing', () => s.mission?.phase === 'working', 100, () => { tick(s); tick(copy); checkCustody(s); checkCustody(copy); });
  assert.ok(s.mission.crew.every(id => s.crew.find(c => c.id === id).site === 'wreck')); same(s, copy);
  const landed = chronicleStatus(s), arrival = landed.entries.find(entry => entry.kind === 'arrival');
  assert.equal(landed.total, 3); assert.equal(landed.counts.arrival, 1);
  assert.equal(arrival.subject, 'site:wreck'); assert.equal(arrival.site, 'site:wreck');
  assert.deepEqual(arrival.actors, s.mission.crew);
  assert.deepEqual(arrival.details, { from: 'site:surface', to: 'site:wreck', route: 'route-wreck' });
  assert.deepEqual(landed.firstVisits, { 'site:wreck': { id: arrival.id, tick: arrival.tick } });
  assert.deepEqual(chronicleStatus(deserialize(serialize(s))), landed);
  act(s, 'expedition.recall'); act(copy, 'expedition.recall');
  until(s, 'paid return home', () => s.mission === null, 100, () => { tick(s); tick(copy); checkCustody(s); checkCustody(copy); });
  assert.equal(totalResources(s).fuel, fuel - paidRoute); assert.ok(s.crew.every(c => c.site === 'surface' && c.health > 0));
  same(s, copy); same(deserialize(serialize(s)), s);
  const unloading = act(s, 'freight.unload', { site: 'surface', items: { components: 2 } }).job;
  until(s, 'returned purchased goods unloaded', () => !s.jobs.some(j => j.id === unloading), 100);
  assert.equal(s.shuttle.freight.components || 0, 0); assert.deepEqual(s.trade.history, history); assert.equal(s.trade.reputation, 1);
  assert.deepEqual(resourceCounts(s), { alloy: before.alloy - 4, components: before.components + 2, cells: before.cells });
  assert.deepEqual(chronicleStatus(s), landed, 'home return and cargo unloading retain all observed trade and arrival milestones');
  same(deserialize(serialize(s)), s);
});
