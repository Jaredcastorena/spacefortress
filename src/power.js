import { isProtectionDevice, protectionClosed } from './power-protection.js';
import { initializeFuseTile, blowFuse } from './fuses.js';
import { routePower } from './power-routing.js';
import { claimPowerWork, closePowerWork, commitPowerWork } from './power-work.js';
import { LIQUID, wetCable, shortCable } from './liquids.js';

// Historical saves validated wet faults from total floor water. Validate that
// cache before adopting the phase-aware preview; preview never spends charge.
const faultWet = (s,t) => s.version<80 ? !!(t.cable?.enabled&&t.cable.hp>0&&(t.liquid||0)>=LIQUID.wet) : wetCable(t);
import { initializeReactorTile, tripReactor, reactorBlock, reactorOutput, generateReactor } from './reactors.js';
import { initializeClimate, temperature } from './thermal.js';
import { CLIMATE_HEAT_PER_TICK } from './thermal-units.js';
import { roomHeatCapacity } from './gas-thermal.js';
import { initializeMaintenance } from './maintenance.js';
import { productionPowerHeld } from './production-power-reserve.js';
import {
  productionDaylightStatus, productionStandbyStatus, surplusHeatRequest, SURPLUS_HEAT_RULES,
  heatStorageRequest, storedHeatRelease, HEAT_STORAGE_RULES, autoHeatStatus, markIceReady,
} from './production.js';
import { reactorReservePlan, commitReactorReserves } from './reactor-reserve.js';
import { BUILDINGS } from './data.js';
import {isDay,solarStatus} from './solar.js';
import { daylightStatus } from './daylight.js';
export {isDay} from './solar.js';
import { buildPowerTopology, powerTileKey, breakerTerminals, breakerContactClosed, branchForBreaker } from './power-topology.js';
import { initializeBreakerTile, tripBreaker, overloadMode, wetFaultMode, BREAKER_OVERLOAD_TICKS } from './breakers.js';
import { emitEvent, tileEntityId, roomEntityId } from './telemetry.js';
import { refreshAtmosphere, roomAt } from './atmosphere.js';
import { packagedIceHeat } from './packaged-water.js';
import { MELTING_KELVIN } from './water-thermal.js';
import { tileAt } from './geometry.js';
import { horizontalNeighbors, tileAt as tileAtPosition, positionOf } from './spatial.js';

export const BATTERY_CAPACITY = 120;
export const BATTERY_RATE = 20;
export const CELL_CHARGE = 100;
export const CELL_INSTALL_WORK = 4;
export const CLIMATE_BOOST_RULES = Object.freeze({
  limitKW:5, heatPerKJ:CLIMATE_HEAT_PER_TICK / BUILDINGS.climate.demand, safeMinimumC:5,
});
const STANDBY = 'Workshop standby';
const bankOrder = (a,b) => a.y - b.y || a.x - b.x;
const bankDraw = (bank, need) => Math.min(need, bank.charge, BATTERY_RATE * bank.hp / 100);

// Estimate only complete ticks at the present requested load. Use the stored
// circuit traversal order for ties across floors, just like the allocator.
// Charge, demand and wiring are snapshots. No forecast spends a real grant.
export function batteryCoverage(s, site, daylight = daylightStatus(s,site)) {
  if (!daylight || !site.circuits?.length) return [];
  const nightTicks = daylight.daylight ? daylight.period - daylight.daylightTicks : daylight.ticksUntilChange - 1;
  const byCell = new Map();
  for (const t of site.tiles) if (t.building === 'battery' && t.hp > 0) byCell.set(powerTileKey(t),t);
  return site.circuits.map(circuit => {
    const banks = circuit.cells.map(key => byCell.get(key)).filter(Boolean).sort(bankOrder)
      .map(({hp,charge}) => ({hp,charge}));
    const usableKJ = banks.reduce((sum,bank) => sum + bank.charge,0);
    // Optional heaters cannot draw from a bank, even when running at sunset.
    const extra = (circuit.iceHeaters?.reduce((n,load) => n + load.kw,0) ?? 0) +
      (circuit.heatStores?.reduce((n,load) => n + load.kw,0) ?? 0) +
      (circuit.climateBoosts?.reduce((n,load) => n + load.kw,0) ?? 0);
    const demandKW = Number((circuit.demand - extra).toFixed(9));
    let covered = demandKW ? 0 : nightTicks, limit = null;
    for (; covered < nightTicks; covered++) {
      let need = demandKW;
      for (const bank of banks) {
        const drawn = bankDraw(bank,need);
        bank.charge -= drawn;
        need -= drawn;
        if (need <= 0) break;
      }
      if (need > 1e-9) {
        limit = usableKJ + 1e-9 < demandKW * (covered+1) ? 'charge' : 'rate';
        break;
      }
    }
    return { circuit:circuit.id, nightTicks, covered, demandKW, usableKJ, limit,
      energyGapKJ: Math.max(0, demandKW * nightTicks - usableKJ) };
  });
}
// Remote inspection uses the same per-circuit allocation and night estimate
// as the map. A preview cannot spend charge or establish a paid transfer.
export function destinationPower(s, siteId) {
  const site = s.sites?.[siteId];
  if (siteId === 'surface' || !site?.circuits?.length) return null;
  const clock = daylightStatus(s, site);
  if (!clock) return null;
  const coverage = batteryCoverage(s, site, clock);
  const circuits = site.circuits.map((network, i) => {
    const { id, output, demand, used, battery, capacity, charging, curtailed } = network;
    const { usableKJ, demandKW, nightTicks, covered, limit, energyGapKJ } = coverage[i];
    return { id, output, demand, used, battery, capacity, charging, curtailed,
      discharging: Math.max(0, used - output), usableKJ, demandKW, nightTicks, covered, limit, energyGapKJ };
  });
  const crewIds = s.crew.filter(c => c.site === siteId && c.health > 0).map(c => c.id);
  return { site:siteId, daylight:clock.daylight, ticksUntilChange:clock.ticksUntilChange, crewIds, circuits };
}

