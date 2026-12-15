import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { configureSupplyPolicy } from '../src/supply-policies.js';
import { validateSupplyPolicies } from '../src/supply-policy-persistence.js';
import { dispatchDemand } from '../src/dispatch-demand.js';
import { lifeSupportSupplyDemand } from '../src/workshop-supplies.js';
import { supplyPolicyBudget } from '../src/supply-stock.js';
import { initializeStorage, add, extract, totalResources } from '../src/inventory.js';
import { inputBatchesWanted } from '../src/production.js';
import { systemFor, startRecording, exportRecording, stopRecording } from '../src/telemetry.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const configure = 'supply.policy.configure';
const schedule = { site:'wreck', crewIds:['crew-2','crew-4'], targets:{ air:18 }, homeReserve:{ air:30, food:8, fuel:4 }, interval:60, enabled:true };
const act = (s, id, args) => {
  const result = executeAction(s, id, args, 'player');
  assert.ok(result.ok, result.message);
};
const current = s => s.supplyPolicies.orders[0];
const maintain = (s, options = {}) => act(s, configure, { ...schedule, maintainReserve:true, ...options });

test('reserve replenishment is opt-in, strict and recorded through the same controls', () => {
  const s = fresh(), copy = deserialize(serialize(s)), before = digest(s);
  const {site,crewIds,targets,homeReserve,interval,enabled} = schedule;
  const args = [site,crewIds,targets,homeReserve,interval,enabled,false,undefined,undefined,undefined];
  for (const invalid of [1, null, 'true', []]) {
    assert.equal(executeAction(s,configure,{...schedule,maintainReserve:invalid},'test').ok,false);
    assert.equal(configureSupplyPolicy(s,...args,invalid).code,'invalid_maintain_reserve');
    assert.equal(digest(s),before);
  }
  startRecording(s);
  assert.ok(controlBindings(() => s).configureSupplyPolicy(s,...args,true).ok);
  assert.ok(createAgentInterface(() => copy).act(configure,{...schedule,maintainReserve:true}).ok);
  assert.equal(digest(copy),digest(s));
  assert.equal(current(s).prepareNext,undefined);
  assert.ok(exportRecording(s).trim().split('\n').map(JSON.parse).some(r => r.event?.id==='supply.policy.configured' && r.event.next.maintainReserve));
  stopRecording(s);
  assert.equal(digest(deserialize(serialize(s))),digest(s));
  act(s,configure,schedule);
  maintain(copy,{maintainReserve:false});
  assert.ok(!Object.hasOwn(current(s),'maintainReserve'));
  assert.equal(digest(s),digest(copy));
});

test('only an enabled setting value on an original schema 146 order may be persisted', () => {
  const s = fresh();
  maintain(s,{prepareNext:true,haulWait:6});
  assert.throws(() => deserialize(serialize({...s,version:145})),/Legacy save contains supply policy reserve maintenance/);
  for (const mutate of [
    t => {current(t).maintainReserve=false;}, t => {current(t).maintainReserve=1;},
    t => {t.crew[0].maintainReserve=true;}, t => {t.shared=current(t);},
    t => {current(t)['maintain_reserve']=true;}, t => {t[Symbol('maintainReserve')]=true;},
    t => Object.defineProperty(current(t),'maintainReserve',{get(){throw Error('accessed');}}),
    t => Object.setPrototypeOf(current(t),{maintainReserve:true})
  ]) {
    const bad=structuredClone(s);
    mutate(bad);
    assert.throws(() => validateSupplyPolicies(bad),/supply policy/);
  }
});

function colony() {
  const s=fresh(), home=s.sites.surface, depot=at(home,8,10), farm=at(home,7,9);
  const install=(x,building,mode) => {
    const tile=at(home,x,8);
    Object.assign(tile,{building,terrain:'floor',hp:100,powered:true});
    initializeStorage(tile);
    act(s,'production.order',{site:'surface',x,y:8,z:0,mode,limit:0});
    return tile;
  };
  const air=install(8,'atmosphere','air'), fuel=install(9,'fuelSynthesizer','dispatch');
  act(s,'production.order',{site:'surface',x:7,y:9,z:0,mode:'dispatch',limit:0});
  maintain(s);
  return {s,home,depot,air,farm,fuel,p:current(s)};
}

