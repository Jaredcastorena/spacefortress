// Size a grid for a complete local day and night at its current fixed load.
// This intentionally ignores fuel, the current state of charge and future work.
import { BUILDINGS } from './data.js';
import { daylightStatus } from './daylight.js';
import { pathToPosition, passablePosition } from './navigation.js';
import { distance } from './hex.js';
import { positionOf, horizontalNeighbors, tileAt, cellKey } from './spatial.js';
import { solarExposure } from './solar.js';
import { settlementSite } from './region.js';
import { batteryCoverage, BATTERY_CAPACITY, BATTERY_RATE } from './power.js';
import { constructionPlanGroup } from './construction-plans.js';
import { emitEvent } from './telemetry.js';

const deficit = value => value <= 1e-9 ? 0 : Number(value.toFixed(9));
const utility = b => b === 'solar' || b === 'battery';
const placement = (tile, building) => ({ building, ...positionOf(tile),
  floor:building === 'battery' && tile.terrain !== 'floor' });

function sizeCircuit(site, circuit, members, demandKW, clock) {
  const { daylightTicks, period } = clock, nightTicks = period - daylightTicks;
  const requiredKJ = demandKW * nightTicks;
  let solarKW = 0, capacityKJ = 0;
  for (const tile of members) {
    if (tile.hp <= 0) continue;
    if (tile.building === 'solar' && solarExposure(site, tile).exposed)
      solarKW += BUILDINGS.solar.output * tile.hp / 100;
    if (tile.building === 'battery') {
      const rate = BATTERY_RATE * tile.hp / 100;
      capacityKJ += Math.min(BATTERY_CAPACITY, rate * daylightTicks, rate * nightTicks);
    }
  }
  const storageGapKJ = deficit(requiredKJ - capacityKJ);
  const harvestGapKJ = deficit(demandKW * period - solarKW * daylightTicks);
  return { circuit, demandKW, nightTicks, requiredKJ, capacityKJ, daylightTicks, solarKW,
    storageGapKJ, harvestGapKJ, banksNeeded:Math.ceil(storageGapKJ / BATTERY_CAPACITY),
    arraysNeeded:Math.ceil(harvestGapKJ / (BUILDINGS.solar.output * daylightTicks)) };
}

// Only extend directly connected, ordinary terminals. Avoid crossing open
// breaker boundaries, bridging circuits or overwriting other designations.
function adjacentSites(s, site, members) {
  const bordering = new Map();
  for (const t of members) {
    if (t.cable ? !t.cable.enabled || t.cable.hp <= 0 : t.hp <= 0) continue;
    for (const pos of horizontalNeighbors(positionOf(t))) {
      const tile = tileAt(site, pos);
      if (tile) bordering.set(cellKey(pos), tile);
    }
  }
  const work = [...(s.constructionPlans?.plans || []), ...s.jobs.filter(j => j.kind === 'build')];
  for (const plan of work) if (plan.site === site.id) {
    const key = cellKey(positionOf(plan));
    if ((utility(plan.building) || plan.building==='cable') && bordering.has(key)) return null;
  }
  for (const plan of work) if (plan.site === site.id) bordering.delete(cellKey(positionOf(plan)));
  const dock = site.tiles.find(t => t.building === 'dock');
  const rank = t => dock ? distance([dock.x,dock.y], [t.x,t.y]) : 0;
  return [...bordering.values()].filter(t => {
    if (!['deck','floor','ground'].includes(t.terrain) || t.building || t.cable || t.pipe || t.waterPipe ||
        t.drop || t.deposit || t.fire || t.liquid > 0 || t.flora || t.lichen > 0) return false;
    return horizontalNeighbors(positionOf(t)).every(p => {
      const neighbor = tileAt(site, p);
      return !neighbor?.protection && (!neighbor?.circuit || neighbor.circuit === members[0].circuit);
    });
  }).sort((a,b) => rank(a)-rank(b) || a.z-b.z || a.y-b.y || a.x-b.x);
}

