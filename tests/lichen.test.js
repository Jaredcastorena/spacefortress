import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, step, serialize, deserialize } from '../src/simulation.js';
import { createAgentInterface, executeAction } from '../src/controls.js';
import { completeLichenCut, lichenCutEligibility, updateFlora, validateFlora } from '../src/flora.js';
import { LICHEN_CUT } from '../src/flora-data.js';
import { totalResources } from '../src/inventory.js';
import { startRecording, exportRecording, observe } from '../src/telemetry.js';
import { laborFor } from '../src/crew.js';

const target = {site:'surface',x:6,y:16,z:0,kind:'cutLichen'};
function setup(biomass=80) {
  const s = createGame(74219,{regionSchema:2}), site = s.sites.surface;
  const tile = at(site,target.x,target.y);
  tile.flora.lichen.biomass = biomass;
  return {s,site,tile};
}
const designate = s => executeAction(s,'job.order',target,'player');
const records = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const report = s => observe(s).entities['tile:surface:6:16'].derived.flora.find(p=>p.species==='lichen');

test('player and agent designate the same exclusive Production job without reserving biomass or food', () => {
  const {s,tile}=setup(), other=deserialize(serialize(s)), api=createAgentInterface(()=>other);
  const before=totalResources(s), view=report(s), rules=api.definitions().lichenCut;
  assert.deepEqual(rules,LICHEN_CUT);
  assert.equal(view.harvestable,false);
  assert.equal(view.cut.ok,true);
  rules.waste=9; view.cut.ok=false;
  assert.equal(report(s).cut.ok,true); assert.equal(api.definitions().lichenCut.waste,1);
  const result=designate(s);
  assert.ok(result.ok,result.message);
  assert.deepEqual(api.act('job.order',target),result);
  assert.ok(serialize(other)===serialize(s));
  assert.equal(laborFor(s.jobs.find(j=>j.id===result.job)),'production');
  assert.equal(designate(s).ok,false);
  assert.equal(executeAction(s,'job.order',{...target,kind:'build',building:'floor'},'test').ok,false);
  assert.equal(executeAction(s,'job.cancel',{job:result.job},'player').ok,true);
  assert.deepEqual(totalResources(s),before);
  assert.equal(tile.flora.lichen.biomass,80);
});

test('cutting requires a live exposed patch and cannot masquerade as food or construction', () => {
  const {s,site,tile}=setup(79.99);
  assert.equal(designate(s).reason,'low_biomass');
  for (const n of [0,-1,NaN,Infinity,101]) {
    tile.flora.lichen.biomass=n;
    assert.equal(lichenCutEligibility(s,site,tile).ok,false);
  }
  tile.flora.lichen.biomass=100;
  for (const extra of [{building:'lichen'},{building:'floor'},{material:'alloy'},{kind:'gather',building:'lichen'},{quantity:2}]) {
    assert.equal(executeAction(s,'job.order',{...target,...extra},'test').code,'invalid_arguments');
  }
  tile.fire={};
  assert.equal(lichenCutEligibility(s,site,tile).code,'fire');
  const blocked=designate(s);
  assert.equal(blocked.code,'simulation_rejected');
  assert.match(blocked.message,/Suppress the fire/);
  delete tile.fire;
  tile.building='wall'; assert.equal(designate(s).reason,'building');
  tile.building=null; delete tile.flora.lichen; assert.equal(designate(s).reason,'missing_lichen');
  assert.equal(s.jobs.length,0);
});

test('a grazing bristleback can invalidate an ordered cut without creating waste', () => {
  const {s,tile}=setup();
  s.tick=8;
  const job=designate(s);
  assert.ok(job.ok);
  startRecording(s); step(s);
  assert.equal(tile.flora.lichen.biomass,75);
  assert.equal(totalResources(s).waste,0);
  assert.ok(!s.jobs.some(j=>j.id===job.job));
  assert.ok(s.crew.every(c=>c.job!==job.job));
  const events=records(s).filter(r=>r.event).map(r=>r.event);
  assert.ok(events.some(e=>e.id==='animal.grazed' && e.lichen===5));
  assert.ok(events.some(e=>e.id==='job.cancelled'&&e.entity===job.job&&e.automatic));
  assert.ok(!events.some(e=>e.id==='flora.lichen.cut'));
});

test('an actual cut drops one waste locally and records the actor, patch, job and biomass transition once', () => {
  const {s,site,tile}=setup();
  // Put one production worker next to the patch. No hauling or browsing
  // animals can take the output before this inspection.
  s.creatures=[];
  for (const c of s.crew) for (const labor in c.labors) c.labors[labor]=false;
  const worker=s.crew[3];
  worker.x=6;worker.y=15;worker.labors.production=true;
  const before=totalResources(s), action=designate(s);
  assert.ok(action.ok,action.message);
  const job=s.jobs.find(j=>j.id===action.job);
  // Finish the last quantum. The full-length job is exercised in the colony trial.
  job.remaining=.5;
  startRecording(s);step(s);
  assert.equal(tile.flora.lichen.biomass,20);
  assert.equal(tile.flora.lichen.harvests,0);
  assert.equal(tile.drop.waste,1);
  assert.equal(totalResources(s).food,before.food);
  assert.equal(totalResources(s).fertilizer,before.fertilizer);
  assert.equal(totalResources(s).waste,before.waste+1);
  assert.equal(completeLichenCut(s,worker,job),false);
  const rows=records(s), cuts=rows.filter(r=>r.event?.id==='flora.lichen.cut');
  assert.deepEqual(cuts.map(r=>r.event),[{id:'flora.lichen.cut',entity:'flora:surface:6:16:lichen',
    target:'tile:surface:6:16',actor:worker.id,job:job.id,before:80,after:20,biomass:60,waste:1}]);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.entity==='tile:surface:6:16'&&c.system==='flora')));
  assert.ok(!s.jobs.includes(job));
  validateFlora(s);
});

test('surviving biomass can support another cut only after enough favorable growth cycles', () => {
  const {s,site,tile}=setup(20);
  site.thermal.ambient=10;
  for(let n=1;n<=30;n++){
    s.tick=n*60; updateFlora(s);
    assert.equal(tile.flora.lichen.biomass,20+2*n);
    assert.equal(lichenCutEligibility(s,site,tile).ok,n===30);
  }
  assert.equal(totalResources(s).waste,0);
});

test('a surviving bare patch shows the wait reason and recovers in favorable weather', () => {
  const {s,site,tile}=setup(0);
  site.thermal.ambient=10;
  const cut=report(s).cut;
  assert.equal(cut.ok,false);
  assert.equal(cut.code,'low_biomass');
  assert.equal(cut.message,'Wait for at least 80 biomass.');
  s.tick=60;
  updateFlora(s);
  assert.equal(tile.flora.lichen.biomass,2);
  assert.equal(designate(s).reason,'low_biomass');
});
