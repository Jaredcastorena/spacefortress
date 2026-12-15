import test from 'node:test';
import { VERSION } from '../src/data.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { habitat, inspect, codes } from './helpers/habitat-readiness.js';
import { createGame, serialize, deserialize, at } from '../src/simulation.js';
import { outpostReadiness, OUTPOST_RESERVES } from '../src/outpost-readiness.js';
import { setBunkOwner } from '../src/housing.js';
import { setDepotHold, setPileHold } from '../src/storage.js';
import { packagedWater } from '../src/packaged-water.js';
import { initializePlumbingTile } from '../src/plumbing.js';
import { waterHeatAt, MELTING_KELVIN, WATER_LATENT_HEAT } from '../src/water-thermal.js';
import { totalResources, syncResources } from '../src/inventory.js';
import { updateRooms } from '../src/atmosphere.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';

const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const waterBlock = f => inspect(f).blockers.find(b=>b.code==='water_reserve_low');
const owner = (f, bed, c) => {const r=setBunkOwner(f.s,f.site.id,bed.x,bed.y,c?.id??null,bed.z);assert.equal(r.ok,true,r.message);};
const water = (f, amount, kelvin=293.15) => {delete f.depot.stock.water;delete f.depot.stock._waterHeat;Object.assign(f.depot.stock,packagedWater(amount,waterHeatAt(amount,kelvin)));};
const freeze = value => {if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);Object.values(value).forEach(freeze);}return value;};

test('commissioning requires one real unit of drinkable water per proposed resident',()=>{
  const f=habitat();water(f,0);const before=hash(f.s), r=inspect(f);
  assert.equal(OUTPOST_RESERVES.waterPerResident,1);assert.equal(r.provisions.required.water,2);assert.equal(r.ready,false);
  assert.deepEqual(waterBlock(f),{code:'water_reserve_low',message:'Reachable local drinkable water reserve is below the commissioning minimum.',resource:'water',available:0,required:2});
  assert.equal(hash(f.s),before);water(f,1.75);assert.equal(waterBlock(f).available,1.75);water(f,2);assert.equal(inspect(f).ready,true);
});

test('commissioning uses the same liquid and temperature limits as actual drinking',()=>{
  const f=habitat();
  for(const [kelvin,usable] of [[263.15,false],[273.15,true],[293.15,true],[318.15,true],[318.16,false]]) {
    water(f,2,kelvin);assert.equal(inspect(f).provisions.available.water,usable?2:0,`kelvin ${kelvin}`);
    assert.equal(!!waterBlock(f),!usable);
  }
  f.depot.stock={...f.depot.stock,...packagedWater(2,2*(MELTING_KELVIN-WATER_LATENT_HEAT/2))};
  assert.equal(inspect(f).provisions.available.water,0,'mixed-phase water is not drinkable');
});

test('public depots, dock imports and loose packets contribute their finite usable shares',()=>{
  const f=habitat();water(f,1);f.dock.imports=packagedWater(.5);f.beds[0].drop=packagedWater(.5);
  const r=inspect(f);assert.equal(r.ready,true);assert.equal(r.provisions.available.water,2);
  assert.deepEqual(r.provisions.sources.filter(s=>s.items.water).map(s=>[s.slot,s.items.water]).sort(),[['drop',.5],['imports',.5],['stock',1]]);
  f.beds[0].drop=packagedWater(.5,waterHeatAt(.5,350));assert.equal(waterBlock(f).available,1.5);
});

test('machine output, reserved batches, tanks, crew cargo and distant stores cannot fund drinking reserves',()=>{
  const f=habitat();water(f,0);
  const processor=f.device(9,8,'iceProcessor');processor.machine.output=packagedWater(8);
  const atmosphere=f.device(9,9,'atmosphere');atmosphere.machine.input=packagedWater(7);atmosphere.machine.batch=packagedWater(6);
  const tank=f.device(9,11,'waterReservoir');initializePlumbingTile(tank);tank.waterStore.water=12;tank.waterStore.heat=waterHeatAt(12,293.15);
  f.crew[0].carry=packagedWater(5);at(f.s.sites.surface,8,10).stock.water=100;
  f.s.shuttle.supplies={...f.s.shuttle.supplies,...packagedWater(4)};f.s.shuttle.freight=packagedWater(3);
  assert.equal(inspect(f).provisions.available.water,0);assert.equal(waterBlock(f).required,2);
  assert.ok(!inspect(f).provisions.sources.some(s=>s.slot.startsWith('machine')&&s.items.water));
});

