import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { executeAction, createAgentInterface } from '../src/controls.js';
import { depotReserveStatus } from '../src/depot-reserves.js';
import { initializeStorage, totalResources } from '../src/inventory.js';
import { itemRelocationReason } from '../src/possession-panels.js';
import { itemReclamationChoices } from '../src/item-reclamation-panels.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';

const target={site:'surface',x:8,y:10,z:0},work={site:'surface',x:13,y:10,z:0};
const depot=s=>at(s.sites.surface,8,10),machine=s=>at(s.sites.surface,13,10).machine;
const hash=value=>createHash('sha256').update(value).digest('hex');
const same=(a,b)=>assert.equal(hash(serialize(a)),hash(serialize(b)),'exact physical/save continuation');
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
function act(s,id,args={}){const result=executeAction(s,id,args,'test');assert.equal(result.ok,true,`${id}: ${result.message}`);return result;}
function apply(observation,row){
  for(const change of row.changes||[]){
    if(!change.path.length){if(change.op==='remove')delete observation.entities[change.entity];else observation.entities[change.entity]=structuredClone(change.value);continue;}
    let parent=observation.entities[change.entity];for(const key of change.path.slice(0,-1))parent=parent[key];
    const key=change.path.at(-1);if(change.op==='remove')delete parent[key];else parent[key]=structuredClone(change.value);
  }
  if(row.fromTick!==undefined)observation.tick=row.tick;
}

test('shared depot reserve actions are atomic, detached and labeled, including zero removal and strict discrete quantities',()=>{
  const s=createGame(),api=createAgentInterface(()=>s),initial=serialize(s);
  assert.equal(TELEMETRY_VERSION,108);assert.equal(observe(s).schemaVersion,108);
  assert.equal(observe(s).entities['tile:surface:8:10'].derived.depotReserves,undefined);
  assert.ok(api.actions().some(a=>a.id==='depot.reserve'));
  const definitions=api.definitions();assert.equal(definitions.depotReserves.maximum,320);definitions.depotReserves.resources.length=0;assert.ok(api.definitions().depotReserves.resources.length>0);
  for(const args of [{resource:'water',minimum:-1},{resource:'water',minimum:321},{resource:'tools',minimum:.5},{resource:'keepsakes',minimum:.25},{resource:'not-a-resource',minimum:1},{resource:'food',minimum:1,extra:true}]){
    assert.equal(executeAction(s,'depot.reserve',{...target,...args},'test').ok,false);assert.equal(hash(serialize(s)),hash(initial));
  }
  startRecording(s);act(s,'depot.reserve',{...target,resource:'water',minimum:1.25});
  const before=serialize(s),status=depotReserveStatus(depot(s)),observed=observe(s).entities['tile:surface:8:10'].derived.depotReserves;
  assert.equal(status.minimums.water,1.25);assert.equal(status.quantities.water,depot(s).stock.water);
  status.minimums.water=999;observed.surplus.water=999;assert.equal(hash(serialize(s)),hash(before));
  act(s,'depot.reserve',{...target,resource:'water',minimum:1.25});
  assert.equal(rows(s).filter(r=>r.event?.id==='depot.reserve.changed').length,1);
  assert.ok(rows(s).some(r=>r.changes?.some(c=>c.system==='depot_withdrawal_reserves')));
  act(s,'depot.reserve',{...target,resource:'water',minimum:0});assert.equal(depot(s).storage.withdrawalReserves,undefined);
  const events=rows(s).filter(r=>r.event?.id==='depot.reserve.changed').map(r=>r.event);assert.equal(events.length,2);
  assert.equal(events[0].entity,'tile:surface:8:10');assert.equal(events[0].before,0);assert.equal(events[0].after,1.25);assert.equal(events[1].after,0);
});

test('native shared reserve changes and two ticks reconstruct observations, replay actions and leave recording-independent saves',()=>{
  const s=createGame(13),initial=serialize(s),plain=deserialize(initial);startRecording(s);
  for(const [id,args] of [['depot.reserve',{...target,resource:'water',minimum:6}],['simulation.step',{ticks:2}],['depot.reserve',{...target,resource:'water',minimum:0}]]){act(s,id,args);act(plain,id,args);same(s,plain);}
  same(deserialize(serialize(s)),s);
  const recording=rows(s);assert.equal(recording.at(-1).active,true);
  const reconstructed=structuredClone(recording[0].observation);for(const row of recording.slice(1,-1))apply(reconstructed,row);
  assert.deepEqual(reconstructed,observe(s));
  const replay=deserialize(initial),requests=recording.filter(r=>r.kind==='action.requested');assert.equal(requests.length,3);
  for(const row of requests)act(replay,row.action.id,row.action.args);same(replay,s);
});

