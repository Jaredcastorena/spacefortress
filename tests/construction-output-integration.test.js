import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createGame, at, pathTo, serialize, deserialize } from '../src/simulation.js';
import { VERSION } from '../src/data.js';
import { add, extract, initializeStorage, quantity, syncResources, totalResources } from '../src/inventory.js';
import { setDepotHold } from '../src/storage.js';
import { foodLots, storeLots, FOOD_LIFETIME } from '../src/food-lots.js';
import { injure } from '../src/medicine.js';
import { updateFood } from '../src/spoilage.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, stopRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { tileEntityId } from '../src/spatial.js';

const floor={site:'surface',x:12,y:13,z:0,kind:'build',building:'floor',material:'alloy'};
const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
const events=s=>rows(s).flatMap(row=>row.event?[row.event]:[]);
const owner=(tile,slot='machine.output')=>({entity:tileEntityId('surface',tile.x,tile.y,tile.z??0),slot});
function act(s,id,args={}) {
  const result=executeAction(s,id,args,'test');assert.equal(result.ok,true,`${id}: ${result.message}`);return result;
}
function holdStored(s,resource) {
  for(const tile of s.sites.surface.tiles)if(tile.building==='stockpile')assert.equal(setDepotHold(s,'surface',tile.x,tile.y,resource,true,tile.z??0).ok,true);
}
function movePhysical(source,destination,items) {
  for(const [resource,amount]of Object.entries(items))assert.ok((source[resource]||0)>=amount,`finite ${resource} fixture source`);
  add(destination,extract(source,items));
}
function fixture() {
  const s=createGame(13,{regionSchema:2}),site=s.sites.surface,depot=at(site,8,10),producer=at(site,13,10),before=totalResources(s);
  assert.equal(producer.building,'refinery');
  // Synthetic custody fixture: relocate one existing alloy into a healthy
  // producer buffer. No production, inventory grant or colony tick is claimed.
  movePhysical(depot.stock,producer.machine.output,{alloy:1});holdStored(s,'alloy');syncResources(s);
  assert.deepEqual(totalResources(s),before);assert.equal(s.tick,0);
  return {s,site,depot,producer};
}
function apply(observation,change) {
  if(!change.path.length){if(change.op==='remove')delete observation.entities[change.entity];else observation.entities[change.entity]=structuredClone(change.value);return;}
  let target=observation.entities[change.entity];for(const key of change.path.slice(0,-1))target=target[key];
  const key=change.path.at(-1);if(change.op==='remove')delete target[key];else target[key]=structuredClone(change.value);
}
function assertReservation(event,job,index,source) {
  assert.equal(event.id,'construction.output.reserved');assert.equal(event.entity,job.id);assert.equal(event.job,job.id);assert.equal(event.site,'site:surface');assert.equal(event.sourceIndex,index);
  assert.deepEqual(event.source,{site:'surface',x:source.x,y:source.y,z:source.z??0,kind:'output'});
  assert.deepEqual(event.from,owner(source));assert.deepEqual(event.to,{entity:job.id,slot:`sources.${index}`});assert.deepEqual(event.cargo,source.items);
}

