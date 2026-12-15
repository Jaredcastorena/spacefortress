import test from 'node:test';
import assert from 'node:assert/strict';
import { materialChoice } from '../src/material-panels.js';
import { bindMineralChart, mineralDetails, mineralReference } from '../src/mineral-panels.js';
import { ELEMENTS, LATTICES, MINERALS } from '../src/mineral-laws.js';
import { MATERIALS } from '../src/material-data.js';
import { TOOL_RECIPES } from '../src/tool-data.js';
import { extractionStatus } from '../src/extraction.js';

const contains = (html, part) => assert.ok(html.includes(part), `Missing ${part}`);

test('the folded chart starts as a static reference with four periods and family charges', () => {
  contains(materialChoice(), mineralReference);
  assert.equal(/<details[^>]*\bopen\b|<(?:form|button|input|select)\b|data-action/.test(mineralReference), false);
  const grid = mineralReference.split('class="mineral-grid"')[1].split('</table>')[0];
  const [head, ...rows] = grid.split('<tr>').slice(1);
  assert.equal(rows.length, 4);
  for (const e of ELEMENTS) {
    contains(head, `${e.family}<br>${e.charge > 0 ? '+' : '−'}${Math.abs(e.charge)}`);
    contains(rows[e.period - 1], `<strong>${e.symbol}</strong>${e.name}</td>`);
  }
  for (const m of Object.values(MINERALS)) {
    contains(mineralReference, `${m.name}</th><td><code>${m.formula}</code></td><td>${m.hardness}</td>`);
  }
});

test('material comparisons use live building properties and tool workshop requirements', () => {
  for (const [id, m] of Object.entries(MATERIALS)) {
    const recipe = TOOL_RECIPES[id + '_pick'];
    contains(materialChoice(), `<option value="${id}">${m.name}</option>`);
    contains(mineralReference, `${m.name}</th><td>${Number((m.structure.conductivity * 100).toFixed(3))}%`);
    const profile = mineralReference.split(`<b>${m.name}</b>`)[1].split('</li>')[0];
    contains(profile, LATTICES[id].formula);
    contains(profile, `${recipe.input.alloy} alloy + ${recipe.input.components} component`);
    contains(profile, `${recipe.duration} work`);
    contains(profile, `Production ${recipe.minSkill}+ · ${recipe.temperature.join('–')} °C`);
  }
  for (const building of ['toolbench', 'refinery', 'fabricator']) {
    assert.ok(mineralDetails({building}) === mineralReference);
  }
  assert.equal(mineralDetails({building:'farm'}).length, 0);
});

test('a seam shows its assay before the folded comparisons and reports local cutting rates', () => {
  const tile = {x:1, y:2, z:0, terrain:'ground', deposit:{resource:'ore', remaining:3}};
  const {assay} = extractionStatus(tile, {id:'surface'});
  const html = mineralDetails(tile, assay);
  const visible = html.split('<details')[0];
  contains(visible, assay.name);
  contains(visible, assay.formula);
  contains(visible, `Seam hardness ${assay.hardness}`);
  const local = html.split('</details>')[0];
  for (const [id, {speed, wear}] of Object.entries(assay.cutting)) {
    contains(local, `${MATERIALS[id].name}</th><td>×${Number(speed.toFixed(3))}</td><td>${Number(wear.toFixed(3))}</td>`);
  }
  const keys = [...html.matchAll(/data-panel-key="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(keys).size, 3);
  assert.equal(keys.length, 3);
  tile.deposit.remaining = 0;
  assert.equal(mineralDetails(tile, extractionStatus(tile, {id:'surface'})?.assay).length, 0);
});

function chartFixture() {
  // Exercise the drawer binding against only the document operations it uses.
  const control = () => ({
    setAttribute(key, value) { this[key] = value; },
    addEventListener(key, listener) { this[key] = listener; },
    children:[],
    append(...nodes) { this.children.push(...nodes); },
  });
  const cells = ELEMENTS.map(e => ({...control(),childNodes:[e.symbol]}));
  const table = {querySelectorAll:()=>cells, before(){}, after(preview, panel){Object.assign(this,{preview,panel});}};
  const selection = {...control(), value:'alloy'};
  bindMineralChart({
    ownerDocument:{createElement: control},
    querySelector: selector => selector === '.mineral-grid' ? table : selection,
  });
  return {table, selection, buttons:cells.map(cell=>cell.children[0])};
}

test('build chart selects one element per column and previews all 256 combinations without changing orders', () => {
  const {table, selection, buttons} = chartFixture();
  for (let n=0; n<256; n++) {
    const symbols=[];
    for (let column=0; column<4; column++) {
      const index=column + 4*((n >> (2*column)) & 3);
      buttons[index].click();
      symbols.push(ELEMENTS[index].symbol);
    }
    assert.equal(selection.value,'alloy');
    const active=buttons.filter(b=>b['aria-pressed']==='true');
    assert.equal(active.length,4);
    for (const symbol of symbols) assert.ok(active.some(b=>b.children[0]===symbol));
    const html=table.preview.innerHTML,formula=symbols.join('');
    contains(html,formula);
    contains(html,Object.values(LATTICES).find(m=>m.formula===formula)?.name ?? 'No production recipe');
  }
  for (const [id, phase] of Object.entries(LATTICES)) {
    selection.value=id;selection.change();
    contains(table.preview.innerHTML,phase.formula);
    contains(table.preview.innerHTML,phase.name);
  }
});

test('thermal cycling compares the chosen formula to every structural material without changing the build selection',()=>{
  const {table, selection, buttons}=chartFixture();
  const panel=table.panel;
  const [summary,,controls,results]=panel.children;
  const [swing,cycles]=controls.children.map(label=>label.children[1]);
  assert.equal(summary.textContent,'Thermal cycling test');
  assert.ok(!panel.open && !results.innerHTML);
  panel.open=true;panel.toggle();
  contains(results.innerHTML,'10 full cycles · 40 °C swing');
  for (const {name} of Object.values(LATTICES)) contains(results.innerHTML,name);
  contains(results.innerHTML,'2.42%');
  contains(results.innerHTML,'51.6%');
  assert.equal((results.innerHTML.match(/<svg /g)||[]).length,4);
  cycles.value='21';cycles.input();
  contains(results.innerHTML,'Fatigue on cycle 21');
  swing.value='72';swing.input();
  contains(results.innerHTML,'Shock on cycle 1');
  swing.value='18';swing.input();
  contains(results.innerHTML,'<strong>Alloy</strong></th><td>0%</td><td>100%');
  buttons[4].click();
  contains(results.innerHTML,'TaLuMiKo');
  assert.equal((results.innerHTML.match(/<svg /g)||[]).length,5);
  assert.equal(selection.value,'alloy');
  selection.value='sunwire';selection.change();
  contains(results.innerHTML,'<strong>Sunwire</strong>');
  contains(results.innerHTML,'21 full cycles · 18 °C swing');
});
