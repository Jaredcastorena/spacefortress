import { speciesIdForIndex } from '../../src/crew-physiology.js';
import { validatePhysiology } from '../../src/crew-physiology-persistence.js';

const fail = () => { throw new Error('Invalid legacy physiology fixture declaration.'); };
const data = (owner, key) => {
  const d = Object.getOwnPropertyDescriptor(owner, key);
  return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined;
};
function uncontacted(population) {
  const fields = ['nextOffer', 'cooldownUntil', 'offer', 'arrivals', 'last'];
  if (Reflect.ownKeys(population).length !== fields.length || fields.some(key => data(population, key) === undefined)) return false;
  const arrivals = data(population, 'arrivals');
  return data(population, 'nextOffer') === 1 && data(population, 'cooldownUntil') === 0
    && data(population, 'offer') === null && data(population, 'last') === null
    && Array.isArray(arrivals) && Object.getPrototypeOf(arrivals) === Array.prototype
    && arrivals.length === 0 && Reflect.ownKeys(arrivals).length === 1;
}

// Explicit setup for newly constructed synthetic historical inputs only. Never
// use this to erase the need-rate history of an evolved native colony.
export function asLegacyPhysiologyFixture(state) {
  validatePhysiology(state);
  if (data(state, 'tick') !== 0 || state.crew.length !== 7) fail();
  const ids = new Set(state.crew.map(c => c.id));
  if (Array.from({ length: 7 }, (_, index) => `crew-${index}`).some(id => !ids.has(id))) fail();
  if (Object.hasOwn(state, 'population') && !uncontacted(state.population)) fail();
  if (state.crew.some(c => c.needsProfile !== 'native' || c.speciesId !== speciesIdForIndex(Number(c.id.slice(5))))) fail();
  const fixture = structuredClone(state);
  for (const c of fixture.crew) c.needsProfile = 'legacy';
  return fixture;
}
