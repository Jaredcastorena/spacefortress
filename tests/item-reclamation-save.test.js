import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { at, deserialize, serialize, step } from '../src/simulation.js';
import { syncResources } from '../src/inventory.js';
import { setMachineEnabled } from '../src/industry.js';
import { validateOriginalItemReclamation, validateItemReclamation } from '../src/item-reclamation-persistence.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/item-reclamation-schema101.${suffix}`, import.meta.url));
const raw = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const current = () => deserialize(raw), tile = s => at(s.sites.surface, 11, 10), machine = s => tile(s).machine;
const carrier = s => s.crew.find(c => c.id === provenance.carried.carrier);
const item = s => carrier(s).carry._items[0];
const roundTrip = s => { const before = serialize(s), loaded = deserialize(before); assert.equal(hash(serialize(loaded)), hash(before)); return loaded; };
const reject = (s, change, pattern = /item reclamation/) => { const copy = structuredClone(s); change(copy); assert.throws(() => validateOriginalItemReclamation(copy), pattern); };

// Synthetic save boundaries retain the actual fixture's tool and original
// identity. They do not claim native selection, delivery or consumption.
function pending(material = 'alloy') {
  const s = current(), m = machine(s);
  item(s).material = material;
  m.recipeId = `reclaim_${material}_tool`; m.reclaimItem = item(s).id;
  m.order = { mode: 'batches', limit: 1, remaining: 1, priority: m.order.priority };
  return s;
}
function detach(s) {
  const c = carrier(s), parcel = c.carry, job = c.job;
  s.jobs = s.jobs.filter(j => j.id !== job); c.job = null; c.carry = null; c.delivery = null; c.intent = null;
  return parcel;
}

