import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, deserialize, serialize, startSupplyRun } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { updateSupplyPolicies } from '../src/supply-policies.js';
import { gateOriginalSupplyReturns, validateSupplyPolicies } from '../src/supply-policy-persistence.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const policy = s => s.supplyPolicies.orders[0];
function configure(s, options = {}) {
  const result = executeAction(s, 'supply.policy.configure', {
    site: 'wreck', crewIds: ['crew-0', 'crew-1'], targets: { water: 1 },
    homeReserve: { air: 30, food: 5 }, interval: 30, enabled: true, ...options,
  }, 'player');
  assert.ok(result.ok, result.message);
}
function reload(s) {
  const bytes = serialize(s), copy = deserialize(bytes);
  assert.ok(serialize(copy) === bytes, 'the entire save round trips unchanged');
  return copy;
}

test('service protection stays sparse and independent of maintenance and other standing options', () => {
  const s = fresh();
  configure(s);
  assert.ok(!Object.hasOwn(policy(s), 'protectServiceReserve'));
  const options = {
    enabled: false, prepareNext: true, maintainReserve: true, haulWait: 4, buildWait: 25,
    returnPlan: { targets: { components: 4 }, reserve: { air: 3 } },
  };
  configure(s, { ...options, protectServiceReserve: true });
  const copy = reload(s);
  assert.equal(policy(copy).protectServiceReserve, true);
  assert.equal(policy(copy).maintainReserve, true);
  assert.equal(policy(copy).enabled, false);
  assert.ok(!Object.hasOwn(policy(copy), 'serviceReserve'));
  configure(copy, { ...options, protectServiceReserve: false });
  configure(s, options);
  assert.ok(!Object.hasOwn(policy(copy), 'protectServiceReserve'));
  assert.ok(serialize(reload(copy)) === serialize(s));
});

test('a booked run never owns the standing flag or its preview, even after policy edits', () => {
  const s = fresh();
  configure(s, { protectServiceReserve: true });
  updateSupplyPolicies(s, { startSupplyRun });
  assert.equal(s.supplyRun?.phase, 'loading');
  assert.equal(policy(s).runId, s.supplyRun.id);
  assert.ok(!Object.hasOwn(policy(s), 'maintainReserve'));
  const copy = reload(s), booked = structuredClone(copy.supplyRun);
  for (const key of ['protectServiceReserve', 'serviceReserve']) assert.ok(!Object.hasOwn(booked, key));
  configure(copy, { enabled: false, maintainReserve: true, homeReserve: { air: 160 } });
  assert.ok(!Object.hasOwn(policy(copy), 'protectServiceReserve'));
  assert.deepEqual(reload(copy).supplyRun, booked);
  s.supplyRun.protectServiceReserve = true;
  assert.throws(() => validateSupplyPolicies(s), /supply policy service reserve/i);
  assert.throws(() => deserialize(serialize(s)), /supply (run|policy)/i);
});

test('schema 159 preserves old home reserves and rejects the new setting before migration', () => {
  const s = fresh();
  configure(s, { maintainReserve: true });
  const projected = () => serialize({ ...s, version: 159 });
  assert.ok(serialize(deserialize(projected())) === serialize(s), 'version-only projection changes just the header');
  configure(s, { protectServiceReserve: true });
  assert.throws(() => deserialize(projected()), /legacy save contains supply policy service reserve/i);
  const escaped = projected().replace('"protectServiceReserve"', '"\\u0070rotectServiceReserve"');
  assert.throws(() => gateOriginalSupplyReturns(escaped, 159), /legacy save contains supply policy service reserve/i);
  for (const version of [91, 145, 146, 148, 158, 159]) {
    assert.throws(() => gateOriginalSupplyReturns(s, version), /legacy save contains supply policy service reserve/i);
  }
  policy(s).protectServiceReserve = false;
  assert.throws(() => deserialize(serialize(s)), /invalid supply policy service reserve/i);
});

test('only a visible true data field on a unique standing order survives admission', () => {
  const s = fresh();
  configure(s, { protectServiceReserve: true });
  // Isolate the policy graph while keeping its real route and crew identities.
  const base = { ...s, sites: { wreck: { id: 'wreck' } }, crew: s.crew.map(({ id }) => ({ id })) };
  validateSupplyPolicies(base);
  function reject(change) {
    const copy = structuredClone(base);
    change(policy(copy), copy);
    assert.throws(() => validateSupplyPolicies(copy), /supply policy/i);
  }
  for (const value of [false, null, undefined, 0, 1, 'true', [], { enabled: true }]) {
    reject(order => { order.protectServiceReserve = value; });
  }
  for (const key of ['protect_service_reserve', 'protectServiceReserveBackup', 'serviceReserve', Symbol('protectServiceReserve')]) {
    reject(order => { order[key] = true; });
    assert.throws(() => gateOriginalSupplyReturns({ [key]: true }, 159), /supply policy service reserve/i);
  }
  reject((order, copy) => { copy.crew[0].protectServiceReserve = true; });
  reject(order => { order.homeReserve.protectServiceReserve = true; });
  reject(order => { order.lastRun = { protectServiceReserve: true }; });
  reject((order, copy) => { copy.other = copy.supplyPolicies; });
  reject((order, copy) => { copy.other = copy.supplyPolicies.orders; });
  reject((order, copy) => { Object.setPrototypeOf(copy.supplyPolicies.orders, null); });
  reject((order, copy) => { copy.supplyPolicies.orders.push(order); });
  reject((order, copy) => { Object.defineProperty(copy, 'other', { value: order }); });
  reject(order => { Object.defineProperty(order, 'protectServiceReserve', { enumerable: false }); });
  reject(order => { Object.setPrototypeOf(order, { protectServiceReserve: true }); });
  const get = () => assert.fail('policy admission must not invoke getters');
  reject(order => { Object.defineProperty(order, 'protectServiceReserve', { get }); });
  reject((order, copy) => { Object.defineProperty(copy.supplyPolicies.orders, '0', { get }); });
});
