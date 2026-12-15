import test from 'node:test';
import assert from 'node:assert/strict';
import { at, createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { fetchMaterials, deliverMaterials } from '../src/construction.js';
import { positionOf, horizontalNeighbors } from '../src/spatial.js';
import { passablePosition, crewPathToPosition } from '../src/navigation.js';
import { completeFreight, freightRequest, reserveFreight } from '../src/freight.js';
import { validateFreightState } from '../src/freight-persistence.js';
import { dockAt, haulSalvage, validateShuttle } from '../src/expedition.js';
import { dockImports, validateDockImports } from '../src/outposts.js';
import { validateOriginalItemHolds } from '../src/item-hold-persistence.js';
import { completeResourceRelocation } from '../src/resource-relocation.js';
import { validateResourceRelocations } from '../src/resource-relocation-persistence.js';
import { startRecording, exportRecording } from '../src/telemetry.js';
import { assayedOre, oreLots } from '../src/ore-lots.js';

// Prepared physical inventories and adjacent workers isolate custody boundaries.
const blend = ore => ({ ore, _ore: { miststone: ore / 4, starfall: ore / 2, pooled: ore / 4 } });
const act = (s, action, args) => {
  const result = executeAction(s, action, args, 'test');
  assert.equal(result.ok, true, result.message);
  return s.jobs.find(j => j.id === result.job);
};
const moves = s => exportRecording(s).trim().split('\n').map(line => JSON.parse(line).event)
  .filter(e => e?.id === 'inventory.transferred' && e.resources.ore);
function carry(s, c, job, expected) {
  const site = s.sites[job.site], source = job.sources[0];
  Object.assign(c, positionOf(source), { job: job.id });
  job.worker = c.id;
  fetchMaterials(s, c, job, site, (site, from, goals) => crewPathToPosition(s, site, from, goals));
  assert.deepEqual(c.carry, expected);
}
function stage(s, c, job) {
  const site = s.sites[job.site];
  const goal = job.kind === 'relocateResource' ? positionOf(job)
    : horizontalNeighbors(positionOf(job)).find(p => passablePosition(site, p));
  Object.assign(c, goal);
  assert.equal(deliverMaterials(s, c, site), true);
  assert.equal(c.carry, null);
}

test('fractional freight unload splits mixed cargo, stages both trips and blends with pooled dock stock', () => {
  const s = currentOutpost(), dock = dockAt(s.sites.wreck), c = s.crew.find(c => c.id === 'crew-4');
  s.shuttle.freight = blend(12);
  dock.imports = { ore: 2, keepsakes: 1, _items: [{ id: 'item-2', maker: 'crew-0', style: 'quiet', quality: 2, created: 0, withdrawalHold: true }] };
  startRecording(s);
  const job = act(s, 'freight.unload', { site: 'wreck', items: { ore: 8.5 } });
  assert.deepEqual(job.cost, { ore: 8.5 });
  assert.deepEqual(s.shuttle.freight, blend(3.5));
  assert.deepEqual(job.sources[0].items, blend(8.5));
  validateFreightState(s);
  validateShuttle(s);
  carry(s, c, job, blend(6));
  assert.deepEqual(job.sources[0].items, blend(2.5));
  stage(s, c, job);
  validateFreightState(s);
  carry(s, c, job, blend(2.5));
  stage(s, c, job);
  assert.deepEqual(job.materials, blend(8.5));
  assert.equal(completeFreight(s, c, job), true);
  assert.deepEqual(job.materials, {});
  const observation = dockImports(dock);
  assert.deepEqual(oreLots(observation), { miststone: 2.125, starfall: 4.25, pooled: 4.125 });
  assert.notEqual(observation._ore, dock.imports._ore);
  validateDockImports(s);
  validateOriginalItemHolds(s);
  const transfers = moves(s);
  assert.deepEqual(transfers.map(e => e.resources.ore), [8.5, 6, 6, 2.5, 2.5, 8.5]);
  for (const move of transfers) assert.deepEqual(move.oreComposition, blend(move.resources.ore)._ore);
});

test('local loading takes a representative share and cancellation returns unstaged cargo unchanged', () => {
  const s = createGame(), depot = at(s.sites.surface, 8, 10), c = s.crew[0];
  Object.assign(depot.stock, blend(12));
  const cancelled = act(s, 'freight.load', { items: { ore: 4 } });
  assert.deepEqual(cancelled.sources[0].items, blend(4));
  act(s, 'job.cancel', { job: cancelled.id });
  assert.deepEqual(oreLots(depot.stock), blend(12)._ore);
  const job = act(s, 'freight.load', { items: { ore: 4 } });
  carry(s, c, job, blend(4));
  stage(s, c, job);
  assert.equal(completeFreight(s, c, job), true);
  assert.deepEqual(s.shuttle.freight, blend(4));
  assert.deepEqual(oreLots(depot.stock), blend(8)._ore);
  validateShuttle(s);
});

test('salvage pickup, delivery and overflow keep the actual parcel proportions', () => {
  const s = currentOutpost(), site = s.sites.wreck, dock = dockAt(site), c = s.crew.find(c => c.id === 'crew-4');
  Object.assign(c, positionOf(dock));
  dock.drop = blend(4);
  s.shuttle.accepted = ['ore'];
  startRecording(s);
  assert.ok(haulSalvage(s, c, site));
  assert.deepEqual(c.carry, blend(4));
  // Exercise the defensive split when another shipment has filled most of the hold.
  s.mission.cargo = assayedOre('emberite', 16);
  assert.ok(haulSalvage(s, c, site));
  assert.equal(c.carry, null);
  assert.deepEqual(s.mission.cargo, { ore: 18, _ore: { miststone: 0.5, emberite: 16, starfall: 1, pooled: 0.5 } });
  assert.deepEqual(dock.drop, blend(2));
  assert.deepEqual(moves(s).map(e => [e.to.slot, e.oreComposition]), [
    ['carry', blend(4)._ore], ['mission.cargo', blend(2)._ore], ['drop', blend(2)._ore],
  ]);
});

test('relocation keeps assays across reservation, carry, staging and a held pile without aliasing', () => {
  const s = createGame(), site = s.sites.surface, depot = at(site, 8, 10), dest = at(site, 10, 11), c = s.crew[0];
  Object.assign(depot.stock, blend(12));
  dest.drop = { ore: 2 };
  const source = { ...positionOf(depot), kind: 'stock' };
  const job = act(s, 'resource.relocate', { site: site.id, source, resource: 'ore', amount: 8, ...positionOf(dest) });
  assert.deepEqual(job.cost, { ore: 8 });
  assert.deepEqual(job.sources[0].items, blend(8));
  assert.deepEqual(oreLots(depot.stock), blend(4)._ore);
  validateResourceRelocations(s);
  job.cost._ore = blend(8)._ore;
  assert.throws(() => validateResourceRelocations(s), /resource relocation/);
  delete job.cost._ore;
  carry(s, c, job, blend(6));
  validateResourceRelocations(s);
  stage(s, c, job);
  assert.deepEqual(job.materials, blend(6));
  validateResourceRelocations(s);
  carry(s, c, job, blend(2));
  stage(s, c, job);
  const assay = job.materials._ore;
  job.materials._ore = { miststone: 1 };
  assert.throws(() => validateResourceRelocations(s), /ore composition/);
  job.materials._ore = assay;
  assert.equal(completeResourceRelocation(s, c, job).ok, true);
  assert.deepEqual(dest.drop, { ore: 10, _ore: { miststone: 2, starfall: 4, pooled: 4 } });
  assert.notEqual(dest.drop._ore, assay);
  assert.deepEqual(dest.pileHolds, ['ore']);
});

test('freight requests cannot choose grade and physical validators reject corrupt or hidden assays', () => {
  const s = createGame(), dock = dockAt(s.sites.wreck);
  s.shuttle.freight = blend(4);
  let reads = 0;
  const hidden = Object.defineProperty({ ore: 3 }, '_ore', { get() { reads++; return { miststone: 3 }; } });
  for (const request of [blend(3), hidden]) {
    assert.equal(freightRequest(s, 'surface', 'unloadCargo', request).code, 'invalid_freight');
    assert.equal(reserveFreight(s, 16, 11, request), null);
  }
  assert.deepEqual(s.shuttle.freight, blend(4));
  const job = act(s, 'freight.unload', { site: 'surface' });
  assert.deepEqual(job.cost, { ore: 4 });
  validateFreightState(s);
  job.cost = blend(4);
  assert.throws(() => validateFreightState(s), /freight work order/);
  job.cost = { ore: 4 };
  for (const invalid of [{ ore: 4, _ore: { duskshale: 3 } }, hidden]) {
    job.sources[0].items = invalid;
    assert.throws(() => validateFreightState(s), /freight material source/);
    s.shuttle.freight = invalid;
    assert.throws(() => validateShuttle(s), /shuttle freight/);
    dock.imports = invalid;
    assert.throws(() => validateDockImports(s), /dock imports/);
  }
  assert.equal(reads, 0);
});
