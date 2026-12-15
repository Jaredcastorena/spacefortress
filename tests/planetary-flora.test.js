import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRegion, siteDefinition } from '../src/region.js';
import { sectorDefinition, sectorWorld } from '../src/sector-sites.js';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { initializeCultivation, completePlanting, completeWatering, updateFlora, floraStatus, validateFlora, validateCultivation } from '../src/flora.js';
import { typedFood } from '../src/food-lots.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);
const pos = tile => ({ x: tile.x, y: tile.y, z: tile.z });
function fixture(selector = def => def.template === 'outcrop', schema = 3) {
  const seed = 74219, region = makeRegion(seed, false, schema), definition = Object.values(region.sites).find(selector);
  assert.ok(definition);
  const site = { id: definition.id, kind: definition.kind, size: 5, levels: [{ z: 0, name: 'Ground' }], rooms: [], thermal: { ambient: 8 },
    tiles: Array.from({ length: 25 }, (_, i) => ({ x: i % 5, y: Math.floor(i / 5), z: 0, terrain: 'ground', building: null, hp: 100, drop: null })) };
  const s = { seed, region, rng: 917, tick: 0, nextId: 1, sites: { [site.id]: site }, crew: [], jobs: [] };
  initializeCultivation(s);
  return { s, site, tile: site.tiles[12] };
}
function native(tile, species = 'sunberry', biomass = 24) {
  tile.flora ??= {};
  return tile.flora[species] = { biomass, harvests: 0, origin: 'native', generation: 'native' };
}
function plant({ s, site, tile }) {
  const job = { id: `job-${s.nextId++}`, kind: 'plant', site: site.id, ...pos(tile), building: null, plantSpecies: 'sunberry',
    cost: { food: 1 }, foodKinds: { sunberry: 1 }, work: 10, remaining: 0, materials: typedFood('sunberry', 1), sources: [] };
  s.jobs.push(job); assert.equal(completePlanting(s, { id: 'crew-0' }, job).ok, true); s.jobs = [];
  return tile.flora.sunberry;
}
function water({ s, site, tile }) {
  const job = { id: `job-${s.nextId++}`, kind: 'waterPlant', site: site.id, ...pos(tile), building: null, plantSpecies: 'sunberry',
    plantGeneration: tile.flora.sunberry.generation, cost: { water: .5 }, work: 6, remaining: 0, materials: { water: .5 }, sources: [] };
  s.jobs.push(job); assert.equal(completeWatering(s, { id: 'crew-0' }, job).ok, true); s.jobs = [];
}

test('planetary flora grants canonical outcrop daylight across supported region catalogs without reclassifying sites', () => {
  for (const schema of [1, 2, 3]) {
    const definitions = Object.values(makeRegion(74219, false, schema).sites).filter(def => def.template === 'outcrop');
    for (const definition of definitions) {
      const { s, site, tile } = fixture(def => def.id === definition.id, schema), patch = native(tile), before = JSON.stringify(s.region);
      assert.equal(site.kind, 'wreck'); assert.equal(siteDefinition(s, site.id).template, 'outcrop');
      s.tick = 30; updateFlora(s);
      assert.equal(patch.biomass, 25); assert.equal(floraStatus(s, site, tile)[0].growthAllowed, true);
      assert.equal(site.kind, 'wreck'); assert.equal(JSON.stringify(s.region), before); assert.equal(s.rng, 917);
      validateFlora(s); validateCultivation(s);
    }
  }
});

test('planetary flora preserves home and canonical generated-sector daylight', () => {
  const home = fixture(def => def.id === 'surface'), homePatch = native(home.tile);
  home.s.tick = 30; updateFlora(home.s); assert.equal(homePatch.biomass, 25);
  const f = fixture(), planetId = f.s.region.sites[f.site.id].planetId, world = sectorWorld(f.s, planetId);
  const entry = { planetId, x: (world.landing.x + 1) % world.width, y: world.landing.y };
  const definition = sectorDefinition(f.s, entry); f.s.sectorSites = { [definition.id]: entry };
  delete f.s.sites[f.site.id]; f.site.id = definition.id; f.site.kind = definition.kind; f.s.sites[f.site.id] = f.site;
  assert.equal(f.site.kind, 'surface'); const sectorPatch = native(f.tile);
  f.s.tick = 30; updateFlora(f.s); assert.equal(sectorPatch.biomass, 25);
});

