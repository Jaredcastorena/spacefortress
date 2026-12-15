import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame, at, loadFreight, cancelJob } from '../src/simulation.js';
import { controlBindings, createAgentInterface, executeAction } from '../src/controls.js';
import { currentOutpost } from './helpers/current-outpost.js';
import { add, extract, quantity, resourceEntries, totalResources, initializeStorage, syncResources } from '../src/inventory.js';
import { freightStatus, completeFreight } from '../src/freight.js';
import { fetchMaterials, deliverMaterials, dropCarriedMaterials } from '../src/construction.js';
import { crewPathToPosition, passablePosition } from '../src/navigation.js';
import { positionOf, tileAt, tileEntityId, horizontalNeighbors } from '../src/spatial.js';
import { setDepotHold, setPileHold } from '../src/storage.js';
import { setItemHold } from '../src/item-hold-actions.js';
import { itemOwners } from '../src/item-lots.js';
import { finishToolBatch } from '../src/tools.js';
import { craftKeepsake } from '../src/possessions.js';
import { TOOL_RECIPES } from '../src/tool-data.js';
import { BUILDINGS, RECIPES } from '../src/data.js';
import { foodLots } from '../src/food-lots.js';
import { packagedWaterHeat, packagedAirHeat } from '../src/packaged-water.js';
import { onwardStatus, fundOnward } from '../src/onward-travel.js';
import { dockAt, haulSalvage } from '../src/expedition.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

// Synthetic current-hex boundaries, not paid travel or sustained settlement proof.
// Every remote quantity is extracted from finite starting stock. Production
// fixtures pay the real recipe input before creating a physical tool/keepsake.
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-7, `${label}: ${actual} != ${expected}`);
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
function fixture() {
  const s = currentOutpost(), site = s.sites.wreck, dock = dockAt(site), source = at(site, 8, 10), home = at(s.sites.surface, 8, 10).stock;
  const c = s.crew.find(member => member.id === 'crew-4'), other = s.crew.find(member => member.id === 'crew-2');
  for (const member of [c, other]) Object.assign(member, { job: null, intent: null, carry: null, delivery: null });
  return { s, site, dock, source, home, c, other };
}
function moveFinite(from, to, items) { const parcel = extract(from, items); assert.ok(parcel, `finite fixture supply: ${JSON.stringify(items)}`); add(to, parcel); return parcel; }
function remoteJob(f, items) {
  const result = executeAction(f.s, 'freight.load', { items, site: 'wreck' }, 'test'); assert.equal(result.ok, true, result.message);
  const job = f.s.jobs.find(value => value.id === result.job); assert.ok(job); return job;
}
function rejectUnchanged(s, fn) { const before = digest(s), result = fn(); assert.equal(result.ok, false, result.message); assert.equal(digest(s), before); return result; }
const route = f => (site, from, goals) => crewPathToPosition(f.s, site, from, goals);
function collect(f, job) {
  const source = job.sources.find(value => quantity(value.items)); assert.ok(source);
  Object.assign(f.c, positionOf(source)); f.c.job = job.id; job.worker = f.c.id;
  fetchMaterials(f.s, f.c, job, f.site, route(f)); assert.ok(quantity(f.c.carry));
}
function stageCarried(f, job) {
  const endpoint = horizontalNeighbors(positionOf(job)).find(point => passablePosition(f.site, point)); assert.ok(endpoint);
  Object.assign(f.c, endpoint); assert.equal(deliverMaterials(f.s, f.c, f.site, route(f)), true); assert.equal(f.c.carry, null);
}
function stageAll(f, job) {
  if (f.c.carry) stageCarried(f, job);
  for (let trips = 0; job.sources.some(source => quantity(source.items)) && trips < 8; trips++) { collect(f, job); stageCarried(f, job); }
  assert.equal(job.sources.reduce((n, source) => n + quantity(source.items), 0), 0);
}
function commit(f, job) {
  assert.equal(completeFreight(f.s, f.c, job), true);
  // This focused seam calls the same commit as simulation.finish. Remove its
  // now-empty completed owner as that dispatcher does; no tick or travel occurs.
  f.s.jobs = f.s.jobs.filter(value => value !== job); f.c.job = null; job.worker = null; syncResources(f.s);
}
function mixedFixture() {
  const f = fixture(), toolRecipe = TOOL_RECIPES.alloy_pick;
  const toolInput = extract(f.source.drop, toolRecipe.input); assert.ok(toolInput); add(f.source.drop, finishToolBatch(f.s, f.c, toolRecipe, toolInput));
  moveFinite(f.home, f.source.drop, { alloy: RECIPES.artisan.input.alloy });
  assert.ok(extract(f.source.drop, RECIPES.artisan.input)); add(f.source.drop, craftKeepsake(f.s, f.c));
  moveFinite(f.home, f.source.drop, { food: 2, water: 2, air: 2 });
  f.source.drop._food = [{ amount: 2, age: 70 }];
  f.source.drop._waterHeat = packagedWaterHeat(f.source.drop) * .8; f.source.drop._airHeat = packagedAirHeat(f.source.drop) * .9;
  f.items = { food: 2, water: 2, air: 2, tools: 1, keepsakes: 1 }; syncResources(f.s); return f;
}
function custody(s) {
  const owners = itemOwners(s), items = owners.flatMap(owner => owner.inventory._items || []).sort((a, b) => a.id.localeCompare(b.id));
  assert.equal(new Set(owners.map(owner => owner.inventory)).size, owners.length); assert.equal(new Set(items.map(item => item.id)).size, items.length);
  return { totals: totalResources(s), items: digest(items), agedFood: owners.reduce((n, owner) => n + foodLots(owner.inventory).filter(lot => lot.age === 70).reduce((m, lot) => m + lot.amount, 0), 0), waterHeat: owners.reduce((n, owner) => n + packagedWaterHeat(owner.inventory), 0), airHeat: owners.reduce((n, owner) => n + packagedAirHeat(owner.inventory), 0) };
}
function sameCustody(s, expected) {
  const actual = custody(s); assert.deepEqual(actual.totals, expected.totals); assert.equal(actual.items, expected.items); close(actual.agedFood, expected.agedFood, 'food lots'); close(actual.waterHeat, expected.waterHeat, 'water heat'); close(actual.airHeat, expected.airHeat, 'air heat');
}

