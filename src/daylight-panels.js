import { daylightStatus } from './daylight.js';
import { climateStatus } from './planet-climate.js';
import { SEASON_RULES, seasonStatus } from './planet-seasons.js';
import { planetDefinitions, siteDefinition } from './region.js';

const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const current=status=>`${status.daylight?'☀ Daylight':'☾ Night'} · ${status.nextTransition} in ${status.ticksUntilChange} ticks`;
const temperature=value=>`${esc(Math.round(value*1000)/1000)}°C`;
const signedTemperature=value=>`${value>0?'+':''}${temperature(value)}`;
const seasonName=id=>SEASON_RULES.seasons.find(season=>season.id===id)?.name??id;

function seasonDetails(s,siteOrId) {
  const status=seasonStatus(s,siteOrId);
  if(!status)return {reading:'',explanation:'<p>Existing climate retained: seasonal temperature changes are not enabled for this colony.</p>'};
  return {
    reading:`<dt>Planet season</dt><dd>${esc(seasonName(status.season))} · ${esc(seasonName(status.nextSeason))} in ${status.ticksUntilChange} ticks</dd><dt>Planetary year</dt><dd>${status.period} ticks · ${status.rotations} rotations</dd><dt>Planet surface seasonal offset</dt><dd>${signedTemperature(status.temperatureOffset)}</dd><dt>Seasonal offset range</dt><dd>${signedTemperature(-status.amplitude)} to ${signedTemperature(status.amplitude)}</dd><dt>Next temperature step</dt><dd>In ${status.ticksUntilTemperatureChange} ticks</dd>`,
    explanation:status.affectsSurface?'<p>The seasonal temperature offset changes at each local rotation boundary.</p>':'<p>The planet season is shown for reference. Seasonal temperature offsets affect natural surfaces; this orbital environment remains fixed.</p>',
  };
}

function climateDetails(s,siteOrId) {
  const status=climateStatus(s,siteOrId);
  if(!status)return {reading:'',explanation:''};
  const definition=siteDefinition(s,typeof siteOrId==='string'?siteOrId:siteOrId?.id);
  const natural=definition.kind==='surface'||definition.template==='outcrop';
  const fixed=status.dayAmbient===status.nightAmbient;
  const retained=status.model==='legacy'?'Original temperature behavior retained: ':'';
  if(!natural)return {
    reading:`<dt>Fixed environment</dt><dd>${temperature(status.ambient)}</dd>`,
    explanation:`<p>${retained||'Fixed orbital environment: '}this site's temperature baseline stays fixed at ${temperature(status.ambient)} through daylight and night.</p>`,
  };
  const behavior=fixed?`this natural site keeps a fixed ${temperature(status.ambient)} surface baseline.`
    :status.model==='seasonal_daylight'?`Surface temperature follows this planet's daylight and seasonal offset: ${temperature(status.dayAmbient)} by day and ${temperature(status.nightAmbient)} at night.`
    :status.model==='local_daylight'?`Surface temperature follows this planet's daylight: ${temperature(status.dayAmbient)} by day and ${temperature(status.nightAmbient)} at night.`
    :`the surface baseline uses the original shared temperature clock (${temperature(status.dayAmbient)} by day, ${temperature(status.nightAmbient)} at night), even where daylight uses a local cycle.`;
  return {
    reading:`<dt>Surface baseline now</dt><dd>${temperature(status.ambient)}</dd>`,
    explanation:`<p>${retained}${behavior} Tile biome temperature offsets apply separately.</p>`,
  };
}

export function daylightChip(s,siteOrId='surface') {
  const status=daylightStatus(s,siteOrId);
  return status?`<span class="env-chip">${esc(current(status))}</span>`:'';
}

export function daylightDetails(s,siteOrId='surface') {
  const status=daylightStatus(s,siteOrId);
  if(!status)return '';
  const planet=planetDefinitions(s)[status.planetId];
  const climate=climateDetails(s,siteOrId),season=seasonDetails(s,siteOrId);
  return `<details data-panel-key="daylight-${esc(status.planetId)}"><summary>Planet daylight cycle</summary><p>${esc(planet?.name||status.planetId)} · ${esc(current(status))}</p><dl><dt>Full cycle</dt><dd>${status.period} ticks</dd><dt>Daylight</dt><dd>${status.daylightTicks} ticks</dd><dt>Night</dt><dd>${status.period-status.daylightTicks} ticks</dd>${climate.reading}${season.reading}</dl><p>${status.mode==='legacy'?'Legacy timing: this colony keeps the original shared day/night cycle.':'Each frontier planet has its own day/night cycle. Home keeps its original timing.'} All sites and surveyed sectors on this planet share the cycle.</p>${climate.explanation}${season.explanation}<p>Solar generation follows this cycle, including orbital sites. Daylight-dependent surface plants follow it too. Storms, rain, orbital eclipses and seasonal day-length variation are not simulated.</p></details>`;
}
