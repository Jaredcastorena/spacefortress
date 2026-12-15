import { passablePosition } from './navigation.js';
import { horizontalNeighbors, positionOf, sameCell, tileAt, tileEntityId, validCellPosition } from './spatial.js';
import { addCounts, extract, quantity, spill } from './inventory.js';
import { foodLots, FOOD_LIFETIME, lotQuantity, validFoodLots, validMeal } from './food-lots.js';
import { crewStartTicks } from './crew-identity.js';
import { itemOwners } from './item-lots.js';
import { packagedIceHeat, validPackagedIce } from './packaged-water.js';
import { oreLots, validOreLots } from './ore-lots.js';
import { TRADE, tradeCatalogId, tradeCatalog, isTradeOffer, tradePrice as price } from './trade-data.js';
export { TRADE } from './trade-data.js';
import { emitEvent } from './telemetry.js';

const owns = (value, key) => value != null && Object.hasOwn(value, key);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exact = (value, keys) => record(value) && Reflect.ownKeys(value).length === keys.length && keys.every(key => owns(value, key));
const integer = value => Number.isSafeInteger(value) && value >= 0;
const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
const visitNumber = id => typeof id === 'string' && /^trade-visit-[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id.slice(12))) ? Number(id.slice(12)) : null;
const sameCounts = (actual, expected) => exact(actual, Object.keys(expected)) && Object.entries(expected).every(([key, amount]) => actual[key] === amount);
const finiteNonnegative = value => Number.isFinite(value) && value >= 0;
const foodContext = s => ({ makers: crewStartTicks(s), nextId: s.nextId, meals: new Map() });
function consistentMealCustody(s, context) {
  if (!context.meals.size) return true;
  const matches = lots => !Array.isArray(lots) || lots.every(lot => !lot?.meal || !context.meals.has(lot.meal.id) || context.meals.get(lot.meal.id) === JSON.stringify(lot.meal));
  // Receipts share batch identities with live portions without becoming live
  // owners themselves. The normal food validator still owns live-food rules.
  for (const exchange of s.trade?.history || []) if (!matches(exchange.receipt?.foodLots)) return false;
  for (const { inventory } of itemOwners(s)) if (!matches(inventory._food)) return false;
  for (const crew of s.crew) for (const meal of [crew.medical, crew.intent?.type === 'meal' ? crew.intent : null]) {
    if (!matches(meal?.openedFood?._food)) return false;
  }
  return true;
}
function validFoodLot(lot, tick, receipt, context) {
  if (!record(lot) || !exact(lot, ['amount', 'age', ...(owns(lot, 'kind') ? ['kind'] : []), ...(owns(lot, 'meal') ? ['meal'] : [])]) ||
      !Number.isFinite(lot.amount) || lot.amount <= 0 || !finiteNonnegative(lot.age) || lot.age >= FOOD_LIFETIME) return false;
  if (lot.meal !== undefined) {
    const meal = lot.meal;
    if (!validMeal(meal) || !context.makers.has(meal.maker) || meal.created < context.makers.get(meal.maker) || meal.created > tick || Number(meal.id.slice(9)) >= context.nextId ||
        !exact(meal, ['id', 'maker', 'quality', 'created', ...(owns(meal, 'recipeId') ? ['recipeId'] : []), ...(owns(meal, 'ingredients') ? ['ingredients'] : [])])) return false;
    const metadata = JSON.stringify(meal);
    if (context.meals.has(meal.id) && context.meals.get(meal.id) !== metadata) return false;
    context.meals.set(meal.id, metadata);
  }
  // Fresh untyped legacy rations are implicit in live inventories but explicit
  // in detached transfer receipts, which account for the whole payment.
  if (receipt && lot.age === 0 && !owns(lot, 'kind') && !owns(lot, 'meal')) return true;
  return validFoodLots({ food: lot.amount, _food: [lot] });
}
function validPayment(materials, cost, s) {
  const keys = Object.keys(cost);
  if (cost.food && owns(materials, '_food')) keys.push('_food');
  if (cost.ice && owns(materials, '_iceHeat')) keys.push('_iceHeat');
  if (s.version >= 134 && cost.ore && owns(materials, '_ore')) keys.push('_ore');
  if (!exact(materials, keys) || !validOreLots(materials) || !validFoodLots(materials) || !validPackagedIce(materials) ||
      !Object.entries(cost).every(([resource, amount]) => materials[resource] === amount)) return false;
  const context = foodContext(s);
  return !owns(materials, '_food') || Reflect.ownKeys(materials._food).length === materials._food.length + 1 && materials._food.every(lot => validFoodLot(lot, s.tick, false, context)) && consistentMealCustody(s, context);
}
function validReceipt(receipt, cost, tick, context, version) {
  if (cost.food) return exact(receipt, ['foodLots']) && Array.isArray(receipt.foodLots) && receipt.foodLots.length > 0 && receipt.foodLots.length <= 10000 &&
    Reflect.ownKeys(receipt.foodLots).length === receipt.foodLots.length + 1 && receipt.foodLots.every(lot => validFoodLot(lot, tick, true, context)) && Math.abs(lotQuantity(receipt.foodLots) - cost.food) < 1e-7;
  if (cost.ice) return exact(receipt, ['iceHeat']) && validPackagedIce({ ice: cost.ice, _iceHeat: receipt.iceHeat });
  if (version >= 134 && cost.ore && exact(receipt, ['oreComposition'])) {
    const field = Object.getOwnPropertyDescriptor(receipt, 'oreComposition');
    return field.enumerable && owns(field, 'value') && validOreLots({ ore: cost.ore, _ore: field.value });
  }
  return exact(receipt, []);
}
function freezeOreReceipt(receipt) {
  Object.freeze(receipt.oreComposition);
  return Object.freeze(receipt);
}
function paymentReceipt(payment) {
  if (payment.food) return { foodLots: foodLots(payment) };
  if (payment.ice) return { iceHeat: packagedIceHeat(payment) };
  if (owns(payment, '_ore')) return freezeOreReceipt({ oreComposition: oreLots(payment) });
  return {};
}
const pendingJob = (s, except = null) => (s.jobs || []).find(job => job !== except && job.kind === 'trade');
const target = landing => tileEntityId('surface', landing.x, landing.y, landing.z);
const MESSAGES = {
  pad_missing: 'A home surface shuttle pad is required for trade.',
  pad_destroyed: 'Repair the shuttle pad before trading.',
  pad_burning: 'Extinguish the shuttle pad before trading.',
  pad_blocked: 'Clear access to the shuttle pad before trading.',
  visitor_active: 'A trade contact is already active.',
  cooldown: 'Wait for the next trade contact window.',
  visitor_absent: 'Contact a trader and wait for its arrival.',
  visitor_inbound: 'The trader has not landed yet.',
  visitor_expired: 'The trader is departing.',
  trade_offer: 'Choose an available trade offer.',
  trade_catalog: 'This earlier trader only sells components and power cells; contact a new trader to export goods.',
  trade_site: 'Trade at the visiting trader’s home surface shuttle pad.',
  trade_pending: 'Finish or cancel the pending exchange first.',
  trade_busy: 'Finish or cancel the other work at this pad.',
  trade_stock: 'The trader has no stock left for this offer.',
  trade_job: 'The pending exchange no longer matches this visitor.',
};
const reject = code => ({ ok: false, code, message: MESSAGES[code] });

