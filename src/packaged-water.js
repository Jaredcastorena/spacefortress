import { MELTING_KELVIN, parcelHeat, WATER_LATENT_HEAT, waterPhase } from './water-thermal.js';
import { GAS_HEAT_CAPACITY, GAS_REFERENCE_KELVIN, parcelHeat as gasParcelHeat } from './gas-thermal.js';

const nonnegative = value => Number.isFinite(value) && value >= 0;

function packagedResource(resource, heatField, referenceHeat, { maximumHeat, kelvin } = {}) {
  function validHeat(amount, heat) {
    if (!nonnegative(heat)) return false;
    if (!amount) return heat === 0;
    if (!Number.isFinite(kelvin ? kelvin(amount, heat) : heat / amount)) return false;
    if (!maximumHeat) return true;
    const limit = maximumHeat(amount);
    // A proportional split can round the mass and heat a few ulps apart.
    return heat <= limit || heat - limit <= Math.max(Number.MIN_VALUE, 2 * Number.EPSILON * limit);
  }
  function valid(inventory) {
    if (!inventory || typeof inventory !== 'object' || Array.isArray(inventory)) return false;
    const amount = Object.hasOwn(inventory, resource) ? inventory[resource] : 0;
    if (!nonnegative(amount)) return false;
    if (!Object.hasOwn(inventory, heatField)) return Number.isFinite(referenceHeat(amount));
    return amount > 0 && validHeat(amount, inventory[heatField]);
  }
  function energy(inventory) {
    if (inventory == null) return 0;
    if (!valid(inventory)) throw new Error(`Invalid packaged ${resource}.`);
    return inventory[heatField] ?? referenceHeat(inventory[resource] ?? 0);
  }
  function packet(amount, heat = referenceHeat(amount)) {
    if (!nonnegative(amount) || !validHeat(amount, heat)) throw new Error(`Invalid packaged ${resource}.`);
    if (!amount) return {};
    if (maximumHeat) heat = Math.min(heat, maximumHeat(amount));
    return heat === referenceHeat(amount) ? { [resource]: amount } : { [resource]: amount, [heatField]: heat };
  }
  function status(inventory) {
    const heat = energy(inventory);
    const total = inventory?.[resource];
    if (!total) return null;
    if (kelvin) return { total, heat, kelvin: inventory[heatField] === undefined ? GAS_REFERENCE_KELVIN : kelvin(total, heat) };
    return { ...waterPhase({ water: total, heat }), heat };
  }
  function merge(owner, incoming) {
    const addedHeat = energy(incoming), storedHeat = energy(owner);
    const amount = (owner[resource] ?? 0) + (incoming[resource] ?? 0);
    // Untagged stock stays at its reference temperature through fractional merges.
    if (owner[heatField] === undefined && incoming[heatField] === undefined) return packet(amount);
    // Exactly thawed ice remains at the liquid endpoint across repeated moves.
    if (maximumHeat && storedHeat >= maximumHeat(owner[resource] ?? 0) && addedHeat >= maximumHeat(incoming[resource] ?? 0)) {
      return packet(amount, maximumHeat(amount));
    }
    return packet(amount, storedHeat + addedHeat);
  }
  function split(owner, amount) {
    if (!valid(owner) || !nonnegative(amount) || amount > (owner[resource] ?? 0)) return null;
    const total = owner[resource] ?? 0, remaining = total - amount;
    if (owner[heatField] === undefined) return [packet(amount), packet(remaining)];
    // Calculate the smaller share directly, dividing the larger factor first
    // to keep near-empty mass and subnormal fractions of energy representable.
    const heat = owner[heatField], smaller = Math.min(amount, remaining);
    if (maximumHeat && heat >= maximumHeat(total)) {
      return [packet(amount, maximumHeat(amount)), packet(remaining, maximumHeat(remaining))];
    }
    const smallHeat = smaller >= heat ? (smaller / total) * heat : (heat / total) * smaller;
    const takenHeat = amount <= remaining ? smallHeat : heat - smallHeat;
    const leftHeat = amount <= remaining ? heat - smallHeat : smallHeat;
    if (!validHeat(amount, takenHeat) || !validHeat(remaining, leftHeat)) return null;
    return [packet(amount, takenHeat), packet(remaining, leftHeat)];
  }
  return { resource, heatField, valid, energy, packet, status, merge, split };
}

// Ordinary packaged water starts liquid at 20°C. Legacy and untagged ice is
// solid at its melting point, using the solid endpoint of the shared phase law.
const water = packagedResource('water', '_waterHeat', parcelHeat);
const ice = packagedResource('ice', '_iceHeat', amount => amount * (MELTING_KELVIN - WATER_LATENT_HEAT), { maximumHeat: amount => amount * MELTING_KELVIN });

// Packaged air is always a fixed dry breathing mix. Scaling the specific heat
// last avoids rounding a subnormal gas capacity to zero before division.
function dryKelvin(amount, heat) {
  const capacity = GAS_HEAT_CAPACITY * amount;
  return capacity < 2 ** -1022 ? heat / amount / GAS_HEAT_CAPACITY : heat / capacity;
}
const air = packagedResource('air', '_airHeat', amount => gasParcelHeat(amount, GAS_REFERENCE_KELVIN), { kelvin: dryKelvin });
export const PACKAGED_RESOURCES = [water, ice, air];
export const { valid: validPackagedWater, energy: packagedWaterHeat, packet: packagedWater, status: packagedWaterStatus, split: splitPackagedWater } = water;
export const { valid: validPackagedIce, energy: packagedIceHeat, packet: packagedIce, status: packagedIceStatus } = ice;
export const { valid: validPackagedAir, energy: packagedAirHeat, packet: packagedAir, status: packagedAirStatus } = air;
