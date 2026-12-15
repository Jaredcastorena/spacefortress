import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createGame, at, serialize, deserialize, step } from '../src/simulation.js';
import { executeAction, createAgentInterface } from '../src/controls.js';
import { productionPowerReserveStatus } from '../src/production-power-reserve.js';
import { totalResources, syncResources } from '../src/inventory.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';

const target={site:'surface',x:13,y:10,z:0};
const machine=s=>at(s.sites.surface,13,10).machine;
const bank=s=>at(s.sites.surface,13,7);
const status=s=>productionPowerReserveStatus(s,'surface',13,10);
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
function act(s,id,args={}) {
  const result=executeAction(s,id,args,'test');
  assert.equal(result.ok,true,`${id}: ${result.message}`); return result;
}
function prepared() {
  const s=createGame(74219,{regionSchema:2});
  // Finite supplied input isolates power/work interruption, not mining acceptance.
  machine(s).input.ore=1;syncResources(s);
  act(s,'production.enable',{site:'surface',x:7,y:9,enabled:false});
  for(const x of [8,9])act(s,'power.cable',{site:'surface',x,y:14,enabled:false});
  act(s,'production.order',{...target,mode:'batches',limit:1});
  const measured=status(s),circuit=s.sites.surface.circuits.find(c=>c.id===measured.circuit);
  assert.equal(measured.charge,100);assert.equal(measured.capacity,120);
  assert.equal(circuit.output,4);assert.equal(circuit.demand,6);
  act(s,'production.power_reserve',{...target,pauseAt:85,resumeAt:90});
  return s;
}

test('shared reserve actions expose pure detached observations, strict arguments and semantic labels',()=>{
  const s=createGame(),m=machine(s),api=createAgentInterface(()=>s);
  assert.equal(TELEMETRY_VERSION,108);assert.equal(observe(s).schemaVersion,108);
  assert.equal(observe(s).entities['tile:surface:13:10'].derived.productionPowerReserve,undefined);
  const definitions=api.definitions();assert.equal(definitions.productionPowerReserve.defaultPauseAt,20);
  definitions.productionPowerReserve.defaultPauseAt=77;assert.equal(api.definitions().productionPowerReserve.defaultPauseAt,20);
  const catalog=api.actions();assert.ok(catalog.some(a=>a.id==='production.power_reserve.clear'));
  startRecording(s);const before=serialize(s);
  for(const args of [{pauseAt:60,resumeAt:20},{pauseAt:1.5,resumeAt:60},{pauseAt:20,resumeAt:101},{pauseAt:20,resumeAt:60,extra:true}]) {
    assert.equal(executeAction(s,'production.power_reserve',{...target,...args},'test').ok,false);
    assert.equal(serialize(s),before);
  }
  act(s,'production.power_reserve',{...target,pauseAt:85,resumeAt:90});
  const frozen=serialize(s),observed=observe(s).entities['tile:surface:13:10'].derived.productionPowerReserve;
  assert.equal(observed.holding,true);observed.policy.holding=false;observed.charge=0;
  assert.equal(serialize(s),frozen);assert.equal(status(s).holding,true);
  assert.ok(rows(s).some(r=>r.changes?.some(c=>c.system==='production_power_reserve')));
  assert.equal(rows(s).filter(r=>r.event?.id==='production.power_reserve.configured').length,1);
  act(s,'production.enable',{...target,enabled:false});
  const paid=JSON.stringify([m.input,m.batch,m.output,m.progress,m.order]);
  act(s,'production.power_reserve.clear',target);
  assert.equal(m.enabled,false);assert.equal(JSON.stringify([m.input,m.batch,m.output,m.progress,m.order]),paid);
  assert.equal(m.productionPowerReserve,undefined);
});