export const electrical = t => !!(BUILDINGS[t.building]?.output || BUILDINGS[t.building]?.demand || t.building === 'battery' || isProtectionDevice(t));
export const key = powerTileKey;
const at = tileAt;
const neighbors = (site, t) => horizontalNeighbors(positionOf(t)).map(p => tileAtPosition(site,p)).filter(Boolean);
export function initializeElectrical(t) {
  initializeMaintenance(t); initializeClimate(t); initializeReactorTile(t); initializeBreakerTile(t); initializeFuseTile(t);
  t.cable ??= null;
  if (t.building === 'battery') t.charge ??= 0;
  if (BUILDINGS[t.building]?.demand) t.powerPriority ??= t.building === 'scrubber' ? 5 : 3;
}
export function releaseBatteryEnergy(site, t) {
  site.energy.discarded += t.charge || 0; t.charge = 0;
}

const climateRoom = (site,t) => roomAt(site,t.x,t.y,positionOf(t).z);
const boostLimit = t => CLIMATE_BOOST_RULES.limitKW * t.hp / 100;
const heatGap = (room,target) => Math.max(0,(target-temperature(room))*roomHeatCapacity(room));

export function climateBoostStatus(site,t) {
  if (t?.building!=='climate' || !t.climate) return null;
  const room=climateRoom(site,t), enabled=t.climate.heatBoost===true;
  const entity=tileEntityId(site.id,t.x,t.y,positionOf(t).z);
  const network=site.circuits?.find(n=>n.id===t.circuit);
  const allocatedKW=network?.climateBoosts?.find(load=>load.entity===entity)?.kw ?? 0;
  const heatToSafe=room ? heatGap(room,CLIMATE_BOOST_RULES.safeMinimumC) : null;
  const reason=!enabled ? 'Boost off' : !t.climate.enabled ? 'Climate control paused' :
    t.hp<=0 ? 'Needs repair' : t.fire ? 'Fire at equipment' : !room?.sealed ? 'Needs a sealed compartment' :
    !t.powered ? 'No base power' : allocatedKW>0 ? 'Spare generation available' :
    heatGap(room,t.climate.target)<=CLIMATE_HEAT_PER_TICK*t.hp/100 ? 'No extra heat needed' :
    'Waiting for spare generation or shared heating demand';
  return {enabled,allocatedKW,limitKW:boostLimit(t),heatToSafe,reason};
}

// All circuits can heat the same room. First allow for the ordinary thermostat
// work that follows the power step, then share only the remaining heat gap.
// The electrical surplus belongs to each circuit separately.
function planClimateBoosts(site,networks,powered) {
  if (![...powered].some(t=>t.climate?.heatBoost)) return;
  const planned=new Map(), candidates=[];
  for (const network of networks) for (const tile of network.tiles) {
    if (tile.building!=='climate' || !tile.climate?.enabled || !powered.has(tile) || tile.fire) continue;
    const room=climateRoom(site,tile);
    if (!room?.sealed) continue;
    const gap=heatGap(room,tile.climate.target);
    if (!gap) continue;
    const regular=Math.min(gap,CLIMATE_HEAT_PER_TICK*tile.hp/100);
    planned.set(room,(planned.get(room)||0)+regular);
    if (tile.climate.heatBoost && network.curtailed>0) candidates.push({tile,room,network,gap});
  }
  candidates.sort((a,b)=>b.tile.powerPriority-a.tile.powerPriority || bankOrder(a.tile,b.tile));
  for (const {tile,room,network,gap} of candidates) {
    const remaining=gap-planned.get(room);
    const kw=Math.min(network.curtailed,boostLimit(tile),remaining/CLIMATE_BOOST_RULES.heatPerKJ);
    if (kw<=1e-9) continue;
    planned.set(room,planned.get(room)+kw*CLIMATE_BOOST_RULES.heatPerKJ);
    network.heaters.push({tile,kw,climate:true});
    network.curtailed-=kw;
    network.demand+=kw;
    network.used+=kw;
  }
}

function applyClimateBoost(s,site,tile,kw) {
  const room=climateRoom(site,tile), before=temperature(room);
  const heat=kw*CLIMATE_BOOST_RULES.heatPerKJ;
  room.heat+=heat;
  site.thermal.heating+=heat;
  refreshAtmosphere(site);
  emitEvent(s,'climate.heat_boost.applied',{entity:tileEntityId(site.id,tile.x,tile.y,positionOf(tile).z),
    room:roomEntityId(site.id,room),circuit:tile.circuit,energyKJ:kw,heatAdded:heat,
    beforeC:before,afterC:temperature(room),targetC:tile.climate.target});
}

