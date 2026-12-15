import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,step,serialize,deserialize} from '../src/simulation.js';
import {executeAction} from '../src/controls.js';
import {refreshPower} from '../src/power.js';
import {tileAt,positionOf,horizontalNeighbors} from '../src/spatial.js';
import {createDeckView,stairDetails,floorWarnings} from '../src/deck-view.js';
import {Renderer} from '../src/render.js';
import {createMapCursor, cursorDirections} from '../src/map-input.js';
import {distance} from '../src/hex.js';
import {damage} from '../src/maintenance.js';
import {updateRooms} from '../src/atmosphere.js';
import {maintenanceOverview} from '../src/maintenance-panels.js';

function colony(){
  const s=createGame(74219),site=s.sites.surface;
  for(const c of s.crew){for(const labor of Object.keys(c.labors))c.labors[labor]=false;c.life.policy='work';}
  s.crew[0].labors.construction=true;
  for(const t of site.tiles)if(t.machine)t.machine.enabled=false;
  refreshPower(s,site);
  function build(p,building){
    const action=executeAction(s,'job.order',{site:site.id,...positionOf(p),kind:'build',building});assert.equal(action.ok,true,action.message);
    for(let n=0;n<100&&s.jobs.some(j=>j.id===action.job);n++)step(s);
    assert.ok(!s.jobs.some(j=>j.id===action.job),`Unfinished ${building}`);
  }
  const landing=site.tiles.find(t=>t.terrain==='floor'&&!t.building&&!t.drop&&!t.pipe&&!t.waterPipe);
  build(landing,'stairwell');const upper=site.verticalLinks[0].upper;
  const supported=horizontalNeighbors(upper).filter(p=>tileAt(site,{...p,z:0})?.terrain==='floor');
  build(supported[0],'floor');build(supported[0],'bunk');
  return {s,site,upper,bunk:supported[0],extension:supported[1]};
}

test('view changes are physical no-ops and invalidate held gestures, including a return to the same floor',()=>{
  const s=createGame(),site=s.sites.surface;site.levels.push({z:1,name:'Upper'});let current=site,changes=0;
  const view=createDeckView(()=>current,()=>changes++),before=serialize(s),press=view.capture();
  assert.equal(view.select(2),false);assert.equal(view.matches(press),true);
  assert.equal(view.step(1),true);assert.equal(view.z,1);assert.equal(view.step(1),false);
  view.select(0);assert.equal(view.matches(press),false);assert.equal(changes,2);assert.equal(serialize(s),before);
  const floor0=view.capture();current=s.sites.wreck;assert.equal(view.matches(floor0),false);view.reset();assert.equal(view.z,0);
});

test('stairs and hazard navigation expose exact floor and connection identities',()=>{
  const f=colony(),link=f.site.verticalLinks[0];
  const html=stairDetails(f.site,tileAt(f.site,f.upper));
  assert.match(html,/data-simulation-action="vertical.hatch"/);assert.match(html,new RegExp(`data-connection="${link.id}"`));
  assert.match(html,/FLOORS 0 ↔ 1/);assert.equal((html.match(/data-hatch-mode=/g)||[]).length,3);
  tileAt(f.site,f.bunk).hp=60;tileAt(f.site,f.bunk).fire={};
  assert.match(maintenanceOverview(f.s),/data-z="1"/);
  assert.match(floorWarnings(f.s,f.site),/data-z="1">Fire · floor 1/);
});

