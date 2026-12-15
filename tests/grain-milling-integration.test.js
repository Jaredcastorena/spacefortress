import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, step, serialize, deserialize } from '../src/simulation.js';
import { BUILDINGS, VERSION } from '../src/data.js';
import { DEFAULT_MILLING, MILLING_RECIPES, MEAL_RECIPES } from '../src/food-data.js';
import { initializeStorage, add, extract, totalResources, syncResources } from '../src/inventory.js';
import { typedFood, foodLots, foodOfKind } from '../src/food-lots.js';
import { refreshPower } from '../src/power.js';
import { requiresConstructionFloor } from '../src/construction-placement.js';
import { depotFoodHaulSelector } from '../src/depot-food-filters.js';
import { planFoodSelection } from '../src/food-lots.js';
import { executeAction, controlBindings, createAgentInterface, actionCatalog } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { vaporWaterExports } from './helpers/vapor-accounting.js';

const target={site:'surface',x:11,y:10,z:0},kitchen={site:'surface',x:12,y:10,z:0};
const hash=s=>createHash('sha256').update(serialize(s)).digest('hex');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const valid=s=>assert.equal(hash(deserialize(serialize(s))),hash(s));
const balance=s=>totalResources(s).water+vaporWaterExports(s);
const eventRows=s=>exportRecording(s).trim().split('\n').map(JSON.parse).filter(row=>row.event).map(row=>row.event);
const ages=inventory=>foodLots(inventory).map(({amount,age})=>({amount,age})).sort((a,b)=>a.age-b.age);
function fixture({mill=true}={}){
  const s=createGame(1233),site=s.sites.surface,t=at(site,target.x,target.y),galley=at(site,kitchen.x,kitchen.y),depot=at(site,8,10);
  s.creatures=[];
  for(const tile of site.tiles)if(tile.machine&&tile.building!=='scrubber')tile.machine.enabled=false;
  for(const c of s.crew){
    for(const labor of Object.keys(c.labors))c.labors[labor]=['construction','hauling','production'].includes(labor);
    c.hunger=100;c.hydration=100;c.energy=100;c.life.policy='work';
  }
  // Prepared kitchen/wiring and known grain ages isolate the processing chain.
  // Relabel exactly two existing food portions; no food quantity is granted.
  assert.equal(extract(depot.stock,{food:2}).food,2);
  add(depot.stock,typedFood('siltgrain',.75,400));add(depot.stock,typedFood('siltgrain',1.25,120));
  galley.building='galley';galley.hp=100;initializeStorage(galley);galley.cable={hp:100,enabled:true};
  galley.machine.enabled=false;
  if(mill){t.building='grainMill';t.hp=100;initializeStorage(t);t.machine.enabled=false;}
  syncResources(s);refreshPower(s,site);valid(s);
  return {s,site,t,galley,depot};
}
function act(s,id,args){const r=executeAction(s,id,args);assert.equal(r.ok,true,r.message);return r;}

test('grain mill construction and shared recipe controls expose finite definitions and reject invalid orders atomically',()=>{
  const {s,t}=fixture(),agent=deserialize(serialize(s)),before=totalResources(s);
  assert.equal(requiresConstructionFloor('grainMill'),true);assert.deepEqual(BUILDINGS.grainMill.cost,{alloy:4,components:1});
  assert.equal(t.machine.recipeId,DEFAULT_MILLING);
  assert.equal(controlBindings(()=>s).setProductionRecipe(s,target.site,target.x,target.y,DEFAULT_MILLING,0).ok,true);
  assert.equal(createAgentInterface(()=>agent).act('production.recipe',{...target,recipe:DEFAULT_MILLING}).ok,true);
  assert.equal(hash(s),hash(agent));assert.deepEqual(totalResources(s),before);
  const definitions=createAgentInterface(()=>s).definitions();assert.deepEqual(definitions.millingRecipes,MILLING_RECIPES);
  const recipeAction=actionCatalog().find(a=>a.id==='production.recipe');assert.ok(recipeAction.parameters.properties.recipe.enum.includes(DEFAULT_MILLING));
  for(const recipe of ['basic_ration','siltgrain','missing']){const before=hash(s);assert.equal(executeAction(s,'production.recipe',{...target,recipe}).ok,false);assert.equal(hash(s),before);}
  assert.equal(executeAction(s,'job.order',{site:'surface',x:11,y:14,kind:'build',building:'grainMill'}).ok,false);valid(s);
});