test('ordinary paid-output job controls share player and agent rules and detached definitions and observations',()=>{
  const {s:player,producer}=fixture(),agent=deserialize(serialize(player)),before=totalResources(player),bindings=controlBindings(()=>player),api=createAgentInterface(()=>agent);
  assert.equal(VERSION,161);assert.equal(TELEMETRY_VERSION,108);
  const rules=api.definitions().constructionOutputs;assert.deepEqual(rules,{schema:1,sourceKind:'output',storedSourcesFirst:true,requiresUnrestrictedOutputs:true});
  rules.sourceKind='stock';rules.requiresUnrestrictedOutputs=false;assert.equal(api.definitions().constructionOutputs.sourceKind,'output');assert.equal(api.definitions().constructionOutputs.requiresUnrestrictedOutputs,true);
  const a=bindings.order(player,floor.site,floor.x,floor.y,floor.kind,floor.building,floor.z,floor.material),b=api.act('job.order',floor);
  assert.equal(a.ok,true,a.message);assert.equal(b.ok,true,b.message);assert.equal(a.job,b.job);assert.equal(digest(player),digest(agent));
  const job=player.jobs.find(value=>value.id===a.job);assert.equal(job.sources.length,1);assert.equal(job.sources[0].kind,'output');assert.equal(job.sources[0].items.alloy,1);assert.equal(producer.machine.output.alloy||0,0);
  const frozen=digest(player),view=observe(player);assert.equal(view.schemaVersion,108);assert.equal(view.entities[job.id].sources[0].kind,'output');assert.equal(view.entities[job.id].sources[0].items.alloy,1);
  view.entities[job.id].sources[0].items.alloy=999;view.entities[owner(producer).entity].machine.output.alloy=999;
  assert.equal(digest(player),frozen);assert.deepEqual(totalResources(player),before);assert.equal(player.tick,0);
});

test('zero-tick paid output reserve and refund events reconstruct and replay exact shared actions',()=>{
  const {s,producer}=fixture(),initial=serialize(s),plain=deserialize(initial),before=totalResources(s),rng=s.rng;startRecording(s);
  const request=act(s,'job.order',floor),plainRequest=act(plain,'job.order',floor);assert.equal(request.job,plainRequest.job);
  const job=s.jobs.find(value=>value.id===request.job),source=structuredClone(job.sources[0]),reserved=events(s).filter(event=>event.id==='construction.output.reserved');
  assert.equal(reserved.length,1);assertReservation(reserved[0],job,0,source);
  assert.ok(events(s).findIndex(event=>event.id==='job.created')<events(s).findIndex(event=>event.id==='construction.output.reserved'));
  act(s,'job.cancel',{job:job.id});act(plain,'job.cancel',{job:job.id});
  const released=events(s).filter(event=>event.id==='construction.output.released');assert.equal(released.length,1);
  assert.equal(released[0].entity,job.id);assert.equal(released[0].job,job.id);assert.equal(released[0].sourceIndex,0);assert.deepEqual(released[0].cargo,{alloy:1});
  assert.deepEqual(released[0].from,{entity:job.id,slot:'sources.0'});assert.deepEqual(released[0].to,owner(producer));assert.equal(released[0].reason,'returned_to_output');
  const moves=events(s).filter(event=>event.id==='inventory.transferred'&&event.resources?.alloy===1);
  assert.equal(moves.length,2);assert.deepEqual(moves[0].from,owner(producer));assert.deepEqual(moves[0].to,{entity:job.id,slot:'sources.0'});assert.deepEqual(moves[1].from,released[0].from);assert.deepEqual(moves[1].to,released[0].to);
  assert.equal(producer.machine.output.alloy,1);assert.deepEqual(totalResources(s),before);assert.equal(digest(s),digest(plain));assert.equal(s.rng,rng);assert.equal(s.tick,0);
  stopRecording(s);const trace=rows(s),reconstructed=structuredClone(trace[0].observation),replay=deserialize(initial);
  for(const row of trace.slice(1)){for(const change of row.changes||[])apply(reconstructed,change);if(row.kind==='action.requested')assert.equal(executeAction(replay,row.action.id,row.action.args).ok,true);}
  assert.equal(trace.filter(row=>row.kind==='action.requested').length,2);assert.ok(isDeepStrictEqual(reconstructed.entities,observe(s).entities));assert.equal(digest(replay),digest(s));
});

