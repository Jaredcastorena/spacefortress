import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, order } from '../src/simulation.js';
import { createCrewArea, paintCrewArea, assignCrewAreas, setCrewShelter } from '../src/crew-areas.js';
import { actCrewShelter, shelterStatus, syncCrewShelterLocation, deferCrewShelter } from '../src/crew-shelter.js';
import { roomAt, breathable } from '../src/atmosphere.js';
import { thermalSafe } from '../src/thermal.js';
import { roomHeatCapacity } from '../src/gas-thermal.js';
import { positionOf, tileAt, sameCell, horizontalNeighbors } from '../src/spatial.js';
import { passablePosition, crewPathToPosition } from '../src/navigation.js';
import { totalResources } from '../src/inventory.js';
import { releaseCarcass, registerAnimalDeath } from '../src/animal-carcasses.js';
import { releaseTransport } from '../src/animal-transport.js';
import { craftKeepsake } from '../src/possessions.js';
import { clearToolPickup } from '../src/tools.js';
import { openMeal } from '../src/meals.js';
import { startRecording, exportRecording, tileEntityId } from '../src/telemetry.js';
import { floorFixture, stairToHabitat } from './helpers/airlock-floor-fixture.js';
import { STAGING } from './helpers/airlock-fixture.js';

// Synthetic boundary fixtures: finite cargo and native movement, not paid
// construction, ordinary colony operation or continued habitat endurance.
function fixture() {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface, c = s.crew[0];
  for (const crew of s.crew) { crew.life.policy = 'work'; crew.hunger = crew.energy = crew.oxygen = 100; }
  const safe = site.tiles.filter(t => passablePosition(site, t) && breathable(roomAt(site,t.x,t.y,t.z)) && thermalSafe(roomAt(site,t.x,t.y,t.z)));
  assert.ok(safe.length > 4); Object.assign(c, positionOf(safe[0]));
  return { s, site, c, safe };
}
function tickFixture() {
  const f=fixture();for(const c of f.s.crew)for(const labor of Object.keys(c.labors))c.labors[labor]=false;
  for(const site of Object.values(f.s.sites)){site.fireSafety.automatic=false;for(const t of site.tiles)if(t.machine)t.machine.enabled=false;}
  return f;
}
function call(f, cells = [positionOf(f.c)], siteId = f.site.id) {
  const made = createCrewArea(f.s, siteId, 'Test shelter'); assert.equal(made.ok,true);
  assert.equal(paintCrewArea(f.s,made.areaId,cells,true).ok,true);
  assert.equal(assignCrewAreas(f.s,f.c,null,made.areaId).ok,true);
  assert.equal(setCrewShelter(f.s,[f.c.id],true).ok,true);
  return made.areaId;
}
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(r => r.event).map(r => r.event);
function release(s,c,reason) {
  clearToolPickup(s,c,reason);
  const j=s.jobs.find(j=>j.id===c.job);
  if(j){releaseCarcass(s,j,c,reason);releaseTransport(s,j);j.worker=null;} c.job=null;
}
const act = f => actCrewShelter(f.s,f.c,f.site,release);
const vital = c => ({health:c.health,oxygen:c.oxygen,hunger:c.hunger,energy:c.energy,thermalStress:c.thermalStress,medical:structuredClone(c.medical)});

test('absent and assigned inactive shelter previews are detached and mutation free',()=>{
  const f=fixture(),before=JSON.stringify(f.s);
  assert.deepEqual(shelterStatus(f.s,f.c),{active:false,area:null,phase:'inactive',reason:null,safeCells:0,atSafeCell:false,routeAvailable:false});
  assert.equal(act(f),false);assert.equal(JSON.stringify(f.s),before);
  call(f);setCrewShelter(f.s,[f.c.id],false);const configured=JSON.stringify(f.s),view=shelterStatus(f.s,f.c.id);
  assert.equal(view.active,false);assert.equal(view.area.cellCount,1);view.area.name='Detached';
  assert.equal(JSON.stringify(f.s),configured);
});

