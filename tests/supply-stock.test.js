import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, loadFreight, startSupplyRun } from '../src/simulation.js';
import { RESOURCES } from '../src/data.js';
import { quantity, initializeStorage } from '../src/inventory.js';
import { constructionResources, reachableConstructionSupplyLocations } from '../src/construction.js';
import { departureTarget, planDeparture } from '../src/preflight.js';
import { SUPPLY_RESOURCE_ORDER, supplyPolicyPreview } from '../src/supply-stock.js';
import { tileAt, horizontalNeighbors } from '../src/spatial.js';
import { storeLots } from '../src/food-lots.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Accounting fixtures deliberately isolate owners; they are not ordinary
// colony/endurance evidence and do not grant resources to an acceptance run.
const game = () => createGame(74219, { regionSchema: 2 });
const policy = (extra = {}) => ({ site: 'wreck', crewIds: ['crew-2', 'crew-4'], targets: { alloy: 30 }, homeReserve: {}, ...extra });
const at = (site, x, y, z = 0) => tileAt(site, { x, y, z });
const pos = tile => ({ x: tile.x, y: tile.y, z: tile.z });
function clearLocal(site) {
  for (const tile of site.tiles) {
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
  }
}
function depot(site, x, y, items, z = 0) {
  const t = at(site, x, y, z); t.building = 'stockpile'; t.terrain = 'ground'; initializeStorage(t); t.stock = items; return t;
}
function freightJob(id, site, kind, sources, materials) {
  return { id, site, kind, cost: { alloy: 99 }, sources: sources.map(items => ({ x: 4, y: 11, z: 0, kind: 'freight', items })), materials };
}

test('resource priority is complete and original stock protects the native service gap', () => {
  assert.deepEqual([...SUPPLY_RESOURCE_ORDER].sort(), [...RESOURCES].sort());
  const s = game(), preview = supplyPolicyPreview(s, policy({ targets: { air: 2, food: 2, water: 2, components: 1 } }));
  assert.deepEqual(preview.manifest, { air: 2, food: 2, water: 2, components: 1 });
  assert.equal(preview.serviceGap.air, 10); assert.equal(preview.serviceGap.food, 2); assert.equal(preview.serviceGap.fuel, 2);
  assert.equal(preview.free, 18); assert.equal(preview.blocked, null);
});

test('shared departure target is pure and retains paid first-landing kit and suit margin', () => {
  const s = game(), crew = ['crew-2', 'crew-4'].map(id => s.crew.find(c => c.id === id));
  crew[0].oxygen = 30;
  const before = serialize(s), target = departureTarget(s, 'solar', crew);
  assert.equal(serialize(s), before); assert.equal(target.alloy, 6); assert.equal(target.components, 2);
  assert.equal(target.food, 2); assert.ok(target.air > 10); assert.equal(target.air, Math.ceil(target.air));
  planDeparture(s, 'solar', crew); assert.deepEqual(s.departure.target, target);
  target.air = 0; assert.ok(s.departure.target.air > 10);
});

test('available stock and stock-bound claims count once while consumptive owners stay excluded', () => {
  const s = game(), site = s.sites.wreck; clearLocal(site);
  const dock = site.tiles.find(t => t.building === 'dock'), stock = depot(site, 5, 10, { alloy: 2 });
  dock.imports = { alloy: 10 }; at(site, 6, 10).drop = { alloy: 5 };
  Object.assign(s.crew[0], { site: 'wreck', carry: null, intent: { type: 'haul', source: 'imports', target: pos(dock), items: { alloy: 3 }, destination: { kind: 'stock', target: pos(stock) } } });
  Object.assign(s.crew[1], { site: 'wreck', carry: { alloy: 4 }, delivery: { kind: 'stock', target: pos(stock) }, intent: { type: 'haul', items: { alloy: 90 }, destination: { kind: 'stock', target: pos(stock) } } });
  Object.assign(s.crew[3], { site: 'wreck', carry: { alloy: 3 }, delivery: { kind: 'job', job: 'job-consume' }, intent: null });
  s.jobs.push(freightJob('job-consume', 'wreck', 'build', [{ alloy: 4 }], { alloy: 2 }));
  at(site, 7, 10).machine = { input: { alloy: 30 }, batch: { alloy: 40 }, output: { alloy: 50 } };
  s.shuttle.freight = { alloy: 1 }; s.shuttle.supplies.alloy = 2;
  const preview = supplyPolicyPreview(s, policy());
  assert.equal(preview.localAvailable.alloy, 14); assert.equal(preview.localStockTransit.alloy, 7);
  assert.equal(preview.inboundFreight.alloy, 0); assert.equal(preview.effectiveStock.alloy, 21);
});

