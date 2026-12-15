import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { actionCatalog } from '../src/controls.js';
import { tileAt } from '../src/spatial.js';
import { floraDetails, handleCultivationOrderAction } from '../src/flora-panels.js';

function planted(s,site=s.sites.surface,z=0) {
  if(z===1&&!site.levels.some(level=>level.z===1)) {
    site.levels.push({z:1,name:'Upper beds'});
    site.tiles.push(...site.tiles.slice(0,site.size*site.size).map(tile=>({...tile,z:1,terrain:'floor',building:null,flora:{},cable:null})));
  }
  const tile=tileAt(site,{x:10,y:15,z}),generation=`job-${s.nextId++}`;
  Object.assign(tile,{terrain:z?'floor':'ground',building:z?'planter':null,fire:null,flora:{fungalcap:{biomass:20,harvests:0,origin:'cultivated',generation,moisture:0}}});
  return {s,site,tile,generation};
}
function fixture() {
  const s=createGame(),f=planted(s);
  Object.assign(s.crew[3],{site:f.site.id,x:10,y:14,z:0});
  return f;
}
function policy(f,overrides={}) {
  const order={id:`cultivation-order-${f.s.nextId++}`,site:f.site.id,x:f.tile.x,y:f.tile.y,z:f.tile.z??0,species:'fungalcap',generation:f.generation,enabled:false,water:true,harvest:false,priority:5,jobId:null,stopReason:null,...overrides};
  f.s.cultivationOrders??={schema:1,orders:[]};
  f.s.cultivationOrders.orders.push(order);
  return order;
}
function click(f,action='cultivation-order-configure',order=null) {
  const selected={site:f.site.id,x:f.tile.x,y:f.tile.y,z:f.tile.z??0};
  const dataset={site:selected.site,x:String(selected.x),y:String(selected.y),z:String(selected.z),species:'fungalcap',generation:f.tile.flora?.fungalcap?.generation??''};
  if(order)Object.assign(dataset,{order:order.id,orderGeneration:order.generation,orderSpecies:order.species});
  const fields={'[data-cultivation-water]':{checked:true},'[data-cultivation-harvest]':{checked:false},'[data-cultivation-priority]':{value:'3'}};
  const section={dataset,querySelector:selector=>fields[selector]};
  const button={dataset:{action,...(order?{order:order.id,enabled:'true'}:{})},closest:selector=>selector==='[data-cultivation-order]'?section:null};
  const calls=[],answer={ok:true,order:order?.id??'new-order'},bindings={};
  for(const name of ['configureCultivationOrder','setCultivationOrderEnabled','removeCultivationOrder'])bindings[name]=(...args)=>{calls.push({name,args});return answer;};
  return {selected,section,fields,button,calls,answer,bindings,run:()=>handleCultivationOrderAction(f.s,f.site.id,selected,button,bindings)};
}

test('automatic tending stays folded and opt-in beside unchanged manual bed controls',()=>{
  const f=fixture(),before=JSON.stringify(f.s),html=floraDetails(f.s,f.site,f.tile);
  assert.match(html,/<details data-cultivation-order data-site="surface" data-x="10" data-y="15" data-z="0" data-species="fungalcap"/);
  assert.ok(html.includes(`data-generation="${f.generation}"`));
  assert.doesNotMatch(html,/<details data-cultivation-order[^>]*\sopen(?:\s|>)/);
  assert.match(html,/<summary>Automatic tending · Off<\/summary>/);
  const actions=new Set(actionCatalog().map(action=>action.id));
  for(const [,id] of html.matchAll(/data-simulation-action="([^"]+)"/g))assert.ok(actions.has(id),id);
  assert.match(html,/Off until started/);
  assert.match(html,/Automatic watering delivers 0\.5 water when a full dose fits/);
  assert.match(html,/Automatic harvest gathers mature food for hauling/);
  assert.match(html,/data-action="cultivation-order-configure" data-simulation-action="cultivation.configure"[^>]*>Start automatic tending/);
  assert.match(html,/data-action="waterPlant"[^>]*data-simulation-action="job.order"/);
  assert.match(html,/data-action="gather"[^>]*data-simulation-action="job.order"/);
  assert.doesNotMatch(html,/data-action="cultivation-order-enable"/);
  assert.equal(JSON.stringify(f.s),before);
});

