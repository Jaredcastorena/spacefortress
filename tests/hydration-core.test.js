import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, step, order } from '../src/simulation.js';
import { HYDRATION, hydrationStatus, decayHydration, isDrinkableWater, drinkingGoals, drinkFromTile } from '../src/hydration.js';
import { workReadiness } from '../src/crew.js';
import { add, extract, totalResources, syncResources } from '../src/inventory.js';
import { packagedWater, packagedWaterHeat } from '../src/packaged-water.js';
import { parcelHeat, MELTING_KELVIN, WATER_LATENT_HEAT } from '../src/water-thermal.js';
import { positionOf, sameCell } from '../src/spatial.js';
import { openMeal } from '../src/meals.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);
const events=s=>exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row=>row.event?[row.event]:[]);
function fixture(){
  const s=createGame(1144),site=s.sites.surface,c=s.crew[0],store=at(site,8,10);
  for(const crew of s.crew){for(const labor of Object.keys(crew.labors))crew.labors[labor]=false;crew.life.policy='work';crew.hunger=crew.energy=crew.oxygen=100;}
  for(const t of site.tiles){if(t.machine)t.machine.enabled=false;for(const inv of [t.stock,t.imports,t.drop,t.machine?.output])if(inv){delete inv.water;delete inv._waterHeat;}}
  Object.assign(c,positionOf(store),{job:null,intent:null,carry:null,delivery:null});add(store.stock,{water:1});syncResources(s);
  return {s,site,c,store};
}

test('new crew begin hydrated and pure status exposes exact recovery thresholds',()=>{
  const f=fixture();for(const c of f.s.crew){assert.equal(c.hydration,90);assert.equal(c.medical.hydrateRetryAt,0);}
  const before=JSON.stringify(f.c),status=hydrationStatus(f.c);assert.equal(status.percentage,90);assert.equal(status.state,'ready');assert.equal(status.ready,true);assert.equal(JSON.stringify(f.c),before);
  assert.equal(HYDRATION.perWater,200);assert.equal(HYDRATION.portion,.25);assert.equal(HYDRATION.recovered,85);
});

test('living local hydration decays while transit and deceased crew retain their value',()=>{
  const f=fixture();decayHydration(f.s,f.c);near(f.c.hydration,89.96);f.c.site='transit';decayHydration(f.s,f.c);near(f.c.hydration,89.96);
  f.c.site='surface';f.c.health=0;decayHydration(f.s,f.c);near(f.c.hydration,89.96);
});

test('hydration crossings emit named states and thirst blocks ordinary work',()=>{
  const f=fixture();f.c.hydration=35.02;startRecording(f.s);decayHydration(f.s,f.c);
  assert.equal(hydrationStatus(f.c).state,'thirsty');assert.ok(workReadiness(f.c).blockers.includes('thirsty'));
  f.c.hydration=10.02;decayHydration(f.s,f.c);f.c.hydration=.02;decayHydration(f.s,f.c);
  assert.deepEqual(events(f.s).filter(e=>e.id==='crew.hydration.state_changed').map(e=>e.next),['thirsty','critical','dehydrated']);
});

test('personal drinking extracts finite proportional packet heat and no replacement resource',()=>{
  const f=fixture();f.store.stock={...packagedWater(1,parcelHeat(1,310.15))};f.c.hydration=20;const before=totalResources(f.s),heat=packagedWaterHeat(f.store.stock);startRecording(f.s);
  const result=drinkFromTile(f.s,f.c,f.site,f.store);assert.equal(result.amount,.25);assert.equal(f.c.hydration,70);assert.equal(f.store.stock.water,.75);
  near(result.heat,heat*.25);near(packagedWaterHeat(f.store.stock),heat*.75);assert.equal(totalResources(f.s).waste,before.waste);
  const e=events(f.s).find(e=>e.id==='crew.water.consumed');assert.equal(e.reason,'personal');assert.equal(e.source.slot,'stock');assert.equal(e.previous,20);assert.equal(e.next,70);
});