test('withdrawal holds and already promised pickups protect the same water counted by readiness',()=>{
  const f=habitat();water(f,4);
  assert.equal(setDepotHold(f.s,f.site.id,f.depot.x,f.depot.y,'water',true,0).ok,true);assert.equal(waterBlock(f).available,0);
  assert.equal(setDepotHold(f.s,f.site.id,f.depot.x,f.depot.y,'water',false,0).ok,true);
  // Isolated live-pickup claim boundary; its water is still physically in stock.
  f.crew[1].intent={type:'haul',source:'stock',target:{x:f.depot.x,y:f.depot.y,z:0},items:{water:3},destination:{kind:'input',target:{x:9,y:8,z:0}}};
  assert.equal(waterBlock(f).available,1);assert.equal(f.depot.stock.water,4);
  f.crew[1].intent=null;water(f,0);f.beds[0].drop=packagedWater(2);
  assert.equal(setPileHold(f.s,f.site.id,f.beds[0].x,f.beds[0].y,'water',true,0).ok,true);assert.equal(waterBlock(f).available,0);
  assert.equal(setPileHold(f.s,f.site.id,f.beds[0].x,f.beds[0].y,'water',false,0).ok,true);assert.equal(inspect(f).provisions.available.water,2);
});

test('inaccessible water is excluded even when its packet is otherwise drinkable',()=>{
  const f=habitat();water(f,0);const stranded=at(f.site,0,0);stranded.drop=packagedWater(20);stranded.building='wall';updateRooms(f.site);
  assert.equal(inspect(f).provisions.available.water,0);assert.equal(waterBlock(f).available,0);
});

test('bunks reserved for outsiders remain installed but cannot qualify a different resident roster',()=>{
  const f=habitat();for(let i=0;i<2;i++)owner(f,f.beds[i],f.s.crew[i+2]);const before=hash(f.s), r=inspect(f);
  assert.equal(r.bunks.installed,2);assert.equal(r.bunks.available,0);assert.equal(r.bunks.assignments.length,0);assert.equal(r.ready,false);
  assert.equal(r.blockers.filter(b=>b.code==='bunk_unavailable').length,2);assert.equal(hash(f.s),before);
  for(const bed of f.beds)owner(f,bed,null);assert.equal(inspect(f).ready,true);
});

test('distinct-bed matching can move a provisional communal match to its personal bunk',()=>{
  const f=habitat();owner(f,f.beds[1],f.crew[0]);const r=inspect(f);
  assert.equal(r.ready,true);assert.equal(r.bunks.available,2);assert.equal(new Set(r.bunks.assignments.map(a=>a.bunk)).size,2);
  assert.equal(r.bunks.assignments.find(a=>a.crew===f.crew[0].id).bunk,`tile:${f.site.id}:${f.beds[1].x}:${f.beds[1].y}`);
  assert.equal(r.bunks.assignments.find(a=>a.crew===f.crew[1].id).bunk,`tile:${f.site.id}:${f.beds[0].x}:${f.beds[0].y}`);
});

test('assignments at equal coordinates on another site or floor do not reserve these beds',()=>{
  const f=habitat(), outsider=f.s.crew[2];
  assert.equal(setBunkOwner(f.s,'surface',9,7,outsider.id,0).ok,true);assert.equal(inspect(f).ready,true);
  // Prepared upper deck for a pure ownership query, not a constructed journey.
  const upper=f.site.tiles.map(t=>{
    const n={...structuredClone(t),z:1};
    // Keep the lower outdoor solar panels exposed; only duplicate the habitat.
    if(t.x<6||t.x>10||t.y<6||t.y>10){n.terrain='void';n.building=null;n.cable=null;delete n.machine;delete n.stock;delete n.storage;delete n.imports;}
    return n;
  });f.site.levels.push({z:1,name:'Test deck'});f.site.tiles.push(...upper);updateRooms(f.site);
  assert.equal(setBunkOwner(f.s,f.site.id,9,7,outsider.id,1).ok,true);
  const r=inspect(f);assert.equal(r.bunks.installed,2);assert.equal(r.bunks.available,2);assert.equal(r.ready,true);
});

