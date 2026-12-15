import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { updateThermal,validateThermal,temperatureAt } from '../src/thermal.js';
import { roomAt } from '../src/atmosphere.js';
import { putWater,waterPhase,MELTING_KELVIN } from '../src/water-thermal.js';
import { validateLiquids } from '../src/liquids.js';
import { updateFlora,floraStatus } from '../src/flora.js';
import { FLORA } from '../src/flora-data.js';
import { seasonStatus } from '../src/planet-seasons.js';

// Prepared thermal fixtures isolate annual temperature from elapsed colony life.
// Stored room/gas energy stays intact; only the declared exterior clock advances.
function atSeason(s,tick){s.tick=tick;for(const site of Object.values(s.sites))site.atmosphere.tick=tick;}

test('prepared seasonal heat exchange freezes finite surface water gradually and preserves mass and energy ledgers',()=>{
  const initial=createGame(13),site=initial.sites.surface;
  const tile=site.tiles.find(t=>t.z===0&&t.terrain==='ground'&&!t.building&&!t.liquid&&!roomAt(site,t.x,t.y,t.z));
  assert.ok(tile);tile.temperatureOffset=-4;
  // One declared fixture parcel at the melting point, recorded once at creation.
  putWater(tile,1,MELTING_KELVIN,{floor:true});site.thermal.waterInitial+=MELTING_KELVIN;site.liquids.initial=(site.liquids.initial??0)+1;
  for(const [tick,season,ambient] of [[1200,'warm',16],[3600,'cold',0]]){
    const s=structuredClone(initial),current=s.sites.surface,target=current.tiles.find(t=>t.x===tile.x&&t.y===tile.y&&t.z===0),before=target.liquidHeat;
    atSeason(s,tick);assert.equal(seasonStatus(s).season,season);updateThermal(s);validateThermal(s);validateLiquids(s);
    assert.equal(current.thermal.ambient,ambient);assert.equal(temperatureAt(current,target.x,target.y,target.z),ambient-4);
    const phase=waterPhase(target,{floor:true});assert.equal(phase.total,1);assert.equal(target.liquid,1);
    if(season==='warm'){assert.equal(phase.ice,0);assert.ok(target.liquidHeat>before);assert.ok(phase.kelvin>MELTING_KELVIN);}
    else{assert.ok(phase.ice>0&&phase.ice<1);assert.equal(phase.kelvin,MELTING_KELVIN);assert.ok(target.liquidHeat<before,'cold removes finite heat rather than replacing it with the ambient temperature');}
  }
});
test('prepared warm and cold seasons change actual native plant growth through the same daylight and thermal rules',()=>{
  const initial=createGame(13),site=initial.sites.surface,tile=site.tiles.find(t=>t.flora?.sunberry&&t.terrain==='ground'&&!t.building&&!roomAt(site,t.x,t.y,t.z));
  assert.ok(tile);tile.temperatureOffset=-4;tile.flora.sunberry.biomass=45;
  for(const [base,allowed] of [[1200,true],[3600,false]]){
    const s=structuredClone(initial),current=s.sites.surface,target=current.tiles.find(t=>t.x===tile.x&&t.y===tile.y&&t.z===tile.z);
    const every=FLORA.sunberry.growthEvery;atSeason(s,base+(every-base%every)%every);updateThermal(s);validateThermal(s);
    const status=floraStatus(s,current,target).find(p=>p.species==='sunberry');assert.equal(status.growthAllowed,allowed);
    const before=target.flora.sunberry.biomass;updateFlora(s);
    if(allowed)assert.ok(target.flora.sunberry.biomass>before);else assert.equal(target.flora.sunberry.biomass,before);
  }
});
