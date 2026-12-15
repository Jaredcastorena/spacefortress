import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VERSION } from '../src/data.js';
import { at, deserialize, serialize, step } from '../src/simulation.js';
import { validateOriginalMinerals } from '../src/mineral-persistence.js';
import { validateConstructionPlans } from '../src/construction-plans-persistence.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = suffix => readFileSync(new URL('./fixtures/mineral-schema132.' + suffix, import.meta.url));
const compressed = fixture('json.gz'), raw = gunzipSync(compressed).toString();
const filter = s => at(s.sites.surface, 8, 10).storage.itemFilters.tools;
const plan = s => s.constructionPlans.plans[0];

test('native 132 plan and depot selector migrate byte-exactly and keep the original first paid job', () => {
  const evidence = JSON.parse(fixture('provenance.json'));
  assert.equal(hash(compressed), evidence.gzipSHA256);
  assert.equal(hash(raw), evidence.jsonSHA256);
  assert.equal(hash(JSON.stringify(evidence.actions)), evidence.actionsSHA256);
  const before = JSON.parse(raw), s = deserialize(raw);
  assert.equal(before.version, 132);
  assert.equal(s.version, VERSION);
  assert.equal(plan(s).material, 'composite');
  assert.deepEqual(filter(s).materials, ['alloy', 'composite']);
  before.version = VERSION;
  assert.equal(hash(serialize(s)), hash(JSON.stringify(before)));
  step(s, evidence.continuation.ticks);
  assert.equal(s.tick, evidence.continuation.tick);
  assert.equal(s.jobs.find(job => job.building === 'wall')?.material, 'composite');
  const continued = JSON.parse(serialize(s));
  continued.version = 132;
  assert.equal(hash(JSON.stringify(continued)), evidence.continuation.jsonSHA256);
});

test('original mineral gate checks typed slots throughout pre-133 saves, leaving prose alone', () => {
  for (const material of ['sunwire', 'frostglass']) {
    const recipes = [material + '_pick', material + '_kit', 'reclaim_' + material + '_tool'];
    for (const extra of [
      { materials: {floor: material} }, { materials: {structure: material} },
      { jobs: [{material}] }, { batch: {_items: [{material}]} },
      { equipment: {tool: {material}} }, { tools: {materials: ['alloy', material]} },
      ...recipes.flatMap(recipeId => [{machine:{recipeId}}, {machine:{batchRecipeId:recipeId}},
        {intent:{recipeId}}, {delivery:{recipeId}}, {recipes:[recipeId]}]),
    ]) {
      assert.throws(() => validateOriginalMinerals({version:132, extra}), /mineral/i);
      assert.doesNotThrow(() => validateOriginalMinerals({version:133, extra}));
    }
    const old = {version:40, name:material, log:recipes.map(message => ({message})), job:{materials:{alloy:2}}};
    const copy = JSON.stringify(old);
    validateOriginalMinerals(old);
    assert.equal(JSON.stringify(old), copy);
  }
});

test('original mineral gate rejects hidden references without invoking getters', () => {
  let reads = 0;
  const getter = {enumerable:true, get() { reads++; return 'sunwire'; }};
  for (const extra of [
    Object.create({material:'sunwire'}), {batch_recipe_id:'frostglass_pick'},
    {[Symbol('recipeId')]:'reclaim_sunwire_tool'}, {material:['frostglass']},
    Object.defineProperty({}, 'recipeId', {value:'sunwire_kit'}),
    Object.defineProperty({}, 'material', getter),
    {materials:Object.defineProperty({}, 'floor', getter)},
    {materials:Object.defineProperty([], 0, getter)},
  ]) assert.throws(() => validateOriginalMinerals({version:132, extra}), /mineral/i);
  assert.equal(reads, 0);
});

test('the loader rejects future references before migration and keeps both new plan and filter choices in 133', () => {
  const s = JSON.parse(raw);
  plan(s).material = 'sunwire';
  assert.throws(() => validateConstructionPlans(s), /configuration/);
  assert.throws(() => deserialize(serialize(s)), /mineral/i);
  plan(s).material = 'composite';
  filter(s).materials = ['sunwire', 'frostglass'];
  assert.throws(() => deserialize(serialize(s)), /mineral/i);
  s.version = VERSION;
  for (const material of filter(s).materials) {
    plan(s).material = material;
    const bytes = serialize(s);
    assert.equal(hash(serialize(deserialize(bytes))), hash(bytes));
  }
  plan(s).material = ['alloy'];
  assert.throws(() => validateConstructionPlans(s), /configuration/);
});
