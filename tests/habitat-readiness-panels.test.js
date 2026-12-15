import test from 'node:test';
import assert from 'node:assert/strict';
import { residentDetails } from '../src/outpost-panels.js';
import { setBunkOwner } from '../src/housing.js';
import { habitat } from './helpers/habitat-readiness.js';

function residentHabitat() {
  const f = habitat();
  f.s.outposts[f.site.id] = { established: true, residents: [...f.ids] };
  return f;
}

test('collapsed habitat panel explains usable bunks and the finite drinkable-water minimum without mutation', () => {
  const f = residentHabitat(), before = JSON.stringify(f.s);
  const html = residentDetails(f.s, f.site.id);
  assert.match(html, /<details data-panel-key="residents-wreck" class="outpost-section"><summary>Residents & habitat/);
  assert.doesNotMatch(html, /<details[^>]*\sopen(?:\s|>)/);
  assert.match(html, /data-habitat-readiness="ready"/);
  assert.match(html, /Safe dock-reachable bunks<\/dt><dd>2 installed/);
  assert.match(html, /Bunks usable by this crew<\/dt><dd>2 \/ 2 needed/);
  assert.match(html, /Drinkable water reserve<\/dt><dd>4 \/ 2 minimum/);
  assert.match(html, /Drinkable water minimum: 1 unit per proposed resident/);
  assert.match(html, /Only liquid water at 0–45 °C in public stock, dock imports or loose piles counts/);
  assert.match(html, /Water must be reachable by every checked crew member/);
  assert.match(html, /commissioning checks, not an endurance forecast/);
  assert.doesNotMatch(html, /Local water reserve/);
  assert.equal(JSON.stringify(f.s), before);
});

test('a bunk owned by someone outside the checked crew stays installed but is unavailable in the panel', () => {
  const f = residentHabitat(), outsider = f.s.crew.find(c => !f.ids.includes(c.id));
  const bed = f.beds[0];
  assert.equal(setBunkOwner(f.s, f.site.id, bed.x, bed.y, outsider.id, bed.z).ok, true);
  const before = JSON.stringify(f.s), html = residentDetails(f.s, f.site.id);
  assert.match(html, /data-habitat-readiness="blocked"/);
  assert.match(html, /Safe dock-reachable bunks<\/dt><dd>2 installed/);
  assert.match(html, /Bunks usable by this crew<\/dt><dd>1 \/ 2 needed/);
  assert.match(html, /Personal bunks count only for their owner; communal bunks can serve any checked crew member/);
  assert.match(html, /Each person needs a distinct reachable bunk they may use/);
  assert.equal(JSON.stringify(f.s), before);
});

test('water shortage shows the usable amount and named blocker in the existing habitat panel', () => {
  const f = residentHabitat();
  f.depot.stock.water = 0.5;
  const before = JSON.stringify(f.s), html = residentDetails(f.s, f.site.id);
  assert.match(html, /data-habitat-readiness="blocked"/);
  assert.match(html, /data-readiness-code="water_reserve_low"/);
  assert.match(html, /Drinkable water reserve<\/dt><dd>0\.5 \/ 2 minimum/);
  assert.equal(JSON.stringify(f.s), before);
});
