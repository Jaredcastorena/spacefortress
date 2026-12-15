import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { at, deserialize, serialize, step } from '../src/simulation.js';
import { add, syncResources } from '../src/inventory.js';
import { validItemLots } from '../src/item-lots.js';
import { validateOriginalItemHolds } from '../src/item-hold-persistence.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/item-holds-schema99.${suffix}`, import.meta.url));
const raw = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const current = () => deserialize(raw), carrier = s => s.crew.find(c => c.id === provenance.carried.crew);
const item = s => carrier(s).carry._items[0], bench = s => at(s.sites.surface, 11, 10), depot = s => at(s.sites.surface, 8, 10);
const position = tile => ({ x: tile.x, y: tile.y, z: tile.z });
const roundTrip = s => { const before = serialize(s), loaded = deserialize(before); assert.equal(hash(serialize(loaded)), hash(before)); return loaded; };
const reject = (base, change, pattern = /item withdrawal hold/) => { const s = structuredClone(base); change(s); const before = serialize(s); assert.throws(() => deserialize(before), pattern); assert.equal(serialize(s), before); };
const rejectDirect = (base, change) => { const s = structuredClone(base); change(s); assert.throws(() => validateOriginalItemHolds(s), /item withdrawal hold/); };
function move(s, destination) {
  const c = carrier(s), cargo = c.carry; c.carry = null; c.delivery = null; c.intent = null;
  add(destination, cargo); syncResources(s); return cargo;
}
function pickup() {
  const s = current(), c = carrier(s), t = depot(s), target = bench(s);
  move(s, t.stock);
  c.intent = { type: 'haul', source: 'stock', target: position(t), items: { tools: 1, _items: structuredClone(t.stock._items) },
    destination: { kind: 'input', target: position(target), recipeId: 'reclaim_alloy_tool' }, recipeId: 'reclaim_alloy_tool' };
  return s;
}