test('automatic tending is absent for native plants and detached tile or site snapshots',()=>{
  const f=fixture();
  assert.doesNotMatch(floraDetails(f.s,f.site,{...f.tile}),/data-cultivation-order/);
  assert.doesNotMatch(floraDetails(f.s,{...f.site},f.tile),/data-cultivation-order/);
  f.tile.flora.fungalcap={biomass:100,harvests:0,origin:'native',generation:'native'};
  assert.doesNotMatch(floraDetails(f.s,f.site,f.tile),/data-cultivation-order/);
});

test('paused tending exposes saved options, shared resume/remove commands and finite job custody',()=>{
  const f=fixture(),order=policy(f),before=JSON.stringify(f.s),html=floraDetails(f.s,f.site,f.tile);
  assert.match(html,/<summary>Automatic tending · Paused<\/summary>/);
  assert.match(html,/<input type="checkbox" data-cultivation-water checked>/);
  assert.match(html,/<input type="checkbox" data-cultivation-harvest > Automatic harvest/);
  assert.match(html,/<option value="5" selected>High<\/option>/);
  assert.ok(html.includes(`data-action="cultivation-order-enable" data-simulation-action="cultivation.enable" data-order="${order.id}" data-enabled="true"`));
  assert.match(html,/data-action="cultivation-order-remove" data-simulation-action="cultivation.remove"/);
  assert.match(html,/Pausing or removing future tending lets already ordered work finish/);
  assert.match(html,/Cancelling a tending job pauses future tending/);
  assert.equal(JSON.stringify(f.s),before);
});

test('a replanted bed requires explicit reconfiguration and cannot resume its old generation',()=>{
  const f=fixture();
  policy(f,{generation:`job-${f.s.nextId++}`,stopReason:'plant_changed'});
  const before=JSON.stringify(f.s),html=floraDetails(f.s,f.site,f.tile);
  assert.match(html,/<summary>Automatic tending · Plant changed<\/summary>/);
  assert.match(html,/Apply settings to this planting explicitly/);
  assert.match(html,/data-action="cultivation-order-configure"[^>]*>Use this planting/);
  assert.match(html,/data-action="cultivation-order-enable"[^>]*disabled/);
  assert.equal(JSON.stringify(f.s),before);
});

test('tending inspector resolves the actual remote floor instead of a same-coordinate ground bed',()=>{
  const s=createGame(),ground=planted(s),upper=planted(s,s.sites.wreck,1);
  const groundOrder=policy(ground),upperOrder=policy(upper,{water:false,harvest:true,priority:1});
  const before=JSON.stringify(s),html=floraDetails(s,upper.site,upper.tile);
  assert.match(html,/<details data-cultivation-order data-site="wreck" data-x="10" data-y="15" data-z="1"/);
  assert.ok(html.includes(`data-generation="${upper.generation}"`));
  assert.ok(html.includes(`data-order="${upperOrder.id}"`));
  assert.ok(!html.includes(`data-order="${groundOrder.id}"`));
  assert.match(html,/<input type="checkbox" data-cultivation-harvest checked>/);
  assert.match(html,/<option value="1" selected>Low<\/option>/);
  assert.equal(JSON.stringify(s),before);
});

test('configure clicks send checkbox choices, priority and actual remote floor through the shared binding once',()=>{
  const s=createGame(),f=planted(s,s.sites.wreck,1),ui=click(f),before=JSON.stringify(s);
  ui.fields['[data-cultivation-water]'].checked=false;
  ui.fields['[data-cultivation-harvest]'].checked=true;
  ui.fields['[data-cultivation-priority]'].value='5';
  assert.equal(ui.run(),ui.answer);
  assert.equal(ui.calls.length,1);
  assert.equal(ui.calls[0].name,'configureCultivationOrder');
  assert.ok(ui.calls[0].args[0]===s);
  assert.deepEqual(ui.calls[0].args.slice(1),['wreck',10,15,'fungalcap',false,true,5,1]);
  assert.equal(JSON.stringify(s),before);
});

test('pause, resume and removal clicks dispatch only the displayed live order identity',()=>{
  const f=fixture(),order=policy(f),before=JSON.stringify(f.s);
  for(const enabled of ['false','true']) {
    const ui=click(f,'cultivation-order-enable',order);ui.button.dataset.enabled=enabled;
    assert.equal(ui.run(),ui.answer);
    assert.equal(ui.calls.length,1);
    assert.equal(ui.calls[0].name,'setCultivationOrderEnabled');
    assert.ok(ui.calls[0].args[0]===f.s);
    assert.deepEqual(ui.calls[0].args.slice(1),[order.id,enabled==='true']);
  }
  const remove=click(f,'cultivation-order-remove',order);
  assert.equal(remove.run(),remove.answer);
  assert.equal(remove.calls.length,1);
  assert.equal(remove.calls[0].name,'removeCultivationOrder');
  assert.ok(remove.calls[0].args[0]===f.s);
  assert.deepEqual(remove.calls[0].args.slice(1),[order.id]);
  assert.equal(JSON.stringify(f.s),before);
});

