import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { VERSION } from '../src/data.js';
import { createGame, at, pathTo, serialize, deserialize, updateRooms } from '../src/simulation.js';
import { add, extract, contains, initializeStorage, syncResources, totalResources } from '../src/inventory.js';
import { haul, setMachineEnabled } from '../src/industry.js';
import { setProductionOrder, setProductionRecipe, recipeFor, projectedStock } from '../src/production.js';
import { initializeElectrical, refreshPower } from '../src/power.js';
import { initializeThermal } from '../src/thermal.js';
import { initializePlumbingTile, waterNode, operatePlumbing, plumbingStatus } from '../src/plumbing.js';
import { loadWater, waterHeatAt, waterPhase } from '../src/water-thermal.js';
import { packagedWaterHeat } from '../src/packaged-water.js';
import { typedFood, planFoodSelection } from '../src/food-lots.js';
import { tileAt, positionOf, tileEntityId } from '../src/spatial.js';
import { startRecording, exportRecording, observe } from '../src/telemetry.js';
import { currentOutpost } from './helpers/current-outpost.js';

// Synthetic finite utility boundaries, with no simulation ticks or production
// advancement. Every water/ingredient quantity comes from finite initial stock.
// Typed stew ingredients replace the same number of initial food portions;
// this fixture does not claim a completed crop or ordinary remote construction.
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
const hash = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
const stock = s => at(s.sites.surface, 8, 10).stock;
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).flatMap(row => row.event ? [row.event] : []);
function take(s, cost) { const packet = extract(stock(s), cost); assert.ok(packet, 'finite fixture stock'); return packet; }
function fixture({ kind = 'farm', recipe = 'sunberry', remote = false, z = 0 } = {}) {
  const s = remote ? currentOutpost() : createGame(1081), site = s.sites[remote ? 'wreck' : 'surface'];
  for (const current of Object.values(s.sites)) for (const t of current.tiles) if (t.machine) t.machine.enabled = false;
  for (const c of s.crew) { c.labors.hauling = false; c.labors.production = false; }
  if (z) {
    const blank = site.tiles.find(t => !t.building && !t.stock && !t.drop && !t.machine && !t.pipe && !t.waterPipe && !t.gasStore && !t.waterStore);
    site.levels.push({ z, name: 'Utility test deck' });
    site.tiles.push(...Array.from({ length: site.size * site.size }, (_, i) => {
      const t = structuredClone(blank); Object.assign(t, { x: i % site.size, y: Math.floor(i / site.size), z, terrain: 'void', building: null, cable: null, liquid: 0, liquidHeat: 0, powered: false });
      for (const key of ['biome', 'temperatureOffset', 'basin', 'initialWater', 'deposit']) delete t[key]; return t;
    }));
  }
  function install(building, x, y) {
    const t = tileAt(site, { x, y, z });
    if (!remote && !z) assert.equal(t.building, null, `fixture cell ${x}/${y}`);
    Object.assign(t, { terrain: 'floor', building, hp: 100, cable: { enabled: true, hp: 100 } });
    initializeStorage(t); initializePlumbingTile(t); initializeElectrical(t); return t;
  }
  const source = install('waterReservoir', 10, 10), outlet = install('waterOutlet', 11, 9), target = install(kind, 12, 9);
  if (remote || z) install('solar', 11, 10);
  else for (let y = 9; y <= 11; y++) for (let x = 8; x <= 12; x++) at(site, x, y).cable = { enabled: true, hp: 100 };
  if (remote || z) { updateRooms(site); initializeThermal(s); }
  if (recipe) assert.equal(setProductionRecipe(s, site.id, target.x, target.y, recipe, z).ok, true);
  refreshPower(s, site); assert.equal(outlet.powered, true, 'fixture outlet power');
  return { s, site, source, outlet, target, z };
}
function fill(f, n = 4, frozen = false) {
  const packet = take(f.s, { water: n }), heat = frozen ? waterHeatAt(n, 260) : packagedWaterHeat(packet);
  loadWater(f.site, waterNode(f.source), n, undefined, heat); f.site.plumbing.loaded += n; return heat;
}
function run(f, n) { assert.ok(n <= 8); for (let i = 0; i < n; i++) { refreshPower(f.s, f.site); operatePlumbing(f.s); } }
function demand(f, mode, count) { assert.equal(setProductionOrder(f.s, f.site.id, f.target.x, f.target.y, mode, count, f.z).ok, true); }
function ingredients(f) {
  const recipe = recipeFor(f.target, 'selected');
  for (const [resource, amount] of Object.entries(recipe.input)) if (resource !== 'water') {
    const packet = take(f.s, { [resource]: amount });
    add(f.target.machine.input, resource === 'food' && recipe.foodKinds ? typedFood(Object.keys(recipe.foodKinds)[0], packet.food) : packet);
  }
}
function conserved(f, before, heat) {
  close(totalResources(f.s).water, before); close(waterNode(f.source).heat + packagedWaterHeat(f.target.machine.input), heat);
  close(f.site.thermal.waterRemoved, packagedWaterHeat(f.target.machine.input));
}
function saved(f) { syncResources(f.s); for (const site of Object.values(f.s.sites)) refreshPower(f.s, site); const text = serialize(f.s), s = deserialize(text); assert.equal(hash(serialize(s)), hash(text)); return { ...f, s, site: s.sites[f.site.id], source: tileAt(s.sites[f.site.id], positionOf(f.source)), outlet: tileAt(s.sites[f.site.id], positionOf(f.outlet)), target: tileAt(s.sites[f.site.id], positionOf(f.target)) }; }

