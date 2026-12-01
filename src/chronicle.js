import { RESOURCES } from './data.js';
import { isTradeOffer, tradeCatalogId } from './trade-data.js';
import { tileAt, tileEntityId } from './spatial.js';

export const CHRONICLE_LIMIT = 256;
export const CHRONICLE_KINDS = Object.freeze(Object.fromEntries([
  ['survey', 'Survey unlocked', ['satellite.launched']],
  ['discovery', 'Sector discovered', ['world.sector.prepared']],
  ['arrival', 'Expedition arrived', ['expedition.arrived', 'expedition.onward.arrived']],
  ['settlement', 'Settlement established', ['outpost.residents.changed']],
  ['recruitment', 'Crew arrived', ['crew.arrived']],
  ['death', 'Crew death recognized', ['crew.death.recorded']],
  ['contact', 'Trader contacted', ['trade.contacted']],
  ['trade', 'Trade completed', ['trade.exchanged']],
].map(([kind, label, events]) => [kind, Object.freeze({ label, events: Object.freeze(events) })])));

const owns = (value, key) => value != null && Object.hasOwn(value, key);
const record = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exact = (value, keys) => record(value) && Reflect.ownKeys(value).length === keys.length && keys.every(key => owns(value, key));
const integer = value => Number.isSafeInteger(value) && value >= 0;
const plainArray = value => Array.isArray(value) && Reflect.ownKeys(value).length === value.length + 1 && Array.from(value.keys()).every(key => owns(value, key));
const copy = value => structuredClone(value);
const keys = Object.keys(CHRONICLE_KINDS);
const emptyCounts = () => Object.fromEntries(keys.map(kind => [kind, 0]));
const eventKinds = Object.fromEntries(Object.entries(CHRONICLE_KINDS).flatMap(([kind, { events }]) => events.map(event => [event, kind])));
const safeKey = value => typeof value === 'string' && /^[a-z][a-z0-9-]*$/.test(value);
const positiveId = (value, prefix) => typeof value === 'string' && value.startsWith(prefix) && /^[1-9]\d*$/.test(value.slice(prefix.length)) && Number.isSafeInteger(Number(value.slice(prefix.length)));
const sequence = id => positiveId(id, 'chronicle-') ? Number(id.slice(10)) : null;
const crew = (s, id) => typeof id === 'string' && /^crew-(0|[1-9]\d*)$/.test(id) && s.crew?.some(person => person.id === id);
const people = (s, ids) => plainArray(ids) && ids.length > 0 && ids.length <= (s.crew?.length ?? 0) && new Set(ids).size === ids.length && ids.every(id => crew(s, id));
function siteId(s, value) {
  if (typeof value !== 'string') return null;
  const id = value.startsWith('site:') ? value.slice(5) : value;
  return safeKey(id) && owns(s.sites, id) && s.sites[id]?.id === id ? id : null;
}
function siteRef(s, value) { const id = siteId(s, value); return id === null ? null : `site:${id}`; }
const canonicalSite = (s, value) => typeof value === 'string' && value.startsWith('site:') && siteRef(s, value) === value;
const planet = (s, id) => safeKey(id) && owns(s.region?.planets, id) && s.region.planets[id]?.id === id;
const sitePlanet = (s, site) => s.region?.sites?.[site.slice(5)]?.planetId ?? s.sectorSites?.[site.slice(5)]?.planetId;
const sameArray = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
const sameAmounts = (a, b) => amounts(a) && amounts(b) && exact(a, Object.keys(b)) && Object.keys(b).every(key => a[key] === b[key]);
function amounts(value) {
  return record(value) && Object.keys(value).length > 0 && Reflect.ownKeys(value).every(key => RESOURCES.includes(key) && Number.isFinite(value[key]) && value[key] > 0) && Number.isFinite(Object.values(value).reduce((a, b) => a + b, 0));
}
function tile(s, value, site) {
  if (typeof value !== 'string' || !canonicalSite(s, site)) return false;
  const match = /^tile:([a-z][a-z0-9-]*):(0|[1-9]\d*):(0|[1-9]\d*)(?::(-?[1-9]\d*))?$/.exec(value);
  if (!match || match[1] !== site.slice(5)) return false;
  const [x, y, z] = [Number(match[2]), Number(match[3]), Number(match[4] ?? 0)];
  return [x, y, z].every(Number.isSafeInteger) && tileEntityId(match[1], x, y, z) === value && tileAt(s.sites[match[1]], { x, y, z }) !== null;
}

