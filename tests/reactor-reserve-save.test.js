import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { deserialize, serialize, step } from '../src/simulation.js';
import { tileAt } from '../src/spatial.js';
import { initializeStorage } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { setReactorReserve, reactorReserveStatus } from '../src/reactor-reserve.js';
import { validateOriginalReactorReserves, validateReactorReserves } from '../src/reactor-reserve-persistence.js';

const file = suffix => readFileSync(new URL(`./fixtures/reactor-reserve-schema125.${suffix}`, import.meta.url));
const raw125 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const policy = (startAt = 25, stopAt = 75, running = false) => ({ schema: 1, startAt, stopAt, running });
const current = () => deserialize(raw125);
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
const ok = result => assert.equal(result.ok, true, result.message);
const reactor = s => tileAt(s.sites.surface, { x: 12, y: 11, z: 0 });
function fixture() {
  // Prepared empty reactor installation isolates save behavior; no fuel or
  // resources are granted, and this is not a paid construction acceptance.
  const s = current(), t = reactor(s); t.building = 'reactor'; t.hp = 100;
  initializeStorage(t); initializeElectrical(t); refreshPower(s, s.sites.surface); return s;
}
function configured() { const s = fixture(), t = reactor(s); ok(setReactorReserve(s, 'surface', t.x, t.y, true, 25, 75, t.z)); return s; }
function minimal(z = 0) {
  const tile = { x: 0, y: 0, z, building: 'reactor', reactor: { output: 100, tripped: false, heat: 0 }, reactorReserve: policy() };
  return { version: VERSION, sites: { surface: { id: 'surface', size: 1, levels: [{ z }], tiles: [tile] } }, rng: 42, resources: { fuel: 4 } };
}
const first = s => s.sites.surface.tiles[0];