test('recipe water finite sunberry and stew orders receive all selected ingredients with conserved water and heat', () => {
  for (const [kind, recipe, amount, passes] of [['farm', 'sunberry', 1.5, 3], ['galley', 'fungal_stew', .5, 1]]) {
    const f = fixture({ kind, recipe }); demand(f, 'batches', 1); ingredients(f); const heat = fill(f), before = totalResources(f.s).water;
    assert.equal(contains(f.target.machine.input, recipeFor(f.target).input), false); close(plumbingStatus(f.s, f.site, f.outlet).desiredCapacity, amount);
    run(f, passes); close(f.target.machine.input.water, amount); close(waterNode(f.source).water, 4 - amount); close(f.site.plumbing.delivered, amount);
    assert.equal(contains(f.target.machine.input, recipeFor(f.target).input), true);
    if (kind === 'galley') assert.ok(planFoodSelection(f.target.machine.input, 2, { rawOnly: true, foodKinds: recipeFor(f.target).foodKinds }));
    assert.equal(plumbingStatus(f.s, f.site, f.outlet).blockedCode, 'target_full'); assert.equal(f.target.machine.completed, 0); conserved(f, before, heat);
  }
});

test('recipe water continuous and stock orders use selected two-batch and remaining-product demand', () => {
  const continuous = fixture(); fill(continuous); const state = plumbingStatus(continuous.s, continuous.site, continuous.outlet); close(state.targetCapacity, 3); close(state.desiredCapacity, 3);
  run(continuous, 6); close(continuous.target.machine.input.water, 3); close(waterNode(continuous.source).water, 1);
  const f = fixture(), recipe = recipeFor(f.target, 'selected'), available = projectedStock(f.s, f.site, 'food', f.target, false, recipe); fill(f);
  demand(f, 'stock', available + 2); close(plumbingStatus(f.s, f.site, f.outlet).desiredCapacity, 1.5); run(f, 3); close(f.target.machine.input.water, 1.5);
  demand(f, 'stock', available); const before = hash(waterNode(f.source)); run(f, 2); assert.equal(hash(waterNode(f.source)), before); assert.equal(plumbingStatus(f.s, f.site, f.outlet).blockedCode, 'target_order_complete');
});

test('recipe water future recipe changes retain a committed batch and reserve only remaining selected work', () => {
  const f = fixture({ recipe: 'fungalcap' }); demand(f, 'batches', 2); ingredients(f); fill(f); run(f, 2);
  // Exact committed-batch boundary with paid physical ingredients. No work or
  // production completion is simulated by this fixture.
  const m = f.target.machine; m.batch = extract(m.input, recipeFor(f.target).input); assert.ok(m.batch); m.batchRecipeId = 'fungalcap'; m.progress = 3;
  const committed = hash(m.batch); assert.equal(setProductionRecipe(f.s, f.site.id, 12, 9, 'sunberry').ok, true);
  assert.equal(recipeFor(f.target).id, 'fungalcap'); assert.equal(recipeFor(f.target, 'selected').id, 'sunberry'); close(plumbingStatus(f.s, f.site, f.outlet).desiredCapacity, 1.5);
  run(f, 3); close(m.input.water, 1.5); assert.equal(hash(m.batch), committed); assert.equal(m.progress, 3); assert.equal(m.order.remaining, 2);
});

test('recipe water selected demand preserves incoming pickup and carried ownership through a pause', () => {
  const f = fixture(), [carrying, picking] = f.s.crew; demand(f, 'batches', 1); fill(f);
  Object.assign(carrying, { x: 12, y: 10, carry: take(f.s, { water: .5 }), delivery: { kind: 'input', target: positionOf(f.target) } });
  Object.assign(picking, { x: 8, y: 11, intent: { type: 'haul', target: { x: 8, y: 10, z: 0 }, source: 'stock', items: { water: .5 }, destination: { kind: 'input', target: positionOf(f.target) } } }); picking.labors.hauling = true;
  const before = totalResources(f.s).water; run(f, 3); close(f.target.machine.input.water, .5); close(waterNode(f.source).water, 3.5);
  const status = plumbingStatus(f.s, f.site, f.outlet); close(status.desiredCapacity, 1.5); close(status.reservedInput, 1); assert.equal(status.blockedCode, 'target_reserved');
  setMachineEnabled(f.s, f.site.id, 12, 9, false); run(f, 2);
  for (const c of [carrying, picking]) { for (let n = 0; n < 20 && (c.carry || c.intent?.type === 'haul'); n++) haul(f.s, c, f.site, pathTo); assert.equal(c.carry, null); assert.notEqual(c.intent?.type, 'haul'); }
  close(f.target.machine.input.water, 1.5); close(waterNode(f.source).water, 3.5); close(totalResources(f.s).water, before);
});

