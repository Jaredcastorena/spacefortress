import test from 'node:test';
import assert from 'node:assert/strict';
import { actionCatalog, executeAction } from '../src/controls.js';
import { at, step, serialize, deserialize } from '../src/simulation.js';
import { debrisCoverStatus, dueDebrisCover } from '../src/debris-cover.js';
import { startRecording, exportRecording, observe, systemFor } from '../src/telemetry.js';
import { horizontalNeighbors, positionOf, tileAt } from '../src/spatial.js';
import { refreshAtmosphere, updateRooms } from '../src/atmosphere.js';
import { currentOutpost } from './helpers/current-outpost.js';

const action = 'expedition.debris_cover';
const enable = (s, value = true, source = 'agent') => {
  const result = executeAction(s, action, { enabled: value }, source);
  assert.ok(result.ok, result.message);
};
const records = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const events = (s, id) => records(s).filter(r => r.event?.id === id).map(r => r.event);

// Isolate movement and actual hazard timing. The setup supplies a working
// visit and finite cargo from home. No credit for launching or paying to build.
function visit(tick = 64, phase = 'working-pile') {
  const s = currentOutpost(phase, { regionSchema: 2 });
  s.tick = tick;
  for (const site of Object.values(s.sites)) site.atmosphere.tick = tick;
  const [a,b] = s.mission.crew.map(id => s.crew.find(c => c.id === id));
  return { s, site: s.sites.wreck, a, b };
}

test('strict player and agent toggle records changes once and exposes a detached per-site countdown', () => {
  const { s } = visit(), raw = serialize(s);
  assert.deepEqual(actionCatalog(s).find(a => a.id === action).parameters.required, ['enabled']);
  for (const args of [{}, {enabled:1}, {enabled:false,site:'wreck'}])
    assert.equal(executeAction(s, action, args, 'agent').code, 'invalid_arguments');
  assert.ok(serialize(s) === raw);
  assert.equal(debrisCoverStatus(s, 'surface'), null);
  assert.equal(debrisCoverStatus(s, '__proto__'), null);
  const before = debrisCoverStatus(s, 'wreck');
  assert.equal(before.enabled, false);
  assert.equal(before.nextPass, 65);
  assert.equal(before.ticksUntil, 1);
  before.crew[0].name = 'different';
  assert.ok(serialize(s) === raw);
  startRecording(s);
  enable(s, true, 'player');
  enable(s);
  assert.deepEqual(observe(s).entities['site:wreck'].derived.debrisCover, debrisCoverStatus(s, 'wreck'));
  enable(s, false);
  assert.equal(Object.hasOwn(s, 'debrisCover'), false);
  assert.deepEqual(events(s, 'expedition.debris_cover.changed').map(e=>e.enabled), [true,false]);
  assert.equal(systemFor('colony',['debrisCover']), 'debris_cover');
  assert.equal(systemFor('site',['derived','debrisCover','ticksUntil']), 'debris_cover');
  assert.deepEqual(records(s).filter(r=>r.action).map(r=>r.action.source), ['player','agent','agent']);
});

test('an adjacent visitor walks into cover on the impact tick while a distant one still gets hit', () => {
  const {s, site, a, b} = visit();
  enable(s);
  const status=debrisCoverStatus(s,'wreck');
  assert.equal(status.crew.find(c=>c.id===a.id).routeSteps,1);
  assert.ok(status.crew.find(c=>c.id===b.id).routeSteps>1);
  startRecording(s);
  step(s);
  assert.deepEqual(positionOf(a),{x:4,y:11,z:0});
  assert.equal(a.medical.injury,0);
  assert.equal(b.medical.injury,4);
  assert.equal(b.medical.cause,'debris impact');
  assert.equal(debrisCoverStatus(s,'wreck').ticksUntil,65);
  assert.equal(dueDebrisCover(s,site,a).pass,65);
  assert.deepEqual(events(s,'wreck.debris.exposure').map(e=>e.entity),[b.id]);
  assert.deepEqual(events(s,'wreck.debris.sheltered').map(e=>[e.entity,e.reason,e.pass]),[[a.id,'dock',65]]);
  assert.deepEqual(events(s,'wreck.debris.cover').filter(e=>e.entity===a.id).map(e=>[e.from,e.to]),[['tile:wreck:4:10','tile:wreck:4:11']]);
  step(s);
  assert.equal(dueDebrisCover(s,site,a),null);
});