test('malformed and stale cultivation controls never reach a binding or mutate state',()=>{
  const f=fixture(),order=policy(f),before=JSON.stringify(f.s);
  const changes=[
    ui=>{ui.selected.site='wreck';},
    ui=>{ui.selected.z=1;},
    ui=>{ui.section.dataset.site='wreck';},
    ui=>{ui.section.dataset.x='10.5';},
    ui=>{delete ui.section.dataset.z;},
    ui=>{ui.section.dataset.generation='job-999999';},
    ui=>{ui.section.dataset.species='lichen';},
    ui=>{ui.section.dataset.order='cultivation-order-999999';},
    ui=>{ui.section.dataset.orderGeneration='job-999999';},
    ui=>{ui.section.dataset.orderSpecies='sunberry';},
    ui=>{ui.fields['[data-cultivation-water]'].checked='true';},
    ui=>{ui.fields['[data-cultivation-water]'].checked=false;},
    ui=>{ui.fields['[data-cultivation-priority]'].value='4';},
    ui=>{delete ui.fields['[data-cultivation-harvest]'];},
    ui=>{ui.button.disabled=true;},
    ui=>{ui.button.closest=()=>null;},
  ];
  for(const change of changes) {
    const ui=click(f,'cultivation-order-configure',order);change(ui);
    assert.equal(ui.run().code,'stale_cultivation_target');
    assert.equal(ui.calls.length,0);
  }
  const enabled=click(f,'cultivation-order-enable',order);enabled.button.dataset.enabled='yes';
  assert.equal(enabled.run().code,'stale_cultivation_target');assert.equal(enabled.calls.length,0);
  const remove=click(f,'cultivation-order-remove',order);remove.button.dataset.order='cultivation-order-999999';
  assert.equal(remove.run().code,'stale_cultivation_target');assert.equal(remove.calls.length,0);
  const other=click(f,'gather',order);assert.equal(other.run(),null);assert.equal(other.calls.length,0);
  assert.equal(JSON.stringify(f.s),before);
});

test('replacement planting and old order generations are pinned independently for explicit adoption or removal',()=>{
  const f=fixture(),order=policy(f,{generation:`job-${f.s.nextId++}`,species:'sunberry',stopReason:'plant_changed'}),before=JSON.stringify(f.s);
  const enable=click(f,'cultivation-order-enable',order);
  assert.equal(enable.run().code,'stale_cultivation_target');assert.equal(enable.calls.length,0);
  const configure=click(f,'cultivation-order-configure',order);
  assert.equal(configure.run(),configure.answer);assert.equal(configure.calls.length,1);
  const remove=click(f,'cultivation-order-remove',order);
  assert.equal(remove.run(),remove.answer);assert.equal(remove.calls.length,1);
  assert.equal(JSON.stringify(f.s),before);
});

test('a destroyed bed retains folded old-order removal and stale absence cannot remove a replacement',()=>{
  const f=fixture(),order=policy(f,{stopReason:'plant_changed'});
  f.tile.flora={};f.tile.terrain='rock';
  const before=JSON.stringify(f.s),html=floraDetails(f.s,f.site,f.tile);
  assert.match(html,/<details data-cultivation-order data-cultivation-absent="true"/);
  assert.match(html,/<summary>Automatic tending · Bed missing<\/summary>/);
  assert.doesNotMatch(html,/data-action="cultivation-order-configure"|data-action="cultivation-order-enable"/);
  const ui=click(f,'cultivation-order-remove',order);ui.section.dataset.cultivationAbsent='true';
  assert.equal(ui.run(),ui.answer);assert.equal(ui.calls.length,1);
  assert.equal(JSON.stringify(f.s),before);
  f.tile.flora.sunberry={biomass:20,harvests:0,origin:'cultivated',generation:`job-${f.s.nextId++}`,moisture:0};
  assert.equal(ui.run().code,'stale_cultivation_target');assert.equal(ui.calls.length,1);
});