function validEntry(s, entry) {
  if (!exact(entry, ['id', 'tick', 'kind', 'subject', 'site', 'actors', 'event', 'details']) || !sequence(entry.id) || !integer(entry.tick) || entry.tick > s.tick || !owns(CHRONICLE_KINDS, entry.kind) ||
      !CHRONICLE_KINDS[entry.kind].events.includes(entry.event) || !canonicalSite(s, entry.site) || !plainArray(entry.actors) || new Set(entry.actors).size !== entry.actors.length || entry.actors.some(id => !crew(s, id))) return false;
  const d = entry.details, singleActor = entry.actors.length === 1;
  switch (entry.kind) {
    case 'survey':
      return exact(d, ['planetId']) && planet(s, d.planetId) && entry.subject === `planet:${d.planetId}` && sitePlanet(s, entry.site) === d.planetId && singleActor;
    case 'discovery': {
      const sector = s.sectorSites?.[entry.site.slice(5)];
      return exact(d, ['planetId', 'x', 'y']) && planet(s, d.planetId) && integer(d.x) && d.x < 24 && integer(d.y) && d.y < 12 && entry.subject === entry.site && entry.actors.length === 0 &&
        sector?.planetId === d.planetId && sector.x === d.x && sector.y === d.y;
    }
    case 'arrival':
      return exact(d, ['from', 'to', 'route']) && canonicalSite(s, d.from) && canonicalSite(s, d.to) && d.from !== d.to && entry.subject === d.to && entry.site === d.to && people(s, entry.actors) && entry.actors.length <= 2 &&
        (entry.event === 'expedition.arrived' ? d.from === 'site:surface' && d.route === `route-${d.to.slice(5)}` : d.from !== 'site:surface' && d.to !== 'site:surface' && d.route === `onward-${d.from.slice(5)}-${d.to.slice(5)}`);
    case 'settlement':
      return exact(d, ['residents']) && people(s, d.residents) && sameArray(entry.actors, d.residents) && entry.subject === entry.site && entry.site !== 'site:surface';
    case 'recruitment':
      return exact(d, ['offer']) && positiveId(d.offer, 'recruit-') && singleActor && entry.subject === entry.actors[0] && entry.site === 'site:surface';
    case 'death':
      return exact(d, ['tile']) && tile(s, d.tile, entry.site) && singleActor && entry.subject === entry.actors[0] && s.crew.find(person => person.id === entry.subject).health <= 0;
    case 'contact':
      return exact(d, ['faction']) && d.faction === 'faction:tether-exchange' && positiveId(entry.subject, 'trade-visit-') && Number(entry.subject.slice(12)) < s.trade?.nextVisit && entry.site === 'site:surface' && entry.actors.length === 0;
    case 'trade': {
      const exchange = s.trade?.history?.find(item => item.id === entry.subject);
      return exact(d, ['faction', 'visit', 'offer', 'cost', 'output']) && d.faction === 'faction:tether-exchange' && positiveId(entry.subject, 'trade-exchange-') && positiveId(d.visit, 'trade-visit-') &&
        isTradeOffer(d.offer,tradeCatalogId(exchange)) && amounts(d.cost) && amounts(d.output) && singleActor && entry.site === 'site:surface' && exchange?.tick === entry.tick && exchange.actor === entry.actors[0] &&
        exchange.visit === d.visit && exchange.offer === d.offer && sameAmounts(exchange.cost, d.cost) && sameAmounts(exchange.output, d.output);
    }
    default: return false;
  }
}

