import { planetDefinitions, siteDefinition } from './region.js';
import { daylightStatus } from './daylight.js';
import { emitEvent } from './telemetry.js';

export const SEASON_RULES = Object.freeze({
  schema: 1,
  rotations: Object.freeze([8, 12, 16]),
  amplitudes: Object.freeze([8, 12, 16, 20]),
  seasons: Object.freeze([
    Object.freeze({ id: 'warming', name: 'Warming' }),
    Object.freeze({ id: 'warm', name: 'Warm' }),
    Object.freeze({ id: 'cooling', name: 'Cooling' }),
    Object.freeze({ id: 'cold', name: 'Cold' }),
  ]),
});

function eligible(s) {
  return s?.region?.schema === 3 && s.daylightCalendar?.schema === 2 && s.daylightCalendar.mode === 'planetary';
}
function enabled(s) {
  return eligible(s) && s.seasonCalendar?.schema === SEASON_RULES.schema && s.seasonCalendar.mode === 'planetary';
}
function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}

// Only the new-world initializer calls this. Saved worlds without this optional
// calendar keep their original exterior climate after loading.
export function initializeSeasonCalendar(s) {
  if (eligible(s)) s.seasonCalendar = { schema: SEASON_RULES.schema, mode: 'planetary' };
}

export function seasonStatus(s, siteOrId = 'surface') {
  if (!enabled(s) || !Number.isSafeInteger(s.tick) || s.tick < 0) return null;
  // Omission selects home; an explicitly missing site never invents a clock.
  if (arguments.length > 1 && arguments[1] == null) return null;
  const id = typeof siteOrId === 'string' ? siteOrId : siteOrId?.id;
  const definition = siteDefinition(s, id), daylight = daylightStatus(s, id);
  if (!definition || !daylight) return null;
  const planetId = daylight.planetId, planet = planetDefinitions(s)[planetId];
  if (!planet) return null;
  let rotations = 16, amplitude = 8, rotationOffset = 0;
  if (planet.home !== 'surface') {
    const value = hash(`SPACEFORTRESS-seasons-v1:${s.region.seed}:${planetId}`);
    rotations = SEASON_RULES.rotations[value % SEASON_RULES.rotations.length];
    amplitude = SEASON_RULES.amplitudes[(value >>> 3) % SEASON_RULES.amplitudes.length];
    rotationOffset = (value >>> 5) % rotations;
  }
  const dayPeriod = daylight.period, period = dayPeriod * rotations;
  const offset = rotationOffset * dayPeriod + daylight.offset;
  // Reduce the safe-integer tick before addition, including near MAX_SAFE_INTEGER.
  const phase = (s.tick % period + offset) % period;
  const rotation = Math.floor(phase / dayPeriod), quarter = rotations / 4;
  const seasonIndex = Math.floor(rotation / quarter), fraction = (rotation % quarter) / quarter;
  const triangle = [fraction, 1 - fraction, -fraction, -(1 - fraction)][seasonIndex];
  const temperatureOffset = Math.round(amplitude * triangle * 1000) / 1000 || 0;
  const quarterTicks = period / 4;
  return {
    planetId, season: SEASON_RULES.seasons[seasonIndex].id, seasonIndex,
    period, dayPeriod, rotations, offset, phase, amplitude, temperatureOffset,
    ticksUntilChange: quarterTicks - phase % quarterTicks,
    nextSeason: SEASON_RULES.seasons[(seasonIndex + 1) % 4].id,
    ticksUntilTemperatureChange: dayPeriod - phase % dayPeriod,
    affectsSurface: definition.kind === 'surface' || definition.template === 'outcrop',
  };
}

export function emitSeasonTransitions(s, previousTick) {
  if (!enabled(s)) return;
  const previous = { ...s, tick: previousTick };
  // Canonical planets provide one stable event identity regardless of how many
  // orbital maps or surface sectors have been generated on the planet.
  for (const planet of Object.values(planetDefinitions(s))) {
    const before = seasonStatus(previous, planet.home), after = seasonStatus(s, planet.home);
    if (before && after && before.season !== after.season) {
      emitEvent(s, 'environment.season.changed', {
        entity: `planet:${after.planetId}`, planetId: after.planetId,
        previous: before.season, next: after.season,
        temperatureOffset: after.temperatureOffset, ticksUntilChange: after.ticksUntilChange,
      });
    }
  }
}
