import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, serialize, deserialize, step, loadFreight } from '../src/simulation.js';
import { executeAction, controlBindings, createAgentInterface } from '../src/controls.js';
import { startRecording, stopRecording, exportRecording, observe } from '../src/telemetry.js';
import { freightReserved, flightSuitStatus, flightAirStatus } from '../src/freight.js';
import { flightSuitQuote } from '../src/flight-suits.js';
import { departureTarget, refillMix } from '../src/preflight.js';
import { breatheBatch } from '../src/atmosphere.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { currentOutpost } from './helpers/current-outpost.js';

const fresh = () => createGame(74219, { regionSchema:2 });
const depot = s => at(s.sites.surface,8,10);
const manifest = {air:10, food:4, water:2, alloy:2};
const plan = (changes = {}) => ({crewIds:['crew-0','crew-6'], exposureTicks:40, homeAirMinimum:18, ...changes});
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-8, a+' != '+b);
function stocked() {
  const s = fresh();
  add(s.shuttle.supplies, extract(depot(s).stock,{air:9}));
  syncResources(s);
  return s;
}
function act(s,id,args) {
  const r = executeAction(s,id,args,'test');
  assert.ok(r.ok,id+' '+r.message);
  return r;
}

test('forecast matches native suit work, refilling at the actual oxygen fraction, with capped depletion', () => {
  const s=stocked(), crew=[s.crew[0],s.crew[6]];
  const quote=flightSuitQuote([100,100],40);
  assert.deepEqual(quote.projectedOxygen,[96,96]);
  assert.equal(quote.currentTarget,10);
  assert.equal(quote.target,14);
  for(const c of crew) Object.assign(c,{x:16,y:11,job:'working'});
  for(let i=0;i<40;i++) breatheBatch(s.sites.surface,crew);
  crew.forEach((c,i)=>close(c.oxygen,quote.projectedOxygen[i]));
  close(refillMix(crew),quote.refillProjected);
  assert.equal(departureTarget(s,'wreck',crew).air,quote.target);
  assert.deepEqual(flightSuitQuote([4,56],600).projectedOxygen,[0,0]);
  assert.equal(flightSuitQuote([98.8,98.8],0).target,12);
  assert.equal(flightSuitQuote([99],0).currentTarget,11);
});

test('the agent quote is detached and both control paths make the same funded order without selecting passengers', () => {
  const a=stocked(), b=stocked(), api=createAgentInterface(()=>b), before=digest(b), initial=totalResources(b);
  const p=plan(), quote=api.previewFlightSuits(manifest,p);
  assert.deepEqual(quote,flightSuitStatus(a,manifest,p));
  assert.equal(quote.ok,true);
  assert.deepEqual([quote.aboard,quote.topUp,quote.required,quote.shortfall],[9,5,15,0]);
  quote.oxygen[0]=0;
  quote.projectedOxygen[1]=0;
  assert.equal(digest(b),before);
  const result=controlBindings(()=>a).loadFreight(a,manifest,'surface',true,p);
  assert.ok(result.ok,result.message);
  assert.deepEqual(api.act('freight.load',{items:manifest,topUpAir:true,suitPlan:p}),result);
  assert.equal(digest(a),digest(b));
  assert.deepEqual(totalResources(b),initial);
  assert.equal(freightReserved(a),18);
  assert.equal(b.departure,null);
  assert.equal(b.mission,null);
  assert.equal(b.shuttle.supplies.air,9);
  assert.equal(depot(b).stock.air,quote.homeAirAfter);
  const job=b.jobs.find(j=>j.id===result.job);
  assert.deepEqual(job.flightSuitPlan,{...p,oxygen:[100,100]});
  assert.equal(job.cost.air,15);
  assert.equal(job.flightAir,5);
  p.crewIds.pop();
  assert.equal(job.flightSuitPlan.crewIds.length,2);
});

test('the home minimum protects reachable unclaimed air exactly once, including a locked depot floor', () => {
  const s=stocked(), t=depot(s);
  act(s,'depot.reserve',{site:'surface',x:8,y:10,resource:'air',minimum:t.stock.air-35.25});
  s.crew[2].intent={type:'haul',source:'stock',target:{x:8,y:10,z:0},items:{air:2},destination:{kind:'input',target:{x:7,y:7,z:0}}};
  const p=plan({homeAirMinimum:18.25}), before=digest(s);
  const quote=flightSuitStatus(s,manifest,p);
  assert.deepEqual([quote.reachable,quote.required,quote.homeAirAfter,quote.shortfall],[33.25,15,18.25,0]);
  const tooMuch=plan({homeAirMinimum:18.251});
  close(flightSuitStatus(s,manifest,tooMuch).shortfall,.001);
  const refused=executeAction(s,'freight.load',{items:manifest,topUpAir:true,suitPlan:tooMuch},'test');
  assert.equal(refused.reason,'home_air_minimum');
  assert.equal(digest(s),before);
  act(s,'freight.load',{items:manifest,topUpAir:true,suitPlan:p});
  assert.equal(flightAirStatus(s).reachable,18.25);
  assert.equal(s.crew[2].intent.items.air,2);
});