function normalized(s, event, input, id) {
  if (!record(input) || !owns(eventKinds, event) || !integer(s.tick)) return null;
  const kind = eventKinds[event], site = siteRef(s, input.site ?? (kind === 'discovery' ? input.entity : null));
  let subject = input.entity, actors = [], details;
  switch (kind) {
    case 'survey': actors = [input.actor]; details = { planetId: input.planetId }; break;
    case 'discovery': details = { planetId: typeof input.planet === 'string' && input.planet.startsWith('planet:') ? input.planet.slice(7) : null, x: input.sector?.x, y: input.sector?.y }; break;
    case 'arrival': subject = siteRef(s, input.to); actors = input.crewIds; details = { from: siteRef(s, input.from), to: subject, route: input.route }; break;
    case 'settlement':
      if (input.previousEstablished !== false || input.established !== true) return null;
      actors = input.next; details = { residents: input.next }; break;
    case 'recruitment': actors = [input.actor]; details = { offer: input.offer }; break;
    case 'death': actors = [input.actor]; details = { tile: input.tile ?? input.target }; break;
    case 'contact': details = { faction: input.faction }; break;
    case 'trade': actors = [input.actor]; details = { faction: input.faction, visit: input.visit, offer: input.offer, cost: input.cost, output: input.output }; break;
  }
  const entry = { id, tick: s.tick, kind, subject, site, actors, event, details };
  return validEntry(s, entry) ? copy(entry) : null;
}

/** Observe a supported transition without consuming simulation IDs or randomness. */
export function recordChronicle(s, event, details = {}) {
  if (!record(s) || !Number.isInteger(s.version) || s.version < 88 || !owns(eventKinds, event)) return null;
  const next = s.chronicle?.nextSequence ?? 1;
  if (!Number.isSafeInteger(next) || next < 1 || next >= Number.MAX_SAFE_INTEGER) return null;
  const entry = normalized(s, event, details, `chronicle-${next}`);
  if (!entry || entry.kind === 'death' && owns(s.chronicle?.deaths, entry.subject)) return null;
  if (!owns(s, 'chronicle')) s.chronicle = { schema: 1, startedAt: s.tick, nextSequence: 1, dropped: 0, counts: emptyCounts(), firstVisits: {}, deaths: {}, entries: [] };
  const chronicle = s.chronicle;
  chronicle.entries.push(entry);
  chronicle.nextSequence++;
  chronicle.counts[entry.kind]++;
  if (entry.kind === 'arrival' && !owns(chronicle.firstVisits, entry.site)) chronicle.firstVisits[entry.site] = { id: entry.id, tick: entry.tick };
  if (entry.kind === 'death') chronicle.deaths[entry.subject] = { id: entry.id, tick: entry.tick };
  if (chronicle.entries.length > CHRONICLE_LIMIT) { chronicle.entries.shift(); chronicle.dropped++; }
  return copy(entry);
}

/** Read-only history; filtering never changes durable totals or retained state. */
export function chronicleStatus(s, { site, actor, kind, limit = 50 } = {}) {
  const chronicle = s?.chronicle;
  if (!chronicle) return { startedAt: null, total: 0, retained: 0, dropped: 0, counts: emptyCounts(), firstVisits: {}, deaths: {}, entries: [] };
  const count = Number.isFinite(limit) ? Math.max(0, Math.min(CHRONICLE_LIMIT, Math.floor(limit))) : 50;
  const selectedSite = site == null ? null : siteRef(s, site);
  const entries = [...chronicle.entries].reverse().filter(entry => (site == null || selectedSite !== null && entry.site === selectedSite) && (actor == null || entry.actors.includes(actor)) && (kind == null || entry.kind === kind)).slice(0, count);
  return copy({ startedAt: chronicle.startedAt, total: chronicle.nextSequence - 1, retained: chronicle.entries.length, dropped: chronicle.dropped,
    counts: chronicle.counts, firstVisits: chronicle.firstVisits, deaths: chronicle.deaths, entries });
}

