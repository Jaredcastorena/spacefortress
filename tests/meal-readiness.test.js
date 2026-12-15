import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { habitat, inspect } from './helpers/habitat-readiness.js';
import { createGame, step, serialize, deserialize } from '../src/simulation.js';
import { VERSION } from '../src/data.js';
import { publicMealInventory, publicMealAvailable, publicMealReserve } from '../src/meals.js';
import { add, extract, totalResources } from '../src/inventory.js';
import { typedFood } from '../src/food-lots.js';
import { DEFAULT_DEPOT_FOOD_FILTER } from '../src/food-filter-rules.js';
import { setDepotHold, setPileHold, setDepotFoodFilter } from '../src/storage.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';

const hash = s => createHash('sha256').update(typeof s==='string'?s:serialize(s)).digest('hex');
const pos = t => ({x:t.x,y:t.y,z:t.z??0});
const blocked = f => inspect(f).blockers.find(b=>b.code==='food_reserve_low');
const food = (f,n) => {delete f.depot.stock._food;f.depot.stock.food=n;};
const claim = (c,source,destination,n) => {c.intent={type:'haul',source:'stock',target:pos(source),items:{food:n},destination:{kind:'stock',target:pos(destination)}};};

test('kitchen output cannot establish a resident food reserve before public delivery',()=>{
  const f=habitat();food(f,0);const kitchen=f.device(9,8,'galley');kitchen.machine.output={food:4};
  const before=hash(f.s),r=inspect(f);assert.equal(r.ready,false);assert.equal(r.provisions.available.food,0);assert.equal(blocked(f).required,4);
  assert.equal(publicMealAvailable(f.s,f.site.id,kitchen,'output'),false);assert.equal(hash(f.s),before);
  const supplies=totalResources(f.s);add(f.depot.stock,extract(kitchen.machine.output,{food:4}));
  assert.equal(inspect(f).ready,true);assert.deepEqual(totalResources(f.s),supplies);
});

test('scattered fractional food must be combined physically before it can fund meals',()=>{
  const f=habitat();food(f,0);const sources=f.site.tiles.filter(t=>t.terrain==='floor'&&t.building!=='wall').slice(0,8);
  for(const t of sources)t.drop={food:.5};const before=totalResources(f.s);
  assert.equal(inspect(f).provisions.available.food,0);assert.equal(blocked(f).required,4);
  for(const t of sources){assert.equal(publicMealAvailable(f.s,f.site.id,t,'drop'),false);add(f.depot.stock,extract(t.drop,{food:.5}));}
  assert.equal(inspect(f).provisions.available.food,4);assert.equal(inspect(f).ready,true);assert.deepEqual(totalResources(f.s),before);
});

test('whole-unit reserves are counted separately in stock, imports and loose owners',()=>{
  const f=habitat();food(f,1.75);f.dock.imports={food:1.5};f.beds[0].drop={food:1.25};
  assert.equal(blocked(f).available,3);assert.deepEqual(inspect(f).provisions.sources.filter(s=>s.items.food).map(s=>s.items.food),[1,1,1]);
  f.beds[1].drop={food:1.5};assert.equal(inspect(f).ready,true);assert.equal(inspect(f).provisions.available.food,4);
  food(f,.6);f.depot.drop={food:.6};assert.equal(publicMealReserve(f.s,f.site.id,f.depot,'stock'),0);assert.equal(publicMealReserve(f.s,f.site.id,f.depot,'drop'),0);
  add(f.depot.stock,extract(f.depot.drop,{food:.6}));assert.equal(publicMealAvailable(f.s,f.site.id,f.depot,'stock'),true);assert.equal(publicMealReserve(f.s,f.site.id,f.depot,'stock'),1);
});

