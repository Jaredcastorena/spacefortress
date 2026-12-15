import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, loadFreight, serialize, deserialize, step } from '../src/simulation.js';
import { add, extract, syncResources, totalResources } from '../src/inventory.js';
import { dockAt } from '../src/expedition.js';
import { validateFreightState } from '../src/freight-persistence.js';
import { currentOutpost } from './helpers/current-outpost.js';

test('remote loading reserves actual dock imports and preserves them through save and continuation', () => {
  const s = currentOutpost(), site = s.sites.wreck, dock = dockAt(site);
  const pile = site.tiles.find(tile => tile.drop?.components >= 1), before = totalResources(s);
  // A finite local transfer sets up the imported-stock boundary, without
  // claiming a prior voyage or creating an extra component.
  add(dock.imports, extract(pile.drop, { components: 1 })); syncResources(s);
  const result = loadFreight(s, { components: 1 }, 'wreck');
  assert.equal(result.ok, true);
  assert.equal(result.job.sources[0].kind, 'imports');
  assert.equal(dock.imports.components || 0, 0);
  assert.equal(s.shuttle.freight.components || 0, 0);
  assert.deepEqual(totalResources(s), before);
  const restored = deserialize(serialize(s)); assert.equal(serialize(restored), serialize(s));
  step(s); step(restored); assert.equal(serialize(restored), serialize(s));
  assert.equal(serialize(deserialize(serialize(s))), serialize(s));
});

test('import loading sources must name the remote dock and cannot appear on a home loading job', () => {
  const s = currentOutpost(), result = loadFreight(s, { alloy: 1 }, 'wreck');
  assert.equal(result.ok, true);
  const source = result.job.sources[0], dock = dockAt(s.sites.wreck);
  source.kind = 'imports'; Object.assign(source, { x: dock.x + 1, y: dock.y, z: 0 });
  assert.throws(() => validateFreightState(s), /imports must belong to the loading dock/);
  const home = createGame(116), loaded = loadFreight(home, { alloy: 1 });
  assert.equal(loaded.ok, true); loaded.job.sources[0].kind = 'imports';
  assert.throws(() => validateFreightState(home), /Invalid freight material source/);
});
