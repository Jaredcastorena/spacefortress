import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, order } from '../src/simulation.js';
import { BUILDINGS, RECIPES } from '../src/data.js';
import { initializeStorage, spill, syncResources, totalResources } from '../src/inventory.js';
import { requiresConstructionFloor } from '../src/construction-placement.js';
import { createConstructionPlan, constructionPlanStatus, updateConstructionPlans } from '../src/construction-plans.js';
import { operateMachine, scheduleProduction, productionEligibility, projectedStock, inputBatchesWanted, setProductionOrder } from '../src/production.js';
import { setMachineEnabled } from '../src/industry.js';
import { fillRoom, refreshAtmosphere, roomAt } from '../src/atmosphere.js';
import { GAS_REFERENCE_KELVIN, GAS_HEAT_CAPACITY, gasLatentHeat, roomHeatCapacity, roomKelvin, parcelHeat as airHeat } from '../src/gas-thermal.js';
import { WATER_REFERENCE_KELVIN, waterCapacity, parcelHeat as waterHeat } from '../src/water-thermal.js';
import { packagedAirHeat, packagedWaterHeat } from '../src/packaged-water.js';
import { startRecording, exportRecording, roomEntityId, tileEntityId } from '../src/telemetry.js';

// Isolated native work boundaries: fixtures supply a real machine input, a ready
// adjacent operator and a powered room. No ordinary colony ticks or free work.
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row=>row.event?[row.event]:[]);
function setTemperature(f,kelvin) { f.room.heat=roomHeatCapacity(f.room)*kelvin+gasLatentHeat(f.room.gas);refreshAtmosphere(f.site); }
function fixture(building='waterReclaimer',kelvin=WATER_REFERENCE_KELVIN) {
  const s=createGame(1133),site=s.sites.surface,t=at(site,13,10),c=s.crew[0];
  for(const tile of site.tiles)if(tile.machine)tile.machine.enabled=false;
  t.building=building;delete t.machine;initializeStorage(t);t.powered=true;t.hp=100;
  t.machine.input={...RECIPES[building].input};
  for(const crew of s.crew){crew.labors.production=false;crew.labors.hauling=false;}
  Object.assign(c,{x:12,y:10,z:0,job:null,intent:null,carry:null,delivery:null,oxygen:100,hunger:100,energy:100});
  c.life.policy='work';c.labors.production=true;c.skills.production.level=2;
  const room=roomAt(site,t.x,t.y,0);assert.ok(room);fillRoom(room);
  const f={s,site,t,c,room};setTemperature(f,kelvin);return f;
}
function queue(f) {
  scheduleProduction(f.s,order);
  const j=f.s.jobs.find(j=>j.kind==='operate'&&j.site===f.site.id&&j.x===f.t.x&&j.y===f.t.y&&j.z===0);
  assert.ok(j,f.t.machine.status);j.worker=f.c.id;f.c.job=j.id;return j;
}
function finish(f,j=queue(f)) {
  const completed=f.t.machine.completed;
  for(let n=0;n<100&&f.s.jobs.includes(j);n++)operateMachine(f.s,f.c,j,f.site);
  assert.equal(f.t.machine.completed,completed+1,f.t.machine.status);
  assert.equal(f.s.jobs.includes(j),false);return j;
}
function configure(f,mode,limit) {const r=setProductionOrder(f.s,f.site.id,f.t.x,f.t.y,mode,limit);assert.equal(r.ok,true,r.message);}
function clearPublicWater(f) {
  for(const t of f.site.tiles)for(const inv of [t.stock,t.drop,t.imports,t.machine?.output])if(inv){delete inv.water;delete inv._waterHeat;}
  for(const c of f.s.crew)if(c.carry){delete c.carry.water;delete c.carry._waterHeat;}
}
function placement() {
  const s=createGame(1134),site=s.sites.surface;
  for(const t of site.tiles){if(t.stock)t.stock={};if(t.imports)t.imports={};t.drop=null;}
  for(let y=10;y<=16;y++)for(let x=10;x<=16;x++){
    const t=at(site,x,y);Object.assign(t,{terrain:'ground',building:null,drop:null});
    for(const key of ['machine','deposit','fire','verticalLink','cable','pipe','waterPipe'])delete t[key];
  }
  Object.assign(s.crew[0],{site:'surface',x:14,y:14,z:0});
  return {s,site,t:at(site,12,13),source:at(site,11,13)};
}

