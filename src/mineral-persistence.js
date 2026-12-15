// Check the original vocabulary before any migration can rewrite a machine,
// work order, inventory or hauling promise. Names and log text are unrestricted.
const materials = new Set(['sunwire', 'frostglass']);
const recipes = new Set(['sunwirepick', 'sunwirekit', 'reclaimsunwiretool',
  'frostglasspick', 'frostglasskit', 'reclaimfrostglasstool']);
const object = value => value !== null && typeof value === 'object';
const normalized = key => (typeof key === 'symbol' ? key.description || '' : key).replace(/[^a-z]/gi, '').toLowerCase();
const fail = reason => { throw new Error(`Invalid mineral save: ${reason}.`); };

function check(descriptor, ids) {
  if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) fail('legacy field descriptor');
  const value = descriptor.value;
  if (value != null && (typeof value !== 'string' || ids.has(normalized(value)))) fail('legacy material or recipe');
}

// The same key holds installed floor/structure IDs, depot selectors, or
// physical job inventories. Only the first two are material references.
function checkSelector(descriptor, ids) {
  if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) fail('legacy selector descriptor');
  const value = descriptor.value;
  if (!object(value)) return check(descriptor, ids);
  for (let owner = value; owner; owner = Object.getPrototypeOf(owner)) {
    for (const key of Reflect.ownKeys(owner)) {
      if (/^\d+$/.test(String(key)) || (ids === materials && ['floor', 'structure'].includes(normalized(key)))) {
        check(Object.getOwnPropertyDescriptor(owner, key), ids);
      }
    }
  }
}

export function validateOriginalMinerals(s) {
  const version = object(s) && Object.getOwnPropertyDescriptor(s, 'version')?.value;
  if (!Number.isSafeInteger(version) || version < 40) fail('original version');
  if (version >= 133) return;
  const pending = [s], seen = new WeakSet();
  while (pending.length) {
    const owner = pending.pop();
    if (seen.has(owner)) continue;
    seen.add(owner);
    const prototype = Object.getPrototypeOf(owner);
    if (prototype && prototype !== Object.prototype && prototype !== Array.prototype) pending.push(prototype);
    for (const key of Reflect.ownKeys(owner)) {
      const descriptor = Object.getOwnPropertyDescriptor(owner, key);
      switch (normalized(key)) {
        case 'material': case 'materialid': case 'foundationmaterial': check(descriptor, materials); break;
        case 'recipe': case 'recipeid': case 'batchrecipeid': check(descriptor, recipes); break;
        case 'materials': checkSelector(descriptor, materials); break;
        case 'recipes': checkSelector(descriptor, recipes); break;
      }
      if (object(descriptor.value)) pending.push(descriptor.value);
    }
  }
}