test('holding reports physical arrival once without granting needs, inventory or RNG changes',()=>{
  const f=fixture();call(f);const before=vital(f.c),inventory=totalResources(f.s),rng=f.s.rng;
  startRecording(f.s);assert.equal(act(f),true);assert.equal(act(f),true);
  assert.equal(f.c.areaPolicy.phase,'holding');assert.deepEqual(vital(f.c),before);
  assert.deepEqual(totalResources(f.s),inventory);assert.equal(f.s.rng,rng);assert.equal(f.c.intent,null);
  assert.deepEqual(shelterStatus(f.s,f.c),{active:true,area:{id:f.c.areaPolicy.shelterArea,name:'Test shelter',site:'surface',cellCount:1},phase:'holding',reason:null,safeCells:1,atSafeCell:true,routeAvailable:true});
  assert.equal(events(f.s).filter(e=>e.id==='crew.shelter.state_changed').length,1);
});

for(const unsafe of ['empty','rock','wall','fire','vacuum','hot','cold','smoke']) test(`shelter rejects ${unsafe} destination without arrival`,()=>{
  const f=fixture(),p=positionOf(f.c),t=tileAt(f.site,p),r=roomAt(f.site,p.x,p.y,p.z);call(f,unsafe==='empty'?[]:[p]);
  if(unsafe==='rock')t.terrain='rock';if(unsafe==='wall')t.building='wall';
  if(unsafe==='fire')t.fire={id:'fire-test',intensity:1};
  if(unsafe==='vacuum')r.gas={oxygen:0,inert:0,co2:0,vapor:0};
  if(unsafe==='hot'||unsafe==='cold')r.heat=roomHeatCapacity(r)*(273.15+(unsafe==='hot'?40:0));
  if(unsafe==='smoke')r.smoke=r.volume*10;
  const state=JSON.stringify(f.s),view=shelterStatus(f.s,f.c);assert.equal(JSON.stringify(f.s),state);
  assert.equal(view.safeCells,0);assert.equal(view.atSafeCell,false);assert.equal(view.routeAvailable,false);
  assert.equal(act(f),true);assert.equal(f.c.areaPolicy.phase,'blocked');assert.equal(f.c.areaPolicy.reason,'no_safe_cells');assert.deepEqual(positionOf(f.c),p);
});

test('safe but unreachable target stays pending and a restored route advances only one native hex',()=>{
  const f=fixture(),target=f.safe.find(t=>crewPathToPosition(f.s,f.site,f.c,[positionOf(t)])?.length>=3);assert.ok(target);
  const p=positionOf(target),origin=positionOf(f.c);call(f,[p]);
  const ring=horizontalNeighbors(p).map(p=>tileAt(f.site,p)).filter(Boolean),old=ring.map(t=>t.terrain);ring.forEach(t=>t.terrain='rock');
  assert.equal(shelterStatus(f.s,f.c).safeCells,1);assert.equal(shelterStatus(f.s,f.c).routeAvailable,false);
  act(f);assert.equal(f.c.areaPolicy.reason,'no_route');assert.deepEqual(positionOf(f.c),origin);
  ring.forEach((t,i)=>t.terrain=old[i]);const route=crewPathToPosition(f.s,f.site,f.c,[p]);assert.ok(route.length>=3);
  act(f);assert.deepEqual(positionOf(f.c),route[0]);assert.equal(f.c.areaPolicy.phase,'moving');assert.equal(sameCell(f.c,p),false);
});

test('same horizontal coordinates require a declared stair and label the actual floor traversal',()=>{
  const f=floorFixture(),c=f.crew;f.c=c;const goal={x:STAGING.inner[0],y:STAGING.inner[1],z:0};call(f,[goal]);
  assert.equal(shelterStatus(f.s,c).atSafeCell,false);assert.equal(shelterStatus(f.s,c).routeAvailable,false);
  act(f);assert.equal(c.areaPolicy.reason,'no_route');assert.equal(c.z,1);
  const link=stairToHabitat(f);startRecording(f.s);act(f);
  assert.deepEqual(positionOf(c),goal);assert.equal(c.areaPolicy.phase,'holding');
  assert.ok(events(f.s).some(e=>e.id==='vertical.traversed'&&e.connection===link.id&&e.from.endsWith(':1')&&e.to===tileEntityId('surface',goal.x,goal.y,0)));
});