test('invalid plans, incompatible flags, disabled travelers and unknown crew never reserve cargo', () => {
  const s=stocked();s.crew[3].health=0;
  const before=digest(s);
  for(const change of [{crewIds:[]},{crewIds:['crew-1','crew-1']},{crewIds:['crew-0','crew-1','crew-2']},
    {crewIds:['crew-3']},{crewIds:['crew-51']},{exposureTicks:-1},{exposureTicks:601},{exposureTicks:1.1},
    {homeAirMinimum:-1},{homeAirMinimum:1000.01},{homeAirMinimum:null},{homeAirMinimum:'4'},{extra:1}]){
    const p=plan(change);
    assert.equal(executeAction(s,'freight.load',{items:manifest,topUpAir:true,suitPlan:p},'test').ok,false);
    assert.equal(loadFreight(s,manifest,'surface',true,p).ok,false);
  }
  assert.equal(executeAction(s,'freight.load',{items:manifest,suitPlan:plan()},'test').reason,'suit_plan_top_up');
  assert.equal(executeAction(s,'freight.load',{items:manifest,topUpAir:true,suitPlan:{}},'test').ok,false);
  assert.equal(digest(s),before);
  const remote=currentOutpost(), prior=digest(remote);
  assert.equal(executeAction(remote,'freight.load',{site:'wreck',items:manifest,topUpAir:true,suitPlan:plan()},'test').ok,false);
  assert.equal(flightSuitStatus(remote,manifest,plan({crewIds:['crew-2']})).ok,false);
  assert.equal(digest(remote),prior);
});

test('partial suits are repriced on submission and the paid snapshot stays fixed through cancellation', () => {
  const s=stocked(), p=plan({crewIds:['crew-0'],exposureTicks:0});
  const a=flightSuitStatus(s,manifest,p);
  assert.equal(a.topUp,1);
  s.crew[0].oxygen=91;
  const next=flightSuitStatus(s,manifest,p);
  assert.equal(next.topUp,6);
  startRecording(s);
  const {job:id}=act(s,'freight.load',{items:manifest,topUpAir:true,suitPlan:p});
  const job=s.jobs.find(j=>j.id===id);
  const status=observe(s).entities['site:surface'].derived.flightAir;
  assert.equal(status.target,15);
  assert.equal(status.inProgress,6);
  assert.equal(status.topUp,0);
  assert.deepEqual(status.suitPlan.oxygen,[91]);
  status.suitPlan.oxygen[0]=88;
  assert.deepEqual(job.flightSuitPlan.oxygen,[91]);
  act(s,'job.cancel',{job:id});
  assert.equal(flightAirStatus(s).inProgress,0);
  assert.equal(s.shuttle.supplies.air,9);
  assert.equal(depot(s).stock.air,a.reachable);
  assert.equal(stopRecording(s).reason,'stopped');
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  const events=rows.filter(r=>r.event?.id==='freight.suit_air.reserved').map(r=>r.event);
  assert.equal(events.length,1);
  assert.deepEqual([events[0].entity,events[0].target,events[0].flightAir,events[0].cargoAir],[id,15,6,10]);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='flight_service')));
});

test('actual hauling and reload deliver exactly the paid service allowance even after the planning crew recover', () => {
  let s=stocked();
  s.crew[0].oxygen=90;
  const p=plan({crewIds:['crew-0'],exposureTicks:10});
  const quote=flightSuitStatus(s,{air:4},p);
  const {job:id}=act(s,'freight.load',{items:{air:4},topUpAir:true,suitPlan:p});
  assert.equal(quote.target,16);
  const original=structuredClone(s.jobs.find(j=>j.id===id).flightSuitPlan);
  let reloaded=false;
  for(let i=0;i<120 && s.jobs.some(j=>j.id===id);i++){
    step(s);
    const job=s.jobs.find(j=>j.id===id);
    if(job) assert.deepEqual(job.flightSuitPlan,original);
    if(!reloaded && s.crew.some(c=>c.delivery?.job===id && c.carry?.air)){
      const prev=digest(s);s=deserialize(serialize(s));assert.equal(digest(s),prev);reloaded=true;
    }
  }
  assert.ok(reloaded);
  assert.ok(s.crew[0].oxygen>90);
  assert.equal(s.shuttle.supplies.air,16);
  assert.equal(s.shuttle.freight.air,4);
  assert.equal(freightReserved(s),0);
  assert.equal(s.departure,null);
  assert.equal(digest(deserialize(serialize(s))),digest(s));
});