// Allocation is a preview: it reads physical state and records a finite plan.
// Fault heat/damage, fuel and bank transfers belong only to commit below.
// Callers supply initialized state. This function never repairs or initializes it.
export function previewPower(s, site) {
  const topology = buildPowerTopology(site), networks = [], powered = new Set(), suppliedFaults = new Set();
  const standby = new Map();
  for (const t of site.tiles) if (t.machine?.productionStandby) {
    const status = productionStandbyStatus(s, site, t);
    if (status?.holding) standby.set(t, status);
  }
  const reactorReserves = reactorReservePlan(site, topology);
  for (const network of topology.circuits) {
    const { tiles, id } = network;
    const banks = tiles.filter(t => t.building === 'battery' && t.hp > 0).sort(bankOrder);
    const sources = new Map(tiles.map(t => [t, t.building === 'reactor' ? reactorOutput(site, t, reactorReserves.get(t)) : t.building === 'solar' && !(s.version<59) ? solarStatus(s,site,t).output : isDay(s,site) ? (BUILDINGS[t.building]?.output || 0) * t.hp / 100 : 0]));
    const output = [...sources.values()].reduce((a, b) => a + b, 0);
    const consumers = tiles.filter(t => BUILDINGS[t.building]?.demand && t.hp > 0 && t.machine?.enabled !== false && !productionPowerHeld(t) && !(t.machine?.daylightOnly && !isDay(s, site)) && !standby.has(t) && t.climate?.enabled !== false && t.gasDevice?.enabled !== false && t.waterDevice?.enabled !== false && (t.building !== 'airlockController' || t.airlock?.enabled === true));
    const byPriority = (a, b) => b.powerPriority - a.powerPriority || (b.building === 'scrubber' ? 1 : 0) - (a.building === 'scrubber' ? 1 : 0) || a.y - b.y || a.x - b.x;
    consumers.sort(byPriority);
    const faults = tiles.filter(t=>faultWet(s,t)), activeFaults = [];
    const demand = consumers.reduce((n, t) => n + BUILDINGS[t.building].demand, faults.length * LIQUID.faultPower);
    const storedSupply = banks.reduce((n, t) => n + Math.min(t.charge, BATTERY_RATE * t.hp / 100), 0);
    let available = output + storedSupply, used = 0;
    for (const t of faults) if (available + 1e-9 >= LIQUID.faultPower) {
      available = Math.max(0, available - LIQUID.faultPower); used += LIQUID.faultPower;
      suppliedFaults.add(t); activeFaults.push(t);
    }
    for (const t of consumers) {
      const required = BUILDINGS[t.building].demand;
      if (available + 1e-9 >= required) { powered.add(t); available = Math.max(0, available - required); used += required; }
    }
    let discharge = Math.max(0, used - output), surplus = Math.max(0, output - used), charged = 0;
    const transfers = [];
    for (const t of banks) {
      if (discharge > 0) {
        const n = bankDraw(t, discharge);
        transfers.push({ tile: t, amount: -n }); discharge -= n;
      } else if (surplus > 0) {
        const n = Math.min(surplus, BATTERY_CAPACITY - t.charge, BATTERY_RATE * t.hp / 100);
        transfers.push({ tile: t, amount: n }); surplus -= n; charged += n;
      }
    }
    // Batteries have already made their transfers. Offer only generation
    // that the circuit would otherwise curtail, in normal priority order.
    const heaters = [];
    let extra = 0;
    for (const tile of consumers) {
      if (surplus <= 0) break;
      if (!powered.has(tile) || !tile.machine?.surplusHeat) continue;
      const kw = Math.min(surplus,surplusHeatRequest(s,site,tile));
      if (kw > 0) {
        heaters.push({tile,kw});
        extra += kw;
        surplus -= kw;
      }
    }
    // An independent heating element can charge on standby. Its current
    // follows the same fuses and breakers, after all direct ice heaters.
    if (surplus > 0) for (const tile of tiles.filter(t => t.machine?.heatStorage).sort(byPriority)) {
      const kw = Math.min(surplus,heatStorageRequest(s,site,tile));
      if (kw > 0) {
        heaters.push({tile,kw,storage:true});
        extra += kw;
        surplus -= kw;
        if (!surplus) break;
      }
    }
    networks.push({ id, tiles, cells: network.cells, sources, activeFaults, transfers, output,
      demand:demand + extra, used:used + extra, storedSupply, curtailed:surplus, charging:charged, heaters });
  }
  planClimateBoosts(site,networks,powered);
  const plan = { topology, networks, powered, suppliedFaults, reactorReserves, standby };
  return { ...plan, routing: routePower(plan) };
}

function contactConditions(s,site,t,plan) {
  const terminals = breakerTerminals(t), branch = branchForBreaker(site, t, plan.topology);
  const byPosition = (a, b) => a.y - b.y || a.x - b.x;
  const faultEntities = branch.tiles.filter(tile => plan.suppliedFaults.has(tile)).sort(byPosition).map(tile => tileEntityId(site.id, tile.x, tile.y, positionOf(tile).z));
  const available = new Set();
  for (const network of plan.networks) for (const [tile, output] of network.sources) if (output > 0) available.add(tile);
  const sourceEntities = branch.sources.filter(tile => tile.hp > 0 && (tile.building === 'battery' ? tile.charge > 0 : available.has(tile))).sort(byPosition).map(tile => tileEntityId(site.id, tile.x, tile.y, positionOf(tile).z));
  const connected = protectionClosed(t), bypassed = branch.bypassed;
  const routed = plan.routing.contacts.get(powerTileKey(t)) || { signed: 0, throughput: 0 };
  return { terminals, branch, faultEntities, sourceEntities, connected, bypassed, routed };
}

