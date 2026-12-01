import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, executeAction, createAgentInterface } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { SUPPLY_RESOURCE_ORDER } from '../src/supply-stock.js';

const game=()=>createGame(74219,{regionSchema:2});
const request={site:'wreck',crewIds:['crew-2','crew-4'],targets:{air:2,water:2},homeReserve:{air:30,fuel:4},interval:60,enabled:false};
const hash=s=>createHash('sha256').update(serialize(s)).digest('hex');
const records=s=>exportRecording(s).trim().split('\n').map(JSON.parse);

test('standing player and agent configuration share rules, detached diagnostics and resource packing order',()=>{
  const player=game(),agent=game(),silent=game();startRecording(player);startRecording(agent);
  const bindings=controlBindings(()=>player),api=createAgentInterface(()=>agent);
  assert.equal(bindings.configureSupplyPolicy(player,request.site,request.crewIds,request.targets,request.homeReserve,request.interval,request.enabled).ok,true);
  assert.equal(api.act('supply.policy.configure',request).ok,true);
  assert.equal(executeAction(silent,'supply.policy.configure',request).ok,true);
  assert.equal(hash(player),hash(agent));assert.equal(hash(player),hash(silent));
  assert.equal(records(player).find(r=>r.kind==='action.requested').action.source,'player');
  assert.equal(records(agent).find(r=>r.kind==='action.requested').action.source,'agent');
  const view=observe(player),before=hash(player),definitions=api.definitions();
  assert.equal(view.schemaVersion,TELEMETRY_VERSION);
  assert.equal(view.entities.colony.derived.supplyPolicies.length,1);
  assert.deepEqual(definitions.supplyPolicies.resourceOrder,SUPPLY_RESOURCE_ORDER);
  definitions.supplyPolicies.resourceOrder.pop();
  view.entities.colony.supplyPolicies.orders[0].targets.air=999;
  view.entities.colony.derived.supplyPolicies[0].crewIds.pop();
  assert.equal(hash(player),before);
  assert.equal(api.definitions().supplyPolicies.resourceOrder.length,SUPPLY_RESOURCE_ORDER.length);
  assert.equal(hash(deserialize(serialize(player))),hash(player));
});

test('invalid standing changes and unknown policy controls reject atomically',()=>{
  const s=game();assert.equal(executeAction(s,'supply.policy.configure',request).ok,true);
  const before=hash(s);
  for(const args of [{...request,homeReserve:{fuel:-1}},{...request,interval:0},{...request,targets:{tools:0.5}},{...request,crewIds:['crew-2','crew-2']}]){
    assert.equal(executeAction(s,'supply.policy.configure',args).code,'invalid_arguments');assert.equal(hash(s),before);
  }
  assert.equal(executeAction(s,'supply.policy.enable',{policy:'unknown',enabled:true}).ok,false);
  assert.equal(executeAction(s,'supply.policy.remove',{policy:'unknown'}).ok,false);
  assert.equal(hash(s),before);
});

test('shared cancel stops an owned run and disables its policy once, with exact recorded replay',()=>{
  const s=game(),initial=serialize(s);startRecording(s,{maxRecords:1000,maxBytes:16000000});
  const act=(id,args={})=>{const result=executeAction(s,id,args);assert.equal(result.ok,true,`${id}: ${result.message}`);};
  act('supply.policy.configure',{...request,enabled:true});
  act('simulation.step',{ticks:1});
  const policy=s.supplyPolicies.orders[0];assert.ok(policy.runId,'first due assessment starts a native run');
  const job=s.supplyRun.jobId;
  act('supply.cancel');
  assert.equal(policy.enabled,false);assert.equal(policy.runId,null);assert.equal(policy.lastRun.phase,'cancelled');
  assert.equal(policy.completed,0);assert.ok(s.jobs.some(j=>j.id===job));
  const rows=records(s),events=rows.flatMap(r=>r.event?[r.event]:[]);
  assert.equal(rows.at(-1).active,true,'recording was not truncated');
  assert.equal(events.filter(e=>e.id==='supply.policy.run_finished').length,1);
  const replay=deserialize(initial);
  for(const row of rows)if(row.kind==='action.requested')assert.equal(executeAction(replay,row.action.id,row.action.args).ok,true);
  assert.equal(hash(replay),hash(s));assert.equal(hash(deserialize(serialize(s))),hash(s));
});
