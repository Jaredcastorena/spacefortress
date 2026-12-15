const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const canonical = (value, key) => { const d = field(value, key); return !!d?.enumerable && Object.hasOwn(d, 'value'); };
const data = (value, key) => canonical(value, key) ? field(value, key).value : undefined;
const normalized = key => (typeof key === 'symbol' ? key.description || '' : String(key)).replace(/[^a-z]/gi, '').toLowerCase();
const reserved = key => normalized(key).includes('seasoncalendar');
const fail = detail => { throw new Error(`Invalid season calendar: ${detail}.`); };

// Traverse descriptors rather than values read through property access. Hidden
// aliases and inherited field identities are invalid; prose remains untouched.
function scan(s, legacy) {
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map();
  while (pending.length) {
    const owner = pending.pop(); if (!object(owner) || seen.has(owner)) continue; seen.add(owner);
    for (let prototype = Object.getPrototypeOf(owner); object(prototype) && !prototypes.has(prototype); prototype = Object.getPrototypeOf(prototype)) {
      prototypes.add(prototype);
      if (Reflect.ownKeys(prototype).some(reserved)) fail('inherited field');
    }
    for (const key of Reflect.ownKeys(owner)) {
      const descriptor = field(owner, key), isData = Object.hasOwn(descriptor, 'value');
      if (reserved(key)) {
        if (legacy) fail('legacy field');
        if (owner !== s || key !== 'seasonCalendar' || !descriptor.enumerable || !isData) fail('owner or field descriptor');
      }
      if (isData && object(descriptor.value)) {
        references.set(descriptor.value, (references.get(descriptor.value) || 0) + 1); pending.push(descriptor.value);
      }
    }
  }
  return references;
}

export function validateOriginalSeasons(s, originalVersion = data(s, 'version')) {
  if (!record(s) || !Number.isSafeInteger(originalVersion) || originalVersion < 40) fail('original version');
  if (originalVersion <= 124) scan(s, true);
}

export function validateSeasons(s) {
  if (!record(s)) fail('save');
  const references = scan(s, false);
  if (!field(s, 'seasonCalendar')) return;
  if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 125) fail('legacy schema');
  const calendar = data(s, 'seasonCalendar');
  if (!record(calendar) || Reflect.ownKeys(calendar).length !== 2 || !['schema', 'mode'].every(key => canonical(calendar, key))) fail('fields');
  if (references.get(calendar) !== 1 || references.has(s)) fail('aliased calendar owner');
  if (data(calendar, 'schema') !== 1 || data(calendar, 'mode') !== 'planetary') fail('schema or mode');
  const region = data(s, 'region'), daylight = data(s, 'daylightCalendar');
  if (!record(region) || data(region, 'schema') !== 3 || !record(daylight) || data(daylight, 'schema') !== 2 || data(daylight, 'mode') !== 'planetary') fail('planetary climate prerequisites');
}
