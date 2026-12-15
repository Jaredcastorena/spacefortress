const object = value => value !== null && typeof value === 'object';
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const descriptor = field(value, key); return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined; };
const values = value => object(value) ? Reflect.ownKeys(value).filter(key => key !== 'length').map(key => data(value, key)) : [];
const fail = detail => { throw new Error(`Invalid water recovery ${detail}.`); };

// This is only the original-schema admission gate. Current construction,
// production, inventory custody and packaged-water heat keep their validators.
export function validateOriginalWaterRecovery(s) {
  if (!object(s)) fail('save');
  const version = data(s, 'version');
  if (Number.isSafeInteger(version) && version >= 111) return;
  const owners = [
    ...values(data(s, 'sites')).flatMap(site => values(data(site, 'tiles'))),
    ...values(data(s, 'jobs')),
    ...values(data(data(s, 'constructionPlans'), 'plans')),
  ];
  for (const owner of owners) {
    for (let value = owner; object(value); value = Object.getPrototypeOf(value)) {
      const descriptor = field(value, 'building');
      if (!descriptor) continue;
      if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) fail('legacy building descriptor');
      if (descriptor.value === 'waterReclaimer') fail('legacy building reference');
    }
  }
}