test('unload sources, staging and exact-job carries replace aboard freight without counting the request', () => {
  const s = game(), site = s.sites.wreck; clearLocal(site);
  site.tiles.find(t => t.building === 'dock').imports = { alloy: 2 };
  const job = freightJob('job-unload', 'wreck', 'unloadCargo', [{ alloy: 3 }], { alloy: 4 }); s.jobs.push(job);
  Object.assign(s.crew[0], { site: 'wreck', carry: { alloy: 5 }, delivery: { kind: 'job', job: job.id } });
  s.supplyRun = { site: 'wreck', phase: 'unloading', jobId: job.id, items: { alloy: 99 } };
  s.shuttle.freight = { alloy: 1 };
  let preview = supplyPolicyPreview(s, policy());
  assert.equal(preview.inboundFreight.alloy, 12); assert.equal(preview.effectiveStock.alloy, 14);
  s.supplyRun.phase = 'interrupted';
  assert.equal(supplyPolicyPreview(s, policy()).inboundFreight.alloy, 12, 'surviving native unloading still commits real cargo');
  s.jobs = s.jobs.filter(j => j !== job);
  assert.equal(supplyPolicyPreview(s, policy()).inboundFreight.alloy, 0, 'cancelled run and unassigned carry do not promise delivery');
});

test('owned loading and bounded aboard quantities count only while their trip promises delivery', () => {
  const s = game(), site = s.sites.wreck; clearLocal(site);
  const job = freightJob('job-load', 'surface', 'loadCargo', [{ alloy: 3 }], { alloy: 4 }); s.jobs.push(job);
  Object.assign(s.crew[0], { carry: { alloy: 5 }, delivery: { kind: 'job', job: job.id } });
  s.supplyRun = { site: 'wreck', phase: 'loading', jobId: job.id, items: { alloy: 12 } };
  assert.equal(supplyPolicyPreview(s, policy()).inboundFreight.alloy, 12);
  s.jobs = []; s.crew[0].carry = null; s.crew[0].delivery = null;
  s.shuttle.freight = { alloy: 12, food: 6 }; s.supplyRun.items = { alloy: 10 }; s.supplyRun.jobId = null;
  for (const phase of ['preparing', 'outbound', 'unloading']) {
    s.supplyRun.phase = phase; const preview = supplyPolicyPreview(s, policy());
    assert.equal(preview.inboundFreight.alloy, 10); assert.equal(preview.inboundFreight.food, 0);
  }
  for (const phase of ['returning', 'complete', 'interrupted', 'cancelled']) {
    s.supplyRun.phase = phase; assert.equal(supplyPolicyPreview(s, policy()).inboundFreight.alloy, 0);
  }
});

test('reserves and loaded service supplies bound the priority-filled partial manifest', () => {
  const s = game(), site = s.sites.surface; clearLocal(site);
  depot(site, 8, 10, { air: 30, food: 10, fuel: 8, water: 20, alloy: 15 });
  s.shuttle.supplies = { air: 5, food: 1, fuel: 1 };
  const p = policy({ targets: { air: 5, food: 5, water: 5, fuel: 5, alloy: 10 }, homeReserve: { air: 7, food: 3, fuel: 2, water: 4 } });
  const preview = supplyPolicyPreview(s, p);
  assert.equal(preview.exportable.air, 18); assert.equal(preview.exportable.food, 6); assert.equal(preview.exportable.fuel, 5); assert.equal(preview.exportable.water, 16);
  assert.deepEqual(preview.manifest, { air: 5, food: 5, water: 5, fuel: 3 }); assert.equal(quantity(preview.manifest), 18);
  s.shuttle.supplies = { air: 100, food: 100, fuel: 100 };
  const loaded = supplyPolicyPreview(s, p);
  assert.equal(loaded.homeReachable.air, 30); assert.equal(loaded.serviceGap.air, 0); assert.equal(loaded.exportable.air, 23);
});