test('typed and prepared portions can combine inside one public owner without losing metadata',()=>{
  const f=habitat();food(f,0);add(f.depot.stock,typedFood('fungalcap',.5,90));add(f.depot.stock,typedFood('sunberry',.5,20));
  const prepared={food:1,_food:[{amount:1,age:40,meal:{id:'meal-job-999',maker:'crew-0',quality:3,created:0,recipeId:'fungal_stew',ingredients:{fungalcap:2}}}]};add(f.depot.stock,prepared);
  const before=hash(f.s);assert.equal(publicMealReserve(f.s,f.site.id,f.depot,'stock'),2);assert.equal(publicMealAvailable(f.s,f.site.id,f.depot,'stock'),true);assert.equal(hash(f.s),before);
});

test('holds protect public food while an independent loose source remains usable',()=>{
  const f=habitat();food(f,4);f.depot.drop={food:1};assert.equal(setDepotHold(f.s,f.site.id,f.depot.x,f.depot.y,'food',true,0).ok,true);
  assert.equal(publicMealAvailable(f.s,f.site.id,f.depot,'stock'),false);assert.equal(publicMealReserve(f.s,f.site.id,f.depot,'stock'),0);
  assert.equal(publicMealAvailable(f.s,f.site.id,f.depot,'drop'),true);assert.equal(blocked(f).available,1);
  assert.equal(setPileHold(f.s,f.site.id,f.depot.x,f.depot.y,'food',true,0).ok,true);assert.equal(blocked(f).available,0);
});

test('ordinary pickup promises reduce commissioning reserves without changing personal recovery priority',()=>{
  const f=habitat(),destination=f.device(9,9,'stockpile');food(f,4);claim(f.crew[1],f.depot,destination,4);const before=hash(f.s);
  assert.equal(publicMealReserve(f.s,f.site.id,f.depot,'stock'),0);assert.equal(publicMealAvailable(f.s,f.site.id,f.depot,'stock',f.crew[0]),true);
  assert.equal(blocked(f).available,0);assert.equal(hash(f.s),before);
});

test('selective promises protect the actual oldest-first food prefix for both consumers',()=>{
  const f=habitat(),destination=f.device(9,9,'stockpile');food(f,0);add(f.depot.stock,typedFood('fungalcap',1,900));add(f.depot.stock,typedFood('sunberry',4,100));
  destination.storage.priority=5;
  assert.equal(setDepotFoodFilter(f.s,f.site.id,destination.x,destination.y,{...DEFAULT_DEPOT_FOOD_FILTER,preparation:'raw',kinds:['sunberry']},0),true);
  // The newer berries are claimed; the older one-unit prefix is still edible.
  claim(f.crew[1],f.depot,destination,4);
  assert.equal(publicMealReserve(f.s,f.site.id,f.depot,'stock'),1);assert.equal(publicMealAvailable(f.s,f.site.id,f.depot,'stock',f.crew[0]),true);
  assert.equal(setDepotFoodFilter(f.s,f.site.id,destination.x,destination.y,{...DEFAULT_DEPOT_FOOD_FILTER,preparation:'raw',kinds:['fungalcap']},0),true);
  claim(f.crew[1],f.depot,destination,1);
  assert.equal(publicMealReserve(f.s,f.site.id,f.depot,'stock'),0);assert.equal(publicMealAvailable(f.s,f.site.id,f.depot,'stock',f.crew[0]),false);
});

test('public source identity excludes machine buffers, damaged docks and stray stock fields',()=>{
  const f=habitat(),kitchen=f.device(9,8,'galley');kitchen.machine.output={food:10};kitchen.stock={food:10};kitchen.imports={food:10};
  for(const slot of ['input','output','batch','stock','imports'])assert.equal(publicMealInventory(kitchen,slot),null);
  f.dock.imports={food:4};assert.equal(publicMealReserve(f.s,f.site.id,f.dock,'imports'),4);f.dock.hp=0;
  assert.equal(publicMealReserve(f.s,f.site.id,f.dock,'imports'),0);assert.equal(publicMealAvailable(f.s,f.site.id,f.dock,'imports'),false);
});

