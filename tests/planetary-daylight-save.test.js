import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { daylightStatus } from '../src/daylight.js';
import { validateOriginalDaylightCalendar, migrateDaylightCalendar, validateDaylightCalendar } from '../src/daylight-persistence.js';

const file = suffix => readFileSync(new URL(`./fixtures/planetary-daylight-schema119.${suffix}`, import.meta.url));
const raw119 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const calendar = mode => ({ schema: 1, mode });
const rawCurrent = () => ({ version: VERSION, rng: 74219, resources: { water: 4, alloy: 2 }, region: { schema: 3 }, daylightCalendar: calendar('planetary') });
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
function oldReject(change) {
  const s = JSON.parse(raw119); change(s); const bytes = JSON.stringify(s);
  assert.throws(() => validateOriginalDaylightCalendar(s), /daylight calendar/i);
  assert.throws(() => deserialize(bytes), /daylight calendar/i); assert.equal(JSON.stringify(s), bytes);
}

test('planetary daylight genuine119 keeps the global calendar and exact two-tick old-code continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw119), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '49db913e60b19a27ca5d919a42520c9510514a65e48f69b47d7cc2a9cac91cba');
  const old = JSON.parse(raw119), s = deserialize(raw119);
  assert.equal(old.version, 119); assert.equal(old.tick, 0); assert.equal(old.region.schema, 3); assert.equal(s.version, VERSION);
  assert.deepEqual(s.daylightCalendar, calendar('legacy'));
  old.version = VERSION; old.daylightCalendar = calendar('legacy'); assert.equal(serialize(s), serialize(old)); roundTrip(s);
  for (const site of Object.values(s.sites)) {
    const status = daylightStatus(s, site); assert.equal(status.mode, 'legacy');
    assert.equal(status.period, 300); assert.equal(status.daylightTicks, 220); assert.equal(status.offset, 0);
  }
  step(s, provenance.continuation.ticks); assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  const future = JSON.parse(serialize(s)); future.version = 119; delete future.daylightCalendar;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

for (const regionSchema of [1, 2, 3]) test(`planetary daylight current region${regionSchema} preserves native initialization and next-tick continuation`, () => {
  const s = createGame(74219, { regionSchema }), before = serialize(s), copy = roundTrip(s);
  assert.deepEqual(s.daylightCalendar, regionSchema === 3 ? { schema: 2, mode: 'planetary' } : calendar('legacy'));
  validateOriginalDaylightCalendar(s); validateDaylightCalendar(s); assert.equal(serialize(s), before);
  step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
});

test('planetary daylight migration changes only the calendar across older versions and global boundary phases', () => {
  // Synthetic phase-only helper inputs: these are not native advanced colonies.
  for (const version of [40, 56, 118, 119]) for (const tick of [0, 219, 220, 299, 300]) {
    const s = JSON.parse(raw119); s.version = version; s.tick = tick;
    const before = JSON.stringify(s), rng = s.rng, resources = s.resources;
    migrateDaylightCalendar(s, version); validateDaylightCalendar(s);
    assert.equal(s.rng, rng); assert.equal(s.resources, resources);
    for (const site of Object.values(s.sites)) {
      const status = daylightStatus(s, site), phase = tick % 300, day = phase < 220;
      assert.equal(status.mode, 'legacy'); assert.equal(status.phase, phase); assert.equal(status.daylight, day);
      assert.equal(status.ticksUntilChange, day ? 220 - phase : 300 - phase);
      assert.equal(status.nextTransition, day ? 'sunset' : 'sunrise');
    }
    const withoutCalendar = { ...s }; delete withoutCalendar.daylightCalendar;
    assert.equal(JSON.stringify(withoutCalendar), before);
  }
});

test('planetary daylight original admission rejects future root nested aliased and escaped field identities', () => {
  for (const value of [null, calendar('legacy'), calendar('planetary'), {}, []]) oldReject(s => { s.daylightCalendar = value; });
  for (const name of ['daylight_calendar', 'DAYLIGHT-CALENDAR', 'daylightCalendarBackup']) oldReject(s => { s.extra = { [name]: calendar('legacy') }; });
  oldReject(s => { s.extra = [{ daylightCalendar: calendar('planetary') }]; });
  const escaped = raw119.replace('"version":119', '"version":119,"daylight\\u0043alendar":{"schema":1,"mode":"legacy"}');
  assert.notEqual(escaped, raw119); assert.throws(() => deserialize(escaped), /daylight calendar/i);
  for (const version of [40, 56, 118, 119]) assert.throws(() => validateOriginalDaylightCalendar({ version, daylightCalendar: calendar('legacy') }), /daylight calendar/i);
});

test('planetary daylight original admission rejects hidden inherited symbol and accessor identities without getter reads', () => {
  let reads = 0;
  for (const change of [
    s => Object.defineProperty(s, 'daylightCalendar', { value: calendar('legacy') }),
    s => { s.extra = Object.create({ daylightCalendar: calendar('legacy') }); },
    s => { s.extra = { [Symbol('daylightCalendar')]: calendar('legacy') }; },
    s => { s.extra = {}; Object.defineProperty(s.extra, 'daylight_calendar', { get() { reads++; return calendar('legacy'); } }); },
    s => Object.defineProperty(s, 'daylightCalendar', { enumerable: true, get() { reads++; return calendar('legacy'); } }),
  ]) { const s = { version: 119 }; change(s); assert.throws(() => validateOriginalDaylightCalendar(s), /daylight calendar/i); }
  assert.equal(reads, 0);
});

test('planetary daylight migration preserves prose and honors the captured original version before writing', () => {
  const s = { version: 119, rng: 42, resources: { food: 2 }, name: 'daylightCalendar', notes: ['daylight_calendar'], log: [{ text: 'Use a daylightCalendar with planetary timing.' }] };
  const before = JSON.stringify(s); validateOriginalDaylightCalendar(s); assert.equal(JSON.stringify(s), before);
  const forbidden = { ...s, version: VERSION, daylightCalendar: calendar('planetary') }, bytes = JSON.stringify(forbidden);
  assert.throws(() => migrateDaylightCalendar(forbidden, 119), /daylight calendar/i); assert.equal(JSON.stringify(forbidden), bytes);
  const migrated = { ...s, version: VERSION }; migrateDaylightCalendar(migrated, 119); assert.deepEqual(migrated.daylightCalendar, calendar('legacy'));
});

test('planetary daylight original version admission rejects malformed and accessor versions without invoking getters', () => {
  for (const version of [undefined, null, 39, 119.5, '119', NaN, Infinity]) {
    assert.throws(() => validateOriginalDaylightCalendar({ version }), /daylight calendar/i);
    assert.throws(() => migrateDaylightCalendar({ version: 119 }, version), /daylight calendar/i);
  }
  let reads = 0; const s = {}; Object.defineProperty(s, 'version', { enumerable: true, get() { reads++; return 119; } });
  assert.throws(() => validateOriginalDaylightCalendar(s), /daylight calendar/i); assert.equal(reads, 0);
});

test('planetary daylight current saves reject missing malformed future and extraneous calendar fields', () => {
  const base = createGame(), bytes = serialize(roundTrip(base));
  for (const change of [
    s => { delete s.daylightCalendar; }, s => { s.daylightCalendar = null; }, s => { s.daylightCalendar = []; },
    s => { s.daylightCalendar = {}; }, s => { s.daylightCalendar.schema = 3; }, s => { s.daylightCalendar.schema = '1'; },
    s => { s.daylightCalendar.mode = 'orbital'; }, s => { s.daylightCalendar.mode = null; },
    s => { delete s.daylightCalendar.mode; }, s => { s.daylightCalendar.offset = 0; },
    s => { s.extra = { daylightCalendar: calendar('legacy') }; }, s => { s.daylight_calendar = calendar('legacy'); },
  ]) {
    const s = JSON.parse(bytes); change(s); const invalid = serialize(s);
    assert.throws(() => validateDaylightCalendar(s), /daylight calendar/i);
    assert.throws(() => deserialize(invalid), /daylight calendar/i); assert.equal(serialize(s), invalid);
  }
});

test('planetary daylight current validation rejects descriptors prototypes and shared calendar ownership without getter reads', () => {
  let reads = 0;
  for (const change of [
    s => Object.defineProperty(s, 'daylightCalendar', { value: calendar('planetary'), enumerable: false }),
    s => Object.defineProperty(s, 'daylightCalendar', { enumerable: true, get() { reads++; return calendar('planetary'); } }),
    s => Object.defineProperty(s.daylightCalendar, 'mode', { enumerable: true, get() { reads++; return 'planetary'; } }),
    s => Object.defineProperty(s.daylightCalendar, 'schema', { value: 1, enumerable: false }),
    s => { s.daylightCalendar[Symbol('schema')] = 1; },
    s => { s.daylightCalendar = Object.create({ schema: 1, mode: 'planetary' }); },
    s => { s.daylightCalendar = Object.assign(Object.create({ offset: 0 }), calendar('planetary')); },
    s => { s.extra = Object.create({ daylightCalendar: calendar('legacy') }); },
    s => { s[Symbol('daylightCalendar')] = calendar('legacy'); },
    s => { s.extra = s.daylightCalendar; },
  ]) { const s = rawCurrent(); change(s); assert.throws(() => validateDaylightCalendar(s), /daylight calendar/i); }
  assert.equal(reads, 0);
});

test('planetary daylight planetary calendars require region3 while legacy preserves all admitted region generations', () => {
  for (const regionSchema of [1, 2]) {
    const s = createGame(74219, { regionSchema }); roundTrip(s); s.daylightCalendar.mode = 'planetary';
    assert.throws(() => validateDaylightCalendar(s), /daylight calendar/i);
    assert.throws(() => deserialize(serialize(s)), /daylight calendar/i);
  }
  const legacy = deserialize(raw119); validateDaylightCalendar(legacy); roundTrip(legacy);
});

test('planetary daylight current migration and validation preserve the exact registry and all unrelated state', () => {
  const s = rawCurrent(), registry = s.daylightCalendar, before = JSON.stringify(s);
  migrateDaylightCalendar(s, VERSION); validateDaylightCalendar(s);
  assert.equal(s.daylightCalendar, registry); assert.equal(JSON.stringify(s), before);
  s.daylightCalendar.mode = 'unknown'; const invalid = JSON.stringify(s);
  migrateDaylightCalendar(s, VERSION); assert.equal(JSON.stringify(s), invalid);
  assert.throws(() => validateDaylightCalendar(s), /daylight calendar/i);
});