test('water reclamation has one finite staffed recipe and no construction-production mode',()=>{
  const f=fixture();assert.deepEqual(BUILDINGS.waterReclaimer.cost,{alloy:5,components:1});
  assert.equal(BUILDINGS.waterReclaimer.work,10);assert.equal(BUILDINGS.waterReclaimer.demand,3);assert.equal(BUILDINGS.waterReclaimer.noise,1);
  assert.deepEqual(RECIPES.waterReclaimer,{input:{waste:1},output:{water:.5},duration:40,minSkill:2,air:40,temperature:[5,45]});
  assert.equal(f.t.machine.order.mode,'continuous');assert.equal(inputBatchesWanted(f.s,f.site,f.t),2);
  const before=structuredClone(f.t.machine.order);assert.equal(setProductionOrder(f.s,'surface',13,10,'construction',0).ok,false);assert.deepEqual(f.t.machine.order,before);
});

test('direct reclamation construction requires an actual habitat floor and paid supplies',()=>{
  const f=placement();assert.equal(requiresConstructionFloor('waterReclaimer'),true);
  spill(f.source,{alloy:5,components:1});syncResources(f.s);
  assert.equal(order(f.s,'surface',12,13,'build','waterReclaimer').ok,false);assert.equal(f.s.jobs.length,0);
  f.t.terrain='floor';const before=totalResources(f.s),r=order(f.s,'surface',12,13,'build','waterReclaimer');
  assert.equal(r.ok,true,r.message);assert.deepEqual(r.job.cost,{alloy:5,components:1});assert.equal(r.job.work,10);
  assert.deepEqual(r.job.sources.map(source=>source.items).reduce((sum,items)=>({alloy:sum.alloy+(items.alloy||0),components:sum.components+(items.components||0)}),{alloy:0,components:0}),r.job.cost);
  assert.deepEqual(totalResources(f.s),before);assert.equal(f.t.building,null);
});

test('an explicit floor pair admits only the paid floor while reclamation waits for completion',()=>{
  const f=placement(),before=totalResources(f.s),r=createConstructionPlan(f.s,'surface',12,13,'waterReclaimer',0,undefined,3,'alloy');
  assert.equal(r.ok,true,r.message);assert.equal(r.created.length,2);assert.deepEqual(totalResources(f.s),before);assert.equal(f.t.terrain,'ground');
  spill(f.source,{alloy:6,components:1});syncResources(f.s);updateConstructionPlans(f.s,{order});
  assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].building,'floor');assert.deepEqual(f.s.jobs[0].cost,{alloy:1});
  assert.equal(constructionPlanStatus(f.s,r.plan).foundation.state,'active');assert.equal(f.t.building,null);
  updateConstructionPlans(f.s,{order});assert.equal(f.s.jobs.length,1);assert.equal(f.s.constructionPlans.plans.length,1);
});

test('native operator work consumes one delivered waste and yields exactly half a water',()=>{
  const f=fixture(),before=totalResources(f.s);configure(f,'batches',1);startRecording(f.s);
  const j=queue(f);operateMachine(f.s,f.c,j,f.site);
  assert.equal(f.t.machine.input.waste||0,0);assert.equal(f.t.machine.batch.waste,1);assert.equal(f.t.machine.output.water||0,0);assert.ok(f.t.machine.progress>0&&f.t.machine.progress<40);
  finish(f,j);assert.deepEqual(f.t.machine.batch,{});assert.equal(f.t.machine.output.water,.5);assert.equal(f.t.machine.order.remaining,0);
  const after=totalResources(f.s);near(after.water-before.water,.5);near(before.waste-after.waste,1);
  const started=events(f.s).find(e=>e.id==='production.batch.started'),done=events(f.s).find(e=>e.id==='production.batch.completed');
  assert.equal(started.recipe,'waterReclaimer');assert.deepEqual(started.input,{waste:1});assert.equal(done.recipe,'waterReclaimer');assert.equal(done.output.water,.5);
  scheduleProduction(f.s,order);assert.equal(f.s.jobs.length,0);
});

