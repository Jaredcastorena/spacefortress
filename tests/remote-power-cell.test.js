import {asLegacyPhysiologyFixture} from './helpers/legacy-physiology-fixture.js';
import test from 'node:test';
import { projectPreHydration } from './helpers/legacy-projection.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { at, deserialize, serialize, step, dischargeCell } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction, actionCatalog } from '../src/controls.js';
import { totalResources, extract, add, initializeStorage, syncResources } from '../src/inventory.js';
import { setPileHold, setDepotHold } from '../src/storage.js';
import { fetchMaterials, deliverMaterials } from '../src/construction.js';
import { crewPathToPosition, passablePosition } from '../src/navigation.js';
import { positionOf, horizontalNeighbors } from '../src/spatial.js';
import { powerDetails } from '../src/power-panels.js';
import { VERSION } from '../src/data.js';
import { remotePowerFixture } from './helpers/remote-power.js';

const hash = raw => createHash('sha256').update(raw).digest('hex');
const digest = s => hash(serialize(s));
const reload = s => assert.equal(digest(deserialize(serialize(s))), digest(s));
function order(f) {
  const r = dischargeCell(f.s, f.bank.x, f.bank.y, f.bank.z, f.site.id);
  assert.equal(r.ok, true, r.message); return r.job;
}
function rejectUnchanged(s, action) {
  const before = digest(s), r = action(); assert.equal(r.ok, false, r.message); assert.equal(digest(s), before);
}
function carry(f, j) {
  const source = j.sources.find(p => p.items.cells); assert.ok(source);
  Object.assign(f.c, positionOf(source)); f.c.job = j.id; j.worker = f.c.id;
  fetchMaterials(f.s, f.c, j, f.site, (site, from, goals) => crewPathToPosition(f.s, site, from, goals));
  assert.equal(f.c.carry?.cells, 1);
}
function stage(f, j) {
  carry(f, j);
  const endpoint = horizontalNeighbors(positionOf(j)).find(p => passablePosition(f.site, p)); assert.ok(endpoint);
  Object.assign(f.c, endpoint);
  assert.equal(deliverMaterials(f.s, f.c, f.site, (site, from, goals) => crewPathToPosition(f.s, site, from, goals)), true);
  assert.equal(j.materials.cells, 1);
}

test('remote power cell explicit player and agent orders reserve only local stock with no early energy', () => {
  const a = remotePowerFixture(), b = remotePowerFixture(), before = totalResources(a.s).cells;
  const home = hash(JSON.stringify(a.s.sites.surface)), binding = controlBindings(() => a.s), api = createAgentInterface(() => b.s);
  const r = binding.dischargeCell(a.s, a.bank.x, a.bank.y, a.bank.z, 'wreck');
  const other = api.act('power.discharge_cell', { x: b.bank.x, y: b.bank.y, z: b.bank.z, site: 'wreck' });
  assert.equal(r.ok, true, r.message); assert.equal(other.ok, true, other.message); assert.equal(digest(a.s), digest(b.s));
  assert.equal(totalResources(a.s).cells, before); assert.equal(a.bank.charge, 0); assert.equal(a.site.energy.injected, 0);
  assert.equal(hash(JSON.stringify(a.s.sites.surface)), home); reload(a.s);
  const omitted = remotePowerFixture(); rejectUnchanged(omitted.s, () => executeAction(omitted.s, 'power.discharge_cell', {}));
  const automatic = remotePowerFixture(); assert.equal(executeAction(automatic.s, 'power.discharge_cell', { site: 'wreck' }).ok, true);
  assert.equal(actionCatalog().find(a => a.id === 'power.discharge_cell').parameters.properties.site.optional, true);
});

test('remote power cell invalid site absent workforce and departing mission reject atomically', () => {
  for (const mode of ['unknown', 'absent', 'returning', 'damaged', 'duplicate']) {
    const f = remotePowerFixture(); let site = 'wreck';
    if (mode === 'unknown') site = 'absent-site';
    if (mode === 'absent') for (const c of f.s.crew.filter(c => c.site === 'wreck')) c.site = 'transit';
    if (mode === 'returning') f.s.mission.phase = 'returning';
    if (mode === 'damaged') f.bank.hp = 0;
    if (mode === 'duplicate') order(f);
    rejectUnchanged(f.s, () => dischargeCell(f.s, f.bank.x, f.bank.y, f.bank.z, site));
  }
});

