import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { VERSION } from '../src/data.js';
import { createGame, serialize, deserialize, step } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording, TELEMETRY_VERSION } from '../src/telemetry.js';
import { validateOriginalDispatchProduction, validateProduction } from '../src/production.js';
import { tileEntityId } from '../src/spatial.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = s => hash(serialize(s));
const farm = s => s.sites.surface.tiles.find(t => t.building === 'farm');
const args = {site:'surface', x:7, y:9, z:0, mode:'dispatch', limit:0};
const policy = {site:'wreck', crewIds:['crew-2','crew-4'], targets:{food:12}, homeReserve:{food:24}, interval:30, enabled:true};
const action = (s,id,values) => {
  const result = executeAction(s,id,values,'agent');
  assert.equal(result.ok,true,result.message);
  return result;
};

test('native schema 130 standing policy, assisted loading and farm stock order continue byte-exactly with only the version changed', () => {
  const file = suffix => readFileSync(new URL('./fixtures/dispatch-schema130.' + suffix, import.meta.url));
  const provenance = JSON.parse(file('provenance.json')), zipped = file('json.gz'), raw = gunzipSync(zipped).toString();
  assert.equal(hash(zipped),provenance.gzipSHA256); assert.equal(hash(raw),provenance.jsonSHA256);
  const original = JSON.parse(raw), s = deserialize(raw);
  assert.equal(original.version,130); assert.equal(s.version,VERSION);
  assert.equal(farm(s).machine.order.mode,'stock'); assert.equal(s.jobSupplyAssistance,true);
  assert.equal(s.supplyPolicies.orders.length,1);
  original.version = VERSION; assert.equal(digest(s),hash(JSON.stringify(original)));
  step(s,provenance.continuation.ticks);
  const copy = JSON.parse(serialize(s)); copy.version = 130;
  assert.equal(s.tick,provenance.continuation.tick);
  assert.equal(hash(JSON.stringify(copy)),provenance.continuation.jsonSHA256);
});

test('mode saves exactly, rejects pre-131 use, wrong owners, noncanonical orders and unknown modes', () => {
  assert.equal(VERSION,161); assert.equal(TELEMETRY_VERSION,108);
  const s = createGame(74219);
  action(s, 'supply.policy.configure', policy); action(s, 'production.order', args);
  const saved = serialize(s), copy = deserialize(saved);
  assert.equal(digest(copy),hash(saved)); assert.equal(farm(copy).machine.order.mode,'dispatch');
  for (let version = 40; version <= 130; ++version)
    assert.throws(()=>validateOriginalDispatchProduction({version, sites:{surface:{tiles:[farm(s)]}}}), /older save/);
  copy.version = 130;
  assert.throws(()=>deserialize(serialize(copy)), /Flight production/);
  for (const invalid of [{limit:1},{remaining:1},{mode:'dispatch '},{priority:2}]) {
    const changed = JSON.parse(saved);
    Object.assign(farm(changed).machine.order,invalid);
    assert.throws(()=>deserialize(serialize(changed)), /Invalid production order/);
  }
  for (const building of ['refinery','scrubber']) {
    const changed = JSON.parse(saved);
    const t = changed.sites.surface.tiles.find(t=>t.building===building);
    t.machine.order = {...farm(changed).machine.order};
    assert.throws(()=>validateProduction(changed), /Flight production/);
  }
  assert.throws(()=>validateProduction({sites:{wreck:{id:'wreck',tiles:[farm(s)]}},jobs:[]}), /Flight production/);
  step(s,1); const restored = deserialize(serialize(s)); step(s,1); step(restored,1);
  assert.equal(digest(restored),digest(s));
});

test('player and agent use the same order, refuse invalid settings atomically and return detached demand', () => {
  const player = createGame(74219), agent = deserialize(serialize(player));
  const controls = controlBindings(()=>player), api = createAgentInterface(()=>agent);
  assert.ok(api.actions().find(a=>a.id==='production.order').parameters.properties.mode.enum.includes('dispatch'));
  for (const s of [agent,player]) action(s,'supply.policy.configure',policy);
  assert.ok(controls.setProductionOrder(player,'surface',7,9,'dispatch',0,0).ok);
  assert.ok(api.act('production.order',args).ok);
  const before = digest(agent); assert.equal(digest(player),before);
  const demand = () => api.observe().entities[tileEntityId('surface',7,9,0)].derived.production.dispatchDemand;
  const d = demand(); assert.equal(d.resource,'food'); assert.equal(d.target,38);
  assert.equal(d.missing,14); assert.equal(d.policyId,agent.supplyPolicies.orders[0].id);
  d.missing = 900; assert.equal(demand().missing,14);
  for (const invalid of [{x:13,y:10}, {limit:1}, {mode:'dispatch '}, {site:'wreck'}, {limit:'0'}])
    assert.equal(api.act('production.order',{...args,...invalid}).ok,false);
  assert.equal(digest(agent),before);
});

function apply(view, change) {
  const path = [change.entity, ...change.path], key = path.pop();
  const parent = path.reduce((value, field)=>value[field],view.entities);
  if (change.op==='remove') delete parent[key];
  else parent[key] = structuredClone(change.value);
}

test('recorded changes reconstruct production demand, rejection, pause and replay without affecting the colony', () => {
  const s = createGame(74219), initial = serialize(s), plain = deserialize(initial);
  startRecording(s,{maxBytes:40_000_000});
  const run = (id,values,ok=true) => {
    const a = executeAction(s,id,values,'agent'), b = executeAction(plain,id,values,'agent');
    assert.equal(a.ok,ok); assert.equal(b.ok,ok);
    assert.equal(digest(s),digest(plain));
    return a;
  };
  run('production.order',args);
  const {policy:id} = run('supply.policy.configure',policy);
  run('production.order',{...args,limit:8},false);
  run('supply.policy.enable',{policy:id,enabled:false});
  run('simulation.step',{ticks:1});
  const rows = exportRecording(s).trim().split('\n').map(JSON.parse);
  const reconstructed = structuredClone(rows[0].observation), replay = deserialize(initial);
  const events = rows.flatMap(row=>row.event?[row.event]:[]).filter(event=>event.id==='production.order.configured');
  assert.equal(events.length,1); assert.equal(events[0].after.mode,'dispatch');
  assert.equal(rows.at(-1).reason,null);
  assert.equal(rows.filter(r=>r.kind==='action.result' && !r.result.ok).length,1);
  for (const row of rows.slice(1)) {
    for (const change of row.changes || []) apply(reconstructed, change);
    if (row.kind==='action.requested') executeAction(replay,row.action.id,row.action.args,'agent');
  }
  assert.ok(isDeepStrictEqual(reconstructed.entities, observe(s).entities));
  assert.equal(digest(replay),digest(s));
});