test('maximum enabled reserve across policies shares stock and never changes booking or ownership', () => {
  const {s,p,air,farm,fuel}=colony();
  const before=supplyPolicyBudget(s,p);
  maintain(s,{site:'comet',targets:{alloy:1},homeReserve:{air:50,food:7,fuel:7}});
  const other=s.supplyPolicies.orders[1];
  const state=digest(s), stock=totalResources(s);
  const d=dispatchDemand(s,air);
  assert.deepEqual(d.maintenance,{policyId:other.id,target:50,inbound:0});
  assert.equal(d.policyId,p.id);
  assert.equal(d.target,50+18+d.service);
  assert.equal(dispatchDemand(s,fuel).reserve,7);
  assert.equal(dispatchDemand(s,farm).reserve,8);
  d.maintenance.target=999;
  assert.deepEqual(supplyPolicyBudget(s,p),before);
  assert.equal(digest(s),state);
  assert.deepEqual(totalResources(s),stock);
  act(s,'supply.policy.enable',{policy:other.id,enabled:false});
  assert.equal(dispatchDemand(s,air).reserve,30);
  maintain(s,{maintainReserve:false});
  assert.equal(dispatchDemand(s,air).maintenance,undefined);
  assert.equal(dispatchDemand(s,air).reserve,30);
});

test('met destination keeps replenishing usable stock until covered, paused or removed', () => {
  const {s,home,depot,air,farm,p}=colony();
  const dock=s.sites.wreck.tiles.find(t=>t.building==='dock');
  add(dock.imports,extract(depot.stock,{air:18}));
  assert.equal(supplyPolicyBudget(s,p).blocked,'target_met');
  act(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'food',minimum:20});
  const d=dispatchDemand(s,farm);
  assert.equal(d.policyId,null);
  assert.deepEqual([d.service,d.cargo,d.reserve,d.reachable,d.missing],[0,0,8,4,4]);
  assert.ok(inputBatchesWanted(s,home,farm)>0);
  act(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'food',minimum:16});
  assert.equal(inputBatchesWanted(s,home,farm),0);
  act(s,'supply.policy.enable',{policy:p.id,enabled:false});
  assert.equal(dispatchDemand(s,air).target,0);
  act(s,'supply.policy.enable',{policy:p.id,enabled:true});
  assert.equal(dispatchDemand(s,air).target,30);
  act(s,'supply.policy.remove',{policy:p.id});
  assert.equal(dispatchDemand(s,air).target,0);
});

test('paid freight is separate from departure supplies and the shared replenishment floor', () => {
  const {s,p,air}=colony();
  act(s,'simulation.step',{ticks:1});
  const d=dispatchDemand(s,air);
  assert.equal(s.supplyRun.phase,'loading');
  assert.equal(d.policyId,p.id);
  assert.ok(d.activeService.remaining>0);
  assert.equal(d.cargo,0);
  assert.equal(d.target,d.activeService.remaining+30);
  assert.equal(systemFor('tile',['derived','production','lifeSupportSupply','flight','maintenance','target']),'home_reserve_production');
});

test('homebound freight is credited only once even when also preparing a follow-up shipment', () => {
  const {s,home,p,depot,air}=colony();
  const run=s.supplyRun={id:'supply-10',phase:'returning',site:p.site,crewIds:p.crewIds,jobId:null,items:{air:18},returnFreight:{items:{air:7}}};
  p.runId=run.id;
  s.mission={site:p.site,phase:'returning',returnFuel:0,crew:[...p.crewIds],capacity:18,cargo:{}};
  s.shuttle.freight=extract(depot.stock,{air:4});
  act(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'air',minimum:160});
  for (const prepare of [false,true]) {
    if (prepare) p.prepareNext=true;
    const d=lifeSupportSupplyDemand(s,home.id,air), f=d.flight;
    assert.equal(f.maintenance.inbound,4);
    assert.equal(f.transit,4);
    assert.equal(d.coverage.inbound,4);
    assert.equal(f.nextTrip?.inbound,prepare?4:undefined);
    assert.equal(f.target,30+f.cargo+f.service);
    assert.equal(f.missing,f.target-4);
    assert.equal(d.missing,d.requests+f.target-4);
  }
});
