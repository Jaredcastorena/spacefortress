import test from 'node:test';
import assert from 'node:assert/strict';
import { crewTrafficIndex, crewTrafficMap, crewTrafficStatus } from '../src/crew-traffic.js';
import { pathToPosition, animalPathToPosition, passablePosition, planCrewRoutePositions, planCrewRoute } from '../src/navigation.js';
import { advanceCrewRoutePositions, continueCrewTraversal } from '../src/crew-traversal.js';
import { actTransport, heldForTransport, TRANSPORT_STEP } from '../src/animal-transport.js';
import { returnWalk } from '../src/expedition.js';
import { cellKey, positionOf, tileAt, sameCell } from '../src/spatial.js';
import { walkingNeighbors } from '../src/vertical.js';
import { airlockRouteInfo, airlockDoorPermit, airlockId } from '../src/airlock-access.js';
import { fixture as airlockFixture, STAGING, request, physicalTick, assertInterlock } from './helpers/airlock-fixture.js';

// Synthetic graph/ownership boundaries. Native cycles retain their existing
// finite fixture; these checks do not claim paid construction or colony endurance.
const p=(x,y,z=0)=>({x,y,z});
function grid(size=12,levels=[0]) {
  const site={id:'surface',size,levels:levels.map(z=>({z})),verticalLinks:[],atmosphere:{tick:0},tiles:[]};
  for(const z of levels)for(let y=0;y<size;y++)for(let x=0;x<size;x++)site.tiles.push({x,y,z,terrain:'floor',building:null,hp:100});
  const c={id:'crew-1',site:site.id,...p(2,5),health:100,medical:{injury:0},labors:{husbandry:true},skills:{husbandry:{level:0,xp:0}},energy:100,morale:100};
  return {site,c,s:{tick:0,nextId:1,sites:{surface:site},crew:[c],creatures:[],jobs:[]}};
}
function area(f,cells,traffic='avoid',site=f.site.id) {
  f.s.crewAreas??={schema:1,areas:[]};const a={id:`area-${f.s.nextId++}`,name:'Route policy',site,cells:cells.map(positionOf),...(traffic===undefined?{}:{traffic})};
  f.s.crewAreas.areas.push(a);return a;
}
const score=(route,map)=>route.reduce((n,p)=>n+(map.get(cellKey(p))??1),0);
function detour(f,goal=p(8,5)) {
  const ordinary=pathToPosition(f.site,f.c,[goal]);assert.ok(ordinary.length>=4);
  const policy=area(f,ordinary.slice(0,-1));const plan=planCrewRoutePositions(f.s,f.site,f.c,[goal]);
  assert.ok(plan);assert.equal(plan.path.some(q=>policy.cells.some(p=>sameCell(p,q))),false);
  assert.notDeepEqual(plan.path[0],ordinary[0]);return {goal,ordinary,policy,plan};
}
function referenceCost(site,from,goals,map) {
  const target=new Set(goals.map(cellKey)),best=new Map([[cellKey(from),0]]),queue=[{at:from,cost:0}];
  while(queue.length){queue.sort((a,b)=>a.cost-b.cost);const current=queue.shift(),key=cellKey(current.at);if(current.cost!==best.get(key))continue;if(target.has(key))return current.cost;
    for(const next of walkingNeighbors(site,current.at)){if(!passablePosition(site,next))continue;const k=cellKey(next),cost=current.cost+(map.get(k)??1);if(cost>=(best.get(k)??Infinity))continue;best.set(k,cost);queue.push({at:next,cost});}
  }return Infinity;
}

test('overlap index is detached, site/floor exact, and avoids win in registry order',()=>{
  const f=grid(12,[0,1]),target=p(4,4),a=area(f,[target],'prefer'),b=area(f,[target],'normal'),c=area(f,[target],'avoid');area(f,[target],'avoid','wreck');area(f,[p(4,4,1)],'prefer');
  const before=JSON.stringify(f.s),index=crewTrafficIndex(f.s,'surface');
  assert.deepEqual(crewTrafficStatus(f.s,'surface',target,index),{policy:'avoid',cost:4,areaIds:[a.id,c.id]});
  assert.equal(crewTrafficStatus(f.s,'surface',p(4,4,1),index).policy,'prefer');assert.equal(crewTrafficStatus(f.s,'surface',p(4,5),index).policy,'normal');
  assert.equal(index.get(cellKey(target)).areaIds.includes(b.id),false);
  const view=crewTrafficStatus(f.s,'surface',target,index);view.areaIds.push('forged');index.get(cellKey(target)).areaIds.push('also-forged');
  assert.equal(JSON.stringify(f.s),before);
});

