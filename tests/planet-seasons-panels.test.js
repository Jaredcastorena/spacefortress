import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame } from '../src/simulation.js';
import { daylightStatus } from '../src/daylight.js';
import { seasonStatus } from '../src/planet-seasons.js';
import { daylightChip, daylightDetails } from '../src/daylight-panels.js';
import { regionOverview } from '../src/region-panels.js';
import { siteDefinitions } from '../src/region.js';
import { sectorDefinition, sectorWorld } from '../src/sector-sites.js';

const fingerprint=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
const remote=s=>Object.values(siteDefinitions(s)).find(def=>def.template==='outcrop');
function setSeasonPhase(s,id,phase) {
  const status=seasonStatus(s,id);s.tick=(phase-status.offset+status.period)%status.period;
}
function registerSector(s,parent) {
  const world=sectorWorld(s,parent.planetId),entry={planetId:parent.planetId,x:(world.landing.x+1)%world.width,y:world.landing.y};
  const def=sectorDefinition(s,entry);s.sectorSites??={};s.sectorSites[def.id]=entry;return def;
}

test('the folded cycle shows the home year, four seasons and exact boundary countdowns',()=>{
  const s=createGame(74219),planet=daylightStatus(s,'surface').planetId;
  for(const [tick,season,next,countdown,offset,ambient,step] of [
    [0,'Warming','Warm',1200,'0',8,300],
    [1199,'Warming','Warm',1,'+6',-29,1],
    [1200,'Warm','Cooling',1200,'+8',16,300],
    [2400,'Cooling','Cold',1200,'0',8,300],
    [3600,'Cold','Warming',1200,'-8',0,300],
    [4799,'Cold','Warming',1,'-2',-37,1],
    [4800,'Warming','Warm',1200,'0',8,300],
  ]) {
    s.tick=tick;const before=fingerprint(s),html=daylightDetails(s,'surface');
    assert.ok(html.startsWith(`<details data-panel-key="daylight-${planet}">`));
    assert.doesNotMatch(html,/<details[^>]*\bopen(?:\s|>)|<button|<input|<select/);
    assert.ok(html.includes(`<dt>Planet season</dt><dd>${season} · ${next} in ${countdown} ticks</dd>`));
    assert.match(html,/<dt>Planetary year<\/dt><dd>4800 ticks · 16 rotations<\/dd>/);
    assert.ok(html.includes(`<dt>Planet surface seasonal offset</dt><dd>${offset}°C</dd>`));
    assert.match(html,/<dt>Seasonal offset range<\/dt><dd>-8°C to \+8°C<\/dd>/);
    assert.ok(html.includes(`<dt>Surface baseline now</dt><dd>${ambient}°C</dd>`));
    assert.ok(html.includes(`<dt>Next temperature step</dt><dd>In ${step} ticks</dd>`));
    assert.ok(regionOverview(s,planet).includes(html));assert.equal(fingerprint(s),before);
  }
});

test('frontier details show effective seasonal day and night temperatures with biome offsets separate',()=>{
  const s=createGame(74219),parent=remote(s),season=seasonStatus(s,parent.id),cycle=daylightStatus(s,parent.id);
  const warmPhase=season.dayPeriod*season.rotations/4;
  s.sites[parent.id].tiles[0].temperatureOffset=25;
  for(const [phase,ambient] of [[warmPhase,8+season.amplitude],[warmPhase+cycle.daylightTicks,-35+season.amplitude]]) {
    setSeasonPhase(s,parent.id,phase);const before=fingerprint(s),html=daylightDetails(s,parent.id);
    assert.ok(html.includes(`<dt>Surface baseline now</dt><dd>${ambient}°C</dd>`));
    assert.ok(html.includes(`Surface temperature follows this planet's daylight and seasonal offset: ${8+season.amplitude}°C by day and ${-35+season.amplitude}°C at night`));
    assert.ok(html.includes(`<dt>Planetary year</dt><dd>${season.period} ticks · ${season.rotations} rotations</dd>`));
    assert.match(html,/Tile biome temperature offsets apply separately/);
    assert.match(html,/seasonal temperature offset changes at each local rotation boundary/);
    assert.doesNotMatch(html,/Original temperature behavior retained|Existing climate retained/);
    assert.equal(fingerprint(s),before);
  }
});