function padBlock(site, landing) {
  const tile = landing && tileAt(site, landing);
  if (tile?.building !== 'shuttle' || landing.z !== 0) return 'pad_missing';
  if (!(tile.hp > 0)) return 'pad_destroyed';
  if (tile.fire) return 'pad_burning';
  return passablePosition(site, landing) ? null : 'pad_blocked';
}
function homePad(s) {
  const site = s.sites.surface;
  const pads = site.tiles.filter(tile => (tile.z ?? 0) === 0 && tile.building === 'shuttle').sort((a, b) => a.y - b.y || a.x - b.x);
  const tile = pads.find(candidate => !padBlock(site, positionOf(candidate))) || pads[0];
  const landing = tile ? positionOf(tile) : null;
  return { landing, blocked: padBlock(site, landing) };
}
function contactBlock(s, pad) {
  if (s.trade?.visitor) return 'visitor_active';
  if (s.tick < (s.trade?.cooldownUntil || 0)) return 'cooldown';
  return pad.blocked;
}
function offerBlock(s, offer, ignored = null) {
  if (!owns(TRADE.offers, offer)) return 'trade_offer';
  const visitor = s.trade?.visitor;
  if (!visitor) return 'visitor_absent';
  if (!isTradeOffer(offer, tradeCatalogId(visitor))) return 'trade_catalog';
  if (visitor.phase !== 'visiting') return 'visitor_inbound';
  if (s.tick >= visitor.expiresAt) return 'visitor_expired';
  const blocked = padBlock(s.sites.surface, visitor.landing);
  if (blocked) return blocked;
  if (pendingJob(s, ignored)) return 'trade_pending';
  if ((s.jobs || []).some(job => job !== ignored && job.site === 'surface' && sameCell(positionOf(job), visitor.landing))) return 'trade_busy';
  if (Object.entries(TRADE.offers[offer].output).some(([resource, amount]) => (visitor.stock[resource] || 0) < amount)) return 'trade_stock';
  return null;
}