// Sources here mean available local supply, not a measurement of branch current.
// The optional plan is internal reuse; public callers can omit it for a fresh,
// read-only prediction with the current topology and physical inventories.
export function breakerConditions(s, site, t, plan = previewPower(s, site)) {
  if (t.building !== 'breaker') return null;
  const { terminals, faultEntities, sourceEntities, connected, bypassed, routed } = contactConditions(s,site,t,plan), protection=t.protection;
  const rating = protection.overload?.rating ?? 8, effectiveRating = rating * t.hp / 100;
  const overloadTicks = protection.overload?.ticks || 0;
  const overloaded = connected && overloadMode(protection.mode) && routed.throughput > effectiveRating + 1e-9;
  const overloadWouldTrip = overloaded && overloadTicks + 1 >= BREAKER_OVERLOAD_TICKS;
  const wetFaultWouldTrip = connected && wetFaultMode(protection.mode) && !bypassed && faultEntities.length > 0;
  const wouldTrip = wetFaultWouldTrip || overloadWouldTrip;
  // Preserve legacy status text; new modes show their actual delayed protection.
  const blocked = t.hp <= 0 ? 'damaged' : protection.tripped ? 'tripped' : !protection.enabled ? 'open' :
    wetFaultWouldTrip ? 'wet_fault' : overloaded ? 'overload' : bypassed ? 'bypassed' : protection.mode === 'manual' ? 'manual' : 'clear';
  let status = { damaged: 'Needs repair', tripped: `Tripped: ${protection.cause === 'overload' ? 'branch overload' : 'wet fault in branch'}`,
    open: 'Open', bypassed: 'Bypass route: branch cannot be isolated', manual: 'Closed: manual isolation',
    wet_fault: 'Wet fault detected: trip on next tick', overload: `Overload: ${overloadTicks}/${BREAKER_OVERLOAD_TICKS} ticks${overloadWouldTrip ? '; trip on next tick' : ''}`,
    clear: 'Closed: wet-fault protection armed' }[blocked];
  if (blocked === 'clear' && overloadMode(protection.mode)) status = protection.mode === 'overload' ? 'Closed: overload protection armed' : 'Closed: wet-fault and overload protection armed';
  return { inputCircuit: plan.topology.membership.get(terminals.input) ?? null, outputCircuit: plan.topology.membership.get(terminals.output) ?? null,
    connected, bypassed, faultEntities, sourceEntities, wouldTrip, wetFaultWouldTrip, blocked, status,
    rating, effectiveRating, plannedThroughput: routed.throughput, signedThroughput: routed.signed,
    lastDeliveredThroughput: protection.overload?.lastThroughput ?? 0, lastDeliveredTick: protection.overload?.lastTick ?? null,
    overloadTicks, overloadDelay: BREAKER_OVERLOAD_TICKS, overloaded, overloadWouldTrip };

}

export function fuseConditions(s,site,t,plan=previewPower(s,site)) {
  if(t.building!=='fuseBox')return null;
  const p=t.protection,{terminals,faultEntities,sourceEntities,connected,bypassed,routed}=contactConditions(s,site,t,plan);
  const effectiveRating=p.rating*t.hp/100,overloaded=connected&&routed.throughput>effectiveRating+1e-9;
  const blocked=t.hp<=0?'damaged':p.blown?'blown':!p.enabled?'open':overloaded?'overload':bypassed?'bypassed':'clear';
  const status={damaged:'Needs repair',blown:'Blown fuse: replacement required',open:'Open',overload:'Overload: fuse will blow on next tick',bypassed:'Bypass route: branch cannot be isolated',clear:'Closed: fuse protection armed'}[blocked];
  return {inputCircuit:plan.topology.membership.get(terminals.input)??null,outputCircuit:plan.topology.membership.get(terminals.output)??null,
    connected,bypassed,faultEntities,sourceEntities,rating:p.rating,effectiveRating,
    plannedThroughput:routed.throughput,signedThroughput:routed.signed,lastDeliveredThroughput:p.lastThroughput,lastDeliveredTick:p.lastTick,
    blown:p.blown,overloaded,wouldBlow:overloaded,wouldTrip:overloaded,blocked,status};
}
export function protectionConditions(s,site,t,plan=previewPower(s,site)) {
  return t.building==='fuseBox'?fuseConditions(s,site,t,plan):breakerConditions(s,site,t,plan);
}

function protectedPlan(s, site, advance) {
  let plan = previewPower(s, site);
  if (!advance) return plan;
  const devices = site.tiles.filter(isProtectionDevice);
  const before = new Map(devices.map(t => [t, t.protection.overload?.ticks || 0]));
  // Each pass opens at least one contact. Every preview reuses the same counters;
  // discarded plans never spend fuel/charge or apply fault heat and cable damage.
  for (let pass = 0; pass < devices.length; pass++) {
    const due = [];
    for (const t of devices) {
      if (!protectionClosed(t)) continue;
      const conditions = protectionConditions(s, site, t, plan);
      if(t.building==='fuseBox') {
        if(conditions.wouldBlow)due.push({tile:t,details:{attemptedThroughput:conditions.plannedThroughput,effectiveRating:conditions.effectiveRating}});
        continue;
      }
      if (conditions.wetFaultWouldTrip) due.push({ tile: t, faults: conditions.faultEntities });
      else if (conditions.overloaded && before.get(t) + 1 >= BREAKER_OVERLOAD_TICKS)
        due.push({ tile: t, faults: [], details: { cause: 'overload', attemptedThroughput: conditions.plannedThroughput, effectiveRating: conditions.effectiveRating } });
    }
    if (!due.length) break;
    for (const { tile, faults, details } of due) {
      if(tile.building==='fuseBox')blowFuse(s,site,tile,details);else tripBreaker(s,site,tile,faults,details);
    }
    plan = previewPower(s, site);
  }
  for (const t of devices) {
    const p = t.protection, flow = plan.routing.contacts.get(powerTileKey(t))?.throughput || 0;
    if(t.building==='fuseBox'){p.lastThroughput=flow;p.lastTick=s.tick;continue;}
    const metadata=p.overload;
    if (!metadata) continue;
    const connected = breakerContactClosed(t), overloaded = connected && overloadMode(p.mode) && flow > metadata.rating * t.hp / 100 + 1e-9;
    const ticks = overloaded ? before.get(t) + 1 : 0;
    p.overload = { ...metadata, ticks, lastThroughput: flow, lastTick: s.tick };
    if (ticks !== before.get(t) && !p.tripped) emitEvent(s, 'power.breaker.overload.changed', {
      entity: tileEntityId(site.id, t.x, t.y, positionOf(t).z), previousTicks: before.get(t), ticks,
      throughput: flow, effectiveRating: metadata.rating * t.hp / 100, delay: BREAKER_OVERLOAD_TICKS,
      reason: !connected ? 'open' : overloaded ? 'overload' : 'within_rating',
    });
  }
  return plan;
}

