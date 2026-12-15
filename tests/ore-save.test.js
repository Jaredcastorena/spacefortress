import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { syncResources } from '../src/inventory.js';
import { oreProfile } from '../src/ore-lots.js';
import { at, deserialize, serialize, step } from '../src/simulation.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = suffix => readFileSync(new URL('./fixtures/ore-schema133.' + suffix, import.meta.url));
const gzip = fixture('json.gz'), original = gunzipSync(gzip).toString();
const pile = s => at(s.sites.surface, 4, 10).drop;
const depot = s => at(s.sites.surface, 8, 10).stock;
const refinery = s => at(s.sites.surface, 13, 10).machine;
const escaped = s => serialize(s).replace('"_ore"', '"\\u005fore"');

test('native schema 133 mine output stays pooled through migration and the next tick', () => {
  const evidence = JSON.parse(fixture('provenance.json'));
  assert.equal(hash(gzip), evidence.gzipSHA256);
  assert.equal(hash(original), evidence.jsonSHA256);
  assert.equal(hash(JSON.stringify(evidence.actions)), evidence.actionsSHA256);
  const old = JSON.parse(original), s = deserialize(original);
  assert.equal(old.version, 133);
  assert.equal(old.tick, 16);
  assert.equal(s.version, VERSION);
  assert.deepEqual(pile(s), { ore: 5 });
  assert.deepEqual(oreProfile(pile(s)), {
    amount: 5, composition: { pooled: 5 }, hardness: 1, work: 20, efficiency: 1,
  });
  old.version = VERSION;
  assert.equal(hash(serialize(s)), hash(serialize(old)));
  step(s, evidence.continuation.ticks);
  assert.equal(s.tick, evidence.continuation.tick);
  const continued = JSON.parse(serialize(s));
  continued.version = 133;
  assert.equal(hash(serialize(continued)), evidence.continuation.jsonSHA256);
});

test('schema 133 rejects forged assays even on a genuine ore pile or beneath a hidden extra field', () => {
  const s = JSON.parse(original);
  s.stats.extra = { ore: 5 };
  for (const owner of [pile(s), s.stats.extra]) {
    owner._ore = { starfall: 5 };
    assert.throws(() => deserialize(escaped(s)), /Legacy save contains ore composition/);
    delete owner._ore;
  }
});

test('distinct mixed ore in a pile, depot, input and committed batch round-trips byte for byte', () => {
  const s = deserialize(original);
  // Distribute the five units among four synthetic owners, with a different blend in each.
  Object.assign(pile(s), { ore: 1, _ore: { miststone: 0.75, pooled: 0.25 } });
  Object.assign(depot(s), { ore: 2, _ore: { emberite: 0.125, duskshale: 1.5, pooled: 0.375 } });
  const machine = refinery(s);
  machine.input = { ore: 1, _ore: { miststone: 0.1, emberite: 0.2, starfall: 0.7 } };
  machine.batch = { ore: 1, _ore: { duskshale: 0.5, starfall: 0.5 } };
  syncResources(s);
  assert.equal(s.resources.ore, 2);
  assert.ok(!Object.hasOwn(s.resources, '_ore'));
  const raw = serialize(s);
  assert.equal(hash(serialize(deserialize(raw))), hash(raw));
});

test('malformed or nonconserving ore metadata cannot silently become pooled stock', () => {
  const s = deserialize(original);
  for (const lots of [
    null, [], {}, { pooled: 5 }, { unknown: 5 }, { starfall: '5' },
    { miststone: 5, pooled: 0 }, { miststone: 4, emberite: -1, pooled: 2 },
    { starfall: 4.9999999999 }, { starfall: 3, pooled: 2.01 },
    { miststone: 4, ['__proto__']: 1 },
  ]) {
    pile(s)._ore = lots;
    assert.throws(() => deserialize(serialize(s)), /Invalid ore composition/, JSON.stringify(lots));
  }
  delete pile(s)._ore;
  refinery(s).input._ore = { miststone: 1 };
  assert.throws(() => deserialize(serialize(s)), /Invalid ore composition/);
});

test('escaped ore shadows on totals and nested nonowners fail even with valid amounts', () => {
  const s = deserialize(original);
  depot(s).ore = pile(s).ore;
  delete pile(s).ore;
  syncResources(s);
  s.stats.extra = { ore: 5 };
  for (const owner of [s.resources, s.stats.extra]) {
    owner._ore = { miststone: 3, pooled: 2 };
    assert.throws(() => deserialize(escaped(s)), /Invalid ore composition or inventory owner/);
    delete owner._ore;
  }
});
