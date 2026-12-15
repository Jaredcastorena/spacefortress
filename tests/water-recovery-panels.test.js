import test from 'node:test';
import {pastTapThreshold} from '../src/map-input.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { initializeStorage, OUTPUT_CAPACITY } from '../src/inventory.js';
import { buildingCard } from '../src/build-catalog.js';
import { structureURL } from '../src/vector-art.js';
import { structuralBuilding } from '../src/materials.js';
import { requiresConstructionFloor } from '../src/construction-placement.js';
import { storageDetails } from '../src/industry-panels.js';
import { controlBindings } from '../src/controls.js';
import { packagedWater } from '../src/packaged-water.js';
import { Renderer } from '../src/render.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
function fixture(){
  const s=createGame(113),t=at(s.sites.surface,12,10);t.terrain='floor';t.building='waterReclaimer';t.hp=100;delete t.machine;initializeStorage(t);
  return {s,t,m:t.machine};
}
function graphics(){
  const commands=[],renderer=Object.create(Renderer.prototype),context={fillStyle:'',fillRect(...args){commands.push(['fillRect',this.fillStyle,...args]);},fillText(...args){commands.push(['fillText',...args]);}};
  renderer.ctx=new Proxy(context,{get(target,key){return target[key]??(key==='createRadialGradient'?()=>({addColorStop(){}}):(...args)=>commands.push([key,...args]));}});
  Object.assign(renderer,{w:1440,h:1000,dpr:1,zoom:1,pan:{x:0,y:0},stars:[],cutaway:true});
  return {renderer,commands};
}

test('Build catalog lists Water reclaimer with its SVG, power, paid cost and selected floor cost',()=>{
  const option=buildingCard('waterReclaimer','composite').match(/<button[^>]*data-building="waterReclaimer"[\s\S]*?<\/button>/)?.[0];
  assert.ok(option?.includes('Water reclaimer'));
  assert.ok(option.includes(`src="${structureURL('waterReclaimer')}"`));
  assert.ok(option.includes('3 kW'));
  assert.ok(option.includes('5 alloy · 1 component'));
  assert.ok(option.includes('If missing, add 1 alloy · 1 component for the composite floor'));
});

test('Water reclaimer uses generic production controls and exposes its recipe and operating requirements',()=>{
  const f=fixture(),before=JSON.stringify(f.s),html=storageDetails(f.t,f.s,'surface');
  assert.match(html,/1 waste → 0.5 water · 40 work/);assert.match(html,/Production 2/);assert.match(html,/3 kW power/);
  assert.match(html,/breathable air above 40%/);assert.match(html,/5–45 °C/);
  for(const mode of ['continuous','batches','stock'])assert.match(html,new RegExp(`value="${mode}"`));
  assert.doesNotMatch(html,/value="construction"/);assert.equal((html.match(/data-production-form/g)||[]).length,1);
  assert.match(html,/data-action="machine"/);assert.match(html,/data-action="production-priority"/);assert.match(html,/Started batches keep their ingredients and work/);
  assert.doesNotMatch(html,/referenceHeat|roomExchange|_waterHeat|undefined|NaN/);assert.equal(JSON.stringify(f.s),before);
});

test('recovered packaged water remains visible as ordinary finite machine output without exposing thermal internals',()=>{
  const f=fixture();f.m.input={waste:1};f.m.output=packagedWater(.5);const before=JSON.stringify(f.s),html=storageDetails(f.t,f.s,'surface');
  assert.match(html,/<dt>Input buffer<\/dt><dd>1 waste<\/dd>/);assert.ok(html.includes(`<dt>Output (0.5 / ${OUTPUT_CAPACITY})</dt>`));
  assert.match(html,/0.5 water · packaged water: 20.0 °C \(liquid\)/);assert.doesNotMatch(html,/_waterHeat|reference energy/);assert.equal(JSON.stringify(f.s),before);
});

test('Water reclaimer Build click dispatches the shared paid-floor plan with the chosen foundation material',()=>{
  const s=createGame(113),target=at(s.sites.surface,12,13);target.terrain='ground';target.building=null;delete target.deposit;delete target.drop;
  const bindings=controlBindings(()=>s),handlers={},results=[],stockBefore=JSON.stringify(s.resources),world={addEventListener:(event,callback)=>handlers[event]=callback};
  const context={state:s,siteId:'surface',mode:'build',building:'waterReclaimer',buildMaterial:'composite',at,structuralBuilding,requiresConstructionFloor,
    deckView:{z:0,matches:()=>true},renderer:{screenToTile:()=>({x:12,y:13,z:0})},resourceRelocationPicker:{current:()=>null},itemRelocationPicker:{current:()=>null},crewAreaView:{paint:()=>null},
    extractionAreaView:{cancel:()=>{}},refreshExtractionArea(){},$:()=>world,refresh(){},result:r=>results.push(r),openDrawer(){},createConstructionPlan:bindings.createConstructionPlan,
    pastTapThreshold,pointer:{id:1,x:0,y:0,state:s,site:'surface',siteOwner:s.sites.surface,mode:'build',building:'waterReclaimer',buildMaterial:'composite',view:{},moved:false,button:0}};
  const start=app.indexOf("$('world').addEventListener('pointerup'"),end=app.indexOf('function cancelMapPointer',start);vm.runInNewContext(app.slice(start,end),context);
  handlers.pointerup({pointerId:1,offsetX:0,offsetY:0});assert.equal(results[0].ok,true,results[0].message);
  assert.equal(results[0].plan.building,'waterReclaimer');assert.equal(results[0].foundationPlan.material,'composite');assert.equal(results[0].plan.z,0);
  assert.equal(s.jobs.length,0);assert.equal(JSON.stringify(s.resources),stockBefore);assert.equal(s.tick,0);
});