test('shelter uses an actual airlock request and never replaces an active traversal',()=>{
  const f=floorFixture(),c=f.crew;f.c=c;Object.assign(c,{x:STAGING.outer[0],y:STAGING.outer[1],z:1});
  const goal={x:STAGING.inner[0],y:STAGING.inner[1],z:1};call(f,[goal]);
  assert.equal(shelterStatus(f.s,c).routeAvailable,true);assert.equal(act(f),true);
  assert.ok(c.airlockTraversal);assert.equal(c.areaPolicy.phase,'moving');assert.equal(sameCell(c,goal),false);
  const claim=structuredClone(c.airlockTraversal),p=positionOf(c);assert.equal(act(f),false);
  assert.equal(c.areaPolicy.reason,'airlock');assert.deepEqual(c.airlockTraversal,claim);assert.deepEqual(positionOf(c),p);
});

for(const z of [0,1]) for(const reservation of [true,false]) test(`${reservation?'reserved job':'ordinary'} cargo set-down on floor ${z} preserves finite lots, heat and item identities`,()=>{
  const f=z?floorFixture():fixture();if(z)f.c=f.crew;call(f);const item=craftKeepsake(f.s,f.c)._items[0],cargo={food:1,_food:[{amount:1,age:19,kind:'ration'}],water:2,_waterHeat:620,air:3,_airHeat:42,ice:1,_iceHeat:180,keepsakes:1,_items:[item]};
  f.c.carry=structuredClone(cargo);const p=positionOf(f.c),t=tileAt(f.site,p);t.drop=null;
  const j={id:`job-${f.s.nextId++}`,site:'surface',...p,kind:'build',worker:f.c.id,sources:[],materials:{alloy:1},remaining:7,work:10};
  if(reservation){f.s.jobs.push(j);f.c.job=j.id;f.c.delivery={kind:'job',job:j.id,target:p};}else f.c.delivery={kind:'stock',target:p};
  const before=totalResources(f.s);startRecording(f.s);act(f);
  assert.equal(f.c.carry,null);assert.equal(f.c.delivery,null);assert.deepEqual(totalResources(f.s),before);
  const to=reservation?{entity:j.id,slot:'sources.0'}:{entity:tileEntityId('surface',p.x,p.y,p.z),slot:'drop'};
  if(reservation){assert.equal(j.worker,null);assert.equal(f.c.job,null);assert.equal(j.remaining,7);assert.deepEqual(j.materials,{alloy:1});assert.deepEqual(j.sources,[{...p,kind:'drop',items:cargo}]);assert.equal(t.drop,null);}else assert.deepEqual(t.drop,cargo);
  const rows=events(f.s),down=rows.find(e=>e.id==='crew.shelter.cargo_set_down');assert.deepEqual(down.cargo,cargo);assert.deepEqual(down.to,to);
  const transfer=rows.find(e=>e.id==='inventory.transferred');assert.deepEqual(transfer.to,to);assert.equal(transfer.waterHeat,620);assert.equal(transfer.airHeat,42);assert.equal(transfer.iceHeat,180);
  assert.equal(rows.filter(e=>e.id==='item.moved'&&e.entity===item.id).length,1);
});

for(const type of ['haul','salvage','equipTool','leisure']) test(`uncollected ${type} claim releases without moving inventory`,()=>{
  const f=fixture();call(f);const p=positionOf(f.c);
  const intents={haul:{type,target:p,source:'stock',items:{alloy:1},destination:{kind:'stock',target:p}},salvage:{type,target:p},equipTool:{type,target:p,source:'drop',item:'item-tool'},leisure:{type,target:null,started:0,rested:0,keepsake:{id:'item-personal',target:p,source:'drop'}}};
  f.c.intent=intents[type];const before=totalResources(f.s);startRecording(f.s);act(f);
  assert.equal(f.c.intent,null);assert.deepEqual(totalResources(f.s),before);
  assert.ok(events(f.s).some(e=>e.id===({haul:'crew.area.pickup_released',salvage:'crew.area.pickup_released',equipTool:'tool.pickup.cancelled',leisure:'item.pickup.cancelled'})[type]));
});

