import { HEAT_STORAGE_RULES } from './production.js';
import { BUILDINGS, RECIPES } from './data.js';

const object = value => value !== null && ['object', 'function'].includes(typeof value);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const field = (value, key) => object(value) ? Object.getOwnPropertyDescriptor(value, key) : undefined;
const data = (value, key) => { const d = field(value, key); return d?.enumerable && Object.hasOwn(d, 'value') ? d.value : undefined; };
const normalized = key => (typeof key === 'symbol' ? key.description || '' : String(key)).replace(/[^a-z]/gi, '').toLowerCase();
const daylightField = name => /daylightonly|productiondaylight|workshopdaylight|daylightwork/.test(name);
const automaticIceField = name => /auto(?:matic)?(?:ice)?heat|icea?waitingunload/.test(name);
const heatingReading = key => /^(phase|message|heatremaining|laborremaining|ratedkw)$/.test(normalized(key));
// The switch persists. The current operating state and rate are derived.
const airMeterField = name => /meteredair|meterair|airmeter/.test(name) || name === 'meterstate' || name === 'maxairpertick';
const reserved = key => {
  const name = normalized(key);
  return daylightField(name) || airMeterField(name) || automaticIceField(name) ||
    /productionpowerreserve|productionstandby|surplusheat|heatstorage|icestoredheat|recycleonly|priorityair|heatboost|climateboost/.test(name);
};
const fail = detail => { throw new Error(`Invalid production power reserve: ${detail}.`); };
const FIELDS = ['schema', 'pauseAt', 'resumeAt', 'holding'];

