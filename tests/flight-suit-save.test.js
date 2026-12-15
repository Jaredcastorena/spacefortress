import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame, deserialize, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { extract, syncResources } from '../src/inventory.js';
import { freightReserved } from '../src/freight.js';
import { validateFreightState, validateOriginalFlightAir } from '../src/freight-persistence.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const plan = () => ({ crewIds: ['crew-6', 'crew-0'], exposureTicks: 12, homeAirMinimum: 5.5 });
function load(s, suitPlan) {
  const args = { items: { air: 18 }, topUpAir: true, ...(suitPlan ? { suitPlan } : {}) };
  const result = executeAction(s, 'freight.load', args, 'test');
  assert.ok(result.ok, result.message);
  return s.jobs.find(j => j.id === result.job);
}
function reload(s) {
  const bytes = serialize(s), restored = deserialize(bytes);
  assert.ok(serialize(restored) === bytes, 'pending shipment survives reload exactly');
  return restored;
}

test('saved flight air uses the ordered suit readings and the service shortfall, even as crew change', () => {
  const s = fresh();
  s.shuttle.supplies = extract(at(s.sites.surface, 8, 10).stock, { air: 2.25 });
  syncResources(s);
  s.crew[0].oxygen = 98.8;
  const job = load(s, plan());
  assert.deepEqual(job.flightSuitPlan, { ...plan(), oxygen: [100, 98.8] });
  assert.equal(job.flightAir, 12 - 2.25);
  assert.deepEqual(job.cost, { air: 27.75 });
  s.crew[6].oxygen = 70;
  s.crew[0].oxygen = 100;
  const restored = reload(s);
  assert.equal(freightReserved(restored), 18);
  // Check just the freight rule. Roster transitions have their own validators.
  restored.crew[6].site = 'wreck';
  restored.crew[0].health = 0;
  validateFreightState(restored);
  job.flightSuitPlan.exposureTicks = 0;
  assert.throws(() => deserialize(serialize(s)), /flight air/i);
});

test('a capped projection for one crew member reloads with an empty suit', () => {
  const s = fresh();
  s.crew[0].oxygen = 0;
  const job = load(s, { crewIds: ['crew-0'], exposureTicks: 600, homeAirMinimum: 0 });
  assert.equal(job.flightAir, 58);
  assert.deepEqual(job.flightSuitPlan.oxygen, [0]);
  reload(s);
});

test('schema 155 retains the base reservation and rejects a suit snapshot even at the same target', () => {
  const s = fresh(), job = load(s);
  const legacy = () => serialize({ ...s, version: 155 });
  assert.ok(!Object.hasOwn(job, 'flightSuitPlan'));
  assert.ok(serialize(deserialize(legacy())) === serialize(s), 'header only migration');
  job.flightAir = 12;
  assert.throws(() => deserialize(legacy()), /flight air/i);
  job.flightAir = 10;
  job.flightSuitPlan = { ...plan(), exposureTicks: 0, oxygen: [100, 100] };
  reload(s);
  assert.throws(() => deserialize(legacy()), /flight air/i);
  for (const version of [40, 154, 155]) {
    assert.throws(() => validateOriginalFlightAir(s, version), /flight air/i);
  }
  delete job.flightAir;
  assert.throws(() => deserialize(serialize(s)), /flight air/i);
});

test('the plan and each dense list have a single owner and an exact data shape', () => {
  const s = fresh(), job = load(s, plan());
  const base = {
    version: s.version, mission: null, departure: null, shuttle: s.shuttle,
    crew: s.crew.map(({ id }) => ({ id })), jobs: [job],
  };
  function reject(change) {
    const state = structuredClone(base), j = state.jobs[0];
    change(j.flightSuitPlan, j, state);
    assert.throws(() => validateFreightState(state), /flight air/i);
  }
  for (const key of ['crewIds', 'oxygen', 'exposureTicks', 'homeAirMinimum']) reject(p => { delete p[key]; });
  for (const value of [null, [], {}, true, 1, 'plan']) reject((p, j) => { j.flightSuitPlan = value; });
  for (const key of ['suitPlan', 'flight_suit_plan', 'flightSuitPlanBackup', Symbol('flightSuitPlan')]) {
    reject((p, j) => { delete j.flightSuitPlan; j[key] = p; });
    assert.throws(() => validateOriginalFlightAir({ [key]: {} }, 155), /flight air/i);
  }
  reject((p, j, state) => { delete j.flightSuitPlan; state.shuttle.flightSuitPlan = p; });
  reject((p, j, state) => { state.crew[0].flightSuitPlan = structuredClone(p); });
  reject((p, j, state) => { state.other = p; });
  reject((p, j, state) => { state.other = p.crewIds; });
  reject((p, j, state) => { Object.defineProperty(state, 'other', { value: p.oxygen }); });
  reject((p, j) => { delete j.flightSuitPlan; Object.setPrototypeOf(j, { flightSuitPlan: p }); });
  reject((p, j) => { Object.defineProperty(j, 'flightSuitPlan', { enumerable: false }); });
  reject(p => { Object.defineProperty(p, 'extra', { value: false }); });
  reject(p => { p[Symbol('extra')] = true; });
  reject(p => { Object.setPrototypeOf(p, { extra: true }); });
  const get = () => assert.fail('validation must not call a getter');
  reject((p, j) => { Object.defineProperty(j, 'flightSuitPlan', { get }); });
  reject(p => { Object.defineProperty(p, 'exposureTicks', { get }); });
  for (const key of ['crewIds', 'oxygen']) {
    reject(p => { p[key] = []; });
    reject(p => { p[key].pop(); });
    reject(p => { delete p[key][0]; p[key].extra = true; });
    reject(p => { Object.defineProperty(p[key], '1', { enumerable: false }); });
    reject(p => { Object.defineProperty(p[key], '0', { get }); });
    reject(p => { Object.setPrototypeOf(p[key], null); });
  }
  reject(p => { p.crewIds.push('crew-1'); p.oxygen.push(100); });
  reject(p => { p.oxygen = p.crewIds; });
  for (const id of ['crew-0', 'crew-7', 'crew-06', 6, null]) reject(p => { p.crewIds[0] = id; });
  for (const value of [-1, 100.01, '100', NaN, Infinity, null]) reject(p => { p.oxygen[0] = value; });
  for (const value of [-1, 0.1, 601, '12', NaN, Infinity, null]) reject(p => { p.exposureTicks = value; });
  for (const value of [-1, 1000.01, '5', NaN, Infinity, null]) reject(p => { p.homeAirMinimum = value; });
});
