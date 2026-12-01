import test from 'node:test';
import assert from 'node:assert/strict';
import { CHRONICLE_LIMIT, CHRONICLE_KINDS, recordChronicle, chronicleStatus, validateChronicle } from '../src/chronicle.js';

// Small synthetic owner registry isolates history semantics from colony jobs.
function world() {
  const ids = ['surface', 'wreck', 'solar', 'sector-home-3-4'];
  return { version: 88, tick: 12, rng: 3923, nextId: 91,
    sites: Object.fromEntries(ids.map(id => [id, { id, size: 2, levels: [{ z: 0 }, { z: 1 }], tiles: Array.from({ length: 8 }, (_, n) => ({ x: n % 2, y: Math.floor(n / 2) % 2, z: Math.floor(n / 4) })) }])),
    region: { planets: { home: { id: 'home' } }, sites: Object.fromEntries(ids.slice(0, 3).map(id => [id, { id, planetId: 'home' }])) },
    sectorSites: { 'sector-home-3-4': { planetId: 'home', x: 3, y: 4 } },
    crew: [{ id: 'crew-0', health: 100 }, { id: 'crew-1', health: 100 }, { id: 'crew-2', health: 0 }], trade: { nextVisit: 1001, history: [] } };
}
const events = () => [
  ['satellite.launched', { entity: 'planet:home', actor: 'crew-0', site: 'surface', planetId: 'home', job: 'job-73', cost: { alloy: 6 } }],
  ['world.sector.prepared', { entity: 'site:sector-home-3-4', planet: 'planet:home', sector: { x: 3, y: 4 }, wildlife: ['animal-30'] }],
  ['expedition.arrived', { entity: 'colony', site: 'site:wreck', from: 'site:surface', to: 'site:wreck', route: 'route-wreck', crewIds: ['crew-0', 'crew-1'], cargo: { fuel: 2 } }],
  ['outpost.residents.changed', { entity: 'site:wreck', site: 'wreck', previousEstablished: false, established: true, next: ['crew-1'], previous: [] }],
  ['crew.arrived', { entity: 'crew-1', actor: 'crew-1', site: 'surface', offer: 'recruit-1', landing: { x: 0, y: 0, z: 0 } }],
  ['crew.death.recorded', { entity: 'crew-2', actor: 'crew-2', site: 'surface', tile: 'tile:surface:1:1:1', reason: 'death_recognized' }],
  ['trade.contacted', { entity: 'trade-visit-1', site: 'site:surface', faction: 'faction:tether-exchange', arrivesAt: 42 }],
  ['trade.exchanged', { entity: 'trade-exchange-1', site: 'surface', actor: 'crew-0', faction: 'faction:tether-exchange', visit: 'trade-visit-1', offer: 'components', cost: { alloy: 4 }, output: { components: 2 }, job: 'job-90' }],
];
const sourceExchange = (s, input) => { s.trade.history = [{ id: input.entity, tick: s.tick, actor: input.actor, visit: input.visit, offer: input.offer, cost: structuredClone(input.cost), output: structuredClone(input.output) }]; };
const add = (s, index) => { const [event, input] = events()[index]; if (index === 7) sourceExchange(s, input); return recordChronicle(s, event, input); };
function all() { const s = world(); for (let i = 0; i < 8; i++) { add(s, i); s.tick++; } return s; }
function contact(s, number) { return recordChronicle(s, 'trade.contacted', { entity: `trade-visit-${number}`, site: 'surface', faction: 'faction:tether-exchange' }); }
const pristine = (s, run) => { const before = structuredClone(s); run(); assert.deepEqual(s, before); };

