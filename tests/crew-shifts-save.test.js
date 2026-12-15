import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { deserialize, serialize, step, order } from '../src/simulation.js';
import { setCrewShift, crewShiftStatus } from '../src/crew-shifts.js';
import { validateOriginalCrewShifts, validateCrewShifts } from '../src/crew-shift-persistence.js';
import { setLifePolicy } from '../src/crew-life.js';
import { contactRecruits } from '../src/population.js';
import { setProductionOrder, operateMachine } from '../src/production.js';
import { haul } from '../src/industry.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { pathTo } from '../src/navigation.js';

const file = suffix => readFileSync(new URL(`./fixtures/crew-shifts-schema123.${suffix}`, import.meta.url));
const raw123 = gunzipSync(file('json.gz')).toString(), provenance = JSON.parse(file('provenance.json'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const current = () => deserialize(raw123);
const first = s => s.crew[0];
const depot = s => s.sites.surface.tiles.find(t => t.building === 'stockpile');
const farm = s => s.sites.surface.tiles.find(t => t.building === 'farm');
const ok = result => assert.equal(result.ok, true, result.message);
const roundTrip = s => { const bytes = serialize(s), copy = deserialize(bytes); assert.equal(serialize(copy), bytes); return copy; };
function configure(s, shift = 'day', id = first(s).id) { ok(setCrewShift(s, id, shift)); return s; }
function validBase() { const s = configure(current()); validateCrewShifts(s); roundTrip(s); return s; }
function scheduledRest() {
  const s = configure(current(), 'night'); step(s);
  assert.equal(first(s).intent?.type, 'leisure'); assert.equal(first(s).intent.shiftRest, true); roundTrip(s); return s;
}
function rejectJSON(base, change, loaderError = /crew shifts/i) {
  const s = structuredClone(base); change(s); const bytes = JSON.stringify(s);
  assert.throws(() => validateCrewShifts(s), /crew shifts/i);
  assert.throws(() => deserialize(bytes), loaderError); assert.equal(JSON.stringify(s), bytes);
}

test('crew shifts genuine123 changes only version and preserves exact two-tick depot-policy continuation', () => {
  assert.equal(hash(file('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw123), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '725135673224abd3f34911c915d5ff2e1b35c1484105e238be460a1576f5a9ff');
  assert.equal(provenance.sourceFileCount, 225); assert.equal(provenance.tickCap, 2);
  assert.deepEqual(provenance.commands.map(action => action.id), ['depot.reserve']);
  assert.equal(hash(JSON.stringify(provenance.commands)), provenance.actionTraceSHA256);
  const original = JSON.parse(raw123), s = current();
  assert.equal(original.version, 123); assert.equal(original.tick, 0); assert.equal(s.version, VERSION);
  original.version = VERSION; assert.equal(serialize(s), serialize(original)); roundTrip(s);
  assert.ok(s.crew.every(c => !Object.hasOwn(c, 'workShift') && !Object.hasOwn(c.intent || {}, 'shiftRest')));
  assert.deepEqual(depot(s).storage.withdrawalReserves, provenance.start.depotReserves);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick); assert.equal(s.rng, provenance.continuation.rng);
  assert.ok(s.crew.every(c => !Object.hasOwn(c, 'workShift') && !Object.hasOwn(c.intent || {}, 'shiftRest')));
  const future = JSON.parse(serialize(s)); future.version = 123;
  assert.equal(hash(JSON.stringify(future)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('crew shifts absent day night and removed preferences preserve exact saves and native next ticks', () => {
  const removed = configure(current()); configure(removed, 'any');
  const cases = [current(), configure(current()), configure(current(), 'night'), removed];
  assert.deepEqual(cases.map(s => first(s).workShift), [undefined, 'day', 'night', undefined]);
  for (const s of cases) {
    const before = serialize(s); validateOriginalCrewShifts(s); validateCrewShifts(s); crewShiftStatus(s, first(s)); assert.equal(serialize(s), before);
    const copy = roundTrip(s); step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  }
});

test('crew shifts keep independent canonical roster preferences and do not configure recruitment offers', () => {
  const s = current();
  for (let i = 0; i < s.crew.length; i++) configure(s, i % 2 ? 'night' : 'day', s.crew[i].id);
  ok(contactRecruits(s)); roundTrip(s);
  assert.ok(s.population.offer); assert.equal(Object.hasOwn(s.population.offer, 'workShift'), false);
  assert.equal(Object.hasOwn(s.population.offer, 'shiftRest'), false);
  assert.deepEqual(s.crew.map(c => c.workShift), ['day', 'night', 'day', 'night', 'day', 'night', 'day']);
  rejectJSON(s, copy => { copy.population.offer.workShift = 'day'; });
});

test('crew shifts preserve native scheduled leisure and a marker pending removal after any-time configuration', () => {
  const s = scheduledRest(), before = structuredClone(first(s).intent), copy = roundTrip(s);
  assert.deepEqual(first(copy).intent, before); step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
  configure(s, 'any'); assert.equal(Object.hasOwn(first(s), 'workShift'), false);
  assert.equal(first(s).intent.shiftRest, true);
  const pending = roundTrip(s); assert.deepEqual(first(pending).intent, first(s).intent);
  step(s); step(pending); assert.equal(serialize(pending), serialize(s));
  assert.notEqual(first(s).intent?.shiftRest, true); roundTrip(s);
});

test('crew shifts retain manual leisure without adding a scheduler marker and preserve work-focused policies', () => {
  const manual = current(); ok(setLifePolicy(manual, first(manual).id, 'rest')); step(manual);
  assert.equal(first(manual).intent?.type, 'leisure'); assert.equal(Object.hasOwn(first(manual).intent, 'shiftRest'), false); roundTrip(manual);
  configure(manual, 'night'); roundTrip(manual); configure(manual, 'any'); step(manual);
  assert.equal(first(manual).life.policy, 'rest'); assert.equal(first(manual).intent?.type, 'leisure');
  assert.equal(Object.hasOwn(first(manual).intent, 'shiftRest'), false); roundTrip(manual);
  const focused = configure(current(), 'night'); ok(setLifePolicy(focused, first(focused).id, 'work')); step(focused);
  assert.equal(first(focused).life.policy, 'work'); assert.equal(first(focused).intent?.shiftRest, true); roundTrip(focused);
});

// Save-format preparation transfers existing founder supplies with native
// custody routines. These cases do not claim an elapsed-colony work journey.
test('crew shifts preserve paid farm batch and progress across off-duty configuration and reload', () => {
  const s = current(), site = s.sites.surface, t = farm(s), c = first(s);
  const parcel = extract(depot(s).stock, { water: 1, fertilizer: .25 }); assert.ok(parcel); add(t.machine.input, parcel); syncResources(s);
  ok(setProductionOrder(s, site.id, t.x, t.y, 'batches', 2, t.z));
  const result = order(s, site.id, t.x, t.y, 'operate', t.building, t.z); ok(result); c.job = result.job.id; result.job.worker = c.id;
  operateMachine(s, c, result.job, site, pathTo); syncResources(s);
  assert.equal(t.machine.batch.water, 1); assert.ok(t.machine.progress > 0); roundTrip(s);
  const paid = structuredClone({ batch: t.machine.batch, progress: t.machine.progress, order: t.machine.order, recipeId: t.machine.recipeId, batchRecipeId: t.machine.batchRecipeId });
  configure(s, 'night'); const copy = roundTrip(s), m = farm(copy).machine;
  assert.deepEqual({ batch: m.batch, progress: m.progress, order: m.order, recipeId: m.recipeId, batchRecipeId: m.batchRecipeId }, paid);
  assert.deepEqual(totalResources(copy), totalResources(s));
  step(s); step(copy); assert.equal(serialize(copy), serialize(s)); roundTrip(s);
});

test('crew shifts preserve already-carried source cargo and native delivery through save reload', () => {
  const s = current(), c = first(s), t = farm(s), source = depot(s), target = { x: t.x, y: t.y, z: t.z };
  c.intent = { type: 'haul', target: { x: source.x, y: source.y, z: source.z }, source: 'stock', items: { water: 1 }, destination: { kind: 'input', target } };
  for (let i = 0; i < 4 && !c.carry; i++) haul(s, c, s.sites.surface, pathTo);
  assert.equal(c.carry?.water, 1); syncResources(s); roundTrip(s);
  const payload = structuredClone(c.carry); configure(s, 'night'); assert.deepEqual(c.carry, payload);
  const before = totalResources(s), copy = roundTrip(s);
  for (const state of [s, copy]) {
    const crew = first(state);
    for (let i = 0; i < 8 && crew.carry; i++) haul(state, crew, state.sites.surface, pathTo);
    assert.equal(crew.carry, null); assert.equal(farm(state).machine.input.water, 1);
    syncResources(state); assert.deepEqual(totalResources(state), before); roundTrip(state);
  }
  assert.equal(serialize(copy), serialize(s));
});

test('crew shifts original123 rejects work preferences scheduled rest and aliases before migration', () => {
  const base = JSON.parse(raw123); assert.equal(serialize(deserialize(raw123)), serialize({ ...base, version: VERSION }));
  for (const change of [
    s => { first(s).workShift = 'day'; }, s => { s.crew_work_shift = 'night'; },
    s => { s.extra = { WorkShiftShadow: 'day' }; }, s => { s.shift_rest = true; },
    s => { first(s).intent = { type: 'leisure', target: null, started: 0, rested: 0, shiftRest: true }; },
  ]) {
    const s = structuredClone(base); change(s); const before = JSON.stringify(s);
    assert.throws(() => validateOriginalCrewShifts(s), /crew shifts/i);
    assert.throws(() => deserialize(before), /crew shifts/i); assert.equal(JSON.stringify(s), before);
  }
  for (const originalVersion of [40, 97, 122, 123]) {
    validateOriginalCrewShifts(base, originalVersion);
    const s = structuredClone(base); s.version = VERSION; first(s).workShift = 'day';
    assert.throws(() => validateOriginalCrewShifts(s, originalVersion), /crew shifts/i);
  }
});

test('crew shifts reject noncanonical preference values and scheduled-rest markers from admitted bases', () => {
  const base = validBase(), resting = scheduledRest();
  for (const value of [null, false, true, 0, 1, '', 'any', 'Day', 'night ', {}, []]) rejectJSON(base, s => { first(s).workShift = value; });
  for (const value of [false, null, 0, 1, 'true', {}, []]) rejectJSON(resting, s => { first(s).intent.shiftRest = value; });
  for (const key of ['target', 'started', 'rested']) {
    const s = structuredClone(resting); delete first(s).intent[key]; assert.throws(() => validateCrewShifts(s), /crew shifts/i);
  }
  const undefinedShift = structuredClone(base); first(undefinedShift).workShift = undefined;
  assert.throws(() => validateCrewShifts(undefinedShift), /crew shifts/i);
});

test('crew shifts reject foreign shadow and duplicate roster ownership', () => {
  const base = validBase();
  for (const change of [
    s => { s.workShift = 'day'; }, s => { first(s).life.workShift = 'night'; },
    s => { s.sites.surface.workShift = 'night'; }, s => { s.extra = { id: 'crew-0', workShift: 'day' }; },
    s => { first(s).work_shift = 'day'; }, s => { first(s).crewShift = 'day'; }, s => { first(s).workShiftShadow = 'day'; },
    s => { first(s).shiftRest = true; },
  ]) rejectJSON(base, change);
  for (const change of [
    s => { s.extra = first(s); }, s => { s.extra = s.crew; }, s => { s.crew[1] = first(s); },
    s => { s.crew[1].id = first(s).id; }, s => { first(s).id = 'crew-7'; },
  ]) {
    const s = structuredClone(base); change(s); assert.throws(() => validateCrewShifts(s), /crew shifts/i);
  }
});

test('crew shifts scheduled-rest markers require unique native leisure intent ownership', () => {
  const base = scheduledRest();
  for (const change of [
    s => { s.shiftRest = true; }, s => { first(s).life.shiftRest = true; },
    s => { s.extra = structuredClone(first(s).intent); }, s => { first(s).intent.shift_rest = true; },
  ]) rejectJSON(base, change);
  for (const change of [
    s => { first(s).intent.type = 'meal'; }, s => { first(s).intent.type = 'rest'; },
    s => { s.extra = first(s).intent; }, s => { s.crew[1].intent = first(s).intent; },
    s => { first(s).intent = Object.assign([], first(s).intent); },
  ]) {
    const s = structuredClone(base); change(s); assert.throws(() => validateCrewShifts(s), /crew shifts/i);
  }
});

test('crew shifts descriptors prototypes symbols and hidden aliases reject without invoking getters', () => {
  const base = validBase(), resting = scheduledRest(); let reads = 0;
  const get = () => { reads++; throw new Error('must not invoke getter'); };
  for (const change of [
    s => { Object.defineProperty(first(s), 'workShift', { enumerable: false }); },
    s => { Object.defineProperty(first(s), 'workShift', { enumerable: true, get }); },
    s => { first(s)[Symbol('workShift')] = 'night'; },
    s => { Object.defineProperty(s, 'extra', { value: first(s), enumerable: false }); },
    s => { Object.setPrototypeOf(first(s), { workShiftShadow: 'day' }); },
    s => { Object.defineProperty(first(s), 'id', { enumerable: true, get }); },
    s => { Object.defineProperty(s, 'crew', { enumerable: true, get }); s.extra = first(base); },
    s => { Object.defineProperty(s, 'version', { enumerable: true, get }); },
  ]) {
    const s = structuredClone(base); change(s); assert.throws(() => validateCrewShifts(s), /crew shifts/i); assert.equal(reads, 0);
  }
  for (const change of [
    s => { Object.defineProperty(first(s).intent, 'shiftRest', { enumerable: false }); },
    s => { Object.defineProperty(first(s).intent, 'shiftRest', { enumerable: true, get }); },
    s => { Object.defineProperty(first(s).intent, 'type', { enumerable: true, get }); },
    s => { Object.defineProperty(first(s).intent, 'target', { enumerable: true, get }); },
    s => { Object.setPrototypeOf(first(s).intent, { shiftRest: true }); },
  ]) {
    const s = structuredClone(resting); change(s); assert.throws(() => validateCrewShifts(s), /crew shifts/i); assert.equal(reads, 0);
  }
  for (const change of [
    s => { Object.defineProperty(s, 'workShift', { get }); },
    s => { Object.setPrototypeOf(s, { shiftRest: true }); },
    s => { s[Symbol('crew_work_shift')] = 'day'; },
    s => { Object.defineProperty(s, 'version', { get }); },
  ]) {
    const s = JSON.parse(raw123); change(s); assert.throws(() => validateOriginalCrewShifts(s), /crew shifts/i); assert.equal(reads, 0);
  }
});