// A small DOM boundary runs app.js itself: real handlers, controls, save load,
// paid construction and inspection. Canvas pixels/layout are covered separately.
function dom(saved){
  const elements=new Map(),frames=[],windowEvents={},documentEvents={};let storage=saved;
  const context=new Proxy({}, {get:(t,k)=>t[k]??(k==='createRadialGradient'?()=>({addColorStop(){}}):()=>{})});
  const attributeMap=source=>Object.fromEntries([...source.matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)].map(match=>[match[1],match[2]??match[3]??match[4]??'']));
  const dataKey=name=>name.replace(/-([a-z])/g,(_all,letter)=>letter.toUpperCase());
  const element=(id='',tagName='DIV')=>{let markup='';const rendered=new Map();return {id,tagName,dataset:{},children:[],textContent:'',style:{},events:{},open:false,disabled:false,
    get ownerDocument(){return document;},
    get innerHTML(){return markup;},set innerHTML(html){markup=html;for(const child of [...this.children,...rendered.values()])child.parent=null;this.children=[];rendered.clear();},
    classes:new Set(),get classList(){
      const set=this.classes;
      return {contains:k=>set.has(k),add:k=>set.add(k),remove:k=>set.delete(k),
        toggle(k,on=!set.has(k)){if(on)set.add(k);else set.delete(k);return on;}};
    },
    addEventListener(name,handler){this.events[name]=handler;},setAttribute(){},getAttribute(){},
    append(...nodes){for(const node of nodes){if(node.parent)node.parent.children=node.parent.children.filter(child=>child!==node);node.parent=this;this.children.push(node);}},
    querySelector(selector){
      const attribute=selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/),tag=/^[a-z]+$/i.test(selector)?selector.toLowerCase():null;
      if(!attribute&&!tag)return null;
      const matches=(name,attrs)=>tag?name===tag:Object.hasOwn(attrs,attribute[1])&&(attribute[2]===undefined||attrs[attribute[1]]===attribute[2]);
      const child=this.children.find(node=>matches(node.tagName.toLowerCase(),Object.fromEntries(Object.entries(node.dataset).map(([key,value])=>[`data-${key.replace(/[A-Z]/g,letter=>`-${letter.toLowerCase()}`)}`,value]))));if(child)return child;
      // Materialize only queried nodes; retain their identity until markup is replaced.
      const match=[...markup.matchAll(/<([a-z]+)\b([^>]*)>/gi)].find(item=>matches(item[1].toLowerCase(),attributeMap(item[2])));
      if(!match)return null;
      if(!rendered.has(match.index)){
        const node=element('',match[1].toUpperCase()),attrs=attributeMap(match[2]);node.parent=this;
        for(const [name,value] of Object.entries(attrs))if(name.startsWith('data-'))node.dataset[dataKey(name.slice(5))]=value;else node[name]=['open','disabled'].includes(name)?true:value;
        const start=match.index+match[0].length,close=markup.indexOf(`</${match[1]}>`,start);node.innerHTML=close<0?'':markup.slice(start,close);rendered.set(match.index,node);
      }
      return rendered.get(match.index);
    },querySelectorAll:()=>[],closest:()=>null,contains(node){for(let current=node;current;current=current.parent)if(current===this)return true;return false;},
    focus(){document.activeElement=this;},blur(){document.activeElement=document.body;},
    getBoundingClientRect:()=>({width:1200,height:800}),getContext:()=>context,toDataURL:()=>'',
    setPointerCapture(){},insertAdjacentHTML(where,html){if(where==="beforebegin")return;this.innerHTML+=html;},showModal(){},close(){},click(){if(!this.disabled)this.onclick?.({target:this});}};};
  const get=id=>{if(!elements.has(id))elements.set(id,element(id));return elements.get(id);};
  const document={body:element('body'),hidden:false,getElementById:get,createElement:tag=>element('',tag.toUpperCase()),
    querySelector:selector=>selector==='dialog[open]'?null:selector.startsWith('[data-')?[...elements.values()].map(node=>node.querySelector(selector)).find(Boolean)??null:get(selector),querySelectorAll:()=>[],
    addEventListener:(name,handler)=>documentEvents[name]=handler};document.activeElement=document.body;
  const window={addEventListener:(name,handler)=>windowEvents[name]=handler};
  // The material chart is mounted as an adjacent sibling of the catalog.
  const table=element('','TABLE'), chooser=get('material-chooser'), material=get('building-material');
  const cells=Array.from({length:16},()=>Object.assign(element('','TD'),{childNodes:[]}));
  table.after=table.before=node=>chooser.append(node);
  table.querySelectorAll=selector=>selector==='td'?cells:[];
  material.value='alloy';
  chooser.querySelector=selector=>selector==='.mineral-grid'?table:selector==='#building-material'?material:null;
  const globals={document,window,indexedDB:undefined,localStorage:{getItem:()=>storage,setItem:(_key,value)=>storage=value},
    requestAnimationFrame:fn=>frames.push(fn),ResizeObserver:class{observe(){}},devicePixelRatio:1,
    location:{search:'?preview'},setTimeout:()=>0,clearTimeout:()=>{}};
  const old=Object.fromEntries(Object.keys(globals).map(key=>[key,globalThis[key]]));Object.assign(globalThis,globals);
  function node(dataset,parent){const n={...element(),dataset,parent};n.closest=()=>n;return n;}
  return {get,window,document,frames,node,keydown:(key,repeat=false)=>documentEvents.keydown({key,code:key,repeat,preventDefault(){}}),
    save:async()=>{await get('save').onclick();return deserialize(storage);},restore:()=>Object.assign(globalThis,old)};
}

