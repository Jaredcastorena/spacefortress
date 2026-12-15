import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, order, cancelJob } from '../src/simulation.js';
import { createConstructionPlan, constructionPlanAt, constructionPlanStatus, setConstructionPlanEnabled, removeConstructionPlan, updateConstructionPlans } from '../src/construction-plans.js';
import { constructionPlacement } from '../src/construction-placement.js';
import { constructionSpec } from '../src/materials.js';
import { tileAt } from '../src/spatial.js';
import { spill, syncResources, totalResources } from '../src/inventory.js';
import { setPileHold } from '../src/storage.js';
import { settlementSite } from '../src/region.js';

// Focused admission/ownership boundaries; no simulation ticks or synthetic
// job completion is presented as a native construction-duration acceptance.
const digest = s => createHash('sha256').update(JSON.stringify(s)).digest('hex');
const ops = { order };
function fixture() {
  const s = createGame(1091), site = s.sites.surface;
  for (const tile of site.tiles) { if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; tile.drop = null; }
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 16; x++) {
    const tile = tileAt(site, { x, y, z: 0 });
    Object.assign(tile, { terrain: 'ground', building: null, drop: null });
    for (const key of ['deposit', 'verticalLink', 'fire', 'cable', 'pipe', 'waterPipe']) delete tile[key];
  }
  Object.assign(s.crew[0], { site: site.id, x: 14, y: 14, z: 0 });
  syncResources(s);
  return { s, site, tile: tileAt(site, { x: 12, y: 13, z: 0 }), source: tileAt(site, { x: 11, y: 13, z: 0 }) };
}
function plan(f, building = 'floor', material, priority = 3, tile = f.tile) {
  const result = createConstructionPlan(f.s, f.site.id, tile.x, tile.y, building, tile.z, material, priority);
  assert.equal(result.ok, true, result.message); return result.plan;
}
function supply(f, items = { alloy: 20, components: 8 }) { spill(f.source, items); syncResources(f.s); }
function rejectUnchanged(s, action) { const before = digest(s), result = action(); assert.equal(result.ok, false); assert.equal(digest(s), before); }
function addUpper(site) {
  site.levels.push({ z: 1, name: 'Deck 1' });
  for (let y = 0; y < site.size; y++) for (let x = 0; x < site.size; x++) site.tiles.push({ x, y, z: 1, terrain: 'void', building: null, hp: 100, drop: null });
}

test('construction plan admission is atomic, canonical and independent of current supply', () => {
  const f = fixture(), before = digest(f.s);
  assert.equal(constructionPlanAt(f.s, 'surface', 12, 13), null); assert.equal(f.s.constructionPlans, undefined); assert.equal(digest(f.s), before);
  for (const args of [['absent',12,13,'floor'],['surface',12.5,13,'floor'],['surface',12,13,'toString'],['surface',12,13,'floor',1],['surface',12,13,'battery',0,'composite'],['surface',12,13,'floor',0,'wood'],['surface',12,13,'floor',0,undefined,2]]) rejectUnchanged(f.s, () => createConstructionPlan(f.s, ...args));
  const id = f.s.nextId, record = plan(f);
  assert.equal(record.id, `construction-plan-${id}`); assert.equal(f.s.nextId, id + 1); assert.equal(record.material, 'alloy'); assert.equal(record.priority, 3);
  assert.equal(f.s.jobs.length, 0); assert.equal(constructionPlanStatus(f.s, record).state, 'waiting');
  rejectUnchanged(f.s, () => createConstructionPlan(f.s, 'surface', 12, 13, 'wall'));
});

test('construction status is detached and never reserves finite public supplies', () => {
  const f = fixture(); supply(f); const record = plan(f, 'floor', 'composite'), before = digest(f.s), result = constructionPlanStatus(f.s, record);
  assert.equal(result.state, 'ready'); assert.deepEqual(result.cost, constructionSpec('floor', 'composite').cost); assert.equal(result.available.alloy, 20);
  result.cost.alloy = 900; result.available.alloy = 0; result.enabled = false;
  assert.equal(digest(f.s), before); assert.equal(f.source.drop.alloy, 20);
});

