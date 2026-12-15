import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage, add } from '../src/inventory.js';
import { typedFood, FOOD_LIFETIME } from '../src/food-lots.js';
import { storageDetails } from '../src/industry-panels.js';
import { actionCatalog } from '../src/controls.js';
import { Renderer } from '../src/render.js';
import { structureURL } from '../src/vector-art.js';
import { buildingCard } from '../src/build-catalog.js';

function fixture(building='grainMill') {
  const s=createGame(123),site=s.sites.surface,t=at(site,12,10);
  Object.assign(t,{terrain:'floor',building,hp:100});delete t.machine;initializeStorage(t);
  return {s,site,t,m:t.machine};
}
function upperFloor(f) {
  f.site.levels.push({z:1,name:'Upper workshop'});
  f.site.tiles.push(...f.site.tiles.slice(0,f.site.size*f.site.size).map(tile=>({...structuredClone(tile),z:1})));
  return at(f.site,f.t.x,f.t.y,1);
}
function graphics() {
  const commands=[],renderer=Object.create(Renderer.prototype),context={fillStyle:'',fillRect(...args){commands.push(['fillRect',this.fillStyle,...args]);},fillText(...args){commands.push(['fillText',...args]);}};
  renderer.ctx=new Proxy(context,{get(target,key){return target[key]??(key==='createRadialGradient'?()=>({addColorStop(){}}):(...args)=>commands.push([key,...args]));}});
  Object.assign(renderer,{w:1440,h:1000,dpr:1,zoom:1,pan:{x:0,y:0},stars:[],cutaway:true});
  return {renderer,commands};
}

test('grain mill inspector names raw conversion, exact flour targets and shared production controls',()=>{
  const f=fixture(),before=JSON.stringify(f.s),html=storageDetails(f.t,f.s,f.site.id);
  assert.match(html,/<option value="mill_siltgrain" selected>/);
  assert.match(html,/data-production-yield>2 Siltgrain → 2 Silt flour · 16 work/);
  assert.match(html,/Production 0 · 2 kW power · breathable air at least 40% · 5–35 °C/);
  assert.match(html,/<dt>Siltgrain<\/dt><dd>Needs 2/);
  assert.match(html,/Each ingredient lot keeps its amount and age/);
  assert.match(html,/milling produces raw Silt flour without meal quality/);
  assert.match(html,/Stock targets count only raw Silt flour and matching promised output on this site/);
  assert.match(html,/Prepared meals and other food do not count/);
  assert.match(html,/Workers must deliver real ingredients and haul out the flour/);
  const actions=new Set(actionCatalog(f.s).map(action=>action.id));
  for(const id of ['production.recipe','production.order','production.priority','production.enable']) {
    assert.ok(html.includes(`data-simulation-action="${id}"`),id);
    assert.ok(actions.has(id),id);
  }
  assert.equal(JSON.stringify(f.s),before);
});

test('grain and flour keep separate folded freshness details without the inspector changing lots',()=>{
  const f=fixture();
  add(f.m.input,typedFood('siltgrain',1,200));add(f.m.input,typedFood('siltgrain',1,1200));
  add(f.m.output,typedFood('siltflour',1,200));add(f.m.output,typedFood('siltflour',1,1200));
  const before=JSON.stringify(f.s),html=storageDetails(f.t,f.s,f.site.id);
  assert.match(html,/<details data-food-list data-panel-key="food-Input food">/);
  assert.match(html,/<details data-food-list data-panel-key="food-Output food">/);
  assert.doesNotMatch(html,/<details data-food-list[^>]*\sopen(?:\s|>)/);
  for(const age of [200,1200]) {
    const freshness=Math.max(0,Math.floor((1-age/FOOD_LIFETIME)*100));
    assert.ok(html.includes(`1 Siltgrain · ${freshness}% freshness`));
    assert.ok(html.includes(`1 Silt flour · ${freshness}% freshness`));
  }
  assert.equal(JSON.stringify(f.s),before);
});