test('a loaded carrier keeps physical custody while waiting, reloads and delivers after the pass', () => {
  const {s,a}=visit(64,'working-carried');
  Object.assign(a,{x:4,y:11});
  enable(s);
  const cargo=structuredClone(a.carry),delivery=structuredClone(a.delivery);
  startRecording(s);
  step(s);
  assert.deepEqual(a.carry,cargo);
  assert.deepEqual(a.delivery,delivery);
  assert.deepEqual(s.mission.cargo,{});
  assert.equal(events(s,'wreck.debris.cover').find(e=>e.entity===a.id).status,'holding');
  const clone=deserialize(serialize(s));
  step(s);step(clone);
  assert.ok(serialize(clone)===serialize(s));
  assert.equal(a.carry,null);
  assert.deepEqual(s.mission.cargo,cargo);
});

test('a destroyed terminal grants no route or protection, even at its old coordinates', () => {
  const {s,site,a}=visit();
  Object.assign(a,{x:4,y:11});
  at(site,4,11).hp=0;
  enable(s);
  const info=debrisCoverStatus(s,'wreck').crew.find(c=>c.id===a.id);
  assert.equal(info.routeSteps,null);
  assert.equal(info.coverIn,null);
  assert.equal(info.protected,false);
  assert.equal(dueDebrisCover(s,site,a),null);
  step(s);
  assert.equal(a.medical.injury,4);
});

test('a sealed floor protects from impact without granting a route, air, warmth or a residence', () => {
  const {s,site,a}=visit();
  const center={x:6,y:8,z:0};
  Object.assign(a,center);
  tileAt(site,center).terrain='floor';
  for(const p of horizontalNeighbors(center))Object.assign(tileAt(site,p),{building:'wall',hp:100});
  updateRooms(site);refreshAtmosphere(site);
  enable(s);
  const before=debrisCoverStatus(s,'wreck').crew.find(c=>c.id===a.id);
  assert.equal(before.protected,true);
  assert.equal(before.atDock,false);
  assert.equal(before.routeSteps,null);
  startRecording(s);
  step(s);
  assert.deepEqual(positionOf(a),center);
  assert.equal(a.medical.injury,0);
  assert.equal(events(s,'wreck.debris.sheltered').find(e=>e.entity===a.id).reason,'room');
  assert.equal(site.rooms[0].pressure,0);
  assert.deepEqual(s.outposts.wreck.residents,[]);
});

test('cover is limited to living visitors on working trips and does not change boarding or resident duties', () => {
  const {s,site,a,b}=visit();
  enable(s);
  s.outposts.wreck.residents=[b.id];
  assert.deepEqual(debrisCoverStatus(s,'wreck').crew.map(c=>c.id),[a.id]);
  assert.equal(dueDebrisCover(s,site,b),null);
  s.mission.phase='boarding';
  assert.equal(dueDebrisCover(s,site,a),null);
  assert.deepEqual(debrisCoverStatus(s,'wreck').crew,[]);
});

test('an active crossing, rescue or assigned treatment blocks diversion', () => {
  const {s,site,a}=visit();
  enable(s);
  assert.ok(dueDebrisCover(s, site,a));
  for(const key of ['airlockTraversal','rescue']){
    a[key]={};
    assert.equal(dueDebrisCover(s,site,a),null);
    delete a[key];
  }
  a.medical.bed={x:6,y:5,z:0};
  assert.equal(dueDebrisCover(s,site,a),null);
});
