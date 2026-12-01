import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, pathTo, order } from '../src/simulation.js';
import { tileAt } from '../src/spatial.js';
import { haul, spillStorage } from '../src/industry.js';
import { add, extract, initializeStorage, totalResources } from '../src/inventory.js';
import { typedFood } from '../src/food-lots.js';
import { packagedAir, packagedIce, packagedWater } from '../src/packaged-water.js';
import { inputBatchesWanted, scheduleProduction, operateMachine, productionEligibility, setProductionOrder, setProductionRecipe } from '../src/production.js';
import { startRecording, exportRecording } from '../src/telemetry.js';
import { productionConditionStock, productionConditionsStatus, productionConditionsMet, setProductionConditions, cancelUnmetProductionPickup } from '../src/production-conditions.js';

const pos = tile => ({ x: tile.x, y: tile.y, z: tile.z });
const rule = (resource, operator, amount) => ({ resource, operator, amount });
const records = s => exportRecording(s).trim().split('\n').map(JSON.parse);
const events = (s, id) => records(s).filter(row => row.event?.id === id).map(row => row.event);
function fixture(building = 'refinery') {
  const s = createGame(), site = s.sites.surface;
  s.jobs = [];
  for (const tile of site.tiles) {
    if (tile.machine) Object.assign(tile.machine, { enabled: false, input: {}, output: {}, batch: {} });
    if (tile.stock) tile.stock = {};
    if (tile.imports) tile.imports = {};
    tile.drop = null;
  }
  for (const c of s.crew) {
    c.intent = c.carry = c.delivery = c.job = null;
    Object.assign(c, { x: 8, y: 8, z: 0 }); c.labors.hauling = true;
  }
  const machine = at(site, 13, 10), depot = at(site, 8, 10), other = at(site, 12, 11);
  machine.building = building; machine.hp = 100; machine.powered = true; delete machine.machine; initializeStorage(machine);
  other.building = 'stockpile'; other.hp = 100; initializeStorage(other);
  return { s, site, machine, depot, other, c: s.crew[0] };
}
const configure = (f, conditions) => setProductionConditions(f.s, f.site.id, f.machine.x, f.machine.y, conditions, f.machine.z);
const status = f => productionConditionsStatus(f.s, f.site.id, f.machine.x, f.machine.y, f.machine.z);
const stock = f => productionConditionStock(f.s, f.site.id, f.machine);
const claim = (source, destination, items, kind = 'stock') => ({ type: 'haul', target: pos(source), source: kind, items, destination });
const input = tile => ({ kind: 'input', target: pos(tile) });
function completeHaul(f) {
  for (let n = 0; n < 40 && (f.c.intent || f.c.carry); n++) haul(f.s, f.c, f.site, pathTo);
  assert.equal(f.c.intent, null, 'pickup resolves within forty calls');
  assert.equal(f.c.carry, null, 'delivery resolves within forty calls');
}

test('configuration is exact, detached, atomic and restricted to actual staffed machine owners', () => {
  const f = fixture(), selected = [rule('ore', 'at_least', 1), rule('ore', 'below', 5)];
  assert.equal(configure(f, selected).ok, true); selected[0].amount = 99;
  assert.equal(status(f).conditions[0].amount, 1);
  const symbol = [rule('ore', 'below', 5)]; symbol[Symbol('shadow')] = true;
  const hidden = rule('ore', 'below', 5); Object.defineProperty(hidden, 'shadow', { value: 1 });
  const getter = { ...rule('ore', 'below', 5) }; Object.defineProperty(getter, 'amount', { enumerable: true, get: () => 5 });
  const before = JSON.stringify(f.s);
  for (const invalid of [null, undefined, {}, new Array(1), symbol, [hidden], [getter],
    [rule('ore', 'equal', 1)], [rule('unknown', 'below', 1)], [rule('ore', 'below', Infinity)],
    [rule('ore', 'below', -1)], [rule('ore', 'below', 1000001)], [rule('tools', 'at_least', .5)],
    [rule('keepsakes', 'below', .5)], [rule('ore', 'below', 1), rule('ore', 'below', 2)],
    Array.from({ length: 9 }, (_, n) => rule('ore', 'below', n))]) {
    assert.equal(configure(f, invalid).ok, false); assert.equal(JSON.stringify(f.s), before);
  }
  for (const building of ['stockpile', 'scrubber', 'solar']) {
    f.machine.building = building;
    assert.equal(configure(f, []).ok, false); assert.equal(status(f), null);
  }
  assert.equal(setProductionConditions(f.s, 'missing', 13, 10, []).ok, false);
  f.machine.building = 'refinery'; assert.equal(configure(f, []).ok, true);
  assert.deepEqual(status(f), { conditions: [], met: true, committed: false });
});

