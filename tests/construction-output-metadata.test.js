import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame } from '../src/simulation.js';
import { reserveConstruction, cancelMaterials } from '../src/construction.js';
import { constructionOutputReturnInventory, recordConstructionOutputReservations } from '../src/construction-output.js';
import { initializeStorage, totalResources, syncResources, quantity } from '../src/inventory.js';
import { foodLots } from '../src/food-lots.js';
import { setItemHold } from '../src/item-hold-actions.js';
import { packagedWater, packagedWaterHeat, packagedAir, packagedAirHeat, packagedIce, packagedIceHeat } from '../src/packaged-water.js';
import { positionOf, tileAt, tileEntityId } from '../src/spatial.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic physical metadata and instrumentation boundaries; zero ticks.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const tool = id => ({ id: `item-${id}`, maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 2, condition: 63, created: 0 });
const keepsake = id => ({ id: `item-${id}`, maker: 'crew-0', style: 'art', quality: 3, created: 0 });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
const output = f => f.source.building === 'sanitary' ? f.source.sanitary.output : f.source.machine.output;
function fixture(building = 'refinery', inventory = { alloy: 3 }) {
  const s = createGame(1332), site = s.sites.surface; s.jobs = [];
  for (const current of Object.values(s.sites)) for (const tile of current.tiles) {
    if (tile.stock) tile.stock = {}; if (tile.imports) tile.imports = {}; tile.drop = null;
    if (tile.sanitary) tile.sanitary.output = {};
    if (tile.machine) Object.assign(tile.machine, { input: {}, output: {}, batch: {}, enabled: false });
  }
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 17; x++) {
    const tile = tileAt(site, { x, y, z: 0 }); Object.assign(tile, { terrain: 'floor', building: null, drop: null, hp: 100 });
    for (const key of ['deposit', 'fire', 'verticalLink', 'cable', 'pipe', 'waterPipe', 'machine', 'sanitary']) delete tile[key];
  }
  const source = tileAt(site, { x: 10, y: 11, z: 0 }), target = tileAt(site, { x: 12, y: 13, z: 0 }); source.building = building; initializeStorage(source);
  if (building === 'sanitary') source.sanitary = { output: structuredClone(inventory) }; else source.machine.output = structuredClone(inventory);
  for (const crew of s.crew) Object.assign(crew, { site: 'surface', x: 10, y: 11, z: 0, carry: null, delivery: null, intent: null, job: null });
  syncResources(s); return { s, site, source, target };
}
function attach(f, cost, sources, kind = 'loadCargo') {
  const job = { id: `job-${f.s.nextId++}`, site: 'surface', ...positionOf(f.target), kind, building: null, cost, sources, materials: {}, work: 2, remaining: 2, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  f.s.jobs.push(job); syncResources(f.s); return job;
}
function pay(f, cost, selector = false) {
  const sources = reserveConstruction(f.s, 'surface', f.target.x, f.target.y, cost, null, selector, f.target.z); assert.ok(sources); return attach(f, cost, sources);
}

test('raw output refunds reject noncanonical identity metadata without changing cargo', () => {
  const f = fixture('refinery', {}), parcel = { alloy: 1, _items: [] };
  assert.equal(constructionOutputReturnInventory(f.source, { alloy: 1 }), f.source.machine.output);
  assert.equal(constructionOutputReturnInventory(f.source, parcel), null);
  assert.equal(constructionOutputReturnInventory(f.source, { alloy: 1, _items: [tool(990)] }), null);
  assert.equal(constructionOutputReturnInventory(f.source, { alloy: 1, _items: {} }), null);
  assert.deepEqual(parcel, { alloy: 1, _items: [] });
});

test('output exact-food reservations and refunds preserve typed lots and ages', () => {
  const f = fixture('farm', { food: 4, _food: [{ amount: 2, age: 8 }, { amount: 2, age: 4, kind: 'siltgrain' }] });
  const before = foodLots(output(f)), job = pay(f, { food: 2 }, { rawOnly: true, foodKinds: { ration: 1, siltgrain: 1 } });
  assert.deepEqual(foodLots(job.sources[0].items), [{ amount: 1, age: 8 }, { amount: 1, age: 4, kind: 'siltgrain' }]);
  assert.equal(output(f).food, 2); cancelMaterials(f.s, job); assert.equal(output(f).food, 4); assert.deepEqual(foodLots(output(f)), before);
});

test('output payments split and refund packaged water and air without losing heat', () => {
  for (const [building, resource, packet, heat] of [['waterReclaimer', 'water', packagedWater(2, 1000), packagedWaterHeat], ['atmosphere', 'air', packagedAir(2, 600), packagedAirHeat]]) {
    const f = fixture(building, packet), before = heat(output(f)), job = pay(f, { [resource]: 1 });
    assert.equal(job.sources[0].items[resource], 1); assert.ok(Math.abs(heat(output(f)) + heat(job.sources[0].items) - before) < 1e-8);
    cancelMaterials(f.s, job); assert.equal(output(f)[resource], 2); assert.ok(Math.abs(heat(output(f)) - before) < 1e-8);
  }
});

test('held producer items remain while selected output identities and condition survive payment and refund', () => {
  const first = tool(100001), second = tool(100002), f = fixture('toolbench', { tools: 2, _items: [first, second] });
  assert.equal(setItemHold(f.s, first.id, true).ok, true); const job = pay(f, { tools: 1 });
  assert.deepEqual(job.sources[0].items._items, [second]); assert.equal(output(f)._items[0].id, first.id); assert.equal(output(f)._items[0].withdrawalHold, true);
  cancelMaterials(f.s, job); assert.equal(output(f).tools, 2); assert.deepEqual(output(f)._items.find(item => item.id === second.id), second);
  assert.equal(output(f)._items.find(item => item.id === first.id).withdrawalHold, true);
});

test('mixed raw and identified output refunds use one whole-parcel capacity bound', () => {
  const item = tool(100003), f = fixture('toolbench', { alloy: 2, tools: 1, _items: [item] }), job = pay(f, { alloy: 2, tools: 1 });
  output(f).alloy = 10; const before = digest({ tile: f.source, items: job.sources[0].items });
  assert.equal(constructionOutputReturnInventory(f.source, job.sources[0].items), null); assert.equal(digest({ tile: f.source, items: job.sources[0].items }), before);
  const resources = totalResources(f.s); cancelMaterials(f.s, job); assert.deepEqual(totalResources(f.s), resources);
  assert.equal(output(f).alloy, 10); assert.equal(output(f).tools || 0, 0); assert.equal(f.source.drop.alloy, 2); assert.equal(f.source.drop.tools, 1); assert.deepEqual(f.source.drop._items, [item]);
});

test('compatible mixed output refunds return every raw unit and identity together when all fit', () => {
  const item = tool(100004), f = fixture('toolbench', { alloy: 2, components: 1, tools: 1, _items: [item] }), job = pay(f, { alloy: 2, components: 1, tools: 1 });
  output(f).alloy = 8; assert.equal(constructionOutputReturnInventory(f.source, job.sources[0].items), output(f)); cancelMaterials(f.s, job);
  assert.equal(quantity(output(f)), 12); assert.equal(output(f).alloy, 10); assert.equal(output(f).components, 1); assert.equal(output(f).tools, 1); assert.deepEqual(output(f)._items, [item]); assert.equal(f.source.drop, null);
});

test('mixed output refunds require both resource and identity families to match the same surviving producer', () => {
  for (const [building, parcel] of [['toolbench', { food: 1, tools: 1, _items: [tool(100005)] }], ['artisan', { alloy: 1, keepsakes: 1, _items: [keepsake(100006)] }], ['refinery', { alloy: 1, tools: 1, _items: [tool(100007)] }]]) {
    const f = fixture(building, {}), before = digest({ tile: f.source, parcel });
    assert.equal(constructionOutputReturnInventory(f.source, parcel), null); assert.equal(digest({ tile: f.source, parcel }), before);
  }
});

test('missing producer fallback keeps mixed metadata together on its actual upper floor', () => {
  const f = fixture(); f.site.levels.push({ z: 1, name: 'Upper deck' });
  for (let y = 0; y < f.site.size; y++) for (let x = 0; x < f.site.size; x++) f.site.tiles.push({ x, y, z: 1, terrain: 'floor', building: null, hp: 100, drop: null });
  const lower = f.target; lower.drop = { ore: 9 }; f.target = tileAt(f.site, { x: 12, y: 13, z: 1 }); f.source = tileAt(f.site, { x: 10, y: 11, z: 1 }); f.source.building = 'wall';
  const parcel = { ...packagedWater(1, 400), ...packagedIce(1, 100), ...packagedAir(1, 250), food: 1, _food: [{ amount: 1, age: 7, kind: 'siltgrain' }], tools: 1, _items: [tool(100008)] };
  const job = attach(f, { water: 1, ice: 1, air: 1, food: 1, tools: 1 }, [{ ...positionOf(f.source), kind: 'output', items: structuredClone(parcel) }]);
  const before = totalResources(f.s); cancelMaterials(f.s, job); assert.deepEqual(totalResources(f.s), before); assert.deepEqual(lower.drop, { ore: 9 });
  assert.equal(f.target.drop.water, 1); assert.equal(f.target.drop.ice, 1); assert.equal(f.target.drop.air, 1); assert.deepEqual(f.target.drop._items, parcel._items); assert.deepEqual(foodLots(f.target.drop), foodLots(parcel));
  for (const heat of [packagedWaterHeat, packagedIceHeat, packagedAirHeat]) assert.ok(Math.abs(heat(f.target.drop) - heat(parcel)) < 1e-8);
});

test('reservation instrumentation names output owner and job slots and skips old empty and relocation sources', () => {
  const f = fixture('toolbench', { tools: 2, _items: [tool(100009), tool(100011)] }), job = pay(f, { tools: 2 });
  const owned = job.sources[0].items._items;
  job.sources = [
    { ...positionOf(f.source), kind: 'output', items: { tools: 1, _items: [owned[0]] } },
    { ...positionOf(f.source), kind: 'stock', items: {} },
    { ...positionOf(f.source), kind: 'output', items: {} },
    { ...positionOf(f.source), kind: 'output', items: { tools: 1, _items: [owned[1]] } },
  ];
  startRecording(f.s); recordConstructionOutputReservations(f.s, job, 3);
  const recorded = events(f.s), event = recorded.find(value => value.id === 'construction.output.reserved');
  assert.deepEqual(recorded.map(value => value.id), ['inventory.transferred', 'item.moved', 'construction.output.reserved']);
  assert.deepEqual(event.from, { entity: tileEntityId('surface', 10, 11, 0), slot: 'machine.output' }); assert.deepEqual(event.to, { entity: job.id, slot: 'sources.3' });
  assert.equal(event.sourceIndex, 3); assert.equal(event.cargo._items[0].condition, 63);
  recordConstructionOutputReservations(f.s, job, 4); recordConstructionOutputReservations(f.s, { ...job, kind: 'relocateItem' }); recordConstructionOutputReservations(f.s, { ...job, kind: 'relocateResource' });
  assert.equal(events(f.s).length, 3); job.sources[3].items._items[0].condition = 1;
  assert.equal(events(f.s).find(value => value.id === 'construction.output.reserved').cargo._items[0].condition, 63);
});

test('reservation and release events use sanitary output ownership and do not repeat empty refunds', () => {
  const f = fixture('sanitary', { waste: 2 }), job = pay(f, { waste: 2 }); startRecording(f.s); recordConstructionOutputReservations(f.s, job); cancelMaterials(f.s, job);
  const recorded = events(f.s), reserved = recorded.find(value => value.id === 'construction.output.reserved'), released = recorded.find(value => value.id === 'construction.output.released');
  assert.equal(reserved.from.slot, 'sanitary.output'); assert.equal(released.to.slot, 'sanitary.output'); assert.equal(released.reason, 'returned_to_output'); assert.deepEqual(released.cargo, { waste: 2 });
  assert.equal(recorded.filter(value => value.id === 'inventory.transferred').length, 2); cancelMaterials(f.s, job); assert.equal(events(f.s).length, recorded.length);
  output(f).waste = 3; assert.deepEqual(events(f.s).find(value => value.id === 'construction.output.released').cargo, { waste: 2 });
});

test('full-producer releases report the actual pile while old relocation paths add no construction events', () => {
  const f = fixture(), job = pay(f, { alloy: 2 }); output(f).alloy = 12; startRecording(f.s); cancelMaterials(f.s, job);
  const released = events(f.s).find(value => value.id === 'construction.output.released'); assert.equal(released.reason, 'staged_in_pile');
  assert.deepEqual(released.from, { entity: job.id, slot: 'sources.0' }); assert.deepEqual(released.to, { entity: tileEntityId('surface', 10, 11, 0), slot: 'drop' });
  assert.deepEqual(events(f.s).find(value => value.id === 'inventory.transferred').resources, { alloy: 2 });
  for (const kind of ['relocateResource', 'relocateItem']) {
    const g = fixture(kind === 'relocateItem' ? 'toolbench' : 'refinery', kind === 'relocateItem' ? { tools: 1, _items: [tool(100010)] } : { alloy: 2 });
    const old = pay(g, kind === 'relocateItem' ? { tools: 1 } : { alloy: 2 }); old.kind = kind;
    if (kind === 'relocateItem') old.relocationItem = 'item-100010'; else old.relocationResource = 'alloy';
    startRecording(g.s); recordConstructionOutputReservations(g.s, old); cancelMaterials(g.s, old); assert.equal(events(g.s).some(value => value.id.startsWith('construction.output.')), false);
  }
});