test('genuine schema99 carried reclaim tool migrates version-only and continues exactly two old-source ticks', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '0e8ba73f0cda390eff6d70794ca7e7d915fa943208da451e258bfc101b3a7fd7');
  const old = JSON.parse(raw), s = current();
  assert.equal(old.version, 99); assert.equal(old.tick, 56); assert.equal(old.crew.length, 7);
  assert.equal(item(old).id, 'item-1'); assert.equal(carrier(old).delivery.recipeId, 'reclaim_alloy_tool');
  assert.equal(bench(old).machine.recipeId, 'reclaim_alloy_tool'); assert.ok(VERSION >= 100);
  old.version = VERSION; assert.equal(hash(serialize(projectPreHydration(s))), hash(serialize(old))); roundTrip(s);
  assert.equal(provenance.continuation.ticks, 2); step(s, 2);
  assert.equal(s.tick, provenance.continuation.tick);
  const continued = projectPreHydration(JSON.parse(serialize(s))); continued.version = 99;
  assert.equal(hash(JSON.stringify(continued)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('all pre100 schemas reject new item hold fields anywhere before migration including escaped keys', () => {
  for (let version = 40; version < 100; version++) for (const value of [true, false, null]) {
    assert.throws(() => validateOriginalItemHolds({ version, detached: [{ withdrawalHold: value }] }), /legacy schema/);
  }
  const old = JSON.parse(raw);
  for (const change of [s => { item(s).withdrawalHold = true; }, s => { s.shadow = { items: { _items: [{ withdrawalHold: true }] } }; }]) reject(old, change, /legacy schema/);
  const encoded = raw.replace('"version":99', '"version":99,"detached":{"withdrawal\\u0048old":true}');
  assert.notEqual(encoded, raw); assert.throws(() => deserialize(encoded), /legacy schema/);
  validateOriginalItemHolds(old); // Existing plural depot policies are unrelated.
});

test('tools and keepsakes accept only optional enumerable own true hold metadata', () => {
  const tool = item(current()), keepsake = { id: 'item-2', maker: 'crew-0', style: 'art', quality: 2, created: 0 };
  for (const [resource, metadata] of [['tools', tool], ['keepsakes', keepsake]]) {
    for (const hold of [undefined, true]) {
      const copy = { ...metadata, ...(hold === true ? { withdrawalHold: true } : {}) };
      assert.equal(validItemLots({ [resource]: 1, _items: [copy] }, true), true);
    }
    for (const hold of [false, 0, 1, 'true', null, {}, []]) assert.equal(validItemLots({ [resource]: 1, _items: [{ ...metadata, withdrawalHold: hold }] }, true), false);
  }
  for (const hold of [false, 1, null, 'true']) reject(current(), s => { item(s).withdrawalHold = hold; });
});

test('original item hold guard does not execute getters and rejects hidden or alternate fields', () => {
  let reads = 0;
  for (const descriptor of [{ enumerable: true, get() { reads++; return true; } }, { enumerable: false, value: true }]) {
    rejectDirect(current(), s => Object.defineProperty(item(s), 'withdrawalHold', descriptor));
  }
  for (const key of ['withdrawal_hold', 'itemWithdrawalHold', 'withdrawalHoldShadow', Symbol('withdrawalHold')]) rejectDirect(current(), s => { item(s)[key] = true; });
  rejectDirect(current(), s => {
    const held = { ...item(s), withdrawalHold: true };
    Object.defineProperty(carrier(s).carry, '_items', { enumerable: true, get() { reads++; return [held]; } });
    s.detached = held;
  });
  assert.equal(reads, 0);
});

test('current item holds reject inherited fields and aliases at every ownership layer', () => {
  rejectDirect(current(), s => Object.setPrototypeOf(item(s), { withdrawalHold: true }));
  rejectDirect(current(), s => { item(s).withdrawalHold = true; Object.setPrototypeOf(carrier(s).carry, { extra: true }); });
  for (const get of [s => item(s), s => carrier(s).carry._items, s => carrier(s).carry, s => carrier(s), s => s.crew, s => s]) {
    rejectDirect(current(), s => { item(s).withdrawalHold = true; s.alias = get(s); });
  }
});

test('misplaced holds and malformed physical owners cannot acquire policy ownership', () => {
  for (const change of [s => { s.withdrawalHold = true; }, s => { carrier(s).carry.withdrawalHold = true; },
    s => { carrier(s).intent = { type: 'rest', items: { tools: 1, _items: [{ ...item(s), withdrawalHold: true }] } }; },
    s => { s.detached = { ...item(s), withdrawalHold: true }; }, s => { item(s).withdrawalHold = true; item(s).extra = 1; },
    s => { item(s).withdrawalHold = true; delete item(s).maker; }, s => { item(s).withdrawalHold = true; carrier(s).id = 'fake-crew'; },
    s => { item(s).withdrawalHold = true; carrier(s).carry.tools = 2; }]) rejectDirect(current(), change);
  const s = current(); item(s).withdrawalHold = true; move(s, depot(s).stock);
  rejectDirect(s, v => { depot(v).x = 999; });
  rejectDirect(s, v => { v.sites.surface.id = 'different'; });
  rejectDirect(s, v => { depot(v).building = 'wall'; });
});

test('current held tools round-trip in physical public and already-owned custody including reclaim batch', () => {
  for (const slot of ['carry', 'stock', 'drop', 'input', 'output', 'batch', 'pocket', 'freight']) {
    const s = current(); item(s).withdrawalHold = true;
    if (slot === 'stock') move(s, depot(s).stock);
    if (slot === 'drop') { depot(s).drop = {}; move(s, depot(s).drop); }
    if (['input', 'output', 'batch'].includes(slot)) {
      move(s, bench(s).machine[slot]);
      if (slot === 'batch') { bench(s).machine.batchRecipeId = 'reclaim_alloy_tool'; bench(s).machine.progress = 1; }
    }
    if (slot === 'pocket') move(s, carrier(s).possessions.inventory);
    if (slot === 'freight') move(s, s.shuttle.freight);
    roundTrip(s);
  }
  const s = current(), c = carrier(s); move(s, depot(s).stock);
  c.possessions.inventory = { keepsakes: 1, _items: [{ id: 'item-2', maker: 'crew-0', style: 'quiet', quality: 2, created: 0, withdrawalHold: true }] };
  s.nextItemId = 3; syncResources(s); roundTrip(s);
});

test('valid pickup snapshots retain hold metadata without changing actual source policy', () => {
  const s = pickup(), c = carrier(s); c.intent.items._items[0].withdrawalHold = true;
  const loaded = roundTrip(s);
  assert.equal(depot(loaded).stock._items[0].withdrawalHold, undefined);
  assert.equal(carrier(loaded).intent.items._items[0].withdrawalHold, true);
  for (const change of [v => { carrier(v).intent.type = 'meal'; }, v => { carrier(v).intent.source = 'fake'; },
    v => { carrier(v).intent.target.x = 999; }, v => { carrier(v).intent.destination.kind = 'job'; },
    v => { carrier(v).intent.items._items[0].maker = 'bad'; }, v => { carrier(v).intent.items.tools = 2; }]) rejectDirect(s, change);
  reject(s, v => { carrier(v).intent.items._items[0].withdrawalHold = false; });
});

test('descriptor guard admits other existing physical owner slots and legitimate salvage copies', () => {
  // Synthetic owner boundaries only; these do not claim native freight/jobs.
  for (const slot of ['imports', 'sanitary', 'materials', 'sources', 'supplies', 'mission']) {
    const s = current(); item(s).withdrawalHold = true;
    let target;
    if (slot === 'imports') { const dock = Object.values(s.sites).flatMap(site => site.tiles).find(t => t.building === 'dock'); target = dock.imports; }
    if (slot === 'sanitary') { const tile = depot(s); tile.building = 'sanitary'; tile.sanitary = { output: {} }; target = tile.sanitary.output; }
    if (slot === 'materials' || slot === 'sources') {
      const t = depot(s), j = { id: 'job-999', site: 'surface', ...position(t), materials: {}, sources: [{ kind: 'stock', ...position(t), items: {} }] };
      s.jobs.push(j); target = slot === 'materials' ? j.materials : j.sources[0].items;
    }
    if (slot === 'supplies') target = s.shuttle.supplies;
    if (slot === 'mission') { s.mission = { site: 'surface', phase: 'working', crew: ['crew-0'], cargo: {} }; target = s.mission.cargo; }
    move(s, target); validateOriginalItemHolds(s);
  }
  const s = pickup(), c = carrier(s); c.intent = { type: 'salvage', target: position(depot(s)), items: c.intent.items };
  c.intent.items._items[0].withdrawalHold = true;
  s.mission = { site: 'surface', phase: 'working', crew: [c.id], returnCrew: [c.id], cargo: {} };
  validateOriginalItemHolds(s);
  rejectDirect(s, v => { v.mission.returnCrew = []; });
});

test('full save validators retain physical identity and count invariants with holds', () => {
  const s = current(); item(s).withdrawalHold = true; roundTrip(s);
  reject(s, v => { depot(v).stock.tools = 1; depot(v).stock._items = [{ ...item(v) }]; syncResources(v); }, /duplicated item identity/);
  reject(s, v => { item(v).id = 'item-999'; }, /item identity/);
  reject(s, v => { carrier(v).carry.tools = 2; }, /item withdrawal hold|Item count/);
  const p = pickup(); p.crew[0].intent.items._items[0].withdrawalHold = true;
  reject(p, v => { v.crew[0].intent.items.alloy = 999; }, /pickup reservation/);
});