test('hex cursor follows six projected sides, pans at the edge and stops at map bounds',()=>{
  const site=createGame().sites.surface, camera=Object.assign(Object.create(Renderer.prototype),{
    w:390,h:700,zoom:1,pan:{x:0,y:0}
  });
  const output={dataset:{}},cursor=createMapCursor(camera,output);
  for(const x of [8,9]){
    camera.focus(site,{x,y:9});
    for(const [key,dx,dy] of [['w',-1,-1],['e',1,-1],['a',-1,0],['d',1,0],['z',-1,1],['x',1,1]]){
      cursor.clear();cursor.move(site,0,cursorDirections.get(key),'inspect');
      const [a,b]=camera.project(x,9), [u,v]=camera.project(cursor.point.x,cursor.point.y);
      assert.equal(distance([x,9],[cursor.point.x,cursor.point.y]),1);
      assert.equal(Math.sign(u-a),dx);
      assert.equal(Math.abs(v-b)<10 ? 0 : Math.sign(v-b),dy);
    }
  }
  for(let i=0;i<site.size;i++)cursor.move(site,0,'n','inspect');
  assert.equal(cursor.point.y,0);
  const o=camera.origin(site),[u,v]=camera.project(cursor.point.x,0);
  assert.ok(o.x+u < camera.w-60 && o.y+v>90);
  cursor.clear();assert.equal(camera.hover,null);assert.equal(output.hidden,true);
});

test('keyboard and touch share tile selection and cancelled contacts never inspect',async()=>{
  const s=createGame(),ui=dom(serialize(s));
  try{
    await import('../src/app.js?map-input');
    const {get,keydown}=ui,world=get('world'),cursor=get('hex-readout'),panel=get('right-drawer');
    const inspecting=()=>panel.classList.contains('open');
    world.focus();keydown('Enter');
    assert.equal(cursor.dataset.tile,'tile:surface:8:9');
    keydown('w');assert.equal(cursor.dataset.tile,'tile:surface:7:8');
    keydown('x');keydown('Enter',true);assert.ok(!inspecting());
    keydown('Enter');assert.ok(inspecting());
    assert.match(get('inspector').innerHTML,/TILE 8 \/ 9 \/ 0/);
    assert.equal(ui.document.activeElement,get('close-right'));
    keydown('Escape');assert.equal(ui.document.activeElement,world);
    const touch=(type,dx=0,id=3)=>world.events[type]({pointerType:'touch',isPrimary:id===3,
      pointerId:id,offsetX:600+dx,offsetY:400,button:0});
    for(const cancel of ['pointercancel','lostpointercapture']){
      touch('pointerdown');touch(cancel);touch('pointerup');assert.ok(!inspecting());
    }
    touch('pointerdown');touch('pointerdown',45,4);touch('pointerup',45,4);touch('pointerup');
    assert.ok(!inspecting());
    touch('pointerdown');touch('pointerup',34);assert.ok(!inspecting());
    touch('pointerdown');touch('pointermove',30);touch('pointerup',0);assert.ok(!inspecting());
    keydown('Home');touch('pointerdown');touch('pointerup',7);assert.ok(inspecting());
    assert.match(get('inspector').innerHTML,/TILE 8 \/ 9 \/ 0/);
    assert.equal(serialize(await ui.save())===serialize(s),true,'view changes left the colony intact');
    keydown('Escape');
    get('build-menu').events.click({target:ui.node({building:'bunk'},get('build-menu'))});
    keydown('w');keydown('Enter',true);
    assert.equal((await ui.save()).constructionPlans?.plans.length??0,0);
    keydown('Enter');
    const order=executeAction(s,'construction.plan',{site:'surface',x:7,y:8,z:0,building:'bunk',priority:3});
    assert.equal(order.ok,true,order.message);
    assert.ok(serialize(await ui.save())===serialize(s),'keyboard confirmation matches the shared construction action');
  }finally{ui.restore();}
});

