import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRegion } from '../src/region.js';
import { initializeDaylightCalendar, daylightStatus } from '../src/daylight.js';
import { SEASON_RULES, initializeSeasonCalendar, seasonStatus, emitSeasonTransitions } from '../src/planet-seasons.js';
import { climateStatus } from '../src/planet-climate.js';
import { sectorDefinition, sectorWorld } from '../src/sector-sites.js';
import { createGame, serialize } from '../src/simulation.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

function world(seed = 13, schema = 3, seasons = true) {
  const s = { seed, rng: 917, tick: 0, region: makeRegion(seed, false, schema) };
  initializeDaylightCalendar(s);
  if (seasons) initializeSeasonCalendar(s);
  return s;
}
const remote = s => Object.values(s.region.planets).find(p => p.home !== 'surface');
const ids = ['warming', 'warm', 'cooling', 'cold'];
// Independent integer arithmetic oracle for the specified unsigned FNV1a profile.
const hash = text => Number([...text].reduce((value, char) =>
  BigInt.asUintN(32, (value ^ BigInt(char.charCodeAt(0))) * 16777619n), 2166136261n));
const phaseTick = (d, phase) => (phase - d.offset + d.period) % d.period;
const eventRows = s => exportRecording(s).trim().split('\n').map(JSON.parse)
  .filter(row => row.event?.id === 'environment.season.changed').map(row => row.event);

test('season calendar initializes only new region3 worlds with schema2 planetary daylight', () => {
  for (const schema of [1, 2, 3]) {
    const s = world(13, schema);
    assert.equal(Object.hasOwn(s, 'seasonCalendar'), schema === 3);
    if (schema === 3) assert.deepEqual(s.seasonCalendar, { schema: 1, mode: 'planetary' });
    else assert.equal(seasonStatus(s), null);
  }
  for (const daylightCalendar of [undefined, { schema: 1, mode: 'planetary' }, { schema: 2, mode: 'legacy' }]) {
    const s = world(13, 3, false); s.daylightCalendar = daylightCalendar;
    initializeSeasonCalendar(s); assert.equal(Object.hasOwn(s, 'seasonCalendar'), false);
  }
});

test('home year has the fixed public profile and all four sampled triangle corners', () => {
  const s = world(), planetId = s.region.sites.surface.planetId;
  assert.deepEqual(seasonStatus(s), {
    planetId, season: 'warming', seasonIndex: 0, period: 4800, dayPeriod: 300,
    rotations: 16, offset: 0, phase: 0, amplitude: 8, temperatureOffset: 0,
    ticksUntilChange: 1200, nextSeason: 'warm', ticksUntilTemperatureChange: 300, affectsSurface: true,
  });
  for (const [rotation, temperatureOffset] of [0, 2, 4, 6, 8, 6, 4, 2, 0, -2, -4, -6, -8, -6, -4, -2].entries()) {
    s.tick = rotation * 300;
    const d = seasonStatus(s), seasonIndex = Math.floor(rotation / 4);
    assert.equal(d.temperatureOffset, temperatureOffset);
    assert.equal(d.season, ids[seasonIndex]); assert.equal(d.seasonIndex, seasonIndex);
    assert.equal(d.nextSeason, ids[(seasonIndex + 1) % 4]);
    assert.equal(d.ticksUntilChange, 1200 - rotation % 4 * 300);
    s.tick += 299; assert.equal(seasonStatus(s).temperatureOffset, temperatureOffset);
    assert.equal(seasonStatus(s).ticksUntilTemperatureChange, 1);
  }
  s.tick = 4800; assert.equal(seasonStatus(s).season, 'warming'); assert.equal(seasonStatus(s).temperatureOffset, 0);
});

