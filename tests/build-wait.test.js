import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createGame,serialize,at,recall,startSupplyRun,step} from '../src/simulation.js';
import {controlBindings,createAgentInterface,executeAction} from '../src/controls.js';
import {configureSupplyPolicy} from '../src/supply-policies.js';
import {supplyRunEvent,supplyRunStatus,updateSupplyRun} from '../src/supply-runs.js';
import {startRecording,exportRecording,stopRecording,systemFor} from '../src/telemetry.js';
import {add,extract,totalResources} from '../src/inventory.js';
import {currentOutpost} from './helpers/current-outpost.js';

const fresh = () => createGame(74219,{regionSchema:2});
const crewIds=['crew-2','crew-4'];
const direct={site:'wreck',crewIds,items:{alloy:1}};
const config={site:'wreck',crewIds,targets:{alloy:1},homeReserve:{},interval:12,enabled:true};
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const act = (s,id,args) => {
  const r=executeAction(s,id,args,'player');
  assert.ok(r.ok,r.message);
};
const ops={recall};

test('optional duration is bounded and identical through the direct, player and agent commands',()=>{
  const s=fresh(),agent=fresh(),before=digest(s);
  for(const bad of [null,.2,-1,241,'36',false]){
    assert.equal(executeAction(s,'supply.start',{...direct,buildWait:bad},'test').ok,false);
    assert.equal(executeAction(s,'supply.policy.configure',{...config,buildWait:bad},'test').ok,false);
    assert.equal(startSupplyRun(s,'wreck',crewIds,direct.items,undefined,undefined,bad).code,'invalid_build_wait');
    assert.equal(configureSupplyPolicy(s,'wreck',crewIds,direct.items,{},12,true,false,undefined,0,false,false,bad).code,'invalid_build_wait');
    assert.equal(digest(s),before);
  }
  assert.ok(controlBindings(()=>s).startSupplyRun(s,'wreck',crewIds,direct.items,undefined,undefined,240).ok);
  assert.ok(createAgentInterface(()=>agent).act('supply.start',{...direct,buildWait:240}).ok);
  assert.equal(s.supplyRun.buildWait,240);
  assert.equal(digest(s),digest(agent));
  const zero=fresh(),missing=fresh();
  act(zero,'supply.start',{...direct,buildWait:0});
  act(missing,'supply.start',direct);
  assert.equal(digest(zero),digest(missing));
  assert.ok(!Object.hasOwn(zero.supplyRun,'buildWait'));
});

test('the booking owns its duration across standing order edits and removal',()=>{
  const s=fresh();
  act(s,'supply.policy.configure',{...config,buildWait:36});
  step(s);
  assert.equal(s.supplyRun.buildWait,36);
  const p=s.supplyPolicies.orders[0];
  assert.equal(p.runId,s.supplyRun.id);
  act(s,'supply.policy.configure',{...config,buildWait:1});
  assert.equal(p.buildWait,1);
  assert.equal(s.supplyRun.buildWait,36);
  act(s,'supply.policy.configure',config);
  assert.ok(!Object.hasOwn(p,'buildWait'));
  act(s,'supply.policy.remove',{policy:p.id});
  assert.equal(s.supplyRun.buildWait,36);
});

// Fixture boundary immediately after a physical unload, before the supply
// controller receives its completion event. All stock comes from this colony.
function arrived({wait=8,plan='floor',returns=false}={}) {
  const s=currentOutpost(),dock=at(s.sites.wreck,4,11);
  s.tick=10;
  const run=s.supplyRun={id:'supply-'+s.nextId++,site:'wreck',phase:'unloading',jobId:'job-'+s.nextId++,
    crewIds:[...s.mission.crew],items:{alloy:1},createdAt:0,updatedAt:8,loadedAt:1,deliveredAt:null,returnedAt:null,reason:null};
  if(wait)run.buildWait=wait;
  if(returns)run.returnFreight={items:{components:1},loadedAt:null,deliveredAt:null};
  add(dock.imports,extract(at(s.sites.surface,8,10).stock,{alloy:1}));
  if(plan)act(s,'construction.plan',{site:'wreck',x:5,y:11,z:0,building:'floor'});
  if(plan==='paused')act(s,'construction.plan.enable',{plan:s.constructionPlans.plans[0].id,enabled:false});
  if(plan==='unfunded'){
    const storage=at(s.sites.surface,8,10).stock,pile=at(s.sites.wreck,8,10);
    add(storage,extract(dock.imports,{alloy:1}));add(storage,extract(pile.drop,{alloy:2}));
  }
  const deliver=()=>supplyRunEvent(s,'freight.unloaded',{entity:run.jobId,site:'site:wreck',cargo:{alloy:1}});
  return {s,run,deliver};
}

