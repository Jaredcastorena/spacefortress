import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, serialize, deserialize } from '../src/simulation.js';
import { createAgentInterface, controlBindings, executeAction } from '../src/controls.js';
import { supplyPolicyBudget } from '../src/supply-stock.js';
import { validateSupplyPolicies } from '../src/supply-policy-persistence.js';
import { configureSupplyPolicy } from '../src/supply-policies.js';
import { dispatchDemand } from '../src/dispatch-demand.js';
import { lifeSupportSupplyDemand } from '../src/workshop-supplies.js';
import { initializeStorage, totalResources, add, extract } from '../src/inventory.js';
import { inputBatchesWanted } from '../src/production.js';
import { systemFor, startRecording, stopRecording, exportRecording } from '../src/telemetry.js';

const digest = s => createHash('sha256').update(serialize(s)).digest('hex');
const fresh = () => createGame(74219, { regionSchema: 2 });
const command = (s, id, args) => {
  const r = executeAction(s, id, args, 'player');
  assert.equal(r.ok, true, r.message);
  return r;
};
const configure = 'supply.policy.configure';
const schedule = { site: 'wreck', crewIds: ['crew-2','crew-4'], targets: { air: 25, food: 2 }, homeReserve: { air: 30, food: 8 }, interval: 60, enabled: true };
const option = { ...schedule, prepareNext: true };
const policy = s => s.supplyPolicies.orders[0];

test('advance preparation is optional, strict and shared by players and agents across reload', () => {
  const s = fresh(), copy = deserialize(serialize(s)), api = createAgentInterface(() => copy);
  const bind = controlBindings(() => s);
  const { site, crewIds, targets, homeReserve, interval, enabled } = schedule;
  const args = [site, crewIds, targets, homeReserve, interval, enabled, false, undefined, undefined];
  const before = digest(s);
  for (const bad of ['true', 1, null, {}, []]) {
    assert.equal(executeAction(s, configure, { ...schedule, prepareNext: bad }, 'test').ok, false);
    assert.equal(configureSupplyPolicy(s, ...args, bad).ok, false);
    assert.equal(digest(s), before);
  }
  startRecording(s);
  assert.ok(bind.configureSupplyPolicy(s, ...args, true).ok);
  assert.ok(api.act(configure, { ...option, includeConstruction: false }).ok);
  assert.equal(digest(copy), digest(s));
  assert.equal(policy(s).prepareNext, true);
  assert.ok(!Object.hasOwn(policy(s), 'haulWait') && !Object.hasOwn(policy(s), 'returnPlan'));
  assert.equal(digest(deserialize(serialize(s))), digest(s));
  assert.ok(exportRecording(s).trim().split('\n').map(JSON.parse).some(row =>
    row.event?.id === 'supply.policy.configured' && row.event.next.prepareNext === true));
  stopRecording(s);
  command(s, configure, schedule);
  command(copy, configure, { ...schedule, prepareNext: false });
  assert.equal(digest(copy), digest(s));
  assert.equal(Object.hasOwn(policy(s), 'prepareNext'), false);
});

test('preparation stays on its canonical order and cannot enter through old saves or hidden fields', async () => {
  const s = fresh();
  command(s, configure, { ...option, haulWait: 12, returnPlan: { targets: { ore: 6 }, reserve: { ore: 1 } } });
  assert.equal(digest(deserialize(serialize(s))), digest(s));
  // A genuine older schedule reaches this validator without modern calendar fields.
  const { readFileSync } = await import('node:fs');
  const { gunzipSync } = await import('node:zlib');
  const bytes = gunzipSync(readFileSync(new URL('./fixtures/supply-surplus-schema115.json.gz', import.meta.url)));
  const old = JSON.parse(bytes);
  assert.equal(old.version, 115);
  policy(old).prepareNext = true;
  assert.throws(() => deserialize(serialize(old)), /Legacy save contains supply policy preparation/);
  const earlier = structuredClone(s);
  earlier.version = 116;
  delete policy(earlier).haulWait;
  assert.throws(() => validateSupplyPolicies(earlier), /Legacy save contains supply policy preparation/);
  for (const version of [143, 144])
    assert.throws(() => deserialize(serialize({ ...s, version })), /supply policy/i);
  for (const value of [false, 1, 'true', null]) {
    const bad = structuredClone(s);
    policy(bad).prepareNext = value;
    assert.throws(() => validateSupplyPolicies(bad), /supply policy/);
  }
  for (const mutation of [
    t => { t.prepareNext = true; }, t => { t.crew[0].prepareNext = true; },
    t => { policy(t)['prepare_next'] = true; }, t => { t.shadow = policy(t); },
    t => { policy(t)[Symbol('prepareNext')] = true; },
    t => Object.defineProperty(policy(t), 'prepareNext', { get() { throw Error('invoked'); } }),
  ]) {
    const t = structuredClone(s);
    mutation(t);
    assert.throws(() => validateSupplyPolicies(t), /supply policy/);
  }
});