test('frontier profiles follow the seeded unsigned hash and existing daylight clock without RNG', () => {
  for (const seed of [-25, -1, 0, 13, 77]) {
    const s = world(seed), before = JSON.stringify(s);
    for (const planet of Object.values(s.region.planets).filter(p => p.home !== 'surface')) {
      const value = hash(`SPACEFORTRESS-seasons-v1:${seed}:${planet.id}`), d = seasonStatus(s, planet.home), daylight = daylightStatus(s, planet.home);
      const rotations = [8, 12, 16][value % 3];
      assert.equal(d.rotations, rotations); assert.equal(d.amplitude, [8, 12, 16, 20][(value >>> 3) % 4]);
      assert.equal(d.dayPeriod, daylight.period); assert.equal(d.period, rotations * daylight.period);
      assert.equal(d.offset, ((value >>> 5) % rotations) * daylight.period + daylight.offset);
      assert.deepEqual(d, seasonStatus(world(seed), planet.home));
    }
    assert.equal(JSON.stringify(s), before); assert.equal(s.rng, 917);
  }
});

test('remote temperature changes only on local day boundaries and rounds thirds to a millidegree', () => {
  // Prepared profile catalog isolates every supported year length and amplitude.
  const s = world(), seen = new Set();
  for (let n = 0; n < 128 && seen.size < 12; n++) {
    const planetId = `profile-${n}`, site = 'sample';
    s.region = { schema: 3, seed: 13, planets: { [planetId]: { id: planetId, home: site } }, sites: { [site]: { id: site, kind: 'surface', planetId } } };
    s.tick = 0; const d = seasonStatus(s, site), key = `${d.rotations}:${d.amplitude}`;
    if (seen.has(key)) continue; seen.add(key);
    const q = d.rotations / 4;
    for (let rotation = 0; rotation < d.rotations; rotation++) {
      s.tick = phaseTick(d, rotation * d.dayPeriod);
      const a = seasonStatus(s, site), index = Math.floor(rotation / q), r = rotation % q;
      const numerators = [r, q - r, -r, r - q];
      const expected = Math.round(d.amplitude * numerators[index] * 1000 / q) / 1000 || 0;
      assert.equal(a.temperatureOffset, expected); assert.equal(a.ticksUntilTemperatureChange, d.dayPeriod);
      s.tick += d.dayPeriod - 1; const b = seasonStatus(s, site);
      assert.equal(b.temperatureOffset, expected); assert.equal(b.ticksUntilTemperatureChange, 1);
    }
  }
  assert.equal(seen.size, 12);
});

test('large safe ticks retain exact integer phase and full countdowns at boundaries', () => {
  const s = world();
  for (const site of ['surface', remote(s).home]) {
    const base = seasonStatus(s, site);
    for (const tick of [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER - 10000]) {
      s.tick = tick; const d = seasonStatus(s, site);
      const phase = Number((BigInt(tick) + BigInt(base.offset)) % BigInt(base.period));
      assert.equal(d.phase, phase); assert.equal(d.ticksUntilChange, base.period / 4 - phase % (base.period / 4));
      assert.equal(d.ticksUntilTemperatureChange, base.dayPeriod - phase % base.dayPeriod);
    }
  }
});

test('all sites and registered surface sectors share the planet year while retaining surface applicability', () => {
  const s = world(), planet = remote(s), w = sectorWorld(s, planet.id);
  const entry = { planetId: planet.id, x: (w.landing.x + 1) % w.width, y: w.landing.y }, def = sectorDefinition(s, entry);
  s.sectorSites = { [def.id]: entry }; s.tick = 819;
  const natural = seasonStatus(s, planet.home);
  assert.deepEqual(seasonStatus(s, def.id), natural); assert.equal(natural.affectsSurface, true);
  for (const site of Object.values(s.region.sites).filter(d => d.planetId === planet.id && d.template !== 'outcrop')) {
    assert.deepEqual(seasonStatus(s, site.id), { ...natural, affectsSurface: false });
  }
  assert.deepEqual(seasonStatus(s, { id: planet.home }), natural);
});

test('queries are detached, reject explicit invalid sites or clocks, and freeze all rule data', () => {
  const s = world(), before = JSON.stringify(s), d = seasonStatus(s);
  d.temperatureOffset = 999; d.season = 'fake'; assert.equal(seasonStatus(s).season, 'warming');
  for (const site of [undefined, null, {}, { id: undefined }, '', 'missing', 'constructor', '__proto__']) assert.equal(seasonStatus(s, site), null);
  for (const tick of [-1, NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1]) assert.equal(seasonStatus({ ...s, tick }), null);
  assert.equal(seasonStatus({ ...s, seasonCalendar: { schema: 2, mode: 'planetary' } }), null);
  assert.equal(JSON.stringify(s), before); assert.equal(s.rng, 917);
  for (const value of [SEASON_RULES, SEASON_RULES.rotations, SEASON_RULES.amplitudes, SEASON_RULES.seasons, ...SEASON_RULES.seasons]) assert.ok(Object.isFrozen(value));
});

