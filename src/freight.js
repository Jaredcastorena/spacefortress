import { SHUTTLE_FITS } from './data.js';
import { discreteResource } from './item-lots.js';
import { add, extract, quantity, contains, resourceEntries } from './inventory.js';
import { shuttlePresence } from './outposts.js';
import { shuttleCargoClaims } from './inventory-reservations.js';
import { emitEvent, emitInventoryMovement, tileEntityId } from './telemetry.js';
import { FREIGHT_WORK, requestedResources } from './freight-persistence.js';
import { flightServiceTarget, flightSuitQuote, flightSuitSnapshot } from './flight-suits.js';
import { constructionSupplyPreview } from './construction.js';
export { FREIGHT_WORK } from './freight-persistence.js';

export const isFreightJob = j => j?.kind === 'loadCargo' || j?.kind === 'unloadCargo';
const copy = value => structuredClone(value || {});
export function freightJobCargo(s, j) {
  const inventories = [j.materials, ...j.sources.map(source => source.items), ...s.crew.filter(c => c.delivery?.kind === 'job' && c.delivery.job === j.id).map(c => c.carry)];
  // The service share travels with the job, but never occupies hold space.
  const total = inventories.reduce((total, inventory) => total + quantity(inventory), 0);
  return j.flightAir ? Math.max(0, total - j.flightAir) : total;
}
// Count each actual owner once. Cost is a request, never an additional owner.
export const freightReserved = s => s.jobs.filter(isFreightJob).reduce((total, j) => total + freightJobCargo(s, j), 0);
export function freightStatus(s, siteId = 'surface') {
  const presence = shuttlePresence(s, siteId), capacity = s.mission?.capacity ?? SHUTTLE_FITS[s.shuttle.fit].capacity;
  const claimed = s.mission ? shuttleCargoClaims(s, s.mission.site, s.mission.returnCrew) : 0;
  const reserved = freightReserved(s), job = s.jobs.find(isFreightJob);
  const onboard = copy(s.shuttle.freight), salvage = copy(s.mission?.cargo);
  const blocked = !presence.usable ? presence.blocked : s.departure ? 'departure_pending' : s.mission && s.mission.phase !== 'working' ? 'expedition_not_working' : job ? 'freight_pending' : null;
  return { site: siteId, location: presence.location, present: presence.present, usable: presence.usable, capacity, onboard, salvage, claimed, reserved, free: Math.max(0, capacity - quantity(onboard) - quantity(salvage) - claimed - reserved), job: job?.id || null, blocked };
}
// This preview only quotes reachable air. Admission rechecks the complete
// manifest and routes together before removing any supplies.
function flightAirBudget(s, items, snapshot) {
  if (s.mission || !s.sites?.surface || !s.shuttle?.supplies) return null;
  const { usable, terminal } = shuttlePresence(s, 'surface');
  if (!usable) return null;
  const pending = s.jobs.find(j => j.kind === 'loadCargo' && j.site === 'surface');
  const target = flightServiceTarget(snapshot), aboard = s.shuttle.supplies.air || 0;
  const inProgress = pending?.flightAir || 0;
  const topUp = Math.max(0, target - aboard - inProgress);
  const cargoAir = items.air || 0, required = topUp + cargoAir;
  const { available } = constructionSupplyPreview(s, 'surface', terminal.x, terminal.y, { air: required });
  return { target, aboard, topUp, reachable: available.air, cargoAir, required, shortfall: Math.max(0, required - available.air), inProgress };
}

export function flightAirStatus(s, items = {}) {
  const snapshot = s.jobs?.find(j => j.flightSuitPlan)?.flightSuitPlan;
  const budget = flightAirBudget(s, items, snapshot);
  if (budget && snapshot) budget.suitPlan = { ...copy(snapshot), ...flightSuitQuote(snapshot.oxygen, snapshot.exposureTicks) };
  return budget;
}

function previewSuits(s, items, snapshot) {
  if (!snapshot) return { ok:false, code:'invalid_suit_plan', message:'Choose one or two living crew at home, exposure time and a home air minimum.' };
  const budget = flightAirBudget(s, items, snapshot);
  if (!budget) return { ok:false, code:'flight_air_home', message:'Return the shuttle to its home berth to plan flight air.' };
  const { oxygen, exposureTicks, homeAirMinimum } = snapshot;
  const balance = budget.reachable - budget.required;
  return { ok:true, ...budget, ...flightSuitQuote(oxygen, exposureTicks), oxygen:[...oxygen], homeAirMinimum,
    homeAirAfter: Math.max(0, balance), shortfall: Math.max(0, homeAirMinimum - balance) };
}