for(const kind of ['treat','feed','hygiene','extinguish']) test(`existing ${kind} service job retains its crew and cargo`,()=>{
  const f=fixture();call(f);const j={id:'service-test',kind,worker:f.c.id};f.s.jobs.push(j);f.c.job=j.id;f.c.carry={water:1,_waterHeat:293.15};f.c.delivery={kind:'job',job:j.id};
  const carry=structuredClone(f.c.carry),delivery=structuredClone(f.c.delivery);
  assert.equal(actCrewShelter(f.s,f.c,f.site,()=>assert.fail('service release')),false);
  assert.equal(f.c.areaPolicy.reason,'service_job');assert.equal(f.c.job,j.id);assert.equal(j.worker,f.c.id);assert.deepEqual(f.c.carry,carry);assert.deepEqual(f.c.delivery,delivery);
});

for(const type of ['meal','rest','air','temperature','sanitation','medical']) test(`${type} ownership defers shelter without discarding personal state`,()=>{
  const f=fixture();call(f);f.c.intent={type,target:null,...(type==='meal'?{servings:4,openedFood:{food:.5,_food:[{amount:.5,age:22}]}}:{})};
  const intent=structuredClone(f.c.intent),medical=structuredClone(f.c.medical);assert.equal(act(f),false);
  assert.equal(f.c.areaPolicy.reason,type==='sanitation'?'hygiene':type==='medical'?'medical':'recovery');assert.deepEqual(f.c.intent,intent);assert.deepEqual(f.c.medical,medical);
});

test('rescue ownership and location deferral outrank other reasons and never claim arrival',()=>{
  const f=fixture();call(f);f.c.rescue={patient:f.s.crew[1].id,carrying:true};const rescue=structuredClone(f.c.rescue);
  assert.equal(act(f),false);assert.equal(f.c.areaPolicy.reason,'rescue');assert.deepEqual(f.c.rescue,rescue);f.c.rescue=null;
  for(const [site,health,reason] of [['wreck',100,'away'],['transit',100,'transit'],['transit',0,'dead']]){
    Object.assign(f.c,{site,health});syncCrewShelterLocation(f.s,f.c);deferCrewShelter(f.s,f.c,'boarding');
    assert.equal(f.c.areaPolicy.reason,reason);const view=shelterStatus(f.s,f.c);assert.equal(view.active,true);assert.equal(view.safeCells,0);assert.equal(view.atSafeCell,false);
  }
  Object.assign(f.c,{site:'surface',health:100});syncCrewShelterLocation(f.s,f.c);assert.equal(f.c.areaPolicy.reason,'dead');act(f);assert.equal(f.c.areaPolicy.phase,'holding');
});

for(const condition of ['immobile','carried']) test(`direct shelter execution respects ${condition} dependent care custody`,()=>{
  const f=fixture(),target=f.safe.find(t=>!sameCell(t,f.c));call(f,[positionOf(target)]);
  if(condition==='immobile'){f.c.medical.injury=60;f.c.health=40;}else f.s.crew[1].rescue={patient:f.c.id,carrying:true};
  const p=positionOf(f.c),before=vital(f.c);assert.equal(act(f),false);assert.equal(f.c.areaPolicy.reason,'care');assert.deepEqual(positionOf(f.c),p);assert.deepEqual(vital(f.c),before);
});

test('native release sets down a carried carcass without deleting its job or body reservation',()=>{
  const f=fixture(),a=f.s.creatures.find(a=>a.species==='bristleback');assert.ok(a);call(f);registerAnimalDeath(f.s,a,'unknown');
  const j={id:`job-${f.s.nextId++}`,site:f.c.site,...positionOf(f.c),kind:'animalButcher',animal:a.id,phase:'carry',worker:f.c.id,work:20,remaining:20};
  f.s.jobs.push(j);f.c.job=j.id;a.death.owner={kind:'crew',crew:f.c.id};a.death.reservedBy=j.id;
  act(f);assert.equal(f.c.job,null);assert.equal(j.worker,null);assert.equal(f.s.jobs.includes(j),true);assert.equal(a.death.reservedBy,j.id);assert.deepEqual(a.death.owner,{kind:'tile',site:f.c.site,...positionOf(f.c)});assert.equal(j.phase,'collect');
});