// Paid by the final routed circuit only. This is separate from the operator's
// single-use grant. It never takes ingredients, performs labor or releases water.
function applySurplusHeat(s,site,t,allocated) {
  const batch = t.machine.batch, heatBefore = packagedIceHeat(batch);
  const targetHeat = batch.ice * MELTING_KELVIN;
  const heatAfter = Math.min(targetHeat,heatBefore + allocated * SURPLUS_HEAT_RULES.heatFraction);
  const heatAdded = heatAfter - heatBefore, wasteHeat = allocated - heatAdded;
  batch._iceHeat = heatAfter;
  const heatRecipient = rejectHeat(site,t,wasteHeat);
  emitEvent(s,'production.surplus_heat.applied',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),
    circuit:t.circuit,allocated,heatAdded,heatBefore,heatAfter,targetHeat,wasteHeat,
    heatRecipient});
  markIceReady(s,site,t,'surplus');
}

function rejectHeat(site,t,wasteHeat) {
  const room = roomAt(site,t.x,t.y,positionOf(t).z);
  if (room) {
    room.heat += wasteHeat;
    site.thermal.equipment += wasteHeat;
    refreshAtmosphere(site);
  }
  return room ? roomEntityId(site.id,room) : 'space:'+site.id;
}

function chargeHeatStore(s,site,t,allocated) {
  const {capacityKJ,heatFraction} = HEAT_STORAGE_RULES;
  const before = t.machine.iceStoredHeat ?? 0;
  const after = Math.min(capacityKJ,before + allocated * heatFraction);
  const heatAdded = after - before, wasteHeat = allocated - heatAdded;
  t.machine.iceStoredHeat = after;
  const heatRecipient = rejectHeat(site,t,wasteHeat);
  emitEvent(s,'production.heat_storage.charged',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),
    circuit:t.circuit,allocated,before,after,heatAdded,wasteHeat,heatRecipient});
}

// No electrical work grant. Heat can move into an actual cold batch on a
// disconnected machine. A melted batch still needs its normal finish step.
function warmBatch(s,site,t) {
  const amount = storedHeatRelease(s,site,t);
  if (!amount) return;
  const {batch,iceStoredHeat:before} = t.machine;
  const heatBefore = packagedIceHeat(batch);
  const heatAfter = Math.min(batch.ice * MELTING_KELVIN,heatBefore + amount);
  const after = before - amount;
  if (after > 0) t.machine.iceStoredHeat = after;
  else delete t.machine.iceStoredHeat;
  batch._iceHeat = heatAfter;
  emitEvent(s,'production.heat_storage.released',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),
    before,after,heatBefore,heatAfter,heatAdded:amount});
  markIceReady(s,site,t,'storage');
}

// Supplemental heat has already been delivered. Spend the ordinary grant at
// most once and only on prepared ice. Thermal processing accounts for the
// usual equipment loss, so only excess from the final stroke is returned here.
function heatPreparedIce(s,site,t) {
  if (autoHeatStatus(s,site,t)?.phase !== 'heating') return;
  const allocated = claimPowerWork(s,site,t);
  if (!allocated) return;
  const batch = t.machine.batch, heatBefore = packagedIceHeat(batch);
  const targetHeat = batch.ice * MELTING_KELVIN, budget = allocated * SURPLUS_HEAT_RULES.heatFraction;
  const heatAfter = Math.min(targetHeat,heatBefore + budget);
  const excess = Math.max(0,budget - (targetHeat - heatBefore));
  batch._iceHeat = heatAfter;
  const heatRecipient = excess ? rejectHeat(site,t,excess) : null;
  emitEvent(s,'production.auto_heat.applied',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),
    circuit:t.circuit,allocated,heatBefore,heatAfter,heatAdded:heatAfter-heatBefore,targetHeat,excess,heatRecipient});
  markIceReady(s,site,t,'automatic');
}

export function dismantleHeatStore(s,site,t) {
  const heat = t.machine?.iceStoredHeat;
  if (!heat) return;
  delete t.machine.iceStoredHeat;
  const heatRecipient = rejectHeat(site,t,heat);
  emitEvent(s,'production.heat_storage.removed',{entity:tileEntityId(site.id,t.x,t.y,positionOf(t).z),
    heat,heatRecipient});
}

