import { recordConstructionOutputReservations } from './construction-output.js';
import { isResourceRelocation, resourceRelocationStatus } from './resource-relocation.js';
import { cancelJob } from './simulation.js';
import { emitEvent } from './telemetry.js';
import { tileAt as spatialTile } from './spatial.js';
import { shipmentPosition } from './shipment-locations.js';
import { openedInventory, moveOpenedMeal, validateMeals } from './meals.js';
import { add, contains, quantity, spill } from './inventory.js';
import { foodLots, foodAge, storeLots, FOOD_LIFETIME, decayRate } from './food-lots.js';
import { temperatureAt } from './thermal.js';
import { reserveConstruction } from './construction.js';

export function initializeFood(s) {
  s.foodSpoiled = 0;
  for (const j of s.jobs) { j.missingFood = 0; j.foodSpoiled = 0; }
  for (const c of s.crew) { c.medical.foodAge ??= 0; if (c.intent?.type === 'meal') c.intent.foodAge ??= 0; }
}
const location = (s, siteId, x, y, z = 0) => ({ site: s.sites[siteId], x, y, z });
function shipLocation(s) {
  if (!s.mission) return location(s, 'surface', 16, 11);
  if (['outbound', 'returning'].includes(s.mission.phase)) return null;
  const site = s.sites[s.mission.site], dock = site.tiles.find(t => t.building === 'dock');
  // Losing a terminal does not destroy its onboard stores. Until a berth is
  // available, age them at the same cabin temperature used during transit.
  return dock ? { site, ...shipmentPosition(dock) } : null;
}
export function foodOwners(s) {
  const result = [], put = (inventory, place, extras = {}) => { if (inventory) result.push({ inventory, place, ...extras }); };
  for (const site of Object.values(s.sites)) for (const t of site.tiles) {
    const place = { site, ...shipmentPosition(t) };
    put(t.stock, place, { retainWaste: true }); put(t.drop, place, { retainWaste: true }); put(t.imports, place, { retainWaste: true });
    if (t.machine) for (const kind of ['input', 'output', 'batch']) put(t.machine[kind], place, { machine: t, batch: kind === 'batch' });
  }
  for (const j of s.jobs) {
    put(j.materials, location(s, j.site, j.x, j.y, j.z), { job: j });
    for (const source of j.sources) put(source.items, location(s, j.site, source.x, source.y, source.z), { job: j });
  }
  for (const c of s.crew) {
    const job = c.delivery?.kind === 'job' && s.jobs.find(j => j.id === c.delivery.job);
    put(c.carry, c.site === 'transit' ? null : location(s, c.site, c.x, c.y, c.z), { job, crew: c, retainWaste: !job });
  }
  put(s.shuttle.supplies, shipLocation(s), { retainWaste: true });
  put(s.shuttle.freight, shipLocation(s), { retainWaste: true });
  put(s.mission?.cargo, shipLocation(s), { retainWaste: true });
  return result;
}
function ageInventory(inventory, rate) {
  if (!inventory.food) return 0;
  let spoiled = 0; const remaining = [];
  for (const lot of foodLots(inventory)) {
    lot.age += rate;
    if (lot.age >= FOOD_LIFETIME) spoiled += lot.amount; else remaining.push(lot);
  }
  if (spoiled) { inventory.food = Math.max(0, inventory.food - spoiled); if (inventory.food < 1e-9) delete inventory.food; }
  storeLots(inventory, remaining); return spoiled;
}
const tileAt = place => spatialTile(place.site, shipmentPosition(place));
export function updateFood(s, pathTo) {
  let spoiledNow = 0;
  for (const owner of foodOwners(s)) {
    const { inventory, place, job, crew, machine, batch } = owner;
    const spoiled = ageInventory(inventory, decayRate(place ? temperatureAt(place.site,place.x,place.y,place.z) : 20));
    if (!spoiled) continue;
    spoiledNow += spoiled;
    if (owner.retainWaste) add(inventory, { waste: spoiled }); else spill(tileAt(place), { waste: spoiled });
    if (job) { job.missingFood += spoiled; job.foodSpoiled += spoiled; job.blockedReason = 'Food spoiled; awaiting replacement supplies'; }
    if (isResourceRelocation(job)) {
      job.blockedReason = 'Some selected food spoiled; moving surviving supplies';
      emitEvent(s, 'resource.relocation.spoiled', { entity: job.id, job: job.id, actor: crew?.id || null, resource: 'food', amount: spoiled, requested: job.cost.food, lost: job.missingFood, at: { site: place.site.id, ...shipmentPosition(place) }, reason: 'food_spoiled_into_waste' });
    }
    if (crew && !quantity(crew.carry)) { crew.carry = null; crew.delivery = null; }
    if (batch) {
      // A spoiled medical batch cannot finish. Recover its other ingredients physically.
      spill(tileAt(place), inventory); machine.machine.batch = {}; machine.machine.progress = 0; delete machine.machine.batchRecipeId; delete machine.machine.legacyCrop;
      // A changed next recipe may have different work. Discard only the unpaid
      // assignment; the ordinary scheduler will create the correct next job.
      const cancelled = s.jobs.filter(j => j.kind === 'operate' && j.site === place.site.id && j.x === machine.x && j.y === machine.y);
      for (const j of cancelled) for (const c of s.crew) if (c.job === j.id) { c.job = null; c.activity = 'Batch spoiled; awaiting new ingredients'; }
      s.jobs = s.jobs.filter(j => !cancelled.includes(j));
      machine.machine.status = 'Batch spoiled; needs fresh ingredients';
    }
  }
  for (const c of s.crew) {
    const place = c.site === 'transit' ? null : location(s, c.site, c.x, c.y, c.z), rate = decayRate(place ? temperatureAt(place.site,c.x,c.y,c.z) : 20);
    for (const meal of [c.medical, c.intent?.type === 'meal' ? c.intent : null]) {
      if (!meal?.servings) { if (meal) meal.foodAge = 0; continue; }
      // Actual remaining lots are authoritative; older saves may retain an eaten lot's age.
      meal.foodAge = (meal.openedFood ? foodAge(meal.openedFood) : meal.foodAge || 0) + rate;
      if(meal.openedFood){const lots=foodLots(meal.openedFood);for(const l of lots)l.age+=rate;storeLots(meal.openedFood,lots);}
      if (meal.foodAge < FOOD_LIFETIME) continue;
      const amount = meal.servings / 8; spoiledNow += amount;
      if (place) spill(tileAt(place), { waste: amount }); else add(s.shuttle.supplies, { waste: amount });
      meal.servings = 0; meal.foodAge = 0;delete meal.openedFood;delete meal.qualityTotal;
    }
    // Spoilage can invalidate an expedition pickup while its owner is recovering.
    if (c.intent?.type === 'salvage') {
      const tile = spatialTile(s.sites[c.site], c.intent.target);
      if (!tile.drop || !contains(tile.drop, c.intent.items)) c.intent = null;
    }
  }
  s.foodSpoiled += spoiledNow;
  if (spoiledNow && !s.log.some(e => e.message.startsWith('Food spoiled') && s.tick - e.tick < 60)) {
    s.log.unshift({ tick: s.tick, message: 'Food spoiled into waste. Inspect food age and storage temperature. Resource moves report losses; other work may request replacement ingredients.', type: 'danger' }); s.log = s.log.slice(0, 60);
  }
  for (const j of [...s.jobs]) if (isResourceRelocation(j) && j.missingFood > 0) {
    const status = resourceRelocationStatus(s, j);
    if (status.reserved + status.carried + status.staged === 0) cancelJob(s, j.id, true);
  }
  for (const j of s.jobs) if (!isResourceRelocation(j) && j.missingFood > 1e-9) {
    const selector = j.foodKinds ? { rawOnly: true, foodKinds: Object.fromEntries(Object.entries(j.foodKinds).map(([kind, n]) => [kind, n * j.missingFood / j.cost.food])) } : false;
    const replacement = reserveConstruction(s, j.site, j.x, j.y, { food: j.missingFood }, pathTo, selector);
    if (replacement) { const startIndex = j.sources.length; j.sources.push(...replacement); j.missingFood = 0; j.blockedReason = 'Collecting replacement food'; recordConstructionOutputReservations(s, j, startIndex); }
  }
}
export function validateFood(s) {
  validateMeals(s,foodOwners(s));
  if (!Number.isFinite(s.foodSpoiled) || s.foodSpoiled < 0) throw new Error('Invalid spoilage history.');
  for (const c of s.crew) for (const meal of [c.medical, c.intent?.type === 'meal' ? c.intent : null]) {
    if (meal?.foodAge !== undefined && (!Number.isFinite(meal.foodAge) || meal.foodAge < 0 || meal.foodAge >= FOOD_LIFETIME)) throw new Error('Invalid opened meal age.');
  }
  for (const j of s.jobs) if (![j.missingFood, j.foodSpoiled].every(n => Number.isFinite(n) && n >= 0) || j.missingFood > (j.cost.food || 0) + 1e-8 || j.missingFood > j.foodSpoiled + 1e-8 || (j.foodSpoiled && !j.cost.food)) throw new Error('Invalid replacement food reservation.');
}

export function preserveOpenedMeal(c) {
  if (c.intent?.type !== 'meal' || !c.intent.servings) return;
  moveOpenedMeal(c.intent,c.medical);
}
export function dropOpenedMeals(s, c) {
  const portions = (c.medical.servings || 0) + (c.intent?.type === 'meal' ? c.intent.servings : 0);
  if (!portions) return;
  const items={};add(items,openedInventory(c.medical));if(c.intent?.type==='meal')add(items,openedInventory(c.intent));
  spill(s.sites[c.site].tiles[c.y * s.sites[c.site].size + c.x], items);
  for(const meal of [c.medical,c.intent?.type==='meal'?c.intent:null])if(meal){meal.servings=0;meal.foodAge=0;delete meal.openedFood;delete meal.qualityTotal;}
}
