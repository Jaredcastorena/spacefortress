import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { GAS_REFERENCE_KELVIN, parcelHeat } from '../src/gas-thermal.js';
import { packagedAirStatus } from '../src/packaged-water.js';
import { SUIT_PER_POINT } from '../src/atmosphere.js';
import { suitGasStatus } from '../src/suit-thermal.js';
import { createGame, deserialize, loadFreight, serialize } from '../src/simulation.js';

const fixture = suffix => readFileSync(new URL(`./fixtures/air-cargo-schema84.${suffix}`, import.meta.url));
const gzip = fixture('json.gz');
const original = gunzipSync(gzip).toString();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const depot = s => s.sites.surface.tiles.find(t => t.building === 'stockpile').stock;
const assertExact = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)));

test('genuine schema84 migration preserves every prior value and defaults suit and freight energy to 20°C', () => {
  const provenance = JSON.parse(fixture('provenance.json'));
  assert.equal(hash(gzip), provenance.gzipSha256);
  assert.equal(hash(original), 'd3d3e0cf71d13dc534e187184c373e175d74d26b6b9a9f52065390d0ae0f59a4');
  assert.equal(hash(original), provenance.jsonSha256);
  const old = JSON.parse(original), s = deserialize(original);
  assert.equal(old.version, 84);
  assert.equal(old.tick, 18);
  assert.equal(s.shuttle.freight.air, 2);
  assert.equal(packagedAirStatus(s.shuttle.freight).heat, parcelHeat(2, GAS_REFERENCE_KELVIN));
  assert.ok(s.crew.some(c => c.oxygen < 100));
  for (const c of s.crew) assert.equal(suitGasStatus(c).heat, parcelHeat(c.oxygen * SUIT_PER_POINT, GAS_REFERENCE_KELVIN));
  old.version = VERSION;
  for (const site of Object.values(old.sites)) Object.assign(site.thermal, { packagingIn: 0, packagingOut: 0 });
  assertExact(projectPreHydration(s), old);
  assertExact(deserialize(serialize(s)), s);
});

test('schema85 round-trips explicit energy on owned gas, supplies, and suits while rejecting heat on requests', () => {
  const s = createGame(74219);
  depot(s)._airHeat = depot(s).air * 40;
  const result = loadFreight(s, { air: 2 });
  assert.equal(result.ok, true, result.message);
  const job = s.jobs.find(j => j.kind === 'loadCargo');
  assert.deepEqual(job.sources[0].items, { air: 2, _airHeat: 80 });
  const coldParcel = { air: 1, _airHeat: 0 };
  s.shuttle.supplies = { ...coldParcel };
  s.shuttle.freight = { ...coldParcel };
  s.sites.wreck.tiles.find(t => t.building === 'dock').imports = { ...coldParcel };
  s.sites.surface.tiles[0].drop = { ...coldParcel };
  s.crew[0].suitHeat = 0;
  s.crew.find(c => !c.intent && !c.job && !c.carry).carry = { air: 1, _airHeat: 56 };
  assertExact(deserialize(serialize(s)), s);
  job.cost._airHeat = 80;
  assert.throws(() => deserialize(serialize(s)), /Invalid packaged air heat or inventory owner/);
});

test('older saves reject escaped heat and ledger shadows before any migration', () => {
  for (const [key, owner] of [['_airHeat', s => s.shuttle.freight], ['suitHeat', s => s.crew[0]],
    ['packagingIn', s => s.sites.surface.thermal], ['packagingOut', s => s.resources]]) {
    const s = JSON.parse(original);
    owner(s)[key] = 0;
    const escapedKey = `"\\u${key.charCodeAt(0).toString(16).padStart(4, '0')}${key.slice(1)}"`;
    assert.throws(() => deserialize(serialize(s).replace(`"${key}"`, escapedKey)), /Legacy save contains/);
  }
  const old = JSON.parse(original);
  old.sites.surface.thermal.equipment += 2;
  assert.throws(() => deserialize(serialize(old)), /Stored heat does not balance/);
});

test('schema85 rejects unowned or invalid energy, empty suits, and malformed packaging ledgers', () => {
  const s = deserialize(original);
  const reject = (owner, key, value, pattern) => {
    const existed = Object.hasOwn(owner, key), before = owner[key];
    owner[key] = value;
    assert.throws(() => deserialize(serialize(s)), pattern);
    if (existed) owner[key] = before;
    else delete owner[key];
  };
  for (const value of [-1, null, '12', {}]) {
    reject(s.shuttle.freight, '_airHeat', value, /Invalid packaged air/);
    reject(s.crew[0], 'suitHeat', value, /Invalid suit heat/);
  }
  for (const owner of [s.resources, s.crew[0], s.sites.surface.thermal, s.shuttle.supplies]) reject(owner, '_airHeat', 0, /Invalid packaged air/);
  reject(s.shuttle.freight, 'suitHeat', 0, /Invalid suit heat/);
  s.crew[0].oxygen = 0;
  reject(s.crew[0], 'suitHeat', 0, /Invalid suit heat/);
  for (const key of ['packagingIn', 'packagingOut']) {
    reject(s.resources, key, 0, /Invalid thermal packaging ledger owner/);
    reject(s.sites.surface.thermal, key, -1, /thermal/i);
    reject(s.sites.surface.thermal, key, undefined, /thermal/i);
    reject(s.sites.surface.thermal, key, 2, /Stored heat does not balance/);
  }
});
