import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, deserialize, serialize, step} from '../src/simulation.js';
import {controlBindings, createAgentInterface, executeAction} from '../src/controls.js';
import {clearMaterial, installMaterial, validateMaterials} from '../src/materials.js';
import {maintenanceDetails, maintenanceOverview} from '../src/maintenance-panels.js';
import {LATTICES} from '../src/mineral-laws.js';
import {advanceThermalCycle, startThermalCycle} from '../src/thermal-cycle.js';
import {tileAt, positionOf} from '../src/spatial.js';
import {totalResources} from '../src/inventory.js';
import {initializeElectrical, refreshPower} from '../src/power.js';
import {exportRecording, startRecording, stopRecording} from '../src/telemetry.js';

const target = (s,x,y) => tileAt(s.sites.surface,{x,y,z:0});
const request = (t,repairLayer) => ({site:'surface',...positionOf(t),kind:'repair',...(repairLayer ? {repairLayer} : {})});
function paidJob(s,t,layer) {
  const response = executeAction(s,'job.order',request(t,layer));
  assert.equal(response.ok,true,response.message);
  return s.jobs.find(j => j.id === response.job);
}
function workshop() {
  const s = createGame();
  for (const t of s.sites.surface.tiles) if (t.machine) t.machine.enabled = false;
  for (const c of s.crew) {
    for (const labor of Object.keys(c.labors)) c.labors[labor] = labor === 'engineering';
    c.life.policy = 'work';
  }
  refreshPower(s,s.sites.surface);
  return s;
}
function finish(s, job, record = false) {
  let recording = false;
  for (let n=0; n<80 && s.jobs.includes(job); n++) {
    if (record && !recording && job.remaining < job.work) {
      assert.deepEqual(job.materials,job.cost);
      assert.equal(startRecording(s,{maxRecords:5000,maxBytes:16_000_000}).active,true);
      recording = true;
    }
    step(s);
  }
  assert.ok(!s.jobs.includes(job),`Unfinished repair at tick ${s.tick}`);
  if (!record) return;
  assert.ok(recording);
  const records = exportRecording(s).trim().split('\n').map(JSON.parse);
  stopRecording(s);
  assert.equal(records.at(-1).active,true);
  return records.map(row => row.event).filter(event => event?.job === job.id);
}
function failLayer(t, layer, material) {
  installMaterial(t,layer,material);
  const history = advanceThermalCycle(LATTICES[material],startThermalCycle(0),200);
  assert.equal(history.reason,'shock');
  // Failure stays latched even after the physical layer has cooled down.
  (t.layerThermal ??= {})[layer] = {temperature:18,history};
  if (layer === 'structure') t.hp = 0;
}

for (const building of ['breaker','fuseBox']) test(`floor work beneath a healthy ${building} survives a reload without servicing the device`,()=>{
  const s = workshop(), tile = target(s,11,9);
  assert.equal(tile.building,null);
  Object.assign(tile,{building,hp:100,cable:null});
  initializeElectrical(tile);
  refreshPower(s,s.sites.surface);
  const protection = structuredClone(tile.protection);
  failLayer(tile,'floor','composite');
  const pending = paidJob(s,tile,'floor');
  const loaded = deserialize(serialize(s)), restored = target(loaded,11,9);
  const job = loaded.jobs.find(j => j.id === pending.id);
  assert.equal(job.repairLayer,'floor');
  finish(loaded,job);
  assert.equal(restored.layerThermal.floor.history.reason,null);
  // The power system records one throughput sample per tick even on an open fuse.
  if (building === 'fuseBox') protection.lastTick = loaded.tick;
  assert.deepEqual(restored.protection,protection);
  assert.equal(restored.hp,100);
});

test('layer replacement and removal discard just their own previous thermal history',()=>{
  const tile = {terrain:'floor',building:'door'};
  failLayer(tile,'floor','composite');
  failLayer(tile,'structure','alloy');
  const slab = tile.layerThermal.floor;
  installMaterial(tile,'structure','sunwire');
  assert.deepEqual(tile.layerThermal,{floor:slab});
  clearMaterial(tile,'floor');
  assert.ok(!Object.hasOwn(tile,'layerThermal'));
  assert.deepEqual(tile.materials,{structure:'sunwire'});
});

