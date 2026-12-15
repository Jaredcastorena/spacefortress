import { BUILDINGS, RECIPES } from './data.js';
import { BATTERY_CAPACITY, refreshPower } from './power.js';
import { buildPowerTopology, powerTileKey } from './power-topology.js';
import { positionOf, tileAt, tileEntityId } from './spatial.js';
import { emitEvent } from './telemetry.js';

export const POWER_RESERVE_RULES = Object.freeze({
  schema: 1, minPercentage: 0, maxPercentage: 100, defaultPauseAt: 20, defaultResumeAt: 60,
});

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const copyPolicy = policy => policy ? { schema: policy.schema, pauseAt: policy.pauseAt, resumeAt: policy.resumeAt, holding: policy.holding } : null;

export function supportsProductionPowerReserve(tile) {
  return !!tile && Object.hasOwn(RECIPES, tile.building) && !RECIPES[tile.building].automatic &&
    !RECIPES[tile.building].lifeSupport && BUILDINGS[tile.building]?.demand > 0 && record(tile.machine);
}

export function productionPowerHeld(tile) {
  return supportsProductionPowerReserve(tile) && tile.machine.productionPowerReserve?.holding === true;
}

// Read actual topology, never the cached site totals or the allocator's future
// transfers. A damaged but usable bank still has its full storage capacity.
function circuitMeasurements(site) {
  const topology = buildPowerTopology(site), measurements = new Map();
  for (const circuit of topology.circuits) {
    const banks = circuit.tiles.filter(tile => tile.building === 'battery' && tile.hp > 0);
    const charge = banks.reduce((sum, tile) => sum + tile.charge, 0), capacity = banks.length * BATTERY_CAPACITY;
    measurements.set(circuit.id, { circuit: circuit.id, charge, capacity, percentage: capacity ? 100 * charge / capacity : null, connectedBatteries: banks.length });
  }
  return { topology, measurements };
}

function statusFor(tile, measured, policy = tile.machine.productionPowerReserve) {
  const circuit = measured.topology.membership.get(powerTileKey(tile)) ?? null;
  const physical = measured.measurements.get(circuit) || { circuit, charge: 0, capacity: 0, percentage: null, connectedBatteries: 0 };
  let assessment = 'unconfigured', nextHolding = false;
  if (policy) {
    nextHolding = policy.holding;
    if (!physical.capacity) { assessment = 'no_battery'; nextHolding = true; }
    else if (physical.percentage <= policy.pauseAt) { assessment = 'pause_threshold'; nextHolding = true; }
    else if (physical.percentage >= policy.resumeAt) { assessment = 'resume_threshold'; nextHolding = false; }
    else assessment = 'hysteresis';
  }
  return { configured: !!policy, policy: copyPolicy(policy), holding: policy?.holding === true, ...physical, assessment, nextHolding };
}

export function productionPowerReserveStatus(s, siteId, x, y, z = 0) {
  const site = s.sites?.[siteId], tile = tileAt(site, { x, y, z });
  if (!supportsProductionPowerReserve(tile)) return null;
  return statusFor(tile, circuitMeasurements(site));
}

function transitionEvent(s, id, site, tile, before, after, status) {
  const { x, y, z } = positionOf(tile);
  const { circuit, charge, capacity, percentage, connectedBatteries, assessment } = status;
  emitEvent(s, `production.power_reserve.${id}`, {
    entity: tileEntityId(site.id, x, y, z), site: `site:${site.id}`, x, y, z,
    before: copyPolicy(before), after: copyPolicy(after), circuit, charge, capacity, percentage, connectedBatteries, assessment,
  });
}

export function setProductionPowerReserve(s, siteId, x, y, pauseAt, resumeAt, z = 0) {
  const site = s.sites?.[siteId], tile = tileAt(site, { x, y, z });
  if (!supportsProductionPowerReserve(tile)) return { ok: false, code: 'production_owner', message: 'Select a powered staffed production machine.' };
  if (!Number.isInteger(pauseAt) || !Number.isInteger(resumeAt) || pauseAt < 0 || pauseAt >= resumeAt || resumeAt > 100) {
    return { ok: false, code: 'production_power_reserve', message: 'Choose integer battery percentages with 0 ≤ pause < resume ≤ 100.' };
  }
  const before = copyPolicy(tile.machine.productionPowerReserve);
  const policy = { schema: POWER_RESERVE_RULES.schema, pauseAt, resumeAt, holding: before?.holding === true };
  const status = statusFor(tile, circuitMeasurements(site), policy);
  policy.holding = status.nextHolding;
  tile.machine.productionPowerReserve = policy;
  refreshPower(s, site, false);
  transitionEvent(s, 'configured', site, tile, before, policy, status);
  return { ok: true };
}

export function clearProductionPowerReserve(s, siteId, x, y, z = 0) {
  const site = s.sites?.[siteId], tile = tileAt(site, { x, y, z });
  if (!supportsProductionPowerReserve(tile)) return { ok: false, code: 'production_owner', message: 'Select a powered staffed production machine.' };
  const before = copyPolicy(tile.machine.productionPowerReserve);
  if (!before) return { ok: true };
  const status = statusFor(tile, circuitMeasurements(site));
  delete tile.machine.productionPowerReserve;
  refreshPower(s, site, false);
  transitionEvent(s, 'removed', site, tile, before, null, status);
  return { ok: true };
}

export function updateProductionPowerReserves(s) {
  for (const site of Object.values(s.sites || {})) {
    const tiles = site.tiles.filter(tile => supportsProductionPowerReserve(tile) && tile.machine.productionPowerReserve);
    if (!tiles.length) continue;
    const measured = circuitMeasurements(site);
    for (const tile of tiles) {
      const policy = tile.machine.productionPowerReserve, status = statusFor(tile, measured);
      if (policy.holding === status.nextHolding) continue;
      const before = copyPolicy(policy);
      policy.holding = status.nextHolding;
      transitionEvent(s, 'changed', site, tile, before, policy, status);
    }
  }
}
