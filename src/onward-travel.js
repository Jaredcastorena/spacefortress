import { SHUTTLE_FITS } from './data.js';
import { routeDefinition, siteDefinition } from './region.js';
import { dockAt, returnCrewIds, routeFuel } from './expedition.js';
import { expeditionCrewStatus, expeditionCrewCountAllowed } from './expedition-readiness.js';
import { isFreightJob } from './freight.js';
import { isResident } from './outposts.js';
import { crewPathToPosition, passablePosition } from './navigation.js';
import { positionOf, sameCell, tileAt } from './spatial.js';
import { sectorKitRequired, SECTOR_LANDING_KIT } from './sector-travel.js';
import { add, extract, contains } from './inventory.js';
import { suitRefillPlan, applySuitMix } from './suit-supply.js';
import { packagedAirHeat } from './packaged-water.js';

const ownSite = (s, id) => typeof id === 'string' && id !== 'surface' && Object.hasOwn(s.sites || {}, id) && siteDefinition(s, id);
const fitFor = s => SHUTTLE_FITS[s.mission?.fit ?? s.shuttle?.fit];
const homeTime = (s, id) => routeDefinition(s, id).travel + fitFor(s).travel;

// Compute from canonical home legs, never routeTime: an active onward flight
// uses this route too, and must not feed its duration back into the estimate.
export function onwardRoute(s, from, to) {
  if (from === to || !ownSite(s, from) || !ownSite(s, to)) return null;
  const a = routeDefinition(s, from), b = routeDefinition(s, to), fit = fitFor(s);
  if (!a?.fuel || !b?.fuel || !fit) return null;
  const samePlanet = siteDefinition(s, from).planetId === siteDefinition(s, to).planetId;
  const travel = samePlanet ? Math.ceil((a.travel + b.travel) / 2) : a.travel + b.travel;
  const fuel = Math.max(1, (a.fuel + b.fuel) / (samePlanet ? 4 : 2));
  return { id: `onward-${from}-${to}`, from, to, travel: travel + fit.travel, fuel: Math.max(1, fuel + fit.fuel / 2) };
}

function allocation(s, status) {
  const supplies = structuredClone(s.shuttle.supplies), freight = structuredClone(s.shuttle.freight ?? {});
  try {
    const moved = extract(freight, status.fromFreight);
    if (!moved) return null;
    add(supplies, moved);
    if (!contains(supplies, status.required)) return null;
    const paid = extract(supplies, status.cost);
    if (!paid) return null;
    return { supplies, freight, paid };
  } catch { return null; }
}

