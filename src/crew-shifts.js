import { daylightStatus } from './daylight.js';
import { isResident } from './outposts.js';
import { emitEvent } from './telemetry.js';

export const WORK_SHIFTS = Object.freeze({ any: 'Any time', day: 'Day shift', night: 'Night shift' });
export const CREW_SHIFT_RULES = Object.freeze({ shifts: Object.freeze(Object.keys(WORK_SHIFTS)), clock: 'local_planet', manualRestOverrides: true });

// Duty is derived from the current location and clock, never a saved latch.
export function crewShiftStatus(s, c) {
  const shift = c?.workShift || 'any';
  const clock = s && typeof c?.site === 'string' && c.site !== 'transit' ? daylightStatus(s, c.site) : null;
  const onShift = shift === 'any' || !!clock && (shift === 'day' ? clock.daylight : !clock.daylight);
  const manualRest = c?.life?.policy === 'rest';
  return { shift, planetId: clock?.planetId ?? null, daylight: clock?.daylight ?? null, onShift,
    ticksUntilChange: clock?.ticksUntilChange ?? null, manualRest, offDuty: manualRest || !onShift,
    reason: manualRest ? 'manual_rest' : !onShift ? clock ? 'off_shift' : 'clock_unavailable' : shift === 'any' ? 'unrestricted' : 'on_shift' };
}
export const crewOffShift = (s, c) => !!c?.workShift && !crewShiftStatus(s, c).onShift;

export function setCrewShift(s, id, shift) {
  const c = s.crew.find(c => c.id === id);
  if (!c || c.health <= 0 || !(c.site === 'surface' || !!s.sites[c.site] && isResident(s, c.id, c.site)) || typeof shift !== 'string' || !Object.hasOwn(WORK_SHIFTS, shift))
    return { ok: false, message: 'Select a living surface crew member or local resident and a valid work shift.' };
  const previous = c.workShift || 'any';
  if (previous === shift) return { ok: true };
  if (shift === 'any') delete c.workShift; else c.workShift = shift;
  emitEvent(s, 'crew.shift.changed', { entity: c.id, actor: c.id, site: `site:${c.site}`, previous, next: shift, duty: crewShiftStatus(s, c) });
  return { ok: true };
}

export function crewShiftSnapshot(s) {
  return new Map(s.crew.filter(c => c.workShift).map(c => [c.id, { site: c.site, ...crewShiftStatus(s, c) }]));
}
export function emitCrewShiftTransitions(s, before) {
  const after = crewShiftSnapshot(s);
  for (const [id, next] of after) {
    const previous = before.get(id);
    if (previous && (previous.onShift !== next.onShift || previous.site !== next.site))
      emitEvent(s, 'crew.shift.duty_changed', { entity: id, actor: id, site: `site:${next.site}`, previous, next,
        reason: previous.site !== next.site ? 'site_changed' : 'local_clock' });
  }
  return after;
}
