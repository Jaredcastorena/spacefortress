import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { createCrewAreaView, crewAreaEditor, restoreCrewAreaFocus } from '../src/crew-area-panels.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
function fixture(){const s=createGame(188),view=createCrewAreaView(),r=executeAction(s,'area.create',{site:'surface',name:'Traffic corridor'},'player');assert.equal(r.ok,true);view.select(s,'surface',r.areaId);return {s,view,id:r.areaId};}

test('missing traffic stays normal and absent while the current area editor remains collapsed',()=>{
  const {s,view,id}=fixture(),before=serialize(s),html=crewAreaEditor(s,'surface',0,view.current(s,'surface'));
  assert.match(html,/<details data-panel-key="crew-areas" data-crew-areas><summary/);assert.doesNotMatch(html,/<details[^>]* open/);
  assert.match(html,/<option value="normal" selected>Normal/);
  assert.ok(html.includes(`data-area-traffic data-area="${id}"`));assert.match(html,/data-simulation-action="area.traffic"/);
  assert.match(html,/all crew routes at this site, including handlers escorting animals/);
  assert.match(html,/regardless of work or shelter assignments/);
  assert.match(html,/Autonomous animals keep their usual routing/);
  assert.match(html,/do not block access, change walking speed, or guarantee safety/);
  assert.equal(Object.hasOwn(s.crewAreas.areas[0],'traffic'),false);assert.equal(serialize(s),before);
});

test('shared traffic actions render each selected mode without changing cells or crew assignments',()=>{
  const {s,view,id}=fixture();executeAction(s,'area.paint',{area:id,cells:[{x:10,y:10,z:0}],add:true},'player');
  const cells=structuredClone(s.crewAreas.areas[0].cells),crew=s.crew.map(c=>structuredClone(c.areaPolicy));
  for(const traffic of ['prefer','avoid','normal']){
    assert.equal(executeAction(s,'area.traffic',{area:id,traffic},'player').ok,true);
    const before=serialize(s),html=crewAreaEditor(s,'surface',0,view.current(s,'surface'));
    assert.ok(html.includes(`<option value="${traffic}" selected>`));assert.equal(serialize(s),before);
    assert.deepEqual(s.crewAreas.areas[0].cells,cells);assert.deepEqual(s.crew.map(c=>c.areaPolicy),crew);
  }
});

test('selector ownership stays with the selected current-site area and resets with replacement',()=>{
  const {s,view,id}=fixture(),remote=executeAction(s,'area.create',{site:'wreck',name:'Remote corridor'},'player').areaId;
  executeAction(s,'area.traffic',{area:id,traffic:'avoid'},'player');executeAction(s,'area.traffic',{area:remote,traffic:'prefer'},'player');
  assert.doesNotMatch(crewAreaEditor(s,'wreck',0,view.current(s,'wreck')),/data-area-traffic/);
  view.select(s,'wreck',remote);assert.match(crewAreaEditor(s,'wreck',0,view.current(s,'wreck')),/<option value="prefer" selected>/);
  assert.match(crewAreaEditor(s,'surface',1,view.current(s,'surface')),/<option value="avoid" selected>/);
  assert.doesNotMatch(crewAreaEditor(s,'surface',0,view.current(createGame(188),'surface')),/data-area-traffic/);
  assert.match(app,/areaEditorOwner !== state \|\| areaEditorSite !== siteId \|\| !area \|\| area\.id !== e\.target\.dataset\.area/);
});

test('traffic mode uses the shared binding and retains selector focus across rerender',()=>{
  let focused;const control=key=>({dataset:{areaFocus:key},focus:()=>{focused=key;}}),root={querySelectorAll:()=>[control('summary'),control('traffic')]};
  restoreCrewAreaFocus(root,'traffic');assert.equal(focused,'traffic');
  assert.match(app,/setCrewAreaTraffic\(state, area\.id, e\.target\.value\)/);
  assert.match(app,/restoreCrewAreaFocus\(\$\('crew-area-editor'\), 'traffic'\)/);
  assert.match(app,/\[data-area-select\], \[data-area-traffic\]/);
});
