import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, step, serialize, deserialize } from '../src/simulation.js';
import { CREW_SPECIES_IDS, physiologyStatus, crewAnatomy } from '../src/crew-physiology.js';
import { contactRecruits, respondToRecruit, updatePopulation, populationStatus, RECRUITMENT } from '../src/population.js';
import { executeAction, controlBindings } from '../src/controls.js';
import { totalResources } from '../src/inventory.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const identity = person => ({ speciesId: person.speciesId, needsProfile: person.needsProfile });
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
function offered(seed = 1153) { const s = createGame(seed); assert.equal(contactRecruits(s).ok, true); return s; }
// These direct clock changes isolate recruitment only. The final case below
// covers native ticks and canonical saves; no module-only fixture claims that.
function arrive(s) {
  const id = s.population.offer.id; assert.equal(respondToRecruit(s, id, true).ok, true);
  s.tick = s.population.offer.arrives; updatePopulation(s); return s.crew.at(-1);
}

test('native recruitment identity is deterministic and status reads do not consume RNG', () => {
  const first = offered(1154), second = offered(1154), before = serialize(first), rng = first.rng;
  const a = populationStatus(first).offer, b = populationStatus(second).offer;
  assert.deepEqual(a, b); assert.deepEqual(identity(a), identity(first.population.offer));
  assert.ok(CREW_SPECIES_IDS.includes(a.speciesId)); assert.equal(a.needsProfile, 'native');
  assert.deepEqual(physiologyStatus(a), physiologyStatus(first.population.offer));
  assert.equal(serialize(first), before); assert.equal(first.rng, rng);
});

test('candidate species has its own hash slice instead of following role or roster position', () => {
  const identities = [], mismatches = [];
  for (const seed of [1150, 1151, 1152, 1153, 1154, 1155, 1156, 1157]) {
    const s = offered(seed), offer = populationStatus(s).offer;
    identities.push(offer.speciesId);
    if (offer.speciesId !== CREW_SPECIES_IDS[offer.profileIndex]) mismatches.push(seed);
  }
  assert.ok(new Set(identities).size > 1); assert.ok(mismatches.length > 0);
});

test('offered and accepted event identities retain the exact preview without resource grants', () => {
  const s = createGame(1155), before = totalResources(s), rng = s.rng; startRecording(s);
  assert.equal(executeAction(s, 'population.contact').ok, true);
  const offer = populationStatus(s).offer, expected = identity(offer);
  assert.equal(executeAction(s, 'population.respond', { offer: offer.id, accept: true }).ok, true);
  assert.deepEqual(identity(populationStatus(s).offer), expected);
  for (const event of events(s).filter(e => ['population.offer.opened', 'population.arrival.accepted'].includes(e.id))) assert.deepEqual(identity(event), expected);
  const opened = events(s).find(e => e.id === 'population.offer.opened');
  assert.deepEqual(identity(opened.candidate), expected);
  assert.deepEqual(totalResources(s), before); assert.equal(s.rng, rng); assert.equal(s.crew.length, 7);
});

test('module-only arrival copies offer identity and preserves previous people and physical goods', () => {
  const s = offered(1156), expected = identity(s.population.offer), goods = totalResources(s), before = structuredClone(s.crew), rng = s.rng;
  const person = arrive(s);
  assert.equal(person.id, 'crew-7'); assert.deepEqual(identity(person), expected);
  assert.equal(crewAnatomy(person), expected.speciesId);
  assert.deepEqual(totalResources(s), goods); assert.equal(s.rng, rng);
  for (const [i, prior] of before.entries()) {
    const current = structuredClone(s.crew[i]); delete current.relationships[person.id];
    assert.deepEqual(current, prior);
  }
  assert.equal(person.hydration, 90);
});