test('genuine schema101 carried-relocation boundary migrates version-only and matches two immutable old-source ticks', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '8a65d751e0ec71e694fde25d15d28e06c05a3085c40307026218bf9d0baa82aa');
  const old = JSON.parse(raw), s = current();
  assert.equal(old.version, 101); assert.equal(old.tick, 45); assert.equal(old.crew.length, 7);
  assert.equal(item(old).id, 'item-1'); assert.equal(carrier(old).delivery.kind, 'job'); assert.equal(carrier(old).delivery.job, 'job-7');
  assert.equal(old.jobs.find(j => j.id === 'job-7').relocationItem, 'item-1');
  assert.ok(VERSION >= 102); old.version = VERSION;
  assert.equal(hash(serialize(projectPreHydration(s))), hash(serialize(old))); roundTrip(s);
  assert.equal(provenance.continuation.ticks, 2); step(s, 2); assert.equal(s.tick, provenance.continuation.tick);
  const continued = projectPreHydration(JSON.parse(serialize(s))); continued.version = 101;
  assert.equal(hash(JSON.stringify(continued)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('every pre102 schema rejects exact reclamation metadata before migration, including escaped names', () => {
  for (let version = 40; version < 102; version++) {
    for (const key of ['reclaimItem', 'reclaim_item', 'itemReclamation', Symbol('reclaimItem')]) {
      assert.throws(() => validateOriginalItemReclamation({ version, detached: { [key]: 'item-1' } }), /item reclamation/);
    }
  }
  validateOriginalItemReclamation(JSON.parse(raw));
  const encoded = raw.replace('"version":101', '"version":101,"detached":{"reclaim\\u0049tem":"item-1"}');
  assert.notEqual(encoded, raw); assert.throws(() => deserialize(encoded), /item reclamation legacy field/);
});

test('pending alloy and composite tools survive carry, held input, public and unavailable ownership boundaries', () => {
  for (const material of ['alloy', 'composite']) {
    const carried = pending(material); validateItemReclamation(carried); roundTrip(carried);
    for (const owner of ['input', 'output', 'drop', 'stock', 'pocket', 'foreign', 'consumed']) {
      const s = pending(material), parcel = detach(s); parcel._items[0].withdrawalHold = true;
      if (owner === 'input' || owner === 'output') machine(s)[owner] = parcel;
      else if (owner === 'drop') at(s.sites.surface, 10, 11).drop = parcel;
      else if (owner === 'stock') at(s.sites.surface, 8, 10).stock = parcel;
      else if (owner === 'pocket') carrier(s).possessions.inventory = parcel;
      else if (owner === 'foreign') Object.values(s.sites).find(site => site.id !== 'surface').tiles[0].drop = parcel;
      syncResources(s); validateItemReclamation(s); roundTrip(s);
    }
  }
});

test('native dynamic enablement, held targets and input blockage do not invalidate a pending selector', () => {
  const s = pending(); assert.equal(setMachineEnabled(s, 'surface', 11, 10, false).ok, true);
  item(s).withdrawalHold = true; validateItemReclamation(s); roundTrip(s);
  const input = pending(), parcel = detach(input); machine(input).input = parcel;
  machine(input).productionConditions = [{ resource: 'alloy', operator: 'at_least', amount: 9999 }];
  syncResources(input); roundTrip(input);
});

test('pending selectors require issued IDs, reclaim recipes and exactly one uncommitted batch', () => {
  const s = pending();
  for (const id of ['', 'item-0', 'item-01', 'item--1', 'item-2', 'item-1.0', 'item-9007199254740992', 1, null, {}, []]) reject(s, v => { machine(v).reclaimItem = id; });
  for (const nextId of [0, 1, 1.5, Number.MAX_SAFE_INTEGER + 1]) reject(s, v => { v.nextItemId = nextId; });
  for (const recipe of ['alloy_pick', 'repair_pick', 'missing', null]) reject(s, v => { machine(v).recipeId = recipe; });
  for (const mode of ['stock', 'continuous', null]) reject(s, v => { machine(v).order.mode = mode; });
  for (const key of ['limit', 'remaining']) for (const amount of [0, 2, 1.5, null]) reject(s, v => { machine(v).order[key] = amount; });
  for (const progress of [1, -1, null, undefined]) reject(s, v => { machine(v).progress = progress; });
  for (const batch of [{ tools: 1 }, { tools: 0, _items: [] }, [], null]) reject(s, v => { machine(v).batch = batch; });
  reject(s, v => { machine(v).batchRecipeId = 'reclaim_alloy_tool'; });
  reject(s, v => { delete machine(v).batch; }); reject(s, v => { delete machine(v).order; });
});

test('quantity-empty native batches may retain zero resource counters while a selector waits', () => {
  const s = pending(); machine(s).batch = { tools: 0, alloy: 0 };
  validateItemReclamation(s); roundTrip(s);
});

test('present identities must be actual tools of the selected material, while consumed IDs may wait', () => {
  const s = pending();
  reject(s, v => { item(v).material = 'composite'; });
  reject(s, v => { item(v).kind = 'imaginary_tool'; });
  reject(s, v => { item(v).condition = 101; });
  reject(s, v => { const i = item(v); delete i.kind; delete i.material; delete i.condition; i.style = 'art'; carrier(v).carry.tools = 0; carrier(v).carry.keepsakes = 1; });
  const consumed = pending(); detach(consumed); syncResources(consumed); roundTrip(consumed);
  const worn = pending(); item(worn).kind = 'engineering_tool'; item(worn).condition = 0; roundTrip(worn);
});

test('misplaced, hidden, inherited and accessor selector shadows are rejected without invoking getters', () => {
  const s = pending(); let reads = 0;
  for (const key of ['reclaim_item', 'reclaimItemShadow', 'itemReclamation', Symbol('reclaimItem')]) reject(s, v => { machine(v)[key] = 'item-1'; });
  for (const key of ['reclaimItem', 'recipeId', 'order', 'batch', 'progress']) for (const descriptor of [
    { enumerable: true, get() { reads++; return key === 'reclaimItem' ? 'item-1' : {}; } },
    { enumerable: false, value: key === 'reclaimItem' ? 'item-1' : {} },
  ]) reject(s, v => Object.defineProperty(machine(v), key, descriptor));
  for (const key of ['id', 'kind', 'material']) reject(s, v => Object.defineProperty(item(v), key, { enumerable: true, get() { reads++; return 'item-1'; } }));
  reject(s, v => Object.defineProperty(carrier(v).carry, '_items', { enumerable: true, get() { reads++; return []; } }));
  reject(s, v => Object.setPrototypeOf(machine(v), { reclaimItem: 'item-1' }));
  reject(s, v => Object.setPrototypeOf(carrier(v), { itemReclamation: true }));
  for (const owner of [v => v, tile, item, v => carrier(v).carry, v => machine(v).order]) reject(s, v => { owner(v).reclaimItem = 'item-1'; });
  reject(s, v => { v.detached = { reclaimItem: 'item-1' }; });
  assert.equal(reads, 0);
});

test('canonical workstation and physical target chains reject aliases at each owner layer', () => {
  const s = pending();
  for (const get of [v => v, v => v.sites, v => v.sites.surface, v => v.sites.surface.tiles, tile, machine,
    v => machine(v).order, v => machine(v).batch, v => v.crew, carrier, v => carrier(v).carry, v => carrier(v).carry._items, item]) {
    reject(s, v => { v.alias = get(v); }, /shared owner/);
  }
  reject(s, v => { tile(v).building = 'forge'; });
  reject(s, v => { tile(v).x += 1; });
  reject(s, v => { tile(v).z = 1; });
  reject(s, v => { v.sites.surface.id = 'different'; });
  reject(s, v => { v.detached = structuredClone(machine(v)); });
});

test('duplicate pending selectors cannot be installed on a second canonical workshop', () => {
  const s = pending(), other = at(s.sites.surface, 10, 11);
  other.building = 'toolbench'; other.machine = structuredClone(machine(s));
  assert.throws(() => validateItemReclamation(s), /duplicate target/);
  delete other.machine.reclaimItem; validateItemReclamation(s);
});

test('installed upper-floor workshops admit pending selectors and reject noncanonical floor positions', () => {
  const m = structuredClone(machine(pending())), tiles = [
    { x: 0, y: 0, z: 0, building: null }, { x: 0, y: 0, z: 2, building: 'toolbench', machine: m },
  ];
  const s = { version: VERSION, nextItemId: 2, sites: { surface: { id: 'surface', size: 1, levels: [{ z: 0 }, { z: 2 }], tiles } }, crew: [], jobs: [] };
  validateItemReclamation(s);
  reject(s, v => { v.sites.surface.levels[1].z = 1; });
  reject(s, v => { v.sites.surface.tiles.reverse(); });
  reject(s, v => { v.sites.surface.tiles[1].site = 'foreign'; });
});

test('whole-save validators retain unique physical item counts and active batch ownership', () => {
  const s = pending(), duplicated = structuredClone(s);
  at(duplicated.sites.surface, 10, 11).drop = structuredClone(carrier(duplicated).carry);
  assert.throws(() => deserialize(serialize(duplicated)), /duplicated item identity/);
  const count = pending(); carrier(count).carry.tools = 2;
  assert.throws(() => deserialize(serialize(count)), /item|Item/);
  const committed = pending(), m = machine(committed); m.batch = detach(committed); m.batchRecipeId = m.recipeId; m.progress = 1;
  syncResources(committed); assert.throws(() => deserialize(serialize(committed)), /item reclamation/);
  delete m.reclaimItem; roundTrip(committed);
});