test('remote freight explicit player and agent loading share custody while omitted site stays home', () => {
  const player = fixture(), agent = fixture(), initial = totalResources(player.s), home = digest(player.home);
  const binding = controlBindings(() => player.s), api = createAgentInterface(() => agent.s);
  const result = binding.loadFreight(player.s, { alloy: 1.5 }, 'wreck'), other = api.act('freight.load', { items: { alloy: 1.5 }, site: 'wreck' });
  assert.equal(result.ok, true, result.message); assert.equal(other.ok, true, other.message); assert.equal(result.job, other.job); assert.equal(digest(player.s), digest(agent.s));
  assert.deepEqual(totalResources(player.s), initial); assert.equal(digest(player.home), home); assert.equal(player.s.jobs.find(job => job.id === result.job).site, 'wreck');
  const defaultHome = createGame(10401), explicitHome = createGame(10401);
  assert.equal(loadFreight(defaultHome, { alloy: 1 }).ok, true); assert.equal(loadFreight(explicitHome, { alloy: 1 }, 'surface').ok, true); assert.equal(digest(defaultHome), digest(explicitHome));
  const away = fixture(); rejectUnchanged(away.s, () => executeAction(away.s, 'freight.load', { items: { alloy: 1 } }));
});

test('remote freight rejects wrong berth phase damaged terminal and pending work atomically', () => {
  for (const mode of ['home', 'elsewhere', 'transit', 'boarding', 'missing', 'damaged', 'departure', 'unattended', 'pending']) {
    const f = fixture(); let site = 'wreck';
    if (mode === 'home') site = 'surface'; if (mode === 'elsewhere') site = 'solar';
    if (mode === 'transit') f.s.mission.phase = 'outbound'; if (mode === 'boarding') f.s.mission.phase = 'boarding';
    if (mode === 'missing') f.dock.building = null; if (mode === 'damaged') f.dock.hp = 0;
    if (mode === 'departure') f.s.departure = { status: 'loading' };
    if (mode === 'unattended') for (const member of [f.c, f.other]) member.site = 'surface';
    if (mode === 'pending') remoteJob(f, { alloy: 1 });
    rejectUnchanged(f.s, () => executeAction(f.s, 'freight.load', { items: { alloy: .5 }, site }));
  }
});

