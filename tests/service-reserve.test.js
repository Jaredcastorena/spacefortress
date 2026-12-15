import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, deserialize, serialize, startSupplyRun } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { add, extract, initializeStorage, syncResources, totalResources } from '../src/inventory.js';
import { configureSupplyPolicy, updateSupplyPolicies } from '../src/supply-policies.js';
import { supplyPolicyPreview } from '../src/supply-stock.js';
import { dispatchDemand } from '../src/dispatch-demand.js';
import { exportRecording, observe, startRecording, stopRecording } from '../src/telemetry.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const id = 'supply.policy.configure';
const config = { site:'wreck', crewIds:['crew-0','crew-1'], targets:{alloy:1}, homeReserve:{air:155},
  interval:30, enabled:true, protectServiceReserve:true };
const stock = s => at(s.sites.surface,8,10).stock;
const route = s => s.supplyPolicies.orders[0];
const preview = (s, overrides={}) => supplyPolicyPreview(s, { ...config, ...overrides });
const ok = r => assert.ok(r.ok,r.message);

test('a protected automatic shipment waits for service plus the floor before committing unrelated cargo', () => {
  const s=fresh(), before=totalResources(s);
  startRecording(s);
  ok(executeAction(s,id,config,'player'));
  const first=preview(s);
  assert.deepEqual(first.manifest,{alloy:1});
  assert.equal(first.blocked,'service_reserve');
  const reserve={air:{minimum:155,service:10,required:165,reachable:160,missing:5}};
  assert.deepEqual(first.serviceReserve,reserve);
  const view=observe(s).entities.colony.derived.supplyPolicies[0];
  assert.deepEqual(view.preview.serviceReserve,reserve);
  view.preview.serviceReserve.air.missing=0;
  updateSupplyPolicies(s,{startSupplyRun});
  assert.equal(route(s).runId,null);
  assert.equal(route(s).nextTick,30);
  assert.equal(s.jobs.length,0);
  assert.deepEqual(totalResources(s),before);
  stopRecording(s);
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  const event=rows.find(row=>row.event?.id==='supply.policy.checked').event;
  assert.equal(event.reason,'service_reserve');
  assert.deepEqual(event.serviceReserve,reserve);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='supply_policies')));
  const restored=deserialize(serialize(s));
  ok(executeAction(restored,id,{...config,homeReserve:{air:150}}));
  updateSupplyPolicies(restored,{startSupplyRun});
  assert.equal(route(restored).runId,restored.supplyRun.id);
  assert.deepEqual(restored.supplyRun.items,{alloy:1});
});

test('flight reserve is opt-in, strict, and leaves manual trips and existing bookings intact', () => {
  const s=fresh(), other=fresh(), before=hash(s);
  const args=['wreck',config.crewIds,config.targets,config.homeReserve,30,true,false,undefined,0,false,false,0];
  for(const value of [1,'true',null,{}]) {
    assert.equal(configureSupplyPolicy(s,...args,value).code,'invalid_service_reserve');
    assert.equal(executeAction(s,id,{...config,protectServiceReserve:value}).ok,false);
    assert.equal(hash(s),before);
  }
  ok(controlBindings(()=>s).configureSupplyPolicy(s,...args,true));
  ok(createAgentInterface(()=>other).act(id,config));
  assert.equal(hash(s),hash(other));
  ok(startSupplyRun(other,'wreck',config.crewIds,{alloy:1}));
  assert.equal(other.supplyRun.phase,'loading');
  ok(executeAction(s,id,{...config,protectServiceReserve:false}));
  assert.ok(!Object.hasOwn(route(s),'protectServiceReserve'));
  assert.ok(!Object.hasOwn(supplyPolicyPreview(s,route(s)),'serviceReserve'));
  updateSupplyPolicies(s,{startSupplyRun});
  const active=structuredClone(s.supplyRun);
  assert.equal(active.phase,'loading');
  ok(executeAction(s,id,config));
  assert.deepEqual(s.supplyRun,active);
});

test('only outstanding service is protected, including food and fuel with native rounding tolerance', () => {
  const s=fresh();
  for (const [r,available,gap] of [['air',160,10],['fuel',14,2],['food',24,2]]) {
    for(const excess of [0,5e-9,2e-8]) {
      const p=preview(s,{homeReserve:{[r]:available-gap+excess,water:300}});
      assert.equal(p.blocked,excess>1e-8?'service_reserve':null,r);
      assert.deepEqual(Object.keys(p.serviceReserve),[r]);
      assert.equal(p.serviceReserve[r].service,gap);
    }
  }
  add(s.shuttle.supplies,extract(stock(s),{air:6}));
  syncResources(s);
  assert.deepEqual(preview(s).serviceReserve.air,{minimum:155,service:4,required:159,reachable:154,missing:5});
  add(s.shuttle.supplies,extract(stock(s),{air:4}));
  syncResources(s);
  assert.deepEqual(preview(s).serviceReserve,{});
  assert.equal(preview(s).blocked,null);
});

test('a pickup without outbound cargo also protects service and honors an existing depot floor', () => {
  const s=fresh(), dock=s.sites.wreck.tiles.find(t=>t.building==='dock');
  add(dock.imports,extract(stock(s),{alloy:5}));
  syncResources(s);
  const pickup={targets:{},returnPlan:{targets:{alloy:40},reserve:{alloy:1}}};
  const p=preview(s,pickup);
  assert.deepEqual(p.manifest,{});
  assert.deepEqual(p.returns.manifest,{alloy:4});
  assert.equal(p.blocked,'service_reserve');
  ok(executeAction(s,'depot.reserve',{site:'surface',x:8,y:10,resource:'air',minimum:151}));
  const short=preview(s,pickup);
  assert.equal(short.serviceReserve.air.reachable,9);
  assert.equal(short.blocked,'departure_supplies');
});

test('workshops cover flight-only demand, using the larger home floor exactly once', () => {
  const s=fresh(), t=at(s.sites.surface,8,8);
  Object.assign(t,{terrain:'floor',building:'atmosphere',hp:100,powered:true});
  initializeStorage(t);
  ok(executeAction(s,'production.order',{site:'surface',x:8,y:8,mode:'dispatch',limit:0}));
  const demand=()=>dispatchDemand(s,t);
  ok(executeAction(s,id,{...config,protectServiceReserve:false}));
  assert.equal(demand().reserve,0);
  ok(executeAction(s,id,config));
  const d=demand();
  assert.deepEqual([d.target,d.service,d.reserve,d.cargo,d.missing],[165,10,155,0,5]);
  ok(executeAction(s,id,{...config,maintainReserve:true,targets:{air:2}}));
  assert.equal(demand().target,167);
  ok(executeAction(s,id,{...config,site:'comet',maintainReserve:true,homeReserve:{air:158}}));
  assert.equal(demand().target,170);
  ok(executeAction(s,'supply.policy.enable',{policy:route(s).id,enabled:false}));
  assert.equal(demand().target,168);
});
