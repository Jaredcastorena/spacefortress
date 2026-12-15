import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { deserialize, serialize, step, updateRooms } from '../src/simulation.js';
import { CARRY_CAPACITY, extract, syncResources, totalResources } from '../src/inventory.js';
import { orderResourceRelocation } from '../src/resource-relocation.js';
import { setPileHold } from '../src/storage.js';
import { validateResourceRelocations } from '../src/resource-relocation-persistence.js';
import { typedFood } from '../src/food-lots.js';
import { packagedWater, packagedAir, packagedIce } from '../src/packaged-water.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/resource-relocation-schema102.${suffix}`, import.meta.url));
const raw = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const current = () => deserialize(raw), pos = t => ({ x: t.x, y: t.y, z: t.z });
const tile = (s, x = 8, y = 10, z = 0) => s.sites.surface.tiles.find(t => t.x === x && t.y === y && t.z === z);
const job = s => s.jobs.find(j => j.kind === 'relocateResource');
const roundTrip = s => { const text = serialize(s), loaded = deserialize(text); assert.equal(serialize(loaded), text); return loaded; };
function reserved(resource = 'alloy', amount = 12.5) {
  const s = current(), before = totalResources(s);
  const result = orderResourceRelocation(s, 'surface', { ...pos(tile(s)), kind: 'stock' }, resource, amount, 10, 11, 0);
  assert.equal(result.ok, true, result.message); assert.deepEqual(totalResources(s), before); return s;
}
function carry(s) {
  const j = job(s), c = s.crew.find(c => !c.job && !c.carry && c.site === j.site);
  assert.ok(c); c.intent = null; c.carry = extract(j.sources[0].items, { [j.relocationResource]: Math.min(CARRY_CAPACITY, j.cost[j.relocationResource]) });
  c.delivery = { kind: 'job', job: j.id, target: pos(j) }; c.job = j.id; j.worker = c.id; return c;
}
function stage(s) { const j = job(s); j.materials = j.sources[0].items; j.sources[0].items = {}; }

test('resource save genuine schema102 migrates version-only and matches two actual old-source continuation ticks', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '747629f142e4a72fa596d69344ed004ce93786fb422ed8aa175314287f37bae1');
  assert.equal(provenance.sourceCommit, 'd4adbef5453e05cfd815f3e3dca812730eee1dc4');
  const old = JSON.parse(raw), s = current();
  assert.equal(old.version, 102); assert.equal(old.tick, 0); assert.equal(old.region.schema, 3); assert.ok(VERSION >= 103);
  assert.deepEqual(tile(old).storage.withdrawalHolds, ['ore']); assert.deepEqual(provenance.commands.map(c => c.id), ['depot.hold']);
  old.version = VERSION; assert.equal(serialize(projectPreHydration(s)), serialize(old)); roundTrip(s);
  step(s, provenance.continuation.ticks); assert.equal(s.tick, provenance.continuation.tick);
  const continued = projectPreHydration(JSON.parse(serialize(s))); continued.version = 102;
  assert.equal(hash(JSON.stringify(continued)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('resource save schema102 rejects raw new fields and jobs before migration', () => {
  for (const extra of [{ relocationResource: 'alloy' }, { kind: 'relocateResource' }, { pileHolds: ['alloy'] }]) {
    const s = JSON.parse(raw); s.detached = extra;
    assert.throws(() => deserialize(serialize(s)), /resource relocation/);
  }
  const encoded = raw.replace('"version":102', '"version":102,"detached":{"pile\\u0048olds":["alloy"]}');
  assert.notEqual(encoded, raw); assert.throws(() => deserialize(encoded), /resource relocation/);
});

test('resource save preserves reserved, partially carried, staged and interrupted physical ownership', () => {
  for (const kind of ['stock', 'drop', 'imports', 'output']) {
    const s = reserved(), j = job(s); j.sources[0].kind = kind;
    roundTrip(s);
    const carried = structuredClone(s); carry(carried); roundTrip(carried);
    const staged = structuredClone(s); stage(staged); roundTrip(staged);
    const interrupted = structuredClone(s), ji = job(interrupted), parcel = ji.sources[0].items;
    ji.sources[0].items = {}; ji.sources.push({ x: 9, y: 10, z: 0, kind: 'drop', items: parcel }); roundTrip(interrupted);
  }
});

test('resource save preserves food lots and permanent partial loss without replacement claims', () => {
  const s = reserved('food', 5), j = job(s); j.sources[0].items = typedFood('fungalcap', 3, 10);
  j.missingFood = j.foodSpoiled = 2; tile(s).drop = { waste: 2 }; syncResources(s);
  const loaded = roundTrip(s); assert.equal(job(loaded).cost.food, 5); assert.equal(job(loaded).missingFood, 2);
  stage(loaded); roundTrip(loaded);
  const invalid = structuredClone(s); job(invalid).foodSpoiled = 1;
  assert.throws(() => deserialize(serialize(invalid)), /resource relocation/);
  const wholly = structuredClone(s); job(wholly).sources[0].items = {}; job(wholly).missingFood = job(wholly).foodSpoiled = 5;
  assert.throws(() => deserialize(serialize(wholly)), /resource relocation/);
});

test('resource save preserves nonreference water ice and air heat through ownership stages', () => {
  for (const [resource, parcel] of [['water', packagedWater(2, 500)], ['ice', packagedIce(2, 10)], ['air', packagedAir(2, 200)]]) {
    const s = reserved('water', 2), j = job(s); j.relocationResource = resource; j.cost = { [resource]: 2 }; j.sources[0].items = parcel;
    roundTrip(s); carry(s); roundTrip(s);
  }
});

test('resource save admits blocked installed targets and held empty piles without granting stock', () => {
  const s = reserved(), j = job(s), target = tile(s, j.x, j.y, j.z), before = totalResources(s);
  target.terrain = 'rock'; updateRooms(s.sites.surface); j.blockedReason = 'Destination blocked';
  validateResourceRelocations(s); roundTrip(s);
  assert.equal(setPileHold(s, 'surface', 9, 10, 'alloy', true, 0).ok, true); assert.equal(tile(s, 9, 10).drop, null);
  const loaded = roundTrip(s); assert.deepEqual(tile(loaded, 9, 10).pileHolds, ['alloy']); assert.deepEqual(totalResources(loaded), before);
  assert.equal(setPileHold(loaded, 'surface', 9, 10, 'alloy', false, 0).ok, true); assert.equal(Object.hasOwn(tile(loaded, 9, 10), 'pileHolds'), false); roundTrip(loaded);
});

test('resource save rejects cross-floor source, carrier and target corruption and cross-resource parcels', () => {
  const s = reserved(); carry(s);
  for (const change of [v => { job(v).z = 99; }, v => { job(v).sources[0].z = 99; }, v => { v.crew.find(c => c.delivery?.job === job(v).id).z = 99; },
    v => { v.crew.find(c => c.delivery?.job === job(v).id).delivery.target.z = 99; }, v => { job(v).sources[0].items.food = 1; },
    v => { tile(v).stock.pileHolds = ['alloy']; }, v => { tile(v).pileHolds = ['alloy', 'alloy']; }]) {
    const copy = structuredClone(s); change(copy); assert.throws(() => deserialize(serialize(copy)), /resource relocation/);
  }
});
