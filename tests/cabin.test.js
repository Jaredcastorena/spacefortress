import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { cabinPlan } from '../src/cabin.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { updateRooms } from '../src/atmosphere.js';
import { newPipe } from '../src/gas-networks.js';
import { refreshPower } from '../src/power.js';
import { removeConstructionPlan } from '../src/construction-plans.js';
import { totalResources } from '../src/inventory.js';
import { observe, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';
import { neighbors } from '../src/hex.js';

const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const view = s => cabinPlan(s,'wreck');
const args = v => ({site:'wreck',proposal:v.proposal.key});
const act = (s,v) => executeAction(s,'construction.cabin.plan',args(v),'test');
const tile = (s,p) => at(s.sites.wreck,p.x,p.y,p.z);
const find = (v,b) => v.proposal.placements.find(p=>p.building===b);

// Install geometry alone to isolate placement and stage recovery. These
// fixtures exercise no transport, labor, machine input or resource production.
function place(s,v) {
  for (const p of v.proposal.placements) {
    const t=tile(s,p);
    if (p.floor || p.building==='floor') t.terrain='floor';
    if (p.building==='cable') t.cable={hp:100,enabled:true};
    else if (p.building==='gasPipe') t.pipe=newPipe();
    else if (p.building!=='floor') Object.assign(t,{building:p.building,hp:100});
    if (p.building==='door') Object.assign(t,{doorMode:'auto',doorUntil:0});
  }
  updateRooms(s.sites.wreck);
  refreshPower(s,s.sites.wreck);
}

test('shell offers are deterministic detached hex footprints with five floors, a door and two arrays',()=>{
  const s=createGame(74219), before=digest(s), shell=view(s);
  assert.equal(cabinPlan(s,'surface'),null);
  assert.equal(cabinPlan(s,'missing'),null);
  assert.equal(shell.status,'ready');
  assert.equal(shell.stage,'shell');
  const {placements,cost,steps}=shell.proposal;
  assert.equal(steps,2);
  assert.deepEqual(cost,{alloy:38});
  assert.deepEqual(placements.reduce((a,p)=>{a[p.building]=(a[p.building]||0)+1;return a;},{}),
    {floor:5,door:1,wall:10,solar:2});
  assert.equal(new Set(placements.map(p=>[p.x,p.y,p.z].join())).size,18);
  assert.ok(placements.every(p=>p.z===0 && tile(s,p).terrain==='deck'));
  const observed=observe(s).entities['site:wreck'].derived.cabin;
  assert.deepEqual(observed,shell);
  observed.proposal.placements[0].x=-1;
  shell.anchor.x=0;
  assert.deepEqual(view(s),view(createGame(74219)));
  assert.equal(digest(s),before);
});

test('planning via either interface emits one stage event and saves only ordinary unpaid plans',()=>{
  const s=createGame(74219), other=createGame(74219), api=createAgentInterface(()=>other);
  const shell=view(s), stock=totalResources(s), rng=s.rng;
  startRecording(s);
  const result=controlBindings(()=>s).planCabin(s,'wreck',shell.proposal.key);
  assert.ok(result.ok);
  assert.deepEqual(api.act('construction.cabin.plan',args(shell)),result);
  assert.equal(result.created.length,18);
  assert.deepEqual(result.cost,shell.proposal.cost);
  assert.deepEqual(totalResources(s),stock);
  assert.equal(s.rng,rng);
  assert.equal(s.jobs.length,0);
  assert.equal(view(s).status,'pending');
  assert.equal(act(s,shell).reason,'cabin_changed');
  assert.equal(digest(other),digest(s));
  assert.equal(stopRecording(s).reason,'stopped');
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  const events=rows.filter(r=>r.event).map(r=>r.event);
  const issued=events.filter(e=>e.id==='construction.cabin.planned');
  assert.equal(issued.length,1);
  assert.equal(issued[0].entity,'tile:wreck:4:9');
  assert.equal(issued[0].stage,'shell');
  assert.deepEqual(issued[0].created,result.created);
  assert.deepEqual(issued[0].placements,shell.proposal.placements);
  assert.deepEqual(issued[0].cost,result.cost);
  assert.equal(events.filter(e=>e.id==='construction.plan.created').length,18);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='cabin_planning')));
  const resumed=deserialize(serialize(s));
  assert.equal(digest(resumed),digest(s));
  assert.deepEqual(view(resumed),view(s));
});

test('only the missing item is offered after cancellation of a door, solar array, floor or hull plan',()=>{
  const s=createGame(), shell=view(s);
  assert.ok(act(s,shell).ok);
  for (const building of ['door','solar','floor','wall']) {
    const record=s.constructionPlans.plans.find(p=>p.building===building);
    assert.ok(removeConstructionPlan(s,record.id).ok);
    const repair=view(s);
    assert.equal(repair.stage,'shell');
    assert.deepEqual(repair.anchor,shell.anchor);
    assert.deepEqual(repair.proposal.placements,[find(shell,building)]);
    assert.ok(act(s,repair).ok);
    assert.equal(view(s).status,'pending');
  }
});

