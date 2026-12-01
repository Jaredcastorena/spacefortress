import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createGame, at, deserialize } from '../src/simulation.js';
import { tileAt } from '../src/spatial.js';
import { initializeStorage, totalResources } from '../src/inventory.js';
import { itemResource } from '../src/item-lots.js';
import { TOOL_KINDS, TOOL_MATERIALS } from '../src/tool-data.js';
import { haul } from '../src/industry.js';
import { acceptsShipment, depotResourceUsage, setDepotItemFilter } from '../src/storage.js';
import { DEFAULT_DEPOT_ITEM_FILTERS, validDepotItemFilter, normalizeDepotItemFilter, depotItemAllowed, depotItemFilterStatus } from '../src/depot-item-filters.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const tool = (n, overrides = {}) => ({ id: `item-${n}`, maker: 'crew-0', kind: 'mining_tool', material: 'alloy', quality: 2, condition: 100, created: 0, ...overrides });
const keepsake = (n, overrides = {}) => ({ id: `item-${n}`, maker: 'crew-1', style: 'art', quality: 3, created: 0, ...overrides });
const cargo = (...items) => items.reduce((value, item) => ({ ...value, [itemResource(item)]: (value[itemResource(item)] || 0) + 1 }), { _items: items });
const rule = overrides => ({ ...DEFAULT_DEPOT_ITEM_FILTERS.tools, ...overrides });
const pos = tile => ({ x: tile.x, y: tile.y, z: tile.z ?? 0 });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(record => record.kind === 'event').map(record => record.event);
function fixture() {
  const s = createGame(), site = s.sites.surface;
  s.jobs = [];
  for (const t of site.tiles) {
    if (t.machine) Object.assign(t.machine, { enabled: false, input: {}, output: {}, batch: {} });
    if (t.stock) t.stock = {};
    if (t.imports) t.imports = {};
    t.drop = null;
  }
  for (const c of s.crew) { c.intent = null; c.carry = null; c.delivery = null; c.x = 8; c.y = 8; c.z = 0; c.labors.hauling = true; }
  return { s, site, d: at(site, 8, 10), c: s.crew[0], source: at(site, 11, 10) };
}
function depot(site, x = 12, y = 10) {
  const tile = at(site, x, y); tile.building = 'stockpile'; tile.hp = 100; delete tile.machine; initializeStorage(tile); tile.stock = {}; return tile;
}
function intent(source, destination, items, kind = 'drop') {
  return { type: 'haul', target: pos(source), source: kind, items, destination: { kind: 'stock', target: pos(destination) } };
}
function finish(s, site, c) {
  for (let i = 0; i < 40 && (c.intent || c.carry); i++) haul(s, c, site);
  assert.equal(c.intent, null, 'bounded pickup finished'); assert.equal(c.carry, null, 'bounded delivery finished');
}

test('exact property rules validate descriptors, lists, ranges and canonical detached values', () => {
  assert.equal(validDepotItemFilter('tools', null), true); assert.equal(validDepotItemFilter('ore', null), false);
  assert.equal(validDepotItemFilter('keepsakes', DEFAULT_DEPOT_ITEM_FILTERS.keepsakes), true);
  const shuffled = rule({ kinds: Object.keys(TOOL_KINDS).reverse(), materials: Object.keys(TOOL_MATERIALS).reverse(), minCondition: 12.5 });
  const canonical = normalizeDepotItemFilter('tools', shuffled);
  assert.deepEqual(canonical.kinds, Object.keys(TOOL_KINDS)); assert.deepEqual(canonical.materials, Object.keys(TOOL_MATERIALS));
  shuffled.kinds.length = 0; assert.equal(canonical.kinds.length, 2);
  for (const invalid of [undefined, [], { ...rule(), extra: true }, rule({ kinds: ['mining_tool', 'mining_tool'] }), rule({ kinds: ['unknown'] }), rule({ materials: 'all' }), rule({ minQuality: 1.5 }), rule({ maxQuality: 5 }), rule({ minQuality: 3, maxQuality: 2 }), rule({ minCondition: NaN }), rule({ maxCondition: 101 }), rule({ minCondition: 80, maxCondition: 20 }), Object.assign(Object.create({ inherited: true }), rule())]) assert.equal(validDepotItemFilter('tools', invalid), false);
  let invoked = false;
  const accessor = rule(); Object.defineProperty(accessor, 'kinds', { get() { invoked = true; return null; }, enumerable: true });
  assert.equal(validDepotItemFilter('tools', accessor), false); assert.equal(invoked, false);
  const hidden = rule(); Object.defineProperty(hidden, 'kinds', { value: null, enumerable: false });
  const symbol = rule(); symbol[Symbol('extra')] = true;
  for (const invalid of [hidden, symbol]) assert.equal(validDepotItemFilter('tools', invalid), false);
  for (const values of [new Array(1), Object.assign(['mining_tool'], { extra: true }), Object.setPrototypeOf(['mining_tool'], null)]) assert.equal(validDepotItemFilter('tools', rule({ kinds: values })), false);
  const accessorList = ['mining_tool']; Object.defineProperty(accessorList, '0', { get() { invoked = true; return 'mining_tool'; }, enumerable: true });
  assert.equal(validDepotItemFilter('tools', rule({ kinds: accessorList })), false); assert.equal(invoked, false);
  assert.ok(Object.isFrozen(DEFAULT_DEPOT_ITEM_FILTERS)); assert.ok(Object.isFrozen(DEFAULT_DEPOT_ITEM_FILTERS.tools));
});

