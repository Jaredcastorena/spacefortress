import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, step, serialize, deserialize } from '../src/simulation.js';
import { controlBindings, executeAction, createAgentInterface } from '../src/controls.js';
import { observe, startRecording, exportRecording } from '../src/telemetry.js';

const game = () => createGame(74219, {regionSchema:2});
const request = {site:'wreck',crewIds:['crew-2','crew-4'],items:{water:2,components:1}};
const hash = s => createHash('sha256').update(serialize(s)).digest('hex');
const rows = s => exportRecording(s).trim().split('\n').map(JSON.parse);

test('player and local agent supply commands share rules and leave recording out of simulation state', () => {
  const player=game(),agent=game(),silent=game();
  startRecording(player); startRecording(agent);
  assert.equal(controlBindings(()=>player).startSupplyRun(player,request.site,request.crewIds,request.items).ok,true);
  assert.equal(createAgentInterface(()=>agent).act('supply.start',request).ok,true);
  assert.equal(executeAction(silent,'supply.start',request).ok,true);
  assert.equal(hash(player),hash(agent)); assert.equal(hash(player),hash(silent));
  assert.equal(rows(player).find(r=>r.kind==='action.requested').action.source,'player');
  assert.equal(rows(agent).find(r=>r.kind==='action.requested').action.source,'agent');
  const publicState=observe(player),status=publicState.entities.colony.derived.supplyRun;
  assert.equal(status.id,player.supplyRun.id); assert.equal(status.active,true);
  status.items.water=999; status.crewIds.pop();
  assert.equal(player.supplyRun.items.water,2); assert.equal(player.supplyRun.crewIds.length,2);
  assert.equal(controlBindings(()=>player).cancelSupplyRun(player).ok,true);
  assert.equal(executeAction(agent,'supply.cancel').ok,true);
  assert.equal(executeAction(silent,'supply.cancel').ok,true);
  assert.equal(hash(player),hash(agent)); assert.equal(hash(player),hash(silent));
  assert.ok(player.jobs.some(j=>j.id===player.supplyRun.jobId),'stopping automation preserves its physical freight job');
  const events=rows(player).flatMap(r=>r.event?[r.event.id]:[]);
  assert.equal(events.filter(id=>id==='supply.started').length,1);
  assert.equal(events.filter(id=>id==='supply.cancelled').length,1);
  assert.equal(hash(deserialize(serialize(player))),hash(player));
});

test('rejected manual overrides preserve the order; cancelling its real job interrupts it', () => {
  const s=game(); assert.equal(executeAction(s,'supply.start',request).ok,true);
  const before=hash(s);
  assert.equal(executeAction(s,'freight.unload',{site:'surface',items:{water:1}}).ok,false);
  assert.equal(hash(s),before);
  assert.equal(executeAction(s,'expedition.recall').ok,false);
  assert.equal(hash(s),before);
  assert.equal(executeAction(s,'supply.start',{...request,items:{water:-1}}).code,'invalid_arguments');
  assert.equal(hash(s),before);
  const job=s.supplyRun.jobId;
  assert.equal(executeAction(s,'job.cancel',{job}).ok,true);
  assert.equal(s.supplyRun.phase,'interrupted');
  assert.equal(s.supplyRun.deliveredAt,null); assert.equal(s.supplyRun.returnedAt,null);
  assert.equal(s.jobs.some(j=>j.id===job),false);
});

test('manual departure cancellation releases supply automation and keeps the loaded freight', () => {
  const s=game(); assert.equal(executeAction(s,'supply.start',request).ok,true);
  for(let n=0;n<60&&!s.departure&&s.supplyRun.phase!=='interrupted';n++)step(s);
  assert.ok(s.departure,'bounded native loading reaches departure preparation');
  const freight=structuredClone(s.shuttle.freight);
  assert.equal(executeAction(s,'expedition.cancel_departure').ok,true);
  assert.equal(s.supplyRun.phase,'interrupted');
  assert.equal(s.supplyRun.deliveredAt,null);
  assert.equal(s.departure,null);
  assert.deepEqual(s.shuttle.freight,freight,'cancelling preparation preserves loaded freight');
});