test('cancelled paid output reports actual pile custody when its empty producer has disappeared',()=>{
  const {s,producer}=fixture(),before=totalResources(s);startRecording(s);const result=act(s,'job.order',floor),job=s.jobs.find(value=>value.id===result.job);
  assert.equal(producer.machine.output.alloy||0,0);
  assert.equal(quantity(producer.machine.input)+quantity(producer.machine.output)+quantity(producer.machine.batch),0);
  // Explicit synthetic owner-removal boundary, after its only output was paid.
  // No resource-bearing inventory is deleted and no construction tick is run.
  producer.building=null;delete producer.machine;
  act(s,'job.cancel',{job:job.id});const released=events(s).filter(event=>event.id==='construction.output.released');
  assert.equal(released.length,1);assert.equal(released[0].entity,job.id);assert.equal(released[0].sourceIndex,0);assert.equal(released[0].reason,'staged_in_pile');
  assert.deepEqual(released[0].from,{entity:job.id,slot:'sources.0'});assert.deepEqual(released[0].to,owner(producer,'drop'));assert.deepEqual(released[0].cargo,{alloy:1});
  const movement=events(s).find(event=>event.id==='inventory.transferred'&&event.from.entity===job.id);assert.ok(movement);assert.deepEqual(movement.to,released[0].to);assert.deepEqual(movement.resources,{alloy:1});
  assert.equal(producer.drop.alloy,1);assert.deepEqual(totalResources(s),before);assert.equal(s.tick,0);
});

test('actual food spoilage replacement hook records only newly appended output parcels',()=>{
  const s=createGame(13,{regionSchema:2}),site=s.sites.surface,depot=at(site,8,10),farm=at(site,7,9),second=at(site,10,10),patient=s.crew[0],before=totalResources(s);
  assert.equal(farm.building,'farm');assert.equal(second.building,null);assert.equal(second.terrain,'floor');
  // Synthetic finite output custody: two real half-rations are moved from the
  // depot into two healthy farm buffers; the second producer is prepared here.
  // This exercises food replacement, not production or a colony-time journey.
  second.building='farm';second.hp=100;initializeStorage(second);
  movePhysical(depot.stock,farm.machine.output,{food:.5});movePhysical(depot.stock,second.machine.output,{food:.5});holdStored(s,'food');injure(s,patient,60,'prepared replacement boundary');syncResources(s);
  assert.deepEqual(totalResources(s),before);startRecording(s);
  const result=act(s,'job.order',{site:'surface',x:patient.x,y:patient.y,z:patient.z??0,kind:'feed',building:patient.id}),job=s.jobs.find(value=>value.id===result.job);
  assert.equal(job.sources.length,2);assert.ok(job.sources.every(source=>source.kind==='output'&&source.items.food===.5));
  const initialSources=structuredClone(job.sources),initialReservations=events(s).filter(event=>event.id==='construction.output.reserved');assert.equal(initialReservations.length,2);
  initialSources.forEach((source,index)=>assertReservation(initialReservations[index],job,index,source));
  // Age one owned half-ration to its next decay boundary while leaving the
  // other source nonempty; move a finite fresh replacement from stored food.
  storeLots(job.sources[0].items,foodLots(job.sources[0].items).map(lot=>({...lot,age:FOOD_LIFETIME-.000001})));
  movePhysical(depot.stock,second.machine.output,{food:.5});const foodBefore=totalResources(s);updateFood(s,pathTo);
  assert.equal(job.missingFood,0);assert.equal(job.foodSpoiled,.5);assert.equal(job.sources.length,3);assert.equal(job.sources[0].items.food||0,0);assert.equal(job.sources[1].items.food,.5);assert.equal(job.sources[2].kind,'output');assert.equal(job.sources[2].items.food,.5);
  const reservations=events(s).filter(event=>event.id==='construction.output.reserved');assert.equal(reservations.length,3);assert.deepEqual(reservations.map(event=>event.sourceIndex),[0,1,2]);
  assertReservation(reservations[2],job,2,job.sources[2]);assert.equal(reservations[0].cargo.food,.5);
  const replacementMoves=events(s).filter(event=>event.id==='inventory.transferred'&&event.to.entity===job.id&&event.to.slot==='sources.2');assert.equal(replacementMoves.length,1);assert.deepEqual(replacementMoves[0].from,owner(second));assert.deepEqual(replacementMoves[0].resources,{food:.5});
  assert.equal(totalResources(s).food,foodBefore.food-.5);assert.equal(totalResources(s).waste,foodBefore.waste+.5);assert.equal(s.tick,0);
});