test('a second finite batch needs its own delivered waste and stops after the requested count',()=>{
  const f=fixture();f.t.machine.input.waste=2;configure(f,'batches',2);finish(f);assert.equal(f.t.machine.order.remaining,1);finish(f);
  assert.equal(f.t.machine.output.water,1);assert.equal(f.t.machine.input.waste||0,0);assert.equal(f.t.machine.order.remaining,0);assert.equal(inputBatchesWanted(f.s,f.site,f.t),0);
  scheduleProduction(f.s,order);assert.equal(f.s.jobs.length,0);
});

test('stock target includes each queued promise once while letting its own operation finish',()=>{
  const f=fixture();clearPublicWater(f);f.t.machine.input.waste=2;configure(f,'stock',1);
  assert.equal(projectedStock(f.s,f.site,'water'),0);const j=queue(f);assert.equal(projectedStock(f.s,f.site,'water'),.5);
  scheduleProduction(f.s,order);assert.ok(f.s.jobs.includes(j));finish(f,j);assert.equal(projectedStock(f.s,f.site,'water'),.5);
  const second=queue(f);assert.equal(projectedStock(f.s,f.site,'water'),1);scheduleProduction(f.s,order);assert.ok(f.s.jobs.includes(second));finish(f,second);
  assert.equal(f.t.machine.output.water,1);assert.equal(productionEligibility(f.s,f.site,f.t).blockedCode,'order_complete');assert.equal(inputBatchesWanted(f.s,f.site,f.t),0);
});

test('existing physical water meets a stock target without consuming staged waste',()=>{
  const f=fixture();clearPublicWater(f);spill(at(f.site,11,10),{water:1});configure(f,'stock',1);
  scheduleProduction(f.s,order);assert.equal(f.s.jobs.length,0);assert.equal(f.t.machine.input.waste,1);assert.equal(productionEligibility(f.s,f.site,f.t).blockedCode,'order_complete');
});

test('pause and a zero future order retain a committed batch for one resumed completion',()=>{
  const f=fixture();configure(f,'batches',1);const j=queue(f);operateMachine(f.s,f.c,j,f.site);const progress=f.t.machine.progress;
  configure(f,'batches',0);assert.equal(f.t.machine.batch.waste,1);assert.equal(setMachineEnabled(f.s,'surface',13,10,false).ok,true);
  assert.equal(f.s.jobs.includes(j),false);assert.equal(f.t.machine.progress,progress);assert.equal(f.t.machine.batch.waste,1);
  scheduleProduction(f.s,order);assert.equal(f.s.jobs.length,0);assert.equal(productionEligibility(f.s,f.site,f.t).blockedCode,'paused');
  assert.equal(setMachineEnabled(f.s,'surface',13,10,true).ok,true);f.t.powered=true;finish(f);
  assert.equal(f.t.machine.output.water,.5);assert.equal(f.t.machine.order.remaining,0);scheduleProduction(f.s,order);assert.equal(f.s.jobs.length,0);
});

test('fractional insufficient waste stays in input and produces no water',()=>{
  const f=fixture();f.t.machine.input.waste=.9;scheduleProduction(f.s,order);
  assert.equal(productionEligibility(f.s,f.site,f.t).blockedCode,'inputs');assert.equal(f.s.jobs.length,0);assert.equal(f.t.machine.input.waste,.9);assert.deepEqual(f.t.machine.batch,{});assert.deepEqual(f.t.machine.output,{});
});

