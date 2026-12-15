import test from 'node:test';
import assert from 'node:assert/strict';
import { tileAt } from '../src/spatial.js';
import { initializeStorage, extract } from '../src/inventory.js';
import { packagedWater, packagedWaterHeat } from '../src/packaged-water.js';
import { initializeLiquids } from '../src/liquids.js';
import { initializePlumbing, newWaterPipe, operatePlumbing, plumbingStatus, validatePlumbing } from '../src/plumbing.js';
import { loadWater } from '../src/water-thermal.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);
function fixture(){
  const site={id:'surface',size:7,tiles:[],atmosphere:{tick:0},thermal:{waterInitial:0,waterLoaded:0,waterRemoved:0}};
  for(let y=0;y<7;y++)for(let x=0;x<7;x++)site.tiles.push({x,y,z:0,terrain:x===0||y===0||x===6||y===6?'rock':'floor',hp:100,powered:true,building:null});
  const s={tick:0,crew:[],jobs:[],sites:{surface:site}};initializeLiquids(s);initializePlumbing(s);
  const source=tileAt(site,{x:3,y:5,z:0}),intake=tileAt(site,{x:3,y:4,z:0}),pipeTile=tileAt(site,{x:3,y:3,z:0});
  source.building='waterReclaimer';initializeStorage(source);source.machine.output=packagedWater(.5,155);
  intake.building='waterIntake';initializeStorage(intake);intake.waterDevice.direction='n';pipeTile.waterPipe=newWaterPipe();
  return {s,site,source,intake,pipeTile,pipe:pipeTile.waterPipe};
}
test('water intake partially collects a finite recovered packet with exact heat and capacity accounting',()=>{
  const f=fixture();loadWater(f.site,f.pipe,1.8,{},540);f.site.plumbing.loaded+=1.8;
  const heatBefore=packagedWaterHeat(f.source.machine.output)+f.pipe.heat;
  const status=plumbingStatus(f.s,f.site,f.intake);assert.equal(status.inputSlot,'machine.output');near(status.targetFree,.2);
  operatePlumbing(f.s);near(f.pipe.water,2);near(f.source.machine.output.water,.3);
  near(packagedWaterHeat(f.source.machine.output),93);near(f.pipe.heat,602);
  near(packagedWaterHeat(f.source.machine.output)+f.pipe.heat,heatBefore);near(f.site.thermal.waterLoaded,602);validatePlumbing(f.s);
  const before=JSON.stringify(f.s);assert.equal(plumbingStatus(f.s,f.site,f.intake).blockedCode,'target_full');operatePlumbing(f.s);assert.equal(JSON.stringify(f.s),before);
});
test('a pending hauling pickup protects recovered water while an actual carried packet is counted only once',()=>{
  const f=fixture(),crew={id:'crew-1',site:'surface',health:100,carry:null,intent:{type:'haul',source:'output',target:{x:3,y:5,z:0},items:{water:.3},destination:{kind:'stock',target:{x:1,y:1,z:0}}}};
  f.s.crew.push(crew);const status=plumbingStatus(f.s,f.site,f.intake);near(status.reservedOutput,.3);near(status.sourceAvailable,.2);
  operatePlumbing(f.s);near(f.pipe.water,.2);near(f.source.machine.output.water,.3);near(f.pipe.heat,62);
  assert.equal(plumbingStatus(f.s,f.site,f.intake).blockedCode,'source_reserved');
  crew.carry=extract(f.source.machine.output,{water:.3});assert.deepEqual(f.source.machine.output,{});
  near(plumbingStatus(f.s,f.site,f.intake).reservedOutput,0);operatePlumbing(f.s);
  near(crew.carry.water+f.pipe.water,.5);near(packagedWaterHeat(crew.carry)+f.pipe.heat,155);validatePlumbing(f.s);
});