test('the last recovery portion stops at85 and never consumes excess water',()=>{
  const f=fixture();f.c.hydration=84;const result=drinkFromTile(f.s,f.c,f.site,f.store);
  near(result.amount,.005);assert.equal(f.c.hydration,85);near(f.store.stock.water,.995);assert.equal(drinkFromTile(f.s,f.c,f.site,f.store),null);
});

test('a nearly empty source credits only the actual available portion',()=>{
  const f=fixture();f.store.stock={water:.03};f.c.hydration=20;const result=drinkFromTile(f.s,f.c,f.site,f.store);
  near(result.amount,.03);near(f.c.hydration,26);assert.equal(f.store.stock.water||0,0);assert.equal(drinkingGoals(f.s,f.c,f.site).length,0);
});

for(const [name,heat] of [['frozen',100],['mixed',MELTING_KELVIN-WATER_LATENT_HEAT/2],['hot',319.15]])test(`${name} packaged water is not a personal drinking source`,()=>{
  const f=fixture();f.store.stock=packagedWater(1,heat);f.c.hydration=20;assert.equal(isDrinkableWater(f.store.stock),false);
  assert.equal(drinkingGoals(f.s,f.c,f.site).length,0);assert.equal(drinkFromTile(f.s,f.c,f.site,f.store),null);assert.equal(f.c.hydration,20);assert.equal(f.store.stock.water,1);
});

test('fully liquid water at0C and45C is eligible but empty or invalid packets are not',()=>{
  for(const kelvin of [273.15,318.15])assert.equal(isDrinkableWater(packagedWater(1,kelvin)),true);
  for(const value of [{},{water:0},{water:1,_waterHeat:-1}])assert.equal(isDrinkableWater(value),false);
});

test('native withdrawal holds exclude water until released',()=>{
  const f=fixture();f.c.hydration=20;f.store.storage.withdrawalHolds=['water'];assert.equal(drinkingGoals(f.s,f.c,f.site).length,0);assert.equal(drinkFromTile(f.s,f.c,f.site,f.store),null);
  f.store.storage.withdrawalHolds=[];assert.equal(drinkFromTile(f.s,f.c,f.site,f.store).amount,.25);
});

test('pending haul claims protect promised water while leaving a finite unclaimed remainder',()=>{
  const f=fixture(),other=f.s.crew[1];f.c.hydration=20;
  other.intent={type:'haul',target:positionOf(f.store),source:'stock',items:{water:.9},destination:{kind:'input',target:{x:13,y:10,z:0}}};
  const result=drinkFromTile(f.s,f.c,f.site,f.store);near(result.amount,.1);near(f.c.hydration,40);near(f.store.stock.water,.9);assert.equal(drinkFromTile(f.s,f.c,f.site,f.store),null);
});

test('machine output and carried or paid cargo never substitute for public drinking supplies',()=>{
  const f=fixture();f.store.stock.water=0;f.c.hydration=20;f.c.carry={water:1};f.c.delivery={kind:'shuttle'};
  at(f.site,13,10).machine.output={water:1};assert.equal(drinkingGoals(f.s,f.c,f.site).length,0);assert.equal(drinkFromTile(f.s,f.c,f.site,f.store),null);assert.equal(f.c.carry.water,1);
});

test('public drop and intact dock imports are physical sources at their actual tile',()=>{
  const f=fixture();f.store.stock.water=0;f.c.hydration=20;const t=at(f.site,10,10);t.drop={water:.1};Object.assign(f.c,positionOf(t));assert.equal(drinkFromTile(f.s,f.c,f.site,t).amount,.1);assert.equal(t.drop,null);
  t.building='dock';t.hp=0;t.imports={water:.2};assert.equal(drinkFromTile(f.s,f.c,f.site,t),null);t.hp=100;assert.equal(drinkFromTile(f.s,f.c,f.site,t).amount,.2);
});

