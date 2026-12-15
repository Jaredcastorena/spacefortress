import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { deserialize, serialize, step, loadFreight } from '../src/simulation.js';
import { currentOutpost } from './helpers/current-outpost.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = suffix => readFileSync(new URL(`./fixtures/remote-freight-schema103.${suffix}`, import.meta.url));
const raw = gunzipSync(fixture('json.gz')).toString();
const provenance = JSON.parse(fixture('provenance.json'));
const roundTrip = s => {
  const bytes = serialize(s), loaded = deserialize(bytes);
  assert.equal(serialize(loaded), bytes);
  return loaded;
};
function remoteOrder() {
  const s = currentOutpost('working-pile');
  const r = loadFreight(s, { alloy: 1 }, 'wreck');
  assert.equal(r.ok, true, r.message);
  return s;
}

test('remote freight preserves a genuine103 carried shipment and its actual old-source continuation', () => {
  assert.equal(hash(fixture('json.gz')), provenance.gzipSHA256);
  assert.equal(hash(raw), provenance.jsonSHA256);
  assert.equal(provenance.sourceFingerprint, '2f4e5d039abfdc37b6fac97ba846003affe3e0305e190d1d2e536a362d1a8c80');
  const original = JSON.parse(raw), s = deserialize(raw);
  assert.equal(original.version, 103);
  assert.ok(VERSION >= 104);
  assert.equal(s.tick, 5);
  assert.ok(s.crew.some(c => c.delivery?.kind === 'job' && c.carry?.water === 3 && c.carry?.air === 3));
  original.version = VERSION;
  assert.equal(serialize(projectPreHydration(s)), serialize(original));
  roundTrip(s);
  step(s, provenance.continuation.ticks);
  assert.equal(s.tick, provenance.continuation.tick);
  const continued = projectPreHydration(JSON.parse(serialize(s)));
  continued.version = 103;
  assert.equal(hash(JSON.stringify(continued)), provenance.continuation.jsonSHA256);
  roundTrip(s);
});

test('current remote freight round-trips the real local reservation without a second owner', () => {
  const s = remoteOrder(), job = s.jobs.find(j => j.kind === 'loadCargo');
  assert.equal(job.site, 'wreck');
  assert.equal(job.sources.reduce((n, source) => n + (source.items.alloy || 0), 0), 1);
  assert.equal(s.shuttle.freight.alloy || 0, 0);
  roundTrip(s);
});

test('schema103 cannot introduce a remote load order before migration', () => {
  // Change only the load-order site in a genuine older save, retaining its
  // original fields instead of projecting a newly generated planetary world.
  const s = JSON.parse(raw), job = s.jobs.find(j => j.kind === 'loadCargo');
  assert.equal(s.version, 103); assert.equal(job.site, 'surface');
  job.site = 'wreck';
  const before = serialize(s);
  assert.throws(() => deserialize(before), /remote freight|remote load|older save/i);
  assert.equal(serialize(s), before);
});

test('remote freight save rejects a different berth, a departing ship and a destroyed dock', () => {
  for (const mutate of [
    s => { s.jobs.find(j => j.kind === 'loadCargo').site = 'comet'; },
    s => { s.mission.phase = 'returning'; },
    s => { s.sites.wreck.tiles.find(t => t.building === 'dock').hp = 0; },
  ]) {
    const s = remoteOrder(); mutate(s);
    assert.throws(() => deserialize(serialize(s)));
  }
});
