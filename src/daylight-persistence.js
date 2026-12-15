const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const normalized = key => (typeof key === 'symbol' ? key.description || '' : String(key)).replace(/[^a-z]/gi, '').toLowerCase();
const reserved = key => normalized(key).includes('daylightcalendar');
const fail = detail => { throw new Error(`Invalid daylight calendar: ${detail}.`); };
const version = value => { if (!Number.isSafeInteger(value) || value < 40) fail('original version'); };

// Inspect descriptors, including inherited/hidden identities, without running
// user accessors. Prose mentioning the calendar is not a calendar field.
function scan(s, legacy) {
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map();
  while (pending.length) {
    const owner = pending.pop(); if (!object(owner) || seen.has(owner)) continue; seen.add(owner);
    for (let prototype = Object.getPrototypeOf(owner); object(prototype) && !prototypes.has(prototype); prototype = Object.getPrototypeOf(prototype)) {
      prototypes.add(prototype);
      if (Reflect.ownKeys(prototype).some(reserved)) fail('inherited field');
    }
    for (const key of Reflect.ownKeys(owner)) {
      const d = field(owner, key), isData = Object.hasOwn(d, 'value');
      if (reserved(key)) {
        if (legacy) fail('legacy field');
        if (owner !== s || key !== 'daylightCalendar' || !d.enumerable || !isData) fail('owner or field descriptor');
      }
      if (isData && object(d.value)) { references.set(d.value, (references.get(d.value) || 0) + 1); pending.push(d.value); }
    }
  }
  return references;
}

// The default reads the version descriptor rather than invoking a getter.
export function validateOriginalDaylightCalendar(s, originalVersion = data(s, 'version')) {
  if (!record(s)) fail('save'); version(originalVersion);
  if (originalVersion <= 119) scan(s, true);
  if (originalVersion === 120) {
    validateDaylightCalendar(s);
    if (data(data(s, 'daylightCalendar'), 'schema') !== 1) fail('original schema');
  }
}

export function migrateDaylightCalendar(s, originalVersion) {
  version(originalVersion);
  validateOriginalDaylightCalendar(s, originalVersion);
  if (originalVersion <= 119) s.daylightCalendar = { schema: 1, mode: 'legacy' };
}

export function validateDaylightCalendar(s) {
  if (!record(s)) fail('save');
  const references = scan(s, false), calendar = data(s, 'daylightCalendar');
  if (!record(calendar) || Reflect.ownKeys(calendar).length !== 2 || !['schema', 'mode'].every(key => {
    const d = field(calendar, key); return d?.enumerable && Object.hasOwn(d, 'value');
  })) fail('fields');
  if (references.get(calendar) !== 1) fail('aliased calendar');
  const schema = data(calendar, 'schema'), mode = data(calendar, 'mode');
  if (!(schema === 1 && ['planetary', 'legacy'].includes(mode)) && !(schema === 2 && mode === 'planetary')) fail('schema or mode');
  if (mode === 'planetary' && data(data(s, 'region'), 'schema') !== 3) fail('planetary region');
}