test('existing galley recipe controls expose both flour meals with their actual ingredients and skill',()=>{
  const f=fixture('galley');
  for(const [id,name,level,flour] of [['flour_flatbread','Flour flatbread',0,2],['curd_pastry','Curd pastry',3,1]]) {
    f.m.recipeId=id;
    const before=JSON.stringify(f.s),html=storageDetails(f.t,f.s,f.site.id);
    assert.ok(html.includes(`<option value="${id}" selected>`));
    assert.match(html,new RegExp(`${name}[^<]*Production ${level}`));
    assert.match(html,new RegExp(`<dt>Silt flour<\\/dt><dd>Needs ${flour}`));
    assert.match(html,/<dt>water<\/dt><dd>Needs 0.25/);
    if(id==='curd_pastry')assert.match(html,/<dt>Bristleback curd<\/dt><dd>Needs 1/);
    assert.match(html,/Stock target counts prepared food; cooking preserves ingredient age/);
    assert.doesNotMatch(html,/data-grain-milling/);
    assert.equal(JSON.stringify(f.s),before);
  }
});

test('upper mill inspector identifies the operator on its actual floor',()=>{
  const f=fixture(),upper=upperFloor(f),[lowerWorker,upperWorker]=f.s.crew;
  lowerWorker.name='Lower operator';upperWorker.name='Upper operator';
  f.s.jobs=f.s.jobs.filter(job=>job.kind!=='operate');
  for(const [z,worker] of [[0,lowerWorker],[1,upperWorker]])f.s.jobs.push({id:`job-${f.s.nextId++}`,site:f.site.id,x:f.t.x,y:f.t.y,z,kind:'operate',building:'grainMill',worker:worker.id,cost:{},materials:{},sources:[],work:16,remaining:16,priority:1});
  const before=JSON.stringify(f.s),html=storageDetails(upper,f.s,f.site.id);
  assert.match(html,/<dt>Operator<\/dt><dd>Upper operator<\/dd>/);
  assert.doesNotMatch(html,/<dt>Operator<\/dt><dd>Lower operator<\/dd>/);
  assert.equal(JSON.stringify(f.s),before);
});

test('grain mill SVG has its own hopper, grinder, flour tray and powered console in the map and catalog',()=>{
  const f=fixture(),before=JSON.stringify(f.s),draw=(building,powered=true)=>{
    const g=graphics();g.renderer.structure({...f.t,building,powered},20,30,f.s,null,f.site);
    const [,image,...bounds]=g.commands.find(c=>c[0]==='drawImage');
    assert.deepEqual(bounds,[-20,-30,80,82]);
    assert.ok(image.src===structureURL(building,{powered}),building);
    return image.src;
  },src=draw('grainMill'),svg=decodeURIComponent(src);
  const card=buildingCard('grainMill');
  assert.ok(card.includes(`src="${src}"`));
  assert.ok(card.includes('2 kW'));
  assert.ok(svg.includes('M-21 -36L-13 -23L-4 -18L4 -23L12 -36Z'),'hopper');
  assert.ok(svg.includes('M-16 -36L-4 -41L7 -36L-4 -31Z'),'grain');
  assert.ok(svg.includes('M-8 0a8 3.6 0 0 0 16 0v-5H-8Z'),'grinder drum');
  assert.equal((svg.match(/<ellipse cx="(9|13|17)" cy="-1[79]" rx="2" ry="2" fill="#fffcef"/g)||[]).length,3,'milled flour');
  const consoleFill=art=>art.match(/<rect x="-4.3" y="-2.5" [^>]*fill="([^"]+)"/)?.[1];
  assert.equal(consoleFill(svg),'#a8faff');
  assert.equal(consoleFill(decodeURIComponent(draw('grainMill',false))),'#536587');
  for(const building of ['galley','farm','refinery'])assert.ok(src!==draw(building),building);
  assert.equal(JSON.stringify(f.s),before);
});

test('an unpaid upper-floor grain mill plan uses the same original drawing without creating equipment',()=>{
  const f=fixture(),upper=upperFloor(f),g=graphics();upper.building=null;delete upper.machine;
  const plan={id:'construction-plan-ghost',site:f.site.id,x:upper.x,y:upper.y,z:1,building:'grainMill',material:null,priority:3,enabled:true},before=JSON.stringify(f.s);
  g.renderer.constructionPlan(f.s,f.site,plan,20,30);
  assert.ok(g.commands.some(command=>command[0]==='drawImage'&&command[1].src===structureURL('grainMill',{powered:false})));
  assert.ok(g.commands.some(command=>command[0]==='fillText'&&command[1]==='PLAN'));
  assert.equal(JSON.stringify(f.s),before);
});