test('planetary flora retains orbital darkness and ignores outcrop claims outside the canonical definition', () => {
  for (const selector of [def => def.template === 'derelict', def => def.id === 'wreck', def => def.id === 'comet', def => def.id === 'solar']) {
    const f = fixture(selector), patch = native(f.tile); f.site.template = 'outcrop'; f.tile.template = 'outcrop';
    f.s.tick = 30; updateFlora(f.s);
    assert.equal(patch.biomass, 24); assert.match(floraStatus(f.s, f.site, f.tile)[0].growthReason, /daylight/);
  }
  const f = fixture(); delete f.s.sites[f.site.id]; f.site.id = 'outcrop-forged'; f.site.template = 'outcrop'; f.s.sites[f.site.id] = f.site;
  const patch = native(f.tile); f.s.tick = 30; updateFlora(f.s); assert.equal(patch.biomass, 24);
});

test('planetary flora retains night temperature shade and dry-bed gates with finite cultivated water', () => {
  const f = fixture(), { s, site, tile } = f, patch = plant(f), ledger = site.cultivation.sunberry;
  s.tick = 30; updateFlora(s); assert.equal(patch.biomass, 20); assert.match(floraStatus(s, site, tile)[0].growthReason, /Dry/);
  water(f); close(patch.moisture, .5);
  for (const [tick, temperature, reason] of [[240, 8, /daylight/], [60, -1, /Dormant at/], [90, 31, /Dormant at/]]) {
    s.tick = tick; site.thermal.ambient = temperature; updateFlora(s);
    assert.equal(patch.biomass, 20); close(patch.moisture, .5); assert.match(floraStatus(s, site, tile)[0].growthReason, reason);
  }
  site.thermal.ambient = 8; site.levels.push({ z: 1, name: 'Overhead' });
  site.tiles.push(...site.tiles.map(t => ({ ...pos(t), z: 1, terrain: 'void', building: null, hp: 100, drop: null })));
  const roof = site.tiles[25 + tile.y * site.size + tile.x]; roof.terrain = 'floor';
  s.tick = 120; updateFlora(s); assert.equal(patch.biomass, 20); close(patch.moisture, .5); assert.match(floraStatus(s, site, tile)[0].growthReason, /overhead/);
  roof.terrain = 'void'; s.tick = 300; updateFlora(s);
  assert.equal(patch.biomass, 23); close(patch.moisture, .5 - 3 * .01875); close(ledger.grown, 3); close(ledger.growthUsed, 3 * .01875);
  close(ledger.delivered, .5); validateCultivation(s);
});

test('planetary flora derives daylight after reconstruction without new saved policy fields', () => {
  const f = fixture(), patch = plant(f); water(f); const copy = JSON.parse(JSON.stringify(f.s));
  const keysBefore = Object.keys(f.site).sort(), kindBefore = f.site.kind;
  for (const tick of [30, 60]) for (const s of [f.s, copy]) { s.tick = tick; updateFlora(s); }
  assert.deepEqual(f.s, copy); assert.equal(patch.biomass, 26); assert.deepEqual(Object.keys(f.site).sort(), keysBefore); assert.equal(f.site.kind, kindBefore);
  validateFlora(copy); validateCultivation(copy);
  const actual = createGame(74219), text = serialize(actual); assert.equal(serialize(deserialize(text)), text);
});

test('planetary flora records actual remote stage transitions without changing growth RNG or cargo', () => {
  const s = createGame(74219), definition = Object.values(s.region.sites).find(def => def.template === 'outcrop'), site = s.sites[definition.id];
  const tile = site.tiles.find(t => t.terrain === 'ground' && !t.building && !t.deposit && !t.basin);
  assert.ok(tile); tile.flora = {}; native(tile, 'sunberry', 24); tile.temperatureOffset = 0; site.thermal.ambient = 8;
  s.tick = 30; const plain = JSON.parse(serialize(s)), rng = s.rng, drops = JSON.stringify(site.tiles.map(t => t.drop));
  startRecording(s); updateFlora(s); updateFlora(plain);
  assert.equal(serialize(s), serialize(plain)); assert.equal(s.rng, rng); assert.equal(JSON.stringify(site.tiles.map(t => t.drop)), drops);
  const events = exportRecording(s).trim().split('\n').map(JSON.parse).filter(row => row.event).map(row => row.event);
  const event = events.find(event => event.id === 'flora.stage.changed' && event.entity === `flora:${site.id}:${tile.x}:${tile.y}:sunberry`);
  assert.ok(event); assert.equal(event.reason, 'natural_growth'); assert.equal(event.previous, 'sparse'); assert.equal(event.stage, 'growing');
  assert.equal(event.target, `tile:${site.id}:${tile.x}:${tile.y}`); assert.equal(tile.flora.sunberry.biomass, 25);
});