test('prepared index supports map/status without rescanning registry',()=>{
  const f=grid();area(f,[p(4,4)],'prefer');const index=crewTrafficIndex(f.s,'surface');
  const guarded={get crewAreas(){assert.fail('registry rescanned');}};
  assert.deepEqual([...crewTrafficMap(guarded,'surface',index)],[[cellKey(p(4,4)),.5]]);
  assert.deepEqual(crewTrafficStatus(guarded,'surface',p(4,4),index),{policy:'prefer',cost:.5,areaIds:[f.s.crewAreas.areas[0].id]});
});

test('absent, explicit normal and foreign policies preserve original BFS route and plan shape',()=>{
  const f=grid(),goal=p(8,5),path=pathToPosition(f.site,f.c,[goal]);
  const expected={path,cost:path.length,segments:[{kind:'walk',path}]};
  assert.deepEqual(planCrewRoutePositions(f.s,f.site,f.c,[goal]),expected);
  area(f,path,'normal');area(f,path,'avoid','wreck');assert.deepEqual(planCrewRoutePositions(f.s,f.site,f.c,[goal]),expected);
  assert.deepEqual(pathToPosition(f.site,f.c,[goal],undefined,undefined,new Map()),path);
});

test('avoid detour minimizes entry cost while physical path cost and cargo stay unchanged',()=>{
  const f=grid(),goal=p(8,5),ordinary=pathToPosition(f.site,f.c,[goal]);area(f,[p(5,3),p(5,4),p(5,5),p(5,6)]);
  const plan=planCrewRoutePositions(f.s,f.site,f.c,[goal]);f.c.carry={alloy:2,water:1,_waterHeat:303.15};f.c.delivery={kind:'stock',target:goal};
  assert.ok(plan.path.length>ordinary.length);assert.equal(plan.cost,plan.path.length);assert.equal(plan.trafficCost,score(plan.path,crewTrafficMap(f.s,f.site.id)));
  const cargo=structuredClone(f.c.carry),delivery=structuredClone(f.c.delivery);assert.equal(advanceCrewRoutePositions(f.s,f.c,f.site,[goal]).status,'moving');
  assert.deepEqual(positionOf(f.c),plan.path[0]);assert.deepEqual(f.c.carry,cargo);assert.deepEqual(f.c.delivery,delivery);
});

test('preferred longer path can beat a shorter ordinary route',()=>{
  const f=grid(),goal=p(8,5),normal=pathToPosition(f.site,f.c,[goal]);
  const waypoints=[p(2,4),p(3,3),p(4,3),p(5,3),p(6,3),p(7,3),p(8,4),goal];
  area(f,waypoints,'prefer');const plan=planCrewRoutePositions(f.s,f.site,f.c,[goal]);
  assert.ok(plan.path.length>normal.length);assert.ok(plan.trafficCost<normal.length);assert.equal(plan.cost,plan.path.length);
});

test('avoid remains usable when every permitted route must enter it',()=>{
  const f=grid(),goal=p(8,5),only=pathToPosition(f.site,f.c,[goal]),allowed=new Set([cellKey(f.c),...only.map(cellKey)]);
  for(const t of f.site.tiles)if(!allowed.has(cellKey(t)))t.terrain='rock';area(f,only,'avoid');
  const plan=planCrewRoutePositions(f.s,f.site,f.c,[goal]);assert.deepEqual(plan.path,only);assert.equal(plan.trafficCost,only.length*4);assert.equal(plan.cost,only.length);
});

for(const blocked of ['wall','closed door','fire','rock'])test(`traffic cannot bypass ${blocked} access`,()=>{
  const f=grid(),goal=p(8,5),t=tileAt(f.site,goal);area(f,[goal],'prefer');
  if(blocked==='wall')t.building='wall';if(blocked==='closed door'){t.building='door';t.doorMode='closed';}if(blocked==='fire')t.fire={};if(blocked==='rock')t.terrain='rock';
  assert.equal(planCrewRoutePositions(f.s,f.site,f.c,[goal]),null);
});