test('discrete-only partial capacity blocks honestly and never creates fractional or tiny shipments', () => {
  const s = game(); clearLocal(s.sites.surface); depot(s.sites.surface, 8, 10, { tools: 2 });
  s.shuttle.freight = { alloy: 17.5 };
  let preview = supplyPolicyPreview(s, policy({ targets: { tools: 2 } }));
  assert.equal(preview.free, .5); assert.deepEqual(preview.manifest, {}); assert.equal(preview.blocked, 'freight_capacity');
  s.shuttle.freight = { alloy: 16.5 };
  preview = supplyPolicyPreview(s, policy({ targets: { tools: 2 } })); assert.deepEqual(preview.manifest, { tools: 1 });
  s.shuttle.freight = {}; depot(s.sites.surface, 8, 10, { alloy: 2 });
  preview = supplyPolicyPreview(s, policy({ targets: { alloy: 1e-10 } })); assert.deepEqual(preview.manifest, {}); assert.equal(preview.blocked, 'target_met');
});

test('target stock and home-reserve blocks are separate from full shuttle capacity', () => {
  const s = game(), dock = s.sites.wreck.tiles.find(t => t.building === 'dock'); dock.imports = { alloy: 3 };
  assert.equal(supplyPolicyPreview(s, policy({ targets: { alloy: 3 } })).blocked, 'target_met');
  assert.equal(supplyPolicyPreview(s, policy({ homeReserve: { alloy: 1000 } })).blocked, 'home_reserve');
  s.shuttle.freight = { alloy: 18 };
  assert.equal(supplyPolicyPreview(s, policy()).blocked, 'freight_capacity');
});

test('home exportability and native loading share the same blocked source route', () => {
  const s = game(), site = s.sites.surface; clearLocal(site); const stock = depot(site, 8, 10, { alloy: 10 });
  for (const p of horizontalNeighbors(pos(stock))) { const tile = tileAt(site, p); tile.building = 'wall'; tile.hp = 100; }
  assert.equal(constructionResources(s).alloy, 10, 'site-wide stock remains physical');
  assert.equal(reachableConstructionSupplyLocations(s, 'surface', 16, 11).length, 0);
  assert.equal(supplyPolicyPreview(s, policy()).homeReachable.alloy, 0);
  const before = serialize(s); assert.equal(loadFreight(s, { alloy: 1 }).ok, false); assert.equal(serialize(s), before);
});

test('same-coordinate stock and incoming claims retain their declared floor', () => {
  const s = game(), remote = s.sites.wreck; clearLocal(remote);
  const upper = remote.tiles.map(tile => ({ ...structuredClone(tile), z: 1 }));
  remote.levels.push({ z: 1, name: 'Accounting upper floor' }); remote.tiles.push(...upper);
  const stock = depot(remote, 5, 10, { alloy: 7 }, 1);
  Object.assign(s.crew[0], { site: 'wreck', carry: { alloy: 3 }, delivery: { kind: 'stock', target: { x: 5, y: 10, z: 0 } }, intent: null });
  let preview = supplyPolicyPreview(s, policy()); assert.equal(preview.localAvailable.alloy, 7); assert.equal(preview.localStockTransit.alloy, 0);
  s.crew[0].delivery.target = pos(stock);
  preview = supplyPolicyPreview(s, policy()); assert.equal(preview.localAvailable.alloy, 7); assert.equal(preview.localStockTransit.alloy, 3);
  const home = s.sites.surface; clearLocal(home); const homeUpper = home.tiles.map(tile => ({ ...structuredClone(tile), z: 1 }));
  home.levels.push({ z: 1, name: 'Unconnected upper floor' }); home.tiles.push(...homeUpper); depot(home, 8, 10, { alloy: 9 }, 1);
  assert.equal(constructionResources(s).alloy, 9); assert.equal(supplyPolicyPreview(s, policy()).homeReachable.alloy, 0);
});