// A preview observes existing maps, actors and inventories. No world creation,
// identity allocation, reservations, inventory edits or RNG use occurs here.
export function onwardStatus(s, to) {
  const m = s.mission, result = { ok: false, code: null, message: '', route: null, cost: {}, required: {}, missing: {}, fromFreight: {}, returnFuel: 0, kitReserved: false, crewIds: [], crew: [], boardingReady: false };
  const reject = (code, message) => ({ ...result, code, message });
  if (!m || s.departure || !(m.phase === 'working' && !m.onward || m.phase === 'boarding' && m.onward?.from === m.site && m.onward.to === to)) return reject('onward_unavailable', 'Choose direct travel while the shuttle is working at a remote site.');
  const route = onwardRoute(s, m.site, to);
  if (!route) return reject('invalid_destination', 'Choose a different known remote destination.');
  result.route = route;
  const source = s.sites[m.site], destination = s.sites[to], dock = dockAt(source);
  if (!dock || !passablePosition(source, positionOf(dock))) return reject('source_unavailable', 'Repair or clear the departure dock.');
  const firstLanding = sectorKitRequired(s, to), landing = firstLanding ? tileAt(destination, siteDefinition(s, to).landing) : dockAt(destination);
  if (!landing || firstLanding && landing.building || !passablePosition(destination, positionOf(landing))) return reject('target_unavailable', 'The destination needs a clear, usable landing dock.');
  if (s.jobs.some(isFreightJob)) return reject('freight_pending', 'Finish or cancel freight work before direct travel.');
  if (to === 'solar' && !s.flags.salvageReturned) return reject('solar_locked', 'Recover satellite components to survey Helios Reach.');
  if (m.site === 'comet' && (s.tick < s.comet.arrives || s.tick >= s.comet.leaves) || to === 'comet' && (s.tick < s.comet.arrives || s.tick + route.travel + homeTime(s, to) + 20 >= s.comet.leaves)) return reject('comet_window', 'No safe comet approach window.');
  const ids = returnCrewIds(s), crew = ids.map(id => s.crew.find(c => c.id === id));
  result.crewIds = ids;
  if (!expeditionCrewCountAllowed(s, to, ids.length) || new Set(ids).size !== ids.length) return reject('crew_count', 'Select the destination’s required one or two return passengers.');
  result.crew = crew.map(c => {
    const status = expeditionCrewStatus(c, { boarding: true, site: m.site, s });
    const path = c?.site === m.site && c.health > 0 ? crewPathToPosition(s, source, c, [positionOf(dock)]) : null;
    const atDock = !!c && c.site === m.site && sameCell(positionOf(c), positionOf(dock));
    return { ...status, atDock, routeSteps: path?.length ?? null, routeBlocked: path === null, ready: status.eligible && atDock && !c.airlockTraversal };
  });
  const unavailable = result.crew.find(c => !c.eligible);
  if (unavailable) return reject('crew_unavailable', unavailable.reason);
  if (m.crew.some(id => { const c = s.crew.find(c => c.id === id); return c?.health > 0 && !ids.includes(id) && (c.site !== m.site || !isResident(s, id, m.site)); })) return reject('unassigned_visitor', 'Station departing visitors before leaving them off the return roster.');
  if (result.crew.some(c => c.routeBlocked)) return reject('route_blocked', 'A selected passenger cannot reach the departure dock.');
  result.boardingReady = result.crew.every(c => c.ready);
  result.returnFuel = routeFuel(s, to) / 2;
  result.kitReserved = to === 'solar' || firstLanding;
  result.cost = { fuel: route.fuel, food: crew.length, air: crew.reduce((n, c) => n + suitRefillPlan(c).air, 0) };
  result.required = { ...result.cost, fuel: result.cost.fuel + result.returnFuel, ...(result.kitReserved ? SECTOR_LANDING_KIT : {}) };
  for (const [resource, count] of Object.entries(result.required)) {
    const deficit = Math.max(0, count - (s.shuttle.supplies[resource] || 0));
    const fromFreight = Math.min(deficit, s.shuttle.freight?.[resource] || 0);
    if (fromFreight > 0) result.fromFreight[resource] = fromFreight;
    if (deficit > fromFreight) result.missing[resource] = deficit - fromFreight;
  }
  if (Object.keys(result.missing).length) return reject('missing_supplies', 'Load enough fuel, food, suit air and any landing kit aboard before direct travel.');
  if (!allocation(s, result)) return reject('invalid_supplies', 'The onboard parcels cannot pay the direct travel supplies.');
  return { ...result, ok: true, message: result.boardingReady ? 'Ready for direct travel.' : 'Supplied; selected passengers must reach the dock.' };
}

// Funding and suit refill are one atomic resource operation. The simulation
// owns boarding, mission transitions and the semantic departure event.
export function fundOnward(s, to) {
  const status = onwardStatus(s, to);
  if (!status.ok) return status;
  if (!status.boardingReady) return { ...status, ok: false, code: 'boarding_wait', message: 'Selected passengers must reach the departure dock.' };
  const plan = allocation(s, status);
  if (!plan) return { ...status, ok: false, code: 'invalid_supplies', message: 'The onboard parcels cannot pay the direct travel supplies.' };
  const airHeat = packagedAirHeat(plan.paid), suitRefills = [], crew = status.crewIds.map(id => s.crew.find(c => c.id === id));
  s.shuttle.supplies = plan.supplies; s.shuttle.freight = plan.freight;
  for (const c of crew) {
    const refill = suitRefillPlan(c);
    if (refill.air > 0) {
      const share = plan.paid._airHeat === undefined ? packagedAirHeat({ air: refill.air }) : airHeat * (refill.air / status.cost.air);
      suitRefills.push({ actor: c.id, ...refill, ...applySuitMix(c, refill, share) });
    }
    c.hunger = Math.max(80, c.hunger);
  }
  s.sites[s.mission.site].atmosphere.vented.inert += status.cost.air * .79;
  return { ...status, suitRefills, airHeat };
}
