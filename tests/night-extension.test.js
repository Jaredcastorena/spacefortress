import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, serialize } from '../src/simulation.js';
import { cabinPlan } from '../src/cabin.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { updateRooms } from '../src/atmosphere.js';
import { newPipe } from '../src/gas-networks.js';
import { refreshPower } from '../src/power.js';
import { nightPowerPlans } from '../src/night-power.js';
import { totalResources } from '../src/inventory.js';
import { startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const view = s => nightPowerPlans(s,'wreck')[0];
const args = (plan,offer=plan.proposal) => ({site:'wreck',circuit:plan.circuit,proposal:offer.key});
const act = (s,a) => executeAction(s,'construction.power.plan',a,'test');

// Install the two cabin stages geometrically. This isolates the planner from
// supply, jobs and gas consumption. An open variant allows both build sizes.
function fixture(packed=true) {
  const s=createGame(74219), site=s.sites.wreck;
  if (!packed) {
    for (const [x,y,building] of [[5,10,'solar'],[5,11,'solar'],[6,10,'scrubber'],[6,11,'gasVent'],[7,10,'climate']])
      Object.assign(at(site,x,y),{terrain:'floor',building,hp:100});
    refreshPower(s,site);
    return s;
  }
  for (let stage=0;stage<2;stage++) {
    for (const p of cabinPlan(s,'wreck').proposal.placements) {
      const t=at(site,p.x,p.y,p.z);
      if (p.floor || p.building==='floor') t.terrain='floor';
      if (p.building==='cable') t.cable={hp:100,enabled:true};
      else if (p.building==='gasPipe') t.pipe=newPipe();
      else if (p.building!=='floor') Object.assign(t,{building:p.building,hp:100});
      if (p.building==='door') Object.assign(t,{doorMode:'auto',doorUntil:0});
    }
    updateRooms(site);
    refreshPower(s,site);
  }
  return s;
}

test('a packed cabin extends through intact hull and prices all five foundations once',()=>{
  const s=fixture(), before=digest(s), p=view(s), offer=p.proposal;
  assert.equal(p.status,'ready');
  assert.equal(offer.fullCycle,true);
  assert.equal(p.expansion,undefined);
  assert.deepEqual([p.demandKW,p.solarKW,p.requiredKJ,p.harvestGapKJ,p.banksNeeded,p.arraysNeeded],[7,8,560,340,5,1]);
  assert.equal(offer.chargeTicks,112);
  assert.deepEqual(offer.cost,{alloy:31,components:5});
  assert.deepEqual(offer.placements.map(t=>t.building),['cable','solar',...Array(5).fill('battery')]);
  assert.deepEqual(offer.placements[0],{building:'cable',x:6,y:10,z:0,floor:false});
  assert.equal(at(s.sites.wreck,6,10).building,'wall');
  assert.equal(offer.placements.filter(t=>t.floor).length,5);
  assert.deepEqual(view(s),p);
  assert.equal(digest(s),before);
});

test('one full order via either control path records every plan without spending supplies',()=>{
  const s=fixture(), other=fixture(), api=createAgentInterface(()=>other);
  const p=api.observe().entities['site:wreck'].derived.nightPower[0], a=args(p);
  p.proposal.placements.length=0;
  assert.equal(api.observe().entities['site:wreck'].derived.nightPower[0].proposal.placements.length,7);
  const stock=totalResources(s), rng=s.rng, id=s.nextId;
  startRecording(s);
  const result=controlBindings(()=>s).planNightPower(s,a.site,a.circuit,a.proposal);
  assert.equal(result.ok,true);
  assert.deepEqual(api.act('construction.power.plan',a),result);
  assert.equal(digest(s),digest(other));
  assert.deepEqual(totalResources(s),stock);
  assert.equal(s.rng,rng);
  assert.equal(result.created.length,12);
  assert.equal(s.nextId,id+12);
  assert.equal(view(s).status,'pending');
  assert.equal(stopRecording(s).reason,'stopped');
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  const events=rows.flatMap(r=>r.event?[r.event]:[]);
  const order=events.find(e=>e.id==='construction.power.planned');
  assert.deepEqual([order.fullCycle,order.chargeTicks,order.requiredKJ],[true,112,560]);
  assert.deepEqual(order.created,result.created);
  assert.equal(events.filter(e=>e.id==='construction.plan.created').length,12);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='power_planning')));
  const after=digest(s);
  assert.equal(act(s,a).ok,false);
  assert.equal(digest(s),after);
});

test('the small quote and whole extension are mutually exclusive on open deck',()=>{
  for (const large of [true,false]) {
    const s=fixture(false), p=view(s), small=args(p), big=args(p,p.expansion);
    assert.equal(p.expansion.fullCycle,true);
    assert.notEqual(small.proposal,big.proposal);
    assert.equal(act(s,large?big:small).created.length,large?11:3);
    assert.equal(view(s).status,'pending');
    assert.equal(act(s,large?small:big).ok,false);
  }
});

test('the last foundation must fit before any cable or plan is queued',()=>{
  const s=fixture(), a=args(view(s));
  s.nextId=Number.MAX_SAFE_INTEGER-11;
  const before=digest(s);
  assert.equal(view(s).status,'blocked');
  assert.equal(act(s,a).ok,false);
  assert.equal(digest(s),before);
});

test('a wet relay, competing circuit, pipe or broken dock invalidates a packed quote',()=>{
  for (const change of [
    w=>{at(w,6,10).liquid=1;},
    w=>{at(w,8,10).circuit='other';},
    w=>{at(w,7,11).pipe=newPipe();},
    w=>{w.tiles.find(t=>t.building==='dock').hp=0;}
  ]) {
    const s=fixture(), a=args(view(s));
    change(s.sites.wreck);
    const before=digest(s);
    assert.notEqual(view(s).proposal?.key,a.proposal);
    assert.equal(act(s,a).reason,'night_power_changed');
    assert.equal(digest(s),before);
  }
});