test('native pre-transfer decisions retain a crossed latch until next tick and replay without duplicate automatic actions',()=>{
  const s=prepared();
  // Exactly seven native solar ticks reach the threshold boundary with a balanced ledger.
  step(s,7);assert.equal(bank(s).charge,107);
  const initial=serialize(s),plain=deserialize(initial);startRecording(s);
  act(s,'simulation.step',{ticks:1});step(plain);
  assert.equal(serialize(s),serialize(plain));assert.equal(bank(s).charge,108);
  assert.equal(status(s).holding,true);assert.equal(status(s).nextHolding,false);
  assert.equal(deserialize(serialize(s)).sites.surface.tiles.find(t=>t.x===13&&t.y===10).machine.productionPowerReserve.holding,true);
  const saved=serialize(s);status(s);observe(s);assert.equal(serialize(s),saved);
  act(s,'simulation.step',{ticks:1});step(plain);assert.equal(serialize(s),serialize(plain));
  assert.equal(status(s).holding,false);assert.equal(bank(s).charge,106);
  const trace=rows(s),events=trace.filter(r=>r.event?.id==='production.power_reserve.changed');
  assert.equal(trace.at(-1).active,true);assert.equal(events.length,1);
  assert.equal(events[0].event.charge,108);
  const requests=trace.filter(r=>r.kind==='action.requested');assert.equal(requests.length,2);
  assert.ok(requests.every(r=>r.action.id==='simulation.step'));
  const replay=deserialize(initial);for(const row of requests)act(replay,row.action.id,row.action.args);
  assert.equal(serialize(replay),serialize(s));
});

test('one finite native refinery batch survives repeated solar reserve holds and exact saved continuation within 120 ticks',()=>{
  const s=prepared(),m=machine(s),start=totalResources(s),cap=120,transitions=[];
  let resumed=null,paidHold=false,pausedProgress=null;
  try {
    while(s.tick<cap&&m.completed<1) {
      const previous=status(s),progress=m.progress,paid=JSON.stringify(m.batch);
      act(s,'simulation.step',{ticks:1});if(resumed)act(resumed,'simulation.step',{ticks:1});
      if(resumed)assert.equal(serialize(resumed),serialize(s),'saved paid work resumes exactly');
      const next=status(s);
      if(previous.holding!==next.holding)transitions.push({tick:s.tick,before:previous.holding,holding:next.holding,preCharge:previous.charge,charge:next.charge,progress:m.progress});
      assert.ok(Number.isFinite(bank(s).charge)&&bank(s).charge>=0&&bank(s).charge<=120);
      assert.equal(m.enabled,true);assert.equal(m.order.mode,'batches');assert.equal(m.order.limit,1);
      if(next.holding) {
        assert.equal(at(s.sites.surface,13,10).powered,false);
        assert.equal(s.sites.surface.circuits.find(c=>c.id===next.circuit).demand,3);
        assert.equal(m.progress,progress,'holding suspends paid work');assert.equal(JSON.stringify(m.batch),paid);
        if(m.batch.ore===1&&!paidHold){paidHold=true;pausedProgress=m.progress;resumed=deserialize(serialize(s));assert.equal(serialize(resumed),serialize(s));}
      }
      assert.ok(s.crew.every(c=>c.health>0));
    }
    assert.equal(m.completed,1,`finite batch unfinished at cap ${cap}: ${m.status}`);
    assert.ok(paidHold&&pausedProgress>0,'saved during a genuinely paid, partly worked hold');
    assert.ok(transitions.filter(t=>t.holding).length>=2&&transitions.filter(t=>!t.holding).length>=2);
    const end=totalResources(s);assert.equal(end.ore,start.ore-1);assert.equal(end.alloy,start.alloy+2);
    assert.deepEqual(m.batch,{});assert.equal(m.progress,0);assert.equal(serialize(deserialize(serialize(s))),serialize(s));
  } finally {
    if(process.env.SPACEFORTRESS_RESERVE_EVIDENCE){const dir=process.env.SPACEFORTRESS_RESERVE_EVIDENCE;mkdirSync(dir,{recursive:true});writeFileSync(`${dir}/journey.json`,JSON.stringify({cap,tick:s.tick,completed:m.completed,paidHold,pausedProgress,transitions,status:status(s),limitation:'One prepared finite ore input; actual solar charging and native crew work. Not fresh acquisition or sustained settlement.'},null,2)+'\n');writeFileSync(`${dir}/terminal-save.json`,serialize(s));}
  }
});
