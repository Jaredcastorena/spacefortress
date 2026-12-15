import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { at, deserialize, serialize, step, updateRooms } from '../src/simulation.js';
import { syncResources } from '../src/inventory.js';
import { validateOriginalItemRelocations, validateItemRelocations } from '../src/item-relocation-persistence.js';
import { validateOriginalItemHolds } from '../src/item-hold-persistence.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/item-relocation-schema100.${suffix}`, import.meta.url));
const raw = gunzipSync(fixture('json.gz')).toString(), provenance = JSON.parse(fixture('provenance.json'));
const current = () => deserialize(raw), pos = t => ({ x: t.x, y: t.y, z: t.z });
const workshop = s => at(s.sites.surface, provenance.held.x, provenance.held.y, provenance.held.z);
const roundTrip = s => { const text = serialize(s), loaded = deserialize(text); assert.equal(serialize(loaded), text); return loaded; };
const reject = (s, change, pattern = /item relocation/) => { const copy = structuredClone(s); change(copy); assert.throws(() => validateOriginalItemRelocations(copy), pattern); };
function reserved(kind = 'output', resource = 'tools') {
  const s = current(), source = workshop(s), item = source.machine.output._items[0];
  delete source.machine.output._items; source.machine.output.tools = 0;
  const chosen = resource === 'tools' ? item : { id: item.id, maker: item.maker, style: 'art', quality: 2, created: item.created, withdrawalHold: true };
  const job = { id: `job-${s.nextId++}`, site: 'surface', x: 10, y: 11, z: 0, kind: 'relocateItem', building: null,
    cost: { [resource]: 1 }, sources: [{ ...pos(source), kind, items: { [resource]: 1, _items: [chosen] } }], materials: {}, work: 2,
    remaining: 2, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0, relocationItem: chosen.id };
  s.jobs.push(job); syncResources(s); return s;
}
const job = s => s.jobs.find(j => j.kind === 'relocateItem');
const requested = s => job(s).sources.at(-1).items._items[0];
function stage(s) { const j = job(s); j.materials = j.sources[0].items; j.sources[0].items = {}; }
function carry(s) {
  const j = job(s), c = s.crew.find(c => !c.carry && !c.job && c.site === j.site);
  assert.ok(c); c.intent = null; c.carry = j.sources[0].items; j.sources[0].items = {};
  c.delivery = { kind: 'job', job: j.id, target: pos(j) }; c.job = j.id; j.worker = c.id; return c;
}

test('genuine schema100 held-output endpoint migrates version-only and matches two old-source continuation ticks', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256); assert.equal(hash(raw), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, 'ce310f9a86138a8c72832a1592405e32e7ba6247a6fab0409da4f9d83341d546');
  const old = JSON.parse(raw), s = current();
  assert.equal(old.version, 100); assert.equal(old.tick, 95); assert.equal(old.crew.length, 7);
  assert.equal(workshop(old).machine.output._items[0].id, 'item-1'); assert.equal(workshop(old).machine.output._items[0].withdrawalHold, true);
  assert.ok(VERSION >= 101); old.version = VERSION; assert.equal(serialize(projectPreHydration(s)), serialize(old)); roundTrip(s);
  assert.equal(provenance.continuation.ticks, 2); step(s, 2); assert.equal(s.tick, provenance.continuation.tick);
  const continued = projectPreHydration(JSON.parse(serialize(s))); continued.version = 100;
  assert.equal(hash(JSON.stringify(continued)), provenance.continuation.jsonSHA256); roundTrip(s);
});

test('every pre101 schema rejects relocation fields, job kinds and output sources before migration', () => {
  for (let version = 40; version < 101; version++) {
    for (const s of [{ version, detached: { relocationItem: 'item-1' } }, { version, detached: { kind: 'relocateItem' } },
      { version, jobs: [{ kind: 'build', sources: [{ kind: 'output', items: {} }] }] }]) assert.throws(() => validateOriginalItemRelocations(s), /item relocation/);
  }
  const encoded = raw.replace('"version":100', '"version":100,"detached":{"relocation\\u0049tem":"item-1"}');
  assert.notEqual(encoded, raw); assert.throws(() => deserialize(encoded), /item relocation/);
  const old = JSON.parse(raw); old.jobs.push({ kind: 'relocateItem' }); assert.throws(() => deserialize(serialize(old)), /legacy job/);
});

test('strict relocation parcels round-trip for both item families, every public source kind, carry and staging', () => {
  for (const resource of ['tools', 'keepsakes']) for (const kind of ['stock', 'drop', 'imports', 'output']) {
    const s = reserved(kind, resource); validateItemRelocations(s); validateOriginalItemHolds(s); roundTrip(s);
    const carried = structuredClone(s); carry(carried); roundTrip(carried);
    const staged = structuredClone(s); stage(staged); roundTrip(staged);
  }
});

test('native interruption can retain empty sources and append a new reserved drop without changing identity', () => {
  const s = reserved(), j = job(s), parcel = j.sources[0].items; j.sources[0].items = { tools: 0 };
  j.sources.push({ x: 9, y: 10, z: 0, kind: 'drop', items: parcel });
  j.sources.push({ x: 10, y: 10, z: 0, kind: 'drop', items: {} });
  validateItemRelocations(s); roundTrip(s);
  reject(s, v => { job(v).sources[1].items._items[0].id = 'item-2'; });
  reject(s, v => { job(v).sources[0].items = structuredClone(job(v).sources[1].items); });
});

