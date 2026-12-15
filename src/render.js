import {waterPhase} from './water-thermal.js';
import { WORLD_BIOMES } from './world-generation.js';
import { herdMemberQuiet } from './maintenance.js';
import {regionViewNodes,visibleMissionRoute} from './region-view.js';
import {assayOre} from './mineral-laws.js';
import {materialId} from './materials.js';
import {siteDefinitions,siteDefinition,siteKind} from './region.js';
import {riserKind,utilityAt,utilityActive} from './utility-links.js';
import { stairOpen } from './vertical.js';
import { cellKey, positionOf } from './spatial.js';
import { isLivestock, livestockDef } from './livestock-data.js';
import { immobile } from './mobility.js';
import { at, inside, key, roomAt } from './simulation.js';
import { daylightStatus } from './daylight.js';
import { routeTime } from './expedition.js';
import { shuttleLocation, shuttlePresence } from './outposts.js';
import { electrical } from './power.js';
import { protectionClosed } from './power-protection.js';
import { buildPowerTopology, breakerContactClosed } from './power-topology.js';
import { waterNode, waterCapacity, waterPorts } from './plumbing.js';
import { gasNode, gasCapacity, gasPayload, pumpPorts } from './gas-networks.js';
import { DIRECTIONS, step, opposite, groundCenter, corners, edge, fromGround, tileAt } from './geometry.js';
import { SITES } from './data.js';
import { crewArt, creatureArt } from './sprites.js';
import { structureArt } from './structure-art.js';
import { backdropArt, planetArt, terrainArt, depositArt } from './terrain-art.js';
import { stamp, vectorSprite, structureBox } from './vector-art.js';
import { crewAnatomy } from './crew-physiology.js';

import { doorOpen } from './atmosphere.js';
import { airlockStatus, airlockId } from './airlock-access.js';
import { quantity } from './inventory.js';
import { floraBiomass, floraStage } from './flora.js';
import { carcassPosition } from './animal-carcasses.js';

// Visual tints only. Chemistry is derived independently of the renderer.
const floorTints = {
  composite:['#7f8dc52b','#b3c2df66'], sunwire:['#ffaf4936','#f2b26377'], frostglass:['#8af3f539','#bcf6ff77'],
};

// Each cache key describes a visual state, never a tile, tick or entity.
const crewSprite = (color, anatomy, working = false) =>
  vectorSprite(`crew:${color}:${anatomy}:${working}`, '0 0 38 52', () => crewArt(color, anatomy, working));

function drawLife(ctx, kind, x, y, opts = {}, scale = 1) {
  const { stage, variant, dead, spoiled, quiet } = opts;
  const sprite = vectorSprite([kind,stage,variant,dead,spoiled,quiet].join(':'), '-28 -44 56 58', () => creatureArt(kind,opts));
  stamp(ctx,sprite,x-28*scale,y-44*scale,56*scale,58*scale);
}
function drawModel(ctx,id,x,y,opts = {}) {
  const { powered, open, cutaway, material, active, variant } = opts;
  const image = vectorSprite(['model',id,powered,open,cutaway,material,active,variant].join(':'),structureBox,() => structureArt(id,opts));
  stamp(ctx,image,x-40,y-60,80,82);
}
function drawDeposit(ctx,kind,x,y,variant,grade,scale = 1) {
  const image = vectorSprite(`deposit:${kind}:${variant}:${grade}`,'-34 -39 68 58',() => depositArt(kind,variant,grade));
  stamp(ctx,image,x-34*scale,y-39*scale,68*scale,58*scale);
}
function drawGlobe(ctx,kind,color,variant,x,y,size) {
  const image = vectorSprite(`globe:${kind}:${color}:${variant}`,'-60 -60 120 120',() => planetArt(kind,color,variant),size>180?8:3);
  stamp(ctx,image,x-size/2,y-size/2,size,size);
}
function cargo(ctx,x,y,size,color) {
  const image = vectorSprite('case:'+color,'-13 -16 26 23',() =>
    `<g stroke="#1c253d" stroke-width="1.3" stroke-linejoin="round"><path d="M-11 -9L0 -14L11 -9V0L0 5L-11 0Z" fill="${color}"/>
      <path d="M-11 -9L0 -4L11 -9V0L0 5L-11 0Z" fill="#283658" fill-opacity=".36"/><path d="M0 -4V5M-6 -11L5 -6V2" fill="none"/></g>`);
  stamp(ctx,image,x-13*size,y-16*size,26*size,23*size);
}

export const HEX_RADIUS = 32;
const ROOT2 = Math.sqrt(2);
export const projectGround = (u,v) => [(u-v)*HEX_RADIUS/ROOT2,(u+v)*HEX_RADIUS/(2*ROOT2)];
export const projectTile = (x,y) => projectGround(...groundCenter(x,y));
export function unprojectTile(x,y) {
  return fromGround((x+2*y)/(ROOT2*HEX_RADIUS),(2*y-x)/(ROOT2*HEX_RADIUS));
}
export function hexDirectionVector(direction, fraction=1) {
  const [x,y]=projectTile(...step(0,0,direction));
  return [x*fraction,y*fraction];
}
const HEX_CORNERS = corners(0,0).map(([u,v])=>projectGround(u,v));
export function projectedBounds(size) {
  const points=[];
  for(const x of [0,size-1])for(const y of [0,size-1])points.push(...corners(x,y).map(([u,v])=>projectGround(u,v)));
  return {left:Math.min(...points.map(p=>p[0])),right:Math.max(...points.map(p=>p[0])),top:Math.min(...points.map(p=>p[1])),bottom:Math.max(...points.map(p=>p[1]))};
}
export function compareHexDepth(a,b) {
  return compareProjected(a,b,projectTile(a.x,a.y),projectTile(b.x,b.y));
}
function compareProjected(a,b,pa,pb) {
  return pa[1]-pb[1] || pa[0]-pb[0] || a.y-b.y || a.x-b.x;
}

