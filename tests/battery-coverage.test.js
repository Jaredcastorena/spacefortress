import assert from 'node:assert/strict';
import test from 'node:test';
import { at, createGame, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { batteryCoverage, refreshPower, updatePower, initializeElectrical, validatePower } from '../src/power.js';
import { powerDetails } from '../src/power-panels.js';
import { observe, changesBetween } from '../src/telemetry.js';
import { daylightStatus } from '../src/daylight.js';

function station() {
  const s=createGame(74219), site=s.sites.surface, bank=at(site,13,7);
  s.tick=219;
  refreshPower(s,site);
  const forecast=()=>batteryCoverage(s,site).find(row=>row.circuit===at(site,7,7).circuit);
  return {s,site,bank,forecast};
}
function runInDarkness(s,site,limit) {
  for(let i=0;i<limit;i++){
    s.tick++;
    assert.ok(!daylightStatus(s,site).daylight);
    updatePower(s,site);
    if(site.power.used<site.power.demand) return i;
  }
  return limit;
}

test('battery coverage follows standby and agrees with actual full-load ticks before the first brownout',()=>{
  const {s,site,bank,forecast}=station(), before=observe(s);
  assert.deepEqual(forecast(),{circuit:bank.circuit,nightTicks:80,covered:12,demandKW:8,usableKJ:100,limit:'charge',energyGapKJ:540});
  assert.ok(executeAction(s,'production.standby',{site:site.id,x:13,y:10,enabled:true}).ok);
  const raw=serialize(s), next=observe(s), expected=forecast();
  assert.equal(expected.covered,20);
  assert.equal(expected.energyGapKJ,300);
  assert.deepEqual(next.entities['site:surface'].derived.batteryCoverage,[expected]);
  assert.ok(changesBetween(before,next).some(d=>d.entity==='site:surface' && d.path[1]==='batteryCoverage' && d.system==='power'));
  next.entities['site:surface'].derived.batteryCoverage[0].covered=0;
  assert.match(powerDetails(site,bank,s),/20 of 80 ticks.*Short by 300 kJ/s);
  assert.ok(serialize(s)===raw);
  assert.equal(runInDarkness(s,site,23),expected.covered);
  refreshPower(s,site);
  validatePower(s,site);
});

test('damaged bank rate can stop the whole load while stored energy still covers the night',()=>{
  const {s,site,bank,forecast}=station();
  s.tick=290;
  bank.hp=20;
  refreshPower(s,site);
  const measured=forecast();
  assert.equal(measured.nightTicks,9);
  assert.equal(measured.energyGapKJ,0);
  assert.equal(measured.limit,'rate');
  assert.match(powerDetails(site,bank,s),/discharge rate/);
  assert.equal(measured.covered,0);
  assert.equal(runInDarkness(s,site,1),0);
  assert.ok(at(site,7,7).powered);
});

test('a second bank can become rate limited partway through discharge and a disconnected bank cannot help',()=>{
  const {s,site,bank,forecast}=station();
  const second=at(site,12,8);
  second.building='battery';
  initializeElectrical(second);
  second.charge=120;second.hp=25;site.energy.initial+=120;
  refreshPower(s,site);
  const measured=forecast();
  assert.equal(measured.usableKJ,220);
  assert.equal(measured.covered,13);
  assert.equal(measured.limit,'rate');
  assert.equal(runInDarkness(s,site,16),measured.covered);
  assert.ok(second.charge>0);
  second.cable.enabled=false;
  refreshPower(s,site);
  assert.notEqual(bank.circuit,second.circuit);
  assert.equal(forecast().usableKJ,0);
  assert.equal(forecast().limit,'charge');
  const isolated=batteryCoverage(s,site).find(row=>row.circuit===second.circuit);
  assert.equal(isolated.demandKW,0);
  assert.equal(isolated.covered,isolated.nightTicks);
  assert.equal(isolated.limit,null);
});

test('inactive banks are excluded and the upcoming daylight tick is never counted as night',()=>{
  const {s,site,bank,forecast}=station();
  bank.hp=0;
  refreshPower(s,site);
  assert.equal(forecast().usableKJ,0);
  assert.equal(forecast().covered,0);
  for(const [tick,nightTicks] of [[219,80],[220,79],[298,1],[299,0],[300,80]]) {
    s.tick=tick;
    assert.equal(forecast().nightTicks,nightTicks);
    if(!nightTicks)assert.match(powerDetails(site,at(site,7,7),s),/Sunrise next tick/);
  }
});

test('remote circuits follow their own planet even when home is still in daylight',()=>{
  const s=createGame(13);
  const home=daylightStatus(s).planetId;
  const site=Object.values(s.sites).find(t=>daylightStatus(s,t).planetId!==home);
  assert.ok(site);
  const d=daylightStatus(s,site);
  site.circuits=[{id:'local',cells:[],demand:3}];
  s.tick=(d.daylightTicks+1-d.offset+d.period)%d.period;
  const live=daylightStatus(s,site);
  assert.equal(live.daylight,false);
  assert.equal(daylightStatus(s).daylight,true);
  assert.equal(batteryCoverage(s,site)[0].nightTicks,live.ticksUntilChange-1);
  assert.notEqual(batteryCoverage(s,site)[0].nightTicks,80);
});