function visiting(f) {
  // Prepared working-arrival boundary; no claim of a paid launch is made here.
  f.s.mission={site:f.site.id,phase:'working',remaining:0,fit:'standard',capacity:18,legacyCapacity:false,crew:[...f.ids],returnCrew:[...f.ids],cargo:{},collector:false,heat:0,returnFuel:1,kitReserved:false};
}
test('resident assignment rejects water and private-bunk shortages atomically through shared controls',()=>{
  const f=habitat();visiting(f);water(f,0);const before=hash(f.s), request={site:f.site.id,crewIds:[f.ids[0]]};startRecording(f.s);
  let result=executeAction(f.s,'outpost.residents',request);assert.equal(result.ok,false);assert.equal(result.reason,'water_reserve_low');assert.equal(hash(f.s),before);
  water(f,1);for(const bed of f.beds)owner(f,bed,f.s.crew[f.beds.indexOf(bed)+2]);const privateBefore=hash(f.s);
  result=executeAction(f.s,'outpost.residents',request);assert.equal(result.ok,false);assert.equal(result.reason,'bunk_unavailable');assert.equal(hash(f.s),privateBefore);
  owner(f,f.beds[0],null);const supplies=totalResources(f.s), bodies=f.s.crew.map(c=>[c.site,c.x,c.y,c.z]);
  const agent=structuredClone(f.s);assert.equal(controlBindings(()=>f.s).setOutpostResidents(f.s,f.site.id,request.crewIds).ok,true);
  assert.equal(createAgentInterface(()=>agent).act('outpost.residents',request).ok,true);assert.equal(hash(agent),hash(f.s));
  assert.deepEqual(f.s.outposts[f.site.id].residents,request.crewIds);assert.deepEqual(f.s.mission.returnCrew,[f.ids[1]]);assert.deepEqual(totalResources(f.s),supplies);assert.deepEqual(f.s.crew.map(c=>[c.site,c.x,c.y,c.z]),bodies);
  const rows=exportRecording(f.s).trim().split('\n').map(JSON.parse);assert.ok(rows.some(r=>r.kind==='action.result'&&r.result?.reason==='water_reserve_low'));
});

test('existing residents and current saves retain their state even when present-day reserves are low',()=>{
  const s=createGame(),c=s.crew[0];Object.assign(c,{site:'wreck',x:4,y:10,z:0});s.outposts.wreck={established:true,residents:[c.id]};syncResources(s);
  const before=serialize(s), copy=deserialize(before);assert.equal(serialize(copy),before);assert.equal(copy.version,VERSION);
  assert.ok(codes(outpostReadiness(copy,'wreck',[c.id])).includes('water_reserve_low'));assert.deepEqual(copy.outposts.wreck.residents,[c.id]);
});

test('frozen inspection and observations expose water and bunk conditions without changing the colony',()=>{
  const f=habitat();f.s.outposts[f.site.id]={established:true,residents:[...f.ids]};water(f,1);owner(f,f.beds[0],f.s.crew[2]);
  const before=hash(f.s);freeze(f.s);const r=inspect(f);assert.equal(hash(f.s),before);r.provisions.required.water=99;r.bunks.available=99;
  const observation=observe(f.s), reading=observation.entities[`site:${f.site.id}`].derived.habitat;
  assert.equal(observation.schemaVersion,TELEMETRY_VERSION);assert.equal(reading.provisions.required.water,2);assert.equal(reading.provisions.available.water,1);assert.equal(reading.bunks.installed,2);assert.equal(reading.bunks.available,1);
  reading.blockers.length=0;assert.equal(hash(f.s),before);assert.ok(inspect(f).blockers.length>0);
});