function checkOwners(s) {
  const seen = new WeakSet(), pending = [s];
  while (pending.length) {
    const value = pending.pop();
    if (value === null || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key === 'string' && /^chronicle/i.test(key) && !(value === s && key === 'chronicle')) throw new Error('Invalid chronicle owner or shadow.');
      if (value === s && key === 'chronicle') continue;
      if (value[key] && typeof value[key] === 'object') pending.push(value[key]);
    }
  }
}

/** Validation never repairs or creates a ledger, including on old-save migration. */
export function validateChronicle(s) {
  const fail = part => { throw new Error(`Invalid chronicle ${part}.`); };
  if (!record(s)) fail('owner');
  checkOwners(s);
  if (!owns(s, 'chronicle')) return;
  if (!Number.isInteger(s.version) || s.version < 88) fail('legacy state');
  const c = s.chronicle, past = value => integer(value) && value <= s.tick;
  if (!exact(c, ['schema', 'startedAt', 'nextSequence', 'dropped', 'counts', 'firstVisits', 'deaths', 'entries']) || c.schema !== 1 || !past(c.startedAt) || !integer(c.nextSequence) || c.nextSequence < 2 ||
      !integer(c.dropped) || !plainArray(c.entries) || c.entries.length < 1 || c.entries.length > CHRONICLE_LIMIT || !exact(c.counts, keys) || keys.some(kind => !integer(c.counts[kind])) || !record(c.firstVisits) || !record(c.deaths)) fail('registry');
  const total = c.nextSequence - 1;
  if (c.dropped !== Math.max(0, total - CHRONICLE_LIMIT) || c.entries.length + c.dropped !== total || keys.reduce((sum, kind) => sum + c.counts[kind], 0) !== total) fail('counters');
  const retainedCounts = emptyCounts(), byId = new Map();
  let previousTick = c.startedAt;
  for (const [index, entry] of c.entries.entries()) {
    if (!validEntry(s, entry) || sequence(entry.id) !== c.dropped + index + 1 || entry.tick < previousTick || index === 0 && c.dropped === 0 && entry.tick !== c.startedAt) fail('entry');
    previousTick = entry.tick; retainedCounts[entry.kind]++; byId.set(entry.id, entry);
  }
  if (keys.some(kind => retainedCounts[kind] > c.counts[kind])) fail('kind counts');
  const milestoneIds = new Set();
  const checkMilestones = (map, kind, validKey) => {
    for (const key of Reflect.ownKeys(map)) {
      const item = map[key], n = sequence(item?.id);
      if (!validKey(key) || !exact(item, ['id', 'tick']) || n === null || n > total || !past(item.tick) || item.tick < c.startedAt || milestoneIds.has(item.id)) fail(`${kind} milestone`);
      milestoneIds.add(item.id);
      const retained = byId.get(item.id);
      if (n > c.dropped ? !retained || retained.kind !== kind || (kind === 'arrival' ? retained.site : retained.subject) !== key || retained.tick !== item.tick : item.tick > c.entries[0].tick) fail(`${kind} reference`);
    }
  };
  checkMilestones(c.firstVisits, 'arrival', key => canonicalSite(s, key));
  checkMilestones(c.deaths, 'death', key => crew(s, key) && s.crew.find(person => person.id === key).health <= 0);
  const visits = Reflect.ownKeys(c.firstVisits).length, deaths = Reflect.ownKeys(c.deaths).length;
  if (visits > c.counts.arrival || (visits === 0) !== (c.counts.arrival === 0) || deaths !== c.counts.death) fail('milestone counts');
  for (const entry of c.entries) {
    if (entry.kind === 'arrival') {
      const first = c.firstVisits[entry.site];
      if (!first || sequence(first.id) > sequence(entry.id) || first.tick > entry.tick) fail('first visit');
    }
    if (entry.kind === 'death' && c.deaths[entry.subject]?.id !== entry.id) fail('death identity');
  }
}
