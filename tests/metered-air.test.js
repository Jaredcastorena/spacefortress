import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { at, createGame, serialize } from '../src/simulation.js';
import { roomAt, fillRoom, gasAmount, updateAtmosphere, airMeterStatus, breathable } from '../src/atmosphere.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { exportRecording, observe, startRecording, stopRecording } from '../src/telemetry.js';
import { packagedAir, packagedAirHeat } from '../src/packaged-water.js';
import { parcelHeat } from '../src/gas-thermal.js';
import { inputBatchesWanted } from '../src/production.js';

const id = 'life_support.meter_air', entity = 'tile:surface:7:7';
const args = { site: 'surface', x: 7, y: 7, z: 0, enabled: true };
const set = (s, enabled = true) => assert.ok(executeAction(s, id, { ...args, enabled }).ok);
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-8, `${a} vs ${b}`);
const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const reading = s => observe(s).entities[entity].derived.lifeSupport;
function fixture(pressure = 85) {
  const s = createGame(), site = s.sites.surface, t = at(site,7,7), room = roomAt(site,7,7);
  fillRoom(room, pressure);
  t.machine.input = packagedAir(5, parcelHeat(5,310));
  return {s, site, t, room};
}
function records(s) {
  assert.equal(stopRecording(s).reason, 'stopped');
  return exportRecording(s).trim().split('\n').map(JSON.parse);
}

test('meter control is sparse, idempotent and identical for player and agent', () => {
  const {s,site,t} = fixture(), other = fixture().s;
  const initial = digest(s), wanted = inputBatchesWanted(s,site,t);
  assert.equal(reading(s).meterState, 'off');
  assert.equal(reading(s).maxAirPerTick, 2);
  startRecording(s);
  const result = controlBindings(()=>s).setMeteredAir(s, 'surface',7,7,true);
  assert.ok(result.ok);
  assert.deepEqual(result, createAgentInterface(()=>other).act(id,args));
  set(s);
  assert.equal(digest(s),digest(other));
  assert.equal(inputBatchesWanted(s,site,t),wanted);
  assert.equal(reading(s).meterState,'limited');
  assert.equal(reading(s).maxAirPerTick,0.1);
  set(s,false);
  assert.equal(digest(s),initial);
  const rows = records(s);
  assert.deepEqual(rows.filter(r=>r.event?.id==='life_support.meter.changed')
    .map(({event:e})=>[e.entity,e.previous,e.next,e.storedAir]), [[entity,false,true,5],[entity,true,false,5]]);
  assert.ok(rows.some(r=>r.changes?.some(c=>c.system==='life_support' && c.path.at(-1)==='meteredAir')));
  assert.ok(rows.some(r=>r.action?.id===id && r.action.source==='player'));
});

test('metering conserves delivered heat and gas, keeps recycling and leaves pressure control in charge', () => {
  const {s,t,site,room} = fixture();
  set(s);
  room.gas.oxygen -= .4;
  room.gas.co2 += .4;
  room.smoke = .1;
  const gas = gasAmount(room.gas), heat = room.heat, oxygen = room.gas.oxygen;
  startRecording(s);
  updateAtmosphere(s);
  near(gasAmount(room.gas),gas+.1);
  near(room.gas.oxygen,oxygen+.15+.021);
  near(room.smoke,.02);
  near(room.heat-heat,parcelHeat(.1,310));
  near(t.machine.input.air,4.9);
  near(packagedAirHeat(t.machine.input),parcelHeat(4.9,310));
  const e = records(s).find(r=>r.event?.id==='atmosphere.supplied' && r.event.entity===entity).event;
  assert.deepEqual([e.meteredAir,e.meterState,e.maxAirPerTick,e.amount],[true,'limited',.1,.1]);
  near(e.heat,parcelHeat(.1,310));
  fillRoom(room,100);
  updateAtmosphere(s);
  near(t.machine.input.air,4.9);
  fillRoom(room,85);
  t.hp = 50;
  updateAtmosphere(s);
  near(t.machine.input.air,4.85);
  near(gasAmount(site.atmosphere.injected),.15);
});

test('unsafe gas bypasses the meter, then breathability restores the cap without toggling the order', () => {
  const {s,site,t,room} = fixture(40);
  set(s);
  assert.equal(reading(s).meterState,'bypass');
  startRecording(s);
  updateAtmosphere(s);
  near(t.machine.input.air,3);
  const e = records(s).find(r=>r.event?.id==='atmosphere.supplied' && r.event.entity===entity).event;
  assert.deepEqual([e.meterState,e.maxAirPerTick,e.amount],['bypass',2,2]);
  fillRoom(room,85);
  updateAtmosphere(s);
  assert.equal(airMeterStatus(site,t).meterState,'limited');
  near(t.machine.input.air,2.9);
  t.machine.input = packagedAir(.04,parcelHeat(.04,310));
  updateAtmosphere(s);
  updateAtmosphere(s);
  near(t.machine.input.air ?? 0,0);
  near(packagedAirHeat(t.machine.input),0);
  near(gasAmount(site.atmosphere.injected),2.14);
});

test('an unsafe preview does not force a fast injection when recycling restores safe oxygen first', () => {
  const {s,site,t,room} = fixture(85);
  set(s);
  const deficit = room.gas.oxygen * (1 - .16 / (.85 * .21)) + .05;
  room.gas.oxygen -= deficit;
  room.gas.inert += deficit - .1;
  room.gas.co2 += .1;
  assert.equal(airMeterStatus(site,t).meterState,'bypass');
  updateAtmosphere(s);
  assert.ok(breathable(room));
  near(t.machine.input.air,4.9);
});

test('recycle only and equipment failures suspend metering even in an unsafe room', () => {
  const {s,site,t,room} = fixture(40);
  set(s);
  assert.equal(breathable(room),false);
  assert.ok(executeAction(s,'life_support.recycle_only',args).ok);
  assert.equal(inputBatchesWanted(s,site,t),0);
  updateAtmosphere(s);
  assert.equal(reading(s).meterState,'suspended');
  assert.ok(executeAction(s,'life_support.recycle_only',{...args,enabled:false}).ok);
  for (const [owner,key,value] of [[t,'powered',false],[t,'fire',1],[t,'hp',0],[t.machine,'enabled',false]]) {
    const original = owner[key];
    owner[key] = value;
    assert.deepEqual(airMeterStatus(site,t),{meteredAir:true,meterState:'suspended',maxAirPerTick:0});
    updateAtmosphere(s);
    owner[key] = original;
  }
  assert.equal(t.machine.input.air,5);
  assert.equal(reading(s).meterState,'bypass');
});

test('metering rejects invalid targets, fields and controller-owned equipment without mutation', () => {
  const {s,t,site} = fixture(), before = digest(s);
  for (const patch of [{site:'absent'},{z:1},{x:7,y:9},{enabled:0},{rate:2}]) {
    assert.equal(executeAction(s,id,{...args,...patch}).ok,false);
    assert.equal(digest(s),before);
  }
  at(site,8,10).airlock = {binding:2};
  t.airlockOwner = {controller:'tile:surface:8:10',binding:2};
  const locked = digest(s);
  assert.equal(executeAction(s,id,args).reason,'airlock_controlled');
  assert.equal(digest(s),locked);
});
