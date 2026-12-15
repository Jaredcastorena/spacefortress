import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize } from '../src/simulation.js';
import { asLegacyPhysiologyFixture } from './helpers/legacy-physiology-fixture.js';
import { projectPrePhysiology } from './helpers/legacy-projection.js';

// One bounded fixture guard/purity case; no simulation steps or historical
// oracle regeneration. Native runtime behavior remains covered separately.
test('legacy physiology fixture declaration changes only founder profiles and rejects evolved or recruited states', () => {
  const state = createGame(1159, { regionSchema: 2 }), before = serialize(state);
  const expected = JSON.parse(before); for (const c of expected.crew) c.needsProfile = 'legacy';
  const fixture = asLegacyPhysiologyFixture(state);
  assert.deepEqual(fixture, expected); assert.equal(serialize(state), before);
  assert.notEqual(fixture, state); assert.notEqual(fixture.crew[0], state.crew[0]);
  assert.throws(() => projectPrePhysiology(state), /physiology/);
  const projected = projectPrePhysiology(fixture);
  for (const c of expected.crew) { delete c.speciesId; delete c.needsProfile; }
  assert.deepEqual(projected, expected);
  const uncontacted = JSON.parse(before);
  uncontacted.population = { nextOffer: 1, cooldownUntil: 0, offer: null, arrivals: [], last: null };
  const emptyBefore = serialize(uncontacted), emptyFixture = asLegacyPhysiologyFixture(uncontacted);
  assert.deepEqual(emptyFixture.population, uncontacted.population); assert.equal(serialize(uncontacted), emptyBefore);
  for (const mutate of [
    s => { s.tick = 1; },
    s => { s.crew.pop(); },
    s => { s.crew[0].id = 'crew-7'; },
    s => { s.crew[0].speciesId = 'moth'; },
    s => { s.crew[0].needsProfile = 'legacy'; },
    s => { s.population = { nextOffer: 2, cooldownUntil: 0, offer: { id: 'recruit-1', speciesId: 'crest', needsProfile: 'native' }, arrivals: [], last: null }; },
    s => { s.population = { nextOffer: 2, cooldownUntil: 0, offer: null, arrivals: [{ crew: 'crew-7' }], last: null }; },
    s => { s.population = { nextOffer: 2, cooldownUntil: 300, offer: null, arrivals: [], last: { outcome: 'declined' } }; },
  ]) {
    const bad = JSON.parse(before); mutate(bad); const untouched = serialize(bad);
    assert.throws(() => asLegacyPhysiologyFixture(bad), /physiology/); assert.equal(serialize(bad), untouched);
  }
  let reads = 0;
  const accessor = JSON.parse(before);
  Object.defineProperty(accessor.crew[0], 'needsProfile', { enumerable: true, get() { reads++; return 'native'; } });
  assert.throws(() => asLegacyPhysiologyFixture(accessor), /physiology/); assert.equal(reads, 0);
});
