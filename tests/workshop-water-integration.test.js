import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { at, serialize, deserialize, step } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { VERSION } from '../src/data.js';
import { initializeMaintenance } from '../src/maintenance.js';
import { refreshPower } from '../src/power.js';
import { validateOriginalWorkshopSupplies, validateProduction } from '../src/production.js';
import { tileEntityId } from '../src/spatial.js';

const file = suffix => readFileSync(new URL('./fixtures/workshop-water-schema131.'+suffix, import.meta.url));
const compressed = file('json.gz'), raw = gunzipSync(compressed).toString();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = s => hash(serialize(s));
const loaded = () => deserialize(raw);
const water = {site:'surface',x:13,y:10,z:0,mode:'water',limit:8};
const air = {site:'surface',x:8,y:8,z:0,mode:'air',limit:3};
const tile = (s,a) => at(s.sites[a.site],a.x,a.y);
function set(s,args) {
  const result = executeAction(s,'production.order',args,'agent');
  assert.ok(result.ok,result.message);
}
// Only the migration case uses the historical state unchanged. Other cases
// install a producer in the existing empty refinery slot to test interfaces.
function prepared(building='iceProcessor') {
  const s=loaded(), t=tile(s,water);
  t.building=building;initializeMaintenance(t);refreshPower(s,s.sites.surface);
  return s;
}

test('native 131 fixture keeps its dispatch order, paid shipment and byte-exact two-tick continuation',()=>{
  const evidence = JSON.parse(file('provenance.json'));
  assert.equal(hash(compressed),evidence.gzipSHA256);assert.equal(hash(raw),evidence.jsonSHA256);
  const initial=JSON.parse(raw),s=loaded();
  assert.equal(initial.version,131); assert.equal(s.version,161);
  assert.equal(s.tick,71);assert.equal(s.supplyRun.phase,'loading');
  assert.equal(tile(s,air).machine.order.mode,'dispatch');
  initial.version=VERSION;assert.equal(digest(s),hash(JSON.stringify(initial)));
  step(s,evidence.continuation.ticks);
  const state=JSON.parse(serialize(s));state.version=131;
  assert.equal(s.tick,evidence.continuation.tick);
  assert.equal(hash(JSON.stringify(state)),evidence.continuation.jsonSHA256);
});

test('both production modes save and continue with either water producer, including zero and maximum limits',()=>{
  for (const [owner,limit] of [['waterReclaimer',0],['iceProcessor',1000]]) {
    const s=prepared(owner);
    set(s,{...water,limit});set(s,air);
    const restored=deserialize(serialize(s));
    assert.equal(digest(restored),digest(s));
    assert.deepEqual(tile(restored,water).machine.order,{mode:'water',limit,remaining:0,priority:1});
    assert.equal(tile(restored,air).machine.order.mode,'air');
    step(s,2);step(restored,2);assert.equal(digest(restored),digest(s));
  }
});

test('old schema labels, unsupported producers, bad limits and invented remaining batches are refused',()=>{
  for (const args of [air,water]) {
    const s=prepared();set(s,args);
    const t=tile(s,args);
    for(let version=40;version<=131;version++)
      assert.throws(()=>validateOriginalWorkshopSupplies({version,sites:{surface:{tiles:[t]}}}),/older save/);
    const older=JSON.parse(serialize(s));older.version=131;
    assert.throws(()=>deserialize(serialize(older)),/older save/);
    for (const invalid of [{limit:-1},{limit:.5},{limit:1001},{remaining:1},{mode:args===air?'water':'air'}]) {
      const changed=JSON.parse(serialize(s)); Object.assign(tile(changed,args).machine.order,invalid);
      assert.throws(()=>deserialize(serialize(changed)),/production/i);
    }
    const wrong=JSON.parse(serialize(s));
    at(wrong.sites.surface,7,7).machine.order={...t.machine.order};
    assert.throws(()=>validateProduction(wrong),/production/i);
  }
});

test('shared controls, product definitions and consumer records are detached and reject mismatched orders atomically',()=>{
  const s=prepared(), agent=deserialize(serialize(s)), api=createAgentInterface(()=>agent), controls=controlBindings(()=>s);
  assert.equal(VERSION,161);assert.equal(TELEMETRY_VERSION,108);
  const modes=api.actions().find(a=>a.id==='production.order').parameters.properties.mode.enum;
  for(const a of [air,water]) {
    assert.ok(modes.includes(a.mode));
    assert.ok(controls.setProductionOrder(s,a.site,a.x,a.y,a.mode,a.limit,a.z).ok);
    assert.ok(api.act('production.order',a).ok);
  }
  const original=digest(s);assert.equal(digest(agent),original);
  const definitions=api.definitions();
  assert.deepEqual(definitions.workshopWater.producers,['iceProcessor','waterReclaimer']);
  assert.deepEqual(definitions.lifeSupportSupply.producers,['atmosphere']);
  definitions.workshopWater.producers.length=0;assert.equal(api.definitions().workshopWater.producers.length,2);
  const budget=(args,key)=>api.observe().entities[tileEntityId(args.site,args.x,args.y,args.z)].derived.production[key];
  const d=budget(water,'workshopWater');assert.equal(d.reserve,8);
  d.coverage.stock=888;assert.notEqual(budget(water,'workshopWater').coverage.stock,888);
  const a=budget(air,'lifeSupportSupply');assert.ok(a.flight.busy);
  assert.ok(a.consumers.some(c=>c.id===tileEntityId('surface',7,7,0)));
  a.consumers[0].missing=888;
  assert.notEqual(budget(air,'lifeSupportSupply').consumers[0].missing,888);
  for(const invalid of [{...air,mode:'water'},{...water,mode:'air'},{...water,limit:'0'},{...air,limit:1001},{...air,x:7,y:7},{...water,mode:'Water'}])
    assert.equal(api.act('production.order',invalid).ok,false);
  assert.equal(digest(agent),original);
});

function patch(view,change) {
  const path=[change.entity,...change.path],key=path.pop();
  const parent=path.reduce((v,k)=>v[k],view.entities);
  if(change.op==='remove')delete parent[key];else parent[key]=structuredClone(change.value);
}
test('supply orders record typed changes, one rejection and a full replay with no simulation divergence',()=>{
  const s=prepared(), initial=serialize(s), plain=deserialize(initial);
  startRecording(s,{maxRecords:3000,maxBytes:32_000_000});
  for (const [id,args,accepted] of [
    ['production.order',water,true],['production.order',air,true],
    ['production.order',{...air,mode:'water'},false],
    ['production.enable',{site:'surface',x:7,y:7,z:0,enabled:false},true],
    ['simulation.step',{ticks:1},true],
  ]) {
    for(const state of [s,plain]) assert.equal(executeAction(state,id,args,'agent').ok,accepted);
    assert.equal(digest(s),digest(plain));
  }
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  assert.equal(rows.at(-1).reason,null);
  assert.equal(rows.filter(r=>r.kind==='action.result'&&!r.result.ok).length,1);
  assert.deepEqual(rows.flatMap(r=>r.event?.id==='production.order.configured'?[r.event.after.mode]:[]),['water','air']);
  const rebuilt=structuredClone(rows[0].observation),replayed=deserialize(initial);
  for(const row of rows.slice(1)) {
    for(const change of row.changes||[])patch(rebuilt,change);
    if(row.kind==='action.requested')executeAction(replayed,row.action.id,row.action.args,'agent');
  }
  assert.ok(isDeepStrictEqual(rebuilt.entities,observe(s).entities));
  assert.equal(digest(s),digest(replayed));
});
