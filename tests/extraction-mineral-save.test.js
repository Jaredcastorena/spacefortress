import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { executeAction } from '../src/controls.js';
import { updateExtractionOrders } from '../src/extraction-orders.js';
import { validateExtractionOrders } from '../src/extraction-orders-persistence.js';
import { at, cancelJob, deserialize, order, serialize } from '../src/simulation.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = suffix => readFileSync(new URL('./fixtures/extraction-mineral-schema135.' + suffix, import.meta.url));
const compressed = fixture('json.gz'), raw = gunzipSync(compressed).toString();
const first = s => s.extractionOrders.orders[0];

test('native 135 keeps total ore and ice targets despite a mineral-specific depot', () => {
  const evidence = JSON.parse(fixture('provenance.json'));
  assert.equal(hash(compressed), evidence.gzipSHA256);
  assert.equal(hash(raw), evidence.jsonSHA256);
  assert.equal(hash(JSON.stringify(evidence.actions)), evidence.actionsSHA256);
  const old = JSON.parse(raw), s = deserialize(raw);
  assert.equal(old.version, 135);
  assert.equal(s.version, VERSION);
  assert.equal(at(s.sites.surface, 8, 10).storage.oreFilter, 'miststone');
  assert.deepEqual(s.extractionOrders.orders.map(o => o.stock), [
    { resource: 'ore', target: 11 }, { resource: 'ice', target: 6 },
  ]);
  old.version = VERSION;
  assert.equal(hash(serialize(s)), hash(serialize(old)));
});

test('a matching mineral and its active mining job reload together with the ordinary ice order', () => {
  const s = deserialize(raw), stock = { resource: 'ore', target: 11, mineral: 'miststone' };
  const result = executeAction(s, 'extraction.configure', { site: 'surface', x: 4, y: 10, z: 0, mode: 'stock', stock });
  assert.ok(result.ok, result.message);
  updateExtractionOrders(s, { order, cancelJob });
  assert.ok(s.jobs.some(job => job.id === first(s).jobId && job.kind === 'mine'));
  const saved = serialize(s), restored = deserialize(saved);
  assert.equal(hash(serialize(restored)), hash(saved));
  assert.deepEqual(first(restored).stock, stock);
  assert.deepEqual(restored.extractionOrders.orders[1].stock, { resource: 'ice', target: 6 });
  first(restored).stock.mineral = 'starfall';
  assert.throws(() => deserialize(serialize(restored)), /extraction orders: stock mineral/);
});

// Compact installed floor for original-version and descriptor checks. The
// terrain assay at surface (0,0,0) is Emberite, while an impact is Starfall.
function sample(site = 'surface', z = 0, mineral = 'emberite') {
  const tile = { x: 0, y: 0, z, terrain: 'ore' };
  const record = {
    id: 'extraction-order-1', site, x: 0, y: 0, z, enabled: true, mode: 'stock',
    requested: 1, remaining: 1, completed: 0, source: 'terrain', kind: 'ore',
    priority: 3, jobId: null, stopReason: null, stock: { resource: 'ore', target: 5, mineral },
  };
  return {
    version: VERSION, nextId: 2, extractionOrders: { schema: 1, orders: [record] },
    sites: { [site]: { id: site, size: 1, levels: [{ z }], tiles: [tile] } },
  };
}

test('legacy stock schemas cannot acquire a mineral even through escaped keys', () => {
  for (let version = 128; version <= 135; version++) {
    const s = sample();
    s.version = version;
    assert.throws(() => validateExtractionOrders(s), /stock mineral in legacy save/);
  }
  const old = JSON.parse(raw);
  first(old).stock.mineral = 'miststone';
  assert.throws(() => deserialize(serialize(old).replace('"mineral":', '"min\\u0065ral":')), /stock mineral in legacy save/);
});

test('mineral policy excludes ice, blends, aliases and hidden or accessor fields', () => {
  const s = sample(), p = first(s);
  for (const mineral of [undefined, null, true, 1, 'pooled', 'mixed', 'Emberite', 'emberite ', '__proto__', ['emberite']]) {
    p.stock.mineral = mineral;
    assert.throws(() => validateExtractionOrders(s), /stock mineral/);
  }
  Object.assign(p, { source: 'deposit', kind: 'ice', stock: { resource: 'ice', target: 5, mineral: 'starfall' } });
  assert.throws(() => validateExtractionOrders(s), /stock mineral/);
  for (const change of [
    (state, stock) => { state.extra = stock; },
    (state, stock) => { stock[Symbol('mineral')] = 'emberite'; },
    (state, stock) => { Object.setPrototypeOf(stock, { mineral: 'emberite' }); },
    (state, stock) => { Object.defineProperty(stock, 'mineral', { enumerable: false }); },
    (state, stock) => { Object.defineProperty(stock, 'mineral', { get() { assert.fail('mineral getter ran'); } }); },
  ]) {
    const state = sample();
    change(state, first(state).stock);
    assert.throws(() => validateExtractionOrders(state), /Invalid extraction orders/);
  }
});

test('retired orders retain the original site, floor and source assay after a drop, impact or depletion', () => {
  for (const [site, z, mineral, source, reason] of [
    ['surface', 0, 'emberite', 'terrain', 'source_changed'],
    ['surface', 0, 'starfall', 'deposit', 'depleted'],
    ['outcrop', 0, 'duskshale', 'terrain', 'completed'],
    ['surface', 3, 'miststone', 'terrain', 'completed'],
  ]) {
    const s = sample(site, z, mineral), p = first(s), tile = s.sites[site].tiles[0];
    Object.assign(p, { source, enabled: false, stopReason: reason });
    if (reason === 'source_changed') tile.deposit = { resource: 'ore', remaining: 6 };
    if (reason === 'completed') {
      p.remaining = 0;
      p.completed = 1;
      tile.terrain = 'ground';
      tile.drop = { ore: 5, _ore: { [mineral]: 5 } };
    }
    const before = serialize(s);
    validateExtractionOrders(s);
    assert.equal(serialize(s), before);
    p.stock.mineral = source === 'deposit' ? 'emberite' : 'starfall';
    assert.throws(() => validateExtractionOrders(s), /stock mineral/);
  }
});
