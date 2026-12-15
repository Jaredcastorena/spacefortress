import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createGame, step, at, serialize, deserialize, pathTo } from '../src/simulation.js';
import { setBunkOwner, bunkOwner, ownsBunk, assignedBunk, housingObstruction, reconcileHousing, validateHousing, gateOriginalHousing } from '../src/housing.js';
import { setRoomDesignation, roomStatus } from '../src/rooms.js';
import { initializeStorage, totalResources, syncResources } from '../src/inventory.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { updateRooms, roomAt, fillRoom, refreshAtmosphere } from '../src/atmosphere.js';
import { roomHeatCapacity } from '../src/gas-thermal.js';
import { initializeThermal } from '../src/thermal.js';
import { tileAt } from '../src/spatial.js';
import { executeAction, controlBindings, createAgentInterface } from '../src/controls.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';
import { VERSION } from '../src/data.js';

const hash = value => createHash('sha256').update(typeof value === 'string' ? value : serialize(value)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const assign = (s, crew, site='wreck', x=10, y=8, z=0) => {
  const result=executeAction(s,'housing.assign',{site,x,y,z,crew:crew?.id??null}); assert.equal(result.ok,true,result.message);
};
const check = s => { syncResources(s); const copy=deserialize(serialize(s)); assert.equal(hash(copy),hash(s)); return copy; };

// Prepared habitat boundary: room, gas, heat and residence are supplied here.
// This checks ordinary remote sleep, not paid construction or base endurance.
function fixture() {
  const s=createGame(), site=s.sites.wreck, c=s.crew[0];
  for (const person of s.crew) for (const labor of Object.keys(person.labors)) person.labors[labor]=false;
  for (const t of s.sites.surface.tiles) if(t.machine)t.machine.enabled=false;
  for(let y=7;y<=12;y++)for(let x=7;x<=12;x++) {
    const t=at(site,x,y); t.terrain='floor'; t.building=x===7||x===12||y===7||y===12?'wall':null;
    t.hp=100; initializeStorage(t); initializeElectrical(t);
  }
  for(const [x,y,building] of [[7,10,'door'],[9,8,'bunk'],[10,8,'bunk']]) {
    const t=at(site,x,y);t.building=building;initializeStorage(t);initializeElectrical(t);
  }
  updateRooms(site);
  for(const room of site.rooms) {
    const next=roomHeatCapacity(room)*293.15,delta=next-room.heat;
    site.thermal[delta>=0?'heating':'cooling']+=Math.abs(delta);room.heat=next;
    fillRoom(room,120);const supplied=room.heat-next;site.thermal[supplied>=0?'gasLoaded':'gasVented']+=Math.abs(supplied);
  }
  refreshAtmosphere(site);refreshPower(s,site);refreshPower(s,s.sites.surface);
  Object.assign(c,{site:'wreck',x:8,y:9,z:0});s.outposts.wreck={established:true,residents:[c.id]};syncResources(s);
  return {s,site,c};
}

test('personal assignment is site-qualified, unique per person and independent of residence',()=>{
  const {s,site,c}=fixture(), other=s.crew[1];
  // Same coordinates are different beds on different maps.
  at(site,9,7).building='bunk';
  const before=totalResources(s), residence=structuredClone(s.outposts), mission=structuredClone(s.mission), bodies=s.crew.map(v=>[v.site,v.x,v.y,v.z]);
  assign(s,c,'wreck',9,7);assign(s,other,'surface',9,7);
  assert.equal(bunkOwner(s,'wreck',9,7),c);assert.equal(bunkOwner(s,'surface',9,7),other);
  assert.deepEqual(assignedBunk(c),{site:'wreck',x:9,y:7,z:0});assert.equal(ownsBunk(c,'surface',9,7),false);
  assign(s,c,'surface',10,7);assert.equal(bunkOwner(s,'wreck',9,7),undefined);assert.equal(Object.hasOwn(c.housing,'bunkSite'),false);
  assert.deepEqual(s.outposts,residence);assert.deepEqual(s.mission,mission);assert.deepEqual(s.crew.map(v=>[v.site,v.x,v.y,v.z]),bodies);assert.deepEqual(totalResources(s),before);
});

test('reassignment and communal release clear remote sleep claims without moving bodies or cargo',()=>{
  const {s,c}=fixture(), other=s.crew[1];assign(s,c);c.intent={type:'rest',target:{x:10,y:8,z:0}};
  const position=[c.site,c.x,c.y,c.z], supplies=totalResources(s);assign(s,other);
  assert.equal(c.housing.bunk,null);assert.equal(Object.hasOwn(c.housing,'bunkSite'),false);assert.equal(c.intent.target,null);
  assert.equal(bunkOwner(s,'wreck',10,8),other);assert.deepEqual([c.site,c.x,c.y,c.z],position);assert.deepEqual(totalResources(s),supplies);
  assign(s,null);assert.equal(other.housing.bunk,null);assert.equal(Object.hasOwn(other.housing,'bunkSite'),false);check(s);
});

test('native remote sleep prefers its own farther bunk, remembers it and survives exact continuation',()=>{
  const {s,site,c}=fixture();assign(s,c);c.energy=10;
  assert.equal(setRoomDesignation(s,'wreck',8,9,'quarters').ok,true);
  const copy=check(s), initial=c.energy;
  step(s);step(copy);assert.deepEqual(c.intent.target,{x:10,y:8,z:0});
  // Fixed 24-tick bound; no supply or body changes once the run starts.
  for(let i=1;i<24;i++){step(s);step(copy);}
  assert.equal(hash(s),hash(copy));assert.equal(c.site,'wreck');assert.deepEqual([c.x,c.y,c.z],[10,8,0]);assert.ok(c.energy>initial);
  assert.ok(c.memories.some(m=>m.kind==='personal-bunk'&&m.mood===8));assert.equal(roomStatus(s,site,roomAt(site,10,8)).residents,1);check(s);
});

test('reserved remote bunk remains private while its owner is away',()=>{
  const {s,c}=fixture(), owner=s.crew[1];assign(s,owner,'wreck',9,8);c.energy=10;
  assert.match(housingObstruction(s,owner,pathTo),/reserved while away/);step(s);
  assert.deepEqual(c.intent.target,{x:10,y:8,z:0});assert.equal(owner.site,'surface');assert.equal(bunkOwner(s,'wreck',9,8),owner);check(s);
});

test('broken or unsafe assigned remote bunks retain ownership and use ordinary fallback',()=>{
  const {s,site,c}=fixture();assign(s,c);at(site,10,8).hp=0;c.energy=10;
  assert.match(housingObstruction(s,c,pathTo),/repair/);step(s);assert.deepEqual(c.intent.target,{x:9,y:8,z:0});
  assert.ok(c.memories.some(m=>m.kind==='housing-displaced'));assert.equal(c.housing.bunkSite,'wreck');
  at(site,10,8).hp=100;fillRoom(roomAt(site,10,8),0);assert.match(housingObstruction(s,c,pathTo),/safe air/);reconcileHousing(s);assert.ok(c.housing.bunk);
});

test('bunk removal and death clear only the matching site owner and emit named changes',()=>{
  const {s,site,c}=fixture(), other=s.crew[1];assign(s,c);assign(s,other,'surface',10,7);startRecording(s);
  at(site,10,8).building=null;reconcileHousing(s);assert.equal(c.housing.bunk,null);assert.ok(other.housing.bunk);
  assign(s,c,'wreck',9,8);c.health=0;reconcileHousing(s);assert.equal(c.housing.bunk,null);assert.equal(Object.hasOwn(c.housing,'bunkSite'),false);
  assert.deepEqual(rows(s).filter(r=>r.event?.id==='housing.assignment.changed').map(r=>r.event.reason),['removed','assigned','death']);
});

test('remote upper-floor ownership and room counts do not collide with the same ground cell',()=>{
  const {s,site,c}=fixture(), other=s.crew[1];
  const blank=site.tiles.find(t=>!t.building&&!t.cable&&!t.pipe&&t.terrain==='void');assert.ok(blank);
  const upper=site.tiles.map(t=>({...structuredClone(blank),x:t.x,y:t.y,z:1,terrain:'void',building:null}));
  site.levels.push({z:1,name:'Test deck'});site.tiles.push(...upper);
  for(let y=7;y<=12;y++)for(let x=7;x<=12;x++)Object.assign(tileAt(site,{x,y,z:1}),{terrain:'floor',building:x===7||x===12||y===7||y===12?'wall':null,hp:100});
  tileAt(site,{x:10,y:8,z:1}).building='bunk';updateRooms(site);initializeThermal(s);refreshAtmosphere(site);refreshPower(s,site);
  assign(s,c);assign(s,other,'wreck',10,8,1);
  assert.equal(bunkOwner(s,'wreck',10,8,0),c);assert.equal(bunkOwner(s,'wreck',10,8,1),other);
  assert.equal(roomStatus(s,site,roomAt(site,10,8,0)).residents,1);assert.equal(roomStatus(s,site,roomAt(site,10,8,1)).residents,1);check(s);
});

test('generated planetary sites accept housing without forcing relocation or settlement',()=>{
  const s=createGame(), site=Object.values(s.sites).find(v=>v.id.startsWith('outcrop-')), c=s.crew[0];
  const t=site.tiles.find(v=>!v.building&&!v.drop&&v.terrain==='ground');assert.ok(t);Object.assign(t,{terrain:'floor',building:'bunk',hp:100});
  const before=structuredClone(s.outposts);assign(s,c,site.id,t.x,t.y,t.z);assert.equal(c.site,'surface');assert.equal(c.housing.bunkSite,site.id);assert.deepEqual(s.outposts,before);validateHousing(s);
});

test('remote assignments reject bad sites, coordinates and people atomically',()=>{
  const {s,c}=fixture();assign(s,c);
  for(const args of [{site:'missing',x:10,y:8,z:0,crew:c.id},{site:'wreck',x:10,y:8,z:99,crew:c.id},{site:'wreck',x:10,y:8,z:0,crew:'missing'},{site:'wreck',x:8,y:9,z:0,crew:c.id}]) {
    const before=hash(s);assert.equal(executeAction(s,'housing.assign',args).ok,false);assert.equal(hash(s),before);
  }
});

test('current saves enforce named site, actual bunk, exact position and exclusive remote sleep claims',()=>{
  const {s,c}=fixture();assign(s,c);check(s);
  const changes=[v=>v.crew[0].housing.bunkSite='missing',v=>v.crew[0].housing.bunkSite='surface',v=>v.crew[0].housing.bunkSite=null,v=>v.crew[0].housing.bunk=null,v=>v.crew[0].housing.bunk.z=99,v=>v.crew[0].housing.bunk.site='wreck',v=>v.crew[0].housing.bunk.x=8,v=>v.crew[1].housing=structuredClone(v.crew[0].housing),v=>{Object.assign(v.crew[1],{site:'wreck',x:8,y:9,z:0,intent:{type:'rest',target:{x:10,y:8,z:0}}});v.outposts.wreck.residents.push(v.crew[1].id);},v=>v.flags.bunkSite='wreck',v=>v.crew[0].housing.bunk_site='wreck'];
  for(const change of changes){const bad=JSON.parse(serialize(s));change(bad);assert.throws(()=>deserialize(JSON.stringify(bad)));}
});

test('genuine schema116 home assignment and next tick migrate without changing behavior',()=>{
  const provenance=JSON.parse(readFileSync(new URL('./fixtures/remote-housing-schema116-provenance.json',import.meta.url)));
  const raw=gunzipSync(readFileSync(new URL('./fixtures/remote-housing-schema116.json.gz',import.meta.url))).toString();
  const next=gunzipSync(readFileSync(new URL('./fixtures/remote-housing-schema116-next.json.gz',import.meta.url))).toString();
  assert.equal(hash(raw),provenance.sha256);assert.equal(hash(next),provenance.nextSha256);assert.equal(JSON.parse(raw).version,116);
  const actual=deserialize(raw), expected=JSON.parse(raw);expected.version=VERSION;assert.equal(hash(actual),hash(expected));
  step(actual);const continuation=JSON.parse(next);continuation.version=VERSION;assert.equal(hash(actual),hash(continuation));check(actual);
});

test('older saves reject injected remote housing meaning and aliases before migration',()=>{
  const raw=gunzipSync(readFileSync(new URL('./fixtures/remote-housing-schema116.json.gz',import.meta.url))).toString();
  for(const change of [v=>v.crew[0].housing.bunkSite='wreck',v=>v.crew[0].housing.Bunk_Site='wreck',v=>v.flags.bunkSite='wreck']) {
    const old=JSON.parse(raw);change(old);const text=JSON.stringify(old);assert.throws(()=>deserialize(text),/bunk site/);assert.equal(JSON.stringify(old),text);
  }
  const s=JSON.parse(raw);let invoked=false;Object.defineProperty(s.crew[0].housing,'bunkSite',{enumerable:true,get(){invoked=true;return 'wreck';}});
  assert.throws(()=>gateOriginalHousing(s,116),/bunk site/);assert.equal(invoked,false);
});

test('player and agent housing actions, detached observations and event replay agree',()=>{
  const {s:player,c}=fixture(), agent=deserialize(serialize(player)), silent=deserialize(serialize(player));startRecording(player);
  assert.equal(controlBindings(()=>player).setBunkOwner(player,'wreck',10,8,c.id,0).ok,true);
  assert.equal(createAgentInterface(()=>agent).act('housing.assign',{site:'wreck',x:10,y:8,z:0,crew:c.id}).ok,true);assign(silent,silent.crew[0]);
  assert.equal(hash(player),hash(agent));assert.equal(hash(player),hash(silent));
  const before=hash(player), observation=observe(player), entity=observation.entities[c.id];
  assert.deepEqual(entity.derived.assignedBunk,{site:'wreck',x:10,y:8,z:0});assert.equal(entity.derived.housingObstruction,null);assert.ok(entity.derived.homeComfort.usable);
  entity.housing.bunkSite='surface';entity.derived.assignedBunk.x=0;assert.equal(hash(player),before);
  assign(player,player.crew[1]);assign(player,null);
  const records=rows(player), events=records.filter(r=>r.event?.id==='housing.assignment.changed').map(r=>r.event);
  assert.deepEqual(events.map(e=>e.reason),['assigned','reassigned','assigned','communal']);assert.equal(events[0].bunk,'tile:wreck:10:8');assert.equal(events[1].previous.site,'wreck');
  const replay=deserialize(JSON.stringify(records[0].initialState));for(const row of records)if(row.kind==='action.requested')assert.equal(executeAction(replay,row.action.id,row.action.args).ok,true);
  assert.equal(hash(replay),hash(player));check(player);
});
