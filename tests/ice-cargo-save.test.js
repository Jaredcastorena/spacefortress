import test from 'node:test';
import { projectPrePackaging } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { RECIPES, VERSION } from '../src/data.js';
import { syncResources } from '../src/inventory.js';
import { packagedIceStatus } from '../src/packaged-water.js';
import { at, createGame, deserialize, loadFreight, order, serialize, step } from '../src/simulation.js';
import { ICE_HEAT_CAPACITY, MELTING_KELVIN, WATER_LATENT_HEAT } from '../src/water-thermal.js';

const fixture = name => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const gzip = fixture('ice-cargo-schema83.json.gz');
const raw83 = gunzipSync(gzip).toString();
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const depot = s => s.sites.surface.tiles.find(t => t.building === 'stockpile').stock;
function assertRoundTrip(s) {
  const raw = serialize(s);
  assert.equal(digest(serialize(deserialize(raw))), digest(raw));
}

test('genuine schema83 mining output migrates as 0°C solid ice with every other field preserved', () => {
  const provenance = JSON.parse(fixture('ice-cargo-schema83.provenance.json'));
  assert.equal(digest(raw83), '2c46523c235343195ed200eaef3096d565a17738833ca7a1d14839669e9dfd01');
  assert.equal(digest(raw83), provenance.jsonSha256);
  assert.equal(digest(gzip), provenance.gzipSha256);
  const old = JSON.parse(raw83), s = deserialize(raw83);
  assert.equal(old.version, 83);
  assert.equal(old.tick, 15);
  const mined = at(s.sites.surface, 17, 14).drop;
  assert.deepEqual(mined, { ice: 6 });
  const phase = packagedIceStatus(mined);
  assert.equal(phase.ice, 6);
  assert.equal(phase.liquid, 0);
  assert.equal(phase.heat, 6 * (MELTING_KELVIN - WATER_LATENT_HEAT));
  assert.ok(Math.abs(phase.kelvin - MELTING_KELVIN) < 1e-12);
  old.version = VERSION;
  assert.equal(digest(serialize(projectPrePackaging(s))), digest(serialize(old)));
  assertRoundTrip(s);
});

test('migration retains existing schema83 water heat alongside untagged mined ice', () => {
  const old = JSON.parse(raw83);
  depot(old)._waterHeat = 0;
  const loaded = deserialize(serialize(old));
  old.version = VERSION;
  assert.equal(digest(serialize(projectPrePackaging(loaded))), digest(serialize(old)));
});

test('current saves preserve both heat fields across physical freight, a depot, a loose pile and a carry', () => {
  const s = createGame(74219);
  Object.assign(depot(s), { ice: 4, _iceHeat: 400, _waterHeat: 4000 });
  syncResources(s);
  const result = loadFreight(s, { ice: 2, water: 2 });
  assert.equal(result.ok, true, result.message);
  const job = s.jobs.find(j => j.kind === 'loadCargo');
  assert.deepEqual(job.cost, { ice: 2, water: 2 });
  assert.deepEqual(job.sources[0].items, { ice: 2, _iceHeat: 200, water: 2, _waterHeat: 200 });
  const parcel = { ice: 1, _iceHeat: 0, water: 1, _waterHeat: 312 };
  s.crew.find(c => !c.intent && !c.carry && !c.job).carry = { ...parcel };
  s.sites.surface.tiles[0].drop = { ...parcel };
  s.sites.wreck.tiles.find(t => t.building === 'dock').imports = { ...parcel };
  s.shuttle.freight = { ...parcel };
  assertRoundTrip(s);
  job.cost._iceHeat = 200;
  assert.throws(() => deserialize(serialize(s)), /Invalid packaged ice heat or inventory owner/);
});

test('completed labor can wait on a partially melted committed processor batch only in current saves', () => {
  const s = createGame(74219);
  const t = at(s.sites.surface, 12, 10);
  assert.equal(order(s, 'surface', t.x, t.y, 'build', 'iceProcessor').ok, true);
  for (let ticks = 0; ticks < 80 && t.building !== 'iceProcessor'; ticks++) step(s);
  assert.equal(t.building, 'iceProcessor');
  const m = t.machine;
  m.input = { ice: 1, _iceHeat: 0 };
  m.output = { water: 2, _waterHeat: 2 * MELTING_KELVIN };
  m.batch = { ice: 2, _iceHeat: MELTING_KELVIN * (1 + ICE_HEAT_CAPACITY) };
  assert.equal(packagedIceStatus(m.batch).phase, 'mixed');
  m.progress = RECIPES.iceProcessor.duration;
  assertRoundTrip(s);
  m.batch._iceHeat = 2 * MELTING_KELVIN;
  assert.throws(() => deserialize(serialize(s)), /completed machine progress/);
  m.progress -= 1;
  assertRoundTrip(s);
  m.progress += 1;
  m.input = {}; m.output = {}; m.batch = { ice: 2 };
  const legacy = JSON.parse(raw83);
  Object.assign(at(legacy.sites.surface, t.x, t.y), { building: 'iceProcessor', machine: structuredClone(m) });
  assert.throws(() => deserialize(serialize(legacy)), /completed machine progress/);
  m.batch = {};
  assert.throws(() => deserialize(serialize(s)), /completed machine progress/);
});

test('escaped and misplaced ice heat is rejected before migration in earlier schemas', () => {
  for (const raw of [raw83, gunzipSync(fixture('packaged-water-schema82.json.gz')).toString()]) {
    const s = JSON.parse(raw);
    depot(s)._iceHeat = 0;
    const escaped = serialize(s).replace('"_iceHeat"', '"\\u005ficeHeat"');
    assert.throws(() => deserialize(escaped), /Legacy save contains packaged ice heat/);
    delete depot(s)._iceHeat;
    s.resources._iceHeat = null;
    assert.throws(() => deserialize(serialize(s)), /Legacy save contains packaged ice heat/);
  }
});

test('ice heat must be finite, have ice mass, and belong to a physical owner', () => {
  const s = deserialize(raw83);
  const claim = s.crew.find(c => c.intent?.type === 'haul').intent;
  const loose = at(s.sites.surface, 17, 14).drop;
  const bad = (owner, value) => {
    owner._iceHeat = value;
    assert.throws(() => deserialize(serialize(s)), /Invalid packaged ice/);
    delete owner._iceHeat;
  };
  for (const owner of [s.resources, claim.items, s.jobs[0].cost, s.sites.surface.thermal, s.shuttle.freight]) bad(owner, 0);
  for (const heat of [-1, loose.ice * MELTING_KELVIN + .001, null, '12', [], {}]) bad(loose, heat);
  loose._iceHeat = 59;
  const overflow = serialize(s).replace('"_iceHeat":59', '"_iceHeat":1e999');
  assert.throws(() => deserialize(overflow), /Invalid packaged ice/);
});