test('property matching and status use actual stored identities with inclusive bounds', () => {
  const t = { stock: cargo(tool(1, { quality: 3, condition: 50 }), tool(2, { quality: 2, condition: 49 }), keepsake(3), keepsake(4, { style: 'quiet' })), storage: { itemFilters: { tools: rule({ minQuality: 3, maxQuality: 3, minCondition: 50, maxCondition: 50 }), keepsakes: { styles: ['art'], minQuality: 1, maxQuality: 4 } } } };
  assert.equal(depotItemAllowed(t, tool(1, { quality: 3, condition: 50 })), true);
  assert.equal(depotItemAllowed(t, tool(2)), false);
  const status = depotItemFilterStatus(t);
  assert.deepEqual(status.matching, { tools: 1, keepsakes: 1 }); assert.deepEqual(status.rejected, { tools: 1, keepsakes: 1 });
  status.rules.keepsakes.styles.push('quiet'); assert.deepEqual(t.storage.itemFilters.keepsakes.styles, ['art']);
  t.storage.itemFilters.tools = rule({ kinds: [] }); assert.equal(depotItemAllowed(t, tool(1)), false);
  assert.deepEqual(depotItemFilterStatus({}).rules, { tools: null, keepsakes: null });
});

test('setter detaches, emits once, rejects without mutation and removes empty policy', () => {
  const { s, d } = fixture(), input = rule({ materials: ['composite', 'alloy'] }); startRecording(s);
  assert.equal(setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', input).ok, true);
  input.materials.length = 0; assert.equal(d.storage.itemFilters.tools.materials.length, 2);
  const before = JSON.stringify(d.storage);
  assert.equal(setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule({ minQuality: 0 })).ok, false);
  assert.equal(JSON.stringify(d.storage), before);
  setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule({ materials: ['alloy', 'composite'] }));
  assert.equal(events(s).filter(e => e.id === 'depot.item_filter.changed').length, 1);
  setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', null);
  assert.equal(Object.hasOwn(d.storage, 'itemFilters'), false);
  assert.deepEqual(events(s).filter(e => e.id === 'depot.item_filter.changed').map(e => e.entity), ['tile:surface:8:10', 'tile:surface:8:10']);
});

test('policy edits release only invalid ordinary pickups to this depot and preserve physical owners', () => {
  const { s, site, d, c, source } = fixture(), other = depot(site);
  source.drop = cargo(tool(1)); const requested = intent(source, d, cargo(tool(1)));
  c.intent = structuredClone(requested);
  s.crew[1].intent = structuredClone(requested); s.crew[1].airlockTraversal = { controller: pos(other) };
  s.crew[2].intent = structuredClone(requested); s.crew[2].rescue = 'crew-3';
  s.crew[3].carry = cargo(tool(2)); s.crew[3].delivery = requested.destination; s.crew[3].intent = structuredClone(requested);
  s.crew[4].intent = intent(source, other, cargo(tool(1)));
  const physical = totalResources(s); startRecording(s);
  setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule({ materials: ['composite'] }));
  assert.equal(c.intent, null);
  for (const actor of s.crew.slice(1, 5)) assert.ok(actor.intent);
  assert.deepEqual(totalResources(s), physical); assert.equal(source.drop._items[0].id, 'item-1');
  const cancelled = events(s).filter(e => e.id === 'depot.item_filter.pickup_cancelled');
  assert.equal(cancelled.length, 1); assert.equal(cancelled[0].actor, c.id); assert.equal(cancelled[0].source.kind, 'drop');
});