// A packed cabin may have no empty neighbor at all. Grow a connected group
// from live terminals, committing a cable path only when it reaches a load
// site. A new panel or bank is itself a conductor for the next site.
function fullCycleOffer(s,site,members,sizing) {
  const { circuit, demandKW, solarKW, capacityKJ, nightTicks, daylightTicks, requiredKJ } = sizing;
  const dock = site.tiles.find(t => t.building==='dock' && t.hp>0 && !t.fire);
  if (!dock) return null;
  let banks = sizing.banksNeeded, arrays = sizing.arraysNeeded;
  const remaining = 256 - (s.constructionPlans?.plans.length || 0);
  if (remaining < banks + arrays) return null;

  const key = t => cellKey(positionOf(t));
  const neighbors = t => horizontalNeighbors(positionOf(t)).map(p=>tileAt(site,p)).filter(Boolean);
  const reserved = new Set(), electrical = new Set();
  for (const j of [...(s.constructionPlans?.plans || []), ...s.jobs]) {
    if (j.site!==site.id || j.kind && !['build','remove','removeCable','removePipe'].includes(j.kind)) continue;
    reserved.add(key(j));
    if (utility(j.building) || j.building==='cable' || j.building==='breaker' || j.building==='fuseBox' ||
        BUILDINGS[j.building]?.demand || BUILDINGS[j.building]?.output) electrical.add(key(j));
  }

  const roots = members.filter(t=>!t.protection && !reserved.has(key(t)) &&
    (t.cable ? t.cable.enabled && t.cable.hp>0 : t.hp>0));
  const seen = new Set(members.map(key)), placed = new Set(), placements = [];
  const rank = t=>distance([dock.x,dock.y],[t.x,t.y]);
  const byDock = (a,b)=>rank(a)-rank(b) || a.z-b.z || a.y-b.y || a.x-b.x;
  const from = positionOf(dock);
  const safeSide = t=>pathToPosition(site,from,horizontalNeighbors(positionOf(t)),
    (world,p)=>passablePosition(world,p) && !tileAt(world,p).airlockOwner)!==null;
  const fits = p=>constructionPlanGroup(s,site.id,[p]).ok;
  const extendsOnlyThisCircuit = t=>{
    if (!['ground','deck','floor'].includes(t.terrain) || t.cable || t.pipe || t.waterPipe ||
        t.wetShort || t.liquid>0 || t.fire || t.drop || t.flora || t.lichen || t.deposit ||
        t.verticalLink || t.airlockOwner || t.protection || reserved.has(key(t))) return false;
    if (t.building && (!['wall','door'].includes(t.building) || t.hp!==100)) return false;
    return neighbors(t).every(n=> !n.protection && !n.airlockOwner && !electrical.has(key(n)) &&
      (!n.circuit || n.circuit===circuit) && (!n.cable || n.cable.enabled && n.cable.hp>0));
  };
  const install = p=>{
    if (!placed.has(key(p))) {
      placements.push(p);
      placed.add(key(p));
    }
  };

  // Exhaust the connected equipment frontier before paying for another
  // cable. Every work site needs a reachable neighboring hex.
  const frontier=roots.sort(byDock).map(tile=>({tile,via:[]}));
  const relays=[];
  let i=0, j=0;
  while ((i<frontier.length || j<relays.length) && (banks || arrays)) {
    const {tile,via}=i<frontier.length ? frontier[i++] : relays[j++];
    for (const next of neighbors(tile).sort(byDock)) {
      const k=key(next);
      if (seen.has(k)) continue;
      seen.add(k);
      if (!extendsOnlyThisCircuit(next) || !safeSide(next)) continue;
      const panel=placement(next,'solar'), bank=placement(next,'battery');
      const solar=arrays && !next.building && solarExposure(site,next).exposed && fits(panel);
      // Keep new battery slabs from joining the outside tank's room.
      const battery=!solar && banks && !next.building && !neighbors(next).some(n=>n.building==='gasTank') && fits(bank);
      if (solar || battery) {
        via.forEach(install);
        install(solar ? panel : bank);
        if (solar) arrays--; else banks--;
        if (!banks && !arrays) break;
        frontier.push({tile:next,via:[]});
      } else {
        const cable=placement(next,'cable');
        if (via.length + placements.length < remaining && fits(cable)) relays.push({tile:next,via:[...via,cable]});
      }
    }
  }
  if (banks || arrays) return null;
  const group=constructionPlanGroup(s,site.id,placements);
  if (!group.ok) return null;
  const cost=group.cost;
  const surplus=solarKW+sizing.arraysNeeded*BUILDINGS.solar.output-demandKW;
  const chargeTicks=surplus>0 ? Math.ceil(requiredKJ/surplus) : null;
  const cells=placements.map(p=>[p.x,p.y,p.z,p.building,!!p.floor]);
  const token=JSON.stringify(['cycle',site.id,circuit,demandKW,solarKW,capacityKJ,nightTicks,daylightTicks,cells,cost]);
  if (JSON.stringify({site:site.id,circuit,proposal:token}).length>8192) return null;
  return {key:token,cost,placements,fullCycle:true,chargeTicks};
}

