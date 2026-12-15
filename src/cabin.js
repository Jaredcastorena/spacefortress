// A five-hex room is a physical pattern. The second stage is recovered from
// real walls, floors, orders and jobs, including after saving or cancelling.
import { BUILDINGS } from './data.js';
import { neighbors, distance } from './hex.js';
import { positionOf, tileAt, cellKey, horizontalNeighbors } from './spatial.js';
import { passablePosition, pathToPosition } from './navigation.js';
import { constructionPlanGroup } from './construction-plans.js';
import { settlementSite } from './region.js';
import { solarExposure } from './solar.js';
import { gasEquipment } from './gas-networks.js';
import { emitEvent, tileEntityId } from './telemetry.js';

const pos = ([x,y]) => ({x,y,z:0});
const xy = p => [p.x,p.y];
const key = p => cellKey(positionOf(p));
const unique = points => [...new Map(points.map(p=>[key(p),p])).values()];
const plan = (p,building) => ({...positionOf(p),building});
const near = t => neighbors(t.x,t.y).map(pos);
const interior = ['climate','scrubber','bunk','bunk','gasVent'];
const electrical = b => BUILDINGS[b]?.demand || BUILDINGS[b]?.output || ['battery','cable','breaker','fuseBox'].includes(b);
const gas = b => b==='gasPipe' || gasEquipment({building:b});

// The four occupied neighbors rotate around the climate unit. Two adjacent
// arrays feed the cable on the door, which touches the three inside loads.
function footprint(center,d) {
  const ring = near(center), door = ring[d], outside = near(door);
  const cells = [positionOf(center),...[1,2,3,4].map(i=>ring[(d+i)%6])];
  const inner = new Set([...cells,door].map(key));
  const walls = unique(cells.flatMap(near)).filter(p=>!inner.has(key(p)));
  const solar = [outside[d],outside[(d+5)%6]];
  return {cells,door,solar,walls};
}

function context(s,site,dock) {
  const work = new Map();
  for (const job of [...(s.constructionPlans?.plans || []), ...s.jobs]) {
    if (job.site!==site.id || job.kind && !['build','remove','removePipe','removeCable'].includes(job.kind)) continue;
    const k=key(job);
    if (!work.has(k)) work.set(k,[]);
    work.get(k).push(job.kind && job.kind!=='build' ? 'remove' : job.building);
  }
  const at = p=>tileAt(site,p);
  const queued = p=>work.get(key(p)) || [];
  const has = (p,b)=>at(p)?.building===b || queued(p).includes(b);
  return {s,site,dock,at,queued,has};
}
const clean = t => !!t && ['ground','deck','floor'].includes(t.terrain) && !t.fire && !t.drop &&
  !t.deposit && !t.lichen && !t.flora && !t.verticalLink && !t.airlockOwner && !t.waterPipe &&
  !t.wetShort && !(t.liquid>0) && !t.protection;
const empty = t => clean(t) && !t.building && !t.cable && !t.pipe && t.terrain!=='floor';
const wall = t => t?.building==='wall' && t.hp===100;
const blocked = (stage,message,anchor=null)=>({status:'blocked',stage,message,anchor,proposal:null});
const pending = (stage,anchor)=>({status:'pending',stage,anchor,proposal:null,message:stage==='shell'
  ? 'Finish the hull, door, floors and both solar arrays before fitting out the cabin.'
  : 'Finish the cabin equipment and utility orders. Check deliveries and paused plans.'});

function quote(ctx,layout,stage,placements,steps,line) {
  const {site,s}=ctx, anchor=layout.cells[0];
  const group=constructionPlanGroup(s,site.id,placements);
  if (!group.ok) return blocked(stage,group.message,anchor);
  const cost=group.cost;
  const token=JSON.stringify([site.id,stage,anchor,layout.door,line,placements,cost]);
  return {stage,status:'ready',anchor,proposal:{key:token,placements,cost,steps},message:stage==='shell'
    ? 'Build the enclosure and solar arrays first. Return here to plan the equipment.'
    : 'Fit the cabin, then supply the outside tank and check the room before assigning beds.'};
}

