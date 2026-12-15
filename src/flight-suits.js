import { DEPARTURE_AIR_RESERVE, refillMix } from './preflight.js';
import { WORK_OXYGEN_PER_TICK, SUIT_PER_POINT } from './suit-thermal.js';

export const SUIT_EXPOSURE_LIMIT = 600;
export const HOME_AIR_LIMIT = 1000;

// The player supplies the exposure window. This deliberately models work
// entirely on suits, independent of future routes, cabin gas and shift changes.
export function flightSuitQuote(oxygen, exposureTicks) {
  const draw = exposureTicks * WORK_OXYGEN_PER_TICK / SUIT_PER_POINT;
  const projectedOxygen = oxygen.map(points => Math.max(0, points - draw));
  const cost = levels => refillMix(levels.map(oxygen => ({ oxygen })));
  const refillNow = cost(oxygen), refillProjected = cost(projectedOxygen);
  return {
    target: Math.ceil(DEPARTURE_AIR_RESERVE + refillProjected),
    currentTarget: Math.ceil(DEPARTURE_AIR_RESERVE + refillNow),
    refillNow, refillProjected, projectedOxygen,
  };
}

function dataField(owner, key) {
  const d = Object.getOwnPropertyDescriptor(owner, key);
  return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined;
}

// Capture the planning assumptions once. A later shift change or suit refill
// cannot rewrite a paid job. Actual boarding still checks the selected people.
export function flightSuitSnapshot(s, plan) {
  if (!plan || typeof plan !== 'object' || Object.getPrototypeOf(plan) !== Object.prototype ||
      Reflect.ownKeys(plan).length !== 3) return null;
  const ids = dataField(plan, 'crewIds'), exposureTicks = dataField(plan, 'exposureTicks');
  const homeAirMinimum = dataField(plan, 'homeAirMinimum');
  if (!Array.isArray(ids) || Object.getPrototypeOf(ids) !== Array.prototype || ids.length < 1 || ids.length > 2 ||
      Reflect.ownKeys(ids).length !== ids.length + 1 ||
      !Number.isSafeInteger(exposureTicks) || exposureTicks < 0 || exposureTicks > SUIT_EXPOSURE_LIMIT ||
      !Number.isFinite(homeAirMinimum) || homeAirMinimum < 0 || homeAirMinimum > HOME_AIR_LIMIT) return null;
  const crewIds = [], oxygen = [];
  for (let index = 0; index < ids.length; index++) {
    const id = dataField(ids, index), c = s.crew.find(person => person.id === id);
    if (!c || c.site !== 'surface' || !(c.health > 0) || crewIds.includes(id)) return null;
    crewIds.push(id);
    oxygen.push(c.oxygen);
  }
  return { crewIds, oxygen, exposureTicks, homeAirMinimum };
}

export const flightServiceTarget = snapshot => snapshot
  ? flightSuitQuote(snapshot.oxygen, snapshot.exposureTicks).target
  : DEPARTURE_AIR_RESERVE;