// Follow data descriptors only. Hidden aliases and inherited policy fields must
// not disappear during JSON serialization, nor may validation invoke getters.
function scan(s, version) {
  const pending = [s], seen = new WeakSet(), prototypes = new WeakSet(), references = new Map(), policies = new Map();
  const workshopSwitches = new Set(), heaters = new Set(), airControls = new Map();
  const boosted = new Set(), allocations = new Map();
  while (pending.length) {
    const owner = pending.pop(); if (!object(owner) || seen.has(owner)) continue; seen.add(owner);
    for (let prototype = Object.getPrototypeOf(owner); object(prototype) && !prototypes.has(prototype); prototype = Object.getPrototypeOf(prototype)) {
      prototypes.add(prototype);
      if (Reflect.ownKeys(prototype).some(reserved)) fail('inherited field');
    }
    for (const key of Reflect.ownKeys(owner)) {
      const d = field(owner, key), isData = Object.hasOwn(d, 'value');
      const name = normalized(key);
      if (key === 'machine' && isData && data(owner, 'building') === 'iceProcessor' &&
          object(d.value) && Reflect.ownKeys(d.value).some(heatingReading)) fail('derived ice heating reading');
      if (automaticIceField(name)) {
        if (!Number.isSafeInteger(version) || version < 161) fail('legacy automatic ice heating field');
        // The paid batch may still await unloading after the switch is cleared.
        if ((key !== 'autoHeat' && key !== 'iceAwaitingUnload') || !d.enumerable || !isData || d.value !== true)
          fail('invalid automatic ice heating field');
        heaters.add(owner);
      } else if (name.includes('heatboost')) {
        if (!Number.isSafeInteger(version) || version < 152) fail('legacy climate heat boost');
        if (key !== 'heatBoost' || !d.enumerable || !isData || d.value !== true) fail('invalid climate heat boost field');
        boosted.add(owner);
      } else if (name.includes('climateboost')) {
        if (!Number.isSafeInteger(version) || version < 152) fail('legacy climate boost allocation');
        if (key !== 'climateBoosts' || !d.enumerable || !isData || !array(d.value)) fail('invalid climate boost allocation');
        allocations.set(owner, d.value);
      } else if (name.includes('priorityair')) {
        if (!Number.isSafeInteger(version) || version < 151) fail('legacy priority air field');
        // Partial deliveries may leave a fractional amount. Zero and exhausted
        // orders are represented by absence, never by a stored sentinel.
        if (key !== 'priorityAir' || !d.enumerable || !isData || !Number.isFinite(d.value) ||
            d.value <= 1e-9 || d.value > 80) fail('invalid priority air field');
        if (airControls.has(owner)) fail('conflicting air controls');
        airControls.set(owner, 'gasTank');
      } else if (name.includes('recycleonly') || airMeterField(name)) {
        const meter = airMeterField(name), setting = meter ? 'metered air' : 'scrubber recycling';
        if (!Number.isSafeInteger(version) || version < (meter ? 159 : 150)) fail(`legacy ${setting} field`);
        if (key !== (meter ? 'meteredAir' : 'recycleOnly') || !d.enumerable || !isData || d.value !== true) fail(`invalid ${setting} field`);
        // Recycling pauses make-up without erasing the chosen metering policy.
        if (airControls.has(owner) && airControls.get(owner) !== 'scrubber') fail('conflicting air controls');
        airControls.set(owner, 'scrubber');
      } else if (name.includes('heatstorage') || name.includes('icestoredheat')) {
        const valid = key === 'heatStorage' ? d.value === true :
          key === 'iceStoredHeat' && Number.isFinite(d.value) && d.value > 0 && d.value <= HEAT_STORAGE_RULES.capacityKJ;
        if (version < 142 || !d.enumerable || !isData || !valid) fail('invalid heat storage');
        heaters.add(owner);
      } else if (name.includes('surplusheat')) {
        if (version < 139 || key !== 'surplusHeat' || !d.enumerable || !isData || d.value !== true) fail('invalid surplus heat');
        heaters.add(owner);
      } else if (daylightField(name)) {
        if (!Number.isSafeInteger(version) || version < 158) fail('legacy workshop daylight field');
        if (key !== 'daylightOnly' || !d.enumerable || !isData || d.value !== true) fail('invalid workshop daylight field');
        workshopSwitches.add(owner);
      } else if (name.includes('productionstandby')) {
        if (version < 138 || key !== 'productionStandby' || !d.enumerable || !isData || d.value !== true) fail('invalid workshop standby');
        workshopSwitches.add(owner);
      } else if (name.includes('productionpowerreserve')) {
        if (version < 122) fail('legacy field');
        if (key !== 'productionPowerReserve' || !d.enumerable || !isData) fail('field descriptor or shadow');
        policies.set(owner, d.value);
      }
      if (isData && object(d.value)) { references.set(d.value, (references.get(d.value) || 0) + 1); pending.push(d.value); }
    }
  }
  validateClimateBoosts(s, references, boosted, allocations);
  return { references, policies, workshopSwitches, heaters, airControls };
}

function array(value) {
  const length = field(value, 'length')?.value;
  return Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && Number.isSafeInteger(length) && length >= 0 &&
    Reflect.ownKeys(value).length === length + 1 && Array.from({ length }, (_, i) => field(value, i)).every(d => d?.enumerable && Object.hasOwn(d, 'value'));
}
const values = value => Array.from({ length: field(value, 'length').value }, (_, i) => data(value, i));