test('traffic applies to the actual floor and never creates an undeclared vertical connection',()=>{
  const f=grid(12,[0,1]),goal=p(8,5,1);area(f,[p(3,5)],'avoid');Object.assign(f.c,p(2,5,1));
  const before=pathToPosition(f.site,f.c,[goal]);assert.deepEqual(planCrewRoutePositions(f.s,f.site,f.c,[goal]).path,before);
  assert.equal(planCrewRoutePositions(f.s,f.site,f.c,[p(8,5,0)]),null);
  const link={id:'vertical-1',kind:'stairwell',lower:p(2,5),upper:p(2,5,1),mode:'closed',hp:100,openUntil:0};f.site.verticalLinks.push(link);for(const q of [link.lower,link.upper])tileAt(f.site,q).verticalLink=link.id;
  assert.equal(planCrewRoutePositions(f.s,f.site,f.c,[p(8,5,0)]),null);
  link.mode='auto';assert.ok(planCrewRoutePositions(f.s,f.site,f.c,[p(8,5,0)]));
});

test('painting, changing and removing policies affects the next plan without cached state',()=>{
  const f=grid(),{goal,ordinary,policy}=detour(f),before=JSON.stringify(f.s);planCrewRoutePositions(f.s,f.site,f.c,[goal]);assert.equal(JSON.stringify(f.s),before);
  policy.cells=[];assert.deepEqual(planCrewRoutePositions(f.s,f.site,f.c,[goal]).path,ordinary);
  policy.cells=ordinary;policy.traffic='prefer';assert.equal(planCrewRoutePositions(f.s,f.site,f.c,[goal]).trafficCost,ordinary.length*.5);
  f.s.crewAreas.areas=[];assert.deepEqual(planCrewRoutePositions(f.s,f.site,f.c,[goal]),{path:ordinary,cost:ordinary.length,segments:[{kind:'walk',path:ordinary}]});
});

test('stable weighted heap agrees with independent minimum costs on deterministic varied maps',()=>{
  for(let seed=1;seed<=20;seed++){
    const f=grid(9),goals=[p(7,7),p(7,1)],prefer=[],avoid=[];
    for(const t of f.site.tiles){const n=(t.x*97+t.y*31+seed*13)%17;if(n===0&&!sameCell(t,f.c)&&!goals.some(p=>sameCell(p,t)))t.terrain='rock';else if(n<5)prefer.push(t);else if(n>11)avoid.push(t);}
    area(f,prefer,'prefer');area(f,avoid,'avoid');const map=crewTrafficMap(f.s,f.site.id),first=planCrewRoutePositions(f.s,f.site,f.c,goals),cost=referenceCost(f.site,f.c,goals,map);
    assert.equal(first?.trafficCost??Infinity,cost,`map ${seed}`);assert.deepEqual(planCrewRoutePositions(f.s,f.site,f.c,goals),first);
  }
});

test('pair-valued crew adapters inherit weights while autonomous animal routing stays unchanged',()=>{
  const f=grid(),{goal,ordinary,plan}=detour(f);assert.deepEqual(planCrewRoute(f.s,f.site,f.c,[[goal.x,goal.y]]).path,plan.path.map(p=>[p.x,p.y]));
  assert.deepEqual(animalPathToPosition(f.site,{...f.c,species:'bristleback'},[goal]),ordinary);
});

test('airlock default route shape stays exact and returnWalk uses physical cost, not preference score',()=>{
  const f=airlockFixture(),goal=p(...STAGING.outer),plain=planCrewRoutePositions(f.s,f.site,f.crew,[goal]);
  assert.equal(plain.cost,25);assert.equal(Object.hasOwn(plain,'trafficCost'),false);assert.deepEqual(plain.path,[p(6,8),p(7,7),p(8,7),p(9,6),goal]);
  area({...f,c:f.crew},plain.path,'prefer');const weighted=planCrewRoutePositions(f.s,f.site,f.crew,[goal]);assert.deepEqual(weighted.path,plain.path);assert.equal(weighted.cost,25);assert.equal(weighted.trafficCost,22.5);
  // A synthetic return dock isolates the deadline input from launch readiness.
  for(const t of f.site.tiles)if(t.building==='dock')t.building=null;tileAt(f.site,goal).building='dock';
  f.s.mission={site:'surface',crew:[f.crew.id],returnCrew:[f.crew.id]};assert.equal(returnWalk(f.s),weighted.cost);assert.notEqual(returnWalk(f.s),weighted.trafficCost);
});