test('pending plans need neither current local workers nor field authority', () => {
  const f = fixture(); f.s.crew.forEach(c => { c.health = 0; }); const record = plan(f);
  assert.equal(constructionPlanStatus(f.s, record).code, 'construction_unreachable');
  const remote = Object.values(f.s.sites).find(site => site.id !== 'surface' && settlementSite(site)); assert.ok(remote);
  const target = remote.tiles.find(tile => tile.z === 0 && tile.x > 0 && tile.y > 0);
  Object.assign(target, { terrain: 'ground', building: null, drop: null }); for (const key of ['deposit','fire','verticalLink']) delete target[key];
  const result = createConstructionPlan(f.s, remote.id, target.x, target.y, 'floor'); assert.equal(result.ok, true, result.message);
  assert.equal(constructionPlanStatus(f.s, result.plan).code, 'field_work_unavailable');
});

test('native handoff preserves actual material, cost, priority and cancellation custody', () => {
  const f = fixture(), record = plan(f, 'floor', 'composite', 5), before = totalResources(f.s);
  updateConstructionPlans(f.s, ops); assert.equal(f.s.jobs.length, 0); assert.equal(constructionPlanAt(f.s, 'surface', 12, 13), record); assert.deepEqual(totalResources(f.s), before);
  supply(f); const supplied = totalResources(f.s); updateConstructionPlans(f.s, ops);
  assert.equal(f.s.constructionPlans.plans.length, 0); assert.equal(f.s.jobs.length, 1);
  const job = f.s.jobs[0]; assert.equal(job.material, 'composite'); assert.equal(job.priority, 5); assert.deepEqual(job.cost, constructionSpec('floor','composite').cost); assert.deepEqual(totalResources(f.s), supplied);
  assert.equal(job.sources.reduce((sum, source) => sum + (source.items.alloy || 0), 0), job.cost.alloy);
  cancelJob(f.s, job.id); updateConstructionPlans(f.s, ops); assert.equal(f.s.jobs.length, 0); assert.equal(f.s.constructionPlans.plans.length, 0); assert.deepEqual(totalResources(f.s), supplied);
});

test('competing plans cannot duplicate the same finite paid material', () => {
  const f = fixture(), cost = constructionSpec('floor').cost; supply(f, cost); plan(f); plan(f, 'floor', undefined, 3, tileAt(f.site,{x:13,y:13,z:0}));
  const before = totalResources(f.s); updateConstructionPlans(f.s, ops);
  assert.equal(f.s.jobs.length, 1); assert.equal(f.s.constructionPlans.plans.length, 1); assert.equal(constructionPlanStatus(f.s, f.s.constructionPlans.plans[0]).code, 'construction_supplies'); assert.deepEqual(totalResources(f.s), before);
});

test('public supply holds and actual route changes are retried without taking stock', () => {
  const f = fixture(); supply(f); const record = plan(f); setPileHold(f.s, 'surface', f.source.x, f.source.y, 'alloy', true);
  assert.equal(constructionPlanStatus(f.s, record).available.alloy, 0); updateConstructionPlans(f.s, ops); assert.equal(f.s.jobs.length, 0); assert.equal(f.source.drop.alloy, 20);
  setPileHold(f.s, 'surface', f.source.x, f.source.y, 'alloy', false); f.source.building = 'wall';
  assert.equal(constructionPlanStatus(f.s, record).state, 'waiting'); updateConstructionPlans(f.s, ops); assert.equal(f.s.jobs.length, 0);
  f.source.building = null; updateConstructionPlans(f.s, ops); assert.equal(f.s.jobs.length, 1); assert.equal(f.s.constructionPlans.plans.length, 0);
});

test('unpaid plans do not reserve tiles against native work or credit independent completion', () => {
  const f = fixture(); supply(f); const record = plan(f), direct = order(f.s, 'surface', 12, 13, 'build', 'floor'); assert.equal(direct.ok, true, direct.message);
  assert.equal(constructionPlanStatus(f.s, record).state, 'waiting'); updateConstructionPlans(f.s, ops); assert.equal(f.s.jobs.length, 1); assert.equal(f.s.constructionPlans.plans.length, 1);
  cancelJob(f.s, direct.job.id); f.tile.terrain = 'floor'; // External placement boundary, not native completion evidence.
  updateConstructionPlans(f.s, ops); assert.equal(constructionPlanStatus(f.s, record).state, 'blocked'); assert.equal(f.s.constructionPlans.plans.length, 1);
});