test('remote freight honors local pile depot item holds and selective food claims', () => {
  for (const mode of ['pile', 'depot', 'item', 'food_claim']) {
    const f = mode === 'item' ? mixedFixture() : fixture(); let items = { alloy: 1 };
    if (mode === 'pile') setPileHold(f.s, 'wreck', f.source.x, f.source.y, 'alloy', true);
    if (mode === 'depot') { const parcel = f.source.drop; f.source.drop = null; f.source.building = 'stockpile'; initializeStorage(f.source); add(f.source.stock, parcel); setDepotHold(f.s, 'wreck', f.source.x, f.source.y, 'alloy', true); }
    if (mode === 'item') { const item = f.source.drop._items.find(value => value.kind); assert.equal(setItemHold(f.s, item.id, true).ok, true); items = { tools: 1 }; }
    if (mode === 'food_claim') { moveFinite(f.home, f.source.drop, { food: 2 }); f.other.intent = { type: 'haul', source: 'drop', target: positionOf(f.source), items: { food: 2 }, foodKinds: { ration: 2 }, destination: { kind: 'input', target: positionOf(f.dock) } }; items = { food: 1 }; }
    rejectUnchanged(f.s, () => executeAction(f.s, 'freight.load', { items, site: 'wreck' }));
  }
});

test('remote freight capacity counts onboard salvage claims and physical reservations once', () => {
  const f = fixture(); moveFinite(f.home, f.dock.imports, { alloy: 11 }); moveFinite(f.home, f.s.shuttle.freight, { water: 2 }); moveFinite(f.home, f.s.mission.cargo, { food: 2 });
  f.other.intent = { type: 'salvage', target: positionOf(f.source), items: { components: 3, alloy: 1 } };
  assert.equal(freightStatus(f.s, 'wreck').free, 10);
  rejectUnchanged(f.s, () => executeAction(f.s, 'freight.load', { items: { alloy: 11 }, site: 'wreck' }));
  const before = totalResources(f.s), job = remoteJob(f, { alloy: 10 }), status = freightStatus(f.s, 'wreck');
  assert.equal(status.reserved, 10); assert.equal(status.claimed, 4); assert.equal(status.free, 0); assert.deepEqual(totalResources(f.s), before);
  // A competitor cannot reserve additional loose salvage after the hold fills.
  f.c.intent = null; Object.assign(f.c, positionOf(f.source)); haulSalvage(f.s, f.c, f.site, route(f));
  assert.equal(f.c.carry, null); assert.equal(f.c.intent, null);
  stageAll(f, job); moveFinite(f.home, f.s.mission.cargo, { food: 1 }); const blocked = digest(f.s);
  assert.equal(completeFreight(f.s, f.c, job), false); assert.equal(digest(f.s), blocked);
  moveFinite(f.s.mission.cargo, f.home, { food: 1 }); commit(f, job); assert.equal(f.s.shuttle.freight.alloy, 10); assert.equal(f.s.mission.cargo.food, 2); assert.equal(freightStatus(f.s, 'wreck').free, 0);
});

test('remote freight cancellation preserves finite mixed parcels at reserved carried and staged owners', () => {
  for (const phase of ['reserved', 'carried', 'staged', 'interrupted']) {
    const f = mixedFixture(), before = custody(f.s), job = remoteJob(f, f.items);
    if (phase === 'carried' || phase === 'interrupted') collect(f, job); if (phase === 'staged') stageAll(f, job);
    if (phase === 'interrupted') { Object.assign(f.c, positionOf(f.dock)); dropCarriedMaterials(f.s, f.c); assert.deepEqual(positionOf(job.sources.at(-1)), positionOf(f.dock)); }
    const carry = f.c.carry && digest(f.c.carry); cancelJob(f.s, job.id); sameCustody(f.s, before);
    if (carry) { assert.equal(digest(f.c.carry), carry); assert.equal(f.c.delivery, null); }
    assert.equal(quantity(f.s.shuttle.freight), 0); assert.equal(f.s.jobs.some(value => value.id === job.id), false);
  }
});

