// The planner and live biofilters use the same reach, bait owners and cadence.
import { distance } from './hex.js';
import { cellKey, horizontalNeighbors, positionOf, tileAt, tileEntityId } from './spatial.js';
import { pathToPosition, passablePosition } from './navigation.js';
import { reserve } from './inventory.js';
import { depotWithdrawalBudget } from './depot-reserves.js';
import { constructionPlanGroup } from './construction-plans.js';
import { emitEvent } from './telemetry.js';

export const TRAP_RULES = Object.freeze({ range: 6, bait: .25, cadence: 10 });
const near = (a, b) => a.z === b.z && distance([a.x,a.y], [b.x,b.y]) <= TRAP_RULES.range;
const live = (c, id) => c.site === id && c.species === 'tibble' && c.health > 0;
const supplies = (site, depot, trap) => near(depot, trap) &&
  pathToPosition(site, depot, [positionOf(trap)]) !== null;
const baitAt = (site, depots, trap) => depots.reduce((total, depot) => {
  const free = depotWithdrawalBudget(depot, 'stock', 'food');
  return free > 0 && supplies(site, depot, trap) ? total + free : total;
}, 0);
const tileId = (id, t) => tileEntityId(id, t.x, t.y, t.z);
const countInRange = (pests, t) => pests.filter(c => near(c,t)).length;

// Radius is geometric. Bait must also have a walkable path, which can be
// longer than six steps. Try the nearest clear hex at the fullest depot first.
function* candidates(site, depot) {
  const queue = [positionOf(depot)], seen = new Set([cellKey(depot)]);
  for (let index=0; index<queue.length; index++) {
    for (const pos of horizontalNeighbors(queue[index])) {
      const key = cellKey(pos);
      if (seen.has(key) || !near(depot,pos)) continue;
      seen.add(key);
      const t = tileAt(site,pos);
      if (!t) continue;
      queue.push(pos);
      if (!t.building && passablePosition(site,pos)) yield pos;
    }
  }
}

function offerTrap(s, site, depots, targets, pests) {
  const checked = new Set();
  for (const target of targets.sort((a,b) => b.stock.food - a.stock.food)) {
    for (const pos of candidates(site,target)) {
      const key = cellKey(pos);
      if (checked.has(key)) continue;
      checked.add(key);
      const placement = { ...pos, building:'trap' };
      const preview = constructionPlanGroup(s,site.id,[placement]);
      if (!preview.ok) {
        if (preview.code === 'construction_plan_limit') return null;
        continue;
      }
      const bait = baitAt(site,depots,pos);
      if (bait < TRAP_RULES.bait) continue;
      const inRange = countInRange(pests,pos), depot = tileId(site.id,target);
      return { ...pos, alloy:preview.cost.alloy, bait, inRange, depot,
        key:JSON.stringify([depot,key,preview.cost.alloy,bait,inRange]) };
    }
  }
  return null;
}

export function pestControl(s, siteId) {
  if (typeof siteId !== 'string' || !Object.hasOwn(s.sites,siteId)) return null;
  const site = s.sites[siteId], depots = [], installed = [];
  for (const t of site.tiles) {
    if (t.building === 'stockpile' && t.stock) depots.push(t);
    if (t.building === 'trap') installed.push(t);
  }
  const pests = s.creatures.filter(c => live(c,siteId));
  const here = p => p.site === siteId && p.building === 'trap';
  const pending = [...(s.constructionPlans?.plans || []).filter(here),
    ...s.jobs.filter(j => j.kind === 'build' && here(j))];
  if (!(depots.length || installed.length || pests.length || pending.length)) return null;
  const traps = installed.map(t => {
    const bait = baitAt(site,depots,t);
    return { ...positionOf(t), bait, inRange:countInRange(pests,t),
      status:t.hp <= 0 ? 'broken' : bait < TRAP_RULES.bait ? 'no_bait' : 'ready' };
  });
  // Coverage is a snapshot, not a reservation. Concurrent traps can see the
  // same bait. At capture time each withdrawal uses the remaining stock.
  const ready = traps.filter(t => t.status === 'ready'), targets = [];
  let coveredFood = 0, exposedFood = 0;
  for (const depot of depots) {
    if (!depot.stock.food) continue;
    if (ready.some(t => near(t,depot))) coveredFood += depot.stock.food;
    else {
      exposedFood += depot.stock.food;
      if (!pending.some(t => near(t,depot))) targets.push(depot);
    }
  }
  const result = (status,message,proposal=null) => ({ site:siteId, pests:pests.length,
    exposedFood, coveredFood, readyTraps:ready.length, pending:pending.length, traps,
    status, message, proposal });
  if (!depots.length) return result('no_depot','Build a cargo depot and supply food for bait.');
  if (exposedFood === 0 && coveredFood > 0) return result('covered','All stored food is within range of baited traps.');
  if (!targets.length && pending.length) return result('planned','Check pending trap plans and construction jobs.');
  const free = new Map();
  for (const t of depots) free.set(t.z,(free.get(t.z) || 0) + depotWithdrawalBudget(t,'stock','food'));
  const eligible = targets.filter(t => free.get(t.z) >= TRAP_RULES.bait);
  if (!eligible.length) return result('no_bait','Provide 0.25 accessible depot food above holds and reserves on the same deck.');
  const proposal = offerTrap(s,site,depots,eligible,pests);
  return proposal ? result('ready','Plan a biofilter near exposed food. Crew need materials and access.',proposal)
    : result('no_space','Check the plan limit and clear a site within six hexes of exposed food with a route to bait.');
}

export function planTrap(s, site, proposal) {
  const offered = pestControl(s,site)?.proposal;
  if (!offered || offered.key !== proposal) return { ok:false, code:'trap_changed', message:'Check the current trap placement and bait again.' };
  const result = constructionPlanGroup(s,site,[{...positionOf(offered),building:'trap'}],true);
  if (result.ok) emitEvent(s,'construction.trap.planned',{ entity:tileId(site,offered),
    site:'site:'+site, depot:offered.depot, created:[...result.created], cost:{...result.cost} });
  return result;
}

export function updateBiofilters(s, log) {
  if (s.tick % TRAP_RULES.cadence) return;
  for (const site of Object.values(s.sites)) for (const trap of site.tiles) {
    if (trap.building !== 'trap' || trap.hp <= 0) continue;
    const pest = s.creatures.find(c => live(c,site.id) && near(c,trap));
    if (!pest) continue;
    const food = TRAP_RULES.bait;
    const sources = reserve(s,{food},t => supplies(site,t,trap),site.id);
    if (!sources) continue;
    const target = tileId(site.id,trap);
    emitEvent(s,'pest.bait_spent',{entity:target,pest:pest.id,food,
      sources:sources.map(p => ({entity:tileId(site.id,p),food:p.items.food}))});
    s.creatures = s.creatures.filter(c => c.id !== pest.id);
    s.stats.trapped++;
    emitEvent(s,'pest.captured',{entity:pest.id,target,food});
    log(s,'Biofilter trap secured a tibble. Cargo infestation reduced.','good');
  }
}
