import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { VERSION } from '../src/data.js';
import { totalResources } from '../src/inventory.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { jobSupplyAssistanceEnabled, jobSupplyStatus } from '../src/job-supply.js';
import { observe, startRecording, stopRecording, exportRecording, TELEMETRY_VERSION, systemFor } from '../src/telemetry.js';

const act=(s,id,args={})=>{const result=executeAction(s,id,args,'test');assert.equal(result.ok,true,`${id}: ${result.message}`);return result;};
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
function apply(observation,change) {
  if(!change.path.length){if(change.op==='remove')delete observation.entities[change.entity];else observation.entities[change.entity]=structuredClone(change.value);return;}
  let target=observation.entities[change.entity];for(const key of change.path.slice(0,-1))target=target[key];
  const key=change.path.at(-1);if(change.op==='remove')delete target[key];else target[key]=structuredClone(change.value);
}

test('shared supply assistance starts absent and player and agent controls preserve identical state',()=>{
  const player=createGame(74219),initial=serialize(player),agent=deserialize(initial),bindings=controlBindings(()=>player),api=createAgentInterface(()=>agent);
  assert.equal(VERSION,161);assert.equal(TELEMETRY_VERSION,108);
  assert.equal(Object.hasOwn(player,'jobSupplyAssistance'),false);assert.equal(jobSupplyAssistanceEnabled(player),false);
  assert.ok(api.actions().some(action=>action.id==='logistics.assistance'));
  assert.deepEqual(api.definitions().jobSupplies,{schema:1,defaultEnabled:false,ephemeralPickupPlanning:true,ordinaryHaulingWinsTies:true});
  const rules=api.definitions().jobSupplies;rules.defaultEnabled=true;assert.equal(api.definitions().jobSupplies.defaultEnabled,false);
  assert.equal(serialize(player),initial,'querying rules and policy never initializes saved fields');
  for(const enabled of [true,true,false,false]) {
    assert.equal(bindings.setJobSupplyAssistance(player,enabled).ok,true);
    assert.equal(api.act('logistics.assistance',{enabled}).ok,true);
    assert.equal(serialize(player),serialize(agent));assert.equal(Object.hasOwn(player,'jobSupplyAssistance'),enabled);
  }
  assert.equal(serialize(player),initial);assert.equal(player.tick,0);
});

test('supply assistance rejects malformed shared actions without changing inventories or saved state',()=>{
  const s=createGame(74219),before=serialize(s),resources=totalResources(s),rng=s.rng;startRecording(s);
  for(const args of [{},{enabled:null},{enabled:1},{enabled:'true'},{enabled:false,extra:1},{enabled:[]},{enabled:{}}]) {
    assert.equal(executeAction(s,'logistics.assistance',args,'test').ok,false);assert.equal(serialize(s),before);
  }
  const trace=rows(s);assert.equal(trace.filter(row=>row.event?.id==='logistics.job_supplies.changed').length,0);
  assert.deepEqual(totalResources(s),resources);assert.equal(s.rng,rng);assert.equal(s.tick,0);
});

test('paid job supply observations are detached and independently classified for future agents',()=>{
  const s=createGame(74219),result=act(s,'freight.load',{items:{alloy:12}}),job=s.jobs.find(j=>j.id===result.job),before=serialize(s);
  const view=observe(s),status=jobSupplyStatus(s,job);assert.equal(view.schemaVersion,108);
  assert.equal(view.entities.colony.derived.jobSupplyAssistance,false);assert.deepEqual(view.entities[job.id].derived.supplies,status);
  assert.equal(status.eligible,true);assert.equal(status.reserved.alloy,12);assert.deepEqual(status.carrierIds,[]);
  status.reserved.alloy=999;status.carrierIds.push('invented');view.entities[job.id].derived.supplies.reserved.alloy=998;view.entities.colony.derived.jobSupplyAssistance=true;
  assert.equal(serialize(s),before);assert.equal(jobSupplyStatus(s,job).reserved.alloy,12);
  assert.equal(systemFor('colony',['jobSupplyAssistance']),'job_supplies');
  assert.equal(systemFor('colony',['derived','jobSupplyAssistance']),'job_supplies');
  assert.equal(systemFor('job',['derived','supplies','reserved','alloy']),'job_supplies');
});

test('zero-tick assistance events reconstruct and replay exact changes while no-op settings emit nothing',()=>{
  const s=createGame(74219);act(s,'freight.load',{items:{alloy:12}});
  const initial=serialize(s),resources=totalResources(s),rng=s.rng;startRecording(s);
  for(const enabled of [false,true,true,false])act(s,'logistics.assistance',{enabled});
  stopRecording(s);const trace=rows(s),events=trace.flatMap(row=>row.event?[row.event]:[]).filter(event=>event.id==='logistics.job_supplies.changed');
  assert.equal(events.length,2);assert.deepEqual(events.map(({previous,next})=>({previous,next})),[{previous:false,next:true},{previous:true,next:false}]);
  const relevant=trace.flatMap(row=>row.changes||[]).filter(change=>change.path.includes('jobSupplyAssistance')||change.path.includes('supplies'));
  assert.ok(relevant.length>=4);assert.ok(relevant.every(change=>change.system==='job_supplies'));
  const reconstructed=structuredClone(trace[0].observation),replay=deserialize(initial);
  for(const row of trace.slice(1)){for(const change of row.changes||[])apply(reconstructed,change);if(row.kind==='action.requested')act(replay,row.action.id,row.action.args);}
  assert.equal(trace.filter(row=>row.kind==='action.requested').length,4);assert.ok(isDeepStrictEqual(reconstructed.entities,observe(s).entities));
  assert.equal(serialize(replay),serialize(s));assert.equal(serialize(s),initial);assert.deepEqual(totalResources(s),resources);assert.equal(s.rng,rng);assert.equal(s.tick,0);
});