test('a changed footprint, invented quote or invalid request cannot spend resources or IDs',()=>{
  const s=createGame(), shell=view(s);
  const door=tile(s,find(shell,'door'));
  door.fire=1;
  const before=digest(s);
  assert.equal(act(s,shell).reason,'cabin_changed');
  for (const request of [{...args(shell),site:'surface'}, {...args(shell),override:true},
    {...args(shell),proposal:'fake'},{site:'wreck',proposal:{}}]) {
    assert.equal(executeAction(s,'construction.cabin.plan',request).ok,false);
  }
  assert.equal(digest(s),before);
  door.fire=0;
  s.nextId=Number.MAX_SAFE_INTEGER-17;
  const limit=digest(s);
  assert.equal(view(s).status,'blocked');
  assert.equal(act(s,shell).ok,false);
  assert.equal(digest(s),limit);
});

test('the dock must reach the entrance and have a separate route to the tank after building walls',()=>{
  const s=createGame(), shell=view(s), site=s.sites.wreck;
  place(s,shell);
  const eq=view(s), tank=find(eq,'gasTank');
  assert.equal(eq.stage,'equipment');
  const dock=site.tiles.find(t=>t.building==='dock');
  dock.hp=0;
  assert.match(view(s).message,/dock/);
  dock.hp=100;
  // The solar side still reaches the door. Block access to the other side.
  for (const [x,y] of neighbors(dock.x,dock.y)) {
    const t=at(site,x,y);
    if (t.terrain==='deck' && !t.building) t.building='wall';
  }
  assert.equal(tile(s,tank).building,'wall');
  assert.equal(view(s).status,'blocked');
  assert.match(view(s).message,/exterior tank/);
  assert.equal(act(s,eq).ok,false);
});

test('a damaged wall, adjacent gas port, or outside circuit prevents commissioning a changed shell',()=>{
  const s=createGame(), shell=view(s);
  place(s,shell);
  const equipment=view(s), wall=tile(s,find(equipment,'gasPipe'));
  wall.hp=50;
  assert.equal(view(s).status,'blocked');
  wall.hp=100;
  const vent=find(equipment,'gasVent');
  const spare=neighbors(vent.x,vent.y).map(([x,y])=>at(s.sites.wreck,x,y)).find(t=>t!==wall && t.building==='wall');
  spare.pipe=newPipe();
  assert.equal(view(s).status,'blocked');
  spare.pipe=null;
  const array=find(shell,'solar');
  const adj=neighbors(array.x,array.y).map(([x,y])=>at(s.sites.wreck,x,y)).find(t=>t?.building==='wall');
  adj.cable={enabled:true,hp:100};
  assert.equal(view(s).status,'blocked');
  assert.equal(act(s,equipment).reason,'cabin_changed');
});

test('fit-out uses real construction admission, one more foundation and no automatic refill',()=>{
  const s=createGame(), shell=view(s);
  place(s,shell);
  const site=s.sites.wreck, eq=view(s);
  assert.equal(site.rooms.length,1);
  assert.ok(site.rooms[0].sealed);
  assert.equal(site.rooms[0].volume,5);
  assert.deepEqual(eq.proposal.cost,{alloy:30,components:4});
  assert.equal(find(eq,'gasTank').floor,true);
  assert.equal(tile(s,find(eq,'gasPipe')).building,'wall');
  assert.equal(tile(s,find(eq,'cable')).building,'door');
  assert.equal(act(s,shell).reason,'cabin_changed');
  const before=totalResources(s), result=act(s,eq);
  assert.ok(result.ok);
  assert.equal(result.created.length,9);
  assert.deepEqual(s.constructionPlans.plans.map(p=>p.building),
    ['climate','scrubber','bunk','bunk','gasVent','cable','gasPipe','floor','gasTank']);
  assert.deepEqual(totalResources(s),before);
  assert.equal(view(s).status,'pending');
  assert.equal(act(s,eq).ok,false);
});

test('a finished layout has one connected circuit, a sealed cabin and a separate exposed tank floor',()=>{
  const s=createGame(), site=s.sites.wreck, shell=view(s);
  place(s,shell);
  const equipment=view(s);
  place(s,equipment);
  assert.equal(view(s).status,'installed');
  assert.equal(view(s).proposal,null);
  assert.equal(site.rooms.length,2);
  const cabin=site.rooms.find(r=>r.volume===5);
  assert.ok(cabin.sealed);
  assert.equal(cabin.pressure,0);
  assert.equal(site.rooms.find(r=>r.volume===1).sealed,false);
  const active=site.tiles.filter(t=>['climate','scrubber','gasVent','solar'].includes(t.building));
  assert.equal(active.length,5);
  assert.ok(active[0].circuit);
  assert.equal(new Set(active.map(t=>t.circuit)).size,1);
});

test('an isolated supply line can be recognized but the planner never joins an unfinished foreign line',()=>{
  const s=createGame(), shell=view(s);
  place(s,shell);
  const eq=view(s), pipe=tile(s,find(eq,'gasPipe'));
  pipe.pipe=newPipe();
  assert.equal(view(s).status,'blocked');
  assert.equal(act(s,eq).reason,'cabin_changed');
  const vent=tile(s,find(eq,'gasVent'));
  vent.building='gasVent';
  assert.equal(view(s).status,'blocked');
  const tank=tile(s,find(eq,'gasTank'));
  Object.assign(tank,{terrain:'floor',building:'gasTank'});
  assert.equal(view(s).status,'ready');
  assert.deepEqual(view(s).proposal.placements.map(p=>p.building),['climate','scrubber','bunk','bunk','cable']);
});
