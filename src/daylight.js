import { planetDefinitions, siteDefinition } from './region.js';
import { emitEvent } from './telemetry.js';
import { tileEntityId } from './spatial.js';

// Lighting profile 1 is a stable generation contract; calendar schema 2 adds
// surface climate without changing that profile or drawing from colony RNG.
export const DAYLIGHT_RULES = Object.freeze({
  schema: 2, profileSchema: 1, legacyPeriod: 300, legacyDaylightTicks: 220,
  periods: Object.freeze([240, 360, 480, 600]),
  daylightRatios: Object.freeze([.5, .6, .75]),
});
function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}
export function initializeDaylightCalendar(s) {
  s.daylightCalendar = s.region?.schema === 3 ? { schema: 2, mode: 'planetary' } : { schema: 1, mode: 'legacy' };
}
export function daylightStatus(s, siteOrId = 'surface') {
  const id = typeof siteOrId === 'string' ? siteOrId : siteOrId?.id;
  const definition = siteDefinition(s, id);
  if (!definition) return null;
  const planetId = definition.planetId || 'home', planet = planetDefinitions(s)[planetId];
  if (!planet) return null;
  const mode = s.daylightCalendar?.mode || 'legacy';
  let period = 300, daylightTicks = 220, offset = 0;
  if (mode === 'planetary' && s.region?.schema === 3 && planet.home !== 'surface') {
    const value = hash(`SPACEFORTRESS-daylight-v1:${s.region.seed}:${planetId}`);
    period = DAYLIGHT_RULES.periods[value % DAYLIGHT_RULES.periods.length];
    daylightTicks = period * DAYLIGHT_RULES.daylightRatios[(value >>> 2) % DAYLIGHT_RULES.daylightRatios.length];
    offset = (value >>> 4) % period;
  }
  const phase = (s.tick % period + offset) % period, daylight = phase < daylightTicks;
  return { planetId, mode, period, daylightTicks, offset, phase, daylight,
    ticksUntilChange: daylight ? daylightTicks - phase : period - phase,
    nextTransition: daylight ? 'sunset' : 'sunrise' };
}
export const isDay = (s, siteOrId = 'surface') => daylightStatus(s, siteOrId)?.daylight ?? false;
export function emitDaylightTransitions(s, previousTick) {
  const previous = { ...s, tick: previousTick };
  for (const site of Object.values(s.sites)) {
    const before = daylightStatus(previous, site), after = daylightStatus(s, site);
    if (before && after && before.daylight !== after.daylight) {
      emitEvent(s, 'environment.daylight.changed', { entity: `site:${site.id}`, site: site.id,
        planetId: after.planetId, previousDaylight: before.daylight, daylight: after.daylight,
        phase: after.phase, ticksUntilChange: after.ticksUntilChange });
      for (const tile of site.tiles) if (tile.machine?.daylightOnly) {
        emitEvent(s, 'production.daylight.changed', {
          entity: tileEntityId(site.id, tile.x, tile.y, tile.z), site: `site:${site.id}`,
          planetId: after.planetId, holding: !after.daylight, daylight: after.daylight,
          transition: before.nextTransition, ticksUntilChange: after.ticksUntilChange,
        });
      }
    }
  }
}
