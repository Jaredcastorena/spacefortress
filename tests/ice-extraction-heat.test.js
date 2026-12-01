import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, deserialize, serialize } from '../src/simulation.js';
import { extractTile, extractionStatus } from '../src/extraction.js';
import { spill } from '../src/inventory.js';
import { packagedIceHeat, packagedIceStatus } from '../src/packaged-water.js';
import { ICE_HEAT_CAPACITY, MELTING_KELVIN } from '../src/water-thermal.js';
import { physicalInventoryText } from '../src/industry-panels.js';
import { depositDetails } from '../src/water-panels.js';
import { observe, tileEntityId } from '../src/telemetry.js';

test('a cold comet extraction keeps its local temperature in the observed and saved drop', () => {
  const state = createGame(74286);
  const site = state.sites.comet;
  const tile = site.tiles.find(t => t.deposit?.resource === 'ice' && t.deposit.remaining);
  const preview = extractionStatus(tile, site);
  assert.ok(preview.iceKelvin < MELTING_KELVIN);
  assert.match(depositDetails(tile, site), /Ice at extraction/);
  const reserve = tile.deposit.remaining;
  const result = extractTile(tile, site);
  spill(tile, result.output);
  assert.equal(reserve - tile.deposit.remaining, preview.output.ice);
  assert.equal(packagedIceHeat(tile.drop), preview.iceHeat);
  assert.ok(Math.abs(preview.iceHeat / preview.output.ice - preview.iceKelvin * ICE_HEAT_CAPACITY) < 1e-10);
  const restored = deserialize(serialize(state));
  const entry = observe(restored).entities[tileEntityId(site.id, tile.x, tile.y, tile.z)];
  assert.equal(entry.packagedIce.drop.heat, preview.iceHeat);
  assert.equal(entry.packagedIce.drop.ice, preview.output.ice);
  assert.match(physicalInventoryText(entry.drop), /mined ice: -[\d.]+ °C \(ice\)/);
});

test('a warmer seam yields solid ice at the melting point, and frozen volatiles use their extraction site', () => {
  const state = createGame(74287);
  const surface = state.sites.surface;
  const seam = surface.tiles.find(t => t.deposit?.resource === 'ice' && t.deposit.remaining);
  surface.thermal.ambient = 80;
  const warm = packagedIceStatus(extractTile(seam, surface).output);
  assert.equal(warm.kelvin, MELTING_KELVIN);
  assert.equal(warm.phase, 'solid');
  const comet = state.sites.comet;
  const volatile = comet.tiles.find(t => t.building === 'volatile');
  const result = extractTile(volatile, comet);
  assert.equal(result.output.fuel, 3);
  assert.equal(result.output.ice, 12);
  assert.equal(packagedIceHeat(result.output), result.iceHeat);
  assert.ok(result.iceKelvin < warm.kelvin);
});
