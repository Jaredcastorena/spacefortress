import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, step, serialize, deserialize } from '../src/simulation.js';
import { VERSION } from '../src/data.js';
import { add, extract, totalResources, syncResources } from '../src/inventory.js';
import { refreshPower } from '../src/power.js';
import { executeAction, actionCatalog, controlBindings, createAgentInterface } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION, systemFor } from '../src/telemetry.js';
import { cultivationOrderStatus } from '../src/cultivation-orders.js';
import { validateCultivation } from '../src/flora.js';
import { setDepotHold } from '../src/storage.js';
import { vaporWaterExports } from './helpers/vapor-accounting.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const valid=s=>assert.equal(serialize(deserialize(serialize(s))),serialize(s));
const events=s=>exportRecording(s).trim().split('\n').map(JSON.parse).filter(row=>row.event).map(row=>row.event);
const target={site:'surface',x:10,y:15,z:0,species:'fungalcap',water:true,harvest:true,priority:3};
// Prepared planted bed with an explicit balanced cultivation history. This
// exercises tending through native jobs; it is not paid planting or endurance.
function fixture(mature=false){
  const s=createGame(821),site=s.sites.surface,t=at(site,target.x,target.y),c=s.crew[3],depot=at(site,8,10);
  s.creatures=[];t.terrain='ground';t.building=null;
  const generation=`job-${s.nextId++}`,grown=mature?80:0;
  t.flora={fungalcap:{biomass:20+grown,harvests:0,origin:'cultivated',generation,moisture:0}};
  Object.assign(site.cultivation.fungalcap,{propagules:1,planted:20,grown,growthUsed:grown*.0125,delivered:grown*.0125});
  for(const tile of site.tiles)if(tile.machine&&tile.building!=='scrubber')tile.machine.enabled=false;
  for(const crew of s.crew){for(const labor of Object.keys(crew.labors))crew.labors[labor]=false;crew.hunger=100;crew.hydration=100;crew.energy=100;}
  Object.assign(c,{x:10,y:14,z:0});c.labors.production=true;
  add(at(site,7,7).machine.input,extract(depot.stock,{air:10}));syncResources(s);refreshPower(s,site);validateCultivation(s);valid(s);
  return {s,site,t,c,depot};
}
function configure(s,args={}){const result=executeAction(s,'cultivation.configure',{...target,...args});assert.equal(result.ok,true,result.message);return s.cultivationOrders.orders.find(r=>r.id===result.order);}

test('tending actions share player and agent validation, identities and finite policy definitions',()=>{
  const {s}=fixture(),agent=deserialize(serialize(s)),before=totalResources(s);
  const p=controlBindings(()=>s).configureCultivationOrder(s,target.site,target.x,target.y,target.species,true,true,3,0);
  const a=createAgentInterface(()=>agent).act('cultivation.configure',target);
  assert.equal(p.ok,true);assert.equal(a.ok,true);assert.equal(serialize(s),serialize(agent));assert.deepEqual(totalResources(s),before);valid(s);
  const defs=createAgentInterface(()=>s).definitions().cultivationOrders;assert.equal(defs.waterDose,.5);assert.equal(defs.waterAtOrBelow,1);
  for(const id of ['cultivation.configure','cultivation.enable','cultivation.remove'])assert.ok(actionCatalog().some(item=>item.id===id));
  for(const args of [{water:false,harvest:false},{z:4},{species:'lichen'},{priority:2}]){
    const before=serialize(s);assert.equal(executeAction(s,'cultivation.configure',{...target,...args}).ok,false);assert.equal(serialize(s),before);
  }
});

