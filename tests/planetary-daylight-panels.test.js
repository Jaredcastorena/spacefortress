import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame } from '../src/simulation.js';
import { daylightStatus } from '../src/daylight.js';
import { daylightChip, daylightDetails } from '../src/daylight-panels.js';
import { regionOverview } from '../src/region-panels.js';
import { siteDefinitions, planetDefinitions } from '../src/region.js';
import { sectorWorld, sectorDefinition } from '../src/sector-sites.js';
import { createSectorSite } from '../src/sector-generation.js';
import { Renderer } from '../src/render.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const remote=s=>Object.values(siteDefinitions(s)).find(def=>def.template==='outcrop');
const setPhase=(s,id,phase)=>{const status=daylightStatus(s,id);s.tick=(phase-status.offset+status.period)%status.period;};

function oppositeHome(s,id) {
  for(let tick=0;tick<1200;tick++) {
    s.tick=tick;
    if(daylightStatus(s,'surface').daylight&&!daylightStatus(s,id).daylight)return;
  }
  assert.fail('fixture requires a frontier night during home daylight');
}

function environment(s,id) {
  const element={innerHTML:''};
  const source=app.match(/^  \$\('environment'\)\.innerHTML = siteId === 'surface' \?[^\n]+/m)?.[0];
  assert.ok(source,'current environment rendering is available');
  vm.runInNewContext(source,{$:()=>element,state:s,siteId:id,planet:null,p:s.sites[id]?.power,daylightChip,floorWarnings:()=>''});
  return element.innerHTML;
}

function graphics() {
  const commands=[],renderer=Object.create(Renderer.prototype);
  renderer.ctx=new Proxy({}, {get(target,key) {
    return target[key]??(key==='createRadialGradient'?()=>({addColorStop(){}}):(...args)=>commands.push({name:key,style:target.fillStyle,args}));
  }});
  Object.assign(renderer,{w:1440,h:1000,dpr:1,zoom:1,pan:{x:0,y:0},stars:[],cutaway:true,inViewport:()=>false});
  return {renderer,commands};
}
function shaded(s,id) {
  const {renderer,commands}=graphics();renderer.draw(s,id,'inspect',null,0);
  return commands.some(command=>command.name==='fillRect'&&command.style==='#0a1b3840');
}

test('home status keeps exact positive sunrise and sunset countdowns at the original boundaries',()=>{
  const s=createGame(74219);
  for(const [tick,label,transition,remaining] of [[0,'Daylight','sunset',220],[219,'Daylight','sunset',1],[220,'Night','sunrise',80],[299,'Night','sunrise',1],[300,'Daylight','sunset',220]]) {
    s.tick=tick;const before=JSON.stringify(s),html=daylightChip(s,'surface');
    assert.ok(html.includes(`${label} · ${transition} in ${remaining} ticks`));assert.equal(JSON.stringify(s),before);
  }
});

test('the actual environment header uses the selected frontier calendar and leaves system instructions intact',()=>{
  const s=createGame(74219),def=remote(s);oppositeHome(s,def.id);
  const before=JSON.stringify(s),status=daylightStatus(s,def.id),html=environment(s,def.id);
  assert.ok(html.includes(`Night · sunrise in ${status.ticksUntilChange} ticks`));
  assert.match(html,/Exterior vacuum · suits required/);assert.match(environment(s,'surface'),/Daylight · sunset in/);
  assert.match(environment(s,'universe'),/Click a planet to explore/);assert.doesNotMatch(environment(s,'universe'),/sunrise|sunset/);
  assert.equal(JSON.stringify(s),before);
});

