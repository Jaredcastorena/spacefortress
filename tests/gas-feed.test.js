import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, serialize } from '../src/simulation.js';
import { neighbors } from '../src/geometry.js';
import { updateRooms } from '../src/atmosphere.js';
import { gasFeedPlans } from '../src/gas-feed.js';
import { newPipe } from '../src/gas-networks.js';
import { refreshPower } from '../src/power.js';
import { constructionPlanGroup } from '../src/construction-plans.js';
import { totalResources } from '../src/inventory.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { startRecording, stopRecording, exportRecording, observe } from '../src/telemetry.js';

// The door is the only route into the compartment. The solar array is two
// hexes from the empty interior and needs a cable on the door.
function fixture() {
  const s = createGame(74219), site = s.sites.wreck;
  const cell = (x,y) => at(site,x,y);
  const inside = Object.assign(cell(10,8), {terrain:'floor',building:null});
  for (const [x,y] of neighbors(10,8)) Object.assign(cell(x,y), {terrain:'deck',building:'wall',hp:100});
  const door = Object.assign(cell(10,9), {building:'door',doorMode:'auto',doorUntil:0});
  const source = Object.assign(cell(10,10), {terrain:'deck',building:'solar',hp:100});
  updateRooms(site);
  const refresh = () => refreshPower(s,site);
  refresh();
  const view = () => gasFeedPlans(s,site.id)[0];
  return {s,site,cell,inside,door,source,view,refresh};
}
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const argsFor = v => ({site:'wreck',room:v.room,proposal:v.proposal.key});
const act = (s,args) => executeAction(s,'construction.gas.plan',args,'test');

test('a remote sealed room offers a detached line on one circuit, preferring an existing cable', () => {
  const {s,site,door,view,source,refresh} = fixture();
  const before = digest(s);
  assert.deepEqual(gasFeedPlans(s,'surface'),[]);
  assert.deepEqual(gasFeedPlans(s,'missing'),[]);
  const offer = view();
  assert.equal(offer.room,'room:wreck:10,8');
  assert.equal(offer.proposal.circuit,source.circuit);
  assert.equal(offer.demandKW,2);
  assert.deepEqual(offer.proposal.cost,{alloy:13,components:2});
  assert.ok(offer.proposal.steps > 0);
  assert.deepEqual(observe(s).entities['site:wreck'].derived.gasFeeds,[offer]);
  offer.anchor.x = 0;
  offer.proposal.placements.length = 0;
  assert.equal(view().anchor.x,10);
  assert.equal(view().proposal.placements.length,4);
  assert.equal(digest(s),before);
  door.cable = {enabled:true,hp:100};
  refresh();
  const {placements,cost} = view().proposal;
  assert.deepEqual(placements.map(p=>p.building),['gasVent','gasPipe','gasTank']);
  assert.deepEqual(cost,{alloy:12,components:2});
  assert.equal(site.rooms.length,1);
});

test('players and agents queue ordinary unpaid work with a foundation and a single typed room event', () => {
  const {s,view} = fixture(), {s:other} = fixture(), api = createAgentInterface(()=>other);
  const offer = view(), args = argsFor(offer), stock = totalResources(s), rng = s.rng;
  startRecording(s);
  const result = controlBindings(()=>s).planGasFeed(s,args.site,args.room,args.proposal);
  assert.ok(result.ok);
  assert.deepEqual(api.act('construction.gas.plan',args),result);
  assert.equal(digest(s),digest(other));
  assert.deepEqual(result.cost,offer.proposal.cost);
  assert.equal(s.rng,rng);
  assert.deepEqual(totalResources(s),stock);
  assert.equal(s.jobs.length,0);
  const plans = s.constructionPlans.plans;
  assert.deepEqual(plans.map(p=>p.id),result.created);
  assert.deepEqual(plans.map(p=>p.building),['gasVent','gasPipe','floor','gasTank','cable']);
  assert.ok(plans.every(p=>p.site==='wreck' && p.enabled));
  assert.equal(view().status,'planned');
  assert.equal(view().proposal,null);
  assert.equal(act(s,args).reason,'gas_feed_changed');
  assert.equal(digest(s),digest(other));
  assert.equal(stopRecording(s).reason,'stopped');
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse);
  const events = rows.filter(r=>r.event).map(r=>r.event);
  const issued = events.filter(e=>e.id==='construction.gas.planned');
  assert.equal(issued.length,1);
  assert.equal(issued[0].entity,offer.room);
  assert.deepEqual(issued[0].placements,offer.proposal.placements);
  assert.deepEqual(issued[0].created,result.created);
  assert.deepEqual(issued[0].cost,result.cost);
  assert.equal(events.filter(e=>e.id==='construction.plan.created').length,5);
  assert.equal(events.filter(e=>e.id==='construction.foundation.planned').length,1);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='gas_planning')));
});

test('changed power, room, placements or invalid arguments cannot apply a stale offer', () => {
  const {s,view,door,refresh} = fixture(), args = argsFor(view());
  const before = digest(s);
  for (const bad of [{...args,room:'room:wreck:9,8'},{...args,proposal:args.proposal+' '},
    {...args,site:'surface'},{...args,proposal:[]},{...args,free:true}]) {
    assert.equal(act(s,bad).ok,false);
    assert.equal(digest(s),before);
  }
  door.cable = {enabled:true,hp:100};
  refresh();
  assert.equal(view().status,'ready');
  const after = digest(s);
  assert.equal(act(s,args).reason,'gas_feed_changed');
  assert.equal(digest(s),after);
});

test('a newly opened seal is measured without mutating the last room reading', () => {
  const {s,site,door,view} = fixture(), args = argsFor(view());
  door.doorMode = 'open';
  assert.ok(site.rooms[0].sealed);
  const before = digest(s);
  assert.match(view().message,/vacuum/);
  assert.equal(act(s,args).reason,'gas_feed_changed');
  assert.equal(digest(s),before);
  assert.ok(site.rooms[0].sealed);
});

test('lost dock, airlock ownership, neighboring gas, pending utility work and circuit protection block a line', () => {
  const {s,site,door,inside,view} = fixture(), dock = site.tiles.find(t=>t.building==='dock');
  for (const [tile,k,v] of [[dock,'hp',0],[inside,'airlockOwner','a'],[door,'pipe',newPipe()],
    [door,'protection',{enabled:true}],[inside,'liquid',1]]) {
    const previous = tile[k];
    tile[k] = v;
    assert.equal(view().status,'blocked',k);
    tile[k] = previous;
  }
  assert.equal(view().status,'ready');
  s.constructionPlans = {schema:1,plans:[{site:'wreck',x:door.x,y:door.y,z:0,building:'gasPipe'}]};
  assert.equal(view().status,'blocked');
  s.constructionPlans.plans.length = 0;
  inside.building = 'gasVent';
  assert.equal(view().status,'installed');
  assert.equal(view().proposal,null);
});

test('a late cable failure spends no IDs and queues no floor, vent or tank', () => {
  const {s,view} = fixture(), offer = view();
  s.nextId = Number.MAX_SAFE_INTEGER - 4;
  const before = digest(s);
  startRecording(s);
  const result = constructionPlanGroup(s,'wreck',offer.proposal.placements,true);
  assert.equal(result.code,'construction_plan_limit');
  assert.equal(view().status,'blocked');
  assert.equal(act(s,argsFor(offer)).reason,'gas_feed_changed');
  assert.equal(digest(s),before);
  assert.equal(stopRecording(s).reason,'stopped');
  assert.ok(!exportRecording(s).includes('construction.plan.created'));
});
