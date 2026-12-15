import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, at, deserialize, serialize, order, step} from '../src/simulation.js';
import {executeAction, createAgentInterface} from '../src/controls.js';
import {dispatchDemand} from '../src/dispatch-demand.js';
import {inputBatchesWanted, productionBlock} from '../src/production.js';
import {lifeSupportSupplyDemand, workshopWaterDemand} from '../src/workshop-supplies.js';
import {initializeStorage, extract, add, syncResources} from '../src/inventory.js';
import {refreshPower} from '../src/power.js';
import {positionOf} from '../src/spatial.js';
import {startRecording, exportRecording, stopRecording} from '../src/telemetry.js';

const crewIds=['crew-2','crew-4'];
const policy={site:'wreck',crewIds,targets:{alloy:1},homeReserve:{},interval:20,enabled:true};
const farmOrder={site:'surface',x:7,y:9,z:0,mode:'dispatch',limit:0};
function command(s,id,args){
  const r=executeAction(s,id,args,'player');
  assert.ok(r.ok,r.message);
}
function reserve(s,resource,minimum){
  command(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource,minimum});
}
function fresh(){return createGame(74219,{regionSchema:2});}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const flight=s=>dispatchDemand(s,at(s.sites.surface,7,9));

test('a real standing reservation still requests food after a depot minimum changes',()=>{
  const s=fresh();
  command(s,'production.order',farmOrder);
  command(s,'supply.policy.configure',policy);
  const api=createAgentInterface(()=>s);
  startRecording(s);
  step(s);
  const run=s.supplyRun, farm=at(s.sites.surface,7,9);
  assert.equal(run.phase,'loading');
  assert.equal(flight(s).missing,0);
  reserve(s,'food',24);
  assert.equal(flight(s).busy,true);
  assert.equal(flight(s).missing,2);
  assert.equal(inputBatchesWanted(s,s.sites.surface,farm),1);
  const before=serialize(s);
  const view=api.observe();
  assert.equal(view.schemaVersion,108);
  const d=view.entities['tile:surface:7:9'].derived.production.dispatchDemand;
  assert.deepEqual(d.activeService,{runId:run.id,site:'wreck',phase:'loading',required:2,aboard:0,committed:0,remaining:2});
  d.activeService.required=99;
  assert.equal(flight(s).activeService.required,2);
  assert.ok(serialize(s)===before);
  const copy=deserialize(before);
  assert.ok(serialize(copy)===before);
  assert.deepEqual(flight(copy),flight(s));
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  stopRecording(s);
  assert.ok(rows.at(-1).active);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='flight_service'&&c.path.at(-1)==='activeService')));
});

test('policy edits do not retarget live passengers or pre-produce the next load',()=>{
  const s=fresh();
  command(s,'production.order',farmOrder);
  command(s,'supply.policy.configure',policy);
  step(s);
  reserve(s,'food',24);
  const p=s.supplyPolicies.orders[0], run=s.supplyRun;
  command(s,'supply.policy.configure',{...policy,targets:{food:99},crewIds:['crew-0','crew-1'],homeReserve:{food:90}});
  const d=flight(s);
  assert.deepEqual(run.crewIds,crewIds);
  assert.deepEqual([d.policyId,d.service,d.cargo,d.reserve,d.missing],[p.id,2,0,0,2]);
  command(s,'supply.policy.enable',{policy:p.id,enabled:false});
  assert.equal(flight(s).activeService,undefined);
  assert.equal(flight(s).missing,0);
  command(s,'supply.policy.enable',{policy:p.id,enabled:true});
  assert.equal(flight(s).missing,2);
  command(s,'supply.policy.remove',{policy:p.id});
  assert.equal(flight(s).activeService,undefined);
  assert.equal(run.phase,'loading');
  assert.equal(s.supplyRun.id,run.id);
});

// Prepared workstations and service jobs isolate physical ownership. No
// installation, travel or return is inferred from these fixtures.
function active(){
  const s=fresh(),site=s.sites.surface;
  function install(x,building,mode){
    const t=at(site,x,8);
    Object.assign(t,{building,terrain:'floor',hp:100,powered:true});
    delete t.machine;initializeStorage(t);
    command(s,'production.order',{site:'surface',...positionOf(t),mode,limit:0});
    return t;
  }
  const air=install(8,'atmosphere','air'), ice=install(9,'iceProcessor','water');
  command(s,'production.enable',{site:'surface',x:7,y:9,z:0,enabled:false});
  reserve(s,'air',160);reserve(s,'water',40);
  command(s,'supply.policy.configure',policy);
  const p=s.supplyPolicies.orders[0];
  const run=s.supplyRun={id:'supply-9',phase:'preparing',site:'wreck',crewIds:[...crewIds],items:{alloy:1}};
  p.runId=run.id;
  s.departure={site:'wreck',crew:[...crewIds],stage:'loading',target:{air:11,food:2,fuel:2}};
  return {s,site,air,ice,run,p,depot:at(site,8,10),d:()=>dispatchDemand(s,air)};
}

