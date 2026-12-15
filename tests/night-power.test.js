import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, serialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { nightPowerPlans } from '../src/night-power.js';
import { constructionPlanGroup } from '../src/construction-plans.js';
import { refreshPower } from '../src/power.js';
import { totalResources } from '../src/inventory.js';
import { startRecording, stopRecording, exportRecording, observe } from '../src/telemetry.js';

// Synthetic live networks isolate sizing and order admission. The measured
// supply trip uses ordinary plans, material custody and paid construction.
function fixture() {
  const s = createGame(74219), site = s.sites.wreck;
  const install = (x,y,building) => Object.assign(at(site,x,y), {terrain:'floor', building, hp:100});
  const source = install(5,10,'solar'), bank = install(5,11,'battery'), load = install(6,11,'scrubber');
  const refresh = () => refreshPower(s,site);
  refresh();
  const view = () => nightPowerPlans(s,site.id).find(v => v.circuit === load.circuit);
  return { s, site, source, bank, load, install, refresh, view };
}
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const argsFor = view => ({site:'wreck',circuit:view.circuit,proposal:view.proposal.key});
const act = (s,args) => executeAction(s,'construction.power.plan',args,'test');

test('full-cycle sizing uses the local day, solar exposure and demand independently of present charge', () => {
  const { s, source, bank, refresh, view } = fixture();
  const baseline = view();
  assert.deepEqual([baseline.requiredKJ,baseline.capacityKJ,baseline.storageGapKJ,baseline.harvestGapKJ], [240,120,120,20]);
  assert.deepEqual([baseline.arraysNeeded,baseline.banksNeeded], [1,1]);
  assert.deepEqual(baseline.proposal.cost, {alloy:10,components:1});
  assert.deepEqual(baseline.proposal.placements.map(p=>[p.building,p.floor]), [['battery',true],['solar',false]]);
  s.tick = 295;
  bank.charge = 120;
  refresh();
  assert.equal(source.powerStatus,'No sunlight');
  assert.deepEqual(view(),baseline);
  source.hp = 50;
  refresh();
  assert.equal(view().solarKW,2);
  assert.equal(view().harvestGapKJ,460);
  bank.hp = 1;
  refresh();
  assert.equal(view().capacityKJ,16);
  assert.equal(view().banksNeeded,2);
  assert.equal(view().proposal.placements.filter(p=>p.building==='battery').length,1);
});

test('sizing keeps isolated banks separate and excludes cells that would bridge to them', () => {
  const { s, site, view, install, refresh } = fixture();
  const first = view().proposal.placements[0];
  assert.deepEqual([first.x,first.y],[4,10]);
  const isolated = install(4,9,'battery');
  isolated.charge = 120;
  refresh();
  const plan = view();
  assert.notEqual(plan.circuit,isolated.circuit);
  assert.equal(plan.storageGapKJ,120);
  assert.ok(plan.proposal.placements.every(t => t.x!==4 || t.y!==10));
  assert.equal(nightPowerPlans(s,site.id).length,1);
  assert.deepEqual(nightPowerPlans(s,'surface'),[]);
  assert.deepEqual(nightPowerPlans(s,'missing'),[]);
});

test('a spare floor avoids duplicate cost and a sufficient circuit offers no new work', () => {
  const { site, view, install, refresh } = fixture();
  at(site,4,10).terrain = 'floor';
  install(6,10,'solar');
  refresh();
  const plan = view();
  assert.equal(plan.harvestGapKJ,0);
  assert.deepEqual(plan.proposal.cost,{alloy:4,components:1});
  assert.deepEqual(plan.proposal.placements,[{x:4,y:10,z:0,building:'battery',floor:false}]);
  install(4,10,'battery');
  refresh();
  assert.equal(view().status,'covered');
  assert.equal(view().proposal,null);
});

