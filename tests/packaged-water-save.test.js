import test from 'node:test';
import { projectPrePackaging } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { deserialize, loadFreight, serialize } from '../src/simulation.js';
import { packagedWaterHeat } from '../src/packaged-water.js';
import { parcelHeat } from '../src/water-thermal.js';

const fixture = name => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const compressed = fixture('packaged-water-schema82.json.gz');
const original = gunzipSync(compressed).toString();
const depot = s => s.sites.surface.tiles.find(t => t.building === 'stockpile').stock;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

test('authentic schema82 water migrates at 20°C with exact preservation of colony state and ledgers', () => {
  const provenance = JSON.parse(fixture('packaged-water-schema82.provenance.json'));
  assert.equal(hash(compressed), provenance.gzipSha256);
  assert.equal(hash(original), 'd91ffce6c316933dd28da0fa84eef7fdb6bb618da3d8d76e256516405c659c1e');
  assert.equal(hash(original), provenance.jsonSha256);
  const prior = JSON.parse(original), loaded = deserialize(original);
  assert.equal(prior.version, 82);
  assert.equal(loaded.version, VERSION);
  assert.equal(depot(loaded).water, 40);
  assert.equal(packagedWaterHeat(depot(loaded)), parcelHeat(40));
  prior.version = VERSION;
  assert.equal(hash(serialize(projectPrePackaging(loaded))), hash(serialize(prior)));
  assert.equal(serialize(deserialize(serialize(loaded))), serialize(loaded));
});

test('current saves retain exact heat on stored, reserved, loose, carried, buffered, imported and onboard water', () => {
  const s = deserialize(original);
  depot(s)._waterHeat = 4000;
  assert.equal(loadFreight(s, { water: 2 }).ok, true);
  const job = s.jobs.find(j => j.kind === 'loadCargo');
  assert.equal(job.sources[0].items._waterHeat, 200);
  assert.deepEqual(job.cost, { water: 2 });
  s.sites.surface.tiles[0].drop = { water: 1, _waterHeat: 0 };
  s.sites.surface.tiles.find(t => t.building === 'farm').machine.input = { water: 1, _waterHeat: 80 };
  s.crew.find(c => !c.carry && !c.intent).carry = { water: 1, _waterHeat: 430 };
  s.sites.wreck.tiles.find(t => t.building === 'dock').imports = { water: 1, _waterHeat: 210 };
  s.shuttle.freight = { water: 1, _waterHeat: 245 };
  const raw = serialize(s);
  assert.equal(serialize(deserialize(raw)), raw);
});

test('historical schemas reject packaged water heat before migration, including explicit zero and escaped keys', () => {
  for (const raw of [original, gunzipSync(fixture('compression-schema81.json.gz')).toString()]) {
    const s = JSON.parse(raw);
    depot(s)._waterHeat = 0;
    const escaped = serialize(s).replace('"_waterHeat"', '"\\u005fwaterHeat"');
    assert.throws(() => deserialize(escaped), /Legacy save contains packaged water heat/);
    delete depot(s)._waterHeat;
    s.resources._waterHeat = null;
    assert.throws(() => deserialize(serialize(s)), /Legacy save contains packaged water heat/);
  }
});

test('current saves reject heat on totals, requests, unrelated state and malformed physical inventories', () => {
  const s = deserialize(original);
  assert.equal(loadFreight(s, { water: 1 }).ok, true);
  const intent = s.crew.find(c => c.intent?.type === 'haul').intent;
  const tryHeat = (owner, value) => {
    owner._waterHeat = value;
    assert.throws(() => deserialize(serialize(s)), /Invalid packaged water/);
    delete owner._waterHeat;
  };
  for (const owner of [s.resources, s.jobs[0].cost, intent.items, s.sites.surface.thermal, s.shuttle.freight]) tryHeat(owner, 0);
  for (const bad of [null, '0', -1, [], {}]) tryHeat(depot(s), bad);
  s.shuttle.freight = { water: 0 };
  tryHeat(s.shuttle.freight, 40);
});