// Project just the new wall obstruction. No preview can open a door, move a
// worker, mutate a tile or charge the colony for future construction.
function route(ctx,layout) {
  const {site,dock}=ctx, walls=new Set(layout.walls.map(key));
  const canEnter=(site,p)=>!walls.has(key(p)) && passablePosition(site,p);
  const entry=pathToPosition(site,dock,[layout.door],canEnter);
  if (!entry) return null;
  const exterior=(site,p)=>canEnter(site,p) && key(p)!==key(layout.door) && tileAt(site,p).building!=='door';
  return {steps:entry.length,exterior};
}

function isolated(ctx,points,conflict) {
  const own=new Set(points.map(key));
  return points.every(p=>near(p).every(n=>{
    if (own.has(key(n))) return true;
    const t=ctx.at(n);
    return !t || !(conflict(t) || ctx.queued(n).some(b=>conflict({building:b})));
  }));
}

function supplyLine(ctx,layout,access) {
  const {site,at,queued,has,dock}=ctx, {cells,walls,solar,door}=layout, vent=cells[4];
  const occupied=new Set([...cells,...walls,...solar,door].map(key));
  const ports=new Set(near(vent).map(key));
  const choices=[];
  for (const pipe of walls.filter(p=>ports.has(key(p)))) {
    for (const tank of near(pipe)) {
      if (occupied.has(key(tank))) continue;
      const t=at(tank);
      if (!clean(t) || t.pipe || t.cable || t.building && t.building!=='gasTank' ||
          queued(tank).some(b=>b!=='floor' && b!=='gasTank')) continue;
      if (near(tank).some(n=>{
        const a=at(n);
        return a && (a.terrain==='floor' && !['wall','door'].includes(a.building) || queued(n).includes('floor'));
      })) continue;
      // Never complete an unknown gas link. Either plan three fresh
      // ports or recognize a complete route (including unfinished orders).
      const pipePresent=!!at(pipe).pipe || queued(pipe).includes('gasPipe');
      if (has(vent,'gasVent')!==pipePresent || has(tank,'gasTank')!==pipePresent) continue;
      if (!isolated(ctx,[vent,pipe,tank],t=>t.pipe || gas(t.building))) continue;
      const path=pathToPosition(site,dock,[tank],access.exterior);
      if (!path || !pathToPosition(site,dock,horizontalNeighbors(tank),access.exterior)) continue;
      choices.push({pipe,tank,steps:path.length});
    }
  }
  return choices.sort((a,b)=>a.steps-b.steps)[0];
}

function inspect(ctx,layout,known) {
  const {site,at,queued}=ctx;
  const {cells,walls,door,solar}=layout, anchor=cells[0];
  const shell=[...cells.map(p=>plan(p,'floor')),plan(door,'door'),
    ...walls.map(p=>plan(p,'wall')),...solar.map(p=>plan(p,'solar'))];
  const fail=message=>known ? blocked('shell',message,anchor) : null;
  if (shell.some(p=>!clean(at(p)) || at(p).building && at(p).hp!==100))
    return fail('Clear hazards and repair the cabin footprint.');
  if (solar.some(p=>!solarExposure(site,at(p)).exposed)) return fail('Clear the sky above both solar arrays.');
  const wired=at(door).cable && cells.every((p,i)=>at(p).building===interior[i]);
  if (!wired && !isolated(ctx,[...solar,door,cells[0],cells[1],cells[4]],t=>t.cable || t.protection || electrical(t.building)))
    return fail('Keep the cabin circuit separate from neighboring power equipment.');
  const missing=[];
  let waiting=false;
  for (const p of shell) {
    const t=at(p), b=p.building;
    if (queued(p).includes('remove')) return fail('Finish removal orders before planning the cabin.');
    if (b==='floor' ? t.terrain==='floor' : t.building===b) continue;
    if (queued(p).includes(b)) waiting=true;
    else if (empty(t) && !queued(p).length) missing.push(p);
    else return fail('Clear conflicting structures or work on the cabin footprint.');
  }
  if (waiting && !missing.length) return pending('shell',anchor);
  const access=route(ctx,layout);
  if (!access) return fail('Restore a walkable route from the dock to the cabin door.');
  const line=supplyLine(ctx,layout,access);
  if (!line) return known ? blocked(missing.length ? 'shell' : 'equipment',
    'Keep an exterior tank route from the dock clear of doors. Check for an incomplete or neighboring gas line.',anchor) : null;
  const {pipe,tank}=line;
  if (missing.length) return quote(ctx,layout,'shell',missing,access.steps,[pipe,tank]);
  const equipment=[...cells.map((p,i)=>plan(p,interior[i])),plan(door,'cable'),plan(pipe,'gasPipe'),
    {...plan(tank,'gasTank'),...(at(tank).terrain!=='floor'?{floor:true}:{})}];
  for (const p of equipment) {
    const t=at(p), b=p.building;
    if (queued(p).includes(b)) {waiting=true;continue;}
    if (b==='cable' ? t.cable : b==='gasPipe' ? t.pipe : t.building===b) continue;
    if (queued(p).length || b!=='gasPipe' && b!=='cable' && t.building)
      return blocked('equipment','Clear conflicting equipment or work before fitting out the cabin.',anchor);
    missing.push(p);
  }
  if (waiting) return pending('equipment',anchor);
  if (!missing.length) return {status:'installed',stage:'complete',anchor,proposal:null,
    message:'Equipment installed. Check power, valves, air, temperature and reserves before moving in.'};
  return quote(ctx,layout,'equipment',missing,access.steps,[pipe,tank]);
}