test('empty and unsupported events leave history absent and status detached', () => {
  const s = world(), empty = chronicleStatus(s);
  assert.deepEqual(empty, { startedAt: null, total: 0, retained: 0, dropped: 0, counts: Object.fromEntries(Object.keys(CHRONICLE_KINDS).map(kind => [kind, 0])), firstVisits: {}, deaths: {}, entries: [] });
  pristine(s, () => { validateChronicle(s); assert.equal(recordChronicle(s, 'crew.moved', { actor: 'crew-0' }), null); });
  empty.counts.death = 300;
  assert.equal(chronicleStatus(s).counts.death, 0);
  assert.equal(Object.hasOwn(s, 'chronicle'), false);
});

test('eight observed milestone kinds retain minimal canonical references without allocating simulation IDs', () => {
  const s = all(), c = s.chronicle;
  assert.equal(s.rng, 3923); assert.equal(s.nextId, 91);
  assert.deepEqual(c.entries.map(entry => entry.kind), Object.keys(CHRONICLE_KINDS));
  assert.deepEqual(c.entries.map(entry => entry.id), Array.from({ length: 8 }, (_, n) => `chronicle-${n + 1}`));
  assert.deepEqual(c.counts, Object.fromEntries(Object.keys(CHRONICLE_KINDS).map(kind => [kind, 1])));
  assert.deepEqual(c.firstVisits, { 'site:wreck': { id: 'chronicle-3', tick: 14 } });
  assert.deepEqual(c.deaths, { 'crew-2': { id: 'chronicle-6', tick: 17 } });
  assert.deepEqual(c.entries[2].actors, ['crew-0', 'crew-1']);
  assert.equal(c.entries[2].subject, 'site:wreck');
  assert.deepEqual(c.entries[3].details, { residents: ['crew-1'] });
  assert.deepEqual(c.entries[5].details, { tile: 'tile:surface:1:1:1' });
  assert.equal(JSON.stringify(c).includes('job-'), false);
  assert.equal(JSON.stringify(c).includes('death_recognized'), false);
  pristine(s, () => validateChronicle(s));
});

test('recognized but incomplete or malformed notifications never allocate or alter a ledger', () => {
  for (const [event] of events()) for (const input of [{}, null, [], { entity: 'colony', site: 'surface' }]) {
    const s = world(); pristine(s, () => assert.equal(recordChronicle(s, event, input), null));
  }
  const mutations = [
    [0, d => { d.planetId = 'unknown'; }], [0, d => { d.actor = 'crew-99'; }],
    [1, d => { d.sector.x = 5; }], [2, d => { d.crewIds = ['crew-0', 'crew-0']; }],
    [2, d => { d.to = 'site:missing'; }], [2, d => { d.route = 'route-solar'; }],
    [3, d => { d.previousEstablished = true; }], [3, d => { d.next = []; }],
    [4, d => { d.entity = 'crew-0'; }], [4, d => { d.offer = 'recruit-01'; }],
    [5, d => { d.actor = 'crew-0'; d.entity = 'crew-0'; }], [5, d => { d.tile = 'tile:surface:1:1:0'; }],
    [5, d => { d.tile = 'tile:surface:1:1:2'; }], [6, d => { d.faction = 'faction:fiction'; }],
    [7, d => { d.cost.alloy = Infinity; }], [7, d => { d.output.unknown = 1; }],
  ];
  for (const [index, change] of mutations) {
    const s = all(), [event, input] = events()[index]; change(input);
    pristine(s, () => assert.equal(recordChronicle(s, event, input), null, event));
  }
});

test('input, return values, status maps and filtered entries share no ledger objects', () => {
  const s = world(), [event, input] = events()[7]; sourceExchange(s, input);
  const result = recordChronicle(s, event, input);
  input.cost.alloy = 99; input.output.components = 70; result.details.output.components = 33;
  const status = chronicleStatus(s); status.counts.trade = 90; status.entries[0].details.cost.alloy = 77;
  assert.equal(s.chronicle.entries[0].details.cost.alloy, 4);
  assert.equal(s.chronicle.entries[0].details.output.components, 2);
  assert.equal(s.chronicle.counts.trade, 1);
  add(s, 2); add(s, 5);
  const newer = chronicleStatus(s); newer.firstVisits['site:wreck'].tick = 0; newer.deaths['crew-2'].tick = 0;
  assert.equal(s.chronicle.firstVisits['site:wreck'].tick, 12);
  assert.equal(s.chronicle.deaths['crew-2'].tick, 12);
});