test('player and agent queue identical unpaid work with typed plans and detached observations', () => {
  const {s:player,view} = fixture(), {s:agent} = fixture();
  const api = createAgentInterface(()=>agent);
  const summary = api.observe().entities['site:wreck'].derived.nightPower[0];
  assert.deepEqual(summary,view());
  const args = argsFor(summary);
  summary.proposal.placements.length = 0;
  assert.equal(api.observe().entities['site:wreck'].derived.nightPower[0].proposal.placements.length,2);
  const stock = totalResources(player), next = player.nextId, rng = player.rng;
  startRecording(player);
  const result=controlBindings(()=>player).planNightPower(player,args.site,args.circuit,args.proposal);
  assert.ok(result.ok);
  assert.deepEqual(result.created,[0,1,2].map(n=>'construction-plan-'+(next+n)));
  assert.deepEqual(api.act('construction.power.plan',args),result);
  assert.equal(digest(player),digest(agent));
  assert.deepEqual(totalResources(player),stock);
  assert.equal(player.rng,rng);
  assert.equal(player.jobs.length,0);
  assert.deepEqual(player.constructionPlans.plans.map(p=>p.building),['floor','battery','solar']);
  assert.equal(view().status,'pending');
  assert.equal(stopRecording(player).reason,'stopped');
  const rows=exportRecording(player).trim().split('\n').map(JSON.parse);
  const events=rows.filter(r=>r.event).map(r=>r.event);
  const issued=events.find(e=>e.id==='construction.power.planned');
  assert.deepEqual(issued.created,result.created);
  assert.equal(issued.entity,'site:wreck');
  assert.deepEqual(issued.cost,{alloy:10,components:1});
  assert.equal(events.filter(e=>e.id==='construction.plan.created').length,3);
  assert.equal(events.filter(e=>e.id==='construction.foundation.planned').length,1);
  assert.ok(rows.some(r=>r.action?.source==='player' && r.action.id==='construction.power.plan'));
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='power_planning')));
  assert.ok(!observe(player).entities['site:wreck'].derived.nightPower[0].proposal);
  const after=digest(player);
  assert.equal(act(player,args).ok,false);
  assert.equal(digest(player),after);
});

test('wrong circuit, forged or stale offer and invalid argument shapes reject without changing the colony', () => {
  const { s, site, view } = fixture();
  const proposal = view(), args = argsFor(proposal), before = digest(s);
  for (const patch of [{site:'surface'},{site:'missing'},{circuit:'other'},{proposal:'changed'},
    {proposal:null},{proposal:{}},{x:5},{commit:true},{proposal:undefined}]) {
    assert.equal(act(s,{...args,...patch}).ok,false);
    assert.equal(digest(s),before);
  }
  const first = proposal.proposal.placements[0];
  at(site,first.x,first.y).liquid = 1;
  assert.notEqual(view().proposal.key,args.proposal);
  const after = digest(s);
  assert.equal(act(s,args).reason,'night_power_changed');
  assert.equal(digest(s),after);
});

test('late failure in a group spends no IDs, inserts no floors and emits no plan events', () => {
  const {s,view} = fixture(), {placements} = view().proposal;
  const before = digest(s);
  startRecording(s);
  const bad = [placements[0],{...placements[1],x:4,y:11}]; // Occupied landing dock.
  assert.equal(constructionPlanGroup(s,'wreck',bad,true).ok,false);
  assert.equal(digest(s),before);
  assert.equal(stopRecording(s).reason,'stopped');
  assert.ok(!exportRecording(s).includes('construction.plan.created'));
  const args = argsFor(view());
  s.nextId=Number.MAX_SAFE_INTEGER-2;
  const limit = digest(s);
  assert.equal(view().status,'blocked');
  assert.equal(act(s,args).ok,false);
  assert.equal(digest(s),limit);
});

test('construction capacity applies to the entire group and a standing job suppresses duplicates', () => {
  const {s,view} = fixture();
  const args = argsFor(view());
  s.constructionPlans={schema:1,plans:Array.from({length:254},(_,i)=>({id:'construction-plan-'+(i+10),site:'surface'}))};
  s.nextId=300;
  const before=digest(s);
  assert.equal(view().status,'blocked');
  assert.equal(act(s,args).ok,false);
  assert.equal(digest(s),before);
  delete s.constructionPlans;
  s.jobs.push({site:'wreck',kind:'build',building:'solar',x:5,y:9,z:0});
  assert.equal(view().status,'pending');
  assert.equal(view().proposal,null);
});