test('food claims, current spoilage quantities and native metadata remain untouched by previews', () => {
  const s = game(), site = s.sites.wreck; clearLocal(site);
  const dock = site.tiles.find(t => t.building === 'dock'), stock = depot(site, 5, 10, {});
  dock.imports = { food: 4 }; storeLots(dock.imports, [{ amount: 4, age: 1500 }]);
  Object.assign(s.crew[0], { site: 'wreck', carry: null, intent: { type: 'haul', source: 'imports', target: pos(dock), items: { food: 1 }, destination: { kind: 'stock', target: pos(stock) } } });
  const before = serialize(s), preview = supplyPolicyPreview(s, policy({ targets: { food: 5 } }));
  assert.equal(preview.localAvailable.food, 3); assert.equal(preview.localStockTransit.food, 1); assert.equal(preview.effectiveStock.food, 4);
  assert.equal(preview.deficit.food, 1); assert.equal(serialize(s), before); assert.equal(Object.hasOwn(preview.localAvailable, '_food'), false);
});

test('previews are detached, event-free and RNG/save neutral, and expose native crew rejection', () => {
  const s = game(), p = policy(); startRecording(s);
  const before = serialize(s), recording = exportRecording(s), preview = supplyPolicyPreview(s, p);
  preview.localAvailable.alloy = 999; preview.homeReachable.alloy = 999; preview.manifest.alloy = 999;
  assert.notEqual(supplyPolicyPreview(s, p).homeReachable.alloy, 999);
  assert.equal(serialize(s), before); assert.equal(exportRecording(s), recording);
  s.crew.find(c => c.id === 'crew-2').life.policy = 'rest';
  assert.equal(supplyPolicyPreview(s, p).blocked, 'crew_unavailable');
});

function withoutServiceResource(resource) {
  const s = game();
  for (const tile of s.sites.surface.tiles) for (const kind of ['stock', 'drop', 'imports']) if (tile[kind]) {
    delete tile[kind][resource];
    if (resource === 'food') delete tile[kind]._food;
  }
  const site = ['alloy', 'components'].includes(resource) ? 'solar' : 'wreck';
  s.flags.salvageReturned = true;
  return { s, p: policy({ site, targets: { water: 1 } }) };
}

for (const resource of ['fuel', 'food', 'air', 'alloy', 'components']) test(`automatic manifest waits for paid departure ${resource}`, () => {
  const { s, p } = withoutServiceResource(resource), before = serialize(s), preview = supplyPolicyPreview(s, p);
  assert.ok(quantity(preview.manifest) > 0, 'other exportable cargo does not fund the absent departure resource');
  assert.ok(preview.serviceGap[resource] > preview.homeReachable[resource]);
  assert.equal(preview.blocked, 'departure_supplies');
  assert.equal(serialize(s), before, 'the blocked assessment does not reserve or consume cargo');
  const crew = p.crewIds.map(id => s.crew.find(c => c.id === id));
  s.shuttle.supplies[resource] = departureTarget(s, p.site, crew)[resource];
  const funded = supplyPolicyPreview(s, p);
  assert.equal(funded.serviceGap[resource], 0); assert.equal(funded.homeReachable[resource], 0);
  assert.equal(funded.blocked, null, 'already-loaded service stores can fund the missing departure resource');
});

for (const difference of [5e-9, 2e-8]) test(`automatic departure service funding uses native tolerance ${difference}`, () => {
  const { s, p } = withoutServiceResource('air');
  depot(s.sites.surface, 8, 10, { air: 1, food: 10, fuel: 10, water: 10 });
  s.shuttle.supplies.air = 9 - difference;
  const preview = supplyPolicyPreview(s, p);
  assert.ok(quantity(preview.manifest) > 0);
  assert.equal(preview.blocked, difference < 1e-8 ? null : 'departure_supplies');
});

test('automatic departure service guard leaves manual finite supply admission unchanged', () => {
  const { s, p } = withoutServiceResource('air');
  assert.equal(supplyPolicyPreview(s, p).blocked, 'departure_supplies');
  assert.equal(startSupplyRun(s, p.site, p.crewIds, { water: 1 }).ok, true);
  assert.equal(s.supplyRun.phase, 'loading'); assert.equal(s.shuttle.supplies.air || 0, 0);
});
