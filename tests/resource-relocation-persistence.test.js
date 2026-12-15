import test from 'node:test';
import assert from 'node:assert/strict';
import { RESOURCES } from '../src/data.js';
import { validateResourceRelocations, normalizePileHolds } from '../src/resource-relocation-persistence.js';
import { validateOriginalItemRelocations } from '../src/item-relocation-persistence.js';
import { packagedWater, packagedIce, packagedAir } from '../src/packaged-water.js';
import { typedFood } from '../src/food-lots.js';

const pos = (x, y, z = 0) => ({ x, y, z });
function base(resource = 'ore', inventory = { ore: 2.5 }) {
  const site = { id: 'surface', size: 3, levels: [{ z: 0, name: 'Surface' }], tiles: Array.from({ length: 9 }, (_, i) => ({ ...pos(i % 3, Math.floor(i / 3)), terrain: 'ground', drop: null })) };
  const job = { id: 'job-1', site: site.id, ...pos(2, 2), kind: 'relocateResource', relocationResource: resource, building: null,
    cost: { [resource]: inventory[resource] }, sources: [{ ...pos(0, 0), kind: 'stock', items: inventory }], materials: {},
    work: 2, remaining: 2, worker: null, priority: 3, blockedReason: null, missingFood: 0, foodSpoiled: 0 };
  return { version: 103, nextId: 2, sites: { surface: site }, jobs: [job], crew: [{ id: 'crew-0', site: site.id, ...pos(0, 0), carry: null, delivery: null, job: null }] };
}
const job = s => s.jobs[0], tile = s => s.sites.surface.tiles[0];
const reject = (s, change) => { const copy = structuredClone(s); change(copy); assert.throws(() => validateResourceRelocations(copy), /resource relocation/); };
function carry(s) {
  const j = job(s), c = s.crew[0]; c.carry = j.sources[0].items; j.sources[0].items = {};
  c.delivery = { kind: 'job', job: j.id, target: pos(j.x, j.y, j.z) }; c.job = j.id; j.worker = c.id;
  return c;
}

test('resource persistence admits every fungible resource and strict thermal or food parcels', () => {
  for (const resource of RESOURCES.filter(r => !['tools', 'keepsakes'].includes(r))) {
    const s = base(resource, { [resource]: 2.5 }); validateResourceRelocations(s);
    for (const kind of ['stock', 'drop', 'imports', 'output']) { job(s).sources[0].kind = kind; validateResourceRelocations(s); validateOriginalItemRelocations(s); }
    carry(s); validateResourceRelocations(s);
  }
  for (const [resource, inventory] of [['water', packagedWater(2, 500)], ['ice', packagedIce(2, 10)], ['air', packagedAir(2, 200)], ['food', typedFood('fungalcap', 2, 5)]]) validateResourceRelocations(base(resource, inventory));
});

test('resource persistence preserves split custody, blocked tiles and permanent partial food loss', () => {
  const s = base('food', typedFood('fungalcap', 3, 5)), j = job(s);
  j.materials = typedFood('fungalcap', 1, 5); j.sources[0].items = {};
  j.sources.push({ ...pos(1, 0), kind: 'drop', items: typedFood('fungalcap', 1, 5) });
  j.missingFood = j.foodSpoiled = 1; j.blockedReason = 'Destination blocked'; s.sites.surface.tiles[8].terrain = 'rock';
  validateResourceRelocations(s);
  for (const change of [v => { job(v).foodSpoiled = 0; }, v => { job(v).cost.food = 2; }, v => { job(v).missingFood = job(v).foodSpoiled = 3; job(v).materials = {}; job(v).sources[1].items = {}; }]) reject(s, change);
});

test('resource persistence rejects wrong quantities, fields, metadata, loss and tiny-count laundering', () => {
  const s = base();
  for (const change of [v => { job(v).relocationResource = 'tools'; }, v => { job(v).cost = { ore: 2.5, food: 1 }; }, v => { job(v).sources[0].items.alloy = 1; },
    v => { job(v).cost.ore = 0; }, v => { job(v).cost.ore = Infinity; }, v => { job(v).sources[0].items.ore = NaN; }, v => { job(v).sources[0].items.ore = 2; },
    v => { job(v).sources[0].items._waterHeat = 1; }, v => { job(v).sources[0].items._food = []; }, v => { job(v).cost._items = []; },
    v => { job(v).sources[0].kind = 'freight'; }, v => { job(v).sources = []; }, v => { job(v).extra = true; }, v => { job(v).work = 3; },
    v => { job(v).remaining = 3; }, v => { job(v).priority = 2; }, v => { job(v).building = 'workshop'; }, v => { job(v).missingFood = job(v).foodSpoiled = 1; }]) reject(s, change);
  reject(base('ore', { ore: 1e-12 }), v => { job(v).sources[0].items.ore = 2e-12; });
  reject(base('water', packagedWater(2, 500)), v => { job(v).sources[0].items._waterHeat = -1; });
  reject(base('ice', packagedIce(2, 10)), v => { job(v).sources[0].items._iceHeat = 9999; });
  reject(base('food', typedFood('fungalcap', 2, 5)), v => { job(v).sources[0].items._food[0].amount = 3; });
});