function calculate(s, site, advance, recordEvents=true) {
  if (advance) closePowerWork(s, site);
  const previouslyHeld = new Set(site.tiles.filter(t => t.powerStatus === STANDBY));
  const previousSolar=new Map(site.tiles.filter(t=>t.building==='solar').map(t=>[t,t.powerStatus??null]));
  for (const t of site.tiles) { initializeElectrical(t); t.powered = false; t.circuit = null; t.powerStatus = null; t.wetShort = false; }
  if (advance) for (const t of site.tiles) if (t.building === 'reactor') tripReactor(s, site, t);
  const plan = protectedPlan(s, site, advance), networks = [], operating = new Set();
  if (advance) commitReactorReserves(s, site, plan.reactorReserves);
  for (const network of plan.networks) {
    const { tiles, id, sources, output, demand, used, storedSupply, curtailed, charging } = network;
    if (advance) {
      for (const t of network.activeFaults) shortCable(s, site, t);
      for (const { tile, amount } of network.transfers) {
        const beforeKJ = tile.charge;
        tile.charge += amount;
        if (amount) operating.add(tile);
        if (tile.charge !== beforeKJ) emitEvent(s, 'power.battery.transferred', {
          entity:tileEntityId(site.id, tile.x, tile.y, positionOf(tile).z),
          site:`site:${site.id}`, circuit:id, direction:amount > 0 ? 'charge' : 'discharge',
          beforeKJ, afterKJ:tile.charge, amountKJ:Math.abs(tile.charge - beforeKJ),
        });
      }
      for (const [t, n] of sources) if (t.building === 'reactor') generateReactor(s, site, t, n);
      site.energy.generated += output; site.energy.consumed += used; site.energy.curtailed += curtailed;
    }
    const battery = tiles.reduce((n, t) => n + (t.building === 'battery' ? t.charge : 0), 0);
    const capacity = tiles.filter(t => t.building === 'battery').length * BATTERY_CAPACITY;
    for (const t of tiles) {
      t.powered = plan.powered.has(t); t.wetShort = plan.suppliedFaults.has(t);
      if (t.powered || sources.get(t) > 0) operating.add(t);
      t.circuit = id;
      if ((advance || t.reactorReserve) && t.building === 'reactor') t.machine.status = reactorBlock(site, t, plan.reactorReserves.get(t)) || 'Generating';
      if (!electrical(t)) { if (faultWet(s,t)) t.powerStatus = t.wetShort ? 'Wet cable short' : 'Wet cable — no fault power'; continue; }
      t.powerStatus = t.building === 'reactor' ? (sources.get(t) > 0 ? 'Generating' : reactorBlock(site, t, plan.reactorReserves.get(t))) : t.hp <= 0 ? 'Needs repair' : (t.machine?.enabled === false || t.climate?.enabled === false || t.gasDevice?.enabled === false || t.waterDevice?.enabled === false) ? 'Paused by player' :
        t.machine?.daylightOnly && !isDay(s, site) ? 'Waiting for local sunrise' :
        productionPowerHeld(t) ? 'Holding battery reserve' : plan.standby.has(t) ? STANDBY : t.powered ? 'Powered' : BUILDINGS[t.building]?.demand ? (output + storedSupply > 0 ? 'Insufficient circuit supply' : 'No source on this circuit') :
        t.building === 'battery' ? `${t.charge > 0 ? 'Stored energy available' : 'Empty bank'}` : isDay(s,site) ? 'Generating' : 'No sunlight';
      if (recordEvents && previouslyHeld.has(t) !== plan.standby.has(t)) {
        const holding = plan.standby.has(t);
        emitEvent(s, holding ? 'production.standby.entered' : 'production.standby.exited', {
          entity: tileEntityId(site.id,t.x,t.y,positionOf(t).z), holding,
          reason: plan.standby.get(t)?.reason ?? null, ratedKW: BUILDINGS[t.building].demand, powered: t.powered,
        });
      }
    }
    const circuit = { id, cells:network.cells, output, demand, used, battery, capacity, curtailed, charging };
    if (network.heaters.length) {
      for (const {tile,kw,storage,climate} of network.heaters) {
        const loads = climate ? (circuit.climateBoosts ??= []) :
          storage ? (circuit.heatStores ??= []) : (circuit.iceHeaters ??= []);
        loads.push({entity:tileEntityId(site.id,tile.x,tile.y,positionOf(tile).z),kw});
        if (!advance) continue;
        if (climate) applyClimateBoost(s,site,tile,kw);
        else if (storage) {
          chargeHeatStore(s,site,tile,kw);
          operating.add(tile);
        } else applySurplusHeat(s,site,tile,kw);
      }
    }
    networks.push(circuit);
  }
  if (advance) for (const t of site.tiles) if (t.machine?.iceStoredHeat) warmBatch(s,site,t);
  for (const t of site.tiles) if (isProtectionDevice(t)) t.powerStatus = protectionConditions(s, site, t, plan).status;
  site.circuits = networks;
  site.power = { output: 0, demand: 0, used: 0, battery: 0, capacity: 0, curtailed: 0, networks: networks.length, brownouts: 0 };
  for (const circuit of networks) {
    for (const metric of ['output', 'demand', 'used', 'battery', 'capacity', 'curtailed']) site.power[metric] += circuit[metric];
    if (circuit.used < circuit.demand) site.power.brownouts++;
  }
  if(!(s.version<59))for(const [t,previous] of previousSolar){const status=solarStatus(s,site,t),p=status.blockedBy;t.powerStatus=status.status;if(recordEvents&&previous!==t.powerStatus)emitEvent(s,'power.solar.availability.changed',{entity:tileEntityId(site.id,t.x,t.y,t.z),previous,status:t.powerStatus,reason:status.reason,blockedBy:p?tileEntityId(site.id,p.x,p.y,p.z):null,availableOutput:status.output});}
  if (advance) {
    commitPowerWork(s, site, [...plan.powered].filter(t => BUILDINGS[t.building]?.demand > 0).map(t => [t, BUILDINGS[t.building].demand]));
    for (const t of plan.powered) if (t.machine?.autoHeat) heatPreparedIce(s,site,t);
  }
  return operating;
}
export function refreshPower(s, site, recordEvents=true) { calculate(s, site, false,recordEvents); }
// Orders, reserves and cargo claims can change readiness between ticks.
// Refresh only affected sites, without transferring energy or assigning work.
export function refreshStandbyPower(s) {
  for (const site of Object.values(s.sites)) {
    if (site.tiles.some(t => t.machine?.productionStandby || t.machine?.surplusHeat || t.machine?.heatStorage || t.climate?.heatBoost)) refreshPower(s, site);
  }
}
export function updatePower(s, site) { return calculate(s, site, true); }

