import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { createGame, deserialize, serialize, step } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { CHRONICLE_LIMIT, chronicleStatus, recordChronicle } from '../src/chronicle.js';
import { TRADE } from '../src/trade.js';

const fixture = suffix => readFileSync(new URL(`./fixtures/chronicle-schema87.${suffix}`, import.meta.url));
const raw = gunzipSync(fixture('json.gz')).toString();
const provenance = JSON.parse(fixture('provenance.json'));
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => assert.equal(hash(serialize(a)), hash(serialize(b)), 'all state survives save and reload exactly');
const roundTrip = s => { const restored = deserialize(serialize(s)); same(restored, s); return restored; };
const reject = (base, mutate) => {
  const altered = structuredClone(base); mutate(altered);
  const bytes = JSON.stringify(altered);
  assert.throws(() => deserialize(bytes), /chronicle/i);
  assert.equal(JSON.stringify(altered), bytes, 'rejection does not repair or mutate the supplied state');
};
const contact = () => {
  const s = createGame(74219, { regionSchema: 2 });
  assert.equal(Object.hasOwn(s, 'chronicle'), false);
  const result = executeAction(s, 'trade.contact');
  assert.equal(result.ok, true, result.message);
  return s;
};

test('genuine schema87 loads without invented contact history and preserves its original physical continuation', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256);
  assert.equal(hash(raw), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'c5f1793ef9e127d87be89cf948a9e9e5ea530f7021207a40d0228312885190b0');
  const old = JSON.parse(raw), s = deserialize(raw);
  assert.equal(old.version, 87); assert.equal(old.tick, 1); assert.ok(old.trade.visitor);
  assert.equal(Object.hasOwn(old, 'chronicle'), false);
  assert.equal(s.version, VERSION); assert.equal(Object.hasOwn(s, 'chronicle'), false);
  assert.equal(chronicleStatus(s).total, 0); assert.equal(chronicleStatus(s).startedAt, null);
  old.version = VERSION; same(projectPreHydration(s), old); roundTrip(s);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick);
  assert.equal(Object.hasOwn(s, 'chronicle'), false, 'an earlier contact and merchant arrival do not manufacture a milestone');
  const normalized = projectPreHydration(JSON.parse(serialize(s))); normalized.version = 87;
  assert.equal(hash(JSON.stringify(normalized)), provenance.continuation.jsonSHA256);
  roundTrip(s);
});

test('native unrecorded contact persists as a detached chronicle through repeated reloads', () => {
  const s = contact(), view = chronicleStatus(s), entry = view.entries[0];
  assert.equal(view.total, 1); assert.equal(view.counts.contact, 1); assert.equal(entry.subject, s.trade.visitor.id);
  assert.equal(entry.event, 'trade.contacted'); assert.equal(entry.site, 'site:surface'); assert.deepEqual(entry.actors, []);
  assert.deepEqual(entry.details, { faction: `faction:${TRADE.faction.id}` });
  const copy = roundTrip(roundTrip(s));
  assert.deepEqual(chronicleStatus(copy), view);
  copy.chronicle.entries[0].details.faction = 'faction:changed';
  assert.deepEqual(chronicleStatus(s), view);
});

test('legacy schemas and orphan owners cannot smuggle durable chronicle state through migration', () => {
  const current = contact(), old = JSON.parse(raw);
  reject(old, s => { s.chronicle = structuredClone(current.chronicle); });
  reject(old, s => { s.chronicle = null; });
  for (const owner of ['site', 'crew', 'shuttle', 'tile']) reject(current, s => {
    const target = { site: s.sites.surface, crew: s.crew[0], shuttle: s.shuttle, tile: s.sites.surface.tiles[0] }[owner];
    target.chronicle = structuredClone(s.chronicle);
  });
  reject(current, s => { s.chronicleHistory = []; });
  reject(current, s => { s.crew[0].chronicleId = 'chronicle-1'; });
  roundTrip(current);
});