test('raw thresholds are AND conditions with no hidden tolerance; queries do not mutate state', () => {
  const f = fixture(); f.depot.stock.ore = 1 - 1e-10;
  configure(f, [rule('ore', 'at_least', 1), rule('ore', 'below', 1)]);
  const before = JSON.stringify(f.s), first = status(f);
  assert.deepEqual(first.conditions.map(r => r.met), [false, true]); assert.equal(first.met, false);
  first.conditions[0].amount = 0; assert.equal(JSON.stringify(f.s), before);
  f.depot.stock.ore = 1;
  assert.deepEqual(status(f).conditions.map(r => r.met), [true, false]);
  assert.equal(productionConditionsMet(f.s, 'surface', f.machine), false);
  configure(f, [rule('ore', 'at_least', .5), rule('ore', 'below', 2)]); assert.equal(status(f).met, true);
});

test('stock includes all declared physical floors and outputs but excludes foreign and committed stores', () => {
  const f = fixture(); f.site.levels.push({ z: 7, name: 'Upper deck' });
  f.site.tiles.push(...f.site.tiles.map(tile => ({ ...structuredClone(tile), z: 7 })));
  const upper = tileAt(f.site, { ...pos(f.depot), z: 7 }); upper.stock = { ore: 7 };
  f.depot.stock = { ore: 2 }; f.other.drop = { ore: 3 }; f.machine.machine.input = { ore: 5 };
  f.machine.machine.output = { ore: 11 }; f.machine.machine.batch = { ore: 99 };
  const dock = at(f.site, 6, 10); dock.building = 'dock'; dock.imports = { ore: 13 };
  const sanitary = at(f.site, 9, 10); sanitary.building = 'sanitary'; sanitary.sanitary = { output: { ore: 17 } };
  const another = at(f.site, 10, 10); another.building = 'refinery'; initializeStorage(another);
  another.machine.input = { ore: 999 }; another.machine.batch = { ore: 999 }; another.machine.output = { ore: 19 };
  f.s.jobs.push({ sources: [{ items: { ore: 999 } }], materials: { ore: 999 } });
  f.s.shuttle.cargo = { ore: 999 }; f.c.possessions.inventory = { ore: 999 }; f.c.medical.openedFood = { ore: 999 };
  f.s.sites.foreign = { ...f.site, id: 'foreign', tiles: [{ ...f.depot, stock: { ore: 999 } }] };
  assert.equal(stock(f).ore, 77);
  configure(f, [rule('ore', 'at_least', 77)]); assert.equal(status(f).committed, true);
});

test('consumptive claims are capped by their physical source while own-input and stock claims remain counted', () => {
  const f = fixture(); f.depot.stock = { ore: 10 }; const [a, b, c, d] = f.s.crew;
  a.intent = claim(f.depot, input(f.machine), { ore: 4 });
  b.intent = claim(f.depot, { kind: 'stock', target: pos(f.other) }, { ore: 3 });
  c.intent = claim(f.depot, input(at(f.site, 7, 9)), { ore: 2 });
  assert.equal(stock(f).ore, 8);
  c.intent.items.ore = 50; assert.equal(stock(f).ore, 0);
  c.intent.target.z = 7; assert.equal(stock(f).ore, 10);
  c.intent.target = { ...pos(f.depot), site: 'foreign' }; assert.equal(stock(f).ore, 10);
  c.intent = { type: 'salvage', target: pos(f.other), items: { ore: 2 } }; f.other.drop = { ore: 5 };
  assert.equal(stock(f).ore, 13);
  c.health = 0; assert.equal(stock(f).ore, 15);
  if (d) { d.site = 'foreign'; d.carry = { ore: 99 }; }
  assert.equal(stock(f).ore, 15);
});

test('personal tool and keepsake pickups subtract only identities physically at that source', () => {
  const f = fixture(), tool = { id: 'item-900', maker: 'crew-0', kind: 'mining_tool', material: 'composite', quality: 1, condition: 31.5, created: 0 };
  const keepsake = { id: 'item-901', maker: 'crew-0', style: 'crystal', quality: 1, created: 0 };
  f.depot.stock = { tools: 1, keepsakes: 1, _items: [tool, keepsake] };
  f.c.intent = { type: 'equipTool', source: 'stock', target: pos(f.depot), item: tool.id };
  f.s.crew[1].intent = { type: 'leisure', keepsake: { id: keepsake.id, source: 'stock', target: pos(f.depot) } };
  assert.equal(stock(f).tools, 0); assert.equal(stock(f).keepsakes, 0);
  f.c.intent.item = 'item-999'; assert.equal(stock(f).tools, 1);
});

