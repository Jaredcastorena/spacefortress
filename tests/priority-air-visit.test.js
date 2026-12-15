import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, step, serialize, deserialize } from '../src/simulation.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { initializeStorage, extract, add, syncResources } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { executeAction } from '../src/controls.js';
import { supplyRunStatus } from '../src/supply-runs.js';
import { gasAmount } from '../src/atmosphere.js';

const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');

test('a shipment arriving with air alone can unload, fill the tank, and recall automatically',()=>{
  // A booked outbound trip one tick before arrival. All freight is finite.
  // Arrival, freight work, hauling, tank loading and recall use normal ticks.
  const s=currentOutpost('outbound'), site=s.sites.wreck, tank=at(site,5,11);
  Object.assign(tank,{building:'gasTank',hp:100,terrain:'floor'});
  initializeStorage(tank);
  initializeElectrical(tank);
  refreshPower(s,site);
  add(s.shuttle.freight,extract(at(s.sites.surface,8,10).stock,{air:12}));
  syncResources(s);
  s.tick=32;
  s.mission.remaining=1;
  const run=s.supplyRun={id:'supply-'+s.nextId++,site:'wreck',phase:'outbound',jobId:null,
    crewIds:[...s.mission.crew],items:{air:12},createdAt:0,updatedAt:11,loadedAt:4,
    deliveredAt:null,returnedAt:null,reason:null,buildWait:48};
  assert.ok(executeAction(s,'gas.prioritize_air',{site:'wreck',x:5,y:11,amount:12},'test').ok);
  let sawJob=false, sawStop=false, replay=null;
  for(let i=0;i<80 && run.phase!=='returning';i++) {
    step(s);
    if (replay) {
      step(replay);
      assert.equal(digest(replay),digest(s));
    }
    if (run.phase==='unloading' && run.jobId) sawJob=true;
    if (run.phase==='building') {
      const stop=supplyRunStatus(s).constructionStop;
      assert.equal(stop.jobs.length+stop.plans.length,0);
      assert.equal(stop.airHaul.tank,'tile:wreck:5:11');
      assert.equal(stop.deadline,run.deliveredAt+48);
      sawStop=true;
      if (!replay && stop.airHaul.phase==='delivery') {
        replay=deserialize(serialize(s));
        assert.equal(digest(replay),digest(s));
      }
    }
  }
  assert.ok(sawJob && sawStop && replay);
  assert.equal(run.phase,'returning');
  assert.ok(s.tick<run.deliveredAt+48);
  assert.equal(s.mission.phase,'boarding');
  assert.equal(tank.machine.priorityAir,undefined);
  assert.equal(at(site,4,11).imports.air || 0,0);
  assert.equal(s.shuttle.freight.air || 0,0);
  assert.equal(gasAmount(site.gasNetwork.loaded)+(tank.machine.input.air || 0),12);
});
