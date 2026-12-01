import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';
import { dockAt, routeFuel } from '../src/expedition.js';
import { onwardStatus } from '../src/onward-travel.js';
import { positionOf } from '../src/spatial.js';

// Instrumentation boundary fixture; native paid journeys have a separate gate.
function fixture() {
  const s = createGame(74219, {regionSchema: 2});
  const crew = s.crew.slice(0, 2), dock = dockAt(s.sites.wreck);
  for (const c of crew) Object.assign(c, positionOf(dock), {site:'wreck', hunger:60});
  s.mission = {site:'wreck',phase:'working',remaining:0,fit:'standard',capacity:18,legacyCapacity:false,
    crew:crew.map(c=>c.id),returnCrew:crew.map(c=>c.id),cargo:{},collector:false,heat:0,
    returnFuel:routeFuel(s,'wreck')/2,kitReserved:false};
  s.shuttle.supplies = {fuel:s.mission.returnFuel};
  const to = Object.keys(s.sites).find(id=>id.startsWith('outcrop-'));
  s.shuttle.freight = {...onwardStatus(s,to).missing};
  s.shuttle.freight.air = (s.shuttle.freight.air || 0) + 1; // Breathing during the departure tick.
  assert.equal(onwardStatus(s,to).ok,true);
  return {s,to};
}
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);

test('onward destinations expose pure readiness and player/agent plans use the same action', () => {
  const {s:a,to} = fixture(), b = structuredClone(a), before = JSON.stringify(a);
  const first = observe(a);
  assert.equal(first.entities[`site:${to}`].derived.expedition.onward.ok,true);
  assert.equal(JSON.stringify(a),before,'observation does not change RNG, inventories or state');
  startRecording(a); startRecording(b);
  assert.equal(controlBindings(()=>a).launchOnward(a,to).ok,true);
  assert.equal(createAgentInterface(()=>b).act('expedition.onward',{site:to}).ok,true);
  assert.deepEqual(a,b);
  for (const [s,source] of [[a,'player'],[b,'agent']]) {
    const recording = rows(s), action = recording.find(r=>r.action?.id==='expedition.onward');
    assert.equal(action.action.source,source);
    const planned = recording.find(r=>r.event?.id==='expedition.onward.planned');
    assert.equal(planned.event.route,`onward-wreck-${to}`);
    assert.equal(planned.command,action.sequence);
    const pending = observe(s).entities.colony.derived.expedition.onward;
    assert.equal(pending.phase,'boarding'); assert.equal(pending.to,to);
    assert.equal(pending.ok,true);
  }
});

test('onward flight observations retain route and departure records contain actual payment', () => {
  const {s,to} = fixture();
  startRecording(s);
  assert.equal(executeAction(s,'expedition.onward',{site:to}).ok,true);
  assert.equal(executeAction(s,'simulation.step',{ticks:1}).ok,true);
  assert.equal(s.mission.phase,'outbound');
  const flight = observe(s).entities.colony.derived.expedition.onward;
  assert.equal(flight.from,'wreck'); assert.equal(flight.to,to);
  assert.equal(flight.route.id,`onward-wreck-${to}`);
  assert.equal(flight.remaining,s.mission.remaining);
  assert.equal(Object.hasOwn(flight,'ok'),false,'an active flight is not a new boarding request');
  const departure = rows(s).find(r=>r.event?.id==='expedition.onward.departed').event;
  assert.equal(departure.route,flight.route.id);
  assert.ok(departure.consumed.fuel>0);
  assert.equal(departure.consumed.food,2);
  assert.equal(departure.returnFuel,s.mission.returnFuel);
  assert.equal(departure.aboard.length,2);
});