// Isolate production forecasts from a full journey. Use an actual current
// order, then represent a shuttle with its first 18 units aboard.
function away() {
  const s = fresh(), home = s.sites.surface, depot = at(home,8,10), farm = at(home,7,9);
  command(s, 'production.order', { site:'surface', x:7, y:9, z:0, mode:'dispatch', limit:0 });
  command(s, configure, option);
  const p = policy(s);
  const run = s.supplyRun = { id:'supply-9', phase:'outbound', crewIds:[...p.crewIds], site:p.site, jobId:null, items:{air:18} };
  s.mission = { site:p.site, phase:'outbound', crew:[...p.crewIds], capacity:18, returnFuel:1, cargo:{} };
  p.runId = run.id;
  s.shuttle.freight = extract(depot.stock, run.items);
  s.shuttle.supplies = extract(depot.stock, {fuel:1, air:9});
  const install = (x, building) => {
    const tile = at(home, x, 8);
    Object.assign(tile,{building,terrain:'floor',hp:100,powered:true});
    delete tile.machine;
    initializeStorage(tile);
    command(s,'production.order',{site:'surface', x, y:8, z:0, mode:building==='atmosphere'?'air':'dispatch', limit:0});
    return tile;
  };
  const air = install(8,'atmosphere'), fuel = install(9,'fuelSynthesizer');
  return { s, p, run, home, depot, farm, air, fuel };
}

test('a full current hold credits its real outbound cargo and protects fuel for the return leg', () => {
  const {s,p,air,farm,fuel,run} = away();
  const inputs = digest(s), stock = totalResources(s);
  assert.equal(supplyPolicyBudget(s,p).free,0);
  const a = dispatchDemand(s,air), f = dispatchDemand(s,fuel), food = dispatchDemand(s,farm);
  assert.deepEqual(a.nextTrip, {runId:run.id,site:'wreck',phase:'outbound',returnFuel:1,inbound:0});
  assert.deepEqual([a.busy,a.service,a.cargo,a.reserve,a.target], [true,1,7,30,38]);
  assert.deepEqual([food.service,food.cargo,food.reserve,food.target],[2,2,8,12]);
  assert.equal(f.service,2);
  assert.equal(supplyPolicyBudget(s,p).serviceGap.fuel,1);
  assert.equal(a.activeService,undefined);
  a.nextTrip.returnFuel=99;
  assert.equal(dispatchDemand(s,air).nextTrip.returnFuel,1);
  assert.deepEqual(totalResources(s),stock);
  assert.equal(digest(s),inputs);
  assert.equal(systemFor('tile',['derived','production','dispatchDemand','nextTrip','phase']),'flight_preparation');
});

test('the next load follows actual custody at the dock and never counts a reserved job twice', () => {
  const {s,run,air,p} = away();
  run.phase='unloading';
  s.mission.phase='working';
  const arrival = {id:'job-10',site:'wreck',kind:'unloadCargo',sources:[{items:s.shuttle.freight}],materials:{},cost:{air:18}};
  run.jobId=arrival.id;
  s.shuttle.freight={};
  s.jobs.push(arrival);
  assert.equal(dispatchDemand(s,air).cargo,7);
  add(arrival.materials,extract(arrival.sources[0].items,{air:6}));
  assert.equal(dispatchDemand(s,air).cargo,7);
  p.targets={air:18};
  assert.equal(dispatchDemand(s,air).policyId,null);
  p.targets={air:19};
  assert.equal(dispatchDemand(s,air).cargo,1);
});

