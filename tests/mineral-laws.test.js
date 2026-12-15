import test from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENTS, MINERALS, LATTICES, solveLattice, mineralBalance, METAL_RECIPES } from '../src/mineral-laws.js';
import { TOOL_RECIPES } from '../src/tool-data.js';
import { MATERIALS } from '../src/material-data.js';
import { constructionSpec, repairSpec, installMaterial, dismantleRefund } from '../src/materials.js';
import { extractionStatus, extractTile } from '../src/extraction.js';
import { jobToolStatus, workEffort } from '../src/tools.js';
import { createGame } from '../src/simulation.js';

test('every combination of the four periodic families solves in canonical order and charge alone is insufficient', () => {
  assert.equal(new Set(ELEMENTS.map(e=>e.symbol)).size, 16);
  const families = ['spine','thread','veil','anchor'].map(f=>ELEMENTS.filter(e=>e.family===f));
  for (const [i, column] of families.entries()) {
    assert.deepEqual(column.map(e=>e.period), [1,2,3,4]);
    assert.ok(column.every(e=>e.charge===[2,1,-1,-2][i]));
  }
  const unique = new Set();
  for (const a of families[0]) for (const b of families[1]) for (const c of families[2]) for (const d of families[3]) {
    const cell=solveLattice([d.symbol,b.symbol,a.symbol,c.symbol]);
    assert.equal(cell.formula,a.symbol+b.symbol+c.symbol+d.symbol);
    assert.equal(cell.charge,0);
    assert.ok(cell.temperature[1]>=cell.temperature[0]);
    assert.equal(cell.speed,1+a.period/4);
    assert.equal(cell.wear,1/d.period);
    assert.equal(cell.conductivity,b.period/(1+3*Math.abs(a.period-c.period)));
    unique.add(cell.formula);
  }
  assert.equal(unique.size,256);
  const [a,b,c,d] = families.map(f=>f[0].symbol);
  for(const bad of [[a,b,c],[a,a,d,d],[a,b,b,d],[a,b,'?',d]])assert.throws(()=>solveLattice(bad));
  assert.throws(()=>{MINERALS.starfall.cutting.alloy.wear=0;});
});

test('presses conserve cells and tools never return more cells than their paid feed', () => {
  for (const [id,recipe] of Object.entries(METAL_RECIPES)) {
    const result=mineralBalance(id, recipe);
    assert.equal(result.input,id==='refinery'?2:3);
    assert.equal(result.loss,0);
  }
  for (const [material, phase] of Object.entries(LATTICES)) {
    const recovery=TOOL_RECIPES['reclaim_'+material+'_tool'];
    for (const suffix of ['pick','kit']) {
      const recipe=TOOL_RECIPES[material+'_'+suffix];
      const craft=mineralBalance('toolbench',recipe);
      const reclaim=mineralBalance('toolbench',recovery);
      assert.equal(craft.formula,phase.formula);
      assert.equal(craft.input,recipe.input.alloy+3*recipe.input.components);
      assert.equal(craft.loss,0);
      assert.equal(reclaim.input,craft.output);
      assert.equal(reclaim.loss,4);
      assert.equal(mineralBalance('toolbench',TOOL_RECIPES.repair_pick,{_items:[{material}]}).loss,1);
      assert.equal(recipe.duration,24+2*phase.shifts);
    }
  }
});

test('installed phases pay for the extra layers on build and repair, with limited dismantling credit', () => {
  for (const [material,work] of [['sunwire',10],['frostglass',9]]) {
    const spec=constructionSpec('wall',material);
    assert.deepEqual(spec.cost,{alloy:2,components:2});
    assert.equal(spec.work,work);
    const wall={building:'wall',terrain:'floor'};
    installMaterial(wall,'structure',material);
    assert.deepEqual(repairSpec(wall),{cost:{alloy:1,components:2},work:11,material});
    assert.deepEqual(dismantleRefund(wall),{alloy:1,components:1});
    assert.equal(MATERIALS[material].structure.damageMultiplier,material==='sunwire'?1:1/3);
  }
});

test('a finite impact vein exposes the original mineral when exhausted and never rerolls it', () => {
  const site={id:'surface'}, tile={x:1,y:2,z:0,terrain:'ore'};
  const original=extractionStatus(tile,site).assay;
  assert.notEqual(original.id,'starfall');
  tile.deposit={resource:'ore',remaining:4};
  for (const amount of [3,1]) {
    const result=extractTile(tile,site);
    assert.equal(result.assay.id,'starfall');
    assert.equal(result.output.ore,amount);
  }
  assert.equal(extractionStatus(tile,site).assay.id,original.id);
  assert.equal(extractTile(tile,site).output.ore,5);
  assert.equal(extractionStatus(tile,site),null);
});

test('actual mining wears and slows a mismatched edge, with hand labor for the remainder of a broken stroke', () => {
  const s=createGame(), site=s.sites.surface, c=s.crew[2], rng=s.rng;
  const tile=site.tiles.find(t=>t.terrain==='ore'&&!t.building);
  tile.deposit={resource:'ore',remaining:3};
  const job={id:'job-1',site:site.id,x:tile.x,y:tile.y,z:tile.z,kind:'mine',remaining:7};
  const item={id:'item-1',kind:'mining_tool',condition:100,material:'sunwire',quality:1};
  c.possessions.inventory={tools:1,_items:[item]};
  assert.equal(jobToolStatus(s,c,job).mineral,'starfall');
  assert.equal(workEffort(s,c,job,1),2);
  assert.equal(item.condition,95);
  item.condition=2.5;
  assert.equal(workEffort(s,c,job,1),1.5);
  assert.equal(item.condition,0);
  assert.equal(workEffort(s,c,job,1),1);
  item.condition=100;item.material='frostglass';
  assert.equal(workEffort(s,c,job,1),1.0625);
  assert.equal(item.condition,100-1.0625/4);
  assert.equal(s.rng,rng);
});
