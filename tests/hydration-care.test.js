import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, order, cancelJob, step } from '../src/simulation.js';
import { HYDRATION, hydratePatient, hydrationCareReady, completeHydrating, prepareHydrationCare, reconcileHydrationCare } from '../src/hydration.js';
import { injure } from '../src/medicine.js';
import { atCot } from '../src/nursing.js';
import { laborFor } from '../src/crew.js';
import { extract, add, totalResources, syncResources } from '../src/inventory.js';
import { packagedWater, packagedWaterHeat } from '../src/packaged-water.js';
import { parcelHeat } from '../src/water-thermal.js';
import { positionOf, sameCell } from '../src/spatial.js';
import { startRecording, exportRecording, recordingStatus } from '../src/telemetry.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);
const events=s=>exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row=>row.event?[row.event]:[]);
function fixture(){
  const s=createGame(1145),site=s.sites.surface,p=s.crew[0],medic=s.crew[5],store=at(site,8,10);
  for(const c of s.crew){for(const labor of Object.keys(c.labors))c.labors[labor]=false;c.life.policy='work';c.hunger=c.energy=c.oxygen=100;}
  for(const t of site.tiles){if(t.machine)t.machine.enabled=false;for(const inv of [t.stock,t.imports,t.drop,t.machine?.output])if(inv){delete inv.water;delete inv._waterHeat;}}
  at(site,10,9).building='medicalCot';Object.assign(p,{x:10,y:9,z:0,hydration:20});injure(s,p,30,'fixture');p.medical.bed={x:10,y:9,z:0};
  medic.labors.medicine=true;Object.assign(medic,{x:8,y:10,z:0});add(store.stock,{water:1});syncResources(s);return {s,site,p,medic,store};
}
function request(f){return order(f.s,f.p.site,f.p.x,f.p.y,'hydrate',f.p.id,f.p.z);}
function admitted(f){const r=request(f);assert.equal(r.ok,true,r.message);return r.job;}
function release(s,c){const j=s.jobs.find(j=>j.id===c.job);if(j)j.worker=null;c.job=null;}
function staged(f,j){for(const source of j.sources){const packet=extract(source.items,{water:source.items.water||0});if(packet)add(j.materials,packet);}Object.assign(f.medic,{x:9,y:9,z:0,job:j.id});j.worker=f.medic.id;}

test('bedside hydration is medicine labor with one paid finite quarter-water reservation',()=>{
  const f=fixture(),before=totalResources(f.s).water,j=admitted(f);assert.equal(laborFor(j),'medicine');assert.equal(j.building,null);assert.equal(j.patient,f.p.id);assert.deepEqual(j.cost,{water:.25});assert.equal(j.work,4);
  near(j.sources.reduce((sum,source)=>sum+(source.items.water||0),0),.25);near(f.store.stock.water,.75);assert.equal(totalResources(f.s).water,before);assert.deepEqual(j.materials,{});assert.equal(f.p.hydration,20);
});

test('bedside water and food coexist but duplicate water orders for the patient reject',()=>{
  const f=fixture(),j=admitted(f);f.p.hunger=20;const feed=order(f.s,'surface',10,9,'feed',f.p.id);assert.equal(feed.ok,true,feed.message);
  assert.equal(request(f).ok,false);assert.equal(f.s.jobs.filter(job=>job.kind==='hydrate').length,1);assert.ok(f.s.jobs.includes(j));
});

test('mobile, transported, moved and dead patients are not eligible bedside water targets',()=>{
  for(const mutate of [f=>{f.p.medical.bed=null;},f=>{f.medic.rescue={patient:f.p.id,carrying:true};},f=>{f.p.x++;},f=>{f.p.health=0;}]){
    const f=fixture(),target={site:'surface',patient:f.p.id,x:10,y:9,z:0};mutate(f);assert.equal(hydratePatient(f.s,target),null);assert.equal(order(f.s,'surface',10,9,'hydrate',f.p.id).ok,false);
  }
});