test('filtered admission requires matching physical metadata and retains all native caps', () => {
  const { s, d } = fixture();
  assert.equal(acceptsShipment(s, 'surface', d, { tools: 1 }), true);
  setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule({ minCondition: 60 }));
  for (const value of [{ tools: 1 }, { tools: 2, _items: [tool(1)] }, cargo(tool(1), tool(1)), cargo(tool(1), keepsake(1)), { tools: 1, _items: [tool(1), keepsake(2)] }, cargo(tool(1, { condition: 59 })), cargo(tool(1, { material: 'unknown' }))]) assert.equal(acceptsShipment(s, 'surface', d, value), false);
  assert.equal(acceptsShipment(s, 'surface', d, cargo(tool(1, { condition: 60 }))), true);
  d.storage.limits.tools = 0; assert.equal(acceptsShipment(s, 'surface', d, cargo(tool(1))), false);
  d.storage.limits.tools = 2; d.stock.alloy = 320; assert.equal(acceptsShipment(s, 'surface', d, cargo(tool(1))), false);
  d.stock = {}; d.storage.accepted = ['alloy']; assert.equal(acceptsShipment(s, 'surface', d, cargo(tool(1))), false);
});

test('mixed filtered pickups select actual matching IDs while preserving other families and carry space', () => {
  const { s, site, d, c, source } = fixture();
  source.drop = { ...cargo(tool(1), tool(2, { material: 'composite' }), keepsake(3), keepsake(4, { style: 'quiet' })), alloy: 3 };
  setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule({ materials: ['composite'] }));
  setDepotItemFilter(s, 'surface', d.x, d.y, 'keepsakes', { styles: ['quiet'], minQuality: 1, maxQuality: 4 });
  const before = totalResources(s); haul(s, c, site);
  assert.deepEqual(c.intent.items._items.map(item => item.id), ['item-2', 'item-4']); assert.equal(c.intent.items.alloy, 3);
  finish(s, site, c);
  assert.deepEqual(d.stock._items.map(item => item.id).sort(), ['item-2', 'item-4']); assert.equal(d.stock.alloy, 3);
  assert.deepEqual(source.drop._items.map(item => item.id), ['item-1', 'item-3']); assert.deepEqual(totalResources(s), before);
});

test('source rejection evacuates only rejected identities downhill and equal-priority accepted stock stays', () => {
  const { s, site, d, c } = fixture(), source = depot(site);
  source.stock = cargo(tool(1), tool(2, { material: 'composite' })); source.storage.priority = 5; d.storage.priority = 1;
  setDepotItemFilter(s, 'surface', source.x, source.y, 'tools', rule({ materials: ['alloy'] }));
  const before = totalResources(s); haul(s, c, site); assert.deepEqual(c.intent.items._items.map(item => item.id), ['item-2']); finish(s, site, c);
  assert.deepEqual(source.stock._items.map(item => item.id), ['item-1']); assert.deepEqual(totalResources(s), before);
  d.storage.priority = 5; haul(s, c, site); assert.equal(c.intent, null); assert.equal(c.carry, null);
});

test('source resource rejection evacuates actual filtered identities and a changed source condition releases downhill pickup', () => {
  const { s, site, d, c } = fixture(), source = depot(site);
  source.stock = cargo(tool(1)); source.storage.accepted = []; source.storage.priority = 5; d.storage.priority = 1;
  setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule());
  haul(s, c, site); assert.equal(c.intent.items._items[0].id, 'item-1'); c.intent = null;
  source.storage.accepted = ['tools']; source.stock._items[0].condition = 40;
  setDepotItemFilter(s, 'surface', source.x, source.y, 'tools', rule({ minCondition: 80 }));
  haul(s, c, site); assert.equal(c.intent.items._items[0].id, 'item-1');
  source.stock._items[0].condition = 100; haul(s, c, site);
  assert.equal(c.intent, null); assert.equal(c.carry, null); assert.equal(source.stock._items[0].id, 'item-1');
  source.stock._items[0].condition = 40; haul(s, c, site); assert.ok(c.intent);
  setDepotItemFilter(s, 'surface', source.x, source.y, 'tools', null);
  startRecording(s); haul(s, c, site); assert.equal(c.intent, null); assert.equal(c.carry, null);
  assert.equal(events(s).find(e => e.id === 'depot.item_filter.pickup_cancelled')?.reason, 'pickup_recheck');
});

test('unfiltered hauling preserves identity ordering and filtered reservations remain source-exclusive', () => {
  const { s, site, d, c, source } = fixture(); source.drop = cargo(tool(1), tool(2));
  haul(s, c, site); assert.deepEqual(c.intent.items, cargo(tool(1), tool(2))); c.intent = null;
  setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule()); d.storage.limits.tools = 1;
  haul(s, c, site); assert.equal(c.intent.items.tools, 1); assert.deepEqual(c.intent.items._items.map(i => i.id), ['item-1']);
  haul(s, s.crew[1], site); assert.equal(s.crew[1].intent, null);
  assert.equal(depotResourceUsage(s, 'surface', d, 'tools').incoming, 1);
  finish(s, site, c); assert.equal(d.stock.tools, 1); assert.equal(source.drop.tools, 1);
});