test('remote power cell honors pile and depot holds without falling back to home stock', () => {
  for (const location of ['drop', 'stock']) {
    const f = remotePowerFixture();
    add(at(f.s.sites.surface, 8, 10).stock, { cells: 1 }); syncResources(f.s);
    if (location === 'drop') assert.equal(setPileHold(f.s, 'wreck', f.pile.x, f.pile.y, 'cells', true, 0).ok, true);
    else {
      f.pile.building = 'stockpile'; initializeStorage(f.pile);
      add(f.pile.stock, extract(f.pile.drop, { cells: 1 }));
      assert.equal(setDepotHold(f.s, 'wreck', f.pile.x, f.pile.y, 'cells', true, 0).ok, true);
    }
    rejectUnchanged(f.s, () => dischargeCell(f.s, f.bank.x, f.bank.y, f.bank.z, 'wreck'));
  }
});

test('remote power cell reserved carried and staged cancellation preserves the cell and local energy', () => {
  for (const phase of ['reserved', 'carried', 'staged']) {
    const f = remotePowerFixture(), before = totalResources(f.s).cells, j = order(f);
    if (phase === 'carried') carry(f, j);
    if (phase === 'staged') stage(f, j);
    reload(f.s);
    assert.equal(executeAction(f.s, 'job.cancel', { job: j.id }, 'test').ok, true);
    assert.equal(totalResources(f.s).cells, before); assert.equal(f.bank.charge, 0); assert.equal(f.site.energy.injected, 0);
    if (phase === 'carried') assert.equal(f.c.carry?.cells, 1);
    reload(f.s);
  }
});

test('remote power cell current saves preserve ownership while schema104 rejects remote orders before migration', () => {
  const f = remotePowerFixture(), j = order(f); reload(f.s);
  // Schema 104 predates planetary daylight. Start the historical case with
  // the global calendar while keeping the current checks on native planets.
  const historical = remotePowerFixture({regionSchema:2});
  order(historical);
  const old = projectPreHydration(asLegacyPhysiologyFixture(JSON.parse(serialize(historical.s)))); old.version = 104;
  assert.throws(() => deserialize(JSON.stringify(old)), /Remote power-cell installation.*older save/);
  for (const change of [j => { j.cost.cells = 2; }, j => { j.work = 1; }, j => { j.sources = []; }]) {
    const bad = JSON.parse(serialize(f.s)); change(bad.jobs.find(value => value.id === j.id));
    assert.throws(() => deserialize(JSON.stringify(bad)));
  }
  carry(f, j);
  const wrongOwner = JSON.parse(serialize(f.s)); wrongOwner.jobs.find(value => value.id === j.id).site = 'surface';
  assert.throws(() => deserialize(JSON.stringify(wrongOwner)), /Invalid carried shipment/);
});

test('remote power cell genuine104 migration keeps held stock and actual two-tick old-source continuation', () => {
  const fixture = suffix => readFileSync(new URL(`./fixtures/planet-systems-schema104.${suffix}`, import.meta.url));
  const raw = gunzipSync(fixture('json.gz')).toString(), p = JSON.parse(fixture('provenance.json'));
  assert.equal(hash(raw), p.jsonSHA256); assert.equal(hash(fixture('json.gz')), p.gzipSHA256);
  assert.equal(p.sourceFingerprint, '9db20b658d6f5dc31c4f1341e2f731385a6ba84cd1dc4cf68288e8ba01853017');
  const old = JSON.parse(raw), s = deserialize(raw); assert.equal(old.version, 104); assert.ok(VERSION >= 105);
  old.version = VERSION; assert.equal(digest(projectPreHydration(s)), digest(old));
  assert.ok(at(s.sites.surface, 8, 10).storage.withdrawalHolds.includes('cells'));
  step(s, p.continuation.ticks); const after = projectPreHydration(JSON.parse(serialize(s))); after.version = 104;
  assert.equal(hash(JSON.stringify(after)), p.continuation.jsonSHA256); reload(s);
});

test('remote power cell inspector exposes the actual bank and retains damaged-bank disabling', () => {
  const f = remotePowerFixture();
  let html = powerDetails(f.site, f.bank), button = html.match(/<button[^>]+data-action="bank-cell"[^>]*>/)?.[0];
  assert.ok(button); assert.doesNotMatch(button, /hidden|disabled/);
  for (const [key, value] of Object.entries({ site: 'wreck', x: f.bank.x, y: f.bank.y, z: f.bank.z })) assert.ok(button.includes(`data-${key}="${value}"`));
  f.bank.hp = 0; html = powerDetails(f.site, f.bank); button = html.match(/<button[^>]+data-action="bank-cell"[^>]*>/)?.[0];
  assert.match(button, /disabled/);
});
