import test from 'node:test';
import assert from 'node:assert/strict';
import { at } from '../src/simulation.js';
import { residentDetails } from '../src/outpost-panels.js';
import { habitat } from './helpers/habitat-readiness.js';

function residentHabitat() {
  const f = habitat();
  f.s.outposts[f.site.id] = { established: true, residents: [...f.ids] };
  return f;
}

test('collapsed habitat panel explains complete public food portions without mutation', () => {
  const f = residentHabitat(), before = JSON.stringify(f.s);
  const html = residentDetails(f.s, f.site.id);
  assert.match(html, /<details data-panel-key="residents-wreck" class="outpost-section"><summary>Residents & habitat/);
  assert.doesNotMatch(html, /<details[^>]*\sopen(?:\s|>)/);
  assert.match(html, /data-habitat-readiness="ready"/);
  assert.match(html, /Food ready to eat<\/dt><dd>8 \/ 4 minimum/);
  assert.doesNotMatch(html, /Local food reserve/);
  assert.match(html, /Food minimum: 2 units per proposed resident/);
  assert.match(html, /Only safe, unpromised, complete one-unit food portions in public stockpile storage, intact dock imports or loose piles count/);
  assert.match(html, /Production output must be hauled out; scattered fractions must be physically combined in one source/);
  assert.match(html, /Drinkable water reserve<\/dt><dd>4 \/ 2 minimum/);
  assert.match(html, /Bunks usable by this crew<\/dt><dd>2 \/ 2 needed/);
  assert.equal(JSON.stringify(f.s), before);
});

test('habitat panel reports food shortage when food remains in production output', () => {
  const f = residentHabitat();
  f.depot.stock.food = 0;
  f.device(9, 8, 'galley').machine.output = { food: 8 };
  const before = JSON.stringify(f.s), html = residentDetails(f.s, f.site.id);
  assert.match(html, /data-habitat-readiness="blocked"/);
  assert.match(html, /data-readiness-code="food_reserve_low"/);
  assert.match(html, /Food ready to eat<\/dt><dd>0 \/ 4 minimum/);
  assert.equal(JSON.stringify(f.s), before);
});

test('habitat panel counts whole food portions separately at each public source', () => {
  const f = residentHabitat();
  f.depot.stock.food = 2.75;
  f.dock.imports = { food: 1.75 };
  at(f.site, 5, 11).drop = { food: 0.5 };
  const before = JSON.stringify(f.s), html = residentDetails(f.s, f.site.id);
  assert.match(html, /data-habitat-readiness="blocked"/);
  assert.match(html, /data-readiness-code="food_reserve_low"/);
  assert.match(html, /Food ready to eat<\/dt><dd>3 \/ 4 minimum/);
  assert.equal(JSON.stringify(f.s), before);
});