export function flightSuitStatus(s, items, suitPlan) {
  if (!items || typeof items !== 'object' || Array.isArray(items) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(items)) ||
      (Reflect.ownKeys(items).length && !requestedResources(items))) {
    return { ok:false, code:'invalid_freight', message:'Preview a manifest of known resources.' };
  }
  return previewSuits(s, items, flightSuitSnapshot(s, suitPlan));
}

export function freightRequest(s, siteId, kind, requested = undefined, topUpAir = false, suitPlan = undefined) {
  const reject = (code, message) => ({ ok: false, code, message });
  if (suitPlan !== undefined && !topUpAir) return reject('suit_plan_top_up', 'Select flight air loading to include a suit plan.');
  if (typeof topUpAir !== 'boolean' || topUpAir && (kind !== 'loadCargo' || siteId !== 'surface')) {
    return reject('flight_air_home', 'Load flight air with freight at the home shuttle.');
  }
  if (!['loadCargo', 'unloadCargo'].includes(kind) || !s.sites[siteId]) return reject('freight_unavailable', 'Select a freight operation at a known site.');
  const presence = shuttlePresence(s, siteId);
  if (!presence.usable || s.departure || (siteId === 'surface' ? !!s.mission : s.mission?.phase !== 'working')) return reject('freight_unavailable', 'Freight work needs the idle shuttle at a usable terminal.');
  if (s.jobs.some(isFreightJob)) return reject('freight_pending', 'Finish or cancel the existing freight order.');
  const items = requested === undefined && kind === 'unloadCargo' ? Object.fromEntries(resourceEntries(s.shuttle.freight).filter(([,n]) => n > 0)) : requested;
  if (!requestedResources(items) || !Object.entries(items).every(([r,n]) => !discreteResource(r) || Number.isSafeInteger(n)) || !Number.isFinite(quantity(items))) return reject('invalid_freight', 'Choose positive amounts of known resources.');
  if (kind === 'loadCargo' && quantity(items) > freightStatus(s, siteId).free + 1e-8) return reject('freight_capacity', 'The requested freight exceeds the free shuttle hold.');
  if (kind === 'unloadCargo' && !contains(s.shuttle.freight, items)) return reject('freight_missing', 'The requested freight is not aboard.');
  if (topUpAir) {
    const snapshot = suitPlan === undefined ? undefined : flightSuitSnapshot(s, suitPlan);
    if (suitPlan !== undefined) {
      const preview = previewSuits(s, items, snapshot);
      if (!preview.ok) return preview;
      if (preview.shortfall > 0) return reject('home_air_minimum', 'Reachable air must cover cargo, flight supplies and the home minimum.');
    }
    const flightAir = flightServiceTarget(snapshot) - (s.shuttle.supplies.air || 0);
    if (!(flightAir > 0)) return reject('flight_air_full', 'The requested flight air reserve is already full.');
    const air = flightAir + (items.air || 0);
    if (air === items.air || items.air && air === flightAir) return reject('flight_air_precision', 'Choose a measurable amount of air.');
    return { ok: true, cost: { ...items, air }, flightAir, ...(snapshot ? {flightSuitPlan:snapshot} : {}), terminal: presence.terminal, work: FREIGHT_WORK };
  }
  return { ok: true, cost: { ...items }, terminal: presence.terminal, work: FREIGHT_WORK };
}
export function reserveFreight(s, x, y, cost) {
  if (!requestedResources(cost)) return null;
  const items = extract(s.shuttle.freight, cost);
  return items ? [{ x, y, z: 0, kind: 'freight', items }] : null;
}
export function freightOrdered(s, job, manifest = job.cost) {
  if (job.flightSuitPlan) {
    const plan = job.flightSuitPlan;
    emitEvent(s, 'freight.suit_air.reserved', { entity:job.id, site:'site:surface', ...copy(plan),
      ...flightSuitQuote(plan.oxygen, plan.exposureTicks), aboard:s.shuttle.supplies.air || 0,
      flightAir:job.flightAir, cargoAir:manifest.air || 0, required:job.cost.air });
  }
  const transfers = job.sources.map((source, index) => ({ cargo: copy(source.items), from: source.kind === 'freight' ? { entity: 'colony', slot: 'shuttle.freight' } : { entity: tileEntityId(job.site, source.x, source.y, source.z), slot: source.kind }, to: { entity: job.id, slot: `sources.${index}` } }));
  emitEvent(s, 'freight.ordered', { entity: job.id, site: `site:${job.site}`, target: tileEntityId(job.site, job.x, job.y), kind: job.kind, cargo: manifest, ...(job.flightAir ? {flightAir:job.flightAir} : {}), transfers, previous: null, next: 'reserved' });
  // Construction's output recorder already reports machine and sanitary withdrawals.
  for (const transfer of transfers) if (transfer.from.slot !== 'output')
    emitInventoryMovement(s, transfer.cargo, null, transfer.from, transfer.to);
}
export function freightWorkValid(s, job) {
  const presence = shuttlePresence(s, job.site);
  return presence.usable && presence.terminal.x === job.x && presence.terminal.y === job.y && !s.departure && (job.site === 'surface' ? !s.mission : s.mission?.site === job.site && s.mission.phase === 'working');
}
export function completeFreight(s, crew, job) {
  if (!freightWorkValid(s, job)) return false;
  const status = freightStatus(s, job.site);
  if (quantity(status.onboard) + quantity(status.salvage) + status.claimed + status.reserved > status.capacity + 1e-8) return false;
  const tile = s.sites[job.site].tiles[job.y * s.sites[job.site].size + job.x];
  const destination = job.kind === 'loadCargo' ? s.shuttle.freight : job.site === 'surface' ? (tile.drop ||= {}) : tile.imports;
  if (!destination) return false;
  if (job.flightAir && (!(job.materials.air >= job.flightAir) ||
      job.flightAir !== flightServiceTarget(job.flightSuitPlan) - (s.shuttle.supplies.air || 0))) return false;
  const previous = copy(destination), cargo = extract(job.materials, Object.fromEntries(resourceEntries(job.materials)));
  if (!cargo) return false;
  const from = { entity: job.id, slot: 'materials' }, to = job.kind === 'loadCargo' ? { entity: 'colony', slot: 'shuttle.freight' } : { entity: tileEntityId(job.site, job.x, job.y), slot: job.site === 'surface' ? 'drop' : 'imports' };
  if (job.flightAir) {
    // Split the delivered blend once. Both shares retain their actual heat.
    const service = extract(cargo, { air:job.flightAir }), stores = s.shuttle.supplies;
    const prior = copy(stores), serviceTo = { entity:'colony', slot:'shuttle.supplies' };
    add(stores, service);
    emitInventoryMovement(s, service, crew.id, from, serviceTo);
    emitEvent(s, 'shuttle.supplies.loaded', { entity:'colony', site:'site:surface', destination:null, crewIds:[],
      actor:crew.id, job:job.id, target:tileEntityId(job.site,job.x,job.y,job.z), from, to:serviceTo,
      cargo:service, previous:prior, next:copy(stores), tick:s.tick, reason:'freight_air_top_up' });
  }
  add(destination, cargo); emitInventoryMovement(s, cargo, crew.id, from, to);
  emitEvent(s, job.kind === 'loadCargo' ? 'freight.loaded' : 'freight.unloaded', { entity: job.id, actor: crew.id, site: `site:${job.site}`, target: tileEntityId(job.site, job.x, job.y), cargo, from, to, previous, next: copy(destination), reason: 'work_completed' });
  return true;
}
export function freightCancellation(s, job, automatic) {
  emitEvent(s, 'freight.cancelled', { entity: job.id, site: `site:${job.site}`, target: tileEntityId(job.site, job.x, job.y), kind: job.kind, previous: 'reserved', next: null, automatic, sources: copy(job.sources), staged: copy(job.materials), carried: s.crew.filter(c => c.delivery?.kind === 'job' && c.delivery.job === job.id).map(c => ({ entity: c.id, cargo: copy(c.carry) })), reason: automatic ? 'operation_invalidated' : 'player' });
}