test('Water reclaimer production submissions use the shared native batch and stock-order controls',()=>{
  const f=fixture(),bindings=controlBindings(()=>f.s),results=[],inspector={contains:()=>true};
  const context={$:()=>inspector,deckView:{matches:()=>true},inspectorView:{},state:f.s,siteId:'surface',selected:{x:f.t.x,y:f.t.y,z:0},document:{activeElement:{blur(){}}},setProductionOrder:bindings.setProductionOrder,result:r=>results.push(r)};
  const start=app.indexOf("$('inspector').onsubmit ="),end=app.indexOf("$('inspector').onclick =",start);vm.runInNewContext(app.slice(start,end),context);
  const form={elements:{'production-mode':{value:'batches'},'production-limit':{value:'2'}}},event={target:{closest:selector=>selector==='[data-production-form]'?form:null},preventDefault(){}};
  inspector.onsubmit(event);assert.equal(results[0].ok,true,results[0].message);assert.equal(f.m.order.mode,'batches');assert.equal(f.m.order.remaining,2);
  form.elements['production-mode'].value='stock';form.elements['production-limit'].value='3';inspector.onsubmit(event);assert.equal(results[1].ok,true,results[1].message);assert.equal(f.m.order.mode,'stock');assert.equal(f.m.order.limit,3);assert.equal(f.s.tick,0);
});

test('Water reclaimer draws linked chambers and a distinct powered versus unpowered console',()=>{
  const f=fixture(),before=JSON.stringify(f.s),draw=(building,powered=true)=>{
    const g=graphics();g.renderer.structure({...f.t,building,powered},20,30,f.s,null,f.s.sites.surface);
    const [,image,...bounds]=g.commands.find(c=>c[0]==='drawImage');
    assert.deepEqual(bounds,[-20,-30,80,82]);
    // The tank is closed in this fixture. Its catalog preview has an open valve.
    assert.ok(image.src===structureURL(building,{powered,open:false,active:false}),building);
    return decodeURIComponent(image.src);
  },svg=draw('waterReclaimer');
  assert.ok(svg.includes('M-11 -29V-42L11 -48V-38'),'pipe between chambers');
  assert.ok(svg.includes('M-19 -12q8 3 16 0'),'water level markings');
  for(const building of ['iceProcessor','waterTank','fuelSynthesizer','refinery'])assert.ok(svg!==draw(building),building);
  const consoleFill=art=>art.match(/<rect x="-4.3" y="-2.5" [^>]*fill="([^"]+)"/)?.[1];
  assert.equal(consoleFill(svg),'#a8faff');
  assert.equal(consoleFill(draw('waterReclaimer',false)),'#536587');
  assert.equal(JSON.stringify(f.s),before);
});

test('Water reclaimer drawing respects the selected actual floor and works as an unpaid construction ghost',()=>{
  const f=fixture(),site=f.s.sites.surface;f.s.crew=[];f.s.creatures=[];site.levels.push({z:1,name:'Upper'});
  site.tiles.push(...site.tiles.map(t=>({...structuredClone(t),z:1})));const upper=at(site,f.t.x,f.t.y,1);f.t.building=null;delete f.t.machine;
  const g=graphics(),drawn=[];g.renderer.structure=t=>{if(t.building==='waterReclaimer')drawn.push(t.z);};
  g.renderer.draw(f.s,'surface','inspect',null,0);assert.deepEqual(drawn,[]);g.renderer.draw(f.s,'surface','inspect',null,1);assert.deepEqual(drawn,[1]);
  const ghost=graphics(),plan={id:'construction-plan-ghost',site:'surface',x:upper.x,y:upper.y,z:1,building:'waterReclaimer',material:null,priority:3,enabled:true},before=JSON.stringify(f.s);
  ghost.renderer.constructionPlan(f.s,site,plan,20,30);
  assert.ok(ghost.commands.some(c=>c[0]==='drawImage'&&c[1].src===structureURL('waterReclaimer',{powered:false})));
  assert.ok(ghost.commands.some(c=>c[0]==='fillText'&&c[1]==='PLAN'));assert.equal(JSON.stringify(f.s),before);
});
