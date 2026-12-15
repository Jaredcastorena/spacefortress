import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame } from '../src/simulation.js';
import { seasonStatus } from '../src/planet-seasons.js';
import { daylightStatus } from '../src/daylight.js';
import { daylightDetails } from '../src/daylight-panels.js';
import { regionOverview } from '../src/region-panels.js';
import { siteDefinitions } from '../src/region.js';
import { sectorDefinition, sectorWorld } from '../src/sector-sites.js';

const fingerprint=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
const remote=s=>Object.values(siteDefinitions(s)).find(def=>def.template==='outcrop');
function setPhase(s,id,phase) {
  const status=daylightStatus(s,id);s.tick=(phase-status.offset+status.period)%status.period;
}
function registerSector(s,parent) {
  const world=sectorWorld(s,parent.planetId),entry={planetId:parent.planetId,x:(world.landing.x+1)%world.width,y:world.landing.y};
  const def=sectorDefinition(s,entry);s.sectorSites??={};s.sectorSites[def.id]=entry;return def;
}

test('folded natural climate details show the actual local dawn and dusk baseline without changing state',()=>{
  const s=createGame(74219),def=remote(s),cycle=daylightStatus(s,def.id);
  assert.deepEqual(s.daylightCalendar,{schema:2,mode:'planetary'});
  for(const [phase,ambient,label] of [[0,8,'Daylight'],[cycle.daylightTicks-1,8,'Daylight'],[cycle.daylightTicks,-35,'Night'],[cycle.period-1,-35,'Night']]) {
    setPhase(s,def.id,phase);const offset=seasonStatus(s,def.id).temperatureOffset,effective=Math.round((ambient+offset)*1000)/1000;const before=fingerprint(s),html=daylightDetails(s,def.id);
    assert.ok(html.startsWith(`<details data-panel-key="daylight-${def.planetId}">`));
    assert.doesNotMatch(html,/<details[^>]*\bopen(?:\s|>)/);
    assert.ok(html.includes(`${label} ·`));
    assert.ok(html.includes(`<dt>Surface baseline now</dt><dd>${effective}°C</dd>`));
    assert.ok(html.includes(`Surface temperature follows this planet's daylight and seasonal offset: ${Math.round((8+offset)*1000)/1000}°C by day and ${Math.round((-35+offset)*1000)/1000}°C at night`));
    assert.match(html,/Tile biome temperature offsets apply separately/);
    assert.match(html,/Storms, rain, orbital eclipses and seasonal day-length variation are not simulated/);
    assert.doesNotMatch(html,/temperature changes from daylight are not simulated|Original temperature behavior retained/);
    assert.ok(regionOverview(s,def.planetId).includes(html));assert.equal(fingerprint(s),before);
  }
});

test('natural sectors share the parent baseline while biome offsets remain a separate tile condition',()=>{
  const s=createGame(74219),parent=remote(s),sector=registerSector(s,parent);
  const [tileA,tileB]=s.sites[parent.id].tiles;tileA.temperatureOffset=25;tileB.temperatureOffset=-25;
  for(const [phase,ambient] of [[0,8],[daylightStatus(s,parent.id).daylightTicks,-35]]) {
    setPhase(s,parent.id,phase);const effective=Math.round((ambient+seasonStatus(s,parent.id).temperatureOffset)*1000)/1000;const before=fingerprint(s),html=daylightDetails(s,parent);
    assert.equal(daylightDetails(s,sector),html);
    assert.ok(html.includes(`<dt>Surface baseline now</dt><dd>${effective}°C</dd>`));
    assert.match(html,/Tile biome temperature offsets apply separately/);
    assert.equal(s.sites[sector.id],undefined,'preview must not generate the sector map');
    assert.equal(fingerprint(s),before);
  }
});

test('schema1 planetary saves explain their retained fixed outcrop and original shared sector temperatures',()=>{
  const s=createGame(74219),parent=remote(s),sector=registerSector(s,parent);
  s.daylightCalendar={schema:1,mode:'planetary'};delete s.seasonCalendar; // Query-only retained-calendar fixture.
  for(const [tick,ambient] of [[219,8],[220,-35],[299,-35],[300,8]]) {
    s.tick=tick;const before=fingerprint(s),outcrop=daylightDetails(s,parent.id),surface=daylightDetails(s,sector.id);
    assert.match(outcrop,/<dt>Surface baseline now<\/dt><dd>-60°C<\/dd>/);
    assert.match(outcrop,/Original temperature behavior retained: this natural site keeps a fixed -60°C surface baseline/);
    assert.ok(surface.includes(`<dt>Surface baseline now</dt><dd>${ambient}°C</dd>`));
    assert.match(surface,/Original temperature behavior retained: the surface baseline uses the original shared temperature clock \(8°C by day, -35°C at night\), even where daylight uses a local cycle/);
    assert.match(outcrop,/Tile biome temperature offsets apply separately/);
    assert.doesNotMatch(outcrop,/Surface temperature follows this planet's daylight/);
    assert.equal(fingerprint(s),before);
  }
});

test('legacy region worlds and older helpers keep the original home temperature explanation',()=>{
  for(const regionSchema of [1,2]) {
    const s=createGame(74219,{regionSchema}),parent=remote(s);
    for(const registered of [true,false]) {
      if(!registered)delete s.daylightCalendar;
      for(const [tick,ambient] of [[219,8],[220,-35],[299,-35],[300,8]]) {
        s.tick=tick;const before=fingerprint(s),home=daylightDetails(s,'surface'),outcrop=daylightDetails(s,parent.id);
        assert.ok(home.includes(`<dt>Surface baseline now</dt><dd>${ambient}°C</dd>`));
        assert.match(home,/Original temperature behavior retained: the surface baseline uses the original shared temperature clock/);
        assert.match(home,/Legacy timing: this colony keeps the original shared day\/night cycle/);
        assert.match(outcrop,/fixed -60°C surface baseline/);assert.equal(fingerprint(s),before);
      }
    }
  }
});

test('orbital cycle details retain their fixed environments at both daylight transitions in current and older saves',()=>{
  const s=createGame(74219),parent=remote(s),derelict=Object.values(siteDefinitions(s)).find(def=>def.template==='derelict'&&def.planetId===parent.planetId);
  for(const schema of [2,1]) {
    s.daylightCalendar={schema,mode:'planetary'};
    for(const [id,ambient] of [['wreck',-60],['comet',-100],['solar',90],[derelict.id,-60]]) {
      for(const phase of [0,daylightStatus(s,id).daylightTicks]) {
        setPhase(s,id,phase);const before=fingerprint(s),html=daylightDetails(s,id);
        assert.ok(html.includes(`<dt>Fixed environment</dt><dd>${ambient}°C</dd>`));
        assert.ok(html.includes(`temperature baseline stays fixed at ${ambient}°C through daylight and night`));
        assert.doesNotMatch(html,/Surface baseline now|Tile biome temperature offsets|Surface temperature follows/);
        assert.match(html,/Solar generation follows this cycle, including orbital sites/);
        assert.equal(fingerprint(s),before);
      }
    }
  }
});
