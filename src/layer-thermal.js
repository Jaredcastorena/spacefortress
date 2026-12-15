import { LATTICES } from './mineral-laws.js';
import { advanceThermalCycle, startThermalCycle, thermalCycleStatus } from './thermal-cycle.js';
import { damage } from './maintenance.js';
import { tileEntityId } from './spatial.js';
import { emitEvent } from './telemetry.js';

// The room ledger already accounts for structural thermal mass. This tracks
// the lag of the bonded surface within it, without adding a second heat store.
export function sampleLayer(s, site, tile, layer, contactTemperature) {
  const material = tile.materials?.[layer];
  if (!material) return 0;
  const lattice = LATTICES[material];
  const previous = tile.layerThermal?.[layer];
  if (!previous) {
    tile.layerThermal ??= {};
    tile.layerThermal[layer] = {
      temperature: contactTemperature,
      history: startThermalCycle(contactTemperature),
    };
    return 0;
  }

  const inertia = layer === 'floor' ? 8 : 4;
  const response = lattice.conductivity / (inertia + lattice.conductivity);
  const difference = contactTemperature - previous.temperature;
  const temperature = Math.abs(difference) < 1e-9
    ? contactTemperature
    : previous.temperature + response * difference;
  const history = advanceThermalCycle(lattice, previous.history, temperature);
  tile.layerThermal[layer] = { temperature, history };
  const status = thermalCycleStatus(lattice, history);
  const wear = 1 - status.remaining / 100;
  if (!wear || previous.history.reason) return wear;

  const before = thermalCycleStatus(lattice, previous.history);
  const entity = tileEntityId(site.id, tile.x, tile.y, tile.z);
  const details = {
    entity, layer, material, temperature, previous: before.remaining,
    remaining: status.remaining, span: Math.abs(history.last - history.start),
  };
  if (before.remaining === 100) emitEvent(s, 'construction.material.thermal.wear_started', details);
  if (status.reason) {
    emitEvent(s, 'construction.material.thermal.failed', {
      ...details, reason: status.reason, failedAt: status.failedAt,
    });
    if (layer === 'structure') {
      damage(s, site, tile, 'structure', tile.hp, 'thermal_' + status.reason);
    } else {
      s.log.unshift({
        tick: s.tick, type: 'danger',
        message: `Floor insulation failed from thermal ${status.reason} at ${site.id} ${tile.x}/${tile.y} · floor ${tile.z ?? 0}.`,
      });
      s.log = s.log.slice(0, 60);
    }
  }
  return wear;
}
