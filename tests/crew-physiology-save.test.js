import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { CREW_SPECIES_IDS, speciesIdForIndex, physiologyStatus, crewAnatomy } from '../src/crew-physiology.js';
import { gateOriginalPhysiology, migratePhysiology, validatePhysiology } from '../src/crew-physiology-persistence.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { projectPrePhysiology } from './helpers/legacy-projection.js';

const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/crew-physiology-schema112.${suffix}`, import.meta.url));
const raw112 = gunzipSync(fixture('json.gz')).toString();
const provenance = JSON.parse(fixture('provenance.json'));
const roundtrip = s => { const bytes = serialize(s), restored = deserialize(bytes); assert.equal(serialize(restored), bytes); return restored; };
const identify = c => ({ speciesId: c.speciesId, needsProfile: c.needsProfile });
function raw() {
  return { version: VERSION, tick: 0, rng: 19, crew: [0, 1].map(index => ({ id: `crew-${index}`, speciesId: speciesIdForIndex(index), needsProfile: 'native', hunger: 75, hydration: 80 })), population: { offer: { id: 'recruit-1', speciesId: 'moth', needsProfile: 'native' } } };
}
function oldRaw() {
  const s = raw(); s.version = 112;
  for (const owner of [...s.crew, s.population.offer]) { delete owner.speciesId; delete owner.needsProfile; }
  return s;
}
const rejects = change => { const s = raw(); change(s); assert.throws(() => validatePhysiology(s), /crew physiology/i); };
const act = (s, id, args = {}) => { const result = executeAction(s, id, args); assert.equal(result.ok, true, result.message); return result; };

test('physiology save genuine112 retains legacy rates art paid work RNG and exact two-tick old continuation', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw112), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'b59acf19bd8d82061e4f1aa567013324286cd4eb157d095c67c078ecf152cfc2');
  const old = JSON.parse(raw112), s = deserialize(raw112);
  assert.equal(old.version, 112); assert.equal(old.tick, 2); assert.equal(s.version, VERSION);
  assert.equal(s.population.offer.phase, 'inbound'); assert.ok(s.jobs.some(j => j.kind === 'build' && j.building === 'floor'));
  for (const c of s.crew) {
    assert.equal(c.speciesId, speciesIdForIndex(Number(c.id.slice(5)))); assert.equal(c.needsProfile, 'legacy');
    assert.equal(crewAnatomy(c), CREW_SPECIES_IDS[Number(c.id.slice(5)) % 7]);
    assert.deepEqual(physiologyStatus(c).rates, { hungerPerTick: .05, hydrationPerTick: .04 });
    assert.ok(c.hydration < 90 && c.hydration > 85);
  }
  assert.deepEqual(identify(s.population.offer), { speciesId: speciesIdForIndex(s.crew.length), needsProfile: 'legacy' });
  const before = projectPrePhysiology(s); before.version = 112; assert.equal(hash(before), provenance.jsonSHA256); roundtrip(s);
  step(s, provenance.continuation.ticks);
  for (const expected of provenance.continuation.crew) {
    const c = s.crew.find(person => person.id === expected.id); assert.equal(c.hunger, expected.hunger); assert.equal(c.hydration, expected.hydration);
  }
  assert.equal(s.rng, provenance.continuation.rng); assert.equal(s.tick, provenance.continuation.tick);
  const after = projectPrePhysiology(s); after.version = 112; assert.equal(hash(after), provenance.continuation.jsonSHA256); roundtrip(s);
});

test('physiology migration changes only identity fields using IDs and eventual offer index without RNG', () => {
  const s = oldRaw(); s.crew.reverse(); s.crew[0].id = 'crew-6'; s.population.offer.profileIndex = 5;
  const before = structuredClone(s); migratePhysiology(s, 112);
  assert.deepEqual(s.crew.map(identify), [{ speciesId: 'cephalid', needsProfile: 'legacy' }, { speciesId: 'crest', needsProfile: 'legacy' }]);
  assert.deepEqual(identify(s.population.offer), { speciesId: 'cyclops', needsProfile: 'legacy' });
  const projected = projectPrePhysiology({ ...s, version: VERSION }); projected.version = before.version;
  assert.deepEqual(projected, before); assert.equal(s.rng, before.rng);
  const absent = oldRaw(); delete absent.population; migratePhysiology(absent, 112); assert.equal(Object.hasOwn(absent, 'population'), false);
});

test('physiology migration preflights all owners and never repairs current missing fields', () => {
  for (const change of [s => Object.preventExtensions(s.crew[1]), s => { s.crew[1].id = 'crew-0'; }, s => { s.copy = s.crew; }, s => { s.population.offer = s.crew[0]; }]) {
    const s = oldRaw(); change(s); const first = JSON.stringify(s.crew[0]);
    assert.throws(() => migratePhysiology(s, 112), /crew physiology/i); assert.equal(JSON.stringify(s.crew[0]), first);
  }
  const current = raw(); delete current.crew[0].speciesId; const bytes = JSON.stringify(current); migratePhysiology(current, 113);
  assert.equal(JSON.stringify(current), bytes); assert.throws(() => validatePhysiology(current), /crew physiology/i);
});

test('physiology original schemas reject injected crew offer escaped and shadow identities before migration', () => {
  for (const version of [40, 111, 112]) for (const key of ['speciesId', 'needsProfile']) {
    for (const owner of [s => s.crew[0], s => s.population.offer]) {
      const s = oldRaw(); s.version = version; owner(s)[key] = key === 'speciesId' ? 'crest' : 'legacy';
      const bytes = JSON.stringify(s); assert.throws(() => gateOriginalPhysiology(s, version), /crew physiology/i);
      assert.throws(() => gateOriginalPhysiology(bytes.replace(`"${key}"`, `"\\u${key.charCodeAt(0).toString(16).padStart(4, '0')}${key.slice(1)}"`), version), /crew physiology/i);
      assert.equal(JSON.stringify(s), bytes);
    }
  }
  for (const key of ['species_id', 'NeedsProfile', 'needs-profile']) { const s = oldRaw(); s.crew[0][key] = 'legacy'; assert.throws(() => gateOriginalPhysiology(s, 112), /crew physiology/i); }
  for (const owner of [s => s.crew[0], s => s.population.offer]) {
    const s = JSON.parse(raw112); owner(s).speciesId = 'crest'; assert.throws(() => deserialize(JSON.stringify(s)), /crew physiology/i);
  }
});

test('physiology current saves require known canonical identity pairs on every crew and active offer', () => {
  for (const key of ['speciesId', 'needsProfile']) for (const pick of [s => s.crew[0], s => s.population.offer]) {
    rejects(s => { delete pick(s)[key]; });
    for (const value of [null, '', 'unknown', 0, false, {}, []]) rejects(s => { pick(s)[key] = value; });
  }
  for (const speciesId of CREW_SPECIES_IDS) for (const needsProfile of ['native', 'legacy']) {
    const s = raw(); Object.assign(s.crew[0], { speciesId, needsProfile }); Object.assign(s.population.offer, { speciesId, needsProfile });
    const before = JSON.stringify(s); validatePhysiology(s); assert.equal(JSON.stringify(s), before);
  }
  const current = createGame(1152); delete current.crew[0].needsProfile; assert.throws(() => deserialize(serialize(current)), /crew physiology/i);
});

test('physiology descriptors inheritance array shadows and aliases reject without invoking getters', () => {
  let reads = 0;
  for (const key of ['speciesId', 'needsProfile']) {
    rejects(s => Object.defineProperty(s.crew[0], key, { enumerable: true, get() { reads++; return 'crest'; } }));
    rejects(s => Object.defineProperty(s.population.offer, key, { value: 'legacy', enumerable: false }));
    rejects(s => { delete s.crew[0][key]; Object.setPrototypeOf(s.crew[0], { [key]: 'legacy' }); });
    const old = oldRaw(); Object.setPrototypeOf(old.crew, Object.assign(Object.create(Array.prototype), { [key]: 'legacy' }));
    assert.throws(() => gateOriginalPhysiology(old, 112), /crew physiology/i);
  }
  for (const change of [s => { s.crew.speciesId = 'crest'; }, s => { s.crew.extra = s.crew[0]; }, s => { delete s.crew[1]; }, s => { s.crew[1] = s.crew[0]; }, s => { s.population.offer = s.crew[0]; }, s => { s.other = s.crew; }, s => { s.self = s; }, s => { s.resources = { needsProfile: 'native' }; }, s => { s.crew[0][Symbol('speciesId')] = 'crest'; }]) rejects(change);
  assert.equal(reads, 0);
});

test('physiology current native founders preserve all seven identities and exact future save behavior', () => {
  const s = createGame(1152); assert.equal(s.version, VERSION); assert.deepEqual(s.crew.map(c => c.speciesId), CREW_SPECIES_IDS);
  assert.ok(s.crew.every(c => c.needsProfile === 'native')); const restored = roundtrip(s);
  step(s, 2); step(restored, 2); assert.equal(serialize(restored), serialize(s)); roundtrip(s);
});

test('physiology offered and inbound native identities remain exact across saves without recomputation', () => {
  const s = createGame(1153); act(s, 'population.contact');
  const expected = identify(s.population.offer), offered = roundtrip(s); assert.deepEqual(identify(offered.population.offer), expected);
  assert.equal(expected.needsProfile, 'native'); act(s, 'population.respond', { offer: s.population.offer.id, accept: true });
  const restored = roundtrip(s); assert.deepEqual(identify(restored.population.offer), expected);
  step(s, 2); step(restored, 2); assert.equal(serialize(restored), serialize(s)); assert.deepEqual(identify(s.population.offer), expected);
});

test('physiology living dead and transit current identities retain distinct saved profiles and values', () => {
  const s = currentOutpost('outbound'); s.crew[0].health = 0;
  for (const [index, c] of s.crew.entries()) { c.speciesId = CREW_SPECIES_IDS[(index + 3) % 7]; c.needsProfile = index % 2 ? 'native' : 'legacy'; }
  const before = s.crew.map(c => ({ id: c.id, health: c.health, site: c.site, hunger: c.hunger, hydration: c.hydration, ...identify(c) }));
  const restored = roundtrip(s); assert.deepEqual(restored.crew.map(c => ({ id: c.id, health: c.health, site: c.site, hunger: c.hunger, hydration: c.hydration, ...identify(c) })), before);
  assert.ok(restored.crew.some(c => c.site === 'transit')); assert.ok(restored.crew.some(c => c.health === 0));
});

test('physiology old offered contacts migrate to legacy without inventing arrivals or changing offer clocks', () => {
  const s = JSON.parse(raw112), oldOffer = s.population.offer;
  oldOffer.phase = 'offered'; for (const key of ['accepted', 'arrives', 'deadline', 'landing', 'blocked']) oldOffer[key] = null;
  const bytes = JSON.stringify(s), loaded = deserialize(bytes); assert.equal(loaded.population.offer.needsProfile, 'legacy');
  const projected = projectPrePhysiology(loaded); projected.version = 112; assert.equal(JSON.stringify(projected), bytes);
  assert.equal(loaded.population.arrivals.length, 0); roundtrip(loaded);
});

test('physiology legacy projection rejects native altered or partial identities and remains pure', () => {
  const legacy = oldRaw(); migratePhysiology(legacy, 112); legacy.version = VERSION; const before = JSON.stringify(legacy);
  projectPrePhysiology(legacy); assert.equal(JSON.stringify(legacy), before);
  for (const mutate of [s => { s.crew[0].needsProfile = 'native'; }, s => { s.crew[0].speciesId = 'moth'; }, s => { delete s.crew[0].speciesId; }, s => { s.population.offer.needsProfile = 'native'; }, s => { s.population.offer.speciesId = 'crest'; }, s => { s.crew[0].species_id = 'crest'; }, s => { s.crew.needsProfile = 'legacy'; }, s => { s.resources = { speciesId: 'crest' }; }]) {
    const s = structuredClone(legacy); mutate(s); assert.throws(() => projectPrePhysiology(s), /physiology|species|profile/i);
  }
  const original = oldRaw(); assert.deepEqual(projectPrePhysiology(original), original);
});