test('no stop on a default trip, absent work, paused work or an unfunded plan',()=>{
  for(const args of [{wait:0},{plan:null},{plan:'paused'},{plan:'unfunded'}]){
    const {s,run,deliver}=arrived(args);
    deliver();
    assert.equal(run.phase,'returning');
    updateSupplyRun(s,ops);
    assert.equal(s.mission.phase,'boarding');
  }
});

test('time counts from final freight, clears early and never spends reserved fuel during work',()=>{
  const {s,run,deliver}=arrived({returns:true});
  deliver();
  assert.equal(run.phase,'loading_return');
  s.tick+=4;
  run.jobId='job-'+s.nextId++;
  add(s.shuttle.freight,extract(at(s.sites.wreck,8,10).drop,{components:1}));
  const before=totalResources(s);
  supplyRunEvent(s,'freight.loaded',{entity:run.jobId,site:'site:wreck',cargo:{components:1}});
  const d=supplyRunStatus(s).constructionStop;
  assert.deepEqual([d.remaining,d.deadline,d.jobs.length,d.plans.length],[8,22,0,1]);
  d.plans.length=0;
  updateSupplyRun(s,ops);
  assert.equal(run.phase,'building');
  assert.equal(s.shuttle.supplies.fuel,1);
  assert.deepEqual(totalResources(s),before);
  act(s,'construction.plan.remove',{plan:s.constructionPlans.plans[0].id});
  updateSupplyRun(s,ops);
  assert.equal(s.mission.phase,'boarding');
  assert.equal(run.phase,'returning');
  assert.equal(s.shuttle.freight.components,1);
});

test('a deadline is inclusive for the last work tick, then recall occurs with a typed ending',()=>{
  const {s,run,deliver}=arrived();
  startRecording(s);
  deliver();
  s.tick=17;updateSupplyRun(s,ops);
  assert.equal(supplyRunStatus(s).constructionStop.remaining,1);
  s.tick=18;updateSupplyRun(s,ops);
  assert.equal(run.phase,'returning');assert.equal(s.mission.phase,'boarding');
  assert.equal(supplyRunStatus(s).constructionStop,undefined);
  const events=exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(r=>r.event?[r.event]:[]);
  stopRecording(s);
  assert.equal(events.find(e=>e.id==='supply.construction.started').deadline,18);
  assert.equal(events.find(e=>e.id==='supply.construction.ended').reason,'deadline');
  assert.equal(systemFor('colony',['derived','supplyRun','constructionStop','remaining']),'supply_construction');
});

test('safety recall, manual recall and cancellation retain their native ownership',()=>{
  for(const reason of ['safety_margin','manual','cancel']){
    const {s,run,deliver}=arrived();deliver();
    assert.equal(run.phase,'building');
    if(reason==='safety_margin')assert.ok(recall(s,reason).ok);
    else act(s,reason==='manual'?'expedition.recall':'supply.cancel',{});
    assert.equal(run.phase,reason==='safety_margin'?'returning':reason==='manual'?'interrupted':'cancelled');
    assert.equal(s.mission.phase,reason==='cancel'?'working':'boarding');
    assert.equal(run.deliveredAt,10);
    assert.equal(run.returnedAt,null);
  }
});
