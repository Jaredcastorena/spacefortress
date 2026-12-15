import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION, SHUTTLE_FITS } from '../src/data.js';
import { deserialize, serialize, step, recall } from '../src/simulation.js';
import { routeDefinition } from '../src/region.js';
import { routeTime, routeFuel, resumeExpedition } from '../src/expedition.js';
import { onwardRoute, onwardStatus } from '../src/onward-travel.js';
import { validateOnward } from '../src/onward-persistence.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const fixture = suffix => readFileSync(new URL(`./fixtures/onward-schema86.${suffix}`, import.meta.url));
const raw = gunzipSync(fixture('json.gz')).toString();
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'state survives save and reload exactly');
const roundTrip = s => { const restored = deserialize(serialize(s)); same(restored, s); return restored; };
const remote = s => Object.keys(s.sites).find(id => id.startsWith('outcrop-'));

// Format fixtures deliberately synthesize route metadata on top of a genuine
// loaded flight. They test persistence, not evidence of a funded journey.
function flight({ target = 'wreck', fit = 'standard' } = {}) {
  const s = deserialize(raw), from = remote(s);
  s.shuttle.fit = s.mission.fit = fit;
  s.mission.capacity = SHUTTLE_FITS[fit].capacity;
  s.mission.site = target;
  s.mission.onward = { from, to: target };
  s.mission.remaining = onwardRoute(s, from, target).travel;
  s.mission.returnFuel = routeFuel(s, target) / 2;
  s.shuttle.supplies.fuel = s.mission.returnFuel;
  if (target === 'solar') {
    s.flags.salvageReturned = true;
    s.mission.kitReserved = true;
    Object.assign(s.shuttle.supplies, { alloy: 6, components: 2 });
  }
  return s;
}
function pending() {
  const s = deserialize(raw);
  step(s, s.mission.remaining);
  assert.equal(s.mission.phase, 'working');
  s.mission.onward = { from: s.mission.site, to: remote(s) };
  s.mission.phase = 'boarding';
  return s;
}
const reject = (base, mutate, message = /onward/i) => {
  const s = structuredClone(base); mutate(s);
  assert.throws(() => deserialize(JSON.stringify(s)), message);
};

test('genuine schema86 migration preserves every old field and original flight continuation', () => {
  const provenance = JSON.parse(fixture('provenance.json'));
  assert.equal(hash(fixture('json.gz')), provenance.gzipSha256);
  assert.equal(hash(raw), 'f0f00c6f9029c842f7aeeb0bfd1d179fd60c6fe4a3f5f5e4be88a6241483e170');
  assert.equal(hash(raw), provenance.jsonSha256);
  const old = JSON.parse(raw), s = deserialize(raw);
  assert.equal(old.version, 86); assert.equal(old.tick, 78);
  assert.equal(s.version, VERSION); assert.equal(Object.hasOwn(s.mission, 'onward'), false);
  old.version = VERSION; same(projectPreHydration(s), old); roundTrip(s);
  step(s, 3);
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 86;
  // Computed with the unmodified schema86 source, before the onward checkpoint.
  assert.equal(hash(JSON.stringify(normalized)), '7ad13f2c48087c46994d1e35b6354e9c3c26649abe8b6cb5bfd47e77bea60a49');
});

test('legacy schemas and orphan owners cannot smuggle onward metadata through migration', () => {
  const old = JSON.parse(raw), current = flight();
  reject(old, s => { s.mission.onward = { from: remote(s), to: 'wreck' }; }, /Legacy.*onward/i);
  reject(old, s => { s.sites.wreck.onward = null; }, /Legacy.*onward/i);
  for (const owner of ['root', 'shuttle', 'site', 'crew']) reject(current, s => {
    const value = { root: s, shuttle: s.shuttle, site: s.sites.wreck, crew: s.crew[0] }[owner];
    value.onward = { ...s.mission.onward };
  }, /onward route owner/i);
  reject(current, s => { s.mission = null; s.onward = { from: remote(s), to: 'wreck' }; }, /onward route owner/i);
});

test('onward persistence rejects malformed plans, impossible endpoints, phases and times', () => {
  const s = flight();
  for (const plan of [null, false, [], {}, { from: remote(s) }, { from: remote(s), to: 'wreck', travel: 1 }, { from: 2, to: 'wreck' }, { from: 'surface', to: 'wreck' }, { from: 'wreck', to: 'wreck' }, { from: 'unknown', to: 'wreck' }, { from: remote(s), to: 'surface' }]) {
    reject(s, state => { state.mission.onward = plan; });
  }
  for (const phase of ['working', 'returning']) reject(s, state => { state.mission.phase = phase; });
  reject(s, state => { state.mission.site = remote(state); });
  for (const remaining of [-1, 0, 1.5, s.mission.remaining + 1]) reject(s, state => { state.mission.remaining = remaining; }, /onward travel time/i);
  const boarding = pending();
  reject(boarding, state => { state.mission.remaining = 1; }, /onward travel time/i);
  reject(boarding, state => { state.mission.site = state.mission.onward.to; });
});