test('a real incoming return parcel reduces next-trip production once, without double-credit at life support', () => {
  const {s,run,p,air,depot} = away();
  p.targets={air:20};
  run.phase='returning';
  s.mission.phase='returning';
  s.mission.returnFuel=0;
  run.returnFreight={items:{air:7}};
  s.shuttle.freight=extract(depot.stock,{air:4});
  command(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'air',minimum:160});
  const d=dispatchDemand(s,air);
  assert.equal(d.nextTrip.inbound,4);
  assert.equal(d.transit,4);
  assert.equal(d.missing,d.target-4);
  const demand=lifeSupportSupplyDemand(s,'surface',air);
  assert.equal(demand.coverage.inbound,4);
  assert.equal(demand.available,4);
  assert.equal(demand.missing,demand.requests+d.target-4);
});

test('an opted-in farm can request work while away and stops when the shipment is covered or paused', () => {
  const {s,home,p,farm,run} = away();
  command(s,'depot.reserve',{site:'surface',x:8,y:10,z:0,resource:'food',minimum:24});
  assert.equal(dispatchDemand(s,farm).missing,12);
  assert.equal(inputBatchesWanted(s,home,farm),2);
  for (const change of [{enabled:false}, {prepareNext:false}, {runId:'other'}, {targets:{air:18}}]) {
    const before = { ...p };
    Object.assign(p, change);
    assert.equal(dispatchDemand(s,farm).nextTrip,undefined);
    assert.equal(inputBatchesWanted(s,home,farm),0);
    Object.assign(p,before);
  }
  run.phase='preparing';
  s.mission=null;
  assert.equal(dispatchDemand(s,farm).nextTrip,undefined);
  assert.ok(dispatchDemand(s,farm).activeService);
});

test('while a shipment is away the home processor can queue and pay for the next batch', async () => {
  const { scheduleProduction, operateMachine, productionBlock } = await import('../src/production.js');
  const { order } = await import('../src/simulation.js');
  const { positionOf, horizontalNeighbors } = await import('../src/spatial.js');
  const { s, p, home, air, depot } = away();
  command(s, 'depot.reserve', {site:'surface',x:8,y:10,z:0,resource:'air',minimum:160});
  add(air.machine.input, extract(depot.stock, {water:1}));
  const original = JSON.stringify([s.supplyRun,s.shuttle,s.mission]);
  const before = totalResources(s);
  air.powered = false;
  assert.equal(productionBlock(s,home,air),'No power');
  air.powered = true;
  scheduleProduction(s,order);
  const job = s.jobs.find(j => j.kind === 'operate' && j.building === 'atmosphere');
  assert.ok(job);
  const cell = horizontalNeighbors(positionOf(air)).find(c => !at(home,c.x,c.y).building);
  assert.ok(cell);
  const worker = Object.assign(s.crew[0],cell,{job:job.id});
  job.worker = worker.id;
  operateMachine(s,worker,job,home,null);
  assert.equal(air.machine.batch.water,1);
  assert.equal(dispatchDemand(s,air).promised,10);
  command(s,'supply.policy.enable',{policy:p.id,enabled:false});
  assert.equal(dispatchDemand(s,air).nextTrip,undefined);
  for(let i=0;i<60 && s.jobs.includes(job);i++) operateMachine(s,worker,job,home,null);
  assert.equal(air.machine.completed,1);
  assert.equal(air.machine.output.air,10);
  assert.equal(totalResources(s).air,before.air+10);
  assert.equal(totalResources(s).water,before.water-1);
  assert.equal(JSON.stringify([s.supplyRun,s.shuttle,s.mission]),original);
});