for(const [name,code,change] of [
  ['power','power',f=>{f.t.powered=false;}],
  ['pressure','air',f=>{fillRoom(f.room,30);refreshAtmosphere(f.site);}],
  ['cold room','temperature',f=>setTemperature(f,277.15)],
  ['hot room','temperature',f=>setTemperature(f,319.15)],
  ['operator skill','no_qualified_operator',f=>{f.c.skills.production.level=1;}],
  ['output capacity','output_full',f=>{f.t.machine.output={water:12};}],
])test(`reclamation waits for ${name} without consuming waste`,()=>{
  const f=fixture();change(f);assert.equal(productionEligibility(f.s,f.site,f.t).blockedCode,code);
  scheduleProduction(f.s,order);const j=f.s.jobs.find(j=>j.kind==='operate');
  if(j){j.worker=f.c.id;f.c.job=j.id;operateMachine(f.s,f.c,j,f.site);}
  assert.equal(f.t.machine.input.waste,1);assert.deepEqual(f.t.machine.batch,{});assert.equal(f.t.machine.completed,0);
});

for(const kelvin of [283.15,293.15,308.15])test(`recovered water has an explicit reference-energy boundary in a ${kelvin} K room`,()=>{
  const f=fixture('waterReclaimer',kelvin),before=f.room.heat,capacity=roomHeatCapacity(f.room),gas=structuredClone(f.room.gas);
  const packagingIn=f.site.thermal.packagingIn,packagingOut=f.site.thermal.packagingOut,referenceHeat=waterHeat(.5,WATER_REFERENCE_KELVIN);
  const expectedKelvin=kelvin+(WATER_REFERENCE_KELVIN-kelvin)*(waterCapacity(.5)/(capacity+waterCapacity(.5)));
  configure(f,'batches',1);startRecording(f.s);const j=finish(f),heat=packagedWaterHeat(f.t.machine.output),exchange=heat-referenceHeat;
  near(heat,waterHeat(.5,expectedKelvin));near(roomKelvin(f.room),expectedKelvin);near(before-f.room.heat,exchange);near(f.room.heat+heat,before+referenceHeat);
  near(f.site.thermal.packagingIn-packagingIn,Math.max(0,-exchange));near(f.site.thermal.packagingOut-packagingOut,Math.max(0,exchange));assert.deepEqual(f.room.gas,gas);
  const packaged=events(f.s).filter(e=>e.id==='production.water.packaged');assert.equal(packaged.length,1);const e=packaged[0];
  assert.equal(e.entity,tileEntityId(f.site.id,f.t.x,f.t.y,0));assert.equal(e.actor,f.c.id);assert.equal(e.job,j.id);assert.equal(e.room,roomEntityId(f.site.id,f.room));assert.equal(e.amount,.5);
  near(e.referenceHeat,referenceHeat);near(e.heat,heat);near(e.roomExchange,exchange);
});

for(const kelvin of [263.15,333.15])test(`shared packaging preserves existing air arithmetic in a ${kelvin} K room`,()=>{
  const f=fixture('atmosphere',kelvin),before=f.room.heat,capacity=roomHeatCapacity(f.room),gas=structuredClone(f.room.gas);
  const ambient=roomKelvin(f.room),expected=ambient+(GAS_REFERENCE_KELVIN-ambient)*((10*GAS_HEAT_CAPACITY)/(capacity+10*GAS_HEAT_CAPACITY));
  configure(f,'batches',1);startRecording(f.s);finish(f);const heat=packagedAirHeat(f.t.machine.output),referenceHeat=airHeat(10,GAS_REFERENCE_KELVIN);
  assert.equal(heat,airHeat(10,expected));near(before-f.room.heat,heat-referenceHeat);assert.deepEqual(f.room.gas,gas);
  const e=events(f.s).find(e=>e.id==='production.air.packaged');assert.equal(e.amount,10);assert.equal(e.referenceHeat,referenceHeat);assert.equal(e.heat,heat);assert.equal(e.roomExchange,heat-referenceHeat);
  assert.equal(events(f.s).some(e=>e.id==='production.water.packaged'),false);
});