test('recipe water pauses completed orders and finite empty or frozen sources keep their existing limits', () => {
  const f = fixture(); demand(f, 'batches', 1); fill(f); const before = hash(waterNode(f.source));
  setMachineEnabled(f.s, f.site.id, 12, 9, false); assert.equal(plumbingStatus(f.s, f.site, f.outlet).blockedCode, 'target_paused'); run(f, 2); assert.equal(hash(waterNode(f.source)), before);
  setMachineEnabled(f.s, f.site.id, 12, 9, true); demand(f, 'batches', 0); assert.equal(plumbingStatus(f.s, f.site, f.outlet).blockedCode, 'target_order_complete'); run(f, 2); assert.equal(hash(waterNode(f.source)), before);
  const empty = fixture(); demand(empty, 'batches', 1); assert.equal(plumbingStatus(empty.s, empty.site, empty.outlet).blockedCode, 'source_empty'); run(empty, 2); close(empty.target.machine.input.water || 0, 0);
  const frozen = fixture(); demand(frozen, 'batches', 1); fill(frozen, 2, true); assert.equal(waterPhase(waterNode(frozen.source)).liquid, 0); const ice = hash(waterNode(frozen.source));
  assert.equal(plumbingStatus(frozen.s, frozen.site, frozen.outlet).blockedCode, 'source_frozen'); run(frozen, 2); assert.equal(hash(waterNode(frozen.source)), ice); close(frozen.target.machine.input.water || 0, 0);
});

test('recipe water default recipients and absent or water-free destinations retain correct admission', () => {
  for (const [kind, amount] of [['farm', 1], ['galley', .25], ['atmosphere', 1]]) {
    const f = fixture({ kind, recipe: null }); demand(f, 'batches', 1); fill(f); close(plumbingStatus(f.s, f.site, f.outlet).desiredCapacity, amount); run(f, 2); close(f.target.machine.input.water, amount);
  }
  const noWater = fixture({ kind: 'toolbench', recipe: null }); fill(noWater); assert.equal(plumbingStatus(noWater.s, noWater.site, noWater.outlet).blockedCode, 'wrong_target'); const before = hash(waterNode(noWater.source)); run(noWater, 2); assert.equal(hash(waterNode(noWater.source)), before);
  const absent = fixture(); fill(absent); const index = absent.site.tiles.indexOf(absent.target); absent.site.tiles[index] = null; assert.equal(plumbingStatus(absent.s, absent.site, absent.outlet).blockedCode, 'missing_target'); absent.site.tiles[index] = absent.target;
});

test('recipe water remote upper-floor delivery owns only its local parcel and reports actual-floor events', () => {
  const f = fixture({ remote: true, z: 1 }); demand(f, 'batches', 1); ingredients(f); const heat = fill(f), before = totalResources(f.s).water;
  const lower = hash(tileAt(f.site, { x: 12, y: 9, z: 0 })), home = hash(f.s.sites.surface); startRecording(f.s); run(f, 3);
  close(f.target.machine.input.water, 1.5); assert.equal(hash(tileAt(f.site, { x: 12, y: 9, z: 0 })), lower); assert.equal(hash(f.s.sites.surface), home); conserved(f, before, heat);
  const delivered = events(f.s).filter(e => e.id === 'plumbing.delivered'); assert.equal(delivered.length, 3); close(delivered.reduce((n, e) => n + e.amount, 0), 1.5); close(delivered.reduce((n, e) => n + e.heat, 0), packagedWaterHeat(f.target.machine.input));
  for (const event of delivered) { assert.equal(event.device, tileEntityId(f.site.id, 11, 9, 1)); assert.equal(event.from.entity, tileEntityId(f.site.id, 10, 10, 1)); assert.equal(event.to.entity, tileEntityId(f.site.id, 12, 9, 1)); }
  assert.equal(plumbingStatus(f.s, f.site, f.outlet).output, tileEntityId(f.site.id, 12, 9, 1)); assert.ok(observe(f.s));
});

test('recipe water current saves continue the same finite selected delivery and packaged heat exactly', () => {
  const f = fixture(); demand(f, 'batches', 1); ingredients(f); fill(f); run(f, 1); close(f.target.machine.input.water, .5);
  const restored = saved(f); assert.equal(restored.s.version, VERSION); run(f, 2); run(restored, 2); syncResources(f.s); syncResources(restored.s);
  assert.equal(hash(serialize(restored.s)), hash(serialize(f.s))); close(f.target.machine.input.water, 1.5); close(packagedWaterHeat(restored.target.machine.input), packagedWaterHeat(f.target.machine.input)); saved(f);
});