test('actual cargo remains counted once through source, stock-bound carry and waiting owner input', () => {
  const f = fixture();
  const parcels = [typedFood('fungalcap', 2, 75), packagedAir(2, 800), packagedWater(2, 610), packagedIce(2, 500),
    { tools: 1, _items: [{ id: 'item-900', maker: 'crew-0', kind: 'mining_tool', material: 'composite', quality: 1, condition: 31.5, created: 0 }] }];
  for (const parcel of parcels) add(f.depot.stock, parcel);
  const before = stock(f), metadata = structuredClone(f.depot.stock);
  f.c.intent = claim(f.depot, input(f.machine), { ...f.depot.stock }); assert.deepEqual(stock(f), before);
  f.c.carry = extract(f.depot.stock, { ...f.depot.stock }); f.c.delivery = input(f.machine);
  assert.deepEqual(stock(f), before, 'stale pickup beside actual carry does not count twice');
  f.c.delivery = { kind: 'stock', target: pos(f.other) }; assert.deepEqual(stock(f), before);
  f.c.delivery = null; assert.deepEqual(stock(f), before);
  f.c.delivery = { kind: 'shuttle', target: pos(f.other) }; assert.equal(stock(f).food, 0);
  f.c.delivery = input(f.other); assert.equal(stock(f).tools, 0);
  add(f.machine.machine.input, f.c.carry); f.c.carry = f.c.intent = f.c.delivery = null;
  assert.deepEqual(stock(f), before); assert.deepEqual(f.machine.machine.input, metadata);
});

test('a changed condition cancels only affected uncollected input claims once and retains all inventory', () => {
  const f = fixture(); f.depot.stock.ore = 2;
  f.c.intent = claim(f.depot, input(f.machine), { ore: 2 });
  const other = f.s.crew[1]; other.intent = claim(f.depot, input(at(f.site, 7, 9)), { ore: 1 });
  const before = totalResources(f.s); startRecording(f.s);
  configure(f, [rule('ore', 'at_least', 3)]);
  assert.equal(f.c.intent, null); assert.ok(other.intent); assert.deepEqual(totalResources(f.s), before);
  assert.equal(cancelUnmetProductionPickup(f.s, f.c), false);
  const cancelled = events(f.s, 'production.conditions.pickup_cancelled');
  assert.equal(cancelled.length, 1); assert.equal(cancelled[0].assessment.met, false);
  assert.equal(cancelled[0].reason, 'conditions_changed'); assert.equal(cancelled[0].destination.entity, 'tile:surface:13:10');
  const changed = events(f.s, 'production.conditions.changed')[0];
  assert.deepEqual(changed.previous, []); assert.deepEqual(changed.next, [rule('ore', 'at_least', 3)]);
});

test('native hauling suppresses new unmet input offers and rechecks an existing claim before pickup', () => {
  const f = fixture(); f.depot.stock.ore = 2; configure(f, [rule('ore', 'at_least', 3)]);
  assert.equal(inputBatchesWanted(f.s, f.site, f.machine), 0);
  assert.equal(haul(f.s, f.c, f.site, pathTo), false); assert.equal(f.c.intent, null);
  f.c.intent = claim(f.depot, input(f.machine), { ore: 2 }); startRecording(f.s);
  assert.equal(haul(f.s, f.c, f.site, pathTo), true); assert.equal(f.c.intent, null); assert.equal(f.depot.stock.ore, 2);
  assert.equal(events(f.s, 'production.conditions.pickup_cancelled')[0].reason, 'pickup_recheck');
});

test('native own-input pickup and carried delivery preserve count even after a new condition fails', () => {
  const f = fixture(); f.depot.stock.ore = 2; configure(f, [rule('ore', 'at_least', 2)]);
  for (let n = 0; n < 25 && !f.c.carry; n++) {
    haul(f.s, f.c, f.site, pathTo); assert.equal(stock(f).ore, 2);
  }
  assert.equal(f.c.carry?.ore, 2, 'finite pickup occurs');
  configure(f, [rule('ore', 'below', 1)]); assert.equal(status(f).met, false);
  assert.equal(cancelUnmetProductionPickup(f.s, f.c), false); completeHaul(f);
  assert.equal(f.machine.machine.input.ore, 2); assert.equal(stock(f).ore, 2);
});

