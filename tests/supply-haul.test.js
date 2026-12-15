import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, serialize, deserialize, startSupplyRun, step } from '../src/simulation.js';
import { executeAction, controlBindings, createAgentInterface } from '../src/controls.js';
import { observe, startRecording, exportRecording, stopRecording } from '../src/telemetry.js';
import { supplyPolicyStatus, updateSupplyPolicies, setSupplyPolicyEnabled, removeSupplyPolicy } from '../src/supply-policies.js';
import { validateSupplyPolicies } from '../src/supply-policy-persistence.js';
import { extract, add, syncResources, totalResources } from '../src/inventory.js';

const action='supply.policy.configure', ship=['crew-2','crew-4'], target={x:8,y:10,z:0};
const base={site:'wreck',crewIds:ship,targets:{alloy:1},homeReserve:{},interval:30,enabled:true,haulWait:6};
const fresh=()=>createGame(74219,{regionSchema:2});
const sha=s=>createHash('sha256').update(serialize(s)).digest('hex');
const depot=s=>at(s.sites.surface,8,10).stock;
const order=s=>s.supplyPolicies.orders[0];
const member=(s,id)=>s.crew.find(c=>c.id===id);
const check=s=>updateSupplyPolicies(s,{startSupplyRun});
const status=s=>supplyPolicyStatus(s)[0];
function configure(s,delta={}) {
  const r=executeAction(s,action,{...base,...delta},'test');
  assert.ok(r.ok,r.message);
  return s.supplyPolicies.orders.find(p=>p.id===r.policy);
}
function pick(s,id=ship[1]) {
  const c=member(s,id);
  assert.ok(!c.carry);
  c.carry=extract(depot(s),{water:2});assert.equal(c.carry.water,2);
  c.delivery={kind:'stock',target:{...target}};
  syncResources(s);
}
function deliver(s,id=ship[1]) {
  const c=member(s,id);
  add(depot(s),c.carry); c.carry=null;c.delivery=null;
  syncResources(s);
}
function waiting(delta={}) {
  const s=fresh();
  configure(s,delta);pick(s);check(s);
  assert.equal(order(s).haulPending,true);
  return s;
}
function reload(s) {
  const out=deserialize(serialize(s));
  assert.equal(sha(s),sha(out));
  return out;
}
function events(s) {
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  assert.ok(rows.at(-1).active);
  stopRecording(s);
  return rows.filter(r=>r.event).map(r=>r.event);
}

test('haul wait is optional, bounded by cadence and identical in both control paths',()=>{
  const s=fresh(),other=fresh(),api=createAgentInterface(()=>other);
  const before=sha(other);
  for(const haulWait of [30,31,-1,1.1,true,'5',null,86400]){
    assert.equal(api.act(action,{...base,haulWait}).ok,false);
    assert.equal(sha(other),before);
  }
  const {site,crewIds,targets,homeReserve,interval,enabled,haulWait}=base;
  assert.ok(controlBindings(()=>s).configureSupplyPolicy(s,site,crewIds,targets,homeReserve,interval,enabled,false,undefined,haulWait).ok);
  assert.ok(api.act(action,base).ok);assert.equal(sha(s),sha(other));
  assert.equal(order(s).haulWait,6);reload(s);
  const old=sha(s);
  assert.ok(!api.act(action,{...base,haulWait:8,interval:8}).ok);
  assert.equal(sha(other),old);
  configure(s,{haulWait:0});
  const {haulWait:omitted,...legacy}=base;
  assert.ok(api.act(action,legacy).ok);assert.equal(sha(s),sha(other));
  assert.ok(!Object.hasOwn(order(s),'haulWait'));
  pick(s);check(s);
  assert.ok(!order(s).haulPending);deliver(s);s.tick=1;check(s);
  assert.ok(!s.supplyRun);assert.equal(order(s).nextTick,30);
});