test('remote freight multi-load commit preserves original food items and packaged heat', () => {
  const f = mixedFixture(), before = custody(f.s), job = remoteJob(f, f.items); startRecording(f.s);
  collect(f, job); assert.ok(quantity(f.c.carry) < quantity(f.items)); stageAll(f, job); sameCustody(f.s, before); commit(f, job); sameCustody(f.s, before);
  assert.deepEqual(Object.fromEntries(resourceEntries(f.s.shuttle.freight)), f.items); assert.equal(f.s.mission.cargo.food || 0, 0);
  assert.equal(foodLots(f.s.shuttle.freight)[0].age, 70); const loaded = events(f.s).find(event => event.id === 'freight.loaded');
  assert.equal(loaded.site, 'site:wreck'); assert.equal(loaded.to.slot, 'shuttle.freight'); assert.equal(loaded.actor, f.c.id);
});

test('remote freight ordered event retains installed upper source floor and ground terminal', () => {
  const f = fixture(), lower = positionOf(f.source); moveFinite(f.source.drop, f.home, { components: 3 }); assert.ok(extract(f.home, BUILDINGS.stairwell.cost));
  f.site.levels.push({ z: 1, name: 'Synthetic upper' });
  for (let y = 0; y < f.site.size; y++) for (let x = 0; x < f.site.size; x++) f.site.tiles.push({ x, y, z: 1, terrain: 'void', building: null, hp: 100, drop: null, variant: 0, powered: false, cable: null, circuit: null, powerStatus: null, wetShort: false, liquid: 0, liquidHeat: 0, pipe: null, waterPipe: null });
  const upper = { ...lower, z: 1 }, link = { id: `vertical-${f.s.nextId++}`, kind: 'stairwell', lower, upper, hp: 100, mode: 'open', openUntil: 0 }; f.site.verticalLinks.push(link);
  for (const point of [lower, upper]) Object.assign(tileAt(f.site, point), { terrain: 'floor', building: null, verticalLink: link.id });
  const top = tileAt(f.site, upper); top.drop = {}; moveFinite(f.source.drop, top.drop, { alloy: 2 }); startRecording(f.s);
  const job = remoteJob(f, { alloy: 2 }); assert.equal(job.z, 0); assert.equal(job.sources.length, 1); assert.equal(job.sources[0].z, 1);
  const event = events(f.s).find(value => value.id === 'freight.ordered'); assert.equal(event.transfers[0].from.entity, tileEntityId('wreck', upper.x, upper.y, 1)); assert.equal(event.target, tileEntityId('wreck', f.dock.x, f.dock.y, 0));
});

test('remote freight blocks onward departure until finite exported supplies can fund the next leg', () => {
  const f = fixture(), to = Object.keys(f.s.sites).find(id => id.startsWith('outcrop-')); assert.ok(to);
  for (const member of [f.c, f.other]) Object.assign(member, positionOf(f.dock));
  const lacking = onwardStatus(f.s, to); assert.equal(lacking.code, 'missing_supplies', lacking.message); assert.ok(quantity(lacking.missing));
  moveFinite(f.home, f.source.drop, lacking.missing); const job = remoteJob(f, lacking.missing);
  assert.equal(onwardStatus(f.s, to).code, 'freight_pending'); rejectUnchanged(f.s, () => fundOnward(f.s, to));
  stageAll(f, job); commit(f, job); for (const member of [f.c, f.other]) Object.assign(member, positionOf(f.dock));
  const ready = onwardStatus(f.s, to); assert.equal(ready.ok, true, ready.message); const before = totalResources(f.s), salvage = digest(f.s.mission.cargo), paid = fundOnward(f.s, to);
  assert.equal(paid.ok, true, paid.message); close(totalResources(f.s).fuel, before.fuel - paid.cost.fuel, 'finite route fuel'); close(totalResources(f.s).food, before.food - paid.cost.food, 'finite travel food'); assert.equal(digest(f.s.mission.cargo), salvage); assert.ok(f.s.shuttle.supplies.fuel >= paid.returnFuel);
});