test('onward arrivals preserve route, first observed visit and same-tick order', () => {
  const s = world(); add(s, 2);
  const payload = { site: 'solar', from: 'wreck', to: 'solar', route: 'onward-wreck-solar', crewIds: ['crew-0'] };
  assert.equal(recordChronicle(s, 'expedition.onward.arrived', payload).subject, 'site:solar');
  s.tick++; add(s, 2);
  assert.deepEqual(s.chronicle.firstVisits['site:wreck'], { id: 'chronicle-1', tick: 12 });
  assert.deepEqual(s.chronicle.firstVisits['site:solar'], { id: 'chronicle-2', tick: 12 });
  assert.deepEqual(chronicleStatus(s).entries.map(entry => entry.id), ['chronicle-3', 'chronicle-2', 'chronicle-1']);
  validateChronicle(s);
});

test('pruning bounds storage while durable totals, first visits and death identities survive', () => {
  const s = world(); add(s, 2); add(s, 5);
  for (let n = 1; n <= 300; n++) { s.tick++; contact(s, n); }
  assert.equal(s.chronicle.entries.length, CHRONICLE_LIMIT);
  assert.equal(s.chronicle.entries[0].id, 'chronicle-47');
  assert.equal(s.chronicle.entries.at(-1).id, 'chronicle-302');
  assert.equal(s.chronicle.dropped, 46); assert.equal(chronicleStatus(s).total, 302);
  assert.deepEqual(s.chronicle.firstVisits, { 'site:wreck': { id: 'chronicle-1', tick: 12 } });
  assert.deepEqual(s.chronicle.deaths, { 'crew-2': { id: 'chronicle-2', tick: 12 } });
  assert.equal(s.chronicle.counts.contact, 300);
  pristine(s, () => assert.equal(add(s, 5), null));
  validateChronicle(s);
});

test('status filtering and bounded limits are read-only and keep global counts', () => {
  const s = all();
  pristine(s, () => {
    assert.equal(chronicleStatus(s, { site: 'wreck' }).entries.length, 2);
    assert.equal(chronicleStatus(s, { site: 'site:wreck', actor: 'crew-1', kind: 'settlement' }).entries.length, 1);
    assert.equal(chronicleStatus(s, { site: 'absent' }).entries.length, 0);
    assert.equal(chronicleStatus(s, { actor: 'crew-99' }).entries.length, 0);
    assert.equal(chronicleStatus(s, { kind: 'absent' }).entries.length, 0);
    assert.equal(chronicleStatus(s, { limit: 0 }).entries.length, 0);
    assert.equal(chronicleStatus(s, { limit: -4 }).entries.length, 0);
    assert.equal(chronicleStatus(s, { limit: 1.9 }).entries.length, 1);
    assert.equal(chronicleStatus(s, { kind: 'death' }).total, 8);
    assert.equal(chronicleStatus(s, { kind: 'death' }).retained, 8);
  });
  for (let n = 1; n <= 300; n++) contact(s, n);
  assert.equal(chronicleStatus(s).entries.length, 50);
  assert.equal(chronicleStatus(s, { limit: 99999 }).entries.length, CHRONICLE_LIMIT);
});

test('source tick determines recognition time and earlier colonies get no invented history', () => {
  const s = world(); s.version = 87;
  pristine(s, () => { assert.equal(add(s, 5), null); validateChronicle(s); });
  s.version = 88;
  const [event, input] = events()[5]; input.tick = 1;
  assert.equal(recordChronicle(s, event, input).tick, 12);
  s.version = 87;
  pristine(s, () => assert.throws(() => validateChronicle(s), /chronicle legacy/));
});