test('pending operations release once with a condition assessment and later admit a paid batch', () => {
  const f = fixture(); f.machine.machine.input.ore = 2;
  configure(f, [rule('ore', 'at_least', 2)]); scheduleProduction(f.s, order);
  const job = f.s.jobs.find(j => j.kind === 'operate' && j.x === f.machine.x); assert.ok(job);
  Object.assign(f.c, { x: 12, y: 10, job: job.id }); job.worker = f.c.id; startRecording(f.s);
  configure(f, [rule('ore', 'at_least', 3)]); scheduleProduction(f.s, order); scheduleProduction(f.s, order);
  assert.equal(f.s.jobs.includes(job), false); assert.equal(f.c.job, null); assert.equal(f.machine.machine.input.ore, 2);
  const blocked = events(f.s, 'production.conditions.blocked'); assert.equal(blocked.length, 1);
  assert.equal(blocked[0].job, job.id); assert.equal(blocked[0].assessment.conditions[0].available, 2);
  assert.equal(productionEligibility(f.s, f.site, f.machine).blockedCode, 'production_conditions');
  configure(f, [rule('ore', 'at_least', 2)]); scheduleProduction(f.s, order);
  const admitted = f.s.jobs.find(j => j.kind === 'operate' && j.x === f.machine.x); assert.ok(admitted);
  f.c.job = admitted.id; admitted.worker = f.c.id; operateMachine(f.s, f.c, admitted, f.site, pathTo);
  assert.equal(f.machine.machine.batch.ore, 1); assert.equal(status(f).met, false); assert.equal(status(f).committed, true);
  const started = events(f.s, 'production.batch.started')[0];
  assert.equal(started.conditions.conditions[0].available, 2); assert.equal(started.conditions.met, true); assert.equal(started.conditions.committed, false);
});

test('operator rechecks before commitment; paid work finishes and cannot silently start another batch', () => {
  const f = fixture(); f.machine.machine.input.ore = 2; configure(f, [rule('ore', 'at_least', 2)]);
  scheduleProduction(f.s, order); let job = f.s.jobs.find(j => j.kind === 'operate' && j.x === f.machine.x);
  Object.assign(f.c, { x: 12, y: 10, job: job.id }); job.worker = f.c.id;
  f.machine.machine.input.ore = 1; startRecording(f.s); operateMachine(f.s, f.c, job, f.site, pathTo);
  assert.equal(f.machine.machine.batch.ore || 0, 0); assert.equal(events(f.s, 'production.conditions.blocked').length, 1);
  f.machine.machine.input.ore = 2; scheduleProduction(f.s, order); job = f.s.jobs.find(j => j.kind === 'operate' && j.x === f.machine.x);
  f.c.job = job.id; job.worker = f.c.id; operateMachine(f.s, f.c, job, f.site, pathTo);
  configure(f, [rule('ore', 'at_least', 100)]); assert.equal(inputBatchesWanted(f.s, f.site, f.machine), 0);
  for (let n = 0; n < 30 && !f.machine.machine.completed; n++) operateMachine(f.s, f.c, job, f.site, pathTo);
  assert.equal(f.machine.machine.completed, 1); assert.equal(f.machine.machine.output.alloy, 2);
  scheduleProduction(f.s, order); assert.equal(f.s.jobs.some(j => j.kind === 'operate' && j.x === f.machine.x), false);
  assert.equal(f.machine.machine.input.ore, 1); assert.equal(events(f.s, 'production.batch.started').length, 1);
});

test('an earlier workstation blocker does not falsely attribute its release to conditions', () => {
  const f = fixture(); f.machine.machine.input.ore = 2; scheduleProduction(f.s, order);
  assert.ok(f.s.jobs.some(j => j.kind === 'operate' && j.x === f.machine.x));
  configure(f, [rule('ore', 'at_least', 3)]); f.machine.machine.enabled = false; startRecording(f.s);
  scheduleProduction(f.s, order);
  assert.equal(f.s.jobs.some(j => j.kind === 'operate' && j.x === f.machine.x), false);
  assert.equal(events(f.s, 'production.conditions.blocked').length, 0);
});

test('conditions survive order and recipe changes and disappear only with the removed machine', () => {
  const f = fixture('galley'), conditions = [rule('food', 'at_least', 1)]; configure(f, conditions);
  assert.equal(setProductionOrder(f.s, 'surface', f.machine.x, f.machine.y, 'batches', 2).ok, true);
  assert.equal(setProductionRecipe(f.s, 'surface', f.machine.x, f.machine.y, 'fungal_stew').ok, true);
  assert.deepEqual(f.machine.machine.productionConditions, conditions);
  f.machine.machine.input = typedFood('fungalcap', 2, 75); spillStorage(f.machine);
  assert.equal(f.machine.machine, undefined); assert.equal(status(f), null); assert.equal(f.machine.drop.food, 2);
});
