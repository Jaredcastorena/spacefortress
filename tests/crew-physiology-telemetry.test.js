import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createGame,serialize,deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { physiologyStatus } from '../src/crew-physiology.js';
import { TELEMETRY_VERSION,observe,startRecording,exportRecording,capture } from '../src/telemetry.js';

const digest=s=>createHash('sha256').update(serialize(s)).digest('hex');
const rows=s=>exportRecording(s).trim().split('\n').map(JSON.parse);
const act=(s,id,args={})=>{const result=executeAction(s,id,args,'agent');assert.equal(result.ok,true,result.message);return result;};
function patch(view,change) {
  if(!change.path.length){if(change.op==='remove')delete view.entities[change.entity];else view.entities[change.entity]=structuredClone(change.value);return;}
  let owner=view.entities[change.entity];for(const part of change.path.slice(0,-1))owner=owner[part];const key=change.path.at(-1);
  if(change.op==='remove')delete owner[key];else owner[key]=structuredClone(change.value);
}

test('observation exposes detached identity and exact rates for living, dead and transit crew independent of order',()=>{
  const s=createGame(115);s.crew[0].health=0;s.crew[1].site='transit';s.crew.reverse();
  const before=JSON.stringify(s),view=observe(s);
  assert.equal(view.schemaVersion,TELEMETRY_VERSION);
  for(const c of s.crew) {
    const entity=view.entities[c.id];assert.equal(entity.speciesId,c.speciesId);assert.equal(entity.needsProfile,'native');
    assert.deepEqual(entity.derived.physiology,physiologyStatus(c));entity.derived.physiology.rates.hungerPerTick=999;
  }
  assert.equal(JSON.stringify(s),before);assert.notEqual(physiologyStatus(s.crew[0]).rates.hungerPerTick,999);
});

test('offered and inbound observations and named recruitment events retain typed persisted identity',()=>{
  const s=createGame(115);startRecording(s);act(s,'population.contact');const offer=s.population.offer,identity=physiologyStatus(offer);
  for(const phase of ['offered','inbound']) {
    const before=JSON.stringify(s),view=observe(s),preview=view.entities.colony.derived.population.offer;
    assert.equal(preview.phase,phase);assert.equal(preview.speciesId,offer.speciesId);assert.equal(preview.needsProfile,offer.needsProfile);
    assert.deepEqual(preview.physiology,identity);preview.physiology.rates.hydrationPerTick=999;assert.equal(JSON.stringify(s),before);
    if(phase==='offered')act(s,'population.respond',{offer:offer.id,accept:true});
  }
  const data=rows(s),opened=data.find(row=>row.event?.id==='population.offer.opened').event,accepted=data.find(row=>row.event?.id==='population.arrival.accepted').event;
  assert.equal(opened.candidate.speciesId,identity.speciesId);assert.equal(opened.candidate.needsProfile,'native');
  assert.equal(accepted.speciesId,identity.speciesId);assert.equal(accepted.needsProfile,'native');
  assert.ok(data.flatMap(row=>row.changes||[]).some(change=>change.entity==='colony'&&change.path[0]==='population'&&change.system==='population'));
});

test('legacy crew and active offers expose retained rates rather than native catalog rates',()=>{
  const s=createGame(115);act(s,'population.contact');
  Object.assign(s.crew[0],{speciesId:'moth',needsProfile:'legacy'});Object.assign(s.population.offer,{speciesId:'amphibian',needsProfile:'legacy'});
  const before=JSON.stringify(s),view=observe(s),person=view.entities[s.crew[0].id].derived.physiology,offer=view.entities.colony.derived.population.offer.physiology;
  assert.equal(person.name,'Dustwing');assert.equal(offer.name,'Reedkin');
  for(const status of [person,offer]){assert.equal(status.needsProfile,'legacy');assert.deepEqual(status.rates,{hungerPerTick:.05,hydrationPerTick:.04});}
  assert.equal(JSON.stringify(s),before);
});

test('external profile changes receive explicit physiology labels without becoming gameplay actions',()=>{
  const s=createGame(115),c=s.crew[0];startRecording(s);c.speciesId='moth';c.needsProfile='legacy';capture(s,'external');
  const data=rows(s),external=data.find(row=>row.kind==='external');assert.ok(external);
  for(const field of ['speciesId','needsProfile'])assert.ok(external.changes.some(change=>change.entity===c.id&&change.path[0]===field&&change.system==='crew_physiology'));
  assert.ok(external.changes.some(change=>change.entity===c.id&&change.path[0]==='derived'&&change.path[1]==='physiology'&&change.system==='crew_physiology'));
  assert.equal(data.some(row=>row.kind==='action.requested'),false);
});

test('two native ticks and recruitment commands reconstruct and replay with recording on or off',()=>{
  const s=createGame(115),initial=serialize(s),plain=deserialize(initial),commands=[];
  startRecording(s,{maxRecords:5000,maxBytes:40_000_000});
  const run=(id,args={})=>{commands.push({id,args});act(s,id,args);act(plain,id,args);};
  run('population.contact');run('population.respond',{offer:s.population.offer.id,accept:true});run('simulation.step',{ticks:2});
  assert.equal(digest(s),digest(plain));const data=rows(s);assert.equal(data.at(-1).reason,null);
  const reconstructed=structuredClone(data[0].observation);
  for(const row of data.slice(1,-1)){for(const change of row.changes||[])patch(reconstructed,change);reconstructed.tick=row.tick;}
  assert.ok(isDeepStrictEqual(reconstructed,observe(s)),'JSONL deltas reconstruct the complete observation');
  const replay=deserialize(initial);for(const command of commands)act(replay,command.id,command.args);
  assert.equal(digest(replay),digest(s));assert.equal(digest(deserialize(serialize(s))),digest(s));
  const needChanges=data.flatMap(row=>row.changes||[]).filter(change=>change.system==='needs'&&['hunger','hydration'].includes(change.path[0]));
  assert.ok(needChanges.some(change=>change.path[0]==='hunger'));assert.ok(needChanges.some(change=>change.path[0]==='hydration'));
});
