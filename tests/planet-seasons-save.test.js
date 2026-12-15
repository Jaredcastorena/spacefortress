import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { seasonStatus } from '../src/planet-seasons.js';
import { validateOriginalSeasons, validateSeasons } from '../src/season-persistence.js';

const file = suffix => readFileSync(new URL(`./fixtures/planet-seasons-schema124.${suffix}`, import.meta.url));
const raw124 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const calendar = () => ({ schema: 1, mode: 'planetary' });
const current = () => deserialize(raw124);
const minimal = () => ({ version: VERSION, region: { schema: 3 }, daylightCalendar: { schema: 2, mode: 'planetary' }, seasonCalendar: calendar(), rng: 42, resources: { water: 4 } });
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
const ambients = s => Object.fromEntries(Object.values(s.sites).map(site => [site.id, site.thermal.ambient]));

test('planet seasons genuine124 changes only version and preserves exact two-tick day-shift continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw124), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '2b7171e6bc4c60b1edae3a18e8b98cc73b5842db7b9d061883af57d1ea755477');
  assert.equal(provenance.sourceFileCount, 228); assert.equal(provenance.tickCap, 2);
  assert.deepEqual(provenance.commands, [{ id: 'crew.shift', args: { crew: 'crew-0', shift: 'day' } }]);
  assert.equal(hash(JSON.stringify(provenance.commands)), provenance.actionTraceSHA256);
  const original = JSON.parse(raw124), s = current();
  assert.equal(original.version, 124); assert.equal(original.tick, 0); assert.equal(s.version, VERSION);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  assert.equal(Object.hasOwn(s, 'seasonCalendar'), false); assert.equal(s.crew[0].workShift, 'day');
  assert.deepEqual(s.daylightCalendar, provenance.start.daylightCalendar); assert.deepEqual(ambients(s), provenance.start.ambient);
  for (const site of Object.values(s.sites)) assert.equal(seasonStatus(s, site), null);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  assert.equal(Object.hasOwn(s, 'seasonCalendar'), false); assert.equal(s.crew[0].workShift, 'day');
  assert.deepEqual(ambients(s), provenance.continuation.ambient);
  const future = JSON.parse(serialize(s)); future.version = 124;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('planet seasons native region3 enabled and retained or older-region absent saves roundtrip with exact next ticks', () => {
  const cases = [createGame(13), current(), createGame(13, { regionSchema: 1 }), createGame(13, { regionSchema: 2 })];
  assert.deepEqual(cases.map(s => s.seasonCalendar), [calendar(), undefined, undefined, undefined]);
  for (const s of cases) {
    const before = serialize(s); validateOriginalSeasons(s); validateSeasons(s);
    for (const id of Object.keys(s.sites)) seasonStatus(s, id);
    assert.equal(serialize(s), before);
    const copy = roundTrip(s); step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  }
});

test('planet seasons absence preserves genuine120 calendar1 and current calendar2 without granting a seasonal model', () => {
  const old120 = gunzipSync(readFileSync(new URL('./fixtures/planet-climate-schema120.json.gz', import.meta.url))).toString();
  for (const raw of [old120, raw124]) {
    const original = JSON.parse(raw), s = deserialize(raw); original.version = VERSION;
    assert.equal(serialize(s), serialize(original)); assert.equal(Object.hasOwn(s, 'seasonCalendar'), false);
    validateSeasons(s); roundTrip(s);
    for (const site of Object.values(s.sites)) assert.equal(seasonStatus(s, site), null);
  }
});

test('planet seasons original124 rejects any seasonal field before mutation including escaped and nested identities', () => {
  for (const value of [null, false, 0, {}, [], calendar()]) {
    const s = JSON.parse(raw124); s.seasonCalendar = value; const bytes = JSON.stringify(s);
    assert.throws(() => validateOriginalSeasons(s), /season calendar/i);
    assert.throws(() => deserialize(bytes), /season calendar/i); assert.equal(JSON.stringify(s), bytes);
  }
  for (const name of ['season_calendar', 'SEASON-CALENDAR', 'seasonCalendarBackup']) {
    const s = JSON.parse(raw124); s.extra = [{ [name]: calendar() }]; const bytes = JSON.stringify(s);
    assert.throws(() => validateOriginalSeasons(s), /season calendar/i);
    assert.throws(() => deserialize(bytes), /season calendar/i); assert.equal(JSON.stringify(s), bytes);
  }
  const escaped = raw124.replace('"version":124', '"version":124,"season\\u0043alendar":{"schema":1,"mode":"planetary"}');
  assert.notEqual(escaped, raw124); assert.throws(() => deserialize(escaped), /season calendar/i);
});

test('planet seasons original-version guard rejects all older schemas using the captured version without changing state', () => {
  for (const version of [40, 76, 119, 120, 123, 124]) {
    const absent = { version, rng: 42, resources: { food: 3 } }, before = JSON.stringify(absent);
    validateOriginalSeasons(absent); validateSeasons(absent); assert.equal(JSON.stringify(absent), before);
    const future = { ...absent, version: VERSION, seasonCalendar: calendar() }, bytes = JSON.stringify(future);
    assert.throws(() => validateOriginalSeasons(future, version), /season calendar/i); assert.equal(JSON.stringify(future), bytes);
  }
});

test('planet seasons original admission rejects hidden inherited symbol and accessor identities without getter reads', () => {
  let reads = 0;
  for (const change of [
    s => Object.defineProperty(s, 'seasonCalendar', { value: calendar() }),
    s => Object.defineProperty(s, 'seasonCalendar', { enumerable: true, get() { reads++; return calendar(); } }),
    s => { s.extra = Object.create({ seasonCalendar: calendar() }); },
    s => { s.extra = { [Symbol('seasonCalendar')]: calendar() }; },
    s => { s.extra = {}; Object.defineProperty(s.extra, 'season_calendar', { get() { reads++; return calendar(); } }); },
    s => { const fn = () => {}; fn.seasonCalendar = calendar(); s.extra = fn; },
  ]) {
    const s = { version: 124 }; change(s); assert.throws(() => validateOriginalSeasons(s), /season calendar/i);
  }
  assert.equal(reads, 0);
});

test('planet seasons current exact calendar shape rejects malformed values future schemas and extra fields', () => {
  const bytes = serialize(createGame(13));
  for (const change of [
    s => { s.seasonCalendar = null; }, s => { s.seasonCalendar = false; }, s => { s.seasonCalendar = []; },
    s => { s.seasonCalendar = {}; }, s => { s.seasonCalendar.schema = 2; }, s => { s.seasonCalendar.schema = '1'; },
    s => { s.seasonCalendar.mode = 'legacy'; }, s => { s.seasonCalendar.mode = null; },
    s => { delete s.seasonCalendar.schema; }, s => { delete s.seasonCalendar.mode; }, s => { s.seasonCalendar.offset = 0; },
    s => { s.extra = { seasonCalendar: calendar() }; }, s => { s.season_calendar = calendar(); },
  ]) {
    const s = JSON.parse(bytes); change(s); const invalid = serialize(s);
    assert.throws(() => validateSeasons(s), /season calendar/i);
    assert.throws(() => deserialize(invalid), /season calendar/i); assert.equal(serialize(s), invalid);
  }
  for (const schema of [undefined, null, 0, 1.5, NaN, Infinity]) {
    const s = minimal(); s.seasonCalendar.schema = schema; assert.throws(() => validateSeasons(s), /season calendar/i);
  }
  const explicitUndefined = minimal(); explicitUndefined.seasonCalendar = undefined;
  assert.throws(() => validateSeasons(explicitUndefined), /season calendar/i);
});

test('planet seasons current enabled calendar requires version125 region3 and schema2 planetary daylight', () => {
  for (const change of [
    s => { s.version = 124; }, s => { s.version = '125'; }, s => { delete s.version; },
    s => { s.region.schema = 1; }, s => { s.region.schema = 2; }, s => { s.region.schema = '3'; }, s => { delete s.region; },
    s => { s.daylightCalendar.schema = 1; }, s => { s.daylightCalendar.mode = 'legacy'; }, s => { delete s.daylightCalendar; },
    s => { s.daylightCalendar = null; },
  ]) {
    const s = minimal(); change(s); const before = JSON.stringify(s);
    assert.throws(() => validateSeasons(s), /season calendar/i); assert.equal(JSON.stringify(s), before);
  }
  const valid = minimal(), registry = valid.seasonCalendar, before = JSON.stringify(valid);
  validateSeasons(valid); assert.equal(valid.seasonCalendar, registry); assert.equal(JSON.stringify(valid), before);
});

test('planet seasons current descriptor and prerequisite guards never invoke getters', () => {
  let reads = 0;
  for (const change of [
    s => Object.defineProperty(s, 'seasonCalendar', { value: calendar(), enumerable: false }),
    s => Object.defineProperty(s, 'seasonCalendar', { enumerable: true, get() { reads++; return calendar(); } }),
    s => Object.defineProperty(s.seasonCalendar, 'mode', { enumerable: true, get() { reads++; return 'planetary'; } }),
    s => Object.defineProperty(s.seasonCalendar, 'schema', { enumerable: true, get() { reads++; return 1; } }),
    s => Object.defineProperty(s.seasonCalendar, 'schema', { enumerable: false, value: 1 }),
    s => { s.seasonCalendar[Symbol('schema')] = 1; },
    s => { s.extra = Object.create({ seasonCalendar: calendar() }); },
    s => { s[Symbol('seasonCalendar')] = calendar(); },
    s => Object.defineProperty(s, 'version', { enumerable: true, get() { reads++; return VERSION; } }),
    s => Object.defineProperty(s, 'region', { enumerable: true, get() { reads++; return { schema: 3 }; } }),
    s => Object.defineProperty(s.region, 'schema', { enumerable: true, get() { reads++; return 3; } }),
    s => Object.defineProperty(s, 'daylightCalendar', { enumerable: true, get() { reads++; return { schema: 2, mode: 'planetary' }; } }),
    s => Object.defineProperty(s.daylightCalendar, 'schema', { enumerable: true, get() { reads++; return 2; } }),
    s => Object.defineProperty(s.daylightCalendar, 'mode', { enumerable: true, get() { reads++; return 'planetary'; } }),
  ]) { const s = minimal(); change(s); assert.throws(() => validateSeasons(s), /season calendar/i); }
  assert.equal(reads, 0);
});

test('planet seasons unique root calendar ownership rejects hidden aliases cycles foreign owners and custom prototypes', () => {
  for (const change of [
    s => { s.extra = s.seasonCalendar; },
    s => { s.extra = {}; Object.defineProperty(s.extra, 'shared', { value: s.seasonCalendar }); },
    s => { s.extra = { [Symbol('shared')]: s.seasonCalendar }; },
    s => { s.extra = s; },
    s => { s.extra = { seasonCalendar: s.seasonCalendar }; delete s.seasonCalendar; },
    s => { s.seasonCalendar = Object.create({ schema: 1, mode: 'planetary' }); },
    s => { s.seasonCalendar = Object.assign(Object.create({ offset: 0 }), calendar()); },
    s => { Object.setPrototypeOf(s, { harmless: true }); },
    s => { Object.setPrototypeOf(s.region, { harmless: true }); },
    s => { Object.setPrototypeOf(s.daylightCalendar, { harmless: true }); },
  ]) { const s = minimal(); change(s); assert.throws(() => validateSeasons(s), /season calendar/i); }
  const plain = minimal(), nullPrototype = Object.assign(Object.create(null), plain);
  nullPrototype.seasonCalendar = Object.assign(Object.create(null), calendar()); validateSeasons(nullPrototype);
});

test('planet seasons absent and enabled validation preserve prose unrelated state and identity', () => {
  for (const enabled of [false, true]) {
    const s = minimal(); if (!enabled) delete s.seasonCalendar;
    s.name = 'seasonCalendar'; s.notes = ['season_calendar', 'SEASON-CALENDAR']; s.log = [{ text: 'Future seasonCalendar climate' }];
    let reads = 0; Object.defineProperty(s, 'unrelated', { get() { reads++; return calendar(); } });
    const registry = s.seasonCalendar, resources = s.resources, before = JSON.stringify(s);
    validateOriginalSeasons(s); validateSeasons(s);
    assert.equal(s.seasonCalendar, registry); assert.equal(s.resources, resources); assert.equal(JSON.stringify(s), before); assert.equal(reads, 0);
  }
});

test('planet seasons original version validation rejects malformed or accessor versions without reads', () => {
  for (const version of [undefined, null, 39, 124.5, '124', NaN, Infinity]) assert.throws(() => validateOriginalSeasons({ version }), /season calendar/i);
  let reads = 0; const s = {};
  Object.defineProperty(s, 'version', { enumerable: true, get() { reads++; return 124; } });
  assert.throws(() => validateOriginalSeasons(s), /season calendar/i); assert.equal(reads, 0);
});