test('reservation accepts only fully liquid water within the drinking temperature range',()=>{
  for(const heat of [100,233.15,319.15]){const f=fixture();f.store.stock=packagedWater(1,heat);const before=structuredClone(f.store.stock);assert.equal(request(f).ok,false);assert.deepEqual(f.store.stock,before);assert.equal(f.s.jobs.length,0);}
  const f=fixture();f.store.stock=packagedWater(1,318.15);const j=admitted(f);near(packagedWaterHeat(j.sources[0].items),parcelHeat(.25,318.15));
});

test('water holds and pending native pickup claims prevent bedside reservation theft',()=>{
  const held=fixture();held.store.storage.withdrawalHolds=['water'];assert.equal(request(held).ok,false);assert.equal(held.store.stock.water,1);
  const claimed=fixture();claimed.s.crew[1].intent={type:'haul',target:positionOf(claimed.store),source:'stock',items:{water:.9},destination:{kind:'input',target:{x:13,y:10,z:0}}};assert.equal(request(claimed).ok,false);assert.equal(claimed.store.stock.water,1);
});

test('reservation filters unsafe sources while atomically combining eligible finite sources',()=>{
  const f=fixture();f.store.stock=packagedWater(1,330);at(f.site,9,10).drop={water:.1};at(f.site,10,10).drop={water:.15};
  const j=admitted(f);near(j.sources.reduce((sum,source)=>sum+source.items.water,0),.25);assert.equal(f.store.stock.water,1);assert.ok(j.sources.every(source=>source.kind==='drop'));
});

test('cancelling reserved water refunds exact mass and heat with a120tick explicit retry',()=>{
  const f=fixture();f.store.stock=packagedWater(1,310.15);const j=admitted(f),before=totalResources(f.s).water;
  cancelJob(f.s,j.id);near(totalResources(f.s).water,before);assert.equal(f.p.medical.hydrateRetryAt,f.s.tick+120);assert.equal(f.s.jobs.length,0);
  prepareHydrationCare(f.s,order,cancelJob,release);assert.equal(f.s.jobs.length,0);
  const packets=f.site.tiles.flatMap(t=>[t.stock,t.drop,t.imports]).filter(inv=>inv?.water);near(packets.reduce((sum,inv)=>sum+packagedWaterHeat(inv),0),parcelHeat(1,310.15));
});

test('cancelling a carried bedside parcel retains its physical water without consuming it',()=>{
  const f=fixture(),j=admitted(f),source=j.sources[0];f.medic.carry=extract(source.items,{water:.25});f.medic.delivery={kind:'job',target:positionOf(j),job:j.id};f.medic.job=j.id;j.worker=f.medic.id;const before=totalResources(f.s).water;
  cancelJob(f.s,j.id);assert.equal(totalResources(f.s).water,before);assert.equal(f.p.hydration,20);assert.equal(f.medic.job,null);assert.equal(f.medic.delivery,null);assert.equal(f.medic.carry.water,.25);
});

test('moved or recovered patients cancel and refund paid work through reconciliation',()=>{
  for(const mutate of [f=>{f.p.x++;},f=>{f.p.medical.bed=null;},f=>{f.p.health=0;}]){
    const f=fixture(),j=admitted(f),before=totalResources(f.s).water;mutate(f);reconcileHydrationCare(f.s,cancelJob);
    assert.equal(f.s.jobs.includes(j),false);assert.equal(totalResources(f.s).water,before);assert.equal(f.p.medical.hydrateRetryAt,0);
  }
});