test('actual service parcels count once through source, hauler, staging and boarding',()=>{
  const {s,d}=active();
  s.shuttle.supplies={air:2.5};
  s.shuttle.freight={air:14};
  const job={id:'job-10',kind:'loadShuttle',site:'surface',x:16,y:11,z:0,
    sources:[{items:{air:4}}],materials:{air:1},cost:{air:5}};
  s.jobs.push(job);
  const c=s.crew[0];
  function check(aboard,committed,remaining){
    const demand=d();
    assert.deepEqual([demand.activeService.aboard,demand.activeService.committed,demand.target,demand.missing],
      [aboard,committed,remaining,remaining]);
  }
  check(2.5,5,3.5);
  c.carry=extract(job.sources[0].items,{air:4});c.delivery={kind:'job',job:job.id};
  check(2.5,5,3.5);
  c.delivery.job='other';check(2.5,1,7.5);
  add(job.materials,c.carry);c.delivery=c.carry=null;
  check(2.5,5,3.5);
  add(s.shuttle.supplies,job.materials);s.jobs.pop();check(7.5,0,3.5);
  s.shuttle.supplies.air=11;s.departure.stage='boarding';check(11,0,0);
  s.departure.target.air=13;check(11,0,2);
  s.shuttle.supplies.air=14;check(14,0,0);
});

test('service fuel excludes freight, quoted cost and unrelated work',()=>{
  const {s,site}=active();
  reserve(s,'fuel',14);
  const fuel=at(site,12,10);fuel.building='fuelSynthesizer';initializeStorage(fuel);
  s.shuttle.freight={fuel:4};
  s.shuttle.supplies={fuel:.5};
  const j={site:'surface',kind:'loadCargo',id:'job-10',x:16,y:11,z:0,cost:{fuel:4},materials:{fuel:.25},sources:[]};
  s.jobs.push(j);
  const forecast=()=>dispatchDemand(s,fuel);
  assert.equal(forecast().missing,1.5);
  j.kind='loadShuttle';
  assert.equal(forecast().missing,1.25);
  j.site='wreck';assert.equal(forecast().missing,1.5);
});

test('air for a live trip and scrubber refills drive distinct batches and upstream ice',()=>{
  const {s,site,air,ice,d}=active();
  s.shuttle.supplies={air:2.9871683460097245};
  const demand=()=>lifeSupportSupplyDemand(s,'surface',air);
  const flight=d().missing;
  close(flight,8.012831653990276);
  assert.equal(demand().requests,10);
  close(demand().missing,10+flight);
  assert.equal(inputBatchesWanted(s,site,air),2);
  assert.equal(workshopWaterDemand(s,'surface',ice).requests,2);
  assert.equal(inputBatchesWanted(s,site,ice),1);
  air.machine.input={water:2};
  assert.ok(order(s,'surface',air.x,air.y,'operate','atmosphere',0).ok);
  assert.equal(d().promised,10);
  assert.equal(d().missing,0);
  close(demand().missing,flight);
  assert.equal(productionBlock(s,site,air),null);
  assert.equal(at(site,8,10).stock.air,160);
});

test('unrelated travel, disabled orders, different crew and later stages suspend the forecast',()=>{
  const {s,p,run,d}=active();
  assert.equal(d().target,11);
  const quiet=()=>{const f=d();assert.equal(f.target,0);assert.equal(f.activeService,undefined);};
  p.enabled=false;quiet();p.enabled=true;
  p.runId=null;quiet();p.runId=run.id;
  s.departure.crew.reverse();quiet();s.departure.crew.reverse();
  s.departure.site='comet';quiet();s.departure=null;
  p.crewIds=['crew-0','crew-1'];
  assert.equal(d().target,10);
  s.crew.find(c=>c.id===crewIds[0]).oxygen=80;
  assert.ok(d().target>10);
  s.mission={site:'wreck'};quiet();s.mission=null;
  for(const phase of ['outbound','unloading','loading_return','returning','unloading_home','complete','cancelled','interrupted']){
    run.phase=phase;quiet();
  }
});

test('a pre-141 standby preview validates before service demand wakes the farm without spending power',()=>{
  const s=fresh(),site=s.sites.surface,farm=at(site,7,9),depot=at(site,8,10);
  command(s,'production.order',farmOrder);
  command(s,'production.standby',{site:'surface',x:7,y:9,z:0,enabled:true});
  command(s,'supply.policy.configure',policy);
  step(s);
  reserve(s,'food',24);
  // Prepare the old forecast using the same owners and legacy power rules.
  add(farm.machine.input,extract(depot.stock,{water:1,fertilizer:.25}));
  syncResources(s);
  s.version=140;
  refreshPower(s,site,false);
  assert.equal(farm.powerStatus,'Workshop standby');
  const before=serialize(s),forged=JSON.parse(before);
  forged.sites.surface.power.demand+=2;
  assert.throws(()=>deserialize(JSON.stringify(forged)),/power/i);
  const migrated=deserialize(before),home=migrated.sites.surface;
  assert.equal(migrated.version,161);
  assert.equal(at(home,7,9).powerStatus,'Powered');
  assert.equal(home.power.demand,site.power.demand+2);
  assert.deepEqual(migrated.resources,s.resources);
  assert.deepEqual(home.energy,site.energy);
  assert.deepEqual(home.thermal,site.thermal);
  assert.equal(migrated.tick,s.tick);
  assert.equal(migrated.rng,s.rng);
  assert.equal(flight(migrated).missing,2);
  assert.ok(serialize(deserialize(serialize(migrated)))===serialize(migrated));
});