test('reactor reserve genuine125 changes only version and preserves exact seasonal day-shift two-tick continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw125), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'cae2de55fbe0e6607055b96d0dd459670460894e24baaa1647d0589d083ccc98');
  assert.equal(provenance.sourceFileCount, 230); assert.equal(provenance.tickCap, 2);
  assert.deepEqual(provenance.commands, [{ id: 'crew.shift', args: { crew: 'crew-0', shift: 'day' } }]);
  assert.equal(hash(JSON.stringify(provenance.commands)), provenance.actionTraceSHA256);
  const original = JSON.parse(raw125), s = current();
  assert.equal(original.version, 125); assert.equal(original.tick, 0); assert.equal(s.version, VERSION);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  assert.deepEqual(s.seasonCalendar, provenance.start.seasonCalendar); assert.equal(s.crew[0].workShift, 'day');
  assert.ok(Object.values(s.sites).every(site => site.tiles.every(t => !Object.hasOwn(t, 'reactorReserve'))));
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  assert.deepEqual(s.seasonCalendar, provenance.continuation.seasonCalendar); assert.equal(s.crew[0].workShift, 'day');
  assert.ok(Object.values(s.sites).every(site => site.tiles.every(t => !Object.hasOwn(t, 'reactorReserve'))));
  const future = JSON.parse(serialize(s)); future.version = 125;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('reactor reserve absent configured and removed policies retain exact saves and next-tick continuation', () => {
  const removed = configured(), t = reactor(removed); ok(setReactorReserve(removed, 'surface', t.x, t.y, false, 25, 75, t.z));
  const cases = [current(), fixture(), configured(), removed];
  assert.deepEqual(cases.map(s => reactor(s).reactorReserve), [undefined, undefined, policy(), undefined]);
  for (const s of cases) {
    const before = serialize(s); validateOriginalReactorReserves(s); validateReactorReserves(s);
    reactorReserveStatus(s, 'surface', 12, 11, 0); assert.equal(serialize(s), before);
    const copy = roundTrip(s); step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  }
});

test('reactor reserve admission preserves both saved latches independently of charge without changing caches fuel or heat', () => {
  for (const running of [false, true]) {
    const s = configured(), t = reactor(s);
    // Synthetic saved-latch comparison. Admission must not infer a new latch
    // from present charge or require fuel/automatic demand to be available.
    t.reactorReserve.running = running;
    const before = serialize(s), policyIdentity = t.reactorReserve;
    validateReactorReserves(s); assert.equal(t.reactorReserve, policyIdentity); assert.equal(serialize(s), before);
    const copy = roundTrip(s); assert.equal(reactor(copy).reactorReserve.running, running);
    assert.deepEqual(copy.sites.surface.power, s.sites.surface.power);
    assert.deepEqual(reactor(copy).machine.input, t.machine.input); assert.deepEqual(reactor(copy).reactor, t.reactor);
  }
});

test('reactor reserve current policy values require exact integer thresholds and boolean running', () => {
  for (const [startAt, stopAt] of [[0, 1], [0, 100], [25, 75], [99, 100]]) for (const running of [false, true]) {
    const s = minimal(); first(s).reactorReserve = policy(startAt, stopAt, running); validateReactorReserves(s);
  }
  for (const change of [
    p => { p.schema = 2; }, p => { p.schema = '1'; }, p => { p.startAt = -1; }, p => { p.startAt = 25.5; },
    p => { p.startAt = '25'; }, p => { p.startAt = NaN; }, p => { p.stopAt = Infinity; }, p => { p.stopAt = 101; },
    p => { p.stopAt = p.startAt; }, p => { p.stopAt = 0; }, p => { p.running = 0; }, p => { p.running = 'false'; },
    p => { delete p.running; }, p => { p.extra = true; },
  ]) {
    const s = minimal(); change(first(s).reactorReserve); assert.throws(() => validateReactorReserves(s), /reactor reserve/i);
  }
});

test('reactor reserve current JSON admission rejects malformed policies without rewriting the input', () => {
  const base = configured();
  for (const change of [
    t => { t.reactorReserve = null; }, t => { t.reactorReserve = false; }, t => { t.reactorReserve = []; },
    t => { t.reactorReserve = {}; }, t => { t.reactorReserve.schema = 2; }, t => { t.reactorReserve.startAt = '25'; },
    t => { t.reactorReserve.stopAt = 25; }, t => { t.reactorReserve.running = 1; }, t => { t.reactorReserve.extra = 0; },
    t => { t.reactor.reactorReserve = t.reactorReserve; delete t.reactorReserve; },
    t => { t.machine.reactorReserve = t.reactorReserve; delete t.reactorReserve; },
  ]) {
    const s = structuredClone(base); change(reactor(s)); const before = serialize(s);
    assert.throws(() => validateReactorReserves(s), /reactor reserve/i);
    assert.throws(() => deserialize(before), /reactor reserve/i); assert.equal(serialize(s), before);
  }
});

test('reactor reserve original125 rejects canonical root nested and escaped future fields before migration', () => {
  for (const change of [
    s => { s.reactorReserve = policy(); }, s => { s.sites.surface.tiles[0].reactorReserve = policy(); },
    s => { s.extra = { reactorReserve: null }; }, s => { s.extra = [{ reactor_reserve: policy() }]; },
    s => { s.extra = { 'REACTOR-RESERVE': policy() }; }, s => { s.extra = { reactorReserveBackup: policy() }; },
  ]) {
    const s = JSON.parse(raw125); change(s); const before = JSON.stringify(s);
    assert.throws(() => validateOriginalReactorReserves(s), /reactor reserve/i);
    assert.throws(() => deserialize(before), /reactor reserve/i); assert.equal(JSON.stringify(s), before);
  }
  const escaped = raw125.replace('"version":125', '"version":125,"reactor\\u0052eserve":{"schema":1,"startAt":25,"stopAt":75,"running":false}');
  assert.notEqual(escaped, raw125); assert.throws(() => deserialize(escaped), /reactor reserve/i);
});

test('reactor reserve original guard uses captured versions preserves absence and rejects accessor versions', () => {
  for (const version of [40, 81, 119, 124, 125]) {
    const s = { version, rng: 42, resources: { fuel: 4 } }, before = JSON.stringify(s);
    validateOriginalReactorReserves(s); validateReactorReserves(s); assert.equal(JSON.stringify(s), before);
    s.version = VERSION; s.extra = { reactorReserve: policy() }; const future = JSON.stringify(s);
    assert.throws(() => validateOriginalReactorReserves(s, version), /reactor reserve/i); assert.equal(JSON.stringify(s), future);
  }
  for (const version of [undefined, null, 39, 125.5, '125', NaN, Infinity]) assert.throws(() => validateOriginalReactorReserves({ version }), /reactor reserve/i);
  let reads = 0; const s = {}; Object.defineProperty(s, 'version', { enumerable: true, get() { reads++; return 125; } });
  assert.throws(() => validateOriginalReactorReserves(s), /reactor reserve/i); assert.equal(reads, 0);
});

test('reactor reserve original field scan rejects hidden inherited symbol and accessor identities without getter reads', () => {
  let reads = 0;
  for (const change of [
    s => Object.defineProperty(s, 'reactorReserve', { value: policy() }),
    s => Object.defineProperty(s, 'reactorReserve', { enumerable: true, get() { reads++; return policy(); } }),
    s => { s.extra = Object.create({ reactorReserve: policy() }); }, s => { s.extra = { [Symbol('reactorReserve')]: policy() }; },
    s => { s.extra = {}; Object.defineProperty(s.extra, 'reactor_reserve', { get() { reads++; return policy(); } }); },
  ]) { const s = { version: 125 }; change(s); assert.throws(() => validateOriginalReactorReserves(s), /reactor reserve/i); }
  assert.equal(reads, 0);
});

test('reactor reserve physical ownership admits declared nonzero decks and rejects displaced foreign or removed reactors', () => {
  for (const z of [0, -2, 4]) { const s = minimal(z), before = JSON.stringify(s); validateReactorReserves(s); assert.equal(JSON.stringify(s), before); }
  const decks = minimal(); decks.sites.surface.levels.push({ z: 4 });
  decks.sites.surface.tiles.push({ ...structuredClone(first(decks)), z: 4 }); validateReactorReserves(decks);
  decks.sites.surface.tiles.reverse(); assert.throws(() => validateReactorReserves(decks), /reactor reserve/i);
  for (const change of [
    s => { s.version = 125; }, s => { first(s).building = 'battery'; }, s => { delete first(s).reactor; },
    s => { first(s).x = 1; }, s => { first(s).y = -1; }, s => { first(s).z = 2; }, s => { first(s).site = 'wreck'; },
    s => { s.sites.surface.id = 'wreck'; }, s => { s.sites.surface.size = 2; }, s => { s.sites.surface.levels = [{ z: 0 }, { z: 0 }]; },
    s => { s.sites.surface.levels[0].z = '0'; }, s => { s.extra = first(s); s.sites.surface.tiles = [{ x: 0, y: 0, z: 0 }]; },
    s => { s.reactorReserve = first(s).reactorReserve; delete first(s).reactorReserve; },
    s => { first(s).reactor.reactorReserve = first(s).reactorReserve; delete first(s).reactorReserve; },
  ]) { const s = minimal(); change(s); assert.throws(() => validateReactorReserves(s), /reactor reserve/i); }
  const broken = minimal(); first(broken).hp = 0; first(broken).reactor.tripped = true; validateReactorReserves(broken);
});

test('reactor reserve ownership rejects shared policy tile site table and hidden ancestor aliases', () => {
  for (const choose of [s => s, s => s.sites, s => s.sites.surface, s => s.sites.surface.levels, s => s.sites.surface.tiles, first, s => first(s).reactorReserve]) {
    for (const hidden of [false, true]) {
      const s = minimal(); if (hidden) Object.defineProperty(s, 'extra', { value: choose(s) }); else s.extra = choose(s);
      assert.throws(() => validateReactorReserves(s), /reactor reserve/i);
    }
  }
  const s = minimal(); s.sites.surface.size = 2; s.sites.surface.tiles = Array(4).fill(first(s));
  assert.throws(() => validateReactorReserves(s), /reactor reserve/i);
});

test('reactor reserve descriptors prototypes and physical address accessors reject without getter reads', () => {
  let reads = 0;
  const getter = value => ({ enumerable: true, get() { reads++; return value; } });
  for (const change of [
    s => Object.defineProperty(first(s), 'reactorReserve', { value: policy(), enumerable: false }),
    s => Object.defineProperty(first(s), 'reactorReserve', getter(policy())),
    s => Object.defineProperty(first(s).reactorReserve, 'running', getter(false)),
    s => Object.defineProperty(first(s).reactorReserve, 'schema', { value: 1, enumerable: false }),
    s => { first(s).reactorReserve[Symbol('schema')] = 1; },
    s => { first(s).reactorReserve = Object.create({ schema: 1, startAt: 25, stopAt: 75, running: false }); },
    s => { first(s).reactorReserve = Object.assign(Object.create({ extra: true }), policy()); },
    s => { s.extra = Object.create({ reactorReserve: policy() }); }, s => { s[Symbol('reactorReserve')] = policy(); },
    s => { s.extra = first(s); Object.defineProperty(s, 'sites', getter(s.sites)); },
    s => { s.extra = first(s); Object.defineProperty(s.sites, 'surface', getter(s.sites.surface)); },
    s => { s.extra = first(s); Object.defineProperty(s.sites.surface, 'tiles', getter(s.sites.surface.tiles)); },
    s => { s.extra = first(s); Object.defineProperty(s.sites.surface.tiles, '0', getter(first(s))); },
    s => Object.defineProperty(first(s), 'x', getter(0)), s => Object.defineProperty(first(s), 'z', getter(0)),
    s => Object.defineProperty(first(s), 'building', getter('reactor')), s => Object.defineProperty(first(s), 'reactor', getter(first(s).reactor)),
    s => Object.defineProperty(s.sites.surface, 'size', getter(1)),
    s => Object.defineProperty(s.sites.surface, 'levels', getter(s.sites.surface.levels)),
    s => Object.defineProperty(s.sites.surface.levels[0], 'z', getter(0)),
    s => Object.defineProperty(s, 'version', getter(VERSION)),
  ]) { const s = minimal(); change(s); assert.throws(() => validateReactorReserves(s), /reactor reserve/i); }
  for (const choose of [s => s, s => s.sites, s => s.sites.surface, s => s.sites.surface.levels, s => s.sites.surface.tiles, first]) {
    const s = minimal(); Object.setPrototypeOf(choose(s), { foreign: true }); assert.throws(() => validateReactorReserves(s), /reactor reserve/i);
  }
  assert.equal(reads, 0);
});

test('reactor reserve validators preserve unrelated prose absent fields and plain null-prototype policy records', () => {
  for (const enabled of [false, true]) {
    const s = minimal(); if (!enabled) delete first(s).reactorReserve;
    s.name = 'reactorReserve'; s.log = [{ message: 'Set reactor_reserve only when wanted.' }];
    const before = JSON.stringify(s), resources = s.resources;
    validateOriginalReactorReserves(s); validateReactorReserves(s);
    assert.equal(JSON.stringify(s), before); assert.equal(s.resources, resources);
  }
  const s = minimal(); first(s).reactorReserve = Object.assign(Object.create(null), policy()); validateReactorReserves(s);
});