test('seasonal climate adds the daily offset to natural day and night reservoirs only', () => {
  const s = world(); s.tick = 1200;
  assert.deepEqual(climateStatus(s), { model: 'seasonal_daylight', planetId: s.region.sites.surface.planetId,
    daylight: true, ambient: 16, dayAmbient: 16, nightAmbient: -27, baseDayAmbient: 8, baseNightAmbient: -35, seasonalOffset: 8 });
  s.tick += 220; assert.equal(climateStatus(s).ambient, -27); assert.equal(climateStatus(s).seasonalOffset, 8);
  s.tick = 3600; assert.equal(climateStatus(s).dayAmbient, 0); assert.equal(climateStatus(s).nightAmbient, -43);
  const planet = remote(s), profile = seasonStatus(s, planet.home); s.tick = phaseTick(profile, profile.period / 4);
  const remoteClimate = climateStatus(s, planet.home);
  assert.equal(remoteClimate.seasonalOffset, profile.amplitude); assert.equal(remoteClimate.dayAmbient, 8 + profile.amplitude);
  assert.equal(remoteClimate.nightAmbient, -35 + profile.amplitude);
  const before = JSON.stringify(s); climateStatus(s, planet.home); assert.equal(JSON.stringify(s), before);
});

test('absent calendars and every orbital climate preserve their exact prior shape and temperatures', () => {
  const s = world(13, 3, false); s.tick = 1;
  assert.deepEqual(climateStatus(s, 'outcrop-pd'), { model: 'local_daylight', planetId: 'planet-a-pd', daylight: false, ambient: -35, dayAmbient: 8, nightAmbient: -35 });
  const orbital = Object.values(s.region.sites).filter(d => d.kind !== 'surface' && d.template !== 'outcrop');
  const prior = Object.fromEntries(orbital.map(d => [d.id, climateStatus(s, d.id)]));
  initializeSeasonCalendar(s);
  for (const d of orbital) { assert.deepEqual(climateStatus(s, d.id), prior[d.id]); assert.equal(seasonStatus(s, d.id).affectsSurface, false); }
  delete s.seasonCalendar; const before = JSON.stringify(s);
  assert.equal(seasonStatus(s), null); emitSeasonTransitions(s, 0); assert.equal(JSON.stringify(s), before);
  for (const schema of [1, 2]) { const old = world(13, schema); old.tick = 220; assert.equal(climateStatus(old).ambient, -35); assert.equal(climateStatus(old).model, 'legacy'); }
});

test('prepared quarter transitions emit one event per planet with no query events or physical mutation', () => {
  // Prepared clock fixture; root integration separately exercises untouched native ticks.
  const s = createGame(13); initializeSeasonCalendar(s); s.tick = 1199; startRecording(s);
  const homeId = s.region.sites.surface.planetId;
  seasonStatus(s); climateStatus(s); assert.deepEqual(eventRows(s), []);
  for (const tick of [1200, 2400, 3600, 4800]) {
    s.tick = tick; const before = serialize(s);
    emitSeasonTransitions(s, tick - 1); seasonStatus(s); climateStatus(s);
    assert.equal(serialize(s), before);
  }
  const events = eventRows(s), homeEvents = events.filter(e => e.planetId === homeId);
  assert.equal(homeEvents.length, 4);
  for (const [index, event] of homeEvents.entries()) assert.deepEqual(event, {
    id: 'environment.season.changed', entity: `planet:${homeId}`, planetId: homeId,
    previous: ids[index], next: ids[(index + 1) % 4], temperatureOffset: [8, 0, -8, 0][index], ticksUntilChange: 1200,
  });
  const count = events.length; emitSeasonTransitions(s, s.tick);
  assert.equal(eventRows(s).length, count);
});