// Previewing an unseen faction never creates state or advances the colony RNG.
export function tradeStatus(s) {
  const trade = s.trade, visitor = trade?.visitor, pad = homePad(s), contact = contactBlock(s, pad), pending = pendingJob(s);
  const phase = visitor?.phase || (s.tick < (trade?.cooldownUntil || 0) ? 'cooldown' : 'idle');
  const blocked = visitor ? visitor.phase === 'inbound' ? s.tick >= visitor.arrivesAt ? padBlock(s.sites.surface, visitor.landing) : null : padBlock(s.sites.surface, visitor.landing) : contact;
  return { faction: { ...TRADE.faction }, reputation: trade?.reputation || 0, phase, canContact: contact === null,
    blocked, message: blocked ? MESSAGES[blocked] : '', landing: copy(visitor?.landing || pad.landing),
    visitor: copy(visitor || null), cooldownUntil: trade?.cooldownUntil || 0, last: copy(trade?.last || null), history: copy(trade?.history || []),
    pending: pending ? { id: pending.id, offer: pending.building, cost: copy(pending.cost), materials: copy(pending.materials), work: pending.work, remaining: pending.remaining, missingFood: pending.missingFood, foodSpoiled: pending.foodSpoiled } : null,
    offers: Object.entries(TRADE.offers).map(([id, offer]) => {
      const unavailable = offerBlock(s, id), resource = Object.keys(offer.output)[0];
      return { id, name: offer.name, direction: offer.direction, cost: price(id, trade?.reputation || 0), output: { ...offer.output }, stock: visitor?.stock[resource] || 0,
        available: unavailable === null, blocked: unavailable, message: unavailable ? MESSAGES[unavailable] : 'Ready to designate payment delivery and exchange work.' };
    }),
  };
}

export function contactTrader(s) {
  const pad = homePad(s), blocked = contactBlock(s, pad);
  if (blocked) return reject(blocked);
  const trade = s.trade ?? { nextVisit: 1, cooldownUntil: 0, reputation: 0, visitor: null, history: [], last: null };
  const id = `trade-visit-${trade.nextVisit++}`;
  trade.visitor = { id, catalog: TRADE.catalog, phase: 'inbound', contactedAt: s.tick, arrivesAt: s.tick + TRADE.travelTicks,
    deadline: s.tick + TRADE.travelTicks + TRADE.holdingTicks, arrivedAt: null, expiresAt: null,
    landing: pad.landing, stock: { ...TRADE.stock }, received: { ...tradeCatalog(TRADE.catalog).received } };
  s.trade = trade;
  emitEvent(s, 'trade.contacted', { entity: id, faction: `faction:${TRADE.faction.id}`, site: 'site:surface', target: target(pad.landing), arrivesAt: trade.visitor.arrivesAt, deadline: trade.visitor.deadline });
  return { ok: true, visitId: id, message: 'Tether Exchange trader contacted; an independent ferry is inbound.' };
}

