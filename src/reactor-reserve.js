import { BATTERY_CAPACITY, refreshPower } from './power.js';
import { buildPowerTopology, powerTileKey } from './power-topology.js';
import { positionOf, tileAt, tileEntityId } from './spatial.js';
import { emitEvent } from './telemetry.js';

export const REACTOR_RESERVE_RULES = Object.freeze({
  schema: 1, minPercentage: 0, maxPercentage: 100, defaultStartAt: 25, defaultStopAt: 75,
});
const copyPolicy = policy => policy ? {
  schema: policy.schema, startAt: policy.startAt, stopAt: policy.stopAt, running: policy.running,
} : null;

function statusFor(tile, physical, policy = tile.reactorReserve) {
  let assessment = 'unconfigured', nextRunning = null;
  if (policy) {
    nextRunning = policy.running;
    if (!physical.capacity) { assessment = 'no_battery'; nextRunning = false; }
    else if (physical.percentage <= policy.startAt) { assessment = 'start_threshold'; nextRunning = true; }
    else if (physical.percentage >= policy.stopAt) { assessment = 'stop_threshold'; nextRunning = false; }
    else assessment = 'hysteresis';
  }
  return { ...physical, configured: !!policy, policy: copyPolicy(policy), running: policy?.running === true,
    assessment, nextRunning };
}

// This decision belongs to the supplied physical graph. Allocation predictions,
// cached totals, and banks on a discarded protection plan cannot affect it.
export function reactorReservePlan(site, topology) {
  const measurements = new Map(), decisions = new Map();
  for (const circuit of topology.circuits) {
    const banks = circuit.tiles.filter(t => t.building === 'battery' && t.hp > 0);
    const charge = banks.reduce((sum, t) => sum + t.charge, 0), capacity = banks.length * BATTERY_CAPACITY;
    measurements.set(circuit.id, { circuit: circuit.id, charge, capacity,
      percentage: capacity ? 100 * charge / capacity : null, connectedBatteries: banks.length });
  }
  for (const tile of site.tiles) if (tile.building === 'reactor') {
    const circuit = topology.membership.get(powerTileKey(tile)) ?? null;
    const physical = measurements.get(circuit) || { circuit, charge: 0, capacity: 0, percentage: null, connectedBatteries: 0 };
    decisions.set(tile, statusFor(tile, physical));
  }
  return decisions;
}

export function reactorReserveStatus(s, siteId, x, y, z = 0) {
  const site = s.sites?.[siteId], tile = tileAt(site, { x, y, z });
  if (tile?.building !== 'reactor') return null;
  return reactorReservePlan(site, buildPowerTopology(site)).get(tile);
}

function reserveEvent(s, kind, site, tile, before, after, status) {
  const { x, y, z } = positionOf(tile);
  const { circuit, charge, capacity, percentage, connectedBatteries, assessment } = status;
  emitEvent(s, `reactor.reserve.${kind}`, {
    entity: tileEntityId(site.id, x, y, z), site: `site:${site.id}`, x, y, z,
    before: copyPolicy(before), after: copyPolicy(after), circuit, charge, capacity,
    percentage, connectedBatteries, assessment, reason: assessment,
  });
}

// Only the advancing allocator calls this, once, after all protection replans.
// Keep the pre-transfer measurements so the event describes the actual decision.
export function commitReactorReserves(s, site, decisions) {
  for (const [tile, status] of decisions) {
    const policy = tile.reactorReserve;
    if (tile.building !== 'reactor' || !policy || !status.configured || policy.running === status.nextRunning) continue;
    const before = copyPolicy(policy);
    policy.running = status.nextRunning;
    reserveEvent(s, policy.running ? 'started' : 'stopped', site, tile, before, policy, status);
  }
}

// Shared with native dismantling, which already owns its diagnostic refresh.
export function removeReactorReserve(s, site, tile) {
  if (!tile.reactorReserve) return;
  const status = reactorReservePlan(site, buildPowerTopology(site)).get(tile);
  const before = copyPolicy(tile.reactorReserve);
  delete tile.reactorReserve;
  reserveEvent(s, 'removed', site, tile, before, null, status);
}

export function setReactorReserve(s, siteId, x, y, enabled, startAt, stopAt, z = 0) {
  if (typeof siteId !== 'string' || ![x, y, z].every(Number.isSafeInteger) || typeof enabled !== 'boolean' ||
      !Number.isInteger(startAt) || !Number.isInteger(stopAt) || startAt < 0 || startAt >= stopAt || stopAt > 100) {
    return { ok: false, code: 'reactor_reserve', message: 'Choose an enabled state and integer battery percentages with 0 ≤ start < stop ≤ 100.' };
  }
  const site = s.sites?.[siteId], tile = tileAt(site, { x, y, z });
  if (tile?.building !== 'reactor') return { ok: false, code: 'reactor_owner', message: 'Select an installed reactor.' };
  if (!enabled) {
    if (!tile.reactorReserve) return { ok: true };
    removeReactorReserve(s, site, tile);
  } else {
    const before = copyPolicy(tile.reactorReserve), physical = reactorReservePlan(site, buildPowerTopology(site)).get(tile);
    const policy = { schema: REACTOR_RESERVE_RULES.schema, startAt, stopAt, running: before?.running === true };
    const status = statusFor(tile, physical, policy);
    policy.running = status.nextRunning;
    tile.reactorReserve = policy;
    reserveEvent(s, 'configured', site, tile, before, policy, status);
  }
  refreshPower(s, site, false);
  tile.machine.status = tile.powerStatus;
  return { ok: true };
}