test('drinking uses actual floor positions and cannot consume through the floor',()=>{
  const f=fixture();f.site.levels.push({z:1,name:'Drinking deck'});
  for(let y=0;y<f.site.size;y++)for(let x=0;x<f.site.size;x++)f.site.tiles.push({x,y,z:1,terrain:'void',building:null,hp:100,drop:null});
  const upper=at(f.site,8,10,1);Object.assign(upper,structuredClone(f.store),{z:1,stock:{water:.2}});f.c.hydration=20;
  assert.equal(drinkFromTile(f.s,f.c,f.site,upper),null);assert.ok(drinkingGoals(f.s,f.c,f.site).every(p=>p.z===0));
  Object.assign(f.c,positionOf(upper));assert.equal(drinkFromTile(f.s,f.c,f.site,upper).amount,.2);assert.equal(f.store.stock.water,1);
});

test('native recovery walks to public water then drinks to its recovery target within15ticks',()=>{
  const f=fixture();Object.assign(f.c,{x:11,y:10,hydration:20});const start=positionOf(f.c);step(f.s);
  assert.equal(f.c.intent?.type,'drink');assert.ok(!sameCell(positionOf(f.c),start));assert.ok(f.c.hydration<20);
  for(let n=1;n<15&&f.c.hydration<85;n++)step(f.s);
  assert.ok(f.c.hydration>=85);assert.ok(sameCell(positionOf(f.c),positionOf(f.store)));assert.ok(f.store.stock.water<1);
});

test('critical thirst preserves an already opened meal before seeking water',()=>{
  const f=fixture();f.c.hydration=5;f.c.hunger=60;f.c.intent={type:'meal',target:null,servings:8};openMeal(f.s,f.c,f.c.intent,extract(f.store.stock,{food:1}));
  step(f.s);assert.equal(f.c.medical.servings,8);assert.equal(f.c.intent?.type,'drink');assert.ok(f.c.hydration>5);
});

test('blocked critical drinking sets paid cargo down under its native job ownership',()=>{
  const f=fixture();f.store.storage.withdrawalHolds=['water'];const r=order(f.s,'surface',11,14,'build','solar');assert.equal(r.ok,true,r.message);const j=r.job,source=j.sources.find(source=>source.items.alloy);
  f.c.carry=extract(source.items,{alloy:1});f.c.delivery={kind:'job',target:positionOf(j),job:j.id};f.c.job=j.id;j.worker=f.c.id;f.c.hydration=5;const before=totalResources(f.s).alloy;
  step(f.s);assert.equal(f.c.carry,null);assert.equal(totalResources(f.s).alloy,before);assert.ok(j.sources.some(source=>sameCell(positionOf(source),positionOf(f.c))&&(source.items.alloy||0)>0));
});

test('air and temperature emergencies stay ahead of drinking',()=>{
  const air=fixture();air.c.oxygen=1;air.c.hydration=5;step(air.s);assert.equal(air.c.intent?.type,'air');assert.equal(air.store.stock.water,1);
  const heat=fixture();heat.c.thermalStress=50;heat.c.hydration=5;step(heat.s);assert.equal(heat.c.intent?.type,'temperature');assert.equal(heat.store.stock.water,1);
});

test('dehydration uses native injury and death while hydration above40 permits recovery',()=>{
  const f=fixture();f.store.storage.withdrawalHolds=['water'];f.c.hydration=0;const health=f.c.health;step(f.s);near(f.c.health,health-.5);assert.equal(f.c.medical.cause,'dehydration');
  f.c.health=.25;step(f.s);assert.equal(f.c.health,0);assert.equal(f.c.activity,'Deceased');
  const ready=fixture();ready.c.health=90;ready.c.hydration=50;step(ready.s);assert.ok(ready.c.health>90);
  const thirsty=fixture();thirsty.c.health=90;thirsty.c.hydration=40;step(thirsty.s);assert.equal(thirsty.c.health,90);
});
