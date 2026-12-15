import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, step } from '../src/simulation.js';
import { makeRegion } from '../src/region.js';
import { seasonStatus } from '../src/planet-seasons.js';
import { daylightStatus } from '../src/daylight.js';
import { climateStatus, CLIMATE_RULES } from '../src/planet-climate.js';
import { outsideTemperature, outsideTemperatureAt, updateThermal, validateThermal, temperature } from '../src/thermal.js';
import { storedWaterHeat } from '../src/water-thermal.js';
import { sectorDefinition, sectorWorld } from '../src/sector-sites.js';
import { createSectorSite } from '../src/sector-generation.js';
import { floraStatus } from '../src/flora.js';

const frontier='outcrop-pd';
const seasonalOffset=(s,id=frontier)=>seasonStatus(s,id)?.temperatureOffset??0;
function world(schema=2){return {seed:13,rng:917,tick:0,region:makeRegion(13),daylightCalendar:{schema,mode:'planetary'}};}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const heat=site=>site.rooms.reduce((n,r)=>n+r.heat,0)+site.tiles.reduce((n,t)=>n+(t.pipe?.heat||0)+(t.gasStore?.heat||0),0)+storedWaterHeat(site);
function sector(s){const planetId=s.region.sites[frontier].planetId,w=sectorWorld(s,planetId),entry={planetId,x:(w.landing.x+1)%w.width,y:w.landing.y},def=sectorDefinition(s,entry);return {entry,def};}

