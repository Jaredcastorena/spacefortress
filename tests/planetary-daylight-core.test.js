import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION, BUILDINGS } from '../src/data.js';
import { makeRegion } from '../src/region.js';
import { sectorSiteId } from '../src/sector-sites.js';
import { DAYLIGHT_RULES, initializeDaylightCalendar, daylightStatus, isDay } from '../src/daylight.js';
import { solarStatus } from '../src/solar.js';
import { initializeElectrical, initializePower, previewPower, updatePower } from '../src/power.js';
import { initializeCultivation, completePlanting, completeWatering, updateFlora, floraStatus, validateCultivation } from '../src/flora.js';
import { typedFood } from '../src/food-lots.js';

function world(seed=13,schema=3) {
  const s={version:VERSION,seed,rng:917,tick:0,nextId:1,region:makeRegion(seed,false,schema),sites:{},crew:[],jobs:[]};
  for(const d of Object.values(s.region.sites))s.sites[d.id]={id:d.id,kind:d.kind,size:5,levels:[{z:0}],rooms:[],thermal:{ambient:8},tiles:Array.from({length:25},(_,i)=>({x:i%5,y:Math.floor(i/5),z:0,terrain:'ground',building:null,hp:100,drop:null}))};
  initializeDaylightCalendar(s);return s;
}
const remote=s=>Object.values(s.region.planets).find(p=>p.home!=='surface');
const phase=(s,id,n)=>{const d=daylightStatus(s,id);s.tick=(n-d.offset+d.period)%d.period;};
function panel(s,id) {
  const site=s.sites[id],t=site.tiles[12];t.terrain='floor';t.building='solar';initializeElectrical(t);initializePower(s,site);return t;
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test('daylight new region3 uses planetary mode while home and older region generations retain original timing',()=>{
  for(const schema of [1,2,3]){const s=world(13,schema);assert.equal(s.daylightCalendar.mode,schema===3?'planetary':'legacy');
    for(const tick of [0,219,220,299,300,519,520]){s.tick=tick;const d=daylightStatus(s);assert.equal(d.daylight,tick%300<220);assert.equal(d.period,300);assert.equal(d.daylightTicks,220);assert.equal(d.offset,0);}}
});
test('daylight seeded profiles are stable detached queries without RNG or state changes',()=>{
  const s=world(),before=JSON.stringify(s),id=remote(s).home,d=daylightStatus(s,id);
  assert.deepEqual(d,{planetId:'planet-a-pd',mode:'planetary',period:360,daylightTicks:270,offset:269,phase:269,daylight:true,ticksUntilChange:1,nextTransition:'sunset'});
  d.offset=0;assert.equal(daylightStatus(s,id).offset,269);assert.equal(JSON.stringify(s),before);
  assert.deepEqual(daylightStatus(world(),id),daylightStatus(s,id));
});
test('daylight frontier profiles vary with planet and seed without changing colony randomness',()=>{
  const a=world(13),b=world(14),profiles=s=>Object.values(s.region.planets).filter(p=>p.home!=='surface').map(p=>{const d=daylightStatus(s,p.home);return [d.period,d.daylightTicks,d.offset];});
  assert.notDeepEqual(...profiles(a));assert.notDeepEqual(profiles(a),profiles(b));assert.equal(a.rng,917);assert.equal(b.rng,917);
});
test('daylight exact dawn dusk and wrap boundaries have positive countdowns',()=>{
  const s=world(),id=remote(s).home,{period,daylightTicks}=daylightStatus(s,id);
  for(const [p,light,count,next] of [[0,true,daylightTicks,'sunset'],[daylightTicks-1,true,1,'sunset'],[daylightTicks,false,period-daylightTicks,'sunrise'],[period-1,false,1,'sunrise']]){
    phase(s,id,p);const d=daylightStatus(s,id);assert.equal(d.phase,p);assert.equal(d.daylight,light);assert.equal(d.ticksUntilChange,count);assert.equal(d.nextTransition,next);assert.equal(isDay(s,id),light);}
  s.tick=Number.MAX_SAFE_INTEGER;const d=daylightStatus(s,id);assert.ok(Number.isSafeInteger(d.phase)&&d.phase>=0&&d.phase<period&&d.ticksUntilChange>0);
});
test('daylight surface orbital and surveyed sector definitions share their actual parent calendar',()=>{
  const s=world(),p=remote(s),entry={planetId:p.id,x:1,y:2},id=sectorSiteId(p.id,1,2);s.sectorSites={[id]:entry};const expected=daylightStatus(s,p.home);
  for(const def of Object.values(s.region.sites).filter(d=>d.planetId===p.id))assert.deepEqual(daylightStatus(s,def.id),expected);
  assert.deepEqual(daylightStatus(s,id),expected);assert.notEqual(expected.planetId,daylightStatus(s).planetId);
});
test('daylight legacy and absent calendars retain global timing at every known destination',()=>{
  const s=world();for(const calendar of [undefined,{schema:1,mode:'legacy'}]){s.daylightCalendar=calendar;
    for(const tick of [0,219,220,299,300]){s.tick=tick;for(const id of Object.keys(s.sites)){const d=daylightStatus(s,id);assert.equal(d.daylight,tick%300<220);assert.equal(d.period,300);assert.equal(d.offset,0);}}}
});
test('daylight unknown and prototype-named sites have no fabricated calendar',()=>{
  const s=world();for(const id of ['unknown','constructor','__proto__',null]){assert.equal(daylightStatus(s,id),null);assert.equal(isDay(s,id),false);}
  assert.ok(Object.isFrozen(DAYLIGHT_RULES));assert.ok(Object.isFrozen(DAYLIGHT_RULES.periods));
});
test('solar allocation follows local planetary night while home is still in daylight',()=>{
  const s=world(),id=remote(s).home,homePanel=panel(s,'surface'),remotePanel=panel(s,id);s.tick=1;
  assert.equal(isDay(s),true);assert.equal(isDay(s,id),false);assert.equal(solarStatus(s,s.sites[id],remotePanel).output,0);
  const home=previewPower(s,s.sites.surface),away=previewPower(s,s.sites[id]);
  assert.ok(home.networks.some(n=>n.output===BUILDINGS.solar.output));assert.ok(away.networks.every(n=>n.output===0));
  assert.equal(solarStatus(s,s.sites.surface,homePanel).output,BUILDINGS.solar.output);
});
test('solar local daylight retains physical battery charging damage and overhead occlusion',()=>{
  const s=world(),id=remote(s).home,site=s.sites[id],t=panel(s,id),bank=site.tiles[13];bank.terrain='floor';bank.building='battery';initializeElectrical(bank);initializePower(s,site);phase(s,id,0);
  const before=bank.charge;updatePower(s,site);assert.ok(bank.charge>before);const charged=bank.charge;
  phase(s,id,daylightStatus(s,id).daylightTicks);updatePower(s,site);near(bank.charge,charged);
  phase(s,id,0);t.hp=50;near(solarStatus(s,site,t).output,BUILDINGS.solar.output/2);t.hp=0;assert.equal(solarStatus(s,site,t).output,0);t.hp=100;
  site.levels.push({z:1});site.tiles.push(...Array.from({length:site.size**2},(_,i)=>({x:i%site.size,y:Math.floor(i/site.size),z:1,terrain:'void',building:null,hp:100})));site.tiles[site.size**2+t.y*site.size+t.x].terrain='floor';assert.equal(solarStatus(s,site,t).reason,'blocked');assert.equal(solarStatus(s,site,t).output,0);
});
test('flora native and paid cultivated sunberries obey local daylight with finite water use',()=>{
  const s=world(),id=remote(s).home,site=s.sites[id],tile=site.tiles[12];initializeCultivation(s);
  const job={id:`job-${s.nextId++}`,kind:'plant',site:id,x:tile.x,y:tile.y,z:0,building:null,plantSpecies:'sunberry',cost:{food:1},foodKinds:{sunberry:1},work:10,remaining:0,materials:typedFood('sunberry',1),sources:[]};
  s.jobs=[job];assert.equal(completePlanting(s,{id:'crew-0'},job).ok,true);s.jobs=[];
  const patch=tile.flora.sunberry,water={...job,id:`job-${s.nextId++}`,kind:'waterPlant',plantGeneration:patch.generation,cost:{water:.5},work:6,materials:{water:.5}};delete water.foodKinds;
  s.jobs=[water];assert.equal(completeWatering(s,{id:'crew-0'},water).ok,true);s.jobs=[];
  const native=site.tiles[11];native.flora={sunberry:{biomass:24,harvests:0,origin:'native',generation:'native'}};
  const beforeWater=patch.moisture,beforeBiomass=patch.biomass;
  const dark=Array.from({length:20},(_,i)=>i*30).find(t=>!daylightStatus({...s,tick:t},id).daylight);assert.notEqual(dark,undefined);s.tick=dark;updateFlora(s);near(patch.moisture,beforeWater);near(patch.biomass,beforeBiomass);assert.equal(native.flora.sunberry.biomass,24);
  const light=Array.from({length:20},(_,i)=>i*30).find(t=>daylightStatus({...s,tick:t},id).daylight);assert.notEqual(light,undefined);s.tick=light;updateFlora(s);near(patch.biomass,beforeBiomass+3);near(patch.moisture,beforeWater-3*.01875);assert.equal(native.flora.sunberry.biomass,25);validateCultivation(s);
});
test('flora local daylight still respects shade temperature and orbital habitat restrictions',()=>{
  const s=world(),p=remote(s),site=s.sites[p.home],t=site.tiles[12];phase(s,site.id,0);t.flora={sunberry:{biomass:24,harvests:0,origin:'native',generation:'native'}};
  assert.equal(floraStatus(s,site,t)[0].growthAllowed,true);site.thermal.ambient=-10;assert.equal(floraStatus(s,site,t)[0].growthAllowed,false);site.thermal.ambient=8;
  site.levels.push({z:1});site.tiles.push(...Array.from({length:site.size**2},(_,i)=>({x:i%site.size,y:Math.floor(i/site.size),z:1,terrain:'void',building:null,hp:100})));site.tiles[site.size**2+t.y*site.size+t.x].terrain='floor';assert.match(floraStatus(s,site,t)[0].growthReason,/overhead/);
  const orbital=Object.values(s.region.sites).find(d=>d.planetId===p.id&&d.template==='derelict'),o=s.sites[orbital.id],ot=o.tiles[12];ot.flora=structuredClone(t.flora);assert.match(floraStatus(s,o,ot)[0].growthReason,/daylight/);
});