test('automatic native harvest then watering pays real supplies and survives in-flight continuation',()=>{
  const {s,site,t}=fixture(true),initial=totalResources(s),water=initial.water+vaporWaterExports(s)+site.cultivation.fungalcap.growthUsed;
  startRecording(s);const policy=configure(s);step(s);const linked=s.jobs.find(j=>j.id===policy.jobId);
  assert.equal(linked.kind,'gather');assert.equal(linked.plantGeneration,t.flora.fungalcap.generation);valid(s);
  const resumed=deserialize(serialize(s)),recorded=events(s);let captureTick=s.tick;
  for(let i=0;i<80&&site.cultivation.fungalcap.delivered<1.5;i++){
    step(s);step(resumed);
    if(s.tick-captureTick>=4||site.cultivation.fungalcap.delivered>=1.5){
      const rows=exportRecording(s).trim().split('\n').map(JSON.parse);assert.equal(rows.at(-1).active,true);
      recorded.push(...rows.filter(row=>row.event).map(row=>row.event));startRecording(s);captureTick=s.tick;
    }
  }
  assert.equal(site.cultivation.fungalcap.harvests,1);assert.equal(site.cultivation.fungalcap.delivered,1.5);
  close(totalResources(s).food,initial.food+2);close(totalResources(s).water+vaporWaterExports(s)+site.cultivation.fungalcap.growthUsed,water);
  assert.equal(serialize(s),serialize(resumed));valid(s);
  assert.ok(recorded.some(e=>e.id==='flora.watered'&&e.paidWater===.5));
  assert.ok(recorded.some(e=>e.id==='cultivation.order.scheduled'&&e.job===linked.id));
  assert.ok(recorded.filter(e=>e.id==='cultivation.order.completed').length>=2);
});

test('pausing and removing an order during native water carrying preserves cargo and completion',()=>{
  const {s,c,t,site}=fixture(),policy=configure(s,{harvest:false});let job;
  for(let i=0;i<50&&!(c.delivery?.job===policy.jobId&&c.carry?.water===.5);i++){step(s);job=s.jobs.find(j=>j.id===policy.jobId)||job;}
  assert.ok(job);assert.equal(c.delivery?.job,job.id);assert.equal(c.carry.water,.5);const cargo=structuredClone(c.carry),before=totalResources(s);
  assert.equal(executeAction(s,'cultivation.enable',{order:policy.id,enabled:false}).ok,true);
  assert.equal(executeAction(s,'cultivation.remove',{order:policy.id}).ok,true);
  assert.deepEqual(c.carry,cargo);assert.deepEqual(totalResources(s),before);assert.ok(s.jobs.includes(job));valid(s);
  for(let i=0;i<80&&s.jobs.includes(job);i++)step(s);
  assert.equal(s.jobs.includes(job),false);assert.equal(site.cultivation.fungalcap.delivered,.5);assert.ok(t.flora.fungalcap.moisture>0);valid(s);
  step(s);assert.equal(s.jobs.some(j=>j.kind==='waterPlant'),false);
});

test('native held water cannot fund automatic tending and releasing the hold permits admission',()=>{
  const {s,depot}=fixture(),policy=configure(s,{harvest:false});
  assert.equal(setDepotHold(s,'surface',depot.x,depot.y,'water',true).ok,true);
  const before=totalResources(s).water+vaporWaterExports(s),held=depot.stock.water;step(s);assert.equal(policy.jobId,null);assert.equal(s.jobs.some(j=>j.kind==='waterPlant'),false);close(totalResources(s).water+vaporWaterExports(s),before);assert.equal(depot.stock.water,held);
  assert.equal(setDepotHold(s,'surface',depot.x,depot.y,'water',false).ok,true);step(s);
  const job=s.jobs.find(j=>j.id===policy.jobId);assert.ok(job);assert.equal(job.cost.water,.5);valid(s);
});

test('tending observations and action replay preserve state and expose named scheduling transitions',()=>{
  const {s,t}=fixture(),before=serialize(s);startRecording(s);const policy=configure(s,{harvest:false});
  assert.equal(executeAction(s,'simulation.step',{ticks:2}).ok,true);const snapshot=observe(s);
  assert.equal(snapshot.schemaVersion,TELEMETRY_VERSION);assert.equal(s.version,VERSION);
  assert.equal(snapshot.entities[policy.id].type,'cultivation_order');assert.equal(snapshot.entities['tile:surface:10:15'].derived.cultivationOrder,policy.id);
  assert.equal(systemFor('cultivation_order',['enabled']),'cultivation_orders');
  const stable=serialize(s),status=cultivationOrderStatus(s,policy);status.enabled=false;snapshot.entities[policy.id].water=false;assert.equal(serialize(s),stable);
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse),replay=deserialize(before);
  assert.ok(events(s).some(e=>e.id==='cultivation.order.configured'));assert.ok(events(s).some(e=>e.id==='cultivation.order.scheduled'));
  for(const row of rows)if(row.kind==='action.requested')assert.equal(executeAction(replay,row.action.id,row.action.args).ok,true);
  assert.equal(serialize(replay),serialize(s));assert.equal(t.flora.fungalcap.moisture,0);valid(s);
});
