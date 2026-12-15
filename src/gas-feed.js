// A short, isolated supply line across one hull wall. Only the regular
// construction scheduler, haulers and gas network can build and fill it.
import { BUILDINGS } from './data.js';
import { refreshAtmosphere } from './atmosphere.js';
import { constructionPlanGroup } from './construction-plans.js';
import { gasEquipment } from './gas-networks.js';
import { passablePosition, pathToPosition } from './navigation.js';
import { settlementSite } from './region.js';
import { roomTiles } from './room-locations.js';
import { cellKey, horizontalNeighbors, positionOf, tileAt } from './spatial.js';
import { emitEvent, roomEntityId } from './telemetry.js';

const key = t => cellKey(positionOf(t));
const around = t => horizontalNeighbors(positionOf(t));
const neighbors = (site, t) => around(t).map(p => tileAt(site, p)).filter(Boolean);
const insulated = t => t.building === 'wall' || t.building === 'door';
const free = t => !t.building && !t.drop && !t.deposit && !t.flora && !t.lichen && !t.verticalLink;
const electrical = building => BUILDINGS[building]?.demand || BUILDINGS[building]?.output ||
  ['battery','breaker','fuseBox','cable'].includes(building);
const intact = t => t.cable ? t.cable.enabled && t.cable.hp > 0 : t.hp > 0;
const source = t => t.circuit && intact(t) && t.hp > 0 && (BUILDINGS[t.building]?.output || t.building === 'battery');
const plan = (t, building) => ({ ...positionOf(t), building });

// Keep the new line away from other gases, pumps and airlock controls.
// This also checks unbuilt connections so two offers cannot silently join.
function isolated(context, t) {
  const {site, work, gasWork} = context;
  return !work.has(key(t)) && !t.airlockOwner && !t.pipe && !t.waterPipe && !t.fire &&
    !(t.liquid > 0) && !t.wetShort && neighbors(site, t).every(n =>
      !n.pipe && !gasEquipment(n) && !gasWork.has(key(n)));
}

function circuitFor(context, vent, via) {
  const {site, powered, powerWork} = context;
  const contacts = new Set();
  for (const t of via ? [vent, via] : [vent]) {
    for (const n of [t, ...neighbors(site, t)]) {
      if (n.protection || powerWork.has(key(n))) return null;
      if (n.circuit && intact(n)) contacts.add(n.circuit);
    }
  }
  if (contacts.size !== 1) return null;
  const [circuit] = contacts;
  return powered.has(circuit) ? circuit : null;
}

function exteriorRoute(site, from, goals) {
  // A tank that requires a trip back through a door would defeat the plan.
  return pathToPosition(site, from, goals, (world, p) => {
    const t = tileAt(world, p);
    return t?.building !== 'door' && passablePosition(world, p);
  });
}

function offer(context, room, vent, wall, tank) {
  const {site, dock, s, work} = context;
  // Adding the foundation must not merge the tank tile with a compartment.
  if (!['deck','ground'].includes(tank.terrain) || !free(tank) || tank.cable || !isolated(context,tank) ||
      neighbors(site,tank).some(n => context.floors.has(key(n)) || n.terrain === 'floor' && !insulated(n))) return null;
  const path = exteriorRoute(site, dock, [positionOf(tank)]);
  if (!path || !exteriorRoute(site, dock, around(tank))) return null;
  // The vent, cable and pipe must also have a reachable construction side.
  // This is a geometric preview; actual workers still need site authority.
  if (!pathToPosition(site, dock, around(vent))) return null;
  const links = [null, ...neighbors(site, vent).filter(t => t !== wall && insulated(t) && t.hp > 0 &&
    !t.cable && !t.fire && !t.airlockOwner && !t.wetShort && !(t.liquid > 0) && !work.has(key(t)))];
  for (const via of links) {
    const circuit = circuitFor(context, vent, via);
    if (!circuit || via && !pathToPosition(site, dock, around(via))) continue;
    const placements = [plan(vent, 'gasVent'), plan(wall, 'gasPipe'), { ...plan(tank, 'gasTank'), floor: true }];
    if (via) placements.push(plan(via, 'cable'));
    const group = constructionPlanGroup(s, site.id, placements);
    if (!group.ok) continue;
    const cost = group.cost;
    const token = JSON.stringify([site.id, room, circuit, placements, cost, BUILDINGS.gasVent.demand]);
    return { key: token, circuit, cost, placements, steps: path.length };
  }
  return null;
}