export function prepareTradeJob(s, site, tile, offer, ignored = null) {
  const visitor = s.trade?.visitor;
  if (!visitor || site !== s.sites.surface || !tile || tileAt(site, positionOf(tile)) !== tile || !sameCell(positionOf(tile), visitor.landing)) return reject('trade_site');
  const blocked = offerBlock(s, offer, ignored);
  if (blocked) return reject(blocked);
  if (ignored && (!s.jobs.includes(ignored) || ignored.building !== offer || !validJobSpec(s, ignored))) return reject('trade_job');
  return { ok: true, cost: price(offer, s.trade.reputation), work: TRADE.work, building: offer, visitId: visitor.id };
}
function validJobSpec(s, job) {
  const visitor = s.trade?.visitor;
  return !!visitor && visitor.phase === 'visiting' && job.kind === 'trade' && job.site === 'surface' && sameCell(positionOf(job), visitor.landing) &&
    isTradeOffer(job.building, tradeCatalogId(visitor)) && job.tradeVisit === visitor.id && sameCounts(job.cost, price(job.building, s.trade.reputation)) && job.work === TRADE.work &&
    Number.isFinite(job.missingFood) && job.missingFood >= 0 && job.missingFood <= (job.cost.food || 0) &&
    Number.isFinite(job.foodSpoiled) && job.foodSpoiled >= 0 && (job.cost.food || job.foodSpoiled === 0) && job.foodKinds === undefined && job.connection === undefined && job.utilityConnection === undefined && job.material === undefined;
}

// All readiness and exact-custody checks precede the atomic exchange. Ordinary
// job cancellation can refund every parcel when this hook returns false.
export function completeTradeJob(s, crew, job) {
  if (!s.jobs.includes(job) || !validJobSpec(s, job) || !Number.isFinite(job.remaining) || job.remaining > 0 ||
      job.worker !== crew?.id || !s.crew.includes(crew) || crew.job !== job.id || !(crew.health > 0) || crew.site !== job.site ||
      !horizontalNeighbors(positionOf(job)).some(position => sameCell(positionOf(crew), position)) || job.missingFood !== 0 || !validPayment(job.materials, job.cost, s) ||
      !Array.isArray(job.sources) || job.sources.some(source => quantity(source.items) !== 0) || s.crew.some(person => person.delivery?.kind === 'job' && person.delivery.job === job.id && quantity(person.carry))) return false;
  const tile = tileAt(s.sites.surface, positionOf(job));
  if (!prepareTradeJob(s, s.sites.surface, tile, job.building, job).ok) return false;
  const trade = s.trade, visitor = trade.visitor, output = { ...TRADE.offers[job.building].output }, cost = { ...job.cost };
  const payment = extract(job.materials, cost);
  if (!payment) return false;
  const receipt = paymentReceipt(payment);
  for (const [resource, amount] of Object.entries(output)) visitor.stock[resource] -= amount;
  addCounts(visitor.received, cost); spill(tile, output);
  const exchange = { id: `trade-exchange-${trade.history.length + 1}`, visit: visitor.id, offer: job.building, tick: s.tick,
    cost, output, actor: crew.id, job: job.id, landing: { ...visitor.landing },
    ...(tradeCatalogId(visitor) === 2 ? { catalog: 2, receipt } : {}) };
  trade.history.push(exchange); trade.reputation++;
  emitEvent(s, 'trade.exchanged', { entity: exchange.id, visit: visitor.id, faction: `faction:${TRADE.faction.id}`, actor: crew.id, job: job.id,
    site: 'site:surface', target: target(visitor.landing), offer: job.building, cost, output,
    ...(tradeCatalogId(visitor) === 2 ? { catalog: 2, receipt: copy(receipt) } : {}),
    payment: { from: { entity: job.id, slot: 'materials' }, to: { entity: visitor.id, slot: 'received' } },
    cargo: { from: { entity: visitor.id, slot: 'stock' }, to: { entity: target(visitor.landing), slot: 'drop' } }, reputation: trade.reputation });
  return true;
}

export function updateTrade(s, cancelJob) {
  const trade = s.trade, visitor = trade?.visitor;
  if (!visitor) return;
  if (visitor.phase === 'inbound' && s.tick >= visitor.arrivesAt && s.tick < visitor.deadline && !padBlock(s.sites.surface, visitor.landing)) {
    visitor.phase = 'visiting'; visitor.arrivedAt = s.tick; visitor.expiresAt = s.tick + TRADE.visitTicks;
    emitEvent(s, 'trade.arrived', { entity: visitor.id, faction: `faction:${TRADE.faction.id}`, site: 'site:surface', target: target(visitor.landing), stock: { ...visitor.stock }, expiresAt: visitor.expiresAt });
  }
  const outcome = visitor.phase === 'inbound' && s.tick >= visitor.deadline ? 'diverted' : visitor.phase === 'visiting' && s.tick >= visitor.expiresAt ? 'departed' : null;
  if (!outcome) return;
  for (const job of [...s.jobs]) if (job.kind === 'trade') cancelJob(s, job.id, true);
  trade.last = { visit: visitor.id, outcome, tick: s.tick }; trade.cooldownUntil = s.tick + TRADE.cooldown; trade.visitor = null;
  emitEvent(s, `trade.${outcome}`, { entity: visitor.id, faction: `faction:${TRADE.faction.id}`, site: 'site:surface', target: target(visitor.landing),
    stock: { ...visitor.stock }, received: { ...visitor.received }, cooldownUntil: trade.cooldownUntil });
}