export function cabinPlan(s,siteId) {
  if (typeof siteId!=='string' || siteId==='surface' || !Object.hasOwn(s.sites,siteId)) return null;
  const site=s.sites[siteId];
  if (!settlementSite(site)) return null;
  const dock=site.tiles.find(t=>t.building==='dock' && t.hp>0 && !t.fire && !t.z);
  if (!dock) return blocked('shell','Restore a ground level dock for cabin deliveries.');
  const ctx=context(s,site,positionOf(dock));
  // Recognize a partially cancelled layout even if the door or an array was
  // cancelled. Recover it from the floor pattern before offering a new site.
  const area=site.tiles.filter(t=>!t.z && ['ground','deck','floor'].includes(t.terrain) && distance(xy(t),xy(dock))<=10);
  const flooring=p=>ctx.at(p)?.terrain==='floor'||ctx.queued(p).includes('floor');
  const centers=unique(area.filter(p=>ctx.has(p,'door')).flatMap(near).concat(area.filter(flooring)));
  for (const center of centers) {
    const ring=near(center);
    for (let d=0;d<6;d++) {
      const outside=near(ring[d]);
      const matches=Number(ctx.has(ring[d],'door')) + Number(ctx.has(outside[d],'solar')) +
        Number(ctx.has(outside[(d+5)%6],'solar'));
      if (matches<2) continue;
      const layout=footprint(center,d);
      if (layout.cells.filter(flooring).length>=4 && layout.walls.filter(p=>ctx.has(p,'wall')).length>=8)
        return inspect(ctx,layout,true);
    }
  }
  const candidates=area.filter(t=>empty(t) && !ctx.queued(t).length);
  const free=new Set(candidates.map(key));
  const usable=p=>free.has(key(p)) || wall(ctx.at(p)) && !ctx.queued(p).length;
  candidates.sort((a,b)=>distance(xy(a),xy(dock))-distance(xy(b),xy(dock)));
  for (const center of candidates) {
    const ring=near(center);
    if (!ring.every(usable)) continue;
    for (let d=0;d<6;d++) {
      if (!free.has(key(ring[d]))) continue;
      const layout=footprint(center,d);
      if (![...layout.cells,...layout.solar].every(p=>free.has(key(p))) || !layout.walls.every(usable)) continue;
      const result=inspect(ctx,layout,false);
      if (result) return result;
    }
  }
  return blocked('shell','Clear space for a five-hex cabin, hull, solar arrays and an outside tank near the dock.');
}

export function planCabin(s,site,proposal) {
  const {proposal:offer,anchor,stage}=cabinPlan(s,site) || {};
  if (!offer || offer.key!==proposal) return {ok:false,code:'cabin_changed',message:'Check the cabin footprint and current construction stage again.'};
  const result=constructionPlanGroup(s,site,offer.placements,true);
  if (!result.ok) return result;
  emitEvent(s,'construction.cabin.planned',{entity:tileEntityId(site,anchor.x,anchor.y,anchor.z),site:'site:'+site,
    stage,placements:offer.placements,created:[...result.created],cost:{...result.cost}});
  return result;
}