test('a due check holds no passengers or inventory and retries once after the final delivery at the deadline',()=>{
  const s=fresh(),p=configure(s);
  pick(s,ship[0]);pick(s);
  const stock=totalResources(s),a=member(s,ship[0]).carry,b=member(s,ship[1]).carry;
  const jobs=structuredClone(s.jobs);
  startRecording(s);check(s);
  assert.equal(p.haulPending,true);assert.equal(p.nextTick,30);assert.equal(p.runId,null);
  assert.equal(member(s,ship[0]).carry,a);assert.equal(member(s,ship[1]).carry,b);
  assert.deepEqual(totalResources(s),stock);assert.deepEqual(s.jobs,jobs);
  const projected=observe(s).entities.colony.derived.supplyPolicies[0];
  assert.equal(projected.haulDeadline,6);assert.equal(projected.blocked,'crew_unavailable');
  projected.crewIds.length=0;assert.deepEqual(p.crewIds,ship);
  deliver(s,ship[0]);s.tick=4;check(s);assert.ok(p.haulPending);
  deliver(s);s.tick=6;check(s);
  assert.ok(!Object.hasOwn(p,'haulPending'));assert.equal(p.runId,s.supplyRun.id);
  assert.equal(s.supplyRun.phase,'loading');assert.deepEqual(s.supplyRun.crewIds,ship);
  assert.equal(s.jobs.filter(j=>j.kind==='loadCargo').length,1);
  assert.deepEqual(totalResources(s),stock);
  const rows=events(s).filter(e=>e.id.startsWith('supply.policy.'));
  assert.deepEqual(rows.map(e=>e.id),['supply.policy.haul_wait.started','supply.policy.checked','supply.policy.haul_wait.ended','supply.policy.checked']);
  assert.equal(rows[0].deadline,6);assert.equal(rows[2].reason,'retry');
  assert.equal(rows[3].haulRetry,true);assert.equal(rows[3].ok,true);
});

test('rechecking revalidates the actual supplies, cargo budget and crew without a second early retry',()=>{
  for(const reason of ['departure_supplies','home_reserve','crew_unavailable']){
    const s=waiting(),p=order(s);
    deliver(s);
    if(reason==='crew_unavailable')member(s,ship[0]).life.policy='rest';
    else {
      const resource=reason==='home_reserve'?'alloy':'air';
      extract(depot(s),{[resource]:depot(s)[resource]});syncResources(s);
    }
    assert.equal(status(s).blocked,reason);
    s.tick=2;startRecording(s);check(s);
    assert.ok(!p.haulPending && !s.supplyRun);
    assert.equal(p.nextTick,30);
    const rows=events(s).filter(e=>e.id==='supply.policy.checked');
    assert.equal(rows.length,1);assert.equal(rows[0].reason,reason);assert.equal(rows[0].haulRetry,true);
    s.tick=3;check(s);assert.equal(p.updatedAt,2);
  }
});

test('crew on rest, busy personal tasks and shortages never open a haul window',()=>{
  for(const block of ['rest','intent','reserves']){
    const s=fresh(),p=configure(s,block==='reserves'?{homeReserve:{alloy:999}}:{});
    pick(s,ship[0]);
    const c=member(s,ship[1]);
    if(block==='rest')c.life.policy='rest';
    if(block==='intent')c.intent={type:'meal'};
    check(s);
    assert.ok(!p.haulPending && !s.supplyRun);assert.equal(p.nextTick,30);
  }
});

test('expired waits leave cadence untouched even when another order has taken the shuttle',()=>{
  for(const busy of [false,true]){
    const s=waiting(),p=order(s);
    if(busy){
      const other=configure(s,{site:'outcrop-p1l9n',crewIds:['crew-0','crew-1'],targets:{alloy:500}});
      s.tick=1;check(s);assert.ok(other.runId);assert.ok(p.haulPending);
      deliver(s);
    }
    startRecording(s);
    for(let i=2;i<=6;i++){s.tick=i;check(s);}
    assert.ok(!p.haulPending);assert.equal(p.nextTick,30);assert.equal(p.runId,null);
    const rows=events(s).filter(e=>e.id.startsWith('supply.policy.'));
    assert.equal(rows.length,1);assert.equal(rows[0].reason,'expired');
    if(!busy){deliver(s);s.tick=7;check(s);assert.ok(!s.supplyRun);s.tick=30;check(s);assert.ok(p.runId);}
  }
});