test('schema2 natural frontier temperature follows actual local sunset while home and orbital constants retain their rules',()=>{
  const s=world();assert.equal(climateStatus(s,frontier).ambient,8);s.tick=1;assert.equal(daylightStatus(s,frontier).daylight,false);
  assert.equal(climateStatus(s,frontier).ambient,-35);assert.equal(climateStatus(s,frontier).model,'local_daylight');assert.equal(climateStatus(s).ambient,8);
  for(const [id,value] of [['wreck',-60],['comet',-100],['solar',90],['derelict-pd',-60]]){const d=climateStatus(s,id);assert.equal(d.model,'legacy');assert.equal(d.ambient,value);assert.equal(d.dayAmbient,d.nightAmbient);}
});
test('schema1 preserves original fixed frontier and global surface temperatures even with planetary lighting',()=>{
  const s=world(1),{entry,def}=sector(s);s.sectorSites={[def.id]:entry};s.tick=1;
  assert.equal(daylightStatus(s,frontier).daylight,false);assert.equal(climateStatus(s,frontier).ambient,-60);assert.equal(climateStatus(s,def.id).ambient,8);
  s.tick=220;assert.equal(climateStatus(s,frontier).ambient,-60);assert.equal(climateStatus(s,def.id).ambient,-35);
  s.daylightCalendar.mode='legacy';assert.equal(climateStatus(s,frontier).ambient,-60);assert.equal(climateStatus(s,def.id).ambient,-35);
});
test('home boundaries and two-argument temperature helpers keep the original public behavior',()=>{
  const s=world();for(const tick of [0,219,220,299,300,519,520]){s.tick=tick;const expected=tick%300<220?8:-35;
    assert.equal(climateStatus(s).ambient,expected);assert.equal(outsideTemperature('surface',tick),expected);assert.equal(outsideTemperature({id:frontier,kind:'wreck'},tick),-60);assert.equal(outsideTemperature({id:frontier,kind:'wreck'},tick,s),climateStatus(s,frontier).ambient);}
});
test('surface sector climate shares its parent phase and status queries are detached and RNG neutral',()=>{
  const s=world(),{entry,def}=sector(s);s.sectorSites={[def.id]:entry};s.tick=1;const before=JSON.stringify(s),a=climateStatus(s,frontier),b=climateStatus(s,def.id);
  assert.deepEqual(a,b);a.ambient=999;assert.equal(climateStatus(s,frontier).ambient,-35);assert.equal(JSON.stringify(s),before);assert.equal(s.rng,917);
  for(const id of ['unknown','constructor','__proto__',null])assert.equal(climateStatus(s,id),null);assert.ok(Object.isFrozen(CLIMATE_RULES));
});
test('native frontier ambient retains each actual tile biome temperature offset',()=>{
  const s=createGame(13),site=s.sites[frontier],tiles=site.tiles.filter(t=>Number.isFinite(t.temperatureOffset)&&t.temperatureOffset!==0);assert.ok(tiles.length>0);assert.equal(site.thermal.ambient,8+seasonalOffset(s));
  const unlabelled=site.tiles.find(t=>t.temperatureOffset===undefined);assert.ok(unlabelled);near(outsideTemperatureAt(site,unlabelled.x,unlabelled.y,unlabelled.z),8+seasonalOffset(s));
  for(const t of tiles.slice(0,10))near(outsideTemperatureAt(site,t.x,t.y,t.z),8+seasonalOffset(s)+t.temperatureOffset);
  step(s);assert.equal(site.thermal.ambient,-35+seasonalOffset(s));near(outsideTemperatureAt(site,unlabelled.x,unlabelled.y,unlabelled.z),-35+seasonalOffset(s));for(const t of tiles.slice(0,10))near(outsideTemperatureAt(site,t.x,t.y,t.z),-35+seasonalOffset(s)+t.temperatureOffset);validateThermal(s);
});
test('local night changes finite heat exchange rather than resetting room temperature or energy',()=>{
  // Prepared thermal compartment: copy the existing starting habitat to a
  // canonical frontier identity. This isolates heat exchange, not construction.
  const s=createGame(13),site=structuredClone(s.sites.surface);site.id=frontier;site.kind='wreck';site.thermal.ambient=8+seasonalOffset(s);s.sites={[frontier]:site};s.crew=[];s.jobs=[];
  for(const t of site.tiles){t.powered=false;t.allocated=0;}
  validateThermal(s);const before=heat(site),ledger=structuredClone(site.thermal),room=site.rooms[0],temp=temperature(room),rng=s.rng;
  s.tick=1;updateThermal(s);validateThermal(s);assert.equal(site.thermal.ambient,-35+seasonalOffset(s));assert.ok(temperature(room)<temp&&temperature(room)>site.thermal.ambient);assert.ok(site.thermal.environmentOut>ledger.environmentOut);
  const delta=(key)=>site.thermal[key]-ledger[key];near(heat(site)-before,delta('environmentIn')-delta('environmentOut')+delta('equipment')+delta('heating')-delta('cooling'));assert.equal(s.rng,rng);
});
test('detached frontier sector initialization uses current local climate and balances its fresh heat ledgers',()=>{
  const s=createGame(13);step(s);const {entry,def}=sector(s),before=serialize(s),result=createSectorSite(s,def);assert.equal(serialize(s),before);assert.equal(result.site.thermal.ambient,-35+seasonalOffset(s));
  const detached={...s,sectorSites:{...s.sectorSites,[def.id]:entry},sites:{[def.id]:result.site},creatures:result.creatures,crew:[],jobs:[]};validateThermal(detached);
  assert.equal(climateStatus(detached,def.id).ambient,climateStatus(s,frontier).ambient);assert.equal(result.site.rooms.length,0);assert.equal(result.site.power.output,0);
});
test('actual generated frontier sunberries use real temperate daylight and retain thermal night dormancy',()=>{
  const s=createGame(13),site=s.sites[frontier],tile=site.tiles.find(t=>t.flora?.sunberry&&outsideTemperatureAt(site,t.x,t.y,t.z)>=0&&outsideTemperatureAt(site,t.x,t.y,t.z)<=30);
  assert.ok(tile);const before=floraStatus(s,site,tile).find(p=>p.species==='sunberry');assert.equal(before.growthAllowed,true);
  step(s);const after=floraStatus(s,site,tile).find(p=>p.species==='sunberry');assert.equal(after.growthAllowed,false);assert.ok(after.growthReason);assert.equal(site.thermal.ambient,-35+seasonalOffset(s));
});