test('validator rejects malformed ownership while unrelated historical records remain legal', () => {
  const s = world(); s.trade.history = [{ id: 'old-exchange' }]; validateChronicle(s);
  for (const change of [s => { s.chronicleCounts = {}; }, s => { s.sites.surface.chronicle = {}; }, s => { s.crew[0].chronicleId = 'chronicle-1'; }]) {
    const s = world(); change(s); pristine(s, () => assert.throws(() => validateChronicle(s), /chronicle owner or shadow/));
  }
});

test('validator rejects registry, sequence, chronology, entry and counter tampering without repair', () => {
  const changes = [
    c => { c.schema = 2; }, c => { c.extra = true; }, c => { c.nextSequence++; }, c => { c.dropped = 1; },
    c => { c.startedAt--; }, c => { c.entries[0].id = 'chronicle-0'; }, c => { c.entries[1].id = c.entries[0].id; },
    c => { c.entries[1].tick = 9999; }, c => { c.entries[1].tick = 11; }, c => { c.entries[1].event = 'crew.arrived'; },
    c => { c.entries[1].details.snapshot = {}; }, c => { c.entries[2].details.from = 'site:missing'; },
    c => { c.entries[2].actors.push('crew-0'); }, c => { c.entries[6].subject = 'trade-visit-01'; },
    c => { c.counts.contact++; }, c => { delete c.counts.survey; }, c => { c.counts.death = -1; },
    c => { c.entries.extra = true; }, c => { delete c.entries[0]; }, c => { c.entries[5].details.tile = 'tile:wreck:1:1'; },
  ];
  for (const change of changes) { const s = all(); change(s.chronicle); pristine(s, () => assert.throws(() => validateChronicle(s), /Invalid chronicle/)); }
});

test('validator rejects malformed or contradictory first-visit and death references', () => {
  const changes = [
    c => { c.firstVisits = {}; }, c => { c.firstVisits['site:wreck'].id = 'chronicle-4'; },
    c => { c.firstVisits['site:wreck'].tick--; }, c => { c.firstVisits['site:wreck'].extra = true; },
    c => { c.firstVisits['site:missing'] = { id: 'chronicle-1', tick: 12 }; },
    c => { c.deaths = {}; }, c => { c.deaths['crew-2'].id = 'chronicle-5'; },
    c => { c.deaths['crew-0'] = c.deaths['crew-2']; },
  ];
  for (const change of changes) { const s = all(); change(s.chronicle); pristine(s, () => assert.throws(() => validateChronicle(s), /Invalid chronicle/)); }
  const s = all(); for (let n = 1; n <= 300; n++) { s.tick++; contact(s, n); }
  s.chronicle.firstVisits['site:wreck'].tick = s.tick;
  assert.throws(() => validateChronicle(s), /arrival reference/);
});

test('trade references match durable exchange custody and contacts cannot invent future visits', () => {
  for (const change of [s => { s.trade.history = []; }, s => { s.trade.history[0].tick--; }, s => { s.trade.history[0].actor = 'crew-1'; },
    s => { s.trade.history[0].cost.alloy++; }, s => { s.trade.history[0].output.components++; }, s => { s.trade.history[0].visit = 'trade-visit-2'; },
    s => { s.trade.history[0].offer = 'cells'; }, s => { s.trade.nextVisit = 1; }]) {
    const s = all(); change(s); pristine(s, () => assert.throws(() => validateChronicle(s), /Invalid chronicle/));
  }
  const s = world();
  pristine(s, () => assert.equal(recordChronicle(s, ...events()[7]), null));
  pristine(s, () => assert.equal(contact(s, 1001), null));
  const [event, input] = events()[2]; input.crewIds.push('crew-2');
  pristine(s, () => assert.equal(recordChronicle(s, event, input), null));
});