// Descriptor-based equivalent of physical tile addressing. Admission only needs
// the ancestry of selected devices; it does not alter unrelated machines.
function installedOwners(s, wanted, kind = 'workshop') {
  const slot = kind === 'climate' ? 'climate' : 'machine';
  const owners = new Map(), sites = data(s, 'sites');
  if (!record(sites)) return owners;
  for (const id of Reflect.ownKeys(sites)) {
    const site = data(sites, id), tiles = data(site, 'tiles'), levels = data(site, 'levels'), size = data(site, 'size');
    if (typeof id !== 'string' || !record(site) || data(site, 'id') !== id || !array(tiles)) continue;
    const selected = values(tiles).filter(tile => wanted.has(data(tile, slot)));
    if (!selected.length) continue;
    if (!Number.isSafeInteger(size) || size <= 0 || !array(levels) || !levels.length || !Number.isSafeInteger(size * size * levels.length) || tiles.length !== size * size * levels.length) fail('site layout');
    const decks = values(levels).map(level => data(level, 'z'));
    if (!decks.every(Number.isSafeInteger) || new Set(decks).size !== decks.length) fail('declared floors');
    for (const tile of selected) {
      const owner = data(tile, slot), building = data(tile, 'building');
      const x = data(tile, 'x'), y = data(tile, 'y'), z = data(tile, 'z'), deck = decks.indexOf(z);
      const siteField = field(tile, 'site');
      if (!record(tile) || !record(owner)) fail('eligible machine');
      if (kind === 'climate') {
        if (building !== 'climate') fail('climate heat boost owner');
      } else {
        if (typeof building !== 'string' || !Object.hasOwn(RECIPES, building)) fail('eligible machine');
        const recipe = RECIPES[building];
        if (kind === 'air') {
          if (building !== wanted.get(owner) || (building === 'scrubber' ? !recipe.lifeSupport : !recipe.automatic)) fail('air control owner');
        } else if (recipe.automatic || recipe.lifeSupport || !(BUILDINGS[building]?.demand > 0)) fail('eligible machine');
      }
      if (siteField && (!siteField.enumerable || !Object.hasOwn(siteField, 'value') || siteField.value !== undefined && siteField.value !== id)) fail('physical site');
      if (![x, y, z].every(Number.isSafeInteger) || x < 0 || y < 0 || x >= size || y >= size || deck < 0 || data(tiles, deck * size * size + y * size + x) !== tile) fail('physical owner');
      if (owners.has(owner)) fail('shared machine');
      owners.set(owner, [sites, site, levels, tiles, tile, owner]);
    }
  }
  return owners;
}

// The opt-in belongs to the unit even while paused or damaged. The power
// preview instead belongs to the current circuit. validatePower checks its
// exact loads against the live network after admission.
function validateClimateBoosts(s, references, boosted, allocations) {
  if (!boosted.size && !allocations.size) return;
  const shared = value => references.get(value) !== 1;
  if (references.has(s)) fail('aliased climate heat boost root');
  if (boosted.size) {
    const owners = installedOwners(s, boosted, 'climate');
    for (const unit of boosted) {
      const ancestry = owners.get(unit), target = data(unit, 'target'), status = data(unit, 'status');
      if (!ancestry || ancestry.some(shared)) fail('invalid climate heat boost owner');
      if (typeof data(unit, 'enabled') !== 'boolean' || !Number.isInteger(target) || target < -20 || target > 35 ||
          typeof status !== 'string' || status.length > 100) fail('invalid climate heat boost control');
    }
  }
  if (!allocations.size) return;
  const sites = data(s, 'sites');
  if (!record(sites)) fail('climate boost allocation owner');
  for (const id of Reflect.ownKeys(sites)) {
    const site = data(sites, id), circuits = data(site, 'circuits');
    if (typeof id !== 'string' || !record(site) || data(site, 'id') !== id || !array(circuits)) continue;
    for (const circuit of values(circuits)) {
      const loads = allocations.get(circuit);
      if (!loads) continue;
      if (!record(circuit) || [sites, site, circuits, circuit, loads].some(shared)) fail('aliased climate boost allocation');
      for (const load of values(loads)) {
        if (!record(load) || shared(load) || Reflect.ownKeys(load).some(key => {
          const d = field(load, key);
          return typeof key !== 'string' || !d.enumerable || !Object.hasOwn(d, 'value');
        })) fail('climate boost allocation descriptor');
      }
      allocations.delete(circuit);
    }
  }
  if (allocations.size) fail('foreign climate boost allocation');
}

