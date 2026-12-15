import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { createGame,step,serialize,deserialize } from '../src/simulation.js';
import { makeRegion } from '../src/region.js';
import { seasonStatus,initializeSeasonCalendar } from '../src/planet-seasons.js';
import { daylightStatus } from '../src/daylight.js';
import { climateStatus } from '../src/planet-climate.js';
import { validateThermal } from '../src/thermal.js';
import { validateLiquids } from '../src/liquids.js';
import { validateWaterVapor } from '../src/water-vapor.js';
import { executeAction,createAgentInterface } from '../src/controls.js';
import { observe,startRecording,exportRecording,TELEMETRY_VERSION } from '../src/telemetry.js';

const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
const events=s=>rows(s).flatMap(row=>row.event?[row.event]:[]);
const act=(s,id,args)=>{const result=executeAction(s,id,args,'test');assert.equal(result.ok,true,result.message);};
function earlyBoundary(){
  // Calendar-only search: no maps, crew, resources or simulation ticks are run.
  for(let seed=1;seed<=4096;seed++){
    const world={tick:0,rng:seed,region:makeRegion(seed,false,3),daylightCalendar:{schema:2,mode:'planetary'}};
    initializeSeasonCalendar(world);
    for(const planet of Object.values(world.region.planets))if(planet.home!=='surface'){
      const status=seasonStatus(world,planet.home);
      if(status.ticksUntilChange<=2)return {seed,site:planet.home,planetId:planet.id,boundary:status.ticksUntilChange};
    }
  }
  assert.fail('No early quarter boundary in the declared4096-seed pure search');
}

test('seasons definitions and observations are detached, labeled and do not generate query events',()=>{
  const s=createGame(13),api=createAgentInterface(()=>s);startRecording(s);const before=serialize(s),view=observe(s),defs=api.definitions();
  assert.equal(TELEMETRY_VERSION,108);assert.equal(view.schemaVersion,108);
  assert.equal(view.entities.colony.seasonCalendar.schema,1);
  for(const site of Object.values(s.sites))assert.deepEqual(view.entities[`site:${site.id}`].derived.season,seasonStatus(s,site));
  defs.seasons.rotations.length=0;assert.deepEqual(api.definitions().seasons.rotations,[8,12,16]);
  view.entities['site:surface'].derived.season.temperatureOffset=999;
  assert.equal(serialize(s),before);assert.equal(events(s).length,0);assert.equal(rows(s).at(-1).active,true);
});
test('an unmodified new colony crosses a native season boundary within three ticks with exact continuation and replay',()=>{
  const selected=earlyBoundary(),s=createGame(selected.seed),initial=serialize(s),plain=deserialize(initial),initialSeason=seasonStatus(s,selected.site);
  assert.equal(initialSeason.ticksUntilChange,selected.boundary);assert.equal(s.tick,0);
  startRecording(s);const trace=[];let boundarySave=null,continued=null;
  try{
    for(let i=0;i<selected.boundary+1;i++){
      const before=Object.fromEntries(Object.values(s.sites).map(site=>[site.id,site.thermal.ambient]));
      act(s,'simulation.step',{ticks:1});step(plain);if(continued)step(continued);
      trace.push({id:'simulation.step',args:{ticks:1},tick:s.tick,season:seasonStatus(s,selected.site)});
      assert.equal(serialize(s),serialize(plain),'recording does not affect the native world');
      if(continued)assert.equal(serialize(s),serialize(continued),'saved boundary continues exactly');
      validateThermal(s);validateLiquids(s);validateWaterVapor(s);
      for(const site of Object.values(s.sites)){
        assert.equal(site.thermal.ambient,climateStatus(s,site).ambient);
        if(!seasonStatus(s,site).affectsSurface)assert.equal(site.thermal.ambient,before[site.id],'orbit retains its fixed baseline');
      }
      if(s.tick===selected.boundary){boundarySave=serialize(s);continued=deserialize(boundarySave);assert.equal(serialize(continued),boundarySave);}
    }
    assert.ok(s.tick<=3);assert.notEqual(seasonStatus(s,selected.site).season,initialSeason.season);
    const quarterEvents=events(s).filter(e=>e.id==='environment.season.changed'&&e.planetId===selected.planetId);
    assert.equal(quarterEvents.length,1);assert.equal(quarterEvents[0].entity,`planet:${selected.planetId}`);
    assert.equal(quarterEvents[0].previous,initialSeason.season);assert.equal(quarterEvents[0].next,seasonStatus(s,selected.site).season);
    assert.ok(events(s).some(e=>e.id==='environment.temperature.changed'&&e.entity===`site:${selected.site}`));
    assert.ok(rows(s).some(row=>row.changes?.some(change=>change.system==='planetary_seasons')));
    const recording=rows(s);assert.equal(recording.at(-1).active,true);
    const replay=deserialize(initial);for(const row of recording.filter(row=>row.kind==='action.requested'))act(replay,row.action.id,row.action.args);
    assert.equal(serialize(replay),serialize(s));assert.equal(serialize(deserialize(serialize(s))),serialize(s));
  }finally{
    const dir=process.env.SPACEFORTRESS_SEASON_EVIDENCE;if(dir){mkdirSync(dir,{recursive:true});writeFileSync(`${dir}/initial.json`,initial);writeFileSync(`${dir}/actions.json`,JSON.stringify(trace,null,2)+'\n');if(boundarySave)writeFileSync(`${dir}/boundary.json`,boundarySave);writeFileSync(`${dir}/terminal.json`,serialize(s));writeFileSync(`${dir}/result.json`,JSON.stringify({...selected,tick:s.tick,cap:3,season:seasonStatus(s,selected.site),limitation:'Fresh generated world and ordinary ticks only; no sustained-habitation claim.'},null,2)+'\n');}
  }
});
test('older region-generation constructors retain their original climate and no annual state',()=>{
  for(const regionSchema of [1,2]){
    const s=createGame(13,{regionSchema}),before=serialize(s),view=observe(s);assert.equal(Object.hasOwn(s,'seasonCalendar'),false);
    for(const site of Object.values(s.sites)){assert.equal(seasonStatus(s,site),null);assert.equal(view.entities[`site:${site.id}`].derived.season,null);}
    assert.equal(climateStatus(s).ambient,8);assert.equal(daylightStatus(s).period,300);assert.equal(serialize(s),before);
    assert.equal(serialize(deserialize(before)),before);
  }
});