test('sectors share their planet season without generating a map while orbital temperatures remain fixed',()=>{
  const s=createGame(74219),parent=remote(s),sector=registerSector(s,parent);
  const derelict=Object.values(siteDefinitions(s)).find(def=>def.template==='derelict'&&def.planetId===parent.planetId);
  const season=seasonStatus(s,parent.id);setSeasonPhase(s,parent.id,season.period/4);
  const before=fingerprint(s),parentHtml=daylightDetails(s,parent.id),orbital=daylightDetails(s,derelict.id);
  assert.equal(daylightDetails(s,sector),parentHtml);assert.equal(s.sites[sector.id],undefined);
  const seasonReading=parentHtml.match(/<dt>Planet season<\/dt><dd>[^<]+<\/dd>/)?.[0];
  assert.ok(seasonReading);assert.ok(orbital.includes(seasonReading));
  for(const [id,ambient] of [[derelict.id,-60],['wreck',-60],['comet',-100],['solar',90]]) {
    const html=daylightDetails(s,id);
    assert.ok(html.includes(`<dt>Fixed environment</dt><dd>${ambient}°C</dd>`));
    assert.match(html,/<dt>Planet season<\/dt>/);
    assert.match(html,/The planet season is shown for reference/);
    assert.match(html,/Seasonal temperature offsets affect natural surfaces; this orbital environment remains fixed/);
    assert.doesNotMatch(html,/Surface baseline now|Surface temperature follows this planet's daylight and seasonal offset/);
  }
  assert.equal(fingerprint(s),before);
});

test('absent season state explicitly retains schema2 local climate and schema1 original climate',()=>{
  const s=createGame(74219),parent=remote(s);delete s.seasonCalendar;
  for(const schema of [2,1]) {
    s.daylightCalendar={schema,mode:'planetary'};
    const cycle=daylightStatus(s,parent.id);s.tick=(cycle.daylightTicks-cycle.offset+cycle.period)%cycle.period;
    const before=fingerprint(s),html=daylightDetails(s,parent.id);
    assert.match(html,/Existing climate retained: seasonal temperature changes are not enabled for this colony/);
    assert.doesNotMatch(html,/<dt>Planet season|<dt>Planetary year|<dt>Seasonal offset range|<dt>Next temperature step/);
    assert.ok(html.includes(`<dt>Surface baseline now</dt><dd>${schema===2?-35:-60}°C</dd>`));
    if(schema===2)assert.match(html,/Surface temperature follows this planet's daylight: 8°C by day and -35°C at night/);
    else assert.match(html,/Original temperature behavior retained: this natural site keeps a fixed -60°C surface baseline/);
    assert.equal(fingerprint(s),before);
  }
  for(const regionSchema of [1,2]) {
    const oldWorld=createGame(74219,{regionSchema});oldWorld.tick=220;const before=fingerprint(oldWorld),html=daylightDetails(oldWorld,'surface');
    assert.match(html,/Existing climate retained: seasonal temperature changes are not enabled for this colony/);
    assert.match(html,/<dt>Surface baseline now<\/dt><dd>-35°C<\/dd>/);
    assert.doesNotMatch(html,/<dt>Planet season/);assert.equal(fingerprint(oldWorld),before);
  }
});

test('season details keep labels escaped and open weather, eclipse and day-length limits explicit',()=>{
  const s=createGame(74219),parent=remote(s);s.region=structuredClone(s.region);
  s.region.planets[parent.planetId].name='<season "&\'>星';
  const before=fingerprint(s),html=daylightDetails(s,parent.id),chip=daylightChip(s,parent.id);
  assert.match(html,/&lt;season &quot;&amp;&#39;&gt;星/);assert.doesNotMatch(html,/<season/);
  assert.match(html,/Storms, rain, orbital eclipses and seasonal day-length variation are not simulated/);
  assert.doesNotMatch(html,/Orbital eclipses and seasons are not simulated/);
  assert.doesNotMatch(chip,/season|year|temperature/i,'the persistent chip remains the existing daylight countdown');
  assert.equal(daylightDetails(s,'unknown-site'),'');assert.equal(fingerprint(s),before);
});