test('planet details stay collapsed, retain a stable identity and explain the shared sector and orbital cycle',()=>{
  const s=createGame(74219),def=remote(s),planet=planetDefinitions(s)[def.planetId],status=daylightStatus(s,def.id),before=JSON.stringify(s);
  const html=daylightDetails(s,def.id),overview=regionOverview(s,planet.id);
  assert.ok(html.startsWith(`<details data-panel-key="daylight-${planet.id}">`));
  assert.ok(html.includes(`<dt>Full cycle</dt><dd>${status.period} ticks</dd>`));
  assert.ok(html.includes(`<dt>Daylight</dt><dd>${status.daylightTicks} ticks</dd>`));
  assert.ok(html.includes(`<dt>Night</dt><dd>${status.period-status.daylightTicks} ticks</dd>`));
  assert.match(html,/All sites and surveyed sectors on this planet share the cycle/);assert.match(html,/including orbital sites/);
  assert.match(html,/Storms, rain, orbital eclipses and seasonal day-length variation are not simulated/);
  assert.ok(overview.includes(html));assert.equal(JSON.stringify(s),before);
  s.tick++;assert.ok(daylightDetails(s,def.id).startsWith(`<details data-panel-key="daylight-${planet.id}">`));
});

test('cycle details escape planet labels, identify legacy timing and ignore unknown sites',()=>{
  const s=createGame(74219),def=remote(s);
  s.region=structuredClone(s.region);s.region.planets[def.planetId].name='<planet "&\'>星';s.daylightCalendar={schema:1,mode:'legacy'};
  s.tick=220;const before=JSON.stringify(s),html=daylightDetails(s,def.id);
  assert.match(html,/&lt;planet &quot;&amp;&#39;&gt;星/);assert.doesNotMatch(html,/<planet/);
  assert.match(html,/Legacy timing: this colony keeps the original shared day\/night cycle/);
  assert.match(html,/<dt>Full cycle<\/dt><dd>300 ticks<\/dd>/);assert.match(html,/Night · sunrise in 80 ticks/);
  assert.equal(daylightChip(s,'unknown-site'),'');assert.equal(daylightDetails(s,'unknown-site'),'');
  assert.equal(JSON.stringify(s),before);
});

test('natural frontier map shading follows local night while orbital maps retain their existing appearance',()=>{
  const s=createGame(74219),def=remote(s),orbital=Object.values(siteDefinitions(s)).find(site=>site.template==='derelict'&&site.planetId===def.planetId);
  oppositeHome(s,def.id);const before=JSON.stringify(s);
  assert.equal(shaded(s,def.id),true);assert.equal(shaded(s,'surface'),false);
  assert.equal(shaded(s,orbital.id),false);for(const id of ['wreck','comet','solar'])assert.equal(shaded(s,id),false,id);
  assert.equal(JSON.stringify(s),before);
  setPhase(s,def.id,0);assert.equal(shaded(s,def.id),false);
});

test('registered natural sectors share their parent display and shading without mutating their saved state',()=>{
  const s=createGame(74219),parent=remote(s),world=sectorWorld(s,parent.planetId),entry={planetId:parent.planetId,x:(world.landing.x+1)%world.width,y:world.landing.y};
  const def=sectorDefinition(s,entry),created=createSectorSite(s,def);
  s.sectorSites??={};s.sectorSites[def.id]=entry;s.sites[def.id]=created.site;s.creatures.push(...created.creatures);
  setPhase(s,parent.id,daylightStatus(s,parent.id).daylightTicks);const before=JSON.stringify(s);
  assert.equal(daylightChip(s,def.id),daylightChip(s,parent.id));assert.equal(daylightDetails(s,def.id),daylightDetails(s,parent.id));
  assert.equal(shaded(s,def.id),true);assert.equal(JSON.stringify(s),before);
  setPhase(s,parent.id,0);assert.equal(shaded(s,def.id),false);
});

test('legacy worlds and older state helpers keep natural map shading on the original global clock',()=>{
  const s=createGame(74219,{regionSchema:2}),def=remote(s);
  for(const registered of [true,false]) {
    if(!registered)delete s.daylightCalendar;
    for(const tick of [219,220,299,300]) {
      s.tick=tick;const before=JSON.stringify(s),night=tick%300>=220;
      assert.equal(shaded(s,'surface'),night);assert.equal(shaded(s,def.id),night);
      assert.equal(daylightChip(s,'surface'),daylightChip(s,def.id));assert.equal(JSON.stringify(s),before);
    }
  }
});