test('bedside completion requires the actual patient floor and consumes owned material once',()=>{
  const f=fixture(),j=admitted(f);staged(f,j);f.medic.z=1;assert.equal(hydrationCareReady(f.s,j,f.medic),false);assert.equal(completeHydrating(f.s,j,f.medic),false);assert.equal(j.materials.water,.25);
  f.medic.z=0;startRecording(f.s);assert.equal(completeHydrating(f.s,j,f.medic),true);assert.equal(f.p.hydration,70);assert.equal(j.materials.water||0,0);assert.equal(completeHydrating(f.s,j,f.medic),false);
  const e=events(f.s).find(e=>e.id==='crew.water.consumed');assert.equal(e.reason,'bedside');assert.deepEqual(e.source,{entity:j.id,slot:'materials'});assert.equal(e.amount,.25);
});

test('a paid bedside portion is consumed in full while hydration is capped at100',()=>{
  const f=fixture(),j=admitted(f);staged(f,j);f.p.hydration=99;assert.equal(completeHydrating(f.s,j,f.medic),true);assert.equal(f.p.hydration,100);assert.equal(j.materials.water||0,0);
});

test('automatic care waits for the45percent threshold and explicit cancellation retry',()=>{
  const f=fixture();f.p.hydration=45;prepareHydrationCare(f.s,order,cancelJob,release);assert.equal(f.s.jobs.length,0);
  f.p.hydration=44.99;prepareHydrationCare(f.s,order,cancelJob,release);const j=f.s.jobs.find(j=>j.kind==='hydrate');assert.ok(j);cancelJob(f.s,j.id);
  f.s.tick=119;prepareHydrationCare(f.s,order,cancelJob,release);assert.equal(f.s.jobs.length,0);f.s.tick=120;prepareHydrationCare(f.s,order,cancelJob,release);assert.equal(f.s.jobs.filter(j=>j.kind==='hydrate').length,1);
});

test('a sole medic releases hydration-blocked treatment while preserving its paid work',()=>{
  const f=fixture(),r=order(f.s,'surface',10,9,'treat',f.p.id);assert.equal(r.ok,true,r.message);const treatment=r.job;treatment.worker=f.medic.id;f.medic.job=treatment.id;treatment.remaining=7;
  prepareHydrationCare(f.s,order,cancelJob,release);assert.equal(treatment.worker,null);assert.equal(f.medic.job,null);assert.equal(treatment.remaining,7);assert.ok(f.s.jobs.includes(treatment));assert.ok(f.s.jobs.some(j=>j.kind==='hydrate'));
});

test('native medic pickup delivery and bedside work complete within30ticks without patient self-drinking',()=>{
  // Expanded worlds emit more events; retain the complete bounded care trace.
  const f=fixture(),water=f.store.stock.water,heat=packagedWaterHeat(f.store.stock);startRecording(f.s,{maxRecords:20000,maxBytes:64000000});let carried=false,reserved=false;
  for(let n=0;n<30&&!events(f.s).some(e=>e.id==='crew.water.consumed'&&e.reason==='bedside');n++){
    step(f.s);reserved||=f.s.jobs.some(j=>j.kind==='hydrate');carried||=f.medic.delivery?.kind==='job'&&f.s.jobs.some(j=>j.kind==='hydrate'&&j.id===f.medic.delivery.job);
    assert.ok(sameCell(positionOf(f.p),{x:10,y:9,z:0}));assert.notEqual(f.p.intent?.type,'drink');
  }
  assert.equal(reserved,true);assert.equal(carried,true);assert.ok(atCot(f.s,f.p));near(f.store.stock.water,water-.25);
  assert.equal(recordingStatus(f.s).active,true,JSON.stringify(recordingStatus(f.s)));
  const consumed=events(f.s).filter(e=>e.id==='crew.water.consumed'&&e.actor===f.p.id);assert.equal(consumed.length,1);assert.equal(consumed[0].reason,'bedside');assert.equal(consumed[0].amount,HYDRATION.portion);near(consumed[0].heat,heat*(HYDRATION.portion/water));near(consumed[0].next-consumed[0].previous,HYDRATION.portion*HYDRATION.perWater);assert.equal(consumed[0].source.slot,'materials');assert.equal(f.s.jobs.some(j=>j.id===consumed[0].source.entity),false);assert.ok(f.p.hydration>60);
});
