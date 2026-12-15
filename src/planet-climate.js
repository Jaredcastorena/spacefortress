import { siteDefinition, siteKind } from './region.js';
import { daylightStatus } from './daylight.js';
import { seasonStatus } from './planet-seasons.js';

export const CLIMATE_RULES = Object.freeze({ calendarSchema: 2, dayAmbient: 8, nightAmbient: -35 });

// The atmosphere outside the map is the existing external heat reservoir.
// This selects its baseline; terrain offsets and physical heat exchange remain
// owned by the thermal system. Neither room heat nor stored supplies change here.
export function climateStatus(s, siteOrId = 'surface') {
  const id = typeof siteOrId === 'string' ? siteOrId : siteOrId?.id;
  const definition = siteDefinition(s, id), daylight = daylightStatus(s, id);
  if (!definition || !daylight) return null;
  const kind = definition.kind || siteKind({ id });
  const natural = kind === 'surface' || definition.template === 'outcrop';
  const local = s.daylightCalendar?.schema === 2 && s.daylightCalendar.mode === 'planetary' && s.region?.schema === 3 && natural;
  const surface = local || kind === 'surface';
  const fixed = { wreck: -60, comet: -100, solar: 90 }[kind] ?? 8;
  const dayAmbient = surface ? CLIMATE_RULES.dayAmbient : fixed;
  const nightAmbient = surface ? CLIMATE_RULES.nightAmbient : fixed;
  const ambient = (local ? daylight.daylight : s.tick % 300 < 220) ? dayAmbient : nightAmbient;
  const season = local ? seasonStatus(s, id) : null;
  if (season?.affectsSurface) {
    const seasonalOffset = season.temperatureOffset;
    return { model: 'seasonal_daylight', planetId: daylight.planetId,
      daylight: daylight.daylight, ambient: ambient + seasonalOffset,
      dayAmbient: dayAmbient + seasonalOffset, nightAmbient: nightAmbient + seasonalOffset,
      baseDayAmbient: dayAmbient, baseNightAmbient: nightAmbient, seasonalOffset };
  }
  return { model: local ? 'local_daylight' : 'legacy', planetId: daylight.planetId,
    daylight: daylight.daylight, ambient, dayAmbient, nightAmbient };
}