test('native release preserves an escorted animal and resets only its collection work',()=>{
  const f=fixture(),a=f.s.creatures.find(a=>a.species==='bristleback');call(f);Object.assign(a,{site:f.c.site,...positionOf(f.c)});
  const j={id:`job-${f.s.nextId++}`,site:f.c.site,...positionOf(f.c),kind:'animalLead',animal:a.id,phase:'escort',worker:f.c.id,work:8,remaining:2};f.s.jobs.push(j);f.c.job=j.id;
  const animal=structuredClone(a);act(f);assert.deepEqual(a,animal);assert.equal(j.worker,null);assert.equal(j.phase,'collect');assert.equal(j.remaining,j.work);assert.equal(f.s.jobs.includes(j),true);
});

test('root tick lets an opened meal finish its native portion before handling shelter',()=>{
  const f=tickFixture();call(f,[positionOf(f.safe.at(-1))]);const p=positionOf(f.c);
  f.c.hunger=50;f.c.intent={type:'meal',target:null,servings:4};openMeal(f.s,f.c,f.c.intent,{food:.5,_food:[{amount:.5,age:19}]});
  step(f.s);assert.equal(f.c.areaPolicy.reason,'recovery');assert.equal(f.c.intent.type,'meal');assert.equal(f.c.intent.servings,3);assert.equal(f.c.intent.openedFood.food,.375);assert.deepEqual(positionOf(f.c),p);assert.ok(f.c.hunger>50);
});

test('root tick keeps a treated patient at the cot with native recovery',()=>{
  const f=tickFixture();call(f,[positionOf(f.safe.at(-1))]);const p=positionOf(f.c),cot=tileAt(f.site,p);
  cot.building='medicalCot';cot.hp=100;Object.assign(f.c.medical,{bed:p,injury:10,treated:10});f.c.health=90;f.c.energy=60;f.c.intent={type:'medical',target:p};
  step(f.s);assert.ok(['care','medical'].includes(f.c.areaPolicy.reason));assert.deepEqual(positionOf(f.c),p);assert.deepEqual(f.c.medical.bed,p);assert.ok(f.c.medical.injury<10);assert.ok(f.c.energy>60);assert.equal(f.c.intent.type,'medical');
});

test('root tick retains an existing treatment worker and material reservation under shelter',()=>{
  const f=tickFixture(),patient=f.s.crew[1],p=positionOf(f.safe.at(-1));
  const cot=tileAt(f.site,p);cot.building='medicalCot';cot.hp=100;Object.assign(patient,p);Object.assign(patient.medical,{bed:p,injury:10,treated:0});patient.health=90;patient.intent={type:'medical',target:p};
  f.c.labors.medicine=true;const result=order(f.s,'surface',p.x,p.y,'treat',patient.id,p.z);assert.equal(result.ok,true,result.message);
  const j=result.job;f.c.job=j.id;j.worker=f.c.id;call(f);
  step(f.s);assert.equal(f.c.areaPolicy.reason,'service_job');assert.equal(f.c.job,j.id);assert.equal(j.worker,f.c.id);assert.ok(f.s.jobs.includes(j));
  assert.equal((j.materials.medicine||0)+j.sources.reduce((n,source)=>n+(source.items.medicine||0),0)+(f.c.carry?.medicine||0),1);
});

test('root tick sets down an ordinary parcel before its normal haul can deliver elsewhere',()=>{
  const f=tickFixture(),p=positionOf(f.c),destination=positionOf(f.safe.at(-1));call(f);
  const t=tileAt(f.site,p);t.drop=null;f.c.carry={alloy:2};f.c.delivery={kind:'stock',target:destination};
  startRecording(f.s);step(f.s);assert.equal(f.c.carry,null);assert.equal(f.c.delivery,null);assert.deepEqual(t.drop,{alloy:2});assert.deepEqual(positionOf(f.c),p);assert.equal(f.c.areaPolicy.phase,'holding');assert.ok(events(f.s).some(e=>e.id==='crew.shelter.cargo_set_down'));
});

test('root tick holding shelter prevents a new ordinary pickup without stopping native needs',()=>{
  const f=tickFixture();call(f);f.c.labors.hauling=true;const p=positionOf(f.c),t=tileAt(f.site,p);t.drop={alloy:2};const hunger=f.c.hunger;
  step(f.s);assert.equal(f.c.areaPolicy.phase,'holding');assert.equal(f.c.job,null);assert.equal(f.c.intent,null);assert.equal(f.c.carry??null,null);assert.deepEqual(t.drop,{alloy:2});assert.ok(f.c.hunger<hunger);
});