test('pause, resume and removal leave resources and native jobs untouched', () => {
  const f = fixture(); supply(f); const record = plan(f), before = totalResources(f.s);
  assert.equal(setConstructionPlanEnabled(f.s, record.id, false).ok, true); assert.equal(constructionPlanStatus(f.s, record).state, 'paused'); updateConstructionPlans(f.s, ops); assert.equal(f.s.jobs.length, 0);
  assert.equal(setConstructionPlanEnabled(f.s, record.id, true).ok, true); assert.equal(constructionPlanStatus(f.s, record).state, 'ready');
  assert.equal(removeConstructionPlan(f.s, record.id).ok, true); updateConstructionPlans(f.s, ops); assert.equal(f.s.jobs.length, 0); assert.deepEqual(totalResources(f.s), before);
  rejectUnchanged(f.s, () => removeConstructionPlan(f.s, record.id)); rejectUnchanged(f.s, () => setConstructionPlanEnabled(f.s, 'missing', true));
});

test('invalid changed placement blocks a plan without deleting its immutable intent', () => {
  const f = fixture(), record = plan(f); f.tile.deposit = { resource:'ore', remaining:12 };
  const before = structuredClone(record); assert.equal(constructionPlanStatus(f.s, record).state, 'blocked'); updateConstructionPlans(f.s, ops);
  assert.deepEqual(record, before); assert.equal(f.s.jobs.length, 0);
});

test('native placement and plans share stair endpoints and explicit deck addresses', () => {
  const f = fixture(); addUpper(f.site); f.tile.terrain = 'floor'; supply(f);
  const stair = plan(f, 'stairwell'), upper = tileAt(f.site, {...f.tile,z:1}), floor = plan(f, 'floor', undefined, 3, upper);
  assert.equal(constructionPlanAt(f.s, 'surface', 12, 13, 0), stair); assert.equal(constructionPlanAt(f.s, 'surface', 12, 13, 1), floor);
  updateConstructionPlans(f.s, ops); assert.equal(f.s.jobs.length, 1); assert.equal(f.s.jobs[0].building, 'stairwell'); assert.equal(f.s.constructionPlans.plans[0], floor);
  assert.equal(constructionPlanStatus(f.s, floor).code, 'stair_endpoint_reserved'); assert.equal(upper.terrain, 'void');
});

test('native riser ports and both endpoint job claims govern pending plans', () => {
  const f = fixture(); addUpper(f.site); f.tile.terrain = 'floor'; const upper = tileAt(f.site, {...f.tile,z:1}); upper.terrain = 'floor';
  rejectUnchanged(f.s, () => createConstructionPlan(f.s, 'surface', 12, 13, 'powerRiser'));
  f.tile.cable = {hp:100,enabled:true}; upper.cable = {hp:100,enabled:true}; const record = plan(f,'powerRiser');
  f.s.jobs.push({id:'job-claim',site:'surface',x:12,y:13,z:1,kind:'build',building:'waterPipe'});
  assert.equal(constructionPlanStatus(f.s,record).code,'riser_reserved'); assert.equal(constructionPlacement(f.s,'surface',12,13,'powerRiser').ok,false);
});

test('only a corresponding actual native job can remove a pending plan', () => {
  const f = fixture(), record = plan(f);
  for (const callback of [() => ({ok:true}), () => ({ok:true,job:{kind:'build',site:'surface',x:12,y:13,z:0,building:'floor',material:'alloy'}}), () => ({ok:false})]) updateConstructionPlans(f.s,{order:callback});
  assert.equal(f.s.constructionPlans.plans[0], record); assert.equal(f.s.jobs.length, 0);
  supply(f); const direct = order(f.s, 'surface', 12, 13, 'build', 'floor'); assert.equal(direct.ok, true);
  updateConstructionPlans(f.s, {order:()=>direct}); assert.equal(f.s.constructionPlans.plans[0], record);
});

test('construction retries are bounded and rotate through enabled plans', () => {
  const f = fixture(); for(let x=10;x<16;x++)plan(f,'floor',undefined,3,tileAt(f.site,{x,y:12,z:0}));
  const seen=[]; const callback=(s,site,x)=>{seen.push(x);return {ok:false};};
  updateConstructionPlans(f.s,{order:callback}); assert.equal(seen.length,4);
  f.s.tick=2; updateConstructionPlans(f.s,{order:callback}); assert.equal(seen.length,8); assert.equal(new Set(seen).size,6);
  f.s.constructionPlans.plans.forEach(record=>{record.enabled=false;}); updateConstructionPlans(f.s,{order:callback}); assert.equal(seen.length,8);
});
