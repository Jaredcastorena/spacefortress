const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const normalized = key => (typeof key === 'symbol' ? key.description || '' : String(key)).replace(/[^a-z]/gi, '').toLowerCase();
const reserved = key => {
  const name = normalized(key);
  if (name.includes('debriscover')) return 'cover';
  return /jobsupply(?:assistance|scope)/.test(name) ? 'supply' : null;
};
const fail = detail => { throw new Error(`Invalid job supply assistance: ${detail}.`); };
const failCover = detail => { throw new Error(`Invalid debris cover: ${detail}.`); };

// Inspect descriptors without invoking accessors. Optional automation cannot
// hide on another owner, behind an alias, or in fields JSON would discard.
function scan(s, version) {
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet();
  let rootReferenced = false;
  while (pending.length) {
    const owner = pending.pop(); if (!object(owner) || seen.has(owner)) continue; seen.add(owner);
    for (let prototype = Object.getPrototypeOf(owner); object(prototype) && !prototypes.has(prototype); prototype = Object.getPrototypeOf(prototype)) {
      prototypes.add(prototype);
      for (const key of Reflect.ownKeys(prototype)) {
        const policy = reserved(key);
        if (policy === 'cover') failCover('inherited field');
        if (policy === 'supply') fail('inherited field');
      }
    }
    for (const key of Reflect.ownKeys(owner)) {
      const descriptor = field(owner, key), isData = Object.hasOwn(descriptor, 'value');
      const policy = reserved(key);
      if (policy === 'cover') {
        if (!Number.isSafeInteger(version) || version < 149) failCover('legacy field');
        if (owner !== s || key !== 'debrisCover' || !descriptor.enumerable || !isData) failCover('owner or field descriptor');
        if (descriptor.value !== true) failCover('enabled value');
      } else if (policy === 'supply') {
        if (version < 130) fail('legacy field');
        if (owner !== s || !descriptor.enumerable || !isData) fail('owner or field descriptor');
        if (key === 'jobSupplyScope') {
          if (!Number.isSafeInteger(version) || version < 144) fail('legacy scope');
          if (descriptor.value !== 'shuttle' || data(s,'jobSupplyAssistance') !== true) fail('scope');
        } else if (key !== 'jobSupplyAssistance') fail('owner or field descriptor');
        else if (descriptor.value !== true) fail('enabled value');
      }
      if (isData && object(descriptor.value)) {
        if (descriptor.value === s) rootReferenced = true;
        pending.push(descriptor.value);
      }
    }
  }
  return rootReferenced;
}

export function validateOriginalJobSupplyAssistance(s, version = data(s, 'version')) {
  if (!record(s) || !Number.isSafeInteger(version) || version < 40) fail('original version');
  if (version < 149) scan(s, version);
}

export function validateJobSupplyAssistance(s) {
  if (!record(s)) fail('save');
  const rootReferenced = scan(s, data(s,'version'));
  if (rootReferenced && field(s, 'debrisCover')) failCover('aliased root');
  if (!field(s, 'jobSupplyAssistance')) return;
  if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 130) fail('legacy schema');
  if (rootReferenced) fail('aliased root');
}
