import { MAX_CREW, validCrewId } from './crew-identity.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const canonical = (value, key) => { const d = field(value, key); return !!d?.enumerable && Object.hasOwn(d, 'value'); };
const data = (value, key) => canonical(value, key) ? field(value, key).value : undefined;
const normalized = key => (typeof key === 'symbol' ? key.description || '' : String(key)).replace(/[^a-z]/gi, '').toLowerCase();
const reserved = key => /workshift|crewshift|shiftrest/.test(normalized(key));
const fail = detail => { throw new Error(`Invalid crew shifts: ${detail}.`); };

// Follow descriptors, including hidden object aliases, without running getters.
function scan(s, legacy) {
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), fields = [];
  while (pending.length) {
    const owner = pending.pop(); if (!object(owner) || seen.has(owner)) continue; seen.add(owner);
    for (let proto = Object.getPrototypeOf(owner); object(proto) && !prototypes.has(proto); proto = Object.getPrototypeOf(proto)) {
      prototypes.add(proto);
      if (Reflect.ownKeys(proto).some(reserved)) fail('inherited field');
    }
    for (const key of Reflect.ownKeys(owner)) {
      const d = field(owner, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (legacy) fail('legacy field');
        if (!['workShift', 'shiftRest'].includes(key) || !d.enumerable || !isData) fail('field descriptor or shadow');
        fields.push({ owner, key, value: d.value });
      }
      if (isData && object(d.value)) { references.set(d.value, (references.get(d.value) || 0) + 1); pending.push(d.value); }
    }
  }
  return { references, fields };
}

function roster(s) {
  const crew = data(s, 'crew'), length = field(crew, 'length')?.value;
  if (!Array.isArray(crew) || Object.getPrototypeOf(crew) !== Array.prototype || !Number.isSafeInteger(length) || length < 7 || length > MAX_CREW || Reflect.ownKeys(crew).length !== length + 1) fail('roster');
  const people = new Set(), intents = new Map();
  for (let index = 0; index < length; index++) {
    const c = data(crew, index), id = data(c, 'id');
    if (!record(c) || !validCrewId(id) || id !== `crew-${index}` || people.has(c)) fail('crew identity');
    people.add(c);
    const intent = data(c, 'intent');
    if (record(intent)) {
      if (intents.has(intent)) fail('shared intent');
      intents.set(intent, c);
    }
  }
  return { crew, people, intents };
}

export function validateOriginalCrewShifts(s, originalVersion = data(s, 'version')) {
  if (!record(s) || !Number.isSafeInteger(originalVersion) || originalVersion < 40) fail('original version');
  if (originalVersion <= 123) scan(s, true);
}

export function validateCrewShifts(s) {
  if (!record(s)) fail('save');
  const { references, fields } = scan(s, false);
  if (!fields.length) return;
  if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 124) fail('legacy schema');
  const { crew, people, intents } = roster(s);
  if (references.get(crew) !== 1) fail('aliased roster');
  for (const { owner, key, value } of fields) {
    if (references.get(owner) !== 1) fail('aliased owner');
    if (key === 'workShift') {
      if (!people.has(owner) || !['day', 'night'].includes(value)) fail('shift owner or value');
    } else {
      const c = intents.get(owner);
      if (!c || references.get(c) !== 1 || value !== true || data(owner, 'type') !== 'leisure' || !['target', 'started', 'rested'].every(name => canonical(owner, name))) fail('scheduled leisure owner or value');
      // Native intent/location/life validation retains its time, target, cargo,
      // traversal and optional possession checks. A deferred marker can outlive
      // workShift or the duty interval; admission must not clear or relabel it.
    }
  }
}