// These settings belong to installed devices regardless of their current
// ability to run. Neither device can participate in workshop power policies.
function validateAirControls(s, { references, airControls, policies, workshopSwitches, heaters }) {
  if (!airControls.size) return;
  const owners = installedOwners(s, airControls, 'air');
  for (const [machine, building] of airControls) {
    const ancestry = owners.get(machine);
    if (!ancestry || references.has(s) || ancestry.some(value => references.get(value) !== 1)) fail('invalid air control owner');
    if (policies.has(machine) || workshopSwitches.has(machine) || heaters.has(machine)) fail('ineligible air control');
    if (typeof data(machine, 'enabled') !== 'boolean' || typeof data(machine, 'status') !== 'string' ||
        data(machine, 'progress') !== 0 || !['input', 'batch', 'output'].every(key => record(data(machine, key)))) fail(`invalid ${building} machine`);
  }
}

function validateHeaterOwners(s, { references, heaters }, owners = installedOwners(s, heaters)) {
  for (const machine of heaters) {
    const ancestry = owners.get(machine);
    if (!ancestry || references.has(s) || data(ancestry.at(-2), 'building') !== 'iceProcessor' ||
        ancestry.some(value => references.get(value) !== 1)) {
      fail(data(machine, 'autoHeat') || data(machine, 'iceAwaitingUnload') ? 'invalid automatic ice heating owner' : 'invalid surplus heat owner');
    }
  }
}

// Run before migration. The descriptor default also avoids a version getter.
export function validateOriginalProductionPowerReserve(s, originalVersion = data(s, 'version')) {
  if (!record(s) || !Number.isSafeInteger(originalVersion) || originalVersion < 40) fail('original version');
  const state = scan(s, originalVersion);
  validateAirControls(s, state);
  if (originalVersion >= 161 && state.heaters.size) validateHeaterOwners(s, state);
  if (originalVersion < 142) {
    const sites = data(s,'sites');
    if (record(sites)) for (const id of Object.keys(sites)) {
      const circuits = data(data(sites,id),'circuits');
      if (Array.isArray(circuits) && circuits.some(c => field(c,'heatStores'))) fail('legacy heat storage allocation');
      if (originalVersion < 139 && Array.isArray(circuits) && circuits.some(c => field(c,'iceHeaters'))) fail('legacy surplus heating allocation');
    }
  }
}

export function validateProductionPowerReserves(s) {
  if (!record(s)) fail('save');
  const state = scan(s, data(s,'version'));
  validateAirControls(s, state);
  const { references, policies, workshopSwitches, heaters } = state;
  if (!policies.size && !workshopSwitches.size && !heaters.size) return;
  if (!Number.isSafeInteger(data(s, 'version')) || data(s, 'version') < 122) fail('legacy schema');
  const owners = installedOwners(s, new Set([...policies.keys(), ...workshopSwitches, ...heaters]));
  validateHeaterOwners(s, state, owners);
  // Standby and the daylight schedule can coexist on the same powered workshop.
  for (const machine of workshopSwitches) {
    const ancestry = owners.get(machine);
    if (!ancestry || references.has(s) || ancestry.some(value => references.get(value) !== 1)) {
      fail(data(machine, 'daylightOnly') ? 'invalid workshop daylight owner' : 'invalid workshop standby owner');
    }
  }
  for (const [machine, policy] of policies) {
    const ancestry = owners.get(machine);
    if (!ancestry) fail('foreign owner');
    if (!record(policy) || Reflect.ownKeys(policy).length !== FIELDS.length || !FIELDS.every(key => {
      const d = field(policy, key); return d?.enumerable && Object.hasOwn(d, 'value');
    })) fail('policy fields');
    for (const value of [...ancestry, policy]) if (references.get(value) !== 1) fail('aliased ownership');
    const schema = data(policy, 'schema'), pauseAt = data(policy, 'pauseAt'), resumeAt = data(policy, 'resumeAt'), holding = data(policy, 'holding');
    if (schema !== 1 || !Number.isInteger(pauseAt) || !Number.isInteger(resumeAt) || pauseAt < 0 || pauseAt >= resumeAt || resumeAt > 100 || typeof holding !== 'boolean') fail('policy values');
  }
  // A saved latch can disagree with post-transfer charge. Never reassess it or
  // refresh the cached power allocation as part of save admission.
}