test('an older pending retry and a newly due route can create only one load',()=>{
  const s=waiting(),p=order(s);
  s.tick=1;
  const later=configure(s,{site:'outcrop-p1l9n',crewIds:['crew-0','crew-1'],targets:{alloy:500}});
  s.supplyPolicies.orders.reverse();deliver(s);check(s);
  assert.ok(p.runId);assert.equal(later.runId,null);assert.equal(later.nextTick,1);
  assert.equal(s.jobs.filter(j=>j.kind==='loadCargo').length,1);
});

test('pause, edit and removal each end a pending retry without disturbing carried water',()=>{
  for(const reason of ['paused','edited','removed']){
    const s=waiting(),p=order(s),c=member(s,ship[1]),parcel=c.carry;
    startRecording(s);
    if(reason==='paused')assert.ok(setSupplyPolicyEnabled(s,p.id,false).ok);
    if(reason==='edited')configure(s,{haulWait:0,targets:{water:2},enabled:false});
    if(reason==='removed')assert.ok(removeSupplyPolicy(s,p.id).ok);
    assert.ok(!p.haulPending);assert.equal(c.carry,parcel);
    const ended=events(s).filter(e=>e.id==='supply.policy.haul_wait.ended');
    assert.equal(ended.length,1);assert.equal(ended[0].reason,reason);
    deliver(s);s.tick++;check(s);assert.ok(!s.supplyRun);
  }
});

test('a saved pending order survives real hauling and produces the same single booking after reload',()=>{
  // The starting farm would otherwise dispatch another hauler for two
  // water, changing both the depot balance and the available passengers.
  const s=fresh();
  assert.ok(executeAction(s,'production.enable',{site:'surface',x:7,y:9,z:0,enabled:false}).ok);
  configure(s);pick(s);check(s);
  assert.equal(order(s).haulPending,true);
  const other=reload(s);
  const x=member(s,ship[1]);
  const before=depot(s).water;
  for(let i=0;i<6&&!s.supplyRun;i++){step(s);step(other);assert.equal(sha(s),sha(other));}
  assert.equal(depot(s).water,before+2);assert.ok(!x.carry);
  assert.equal(s.supplyRun?.phase,'loading');assert.equal(order(s).runId,s.supplyRun.id);
  assert.ok(!order(s).haulPending);reload(s);
});

test('strict save admission rejects forged clocks, legacy fields, foreign owners and disguised aliases',()=>{
  const s=waiting();reload(s);
  const bytes=serialize(s);
  for(const mutate of [
    (v,p)=>{p.haulWait=0;},(v,p)=>{p.haulWait=30;},(v,p)=>{p.haulWait='4';},
    (v,p)=>{delete p.haulWait;},(v,p)=>{p.haulPending=false;},(v,p)=>{p.enabled=false;},
    (v,p)=>{p.nextTick--;},(v,p)=>{p.haulDeadline=6;},v=>{v.version=142;},
    v=>{v.crew[0].haulPending=true;},v=>{v.haul_wait=2;},v=>{v.haulRetry=true;},
  ]){
    const v=JSON.parse(bytes);mutate(v,order(v));
    assert.throws(()=>deserialize(serialize(v)),/supply policy/i);
  }
  const expired=JSON.parse(bytes);expired.tick=6;
  assert.throws(()=>validateSupplyPolicies(expired),/pending haul/);
  const alias=JSON.parse(bytes);alias.shadow=order(alias);
  assert.throws(()=>validateSupplyPolicies(alias),/shared owner/);
  Object.defineProperty(order(s),'haulWait',{get(){throw Error('getter invoked');}});
  assert.throws(()=>validateSupplyPolicies(s),/owner or descriptor/);
});
