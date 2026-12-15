// A fictional stress test for the periodic chart. Use the actual temperature
// of the sample, not the ambient air or the temperature of the curing die.
function limits(lattice) {
  const { spine, thread, veil, anchor } = lattice.bands;
  if (![spine,thread,veil,anchor].every(n => Number.isInteger(n) && n >= 1 && n <= 4)) {
    throw new RangeError('Expected four lattice periods from 1 to 4.');
  }
  const scatter = Math.abs(spine - veil);
  const elastic = 12 + 6 * anchor - 2 * scatter;
  return {
    elastic,
    shock: elastic + 36 + 12 * thread + 6 * anchor - 4 * scatter,
    strain: 1 + scatter,
    capacity: 100 * (anchor + thread),
  };
}

// Keep only the active ramp and committed wear so an installed layer can
// continue its history without retaining every temperature reading.
export function startThermalCycle(temperature) {
  if (!Number.isFinite(temperature)) throw new RangeError('Invalid temperature reading.');
  return { start: temperature, last: temperature, wear: 0, legs: 0, reason: null };
}

function excursion(profile, start, last) {
  const span = Math.abs(last - start);
  return {
    shock: span >= profile.shock,
    wear: Math.max(0, span - profile.elastic) ** 2 * profile.strain,
  };
}

function advance(profile, history, temperature, failDuringRamp = true) {
  if (history.reason || temperature === history.last) return history;
  let { start, last, wear, legs } = history;
  if (last !== start && (temperature > last) !== (last > start)) {
    const completed = excursion(profile, start, last);
    const reason = failure(profile, wear, completed);
    if (reason) return { ...history, reason };
    wear += completed.wear;
    legs++;
    start = last;
  }
  const active = excursion(profile, start, temperature);
  const reason = failDuringRamp ? failure(profile, wear, active) : null;
  return { start, last: temperature, wear, legs, reason };
}

export function advanceThermalCycle(lattice, history, temperature) {
  if (!Number.isFinite(temperature)) throw new RangeError('Invalid temperature reading.');
  return advance(limits(lattice), history, temperature);
}

function failure(profile, wear, active) {
  if (active.shock) return 'shock';
  return wear + active.wear >= 100 * profile.capacity ? 'fatigue' : null;
}

function readout(profile, history) {
  const active = excursion(profile, history.start, history.last);
  const reason = history.reason || failure(profile, history.wear, active);
  if (reason) return { remaining: 0, reason, failedAt: history.legs + 1 };
  return { remaining: 100 - (history.wear + active.wear) / profile.capacity, reason: null, failedAt: null };
}

export function thermalCycleStatus(lattice, history) {
  return readout(limits(lattice), history);
}

function measure(profile, temperatures) {
  let history = startThermalCycle(temperatures[0]);
  for (let i = 1; i < temperatures.length && !history.reason; i++) {
    // The chart classifies each completed excursion at its full span.
    history = advance(profile, history, temperatures[i], false);
  }
  return readout(profile, history);
}

export function thermalHistory(lattice, temperatures) {
  if (!Array.isArray(temperatures) || !temperatures.length) throw new RangeError('Expected a temperature history.');
  for (const value of temperatures) if (!Number.isFinite(value)) throw new RangeError('Invalid temperature reading.');
  return measure(limits(lattice), temperatures);
}

export function thermalTrial(lattice, swing, cycles) {
  if (!Number.isFinite(swing) || swing < 0 || !Number.isInteger(cycles) || cycles < 1 || cycles > 100) {
    throw new RangeError('Expected a nonnegative temperature swing and 1 to 100 full cycles.');
  }
  const profile = limits(lattice);
  const path = Array.from({length:2 * cycles + 1}, (_, i) => i % 2 ? swing : 0);
  return {
    elastic:profile.elastic, shock:profile.shock,
    oneWay:100 - measure(profile, [0, swing]).remaining,
    ...measure(profile, path),
  };
}
