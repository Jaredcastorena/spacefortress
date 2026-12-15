import { GAS_REFERENCE_KELVIN, parcelHeat } from './gas-thermal.js';

// Suits store pure dry oxygen. Gameplay measures the same reserve in points.
export const SUIT_PER_POINT = .1;
export const WORK_OXYGEN_PER_TICK = .01;
const referenceHeat = oxygen => parcelHeat(oxygen, GAS_REFERENCE_KELVIN);

export function validSuitHeat(c) {
  if (!c || !Number.isFinite(c.oxygen) || c.oxygen < 0 || c.oxygen > 100) return false;
  if (!Object.hasOwn(c, 'suitHeat')) return true;
  const capacity = parcelHeat(c.oxygen * SUIT_PER_POINT, 1);
  return capacity > 0 && Number.isFinite(c.suitHeat) && c.suitHeat >= 0 && Number.isFinite(c.suitHeat / capacity);
}

export function suitGasStatus(c) {
  const oxygen = c.oxygen * SUIT_PER_POINT;
  if (!oxygen) return null;
  const heat = c.suitHeat ?? referenceHeat(oxygen);
  return { oxygen, heat, kelvin: c.suitHeat === undefined ? GAS_REFERENCE_KELVIN : heat / parcelHeat(oxygen, 1) };
}

// A whole draw carries the exact stored heat. For a nearly empty remainder,
// calculate its energy directly rather than subtracting nearly equal numbers.
function splitSuitHeat(c, oxygen, pointsAfter) {
  const left = pointsAfter * SUIT_PER_POINT;
  if (c.suitHeat === undefined) return { taken: referenceHeat(oxygen), left: undefined };
  const total = c.oxygen * SUIT_PER_POINT, heat = c.suitHeat;
  if (!left) return { taken: heat, left: undefined };
  const smaller = Math.min(oxygen, left);
  const smallHeat = smaller >= heat ? smaller / total * heat : heat / total * smaller;
  return oxygen <= left ? { taken: smallHeat, left: heat - smallHeat } : { taken: heat - smallHeat, left: smallHeat };
}

export function suitReleaseHeat(c, points) {
  return splitSuitHeat(c, points * SUIT_PER_POINT, c.oxygen - points).taken;
}

export function drawSuitOxygen(c, oxygen, pointsAfter) {
  if (!oxygen) return 0;
  const split = splitSuitHeat(c, oxygen, pointsAfter);
  c.oxygen = pointsAfter;
  if (split.left === undefined) delete c.suitHeat;
  else c.suitHeat = split.left;
  return split.taken;
}

export function addSuitOxygen(c, oxygen, heat, pointsAfter) {
  if (!oxygen) return;
  if (c.suitHeat !== undefined || heat !== referenceHeat(oxygen)) {
    c.suitHeat = (c.suitHeat ?? referenceHeat(c.oxygen * SUIT_PER_POINT)) + heat;
  }
  c.oxygen = pointsAfter;
}