function offer(s, site, members, sizing) {
  const { circuit, banksNeeded, arraysNeeded } = sizing;
  const report = (status, message, proposal = null) => ({ ...sizing, status, message, proposal });
  if (!banksNeeded && !arraysNeeded)
    return report('covered', 'Rated solar and storage meet the full cycle budget. Check actual charge and night coverage.');
  const nearby = adjacentSites(s, site, members);
  if (!nearby) return report('pending', 'Nearby power work is already planned or underway.');
  const fits = (t, kind) => constructionPlanGroup(s, site.id, [placement(t, kind)]).ok;
  const panels = arraysNeeded ? nearby.filter(t => solarExposure(site,t).exposed && fits(t,'solar')) : [];
  const banks = banksNeeded ? nearby.filter(t => fits(t,'battery')) : [];
  // Prefer an existing floor, keeping a sunlit tile free for the array.
  banks.sort((a,b) => Number(b.terrain === 'floor') - Number(a.terrain === 'floor'));
  const bank = banks.find(t => panels.length !== 1 || t !== panels[0]);
  const panel = panels.find(t => t !== bank);
  if ((banksNeeded && !bank) || (arraysNeeded && !panel))
    return report('blocked', 'No clear connected site for this group. Check adjacent hexes, sunlight and the construction queue.');
  const placements = [];
  if (bank) placements.push(placement(bank,'battery'));
  if (panel) placements.push(placement(panel,'solar'));
  const group = constructionPlanGroup(s,site.id,placements);
  if (!group.ok) return report('blocked', group.message);
  // Ignore ordinary time and charge drift, but bind the offer to the exact
  // equipment, location, foundation, price and sizing visible to the player.
  const key = JSON.stringify([site.id, circuit, sizing.demandKW, sizing.solarKW, sizing.capacityKJ,
    sizing.nightTicks, sizing.daylightTicks, placements, group.cost]);
  return report('ready','Recheck the circuit after construction.',
    { key, cost:group.cost, placements });
}

export function nightPowerPlans(s, siteId, clock, coverage) {
  const site = s.sites?.[siteId];
  if (siteId === 'surface' || !site?.circuits?.length || !settlementSite(site)) return [];
  clock ??= daylightStatus(s,site);
  if (!clock) return [];
  coverage ??= batteryCoverage(s,site,clock);
  const loads = new Map(coverage.filter(c => c.demandKW > 0).map(c => [c.circuit, []]));
  if (!loads.size) return [];
  for (const t of site.tiles) loads.get(t.circuit)?.push(t);
  const reports = [];
  for (const { circuit, demandKW } of coverage) {
    const members = loads.get(circuit);
    if (!members?.length) continue;
    const sizing = sizeCircuit(site, circuit, members, demandKW, clock);
    const report = offer(s, site, members, sizing);
    if (report.status==='blocked' || report.status==='ready' && (sizing.banksNeeded>1 || sizing.arraysNeeded>1)) {
      const extension = fullCycleOffer(s, site, members, sizing);
      if (extension) {
        if (report.proposal) report.expansion=extension;
        else Object.assign(report,{status:'ready',proposal:extension,message:'Extend the circuit to reachable deck space.'});
      }
    }
    reports.push(report);
  }
  return reports;
}

export function planNightPower(s, site, circuit, proposal) {
  const forecast = nightPowerPlans(s,site).find(p => p.circuit === circuit);
  const selected = [forecast?.proposal,forecast?.expansion].find(offer=>offer && offer.key===proposal);
  if (!selected)
    return { ok:false, code:'night_power_changed', message:'The power plan changed. Check the current circuit and placements.' };
  const { placements } = selected;
  const result = constructionPlanGroup(s,site,placements,true);
  if (!result.ok) return result;
  emitEvent(s,'construction.power.planned',{ entity:`site:${site}`, circuit,
    demandKW:forecast.demandKW, nightTicks:forecast.nightTicks, requiredKJ:forecast.requiredKJ,
    ...(selected.fullCycle ? {fullCycle:true,chargeTicks:selected.chargeTicks} : {}),
    placements, created:[...result.created], cost:{...result.cost} });
  return result;
}