test('resource persistence rejects stale carrier references and uninstalled or shifted coordinates', () => {
  const s = base(); carry(s);
  for (const change of [v => { v.crew[0].delivery.target.z = 1; }, v => { v.crew[0].site = 'other'; }, v => { v.crew[0].carry = {}; },
    v => { v.crew[0].delivery.kind = 'stock'; }, v => { job(v).worker = 'crew-5'; }, v => { v.crew[0].job = null; },
    v => { job(v).z = 1; }, v => { job(v).sources[0].z = 1; }, v => { tile(v).x = 1; }, v => { v.sites.surface.tiles.reverse(); }]) reject(s, change);
});

test('resource persistence accepts declared upper-floor ownership independently of ground cells', () => {
  const s = base(), site = s.sites.surface;
  site.levels.push({ z: 1, name: 'Upper' });
  site.tiles.push(...site.tiles.map(t => ({ ...t, z: 1 })));
  job(s).z = 1; job(s).sources[0].z = 1; s.crew[0].z = 1;
  site.tiles[9].pileHolds = ['ore']; carry(s); validateResourceRelocations(s);
  assert.equal(Object.hasOwn(tile(s), 'pileHolds'), false);
  reject(s, v => { v.sites.surface.tiles[9].z = 0; });
});

test('resource persistence rejects all pre103 feature smuggling and nonresource output-source owners', () => {
  for (let version = 40; version < 103; version++) {
    for (const extra of [{ relocationResource: 'ore' }, { kind: 'relocateResource' }, { pileHolds: ['ore'] }]) assert.throws(() => validateResourceRelocations({ version, detached: extra }), /resource relocation/);
    const s = base(); s.version = version; job(s).sources[0].kind = 'output';
    assert.throws(() => validateOriginalItemRelocations(s), /output source owner/);
  }
  const s = base(); job(s).sources[0].kind = 'output'; validateOriginalItemRelocations(s);
  job(s).kind = 'build'; assert.throws(() => validateOriginalItemRelocations(s), /output source owner/);
});

test('resource persistence rejects aliases at every owner, parcel, policy and food metadata layer', () => {
  const s = base('food', typedFood('fungalcap', 2, 5)); tile(s).pileHolds = ['food'];
  for (const get of [v => v, v => v.sites, v => v.sites.surface, v => v.sites.surface.tiles, tile, v => tile(v).pileHolds,
    v => v.jobs, job, v => job(v).cost, v => job(v).sources, v => job(v).sources[0], v => job(v).materials,
    v => job(v).sources[0].items, v => job(v).sources[0].items._food, v => job(v).sources[0].items._food[0]]) reject(s, v => { v.alias = get(v); });
  carry(s);
  for (const get of [v => v.crew, v => v.crew[0], v => v.crew[0].delivery, v => v.crew[0].delivery.target, v => v.crew[0].carry]) reject(s, v => { v.alias = get(v); });
});

test('resource persistence rejects getters, symbols, hidden and inherited shadows without executing accessors', () => {
  const s = base(); let reads = 0;
  for (const key of ['relocation_resource', 'resourceRelocation', 'relocationResourceBackup', Symbol('relocationResource')]) reject(s, v => { job(v)[key] = 'ore'; });
  for (const key of ['pile_holds', 'PileHolds', 'pileHoldsBackup', Symbol('pileHolds')]) reject(s, v => { tile(v)[key] = ['ore']; });
  for (const descriptor of [{ enumerable: false, value: 'ore' }, { enumerable: true, get() { reads++; return 'ore'; } }]) reject(s, v => Object.defineProperty(job(v), 'relocationResource', descriptor));
  reject(s, v => Object.defineProperty(job(v).sources[0].items, 'ore', { enumerable: true, get() { reads++; return 2.5; } }));
  reject(s, v => Object.setPrototypeOf(job(v), { relocationResource: 'ore' }));
  reject(s, v => { delete job(v).relocationResource; Object.defineProperty(job(v), 'kind', { enumerable: false, value: 'relocateResource' }); });
  reject(s, v => { v.detached = { relocationResource: 'ore' }; });
  reject(s, v => { tile(v).stock = { pileHolds: ['ore'] }; });
  const food = base('food', typedFood('fungalcap', 2, 5));
  reject(food, v => Object.defineProperty(job(v).sources[0].items._food[0], 'kind', { enumerable: true, get() { reads++; return 'fungalcap'; } }));
  reject(food, v => { job(v).sources[0].items._food[0].kind = { toString() { reads++; return 'fungalcap'; } }; });
  assert.equal(reads, 0);
});

test('resource persistence canonicalizes optional pile policies only after strict ownership validation', () => {
  const s = base(); s.jobs = []; tile(s).pileHolds = ['tools', 'water', 'food'];
  const before = JSON.stringify(s); validateResourceRelocations(s); assert.equal(JSON.stringify(s), before);
  normalizePileHolds(s); assert.deepEqual(tile(s).pileHolds, ['food', 'water', 'tools']);
  tile(s).pileHolds = []; validateResourceRelocations(s); normalizePileHolds(s); assert.equal(Object.hasOwn(tile(s), 'pileHolds'), false);
  for (const rule of [null, {}, ['ore', 'ore'], ['unknown'], [1]]) reject(s, v => { tile(v).pileHolds = rule; });
  reject(s, v => { tile(v).pileHolds = ['ore']; v.sites.surface.tiles[1].pileHolds = tile(v).pileHolds; });
  reject(s, v => { tile(v).pileHolds = ['ore']; v.sites.surface.id = 'elsewhere'; });
  reject(s, v => { tile(v).pileHolds = ['ore']; tile(v).z = 1; });
});