function lineForRoom(context, r) {
  const {site, dock, work, vents} = context;
  const cells = roomTiles(site, r), room = roomEntityId(site.id, r);
  const report = (status, message, proposal = null) => ({
    room, anchor: positionOf(cells[0]), volume: r.volume, status, message,
    demandKW: BUILDINGS.gasVent.demand, proposal,
  });
  if (cells.some(t => t.building === 'gasVent'))
    return report('installed', 'Vent installed. Inspect its gas supply and circuit.');
  if (cells.some(t => vents.has(key(t))))
    return report('planned', 'A vent is already planned or under construction.');
  if (!r.sealed) return report('blocked', 'Close the room to vacuum before planning a supply line.');
  if (!dock) return report('blocked', 'Restore the dock for breathing mix deliveries.');
  if (!context.powered.size) return report('blocked', 'Install a generator or battery for the vent.');
  let best = null;
  for (const vent of cells) {
    if (!free(vent) || vent.cable && !intact(vent) || !isolated(context, vent)) continue;
    for (const wall of neighbors(site, vent)) {
      if (wall.building !== 'wall' || wall.hp !== 100 || work.has(key(wall)) || !isolated(context, wall)) continue;
      for (const tank of neighbors(site, wall)) {
        const candidate = offer(context, room, vent, wall, tank);
        if (candidate && (!best || candidate.cost.alloy < best.cost.alloy ||
            candidate.cost.alloy === best.cost.alloy && candidate.steps < best.steps)) best = candidate;
      }
    }
  }
  if (!best) return report('blocked', 'Needs a free floor beside an intact wall, an exterior tank route and one nearby power circuit.');
  return report('ready', 'Deliver breathing mix to the outside tank. Check power after construction.', best);
}

export function gasFeedPlans(s, siteId) {
  if (typeof siteId !== 'string' || siteId === 'surface' || !Object.hasOwn(s.sites, siteId)) return [];
  const site = s.sites[siteId];
  if (!site.rooms?.length || !settlementSite(site)) return [];
  const work = new Set(), gasWork = new Set(), powerWork = new Set(), vents = new Set(), floors = new Set();
  for (const job of [...(s.constructionPlans?.plans || []), ...s.jobs]) {
    if (job.site !== siteId || job.kind && !['build','remove','removePipe','removeCable'].includes(job.kind)) continue;
    const location = key(job);
    work.add(location);
    if (job.building === 'floor') floors.add(location);
    if (job.building === 'gasVent') vents.add(location);
    if (job.building === 'gasPipe' || gasEquipment(job)) gasWork.add(location);
    if (electrical(job.building)) powerWork.add(location);
  }
  const dock = site.tiles.find(t => t.building === 'dock' && t.hp > 0 && !t.fire);
  const powered = new Set(site.tiles.filter(source).map(t => t.circuit));
  const measured = { ...site, rooms: site.rooms.map(r => ({ ...r, gas: { ...r.gas } })) };
  refreshAtmosphere(measured);
  const context = { s, site, work, gasWork, powerWork, vents, floors, powered, dock: dock && positionOf(dock) };
  return measured.rooms.map(r => lineForRoom(context, r));
}

export function planGasFeed(s, site, room, proposal) {
  const current = gasFeedPlans(s, site).find(row => row.room === room)?.proposal;
  if (!current || current.key !== proposal)
    return { ok: false, code: 'gas_feed_changed', message: 'The supply line changed. Check the room and current placements.' };
  const result = constructionPlanGroup(s, site, current.placements, true);
  if (!result.ok) return result;
  emitEvent(s, 'construction.gas.planned', {
    entity: room, site: 'site:' + site, circuit: current.circuit, placements: current.placements,
    created: [...result.created], cost: { ...result.cost }, demandKW: BUILDINGS.gasVent.demand,
  });
  return result;
}