const fail = message => { throw new Error(`Invalid trade ${message}.`); };
export function validateTrade(s) {
  const jobs = (s.jobs || []).filter(job => job.kind === 'trade');
  if ((s.jobs || []).some(job => job.kind !== 'trade' && owns(job, 'tradeVisit'))) fail('job shadow');
  if (s.version < 86 && (owns(s, 'trade') || jobs.length)) fail('legacy state');
  if (!owns(s, 'trade')) { if (jobs.length) fail('orphan job'); return; }
  const trade = s.trade, past = value => integer(value) && value <= s.tick;
  if (!exact(trade, ['nextVisit', 'cooldownUntil', 'reputation', 'visitor', 'history', 'last']) || !integer(trade.nextVisit) || trade.nextVisit < 2 || trade.nextVisit > Math.floor(s.tick / (TRADE.travelTicks + TRADE.holdingTicks + TRADE.cooldown)) + 2 || !integer(trade.cooldownUntil) ||
      !Array.isArray(trade.history) || Reflect.ownKeys(trade.history).length !== trade.history.length + 1 || !integer(trade.reputation) || trade.reputation !== trade.history.length) fail('registry');
  const catalogOf = record => {
    const id = tradeCatalogId(record);
    if (!tradeCatalog(id) || owns(record, 'catalog') && id !== 2 || s.version < 89 && (owns(record, 'catalog') || owns(record, 'receipt'))) fail('catalog or legacy state');
    return id;
  };
  const spent = new Map(), paid = new Map(), catalogs = new Map(), jobIds = new Set(), food = foodContext(s);
  let priorVisit = 0, priorTick = 0;
  for (const [index, exchange] of trade.history.entries()) {
    const catalogId = catalogOf(exchange), catalog = tradeCatalog(catalogId);
    if (!exact(exchange, ['id', 'visit', 'offer', 'tick', 'cost', 'output', 'actor', 'job', 'landing', ...(catalogId === 2 ? ['catalog', 'receipt'] : [])])) fail('exchange record');
    const number = visitNumber(exchange.visit);
    if (exchange.id !== `trade-exchange-${index + 1}` || !number || number >= trade.nextVisit || number < priorVisit || !past(exchange.tick) || exchange.tick < priorTick || exchange.tick < (number - 1) * (TRADE.travelTicks + TRADE.holdingTicks + TRADE.cooldown) + TRADE.travelTicks ||
        !isTradeOffer(exchange.offer, catalogId) || !sameCounts(exchange.cost, price(exchange.offer, index)) || !sameCounts(exchange.output, TRADE.offers[exchange.offer].output) ||
        !s.crew.some(crew => crew.id === exchange.actor) || typeof exchange.job !== 'string' || !/^job-[1-9]\d*$/.test(exchange.job) || jobIds.has(exchange.job) ||
        !exact(exchange.landing, ['x', 'y', 'z']) || exchange.landing.z !== 0 || !validCellPosition(s.sites.surface, exchange.landing)) fail('exchange identity or payment');
    if (catalogId === 2 && !validReceipt(exchange.receipt, exchange.cost, exchange.tick, food, s.version)) fail('exchange receipt');
    if (catalogs.has(exchange.visit) && catalogs.get(exchange.visit) !== catalogId) fail('mixed visit catalog');
    catalogs.set(exchange.visit, catalogId);
    const used = spent.get(exchange.visit) || Object.fromEntries(Object.keys(catalog.stock).map(resource => [resource, 0]));
    const received = paid.get(exchange.visit) || { ...catalog.received };
    for (const [resource, amount] of Object.entries(exchange.output)) used[resource] += amount;
    for (const [resource, amount] of Object.entries(exchange.cost)) received[resource] += amount;
    if (Object.keys(catalog.stock).some(resource => used[resource] > catalog.stock[resource])) fail('oversold stock');
    spent.set(exchange.visit, used); paid.set(exchange.visit, received);
    jobIds.add(exchange.job); priorVisit = number; priorTick = exchange.tick;
  }
  if (!consistentMealCustody(s, food)) fail('meal batch custody');
  const visitor = trade.visitor, last = trade.last;
  if (last === null) {
    if (trade.nextVisit !== 2 || trade.cooldownUntil !== 0 || visitor === null) fail('initial contact');
  } else if (!exact(last, ['visit', 'outcome', 'tick']) || visitNumber(last.visit) !== trade.nextVisit - (visitor ? 2 : 1) || !['departed', 'diverted'].includes(last.outcome) ||
      !past(last.tick) || last.tick < (visitNumber(last.visit) - 1) * (TRADE.travelTicks + TRADE.holdingTicks + TRADE.cooldown) + TRADE.travelTicks + (last.outcome === 'diverted' ? TRADE.holdingTicks : TRADE.visitTicks) || trade.cooldownUntil !== last.tick + TRADE.cooldown || (last.outcome === 'diverted' && spent.has(last.visit)) ||
      trade.history.some(exchange => visitNumber(exchange.visit) <= visitNumber(last.visit) && exchange.tick > last.tick)) fail('departure');
  if (visitor !== null) {
    const catalogId = catalogOf(visitor), catalog = tradeCatalog(catalogId);
    if (!exact(visitor, ['id', 'phase', 'contactedAt', 'arrivesAt', 'deadline', 'arrivedAt', 'expiresAt', 'landing', 'stock', 'received', ...(catalogId === 2 ? ['catalog'] : [])]) || visitNumber(visitor.id) !== trade.nextVisit - 1 ||
        !['inbound', 'visiting'].includes(visitor.phase) || !past(visitor.contactedAt) || visitor.contactedAt < trade.cooldownUntil || visitor.arrivesAt !== visitor.contactedAt + TRADE.travelTicks ||
        visitor.deadline !== visitor.arrivesAt + TRADE.holdingTicks || !integer(visitor.deadline) || !exact(visitor.landing, ['x', 'y', 'z']) || visitor.landing.z !== 0 || !validCellPosition(s.sites.surface, visitor.landing)) fail('visitor');
    if (catalogs.has(visitor.id) && catalogs.get(visitor.id) !== catalogId) fail('mixed visit catalog');
    const used = spent.get(visitor.id) || Object.fromEntries(Object.keys(catalog.stock).map(resource => [resource, 0]));
    if (!sameCounts(visitor.stock, Object.fromEntries(Object.entries(catalog.stock).map(([resource, amount]) => [resource, amount - used[resource]]))) || !sameCounts(visitor.received, paid.get(visitor.id) || catalog.received)) fail('visitor custody');
    if (visitor.phase === 'inbound') {
      if (visitor.arrivedAt !== null || visitor.expiresAt !== null || s.tick >= visitor.deadline || spent.has(visitor.id)) fail('inbound chronology');
    } else if (!past(visitor.arrivedAt) || visitor.arrivedAt < visitor.arrivesAt || visitor.arrivedAt >= visitor.deadline || visitor.expiresAt !== visitor.arrivedAt + TRADE.visitTicks ||
        !integer(visitor.expiresAt) || s.tick >= visitor.expiresAt || trade.history.some(exchange => exchange.visit === visitor.id && (exchange.tick < visitor.arrivedAt || exchange.tick >= visitor.expiresAt || !sameCell(exchange.landing, visitor.landing)))) fail('visit chronology');
  }
  if (jobs.length > 1) fail('duplicate jobs');
  for (const job of jobs) if (!validJobSpec(s, job) || jobIds.has(job.id) || Object.entries(TRADE.offers[job.building].output).some(([resource, amount]) => (visitor.stock[resource] || 0) < amount)) fail('paid job');
  // JSON drops property descriptors. Restore immutability only after admission.
  for (const { receipt } of trade.history) if (owns(receipt, 'oreComposition')) freezeOreReceipt(receipt);
}