test('job metadata and physical identity are exact, never replacement resources or count-only promises', () => {
  const s = reserved();
  for (const change of [v => { job(v).relocationItem = 'item-2'; }, v => { job(v).cost = { tools: 2 }; },
    v => { job(v).cost._items = [structuredClone(requested(v))]; }, v => { job(v).cost = { keepsakes: 1 }; },
    v => { job(v).work = 3; }, v => { job(v).remaining = 3; }, v => { job(v).priority = 2; }, v => { job(v).building = 'workshop'; },
    v => { job(v).missingFood = 1; }, v => { job(v).foodSpoiled = 1; }, v => { job(v).worker = 'crew-999'; },
    v => { job(v).sources[0].items.alloy = 1; }, v => { job(v).sources[0].items.tools = 0.5; }, v => { delete job(v).sources[0].items._items; },
    v => { job(v).sources[0].items = {}; }, v => { job(v).sources = []; }, v => { job(v).sources[0].kind = 'freight'; },
    v => { job(v).sources[0].extra = true; }, v => { requested(v).extra = true; }, v => { job(v).extra = true; },
    v => { job(v).x = 999; }, v => { job(v).z = 99; }, v => { job(v).sources[0].z = 99; }]) reject(s, change);
  const c = carry(s); reject(s, v => { v.crew.find(p => p.id === c.id).carry._items[0].id = 'item-2'; });
  reject(s, v => { v.crew.find(p => p.id === c.id).delivery.target.x++; });
});

test('held output reservations retain hold restrictions when current ordinary output owners are admitted', () => {
  const s = reserved(); validateOriginalItemHolds(s);
  for (const change of [v => { v.version = 100; }, v => { job(v).kind = 'build'; }]) {
    reject(s, change); const copy = structuredClone(s); change(copy); assert.throws(() => validateOriginalItemHolds(copy), /item withdrawal hold/);
  }
  const other = structuredClone(s); job(other).kind = 'build'; delete other.jobs.at(-1).relocationItem;
  assert.doesNotThrow(() => validateOriginalItemRelocations(other));
  assert.throws(() => validateOriginalItemHolds(other), /item withdrawal hold/);
  reject(other, v => { v.version = 128; });
  const old = JSON.parse(raw); old.jobs.push({ kind: 'build', sources: [{ kind: 'output', items: {} }] });
  assert.throws(() => deserialize(serialize(old)), /output source owner/);
});

test('original relocation guard rejects misplaced, inherited, hidden and getter fields without executing accessors', () => {
  const s = reserved(); let reads = 0;
  for (const key of ['relocation_item', 'relocationItemShadow', Symbol('relocationItem')]) reject(s, v => { job(v)[key] = 'item-1'; });
  for (const descriptor of [{ enumerable: false, value: 'item-1' }, { enumerable: true, get() { reads++; return 'item-1'; } }]) reject(s, v => Object.defineProperty(job(v), 'relocationItem', descriptor));
  reject(s, v => Object.defineProperty(requested(v), 'id', { enumerable: true, get() { reads++; return 'item-1'; } }));
  reject(s, v => Object.setPrototypeOf(job(v), { relocationItem: 'item-1' }));
  reject(s, v => { delete job(v).relocationItem; Object.defineProperty(job(v), 'kind', { enumerable: false, value: 'relocateItem' }); });
  reject(s, v => Object.setPrototypeOf(job(v).sources[0].items, { extra: 1 }));
  reject(s, v => { v.detached = { relocationItem: 'item-1' }; });
  reject(s, v => { job(v).kind = 'build'; });
  reject(s, v => { delete job(v).relocationItem; });
  reject(s, v => { v.detached = { kind: 'relocateItem' }; });
  assert.equal(reads, 0);
});

test('aliases at job, parcel, source and carrier ownership layers cannot hide extra owners', () => {
  const s = reserved();
  for (const get of [v => v, v => v.jobs, job, v => job(v).cost, v => job(v).sources, v => job(v).sources[0],
    v => job(v).sources[0].items, v => job(v).sources[0].items._items, requested, v => job(v).materials]) reject(s, v => { v.alias = get(v); });
  const c = carry(s);
  for (const get of [v => v.crew, v => v.crew.find(p => p.id === c.id), v => v.crew.find(p => p.id === c.id).carry,
    v => v.crew.find(p => p.id === c.id).delivery, v => v.crew.find(p => p.id === c.id).delivery.target]) reject(s, v => { v.alias = get(v); });
});

test('dynamic blocked destinations and emptied source outputs remain structurally saveable', () => {
  const s = reserved(), j = job(s), t = at(s.sites.surface, j.x, j.y, j.z);
  t.terrain = 'rock'; updateRooms(s.sites.surface); j.blockedReason = 'Relocation destination is blocked'; validateItemRelocations(s); roundTrip(s);
  const changed = reserved(), machine = workshop(changed); machine.machine.output = {};
  validateItemRelocations(changed); roundTrip(changed);
});

test('full save guards retain global physical item uniqueness and conservation', () => {
  const s = reserved(), copy = structuredClone(s), t = at(copy.sites.surface, 8, 10);
  t.drop = structuredClone(job(copy).sources[0].items);
  assert.throws(() => deserialize(serialize(copy)), /duplicated item identity/);
  const altered = structuredClone(s); requested(altered).id = 'item-999'; job(altered).relocationItem = 'item-999';
  assert.throws(() => deserialize(serialize(altered)), /item identity/);
});
