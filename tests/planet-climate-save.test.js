import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { daylightStatus } from '../src/daylight.js';
import { climateStatus } from '../src/planet-climate.js';
import { validateOriginalDaylightCalendar, migrateDaylightCalendar, validateDaylightCalendar } from '../src/daylight-persistence.js';

const file = suffix => readFileSync(new URL(`./fixtures/planet-climate-schema120.${suffix}`, import.meta.url));
const raw120 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const calendar = (schema, mode = 'planetary') => ({ schema, mode });
const minimal = (schema = 2, mode = 'planetary', regionSchema = 3) => ({ version: VERSION, region: { schema: regionSchema }, daylightCalendar: calendar(schema, mode), rng: 42, resources: { water: 4 } });
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
function verifyOldReadings(s, expected) {
  const before = serialize(s);
  for (const [id, reading] of Object.entries(expected)) {
    assert.deepEqual(daylightStatus(s, id), reading.daylight);
    assert.equal(s.sites[id].thermal.ambient, reading.ambient);
    const climate = climateStatus(s, id);
    assert.equal(climate.model, 'legacy'); assert.equal(climate.ambient, reading.ambient);
  }
  assert.equal(serialize(s), before);
}

test('planet climate genuine120 changes only save version and preserves exact native two-tick sunset continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw120), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'fda58202a9b6ff949b94e6d0f21daece257a8447c2f23c220ffaddb72e0bef7b');
  assert.equal(provenance.sourceFileCount, 218); assert.equal(provenance.tickCap, 2); assert.deepEqual(provenance.commands, []);
  const original = JSON.parse(raw120), s = deserialize(raw120);
  assert.equal(original.version, 120); assert.equal(original.tick, 0); assert.equal(original.region.schema, 3);
  assert.deepEqual(original.daylightCalendar, calendar(1)); assert.equal(s.version, VERSION);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  verifyOldReadings(s, provenance.start.sites);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  verifyOldReadings(s, provenance.continuation.sites);
  assert.ok(Object.keys(provenance.start.sites).some(id => provenance.start.sites[id].daylight.daylight !== provenance.continuation.sites[id].daylight.daylight));
  const future = JSON.parse(serialize(s)); future.version = 120;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('planet climate current native schema2 and retained schema1 roundtrip with exact next-tick continuation', () => {
  const cases = [createGame(13), deserialize(raw120), createGame(13, { regionSchema: 2 })];
  assert.deepEqual(cases.map(s => s.daylightCalendar), [calendar(2), calendar(1), calendar(1, 'legacy')]);
  for (const s of cases) {
    const copy = roundTrip(s); validateOriginalDaylightCalendar(s); validateDaylightCalendar(s);
    step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  }
});

test('planet climate original120 rejects future schema2 before migration and leaves the original untouched', () => {
  const s = JSON.parse(raw120); s.daylightCalendar.schema = 2;
  const bytes = JSON.stringify(s);
  assert.throws(() => validateOriginalDaylightCalendar(s), /daylight calendar/i);
  assert.throws(() => deserialize(bytes), /daylight calendar/i); assert.equal(JSON.stringify(s), bytes);
  s.version = VERSION; const relabeled = JSON.stringify(s);
  assert.throws(() => migrateDaylightCalendar(s, 120), /daylight calendar/i); assert.equal(JSON.stringify(s), relabeled);
});

test('planet climate original120 requires a strict schema1 calendar and preserves its identity during migration', () => {
  for (const mode of ['legacy', 'planetary']) {
    const s = minimal(1, mode); s.version = 120;
    const registry = s.daylightCalendar, before = JSON.stringify(s);
    validateOriginalDaylightCalendar(s); migrateDaylightCalendar(s, 120);
    assert.equal(s.daylightCalendar, registry); assert.equal(JSON.stringify(s), before);
  }
  for (const change of [
    s => { delete s.daylightCalendar; }, s => { s.daylightCalendar = null; }, s => { s.daylightCalendar = []; },
    s => { s.daylightCalendar.schema = 0; }, s => { s.daylightCalendar.schema = '1'; },
    s => { s.daylightCalendar.mode = 'orbital'; }, s => { s.daylightCalendar.offset = 0; },
    s => { s.region.schema = 2; }, s => { s.extra = { daylightCalendar: calendar(1) }; },
  ]) {
    const s = minimal(1); s.version = 120; change(s); const before = JSON.stringify(s);
    assert.throws(() => validateOriginalDaylightCalendar(s), /daylight calendar/i);
    assert.throws(() => migrateDaylightCalendar(s, 120), /daylight calendar/i); assert.equal(JSON.stringify(s), before);
  }
});

test('planet climate calendar admission accepts only documented schema mode and region combinations', () => {
  for (const region of [1, 2, 3]) for (const schema of [1, 2]) for (const mode of ['legacy', 'planetary']) {
    const s = minimal(schema, mode, region), before = JSON.stringify(s);
    const allowed = schema === 1 && mode === 'legacy' || mode === 'planetary' && region === 3;
    if (allowed) validateDaylightCalendar(s); else assert.throws(() => validateDaylightCalendar(s), /daylight calendar/i);
    assert.equal(JSON.stringify(s), before);
  }
  for (const schema of [undefined, null, 0, 3, 1.5, '1', '2', NaN, Infinity]) {
    const s = minimal(); s.daylightCalendar.schema = schema;
    assert.throws(() => validateDaylightCalendar(s), /daylight calendar/i);
  }
});

test('planet climate schema2 malformed current saves are rejected without thermal repair', () => {
  const bytes = serialize(createGame(13));
  for (const change of [
    s => { s.daylightCalendar.mode = 'legacy'; }, s => { s.daylightCalendar.schema = 3; },
    s => { s.daylightCalendar.extra = true; }, s => { delete s.daylightCalendar.mode; },
    s => { s.extra = { daylight_calendar: calendar(2) }; },
  ]) {
    const s = JSON.parse(bytes); change(s); const invalid = serialize(s);
    assert.throws(() => deserialize(invalid), /daylight calendar/i); assert.equal(serialize(s), invalid);
  }
  for (const text of [bytes, raw120]) {
    const s = JSON.parse(text); s.sites.surface.thermal.ambient += 1; const invalid = serialize(s);
    assert.throws(() => deserialize(invalid), /thermal state/i); assert.equal(serialize(s), invalid);
  }
});

test('planet climate original120 and current calendar guards reject descriptors inherited fields and aliases without reading getters', () => {
  let reads = 0;
  for (const schema of [1, 2]) for (const change of [
    s => Object.defineProperty(s, 'daylightCalendar', { enumerable: false, value: calendar(schema) }),
    s => Object.defineProperty(s, 'daylightCalendar', { enumerable: true, get() { reads++; return calendar(schema); } }),
    s => Object.defineProperty(s.daylightCalendar, 'schema', { enumerable: true, get() { reads++; return schema; } }),
    s => Object.defineProperty(s.daylightCalendar, 'mode', { enumerable: true, get() { reads++; return 'planetary'; } }),
    s => Object.defineProperty(s.daylightCalendar, 'schema', { value: schema, enumerable: false }),
    s => { s.daylightCalendar[Symbol('schema')] = schema; },
    s => { s.daylightCalendar = Object.create({ schema, mode: 'planetary' }); },
    s => { s.daylightCalendar = Object.assign(Object.create({ extra: true }), calendar(schema)); },
    s => { s.extra = Object.create({ daylightCalendar: calendar(schema) }); },
    s => { s.extra = {}; Object.defineProperty(s.extra, 'daylight_calendar', { get() { reads++; return calendar(schema); } }); },
    s => { s[Symbol('daylightCalendar')] = calendar(schema); },
    s => { s.extra = { shared: s.daylightCalendar }; },
    s => Object.defineProperty(s, 'region', { enumerable: true, get() { reads++; return { schema: 3 }; } }),
    s => Object.defineProperty(s.region, 'schema', { enumerable: true, get() { reads++; return 3; } }),
  ]) {
    const s = minimal(schema); if (schema === 1) s.version = 120; change(s);
    assert.throws(() => validateDaylightCalendar(s), /daylight calendar/i);
    if (schema === 1) {
      assert.throws(() => validateOriginalDaylightCalendar(s), /daylight calendar/i);
      assert.throws(() => migrateDaylightCalendar(s, 120), /daylight calendar/i);
    }
  }
  assert.equal(reads, 0);
});

test('planet climate original119 remains neutral schema1 legacy and rejects both future calendar schemas', () => {
  for (const originalVersion of [40, 118, 119]) {
    const s = { version: originalVersion, region: { schema: 3 }, rng: 42, name: 'daylightCalendar', resources: { water: 4 } };
    const before = JSON.stringify(s), resources = s.resources;
    migrateDaylightCalendar(s, originalVersion); validateDaylightCalendar(s);
    assert.deepEqual(s.daylightCalendar, calendar(1, 'legacy')); assert.equal(s.resources, resources);
    const old = { ...s }; delete old.daylightCalendar; assert.equal(JSON.stringify(old), before);
    for (const schema of [1, 2]) {
      const forbidden = { ...old, version: VERSION, daylightCalendar: calendar(schema) }, bytes = JSON.stringify(forbidden);
      assert.throws(() => migrateDaylightCalendar(forbidden, originalVersion), /daylight calendar/i);
      assert.equal(JSON.stringify(forbidden), bytes);
    }
  }
});

test('planet climate schema selection changes no planetary lighting profile or random state', () => {
  // Query-only synthetic comparison: schema2 thermal state is not fabricated or loaded.
  const retained = JSON.parse(raw120), enabled = { ...retained, daylightCalendar: calendar(2) };
  const before = serialize(retained), rng = retained.rng;
  for (const id of Object.keys(retained.sites)) assert.deepEqual(daylightStatus(enabled, id), daylightStatus(retained, id));
  assert.equal(enabled.rng, rng); assert.equal(serialize(retained), before);
});