test('native paid mill construction, grain delivery, milling and flour cooking preserve food ages and continuation',()=>{
  const {s,site,t,galley,depot}=fixture({mill:false}),initial=totalResources(s),initialWater=balance(s);
  const built=act(s,'job.order',{...target,kind:'build',building:'grainMill'});
  for(let i=0;i<60&&s.jobs.some(j=>j.id===built.job);i++)step(s);
  assert.equal(t.building,'grainMill','Paid mill construction finishes within 60 ticks');
  assert.equal(t.machine.recipeId,DEFAULT_MILLING);near(totalResources(s).alloy,initial.alloy-4);near(totalResources(s).components,initial.components-1);valid(s);
  act(s,'production.order',{...target,mode:'batches',limit:1});
  const input={x:depot.x,y:depot.y,z:0,kind:'stock'},output={x:depot.x,y:depot.y,z:0};
  act(s,'production.links',{...target,inputs:[input],outputs:[output]});
  act(s,'production.recipe',{...kitchen,recipe:'flour_flatbread'});act(s,'production.order',{...kitchen,mode:'batches',limit:1});
  act(s,'production.links',{...kitchen,inputs:[input],outputs:[output]});
  act(s,'production.enable',{...kitchen,enabled:true});
  startRecording(s);let resumed=null,lastCapture=s.tick;const events=[];
  for(let i=0;i<160&&galley.machine.completed<1;i++){
    step(s);if(resumed)step(resumed);
    if(!resumed&&t.machine.batch.food===2){resumed=deserialize(serialize(s));assert.equal(hash(resumed),hash(s));}
    if(s.tick-lastCapture>=4||galley.machine.completed===1){
      const rows=exportRecording(s).trim().split('\n').map(JSON.parse);assert.equal(rows.at(-1).active,true);
      events.push(...rows.filter(row=>row.event).map(row=>row.event));startRecording(s);lastCapture=s.tick;
    }
  }
  assert.equal(t.machine.completed,1,t.machine.status);assert.equal(galley.machine.completed,1,galley.machine.status);assert.ok(resumed,'Save boundary occurred during the paid grain batch');
  assert.equal(hash(resumed),hash(s));valid(s);near(totalResources(s).food,initial.food);near(balance(s),initialWater-.25);
  const processed=events.filter(e=>e.id==='production.food.processed');assert.equal(processed.length,1);
  assert.equal(processed[0].recipeId,DEFAULT_MILLING);assert.deepEqual(ages(processed[0].output),ages(processed[0].input));
  assert.equal(foodOfKind(processed[0].input,'siltgrain'),2);assert.equal(foodOfKind(processed[0].output,'siltflour'),2);
  assert.ok(foodLots(processed[0].output).every(lot=>!lot.meal));
  assert.ok(events.some(e=>e.id==='meal.prepared'&&e.recipeId==='flour_flatbread'));
  const parcels=[depot.stock,galley.machine.output,...s.crew.map(c=>c.carry)];
  const cooked=parcels.flatMap(foodLots).filter(lot=>lot.meal?.recipeId==='flour_flatbread');near(cooked.reduce((n,lot)=>n+lot.amount,0),2);
  assert.deepEqual(MEAL_RECIPES.curd_pastry.foodKinds,{siltflour:1,curd:1});assert.equal(site.id,'surface');
});

test('mill destination selectors reject prepared food and retain exact typed raw claims',()=>{
  const {s,site,t,depot}=fixture(),before=hash(s);
  const selector=depotFoodHaulSelector(site,depot,'stock',t,'input',{siltgrain:2});
  assert.deepEqual(selector,{rawOnly:true,foodKinds:{siltgrain:2}});
  const prepared={food:2,_food:[{amount:2,age:120,meal:{id:'meal-job-999',maker:'crew-0',created:0,quality:1,recipeId:'basic_ration',comfort:0}}]};
  assert.equal(planFoodSelection(prepared,2,selector),null);
  assert.ok(planFoodSelection(depot.stock,2,selector));
  const rawDefault=depotFoodHaulSelector(site,depot,'stock',t,'input');assert.equal(rawDefault,true);assert.equal(hash(s),before);
});

test('mill order observations and shared action replay retain complete state without changing physical supplies',()=>{
  const {s,t}=fixture(),before=serialize(s),stock=totalResources(s);startRecording(s);
  act(s,'production.order',{...target,mode:'stock',limit:2});act(s,'production.enable',{...target,enabled:true});
  act(s,'simulation.step',{ticks:2});const observation=observe(s);assert.equal(observation.schemaVersion,TELEMETRY_VERSION);assert.equal(s.version,VERSION);
  const entity=observation.entities['tile:surface:11:10'];assert.equal(entity.building,'grainMill');assert.equal(entity.machine.recipeId,DEFAULT_MILLING);
  entity.machine.recipeId='basic_ration';assert.equal(t.machine.recipeId,DEFAULT_MILLING);
  const replay=deserialize(before),rows=exportRecording(s).trim().split('\n').map(JSON.parse);assert.equal(rows.at(-1).active,true);
  for(const row of rows)if(row.kind==='action.requested')assert.equal(executeAction(replay,row.action.id,row.action.args).ok,true);
  assert.equal(hash(replay),hash(s));near(totalResources(s).food,stock.food);valid(s);
});