test('exact-item relocation and reclamation hints respect quantity reserves without assigning protected identities',()=>{
  // Prepared panel fixture; no claim of paid workshop construction.
  const s=createGame(199),d=depot(s),t=at(s.sites.surface,12,10);
  t.building='toolbench';t.hp=100;initializeStorage(t);
  const tool=id=>({id,maker:'crew-0',kind:'mining_tool',material:'alloy',quality:2,condition:65,created:0});
  d.stock={tools:2,_items:[tool('item-1'),tool('item-2')]};s.nextItemId=3;
  const context={state:s,site:'surface',tile:d,source:'stock'};
  act(s,'depot.reserve',{...target,resource:'tools',minimum:2});
  for(const item of d.stock._items)assert.match(itemRelocationReason(item,context),/minimum/);
  for(const choice of itemReclamationChoices(s,'surface',t))assert.match(choice.reason,/minimum/);
  act(s,'depot.reserve',{...target,resource:'tools',minimum:1});
  for(const item of d.stock._items)assert.equal(itemRelocationReason(item,context),null);
  const choices=itemReclamationChoices(s,'surface',t);assert.equal(choices.length,2);assert.ok(choices.every(c=>c.reason===null));
  assert.deepEqual(d.stock._items.map(i=>i.id),['item-1','item-2']);
});

test('native ore extraction supplies one refinery batch above a depot minimum and a shared lower minimum admits the second within160ticks',()=>{
  const s=createGame(74219,{regionSchema:2}),initial=serialize(s),start=totalResources(s),cap=160,actions=[],boundaries=[];
  let continuation=null,failure=null;
  const perform=(id,args={})=>{const tick=s.tick,result=executeAction(s,id,args,'test');actions.push({tick,id,args:structuredClone(args),ok:result.ok});assert.equal(result.ok,true,`${id}: ${result.message}`);if(continuation){act(continuation,id,args);same(continuation,s);}};
  const record=label=>{const save=serialize(s);boundaries.push({label,tick:s.tick,sha256:hash(save),save,status:depotReserveStatus(depot(s))});};
  const advance=()=>{assert.ok(s.tick<cap,'fixed tick cap');perform('simulation.step',{ticks:1});assert.ok(s.crew.every(c=>c.health>0));};
  const until=(predicate,label)=>{while(s.tick<cap&&!predicate())advance();assert.ok(predicate(),`${label} missing at cap${cap}: ${machine(s).status}`);};
  try{
    perform('production.enable',{site:'surface',x:7,y:9,enabled:false});
    perform('production.links',{...work,inputs:[{x:8,y:10,z:0,kind:'stock'}],outputs:[{x:8,y:10,z:0}]});
    perform('production.order',{...work,mode:'batches',limit:2});
    perform('depot.reserve',{...target,resource:'ore',minimum:4});
    assert.equal(start.ore,0);assert.equal(at(s.sites.surface,17,7).terrain,'ore');
    perform('job.order',{site:'surface',x:17,y:7,z:0,kind:'mine'});
    until(()=>machine(s).completed===1,'first surplus-funded batch');
    advance();advance();assert.equal(machine(s).completed,1);assert.equal(machine(s).progress,0);
    assert.equal(depot(s).stock.ore,4);assert.equal(totalResources(s).ore,4);assert.equal(depotReserveStatus(depot(s)).surplus.ore,0);
    record('first-batch-reserve-blocks-second');continuation=deserialize(serialize(s));same(continuation,s);
    perform('depot.reserve',{...target,resource:'ore',minimum:3});
    until(()=>machine(s).completed===2,'second surplus-funded batch');
    record('second-batch-complete');const end=totalResources(s);
    assert.equal(end.ore,3);assert.equal(end.alloy,start.alloy+4);assert.equal(depot(s).stock.ore,3);assert.equal(machine(s).input.ore||0,0);assert.deepEqual(machine(s).batch,{});same(deserialize(serialize(s)),s);
  }catch(error){failure=error.message;throw error;}
  finally{
    const directory=process.env.SPACEFORTRESS_DEPOT_RESERVE_EVIDENCE;
    if(directory){mkdirSync(directory,{recursive:true});const terminal=serialize(s),trace=JSON.stringify(actions);writeFileSync(`${directory}/initial.json`,initial);writeFileSync(`${directory}/terminal.json`,terminal);writeFileSync(`${directory}/actions.json`,trace+'\n');writeFileSync(`${directory}/boundaries.json`,JSON.stringify(boundaries)+'\n');writeFileSync(`${directory}/result.json`,JSON.stringify({sourceSHA:process.env.SPACEFORTRESS_SOURCE_SHA||null,inputSHA:hash(initial),inputTick:0,terminalSHA:hash(terminal),actionTraceSHA:hash(trace+'\n'),cap,tick:s.tick,completed:machine(s).completed,failure,boundaries:boundaries.map(({save,...b})=>b),limitation:'Original colony stocks and one native five-ore seam, depot-linked inputs, fixed160tick cap. No sustained settlement claim.'},null,2)+'\n');}
  }
});
