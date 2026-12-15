import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at } from '../src/simulation.js';
import { injure, treatmentReady, medicalRest } from '../src/medicine.js';
function clinic(){
  const s=createGame(1141),site=s.sites.surface,p=s.crew[0],worker=s.crew.find(c=>c.role==='Medic');
  at(site,10,9).building='medicalCot';Object.assign(p,{x:10,y:9,z:0,hunger:90,oxygen:100});injure(s,p,30,'debris impact');
  p.medical.bed={x:10,y:9,z:0};p.intent={type:'medical',target:{x:10,y:9,z:0}};Object.assign(worker,{x:9,y:9,z:0});
  return {s,site,p,worker,j:{site:'surface',x:10,y:9,z:0,patient:p.id}};
}
test('treatment requires hydration independently of food, air and the actual medical bed',()=>{
  const f=clinic();f.p.hydration=34.99;assert.equal(treatmentReady(f.s,f.j,f.worker),false);
  f.p.hydration=35;assert.equal(treatmentReady(f.s,f.j,f.worker),true);
  f.p.hunger=34;assert.equal(treatmentReady(f.s,f.j,f.worker),false);
});
test('treated injury recovery waits for hydration and resumes without creating water',()=>{
  const f=clinic();f.p.medical.treated=10;f.p.hydration=40;const before={health:f.p.health,injury:f.p.medical.injury,treated:f.p.medical.treated};
  medicalRest(f.s,f.p,f.site);assert.equal(f.p.health,before.health);assert.equal(f.p.medical.injury,before.injury);assert.equal(f.p.medical.treated,before.treated);
  f.p.hydration=41;medicalRest(f.s,f.p,f.site);assert.ok(f.p.health>before.health);assert.ok(f.p.medical.injury<before.injury);assert.ok(f.p.medical.treated<before.treated);assert.equal(f.p.hydration,41);
});