test('pickup uses actual metadata, releases changed condition or missing ID without substitution', () => {
  for (const change of ['condition', 'missing']) {
    const { s, site, d, c, source } = fixture(); source.drop = cargo(tool(1), tool(2));
    setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule({ minCondition: 70 })); d.storage.limits.tools = 1;
    haul(s, c, site); assert.equal(c.intent.items._items[0].id, 'item-1');
    if (change === 'condition') source.drop._items[0].condition = 40;
    else { source.drop = cargo(tool(2)); }
    startRecording(s); haul(s, c, site);
    assert.equal(c.intent, null); assert.equal(c.carry, null); assert.equal(source.drop._items.at(-1).id, 'item-2');
    assert.equal(events(s).find(e => e.id === 'depot.item_filter.pickup_cancelled')?.reason, 'pickup_recheck');
  }
  const { s, site, d, c, source } = fixture(); source.drop = cargo(tool(1));
  setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule({ minCondition: 70 }));
  c.intent = intent(source, d, cargo(tool(1, { condition: 1 }))); haul(s, c, site); assert.ok(c.intent); finish(s, site, c);
  assert.equal(d.stock._items[0].condition, 100);
});

test('a policy change during carry reroutes the whole actual load or sets it down intact', () => {
  for (const alternate of [true, false]) {
    const { s, site, d, c } = fixture(); let other;
    if (alternate) other = depot(site);
    c.carry = { ...cargo(tool(1), keepsake(2)), alloy: 1 }; c.delivery = { kind: 'stock', target: pos(d) };
    const before = totalResources(s);
    setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule({ kinds: [] }));
    haul(s, c, site); if (alternate) finish(s, site, c);
    assert.equal(c.carry, null); assert.equal(d.stock.tools ?? 0, 0);
    const delivered = alternate ? other.stock : at(site, c.x, c.y).drop;
    assert.deepEqual(delivered._items.map(i => i.id).sort(), ['item-1', 'item-2']); assert.equal(delivered.alloy, 1); assert.deepEqual(totalResources(s), before);
  }
});

test('rejected stored tools remain eligible for the native supplied repair input', () => {
  const { s, site, d, c } = fixture(), bench = at(site, 12, 10);
  bench.building = 'toolbench'; bench.hp = 100; delete bench.machine; initializeStorage(bench);
  Object.assign(bench.machine, { recipeId: 'repair_pick', enabled: true, input: { alloy: 1 }, order: { mode: 'batches', limit: 1, remaining: 1, priority: 4 } });
  d.stock = cargo(tool(1, { condition: 20 })); setDepotItemFilter(s, 'surface', d.x, d.y, 'tools', rule({ minCondition: 90 }));
  haul(s, c, site); assert.equal(c.intent.destination.kind, 'input'); finish(s, site, c);
  assert.equal(bench.machine.input._items[0].id, 'item-1'); assert.equal(bench.machine.input._items[0].condition, 20);
});

test('same-coordinate depots on distinct floors have independent rules, incoming claims and custody', () => {
  const s = deserialize(gunzipSync(readFileSync(new URL('./fixtures/stairs-schema55.json.gz', import.meta.url))).toString()), site = s.sites.surface;
  const lower = at(site, 8, 10), upper = tileAt(site, { x: 8, y: 10, z: 1 }); upper.building = 'stockpile'; upper.hp = 100; initializeStorage(upper);
  lower.stock = {}; upper.stock = {}; lower.storage.accepted.push('tools');
  setDepotItemFilter(s, 'surface', 8, 10, 'tools', rule({ materials: ['alloy'] }), 0);
  setDepotItemFilter(s, 'surface', 8, 10, 'tools', rule({ materials: ['composite'] }), 1);
  assert.equal(acceptsShipment(s, 'surface', lower, cargo(tool(1))), true); assert.equal(acceptsShipment(s, 'surface', upper, cargo(tool(1))), false);
  s.crew[0].carry = cargo(tool(2, { material: 'composite' })); s.crew[0].delivery = { kind: 'stock', target: pos(upper) };
  assert.equal(depotResourceUsage(s, 'surface', lower, 'tools').incoming, 0); assert.equal(depotResourceUsage(s, 'surface', upper, 'tools').incoming, 1);
});