test('native meal opening and eating retain the genuine previous-build continuation exactly',()=>{
  const provenance=JSON.parse(readFileSync(new URL('./fixtures/meal-source-schema117-provenance.json',import.meta.url)));
  const raw=gunzipSync(readFileSync(new URL('./fixtures/meal-source-schema117.json.gz',import.meta.url))).toString();
  const next=gunzipSync(readFileSync(new URL('./fixtures/meal-source-schema117-next.json.gz',import.meta.url))).toString();
  assert.equal(hash(raw),provenance.sha256);assert.equal(hash(next),provenance.nextSha256);
  const expected=JSON.parse(raw),expectedNext=JSON.parse(next);expected.version=VERSION;expectedNext.version=VERSION;
  const s=deserialize(raw);assert.equal(serialize(s),JSON.stringify(expected));startRecording(s);assert.equal(executeAction(s,'simulation.step',{ticks:2}).ok,true);assert.equal(hash(s),hash(JSON.stringify(expectedNext)));assert.equal(s.crew[0].intent.servings,7);assert.equal(s.crew[0].intent.openedFood.food,.875);
  assert.equal(hash(deserialize(serialize(s))),hash(s));
  const records=exportRecording(s).trim().split('\n').map(JSON.parse), events=records.filter(r=>r.event).map(r=>r.event);
  assert.ok(events.some(e=>e.id==='meal.opened'&&e.actor==='crew-0'&&e.food===1));assert.ok(events.some(e=>e.id==='meal.portion.eaten'&&e.actor==='crew-0'&&e.food===.125));
  const replay=deserialize(JSON.stringify(records[0].initialState));for(const row of records)if(row.kind==='action.requested')assert.equal(executeAction(replay,row.action.id,row.action.args).ok,true);
  assert.equal(hash(replay),hash(s));
});

test('food-only settlement rejection is atomic and public delivery enables identical player and agent results',()=>{
  const f=habitat();food(f,0);f.s.mission={site:f.site.id,phase:'working',remaining:0,fit:'standard',capacity:18,legacyCapacity:false,crew:[...f.ids],returnCrew:[...f.ids],cargo:{},collector:false,heat:0,returnFuel:1,kitReserved:false};
  const kitchen=f.device(9,8,'galley');kitchen.machine.output={food:2};const args={site:f.site.id,crewIds:[f.ids[0]]};startRecording(f.s);
  const before=hash(f.s),failed=executeAction(f.s,'outpost.residents',args);assert.equal(failed.ok,false);assert.equal(failed.reason,'food_reserve_low');assert.equal(hash(f.s),before);
  add(f.depot.stock,extract(kitchen.machine.output,{food:2}));const agent=structuredClone(f.s),supplies=totalResources(f.s),positions=f.s.crew.map(c=>[c.site,c.x,c.y,c.z]);
  assert.equal(controlBindings(()=>f.s).setOutpostResidents(f.s,f.site.id,args.crewIds).ok,true);assert.equal(createAgentInterface(()=>agent).act('outpost.residents',args).ok,true);assert.equal(hash(f.s),hash(agent));
  assert.deepEqual(totalResources(f.s),supplies);assert.deepEqual(f.s.crew.map(c=>[c.site,c.x,c.y,c.z]),positions);
  assert.ok(exportRecording(f.s).trim().split('\n').map(JSON.parse).some(r=>r.kind==='action.result'&&r.result?.reason==='food_reserve_low'));
});

test('food readiness observations are detached and count complete public units without mutation',()=>{
  const f=habitat();food(f,3.75);f.s.outposts[f.site.id]={established:true,residents:[...f.ids]};const before=hash(f.s);
  const r=observe(f.s).entities[`site:${f.site.id}`].derived.habitat;assert.equal(r.provisions.available.food,3);assert.equal(r.provisions.required.food,4);assert.ok(r.blockers.some(b=>b.code==='food_reserve_low'));
  r.provisions.sources[0].items.food=99;r.provisions.available.food=99;assert.equal(hash(f.s),before);assert.equal(inspect(f).provisions.available.food,3);
});