function branchedChamber() {
  const f=grid();for(const t of f.site.tiles)t.terrain='rock';
  const cells=[p(4,3),p(5,2),p(5,3),p(6,2),p(6,3),p(7,2),p(7,3),p(8,3)];
  const controller=tileAt(f.site,p(1,1));controller.building='airlockController';controller.powered=true;
  controller.airlock={binding:'synthetic-binding',config:{inner:p(3,3),outer:p(9,3)},chamberCells:cells.map(cellKey),phase:'release',direction:'outward',party:{crew:f.c.id,direction:'outward'},queue:[],recoverySide:null};
  const route=airlockRouteInfo(f.site,controller);assert.ok(route);
  for(const q of [...cells,route.inner.door,route.outer.door,route.inner.outside,route.outer.outside])tileAt(f.site,q).terrain='floor';
  for(const q of [route.inner.door,route.outer.door])Object.assign(tileAt(f.site,q),{building:'door',doorMode:'closed'});
  Object.assign(f.c,route.inner.inside);f.c.airlockTraversal={controller:airlockId(f.site,controller),binding:controller.airlock.binding,direction:'outward',destination:route.outer.outside};
  return {...f,controller,route,cells};
}

test('permitted chamber walking follows its weighted internal plan and retains admission ownership',()=>{
  const f=branchedChamber(),inside=(site,p)=>passablePosition(site,p)&&f.cells.some(q=>sameCell(q,p));
  const normal=pathToPosition(f.site,f.c,[f.route.outer.inside],inside);assert.ok(normal.length>=3);area(f,[normal[0]],'avoid');
  const plan=planCrewRoutePositions(f.s,f.site,f.c,[f.route.outer.outside]);assert.ok(plan);assert.notDeepEqual(plan.path[0],normal[0]);
  assert.equal(airlockDoorPermit(f.site,f.c,positionOf(f.c),plan.path[0]),true);
  const claim=structuredClone(f.c.airlockTraversal),party=structuredClone(f.controller.airlock.party);f.c.carry={water:1,_waterHeat:300};
  assert.equal(continueCrewTraversal(f.s,f.c,f.site).status,'moving');assert.deepEqual(positionOf(f.c),plan.path[0]);assert.deepEqual(f.c.airlockTraversal,claim);assert.deepEqual(f.controller.airlock.party,party);assert.deepEqual(f.c.carry,{water:1,_waterHeat:300});
});

test('configured actual airlock requests retain closed-side permits and complete one finite cycle',()=>{
  const f=airlockFixture();area({...f,c:f.crew},[p(7,7)],'avoid');const cargo={alloy:2};f.crew.carry={...cargo};
  request(f);const claim=structuredClone(f.crew.airlockTraversal);assert.equal(claim.controller,airlockId(f.site,f.controller));assert.equal(claim.binding,f.controller.airlock.binding);
  let ticks=0;while(f.crew.airlockTraversal&&ticks++<100){physicalTick(f);assertInterlock(f);assert.deepEqual(f.crew.carry,cargo);}
  assert.ok(ticks<=100);assert.equal(f.crew.airlockTraversal,null);assert.deepEqual(positionOf(f.crew),p(...STAGING.outer));
});

for(const phase of ['collect','escort'])test(`handler ${phase} follows traffic while preserving paired movement cadence`,()=>{
  const f=grid(),{goal,ordinary,plan}=detour(f),a={id:'animal-1',site:'surface',species:'bristleback',...goal,health:100,husbandry:{trust:100,post:null}};
  f.s.creatures=[a];tileAt(f.site,goal).building='husbandryPost';
  const j={id:'job-1',site:'surface',...goal,animal:a.id,kind:'animalLead',phase,worker:f.c.id,work:6,remaining:phase==='collect'?6:0};f.s.jobs=[j];f.c.job=j.id;
  if(phase==='escort')Object.assign(a,positionOf(f.c));f.s.tick=phase==='escort'?TRANSPORT_STEP:1;
  const before=positionOf(a);assert.equal(actTransport(f.s,f.c,j,()=>assert.fail('release')),false);assert.deepEqual(positionOf(f.c),plan.path[0]);
  if(phase==='collect')assert.deepEqual(positionOf(a),before);else{assert.deepEqual(positionOf(a),positionOf(f.c));assert.equal(heldForTransport(f.s,a),true);f.s.tick++;const at=positionOf(f.c);actTransport(f.s,f.c,j,()=>assert.fail('release'));assert.deepEqual(positionOf(f.c),at);assert.deepEqual(positionOf(a),at);}
  assert.notDeepEqual(positionOf(f.c),ordinary[0]);assert.equal(j.worker,f.c.id);assert.equal(a.husbandry.post,null);
});