test('save admission rejects malformed chronicle roots, counters, retention and sequence metadata', () => {
  const s = contact();
  for (const invalid of [null, false, [], {}, { ...s.chronicle, schema: 2 }, { ...s.chronicle, extra: true }]) reject(s, copy => { copy.chronicle = invalid; });
  for (const mutate of [
    ledger => { ledger.startedAt = -1; },
    ledger => { ledger.startedAt = 1; },
    ledger => { ledger.nextSequence = 0; },
    ledger => { ledger.nextSequence += 1; },
    ledger => { ledger.dropped = 1; },
    ledger => { ledger.counts.contact = 0; },
    ledger => { ledger.counts.contact = 2; },
    ledger => { ledger.counts.unknown = 0; },
    ledger => { delete ledger.counts.death; },
    ledger => { ledger.entries = []; },
    ledger => { ledger.entries.push(structuredClone(ledger.entries[0])); },
    ledger => { ledger.entries[0].id = 'chronicle-2'; },
    ledger => { ledger.entries[0].tick = 1; },
    ledger => { ledger.firstVisits = { 'site:wreck': { id: 'chronicle-1', tick: 0 } }; },
    ledger => { ledger.deaths = { 'crew-unknown': { id: 'chronicle-1', tick: 0 } }; },
  ]) reject(s, copy => mutate(copy.chronicle));
});

test('save admission rejects forged event identities, references and arbitrary stored payloads', () => {
  const s = contact();
  for (const mutate of [
    entry => { entry.kind = 'unknown'; },
    entry => { entry.event = 'trade.exchanged'; },
    entry => { entry.subject = 'trade-visit-unknown'; },
    entry => { entry.subject = 'trade-visit-2'; },
    entry => { entry.site = 'surface'; },
    entry => { entry.site = 'site:unknown'; },
    entry => { entry.actors = ['crew-unknown']; },
    entry => { entry.actors = ['crew-0', 'crew-0']; },
    entry => { entry.details.faction = 'faction:unknown'; },
    entry => { entry.details.snapshot = { resources: s.resources }; },
    entry => { entry.snapshot = { crew: s.crew }; },
    entry => { delete entry.details; },
    entry => { delete entry.subject; },
  ]) reject(s, copy => mutate(copy.chronicle.entries[0]));
});

test('pruned chronicle counters and first visits survive reload with stable continuing IDs', () => {
  const s = createGame(74219, { regionSchema: 2 });
  // Synthetic repeated arrival notifications test only the bounded save format;
  // the supplied journey in trade-integration proves ordinary gameplay capture.
  const event = { entity: 'colony', site: 'site:wreck', from: 'site:surface', to: 'site:wreck', route: 'route-wreck', crewIds: ['crew-0'] };
  for (let i = 0; i < CHRONICLE_LIMIT + 9; i++) assert.ok(recordChronicle(s, 'expedition.arrived', event));
  const status = chronicleStatus(s, { limit: CHRONICLE_LIMIT });
  assert.equal(status.total, CHRONICLE_LIMIT + 9); assert.equal(status.retained, CHRONICLE_LIMIT); assert.equal(status.dropped, 9);
  assert.equal(status.counts.arrival, CHRONICLE_LIMIT + 9);
  assert.deepEqual(status.firstVisits, { 'site:wreck': { id: 'chronicle-1', tick: 0 } });
  const copy = roundTrip(s); assert.deepEqual(chronicleStatus(copy, { limit: CHRONICLE_LIMIT }), status);
  const entry = recordChronicle(copy, 'expedition.arrived', event);
  assert.equal(entry.id, `chronicle-${CHRONICLE_LIMIT + 10}`);
  assert.equal(chronicleStatus(copy).dropped, 10); roundTrip(copy);
  reject(copy, value => { value.chronicle.firstVisits['site:wreck'].id = `chronicle-${CHRONICLE_LIMIT + 11}`; });
  reject(copy, value => { value.chronicle.entries[0].id = 'chronicle-1'; });
  reject(copy, value => { value.chronicle.counts.arrival -= 1; });
  reject(copy, value => { value.chronicle.entries[0].actors = ['crew-0', 'crew-1', 'crew-2']; });
});