test('direct flight time survives every shuttle fit and home recall restores the home route', () => {
  for (const fit of Object.keys(SHUTTLE_FITS)) {
    const s = flight({ fit }), route = onwardRoute(s, s.mission.onward.from, s.mission.site);
    const home = routeDefinition(s, s.mission.site).travel + SHUTTLE_FITS[fit].travel;
    assert.ok(route.travel > home);
    assert.equal(routeTime(s, s.mission.site), route.travel);
    roundTrip(s);
    const restored = roundTrip(s); step(s, 3); step(restored, 3); same(s, restored);
    const reserve = s.mission.returnFuel, before = s.shuttle.supplies.fuel;
    assert.equal(recall(s).ok, true);
    assert.equal(s.mission.phase, 'returning');
    assert.equal(Object.hasOwn(s.mission, 'onward'), false);
    assert.equal(routeTime(s, s.mission.site), home); assert.equal(s.mission.remaining, home);
    assert.equal(s.mission.returnFuel, 0); assert.equal(s.shuttle.supplies.fuel || 0, before - reserve);
    roundTrip(s);
  }
});

test('pending boarding saves retain shortages and later crew needs without consuming supplies', () => {
  const s = pending(), crew = s.crew.find(c => c.id === s.mission.returnCrew[0]);
  crew.energy = 0;
  const before = serialize(s), stores = structuredClone(s.shuttle.supplies);
  assert.equal(onwardStatus(s, s.mission.onward.to).ok, false);
  validateOnward(s); roundTrip(s);
  assert.equal(serialize(s), before); assert.deepEqual(s.shuttle.supplies, stores);
});

test('resuming source work removes the pending route and records cancellation without payment', () => {
  const s = pending(), stores = structuredClone(s.shuttle.supplies), route = { ...s.mission.onward };
  startRecording(s);
  assert.equal(resumeExpedition(s).ok, true);
  assert.equal(s.mission.phase, 'working'); assert.equal(Object.hasOwn(s.mission, 'onward'), false);
  assert.deepEqual(s.shuttle.supplies, stores); roundTrip(s);
  const events = exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
  const cancelled = events.find(event => event.id === 'expedition.onward.cancelled');
  assert.ok(cancelled); assert.equal(cancelled.reason, 'player_resume');
  assert.equal(cancelled.from, `site:${route.from}`); assert.equal(cancelled.to, `site:${route.to}`);
  assert.ok(events.some(event => event.id === 'expedition.resumed'));
});

test('outbound onward saves require exact reserved home fuel and paid landing kit custody', () => {
  const s = flight();
  for (const reserve of [0, s.mission.returnFuel / 2, s.mission.returnFuel + 1]) reject(s, state => { state.mission.returnFuel = reserve; }, /onward return reserve/i);
  reject(s, state => { state.shuttle.supplies.fuel = 0; }, /onboard mission supplies/i);
  reject(s, state => { state.mission.kitReserved = true; }, /onward return reserve/i);
  const solar = flight({ target: 'solar' }); roundTrip(solar);
  reject(solar, state => { state.mission.kitReserved = false; }, /onward return reserve/i);
  reject(solar, state => { delete state.shuttle.supplies.components; }, /onboard mission supplies/i);
});

test('onward arrival clears route metadata and both replay branches remain identical', () => {
  const s = flight(), restored = roundTrip(s), duration = s.mission.remaining;
  step(s, duration); step(restored, duration); same(s, restored);
  assert.equal(s.mission.phase, 'working'); assert.equal(Object.hasOwn(s.mission, 'onward'), false);
  assert.equal(s.mission.remaining, 0); roundTrip(s);
});

test('solar onward flight holds its kit at a damaged dock and remains reloadable and recallable', () => {
  const s = flight({ target: 'solar' }), supplies = structuredClone(s.shuttle.supplies);
  const dock = s.sites.solar.tiles.find(tile => tile.building === 'dock');
  assert.ok(dock); dock.hp = 0;
  step(s, s.mission.remaining);
  assert.equal(s.mission.phase, 'outbound'); assert.equal(s.mission.remaining, 1);
  assert.equal(s.mission.kitReserved, true); assert.equal(s.mission.collector, false);
  assert.deepEqual(s.shuttle.supplies, supplies);
  assert.ok(s.mission.onward); const restored = roundTrip(s);
  assert.equal(recall(restored).ok, true);
  assert.equal(restored.mission.phase, 'returning');
  assert.equal(restored.mission.kitReserved, true); assert.equal(restored.mission.returnFuel, 0);
  assert.equal(restored.shuttle.supplies.alloy, 6); assert.equal(restored.shuttle.supplies.components, 2);
  assert.equal(Object.hasOwn(restored.mission, 'onward'), false); roundTrip(restored);
});