// Frame-local lists retain source order when several occupants share a hex.
function groupAt(groups, position, item) {
  const cell = key(position.x,position.y);
  const list = groups.get(cell);
  if (list) list.push(item);
  else groups.set(cell,[item]);
}
const emptyList = [];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.zoom = 1; this.pan = { x: 0, y: 0 }; this.cutaway = true; this.powerOverlay = false; this.gasOverlay = false; this.waterOverlay = false; this.hover = null; this.selection = null;

    this.resizeObserver = new ResizeObserver(() => this.resize()); this.resizeObserver.observe(canvas); this.resize();
  }
  resize() { const r = this.canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2); this.w = r.width; this.h = r.height; this.dpr = dpr; this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr); }
  minimumZoom(site) {
    if(!site)return .35;
    const b=projectedBounds(site.size);
    return Math.max(.04,Math.min(.35,Math.max(80,this.w-80)/(b.right-b.left+128),Math.max(80,this.h-240)/(b.bottom-b.top+128)));
  }
  center(site=null,focus=null) {
    this.pan = { x: 0, y: 0 };
    this.zoom = Math.min(1.7, Math.max(.75, Math.min(this.w / 815, (this.h - 155) / 418)));
    if(site&&focus)this.focus(site,focus);
  }
  focus(site,position) {
    const b=projectedBounds(site.size),[x,y]=projectTile(position.x,position.y);
    this.pan={x:((b.left+b.right)/2-x)*this.zoom,y:((b.top+b.bottom)/2-y)*this.zoom};
  }
  zoomAt(site,factor,px=this.w/2,py=this.h/2) {
    const minimum=this.minimumZoom(site),next=Math.max(minimum,Math.min(2.2,this.zoom*factor));
    if(!site){this.zoom=next;return;}
    const before=this.origin(site),ratio=next/this.zoom;this.zoom=next;
    if(next===minimum){this.pan={x:0,y:0};return;}
    const after=this.origin(site);this.pan.x+=px-(px-before.x)*ratio-after.x;this.pan.y+=py-(py-before.y)*ratio-after.y;
  }
  inViewport(tile,origin,padding=128,point=projectTile(tile.x,tile.y)) {
    const [x,y]=point,sx=origin.x+x*this.zoom,sy=origin.y+y*this.zoom,margin=padding*this.zoom;
    return sx>=-margin&&sx<=this.w+margin&&sy>=-margin&&sy<=this.h+margin;
  }
  origin(site) { const b=projectedBounds(site.size);return {x:this.w/2-(b.left+b.right)*this.zoom/2+this.pan.x,y:this.h/2-(b.top+b.bottom)*this.zoom/2+this.pan.y}; }
  project(x, y) { return projectTile(x,y); }
  screenToTile(px, py, site, z = 0) { const o=this.origin(site),[x,y]=unprojectTile((px-o.x)/this.zoom,(py-o.y)/this.zoom);return tileAt(site,x,y,z)?{x,y,z}:null; }
  polygon(points, fill, stroke) { const c = this.ctx; c.beginPath(); points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = .7; c.stroke(); } }

  hex(x,y,fill,stroke,scale=1) { this.polygon(HEX_CORNERS.map(([dx,dy])=>[x+dx*scale,y+dy*scale]),fill,stroke); }

  line(x1, y1, x2, y2, color, width = 1) { const c = this.ctx; c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  wildFlora(t,x,y) {
    for(const species of ['fungalcap','sunberry']) {
      if(!t.flora?.[species])continue;
      const biomass=floraBiomass(t,species),stage=floraStage(biomass),scale=.3+.7*biomass/100;
      drawLife(this.ctx,species,x,y,{stage},stage==='bare'?1:scale);
    }
  }
  backdrop(siteId) {
    const c = this.ctx; c.fillStyle = '#0b161f'; c.fillRect(0, 0, this.w, this.h);
    const w=Math.max(this.w,this.h*1.6), h=w/1.6;
    stamp(c,vectorSprite('sky','0 0 1600 1000',backdropArt,1),(this.w-w)/2,(this.h-h)/2,w,h);
    if (siteId !== 'surface' && siteId !== 'universe') {
      c.save(); c.globalAlpha = .35;
      drawGlobe(c,siteId==='solar'?'solar':'planet',null,0,this.w*.87,this.h*.92,this.w*.85);
      c.restore();
    }
  }
  draw(s, siteId, mode, build, viewZ = 0) {
    const c = this.ctx; c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.imageSmoothingEnabled = true; this.backdrop(siteId);
    if (siteId === 'universe') { this.universe(s); return; }
    const site = s.sites[siteId], origin = this.origin(site), shuttle = shuttlePresence(s, siteId);
    c.save(); c.translate(origin.x, origin.y); c.scale(this.zoom, this.zoom);
    // Project once for culling, depth sorting and all tile passes. An airlock
    // outside the viewport can still control a visible door or waiting crew.
    const visibleTiles = [], airlocks = [];
    for (const t of site.tiles) {
      if ((t.z??0)!==viewZ) continue;
      if (t.airlock) airlocks.push(airlockStatus(s,site,t));
      const point = this.project(t.x,t.y);
      if (this.inViewport(t,origin,128,point)) visibleTiles.push({t,point,cell:key(t.x,t.y)});
    }
    visibleTiles.sort((a,b)=>compareProjected(a.t,b.t,a.point,b.point));
    const airlockCells=new Set(airlocks.flatMap(a=>a.chamberCells));
    const airlockDoors=new Map(airlocks.flatMap(a=>['inner','outer'].map(side=>[cellKey(a.doors[side].tile),{...a.doors[side],permitted:a.permissions[side]}])));
    const airlockWaiting=new Set(airlocks.flatMap(a=>a.queue.flatMap(q=>[q.crew,q.patient]).filter(Boolean)));
    const selectedRoom = mode === 'inspect' && this.selection?.site === siteId && (this.selection?.z??0)===viewZ && Number.isInteger(this.selection?.x) && Number.isInteger(this.selection?.y) ? roomAt(site, this.selection.x, this.selection.y, viewZ) : null;
    const selectedCells = new Set(selectedRoom?.cells || []);

    for (const {t,point:[x,y],cell} of visibleTiles) {
      if (t.terrain === 'void') continue;
      const biome = ['ground','ore','rock','ice'].includes(t.terrain) ? WORLD_BIOMES[t.biome]?.color : undefined;
      const variant = (t.variant & 3) + (t.terrain==='ground' ? 4*((t.x*7+t.y*13)&3) : 0);
      const ground = vectorSprite(['ground',t.terrain,variant,biome].join(':'),'-34 -18 68 42',()=>terrainArt(t.terrain,variant,biome));
      stamp(c,ground,x-34,y-18,68,42);
      const tint = floorTints[materialId(t,'floor')];
      if(tint)this.hex(x,y,...tint);
      if(airlockCells.has(cellKey(positionOf(t))))this.hex(x,y,'#8ddce622','#82cbd580');
      if (selectedCells.has(cell)) this.hex(x, y, '#93d5c218');

      const lichen=floraBiomass(t);
      if (lichen > 0) drawLife(c,'lichen',x,y,{stage:floraStage(lichen),variant:t.variant&3});
    }
    for (const cell of selectedCells) {
      const [tx,ty] = cell.split(',').map(Number), [x,y] = this.project(tx,ty);
      for(const direction of DIRECTIONS){const [nx,ny]=step(tx,ty,direction);if(!selectedCells.has(key(nx,ny))){const [a,b]=edge(tx,ty,direction).map(([u,v])=>projectGround(u,v));this.line(...a,...b,'#a5dcc5',2);}}
    }
    const pending = new Map(s.jobs.filter(j => j.site === siteId && (j.z??0)===viewZ).map(j => [key(j.x, j.y), j]));
    const plans = new Map();
    for(const plan of s.constructionPlans?.plans||[])if(plan.site===siteId&&plan.z===viewZ)groupAt(plans,plan,plan);
    const reservedTiles = new Set();
    for (const j of s.jobs.filter(j=>j.site===siteId)) {
      if ((j.z??0)===viewZ && quantity(j.materials)) reservedTiles.add(key(j.x, j.y));
      for (const source of j.sources) if ((source.z??0)===viewZ && quantity(source.items)) reservedTiles.add(key(source.x, source.y));
    }
    const crew = new Map(), creatures = new Map(), carcasses = new Map();
    for (const p of s.crew) if (p.site === siteId && (p.z??0)===viewZ) groupAt(crew,p,p);
    for (const a of s.creatures) {
      if (a.site === siteId && (a.z??0)===viewZ && (a.health>0 || !isLivestock(a))) groupAt(creatures,a,a);
      const pos = carcassPosition(s,a);
      if (pos?.site===siteId && pos.z===viewZ) groupAt(carcasses,pos,a);
    }
    const links=new Map((site.verticalLinks||[]).map(link=>[link.id,link]));
    for (const {t,point:[x,y],cell} of visibleTiles) {
      if(t.building!=='planter')this.wildFlora(t,x,y);
      const stair=links.get(t.verticalLink);if(stair)this.stairwell(x,y,stairOpen(site,stair),stair.upper.z===viewZ?'↓':'↑',stair.hp);
      if (t.terrain === 'rock') drawDeposit(c,'rock',x,y,t.variant);
      if (t.terrain === 'ore') drawDeposit(c,'ore',x,y,t.variant,assayOre(siteId,t,'terrain').id);
      if (t.deposit?.resource==='ice' && t.deposit.remaining > 0)
        drawDeposit(c,'ice',x,y,t.variant,null,Math.min(1,.47+t.deposit.remaining/24));
      if(t.liquid>1e-8){const phase=waterPhase(t,{floor:true}),icy=phase.ice>phase.liquid;c.save();c.globalAlpha=Math.min(.8,.2+t.liquid/4*.6);this.hex(x,y,icy?'#c4e1e9':'#3b94ba',icy?'#eefaff':'#8bcee0');this.line(x-12,y,x+2,y+7,icy?'#6b9dad':'#b2deeb',1);if(phase.ice>1e-8)this.line(x+2,y+7,x+10,y-4,'#eefaff',1);c.restore();}
      if (t.building) this.structure(t, x, y, s,airlocks.find(a=>a.entity===airlockId(site,t)),site);
      if(t.deposit?.resource==='ore'&&t.deposit.remaining>0) drawDeposit(c,'ore',x+14,y+5,t.variant,assayOre(siteId,t,'deposit').id,Math.min(.64,.32+t.deposit.remaining/60));
      for(const kind of Object.keys(t.risers||{})){const link=utilityAt(site,t,kind);if(link&&(this[`${kind}Overlay`]||this.selection?.site===siteId&&this.selection.x===t.x&&this.selection.y===t.y&&(this.selection.z??0)===viewZ))this.riserMarker(x,y,kind,utilityActive(site,link));}
      const controlledDoor=airlockDoors.get(cellKey(positionOf(t)));
      if(controlledDoor){const color=!controlledDoor.intact?'#ed937e':controlledDoor.permitted?'#9be1bf':'#ecc37c';c.fillStyle=color;c.fillRect(x-4,y-30,8,6);if(!controlledDoor.permitted){c.strokeStyle=color;c.lineWidth=2;c.strokeRect(x-2,y-34,4,5);}}
      // The berth remains on the map while the craft follows its physical location.
      if (shuttle.present && shuttle.terminal?.x === t.x && shuttle.terminal.y === t.y && (shuttle.terminal.z??0) === viewZ) this.shuttleCraft(x, y);
      if(waterNode(t)?.water>0&&(t.waterPipe?.hp??t.hp)<50){this.polygon([[x+17,y-19],[x+13,y-11],[x+17,y-8],[x+21,y-11]],'#89c7f1','#eeaa82');}
      if(t.wetShort){this.line(x-9,y-2,x-2,y-12,'#ffd390',2);this.line(x-2,y-12,x+2,y-3,'#ffc276',2);this.line(x+2,y-3,x+10,y-15,'#ffb35e',2);}
      const smokeRoom=roomAt(site,t.x,t.y,t.z);
      if(smokeRoom?.smoke>0){const density=smokeRoom.smoke/smokeRoom.volume;c.save();c.globalAlpha=Math.min(.4,density*3);stamp(c,vectorSprite('smoke','0 0 48 26',()=>'<path d="M4 22Q-4 11 11 10Q17 -5 28 7Q43 2 42 16Q52 24 29 24Z" fill="#a59bae" stroke="#786f86"/>'),x-24,y-36,48,26);c.restore();}
      if(t.fire){const h=16+t.fire.intensity*.22+(s.tick%3)*2;this.polygon([[x-14,y-4],[x-8,y-h],[x-1,y-h+12],[x+8,y-h-8],[x+15,y-4],[x,y+3]],'#ee7938','#ffb761');this.polygon([[x-6,y-3],[x+1,y-h+12],[x+8,y-4],[x,y+1]],'#ffe0a0');}

      for (const creature of creatures.get(cell) ?? emptyList) {
        if (isLivestock(creature)) {
          const def=livestockDef(creature);
          const escorted=s.jobs.some(j=>j.kind==='animalLead'&&j.animal===creature.id&&j.phase==='escort');
          c.save();if(escorted)c.translate(-18,8);
          if(creature.lifecycle?.growth<def.maturity){const scale=.55+.45*creature.lifecycle.growth/def.maturity;c.translate(x,y);c.scale(scale,scale);c.translate(-x,-y);}
          drawLife(c,creature.species,x,y,{quiet:herdMemberQuiet(s,creature)});
          if(escorted){this.line(x-19,y-10,x+12,y-22,'#8ee4d7',2);}
          if(creature.lifecycle?.brood){c.fillStyle='#e8bf85';c.fillRect(x+2,y-5,4,4);c.fillRect(x+9,y-2,4,4);}
          if(creature.husbandry?.trust===100){c.fillStyle='#82d6c1';c.fillRect(x-19,y-17,5,3);}c.restore();
        } else if(creature.species==='tibble') drawLife(c,'tibble',x,y);
      }
      for(const animal of carcasses.get(cell) ?? emptyList)this.carcassSprite(animal,x,y);
      if (t.drop) cargo(c,x,y,1,'#e3b875');
      if (t.machine && Object.values(t.machine.output).some(n => n > 0)) cargo(c,x+19,y+7,.7,'#99dfb6');
      if (reservedTiles.has(cell)) cargo(c,x-18,y+6,.7,'#d4afea');
      const cellPlans=plans.get(cell);
      if(cellPlans)for(const plan of cellPlans.sort((a,b)=>Number(b.building==='floor')-Number(a.building==='floor')))this.constructionPlan(s,site,plan,x,y,cellPlans.length>1);
      const job = pending.get(cell);
      if (job) { c.globalAlpha = .55; this.hex(x, y, job.kind === 'build' ? '#5ac9c144' : '#e3ae6055', '#edc882'); c.globalAlpha = 1; c.fillStyle = '#e7d09a'; c.font = '14px monospace'; c.textAlign = 'center'; c.fillText(job.kind === 'build' ? '+' : job.kind === 'mine' ? '⌁' : job.kind === 'operate' ? '⚙' : '×', x, y + 4); if (job.worker) { c.fillStyle = '#18242c'; c.fillRect(x - 16, y + 12, 32, 3); c.fillStyle = '#a7d6ba'; c.fillRect(x - 16, y + 12, 32 * (1 - job.remaining / job.work), 3); } }
      for (const person of crew.get(cell) ?? emptyList) {
        c.fillStyle = '#0b182d55'; c.beginPath(); c.ellipse(x, y + 3, 10, 5, 0, 0, Math.PI * 2); c.fill();
        if (person.health <= 0 || immobile(person)) { const transported = s.crew.some(helper => helper.rescue?.carrying && helper.rescue.patient === person.id); if (transported) drawModel(c,'medicalCot',x+19,y+8); c.save(); c.translate(x + (transported ? 19 : 0), y + (transported ? 5 : 0)); c.rotate(Math.PI / 2); c.globalAlpha = person.health <= 0 ? .65 : 1; stamp(c,crewSprite(person.color, crewAnatomy(person)), -19, -26, 38, 52); c.restore(); }
        else stamp(c,crewSprite(person.color, crewAnatomy(person), !!person.job), x - 19, y - 48, 38, 52);
        if (person.carry) cargo(c,x+12,y-10,.6,'#edd099');
        if(airlockWaiting.has(person.id)){c.fillStyle='#edc783';c.font='10px monospace';c.textAlign='center';c.fillText('WAIT',x,y-64);}
        if (person.oxygen < 30) { c.fillStyle = '#ee957b'; c.font = 'bold 12px monospace'; c.fillText('!', x, y - 52); }
        if (this.selection?.crew === person.id) { this.hex(x, y, null, '#baf2da'); c.fillStyle = '#d8eee1'; c.font = '10px monospace'; c.textAlign = 'center'; c.fillText(person.name.split(' ')[0], x, y - 56); }
      }
    }
    if(this.powerOverlay||(mode==='build'&&['cable','breaker','fuseBox'].includes(build))){
      if(this.powerGraphSite!==site||this.powerGraphCircuits!==site.circuits){this.powerGraph=buildPowerTopology(site);this.powerGraphSite=site;this.powerGraphCircuits=site.circuits;}
      const graph=this.powerGraph,color=id=>`hsl(${(Number(id?.split('-')[1])*47+(id?.endsWith('-input')?17:id?.endsWith('-output')?83:0))%360} 65% 72%)`;
      const point=v=>{const [x,y]=this.project(v.tile.x,v.tile.y);if(!v.terminal)return [x,y];const direction=v.terminal==='input'?opposite(v.tile.protection.direction):v.tile.protection.direction,[dx,dy]=hexDirectionVector(direction,.25);return [x+dx,y+dy];};
      for(const [id,neighbors] of graph.adjacency){const a=graph.vertices.get(id),[x,y]=point(a);for(const next of neighbors){if(id>=next)continue;const [nx,ny]=point(graph.vertices.get(next));this.line(x,y,nx,ny,'#17313b',6);this.line(x,y,nx,ny,color(graph.membership.get(id)),3);}}
      for(const [id,v] of graph.vertices){const [x,y]=point(v),t=v.tile,col=t.cable&&(!t.cable.enabled||!t.cable.hp)?'#ec8e7e':color(graph.membership.get(id));c.fillStyle=col;
        if(v.terminal==='output'){const [vx,vy]=hexDirectionVector(t.protection.direction,.15),len=Math.hypot(vx,vy),ux=vx/len,uy=vy/len;this.polygon([[x+vx,y+vy],[x-vx-uy*4,y-vy+ux*4],[x-vx+uy*4,y-vy-ux*4]],col,'#17313b');}
        else{c.fillRect(x-3,y-3,6,6);}
      }
    }
    if (this.gasOverlay || (mode === 'build' && ['gasPipe','gasTank','gasPump','gasVent','gasExtractor','gasReservoir'].includes(build))) {
      const accepts=(t,neighbor)=>{
        if(gasNode(t))return true;
        if(t?.building!=='gasPump'||!gasNode(neighbor))return false;
        const ports=pumpPorts(site,t);return ports.input===neighbor||ports.output===neighbor;
      };
      for(const {t,point:[x,y]} of visibleTiles){
        if(!gasNode(t)&&t.building!=='gasPump')continue;
        const node=gasNode(t),hp=t.pipe?.hp??t.hp;
        const color=hp<50?'#f49883':node&&!node.open?'#edc174':t.gasDevice?.enabled===false?'#899ba8':'#82dbe2';
        for(const direction of DIRECTIONS){
          const neighbor=tileAt(site,...step(t.x,t.y,direction),t.z??0);
          if(neighbor&&accepts(t,neighbor)&&accepts(neighbor,t)){
            const [nx,ny]=this.project(neighbor.x,neighbor.y);
            this.line(x,y,(x+nx)/2,(y+ny)/2,'#173644',7);
            this.line(x,y,(x+nx)/2,(y+ny)/2,color,3);
          }
        }
        if(t.building==='gasPump')this.gasArrow(x,y,t.gasDevice.direction,color);
        else {
          c.fillStyle='#163644';c.strokeStyle=color;c.lineWidth=2;c.beginPath();c.ellipse(x,y,6,4,0,0,Math.PI*2);c.fill();c.stroke();
          if(!node.open)this.line(x-6,y-5,x+6,y+5,'#edc174',3);
          if(hp<50){this.line(x+7,y-4,x+10,y-10,'#f49883',2);this.line(x+10,y-1,x+16,y-4,'#f49883',2);}
        }
      }
    }
    if(this.waterOverlay||(mode==='build'&&['waterPipe','waterReservoir','waterPump','waterIntake','waterOutlet'].includes(build))){
      const accepts=(t,neighbor)=>{
        if(waterNode(t))return true;if(!t?.waterDevice)return false;
        const ports=waterPorts(site,t),source=t.building==='waterIntake'&&ports.input===neighbor,target=t.building==='waterOutlet'&&ports.output===neighbor;
        if(source||target)return t.waterDevice.mode==='floor'||!!neighbor?.machine;
        return (ports.input===neighbor||ports.output===neighbor)&&!!waterNode(neighbor);
      };
      for(const {t,point:[x,y]} of visibleTiles){
        const node=waterNode(t);if(!node&&!t.waterDevice)continue;
        const hp=t.waterPipe?.hp??t.hp,color=hp<50?'#f49c83':node&&!node.open?'#efc674':t.waterDevice?.enabled===false?'#869aa9':'#82baf4';
        for(const direction of DIRECTIONS){
          const neighbor=tileAt(site,...step(t.x,t.y,direction),t.z??0);if(!neighbor)continue;
          const ports=t.waterDevice?waterPorts(site,t):null;
          const endpoint=ports&&((t.building==='waterIntake'&&ports.input===neighbor)||(t.building==='waterOutlet'&&ports.output===neighbor));
          const connect=accepts(t,neighbor)&&(endpoint||accepts(neighbor,t));
          if(connect){const [nx,ny]=this.project(neighbor.x,neighbor.y),fraction=endpoint?1:.5,px=x+(nx-x)*fraction,py=y+(ny-y)*fraction;this.line(x,y,px,py,'#18304d',7);c.setLineDash([5,3]);this.line(x,y,px,py,color,3);c.setLineDash([]);}
        }
        if(t.waterDevice)this.gasArrow(x,y,t.waterDevice.direction,color);
        else{c.fillStyle='#193551';c.strokeStyle=color;c.lineWidth=2;c.fillRect(x-5,y-4,10,8);c.strokeRect(x-5,y-4,10,8);if(!node.open)this.line(x-6,y-5,x+6,y+5,'#efc674',3);if(hp<50){this.line(x+7,y-4,x+10,y-10,'#f49c83',2);this.line(x+10,y-1,x+16,y-4,'#f49c83',2);}}
      }
    }
    if (siteId === 'surface' && s.debris.target && (s.debris.target.z??0)===viewZ) { const [x, y] = this.project(s.debris.target.x, s.debris.target.y); this.hex(x, y, '#ec8e7e44', '#ffc28a'); c.fillStyle = '#ffe4bb'; c.font = 'bold 12px monospace'; c.textAlign = 'center'; c.fillText('IMPACT', x, y - 40); }
    if (this.areaOverlay?.site === siteId) for (const cell of this.areaOverlay.cells) {
      if (cell.z !== viewZ || !this.inViewport(cell, origin)) continue;
      const [x, y] = this.project(cell.x, cell.y); c.lineWidth = 2;
      this.hex(x, y, '#78d7d62b', '#8be5dc');
    }
    if(this.extractionAreaPreview?.site===siteId&&this.extractionAreaPreview.z===viewZ)for(const cell of this.extractionAreaPreview.cells){
      if(cell.z!==viewZ||!this.inViewport(cell,origin))continue;
      const [x,y]=this.project(cell.x,cell.y),blocked=!this.extractionAreaPreview.ok;
      const color=blocked?'#f19589':cell.kept?'#8be5dc':cell.matched?'#f0c27d':'#8099a1';
      c.lineWidth=cell.matched||blocked?2:1;this.hex(x,y,`${color}${cell.matched||blocked?'40':'12'}`,color);
      if(cell.matched){c.fillStyle=color;c.font='bold 12px monospace';c.textAlign='center';c.fillText(cell.kept?'=':'+',x,y+4);}
    }
    if (this.selection && !this.selection.crew && this.selection.site === siteId && (this.selection.z??0)===viewZ) { const [x, y] = this.project(this.selection.x, this.selection.y); c.lineWidth = 2; this.hex(x, y, '#b7dbbb12', '#c7e5ce'); }
    if (this.hover && (this.hover.z??0) === viewZ && this.hover.x >= 0 && this.hover.y >= 0 && this.hover.x < site.size && this.hover.y < site.size) {
      const [x, y] = this.project(this.hover.x, this.hover.y); this.hex(x, y, mode === 'build' ? '#8ee5cc55' : '#ffffdd1a', mode === 'mine' ? '#edbd7e' : '#c5e6d8');
      if (mode === 'build' && build === 'stairwell') { c.globalAlpha=.5;this.stairwell(x,y,true,'↑');c.globalAlpha=1;c.fillStyle='#c7e5ce';c.font='10px monospace';c.textAlign='center';c.fillText(`Landing → floor ${viewZ+1}`,x,y-36); }
      else if (mode === 'build') { c.globalAlpha = .5; this.structure({ building: build, terrain: 'floor', hp: 100, powered: true, materials:{structure:this.buildMaterial||'alloy'}, x: this.hover.x, y: this.hover.y, z: viewZ }, x, y, s,null,site); c.globalAlpha = 1; }
      if (this.hover.keyboard) {
        // Keep a two-tone outline visible on both bright roofs and dark ore.
        c.save();
        this.hex(x,y);
        c.lineJoin = 'round';
        c.lineWidth = 5 / this.zoom; c.strokeStyle = '#0f1627'; c.stroke();
        c.lineWidth = 2 / this.zoom; c.strokeStyle = '#ffca6f'; c.stroke();
        c.restore();
      }
    }
    c.restore();
    if ((siteId === 'surface' || ['outcrop','sector'].includes(siteDefinition(s,siteId)?.template)) && daylightStatus(s,siteId)?.daylight === false) { c.fillStyle = '#0a1b3840'; c.fillRect(0, 0, this.w, this.h); }

  }
  carcassSprite(animal,x,y){
    const c=this.ctx,carried=animal.death.owner?.kind==='crew',spoiled=animal.death.disposition==='spoiled';
    c.save();if(carried){x+=18;y-=14;}if(animal.death.stage==='juvenile'){c.translate(x,y);c.scale(.65,.65);c.translate(-x,-y);}
    drawLife(c,animal.species,x,y,{dead:true,spoiled});
    c.restore();
  }
  gasArrow(x,y,direction,color){
    const [vx,vy]=hexDirectionVector(direction||'ne',.35);
    this.line(x-vx,y-vy,x+vx,y+vy,'#173644',7);this.line(x-vx,y-vy,x+vx,y+vy,color,3);
    const length=Math.hypot(vx,vy),ux=vx/length,uy=vy/length;
    this.polygon([[x+vx,y+vy],[x+vx-ux*10-uy*5,y+vy-uy*10+ux*5],[x+vx-ux*10+uy*5,y+vy-uy*10-ux*5]],color,'#173644');
  }
  riserMarker(x,y,kind,active){const i=['power','gas','water'].indexOf(kind);this.ctx.fillStyle=active?{power:'#e6c681',gas:'#82dbe2',water:'#82baf4'}[kind]:'#dc9e88';this.ctx.font='bold 11px monospace';this.ctx.textAlign='center';this.ctx.fillText(`${kind[0].toUpperCase()}↕`,x-18+i*18,y-25);}
  stairwell(x,y,open,direction,condition=100) {
    drawModel(this.ctx,'stairwell',x,y,{open});
    this.ctx.fillStyle=condition<50?'#f29b86':open?'#b8ebcb':'#edca8c';this.ctx.font='bold 15px monospace';this.ctx.textAlign='center';this.ctx.fillText(direction,x+17,y-17);
  }
  shuttleCraft(x, y) {
    drawModel(this.ctx,'shuttleCraft',x,y);
  }
  constructionPlan(s,site,plan,x,y,paired=false) {
    const c=this.ctx,color=plan.enabled?'#9dd9e9':'#c5b994';
    c.save();c.globalAlpha=.28;
    this.structure({building:plan.building,terrain:'floor',hp:100,powered:false,materials:{structure:plan.material||'alloy'},x:plan.x,y:plan.y,z:plan.z},x,y,s,null,site);
    c.globalAlpha=.85;c.setLineDash([4,3]);this.hex(x,y,'#8bcfe31a',color);c.setLineDash([]);
    c.fillStyle=color;c.font='9px monospace';c.textAlign='center';c.fillText(`${paired&&plan.building==='floor'?'FLOOR ':''}${plan.enabled?'PLAN':'PAUSED'}`,x,y+(paired&&plan.building==='floor'?17:-14));c.restore();
  }
  structure(t, x, y, s, airlock=null,site=null) {
    const c = this.ctx, b = t.building;
    // A foreground wall can obscure a room anywhere on the map. Look at
    // the three hex neighbors behind it in the projected view, on this deck.
    const cutaway = b === 'wall' && this.cutaway && !!site && ['nw','n','sw'].some(direction => {
      const back = tileAt(site,...step(t.x,t.y,direction),t.z??0);
      return back?.terrain === 'floor' && !['wall','door'].includes(back.building);
    });
    let open = false, variant = 0;
    if (['gasPipe','gasReservoir','gasTank'].includes(b)) open = gasNode(t)?.open !== false;
    if (['waterPipe','waterReservoir'].includes(b)) open = waterNode(t)?.open !== false;
    if (b === 'waterTank') open = !!t.tank?.drain;
    if (b === 'door') open = doorOpen(t,s.tick);
    if (b === 'stairwell') open = true;
    if (b === 'battery') variant = Math.min(3,Math.floor((t.charge||0)/40));
    if (b === 'breaker' || b === 'fuseBox') {
      variant = DIRECTIONS.indexOf(t.protection?.direction || 'ne');
      open = b === 'breaker' ? !t.protection || !breakerContactClosed(t) : !protectionClosed(t);
    }
    if (b === 'fence' || b === 'pastureGate') {
      open = t.hp <= 0 || (b === 'pastureGate' && t.gateMode === 'open');
      if (site) DIRECTIONS.forEach((direction,i) => {
        const neighbor = tileAt(site,...step(t.x,t.y,direction),t.z??0);
        if (['fence','pastureGate','wall'].includes(neighbor?.building)) variant |= 1 << i;
      });
    }
    const powered = t.hp > 0 && t.powered !== false;
    const active = b === 'refinery' && powered && !!quantity(t.machine?.batch || {});
    drawModel(c,b,x,y,{powered,open,cutaway,material:b === 'floor' ? t.materials?.structure : materialId(t,'structure'),active,variant});

    // Quantitative and directional indicators stay independent of the static art.
    if (b === 'planter') this.wildFlora(t,x,y-6);
    if (b === 'climate' && t.powered) {
      c.fillStyle = t.climate?.status?.startsWith('Heating') ? '#ffc277' : '#8bd3db';
      c.fillRect(x-4,y-15,8,4);
    }
    if (b === 'airlockController') {
      const color=!airlock?'#91a5ad':airlock.blocker||!airlock.powered?'#edb477':'#a1e0c7';
      c.fillStyle=color;c.fillRect(x-4,y-29,8,3);
    }
    if (b === 'breaker' || b === 'fuseBox') {
      if (b === 'breaker') this.gasArrow(x,y-29,t.protection?.direction||'ne','#ffe19a');
      if (t.hp<=0 || t.protection?.tripped || t.protection?.blown) {
        this.line(x-5,y-26,x+5,y-16,'#ff917e',3);
        this.line(x+5,y-26,x-5,y-16,'#ff917e',3);
      }
    }
    if (b === 'waterTank') {
      c.fillStyle='#4bafd3';c.fillRect(x+3,y-28,6,Math.max(1,18*(t.machine?.input.water||0)/8));
      c.fillStyle=t.tank?.drain?'#ddad73':'#89c6b1';c.fillRect(x-13,y-17,5,5);
    }
    if (b === 'waterReservoir') {
      c.fillStyle='#263f63';c.fillRect(x+5,y-15,11,5);c.fillStyle='#82c4fa';c.fillRect(x+5,y-15,11*(t.waterStore?t.waterStore.water/waterCapacity(t):0),5);
      this.line(x-5,y-24,x+5,y-24,t.waterStore?.open===false?'#efc674':'#abcfea',2);
    }
    if (['waterPump','waterIntake','waterOutlet'].includes(b)) {
      this.gasArrow(x,y-28,t.waterDevice?.direction||'ne',t.powered&&t.waterDevice?.enabled!==false?'#a9d9fa':'#859cab');
    }
    if (b === 'gasTank' || b === 'gasReservoir') {
      const fill=t.gasStore ? Math.min(1,gasPayload(t)/gasCapacity(t)) : 0;
      c.fillStyle='#263f63';c.fillRect(x+7,y-26,4,19);
      c.fillStyle=b==='gasTank'?'#91e0d0':'#c4ade0';c.fillRect(x+7,y-7-fill*19,4,fill*19);
      this.line(x-5,y-33,x+5,y-33,t.gasStore?.open===false?'#edbd77':'#a8ddd7',2);
    }
    if (b === 'gasPump') this.gasArrow(x,y-22,t.gasDevice?.direction||'ne',t.powered&&t.gasDevice?.enabled!==false?'#a3e7d5':'#a7b6b6');
    if (b === 'gasVent') {
      c.fillStyle=t.powered&&t.gasDevice?.enabled!==false?'#8edbc9':'#725d56';c.fillRect(x+13,y-7,4,3);
      if(t.gasStore?.open===false)this.line(x-7,y-11,x+7,y-3,'#edbd77',2);
    }
    if (b === 'gasExtractor') {
      c.fillStyle=t.powered&&t.gasDevice?.enabled!==false?'#b2e5d2':'#657784';c.fillRect(x+1,y-18,6,4);
      const mode=t.gasDevice?.mode||'filter';
      if(mode==='filter'){this.line(x+10,y-22,x+15,y-19,'#e1c59b',2);this.line(x+10,y-17,x+15,y-14,'#e1c59b',2);}
      else {this.line(x+13,y-29,x+13,y-20,'#e1c59b',2);this.line(x+9,y-24,x+13,y-20,'#e1c59b',2);this.line(x+17,y-24,x+13,y-20,'#e1c59b',2);}
    }

    if (t.hp < 100) { c.fillStyle = '#352e2a'; c.fillRect(x - 12, y - 37, 24, 3); c.fillStyle = '#d99971'; c.fillRect(x - 12, y - 37, 24 * t.hp / 100, 3); }
  }
  universe(s) {
    const c=this.ctx,nodes=this.regionNodes(s);
    c.strokeStyle='#42616c';c.setLineDash([3,7]);c.lineWidth=1;
    for(const n of nodes.slice(1)){c.beginPath();c.moveTo(nodes[0].x,nodes[0].y);c.lineTo(n.x,n.y);c.stroke();}c.setLineDash([]);
    for(const n of nodes){
      c.save();c.translate(n.x,n.y);const planet=n.type==='planet'||n.id==='surface',color=n.color;
      c.strokeStyle=`${color}55`;c.beginPath();c.ellipse(0,0,planet?89:41,planet?45:21,-.35,0,Math.PI*2);c.stroke();
      if(planet) drawGlobe(c,'planet',color,n.id==='surface'?0:nodes.indexOf(n)%4,0,0,120);
      else if(n.template==='outcrop'){this.hex(0,5,color,'#c7d0bc');this.structure({building:'dock',hp:100},0,3,s);}
      else if(siteKind(s.sites[n.id])==='wreck')this.structure({building:'salvage',hp:100},0,3,s);
      else if(n.id==='comet'){this.polygon([[-15,4],[72,-30],[20,15]],'#8bbdc22a');this.structure({building:'volatile',hp:100},0,3,s);}
      else this.structure({building:'collector',hp:100},0,5,s);
      c.fillStyle='#d6e1d8';c.textAlign='center';c.font='14px Arial';c.fillText(n.name,0,planet?75:52);c.fillStyle=color;c.font='8px monospace';c.fillText(n.label,0,planet?93:70);c.restore();
    }
    const visible=visibleMissionRoute(s,nodes);
    if(visible){const {from,to}=visible,duration=routeTime(s,s.mission.site),f=s.mission.phase==='outbound'?1-s.mission.remaining/duration:s.mission.remaining/duration;
      const x=from.x+(to.x-from.x)*f,y=from.y+(to.y-from.y)*f;this.polygon([[x,y-6],[x+5,y+5],[x,y+2],[x-5,y+5]],'#d6e9cf');}
  }
  regionNodes(s) {
    return regionViewNodes(s,this.planetId).map(n=>({...n,x:this.w*n.x,y:this.h*n.y}));
  }
}
