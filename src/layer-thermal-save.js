import { materialId } from './materials.js';
import { LATTICES } from './mineral-laws.js';
import { thermalCycleStatus, thermalTrial } from './thermal-cycle.js';
import { KELVIN_ZERO } from './thermal-units.js';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => record(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key));
const celsius = value => Number.isFinite(value) && value >= -KELVIN_ZERO;

// A committed leg must have stopped short of shock. Allow equality at the
// upper bound because sums of near-threshold excursions can round up.
const wearPerLeg = Object.fromEntries(Object.entries(LATTICES).map(([id, lattice]) => {
  const { elastic, shock } = thermalTrial(lattice, 0, 1);
  const { spine, veil } = lattice.bands;
  return [id, (shock - elastic) ** 2 * (1 + Math.abs(spine - veil))];
}));

function validateSample(tile, layer, sample) {
  const id = tile.materials?.[layer];
  if (!['floor', 'structure'].includes(layer) || typeof id !== 'string' ||
      !Object.hasOwn(LATTICES, id) || materialId(tile, layer) !== id) {
    throw new Error('Invalid layer thermal owner.');
  }
  if (!exact(sample, ['temperature', 'history']) || !celsius(sample.temperature) ||
      !exact(sample.history, ['start', 'last', 'wear', 'legs', 'reason'])) {
    throw new Error('Invalid layer thermal sample.');
  }
  const { start, last, wear, legs, reason } = sample.history;
  if (!celsius(start) || !celsius(last) || !Number.isSafeInteger(legs) || legs < 0 ||
      !Number.isFinite(wear) || wear < 0 || wear > legs * wearPerLeg[id] ||
      (legs > 0 && start === last)) {
    throw new Error('Invalid layer thermal history.');
  }
  // Recompute without the saved latch. Failure must occur on the active
  // ramp, never in the already committed wear. Only a failed history may
  // stay frozen while the physical temperature continues to change.
  const lattice = LATTICES[id];
  const committed = { start, last: start, wear, legs, reason: null };
  if (thermalCycleStatus(lattice, committed).reason ||
      thermalCycleStatus(lattice, { ...committed, last }).reason !== reason ||
      (reason === null && last !== sample.temperature) ||
      (reason !== null && layer === 'structure' && tile.hp !== 0)) {
    throw new Error('Invalid layer thermal failure.');
  }
}

// Inspect original save fields without adding histories to unexposed layers.
export function validateLayerThermal(s, originalVersion) {
  if (originalVersion < 137 && s.jobs.some(job => job && Object.hasOwn(job, 'repairLayer'))) {
    throw new Error('Legacy save contains a layer repair.');
  }
  for (const site of Object.values(s.sites)) for (const tile of site.tiles) {
    if (!Object.hasOwn(tile, 'layerThermal')) continue;
    if (originalVersion < 137) throw new Error('Legacy save contains layer thermal state.');
    const layers = tile.layerThermal;
    if (!record(layers) || !Object.keys(layers).length) throw new Error('Invalid layer thermal state.');
    for (const [layer, sample] of Object.entries(layers)) validateSample(tile, layer, sample);
  }
}