test('actual UI follows floors, routes upper orders/controls and rejects clicks held across a floor change',async()=>{
  const f=colony();damage(f.s,f.site,tileAt(f.site,f.upper),'structure',10,'debris');updateRooms(f.site);const ui=dom(serialize(f.s));
  try{
    await import('../src/app.js');
    const {get,node}=ui,world=get('world'),inspector=get('inspector');
    ui.keydown('b');
    assert.ok(get('left-drawer').classList.contains('open'));
    assert.equal(get('left-drawer').dataset.panel,'build');
    const search=get('build-menu').querySelector('[data-catalog-search]');
    assert.equal(ui.document.activeElement,search);
    search.value='c';ui.keydown('c');assert.equal(get('left-drawer').dataset.panel,'build');
    ui.keydown('Escape');assert.equal(search.value,'');assert.ok(get('left-drawer').classList.contains('open'));
    ui.keydown('Escape');assert.ok(!get('left-drawer').classList.contains('open'));
    ui.keydown('c');assert.equal(get('right-drawer').dataset.panel,'crew');
    ui.keydown('g');assert.ok(!get('right-drawer').classList.contains('open'));
    assert.equal(get('left-drawer').dataset.panel,'regions');
    ui.keydown('l');assert.ok(get('event-log').classList.contains('open'));
    assert.ok(!get('left-drawer').classList.contains('open'));
    ui.keydown('Escape');assert.equal(ui.document.activeElement,world);
    // Match the app's colony-focused initial view before projecting real clicks.
    const camera=new Renderer(world);camera.center(f.site,f.s.crew.find(c=>c.site===f.site.id&&c.health>0)||f.site.tiles.find(t=>['shuttle','dock'].includes(t.building)));
    const point=p=>{const o=camera.origin(f.site),[x,y]=camera.project(p.x,p.y);return {offsetX:o.x+x*camera.zoom,offsetY:o.y+y*camera.zoom,button:0,pointerId:1};};
    const click=p=>{const e=point(p);world.events.pointerdown(e);world.events.pointerup(e);};
    const choose=z=>get('floor-list').onclick({target:node({floor:String(z)},get('floor-list'))});
    const before=serialize(await ui.save());choose(1);assert.equal(get('floor-label').textContent,'Floor 1');assert.equal(serialize(await ui.save()),before,'viewing does not tick or change the colony');
    click(f.bunk);assert.match(inspector.innerHTML,new RegExp(`TILE ${f.bunk.x} / ${f.bunk.y} / 1`));
    const owner=f.s.crew[1].id,button=node({action:'bunk-owner',owner,site:f.site.id,x:String(f.bunk.x),y:String(f.bunk.y),z:String(f.bunk.z)},inspector);
    inspector.onclick({target:button});let saved=await ui.save();assert.deepEqual(saved.crew.find(c=>c.id===owner).housing.bunk,f.bunk);
    assert.deepEqual(tileAt(saved.sites.surface,{...f.bunk,z:0}),tileAt(f.site,{...f.bunk,z:0}),'ground tile is untouched');
    world.events.pointerdown(point(f.bunk));choose(0);world.events.pointerup(point(f.bunk));assert.doesNotMatch(inspector.innerHTML,/TILE /,'held map click expires');
    inspector.onclick({target:button});assert.deepEqual((await ui.save()).crew.find(c=>c.id===owner).housing.bunk,f.bunk,'stale inspector command does not retarget');
    choose(1);get('build-menu').events.click({target:node({building:'floor'},get('build-menu'))});
    ui.keydown('Enter');
    const cursor=get('hex-readout');
    assert.match(cursor.dataset.tile,/:1$/);
    choose(0);choose(1);assert.equal(cursor.hidden,true,'a floor round trip retires the keyboard preview');
    click(f.extension);
    saved=await ui.save();
    const plan=saved.constructionPlans.plans.find(p=>p.site===f.site.id&&p.building==='floor'&&p.z===1&&p.x===f.extension.x&&p.y===f.extension.y);
    assert.ok(plan,'Build click creates a pending plan on the selected floor');assert.equal(plan.enabled,true);
    assert.equal(saved.jobs.some(j=>j.site===f.site.id&&j.kind==='build'&&j.building==='floor'&&j.z===1&&j.x===f.extension.x&&j.y===f.extension.y),false,'planning creates no immediate build job');
    ui.keydown('1');choose(0);click({...f.upper,z:0});
    inspector.onclick({target:node({action:'stair-repair'},inspector)});
    const repair=(await ui.save()).jobs.find(j=>j.connection===f.site.verticalLinks[0].id);assert.ok(repair);assert.equal(repair.z,0);
    choose(1);click(f.upper);assert.ok(inspector.innerHTML.includes(repair.id),'opposite landing shows shared work and cancellation');
    inspector.onclick({target:node({action:'cancel',job:repair.id},inspector)});assert.ok(!(await ui.save()).jobs.some(j=>j.id===repair.id));
    choose(0);const upperCrew=saved.crew.find(c=>c.z===1);assert.ok(upperCrew);
    get('crew-list').onclick({target:node({crew:upperCrew.id},get('crew-list'))});assert.equal(get('floor-label').textContent,'Floor 1');
    ui.document.activeElement={tagName:'INPUT'};ui.keydown('PageDown');assert.equal(get('floor-label').textContent,'Floor 1','editing a field blocks floor shortcuts');
    ui.document.activeElement=ui.document.body;ui.keydown('PageDown');assert.equal(get('floor-label').textContent,'Floor 0');
    assert.equal(ui.document.body.dataset.runtimeError,undefined);
  }finally{ui.restore();}
});