// Commission only initial/legacy equipment. New construction needs player-installed routes.
export function seedPowerNetwork(site) {
  site.tiles.forEach(t => { t.cable = null; initializeElectrical(t); });
  const equipment = site.tiles.filter(t => electrical(t) && !isProtectionDevice(t));
  const decks = new Map();
  for (const device of equipment) {
    const z=positionOf(device).z;if(!decks.has(z))decks.set(z,new Set());
    const connected=decks.get(z);
    if (!connected.size) { device.cable = { hp: 100, enabled: true }; connected.add(key(device)); continue; }
    const queue = [device], previous = new Map([[key(device), null]]); let endpoint = null;
    for (let i = 0; i < queue.length; i++) {
      const t = queue[i];
      if (connected.has(key(t))) { endpoint = t; break; }
      for (const n of neighbors(site, t)) if (!isProtectionDevice(n) && !['void', 'rock'].includes(n.terrain) && !previous.has(key(n))) { previous.set(key(n), t); queue.push(n); }
    }
    if (!endpoint) { device.cable = { hp: 100, enabled: true }; continue; }
    let cursor = endpoint;
    while (cursor) { cursor.cable = { hp: 100, enabled: true }; connected.add(key(cursor)); cursor = previous.get(key(cursor)); }
  }
}
export function initializePower(s, site, charge = 0) {
  seedPowerNetwork(site);
  const banks = site.tiles.filter(t => t.building === 'battery');
  const perBank = banks.length ? Math.min(BATTERY_CAPACITY, charge / banks.length) : 0;
  banks.forEach(t => t.charge = perBank);
  site.energy = { initial: charge, generated: 0, consumed: 0, curtailed: 0, discarded: charge - perBank * banks.length, injected: 0 };
  refreshPower(s, site);
}
export function setCableEnabled(s, siteId, x, y, enabled,z=0) {
  const site = s.sites[siteId], t = site && at(site, x, y, z);
  if (!t?.cable || typeof enabled !== 'boolean') return { ok: false, message: 'Select an installed cable.' };
  if (!t.cable.hp) return { ok: false, message: 'Repair the damaged cable first.' };
  const previous = t.cable.enabled;
  t.cable.enabled = enabled;
  if (previous !== enabled) emitEvent(s, 'power.cable.changed', { entity: tileEntityId(siteId, x, y, z), previous, enabled });
  refreshPower(s, site); return { ok: true };
}
export function setPowerPriority(s, siteId, x, y, priority,z=0) {
  const site = s.sites[siteId], t = site && at(site, x, y, z);
  if (!BUILDINGS[t?.building]?.demand || ![1, 3, 5].includes(priority)) return { ok: false, message: 'Select a powered machine and a valid priority.' };
  t.powerPriority = priority; refreshPower(s, site); return { ok: true };
}
export function setProductionDaylight(s, siteId, x, y, enabled, z=0) {
  const site = s.sites[siteId], t = site && at(site, x, y, z);
  const current = t && productionDaylightStatus(s, site, t);
  if (!current || typeof enabled !== 'boolean')
    return { ok:false, code:'production_daylight', message:'Choose a powered, staffed workshop.' };
  if (current.enabled === enabled) return { ok:true };
  if (enabled) t.machine.daylightOnly = true;
  else delete t.machine.daylightOnly;
  emitEvent(s, 'production.daylight.configured', {
    entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, previous: current.enabled,
    enabled, daylight: current.daylight, holding: enabled && !current.daylight,
  });
  refreshPower(s, site);
  return { ok:true };
}
export function setProductionStandby(s, siteId, x, y, enabled, z=0) {
  const site = s.sites[siteId], t = site && at(site, x, y, z);
  const current = t && productionStandbyStatus(s, site, t);
  if (!current || typeof enabled !== 'boolean') return { ok:false, code:'production_standby', message:'Choose a powered, staffed workshop.' };
  if (current.enabled === enabled) return {ok:true};
  if (enabled) t.machine.productionStandby = true;
  else delete t.machine.productionStandby;
  emitEvent(s,'production.standby.configured',{entity:tileEntityId(siteId,x,y,z),previous:current.enabled,enabled});
  refreshPower(s,site);
  return {ok:true};
}
export function setHeatBoost(s,siteId,x,y,enabled,z=0) {
  const site=s.sites[siteId], t=site && tileAtPosition(site,{x,y,z});
  if (t?.building!=='climate' || !t.climate || typeof enabled!=='boolean')
    return {ok:false,code:'invalid_heat_boost',message:'Select a climate unit.'};
  const previous=t.climate.heatBoost===true;
  if (previous===enabled) return {ok:true};
  if (enabled) t.climate.heatBoost=true;
  else delete t.climate.heatBoost;
  emitEvent(s,'climate.heat_boost.changed',{entity:tileEntityId(siteId,x,y,z),previous,enabled});
  refreshPower(s,site);
  return {ok:true};
}
export function setSurplusHeat(s,siteId,x,y,enabled,z=0) {
  const site = s.sites[siteId], t = site && at(site,x,y,z);
  if (t?.building !== 'iceProcessor' || !t.machine || typeof enabled !== 'boolean')
    return {ok:false,code:'surplus_heat',message:'Select an installed ice processor.'};
  const previous = t.machine.surplusHeat === true;
  if (previous === enabled) return {ok:true};
  if (enabled) t.machine.surplusHeat = true;
  else delete t.machine.surplusHeat;
  emitEvent(s,'production.surplus_heat.configured',{entity:tileEntityId(siteId,x,y,z),previous,enabled});
  refreshPower(s,site);
  return {ok:true};
}
export function setHeatStorage(s,siteId,x,y,enabled,z=0) {
  const site = s.sites[siteId], t = site && at(site,x,y,z);
  if (t?.building !== 'iceProcessor' || !t.machine || typeof enabled !== 'boolean')
    return {ok:false,code:'heat_storage',message:'Select an installed ice processor.'};
  const previous = t.machine.heatStorage === true;
  if (previous === enabled) return {ok:true};
  if (enabled) t.machine.heatStorage = true;
  else delete t.machine.heatStorage;
  emitEvent(s,'production.heat_storage.configured',{entity:tileEntityId(siteId,x,y,z),
    previous,enabled,storedKJ:t.machine.iceStoredHeat ?? 0});
  refreshPower(s,site);
  return {ok:true};
}

