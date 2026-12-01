import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, serialize, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { initializeStorage } from '../src/inventory.js';
import { tileAt } from '../src/spatial.js';
import { storageDetails } from '../src/industry-panels.js';
import { createProductionLinksDrafts, toggleProductionLink, productionLinksDetails, restoreProductionLinksFocus } from '../src/production-links-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const owner = { site: 'surface', x: 13, y: 10, z: 0 };
const configure = (s, inputs, outputs) => executeAction(s, 'production.links', { ...owner, inputs, outputs }, 'player');

test('supported workshop routes start collapsed and unrestricted without adding state', () => {
  const s = createGame(188), tile = at(s.sites.surface, 13, 10), before = serialize(s);
  const html = storageDetails(tile, s, 'surface');
  assert.match(html, /<details data-panel-key="production-links-surface-13-10-0" data-production-links><summary/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.equal((html.match(/value="unrestricted" selected/g) || []).length, 2);
  assert.match(html, /Changes apply to future pickups\. Carried deliveries continue/);
  assert.match(html, /do not reserve source stock/);
  assert.equal(serialize(s), before);
  assert.equal(Object.hasOwn(tile.machine, 'supplyLinks'), false);
});

test('explicit empty lists visibly hold each side and shared apply retains null versus chosen lists', () => {
  const s = createGame(188);
  assert.equal(configure(s, [], []).ok, true);
  let html = productionLinksDetails(s, 'surface', 13, 10);
  assert.match(html, /Hold new pickups · no new input collections/);
  assert.match(html, /Hold new pickups · output stays at this machine/);
  assert.equal((html.match(/value="chosen" selected/g) || []).length, 2);
  assert.equal(configure(s, [{ x: 8, y: 10, z: 0, kind: 'stock' }], null).ok, true);
  html = productionLinksDetails(s, 'surface', 13, 10);
  assert.match(html, /1 selected source stores/);
  assert.match(html, /data-production-links-summary="outputs">Unrestricted/);
  assert.match(html, /data-action="production-links-apply" data-simulation-action="production.links"/);
  assert.match(app, /setProductionLinks\(state, siteId, selected\.x, selected\.y, copy\(draft\.inputs\), copy\(draft\.outputs\), selected\.z \?\? 0\)/);
});

test('candidate stores retain explicit floor addresses and docks appear only among input choices', () => {
  const s = createGame(188), site = s.sites.surface;
  const blank = site.tiles.find(t => !t.building && !t.cable && !t.pipe && !t.waterPipe && !t.flora);
  site.levels.push({ z: 7, name: 'Upper test deck' });
  for (let y=0;y<site.size;y++) for (let x=0;x<site.size;x++) site.tiles.push({ ...structuredClone(blank), x, y, z:7, terrain:'ground', building:null });
  const upper = tileAt(site, {x:8,y:10,z:7}); upper.building='stockpile'; initializeStorage(upper);
  const dock = tileAt(site, {x:10,y:10,z:7}); dock.building='dock'; dock.imports={};
  assert.equal(configure(s, [], []).ok,true);
  const before=serialize(s),html=productionLinksDetails(s,'surface',13,10);
  assert.match(html,/Depot · floor 7 · 8 \/ 10/);
  assert.match(html,/Dock imports · floor 7 · 10 \/ 10/);
  assert.match(html,/data-side="inputs" data-x="10" data-y="10" data-z="7" data-kind="imports"/);
  assert.doesNotMatch(html,/data-side="outputs" data-x="10" data-y="10" data-z="7"/);
  assert.equal(serialize(s),before);
});

test('a removed configured store stays selected and visibly unavailable without silently opening routes', () => {
  const s=createGame(188);
  assert.equal(configure(s,[{x:8,y:10,z:0,kind:'stock'}],[{x:8,y:10,z:0}]).ok,true);
  at(s.sites.surface,8,10).building=null;
  const before=serialize(s),html=productionLinksDetails(s,'surface',13,10);
  assert.equal((html.match(/Unavailable store · remove this link to change it/g)||[]).length,2);
  assert.equal((html.match(/aria-pressed="true"/g)||[]).length,2);
  assert.doesNotMatch(html,/data-production-links-summary="(?:inputs|outputs)">Unrestricted/);
  assert.equal(serialize(s),before);
});

test('drafts preserve unsaved selections, follow clean external changes and reset on colony replacement', () => {
  const s=createGame(188),view=createProductionLinksDrafts(),draft=view.current(s,'surface',13,10),before=serialize(s);
  toggleProductionLink(draft,'inputs',{x:8,y:10,z:0,kind:'stock'});
  toggleProductionLink(draft,'outputs',{x:8,y:10,z:0,kind:'stock'});
  assert.deepEqual(draft.inputs,[{x:8,y:10,z:0,kind:'stock'}]);
  assert.deepEqual(draft.outputs,[{x:8,y:10,z:0}]);
  assert.equal(view.current(s,'surface',13,10),draft);assert.equal(serialize(s),before);
  assert.equal(configure(s,null,[]).ok,true);
  assert.equal(view.current(s,'surface',13,10),draft);
  const reset=view.reset(s,'surface',13,10);assert.equal(reset.inputs,null);assert.deepEqual(reset.outputs,[]);
  assert.equal(configure(s,[],null).ok,true);assert.deepEqual(view.current(s,'surface',13,10).inputs,[]);
  const replaced=view.current(createGame(188),'surface',13,10);assert.equal(replaced.inputs,null);assert.equal(replaced.outputs,null);
});

test('life support and automatic recipe machines expose routes while unsupported stores do not', () => {
  const s=createGame(188),life=s.sites.surface.tiles.find(t=>t.building==='scrubber');
  assert.match(storageDetails(life,s,'surface'),/data-production-links/);
  const automatic=s.sites.surface.tiles.find(t=>!t.building);
  automatic.building='waterTank';initializeStorage(automatic);
  assert.match(storageDetails(automatic,s,'surface'),/data-production-links/);
  assert.doesNotMatch(storageDetails(at(s.sites.surface,8,10),s,'surface'),/data-production-links/);
  let focused=null;const control=key=>({dataset:{productionLinksFocus:key},focus:()=>{focused=key;}});
  const inspector={querySelectorAll:()=>[control('summary'),control('inputs:8:10:0:stock')]};
  restoreProductionLinksFocus(inspector,'inputs:8:10:0:stock');assert.equal(focused,'inputs:8:10:0:stock');
  restoreProductionLinksFocus(inspector,'missing');assert.equal(focused,'summary');
  assert.match(app,/restoreProductionLinksFocus\(\$\('inspector'\), productionLinksFocus\)/);
});