test('player and agent share paid retrofit, save, validation and cancellation rules',()=>{
  const a = createGame(), b = deserialize(serialize(a));
  const t = target(a,11,9), args = request(t,'floor');
  const api = createAgentInterface(()=>b);
  const initial = serialize(a), stock = totalResources(a);
  for (const change of [{repairLayer:'structure'},{repairLayer:'bogus'},{kind:'service'},
      {building:'stairwell'},{building:'gasRiser'},{material:'alloy'},{kind:'build',building:'wall'}]) {
    assert.equal(api.act('job.order',{...args,...change}).ok,false);
  }
  assert.ok(serialize(b) === initial);
  assert.match(maintenanceDetails(a,a.sites.surface,t),/Bond alloy floor slab · 1 alloy/);
  const player = controlBindings(()=>a).order(a,'surface',t.x,t.y,'repair',null,0,undefined,'floor');
  const agent = api.act('job.order',args);
  assert.equal(player.ok,true,player.message);
  assert.equal(agent.ok,true,agent.message);
  assert.ok(serialize(a) === serialize(b));
  assert.equal(api.observe().entities[agent.job].repairLayer,'floor');
  assert.ok(serialize(deserialize(serialize(a))) === serialize(a));
  const job = a.jobs.find(j=>j.id===player.job);
  assert.equal(job.material,'alloy');
  assert.deepEqual(job.cost,{alloy:1});
  for (const change of [{repairLayer:'structure'},{repairLayer:null},{kind:'service'},{building:'wall'},
      {connection:'stair'},{utilityConnection:'riser'},{automaticMaintenance:true},{material:'composite'},
      {cost:{}},{work:4},{remaining:0},{remaining:6}]) {
    assert.throws(()=>validateMaterials({...a,jobs:[{...job,...change}]}));
  }
  const {material,...withoutOwner} = job;
  assert.throws(()=>validateMaterials({...a,jobs:[withoutOwner]}));
  assert.equal(executeAction(a,'job.cancel',{job:job.id}).ok,true);
  assert.equal(t.materials,undefined);
  assert.equal(totalResources(a).alloy,stock.alloy);
});

test('a paid retrofit bonds implicit alloy only at completion and starts sampling on the next thermal tick',()=>{
  const s = workshop(), t = target(s,11,9), stock = totalResources(s);
  const job = paidJob(s,t,'floor');
  assert.equal(t.materials,undefined);
  finish(s,job);
  assert.equal(t.materials.floor,'alloy');
  assert.equal(totalResources(s).alloy,stock.alloy-1);
  assert.equal(t.layerThermal,undefined);
  step(s);
  const sample = t.layerThermal.floor;
  assert.deepEqual(sample.history,startThermalCycle(sample.temperature));
  assert.equal(executeAction(s,'job.order',request(t,'floor')).ok,false);
});

test('repairing the composite slab under a battery pays once and never services the battery',()=>{
  const s = workshop(), t = target(s,13,7), stock = totalResources(s);
  t.hp = 88;
  t.maintenance.usage = 17;
  failLayer(t,'floor','composite');
  assert.match(maintenanceOverview(s),/Failed floor slab/);
  assert.match(maintenanceDetails(s,s.sites.surface,t),/Repair floor slab · 1 alloy · 1 component/);
  const job = paidJob(s,t,'floor');
  assert.equal(job.material,'composite');
  assert.deepEqual(job.cost,{alloy:1,components:1});
  assert.equal(job.work,8);
  assert.ok(serialize(deserialize(serialize(s))) === serialize(s));
  const events = finish(s,job,true);
  const repaired = events.filter(e=>e.id==='construction.material.thermal.repaired');
  assert.equal(repaired.length,1);
  const [event] = repaired;
  assert.equal(event.entity,'tile:surface:13:7');
  assert.equal(event.layer,'floor');
  assert.equal(event.material,'composite');
  assert.deepEqual(event.cost,job.cost);
  assert.equal(event.previous,0);
  assert.equal(event.reason,'shock');
  assert.equal(event.remaining,100);
  const sample = t.layerThermal.floor;
  assert.notEqual(event.temperature,200);
  assert.equal(event.temperature,sample.temperature);
  assert.deepEqual(sample.history,startThermalCycle(sample.temperature));
  assert.equal(t.hp,88);
  assert.ok(t.maintenance.usage >= 17);
  assert.equal(t.maintenance.servicedAt,null);
  assert.equal(totalResources(s).alloy,stock.alloy-1);
  assert.equal(totalResources(s).components,stock.components-1);
});

test('a bonded door can be repaired for thermal wear before it loses hit points',()=>{
  const s = workshop(), t = target(s,10,12);
  installMaterial(t,'structure','alloy');
  const history = advanceThermalCycle(LATTICES.alloy,startThermalCycle(-20),18);
  t.layerThermal = {structure:{temperature:18,history}};
  assert.equal(t.hp,100);
  assert.match(maintenanceDetails(s,s.sites.surface,t),/data-repair-layer="structure"[^>]*>Repair door/);
  assert.equal(executeAction(s,'job.order',request(t)).ok,false);
  const job = paidJob(s,t,'structure');
  assert.equal(job.repairLayer,'structure');
  assert.ok(serialize(deserialize(serialize(s))) === serialize(s));
  finish(s,job);
  const sample = t.layerThermal.structure;
  assert.deepEqual(sample.history,startThermalCycle(sample.temperature));
  assert.equal(t.hp,100);
});

test('ordinary door repairs restore the structure and leave a failed floor untouched',()=>{
  const s = workshop(), t = target(s,10,12);
  failLayer(t,'floor','composite');
  failLayer(t,'structure','alloy');
  const job = paidJob(s,t);
  assert.equal(job.repairLayer,undefined);
  assert.equal(job.material,'alloy');
  finish(s,job);
  assert.equal(t.hp,100);
  const {floor,structure} = t.layerThermal;
  assert.equal(floor.history.reason,'shock');
  assert.deepEqual(structure.history,startThermalCycle(structure.temperature));
});