export function validatePower(s, site) {
  const amount = n => Number.isFinite(n) && n >= 0;
  const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) <= 1e-6 + Math.abs(b) * 1e-10;
  const fields = ['initial', 'generated', 'consumed', 'curtailed', 'discarded', 'injected'];
  if (!site.energy || !fields.every(k => amount(site.energy[k])) || !Array.isArray(site.circuits)) throw new Error('Invalid electrical history.');
  for (const t of site.tiles) {
    if (t.building === 'cable') throw new Error('Cable must be an overlay.');
    if (t.cable !== null && (!t.cable || typeof t.cable.enabled !== 'boolean' || !amount(t.cable.hp) || t.cable.hp > 100 || ['void', 'rock'].includes(t.terrain))) throw new Error('Invalid power cable.');
    if (t.building === 'battery' ? !amount(t.charge) || t.charge > BATTERY_CAPACITY : t.charge !== undefined) throw new Error('Invalid battery charge.');
    if (BUILDINGS[t.building]?.demand && ![1, 3, 5].includes(t.powerPriority)) throw new Error('Invalid power priority.');
  }
  const expected = { ...site, tiles: site.tiles.map(t => ({ ...t, ...(t.protection ? { protection: { ...t.protection } } : {}) })) };
  // Shared order forecasts identify a workshop by its physical tile. Use
  // the same shadow tile throughout the validation preview.
  refreshPower({ ...s, sites: { ...s.sites, [site.id]: expected } }, expected, false);
  if (!Object.keys(expected.power).every(k => close(site.power[k], expected.power[k]))) throw new Error('Power totals do not match the connected circuits.');
  if (site.circuits.length !== expected.circuits.length) throw new Error('Invalid circuit count.');
  for (let i = 0; i < expected.circuits.length; i++) {
    const a = site.circuits[i], b = expected.circuits[i];
    if (a) for (const field of ['iceHeaters','heatStores','climateBoosts']) {
      const loads=a[field], planned=b[field];
      if (Object.hasOwn(a,field) !== Object.hasOwn(b,field) ||
          planned && (!Array.isArray(loads) || loads.length !== planned.length ||
            planned.some(({entity,kw},index) => {
              const item = loads[index];
              return !item || Object.keys(item).length !== 2 || item.entity !== entity || item.kw !== kw;
            }))) throw new Error(field === 'climateBoosts' ? 'Invalid climate boost allocation.' :
              field === 'iceHeaters' ? 'Invalid surplus heating allocation.' : 'Invalid heat storage allocation.');
    }
    if (!a || a.id !== b.id || !Array.isArray(a.cells) || a.cells.length !== b.cells.length || !a.cells.every((cell, index) => typeof cell === 'string' && cell === b.cells[index]) || !['output', 'demand', 'used', 'battery', 'capacity', 'curtailed', 'charging'].every(k => close(a[k], b[k]))) throw new Error('Invalid circuit state.');
  }
  for (let i = 0; i < site.tiles.length; i++) if (site.tiles[i].powered !== expected.tiles[i].powered || site.tiles[i].circuit !== expected.tiles[i].circuit || site.tiles[i].powerStatus !== expected.tiles[i].powerStatus || site.tiles[i].wetShort !== expected.tiles[i].wetShort) throw new Error('Invalid equipment power state.');
  const energy = site.energy;
  const stored = site.tiles.reduce((n, t) => n + (t.building === 'battery' ? t.charge : 0), 0);
  if (!close(stored + energy.consumed + energy.curtailed + energy.discarded, energy.initial + energy.generated + energy.injected)) throw new Error('Stored and spent energy do not balance.');
}