test('a legacy offered passenger keeps its persisted old body and prior rates through arrival', () => {
  const s = offered(1157); Object.assign(s.population.offer, { speciesId: 'amphibian', needsProfile: 'legacy' });
  const expected = identity(s.population.offer);
  assert.deepEqual(identity(populationStatus(s).offer), expected);
  assert.deepEqual(physiologyStatus(populationStatus(s).offer).rates, { hungerPerTick: .05, hydrationPerTick: .04 });
  const person = arrive(s);
  assert.deepEqual(identity(person), expected); assert.equal(crewAnatomy(person), 'amphibian');
  assert.deepEqual(physiologyStatus(person).rates, { hungerPerTick: .05, hydrationPerTick: .04 });
});

test('new contacts use native profiles even when the existing colony and last offer are legacy', () => {
  const s = offered(1158); for (const c of s.crew) c.needsProfile = 'legacy';
  s.population.offer.needsProfile = 'legacy';
  assert.equal(respondToRecruit(s, s.population.offer.id, false).ok, true);
  s.tick = s.population.cooldownUntil;
  assert.equal(contactRecruits(s).ok, true);
  assert.equal(s.population.offer.needsProfile, 'native');
  assert.ok(s.crew.every(c => c.needsProfile === 'legacy'));
});

test('declined expired and diverted contacts preserve their typed species identity without arrivals', () => {
  for (const outcome of ['declined', 'expired', 'diverted']) {
    const s = offered(1159), expected = identity(s.population.offer), goods = totalResources(s); startRecording(s);
    if (outcome === 'declined') respondToRecruit(s, s.population.offer.id, false);
    else if (outcome === 'expired') { s.tick = s.population.offer.expires; updatePopulation(s); }
    else {
      respondToRecruit(s, s.population.offer.id, true);
      const offer = s.population.offer; at(s.sites.surface, offer.landing.x, offer.landing.y).hp = 0;
      s.tick = offer.deadline; updatePopulation(s);
    }
    const event = events(s).find(e => e.id === (outcome === 'diverted' ? 'population.arrival.diverted' : `population.offer.${outcome}`));
    assert.ok(event); assert.deepEqual(identity(event), expected);
    assert.equal(s.crew.length, 7); assert.equal(s.population.offer, null); assert.deepEqual(totalResources(s), goods);
  }
});

test('player and agent recruitment commands select identical persisted species', () => {
  const agent = createGame(1160), player = structuredClone(agent), bindings = controlBindings(() => player);
  assert.equal(executeAction(agent, 'population.contact').ok, true); assert.equal(bindings.contactRecruits(player).ok, true);
  assert.equal(serialize(agent), serialize(player));
  const id = agent.population.offer.id;
  assert.equal(executeAction(agent, 'population.respond', { offer: id, accept: true }).ok, true);
  assert.equal(bindings.respondToRecruit(player, id, true).ok, true); assert.equal(serialize(agent), serialize(player));
});

test('native thirty tick arrival keeps preview identity and current offered inbound and arrived saves', () => {
  const s = createGame(1161);
  for (const c of s.crew) { for (const labor of Object.keys(c.labors)) c.labors[labor] = false; c.life.policy = 'work'; }
  assert.equal(executeAction(s, 'population.contact').ok, true);
  const offeredSave = serialize(s), offer = populationStatus(s).offer, expected = identity(offer);
  assert.equal(serialize(deserialize(offeredSave)), offeredSave);
  assert.equal(executeAction(s, 'population.respond', { offer: offer.id, accept: true }).ok, true);
  const inbound = serialize(s); assert.equal(serialize(deserialize(inbound)), inbound);
  step(s, RECRUITMENT.travelTicks);
  assert.equal(s.crew.length, 8); assert.deepEqual(identity(s.crew.at(-1)), expected);
  const arrived = serialize(s); assert.equal(serialize(deserialize(arrived)), arrived);
  const copy = deserialize(arrived); step(s); step(copy); assert.equal(serialize(s), serialize(copy));
});
