// Original crew identities and abstract local food/water needs, not body chemistry.
export const CREW_SPECIES_IDS = Object.freeze(['crest', 'mantid', 'cyclops', 'frond', 'moth', 'amphibian', 'cephalid']);
export const CREW_SPECIES = Object.freeze(Object.fromEntries([
  ['crest', 'Crestkin', .05, .04],
  ['mantid', 'Kettari', .06, .03],
  ['cyclops', 'Lenskin', .055, .035],
  ['frond', 'Frondkin', .04, .05],
  ['moth', 'Dustwing', .065, .025],
  ['amphibian', 'Reedkin', .035, .055],
  ['cephalid', 'Coilkin', .045, .045],
].map(([id, name, hungerPerTick, hydrationPerTick]) => [id, Object.freeze({ id, name, anatomy: id, hungerPerTick, hydrationPerTick })])));
const LEGACY_RATES = Object.freeze({ hungerPerTick: .05, hydrationPerTick: .04 });

export function speciesIdForIndex(index) {
  return CREW_SPECIES_IDS[Number.isSafeInteger(index) && index >= 0 ? index % CREW_SPECIES_IDS.length : 0];
}
export function initializePhysiology(c, index, { legacy = false } = {}) {
  c.speciesId = speciesIdForIndex(index);
  c.needsProfile = legacy ? 'legacy' : 'native';
}
function speciesFor(c) {
  const index = typeof c?.id === 'string' ? Number(c.id.split('-')[1]) : 0;
  return Object.hasOwn(CREW_SPECIES, c?.speciesId) ? CREW_SPECIES[c.speciesId]
    : CREW_SPECIES[speciesIdForIndex(index)];
}
export function crewAnatomy(c) { return speciesFor(c).anatomy; }
export function physiologyStatus(c) {
  const species = speciesFor(c), needsProfile = c?.needsProfile === 'native' ? 'native' : 'legacy';
  const { hungerPerTick, hydrationPerTick } = needsProfile === 'native' ? species : LEGACY_RATES;
  return { speciesId: species.id, name: species.name, anatomy: species.anatomy, needsProfile,
    rates: { hungerPerTick, hydrationPerTick } };
}
