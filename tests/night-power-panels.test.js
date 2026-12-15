import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { at, createGame, serialize } from '../src/simulation.js';
import { refreshPower } from '../src/power.js';
import { nightPowerPlans } from '../src/night-power.js';
import { controlBindings } from '../src/controls.js';
import { destinationPowerDetails } from '../src/supply-run-panels.js';

function station() {
  const s = createGame(74219), site = s.sites.wreck;
  const install = (x, y, building) => Object.assign(at(site, x, y), { terrain: 'floor', building, hp: 100 });
  install(5, 10, 'solar');
  install(5, 11, 'battery');
  const life = install(6, 11, 'scrubber');
  install(11, 8, 'battery');
  refreshPower(s, site);
  return { s, site, life, install };
}

test('only loaded circuits get a folded full-cycle estimate under each distinct parent', () => {
  const { s, life } = station(), before = serialize(s);
  for (const scope of ['run-1', 'policy-2']) {
    const html = destinationPowerDetails(s, 'wreck', scope);
    assert.equal(html.match(/data-night-power/g)?.length, 1);
    assert.ok(html.includes(`<details data-panel-key="night-power-${scope}-${life.circuit}" data-night-power>`));
    assert.match(html, />Plan for a full night<\/summary>/);
    assert.match(html, /steady 3 kW/);
    assert.match(html, /240 kJ over 80 ticks/);
    assert.match(html, /Storage gap<\/dt><dd>120 kJ/);
    assert.match(html, /4 kW for 220 ticks/);
    assert.match(html, /Solar energy gap<\/dt><dd>20 kJ/);
  }
  assert.equal(serialize(s), before);
});

test('one explicit action names the proposed equipment, its location, floor and material costs', () => {
  const { s, life } = station();
  const plan = nightPowerPlans(s, 'wreck').find(p => p.circuit === life.circuit);
  assert.equal(plan.status, 'ready');
  const html = destinationPowerDetails(s, 'wreck', 'run-1');
  assert.equal(html.match(/data-action="supply-night-power"/g)?.length, 1);
  assert.match(html, /data-simulation-action="construction\.power\.plan" data-site="wreck"/);
  assert.ok(html.includes(`data-circuit="${life.circuit}"`));
  assert.ok(html.includes(`data-proposal="${plan.proposal.key.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`));
  assert.match(html, /Solar array/);
  assert.match(html, /Battery bank \+ floor/);
  for (const { x, y, z } of plan.proposal.placements) assert.ok(html.includes(`${x}, ${y} · Z ${z}`));
  assert.ok(html.includes(`${plan.proposal.cost.alloy} alloy`));
  assert.match(html, /1 component<\/dd>/);
  assert.match(html, /standing order.*construction.*new banks start empty/);
});

test('sufficient capacity leaves the forecast visible without offering more plans, even with empty banks', () => {
  const { s, site, life, install } = station();
  install(6, 10, 'solar');
  install(7, 11, 'battery');
  refreshPower(s, site);
  const plan = nightPowerPlans(s, 'wreck').find(p => p.circuit === life.circuit);
  assert.equal(plan.status, 'covered');
  const html = destinationPowerDetails(s, 'wreck', 'policy-2');
  assert.match(html, /0 of 80 ticks at 3 kW/);
  assert.match(html, /Storage gap<\/dt><dd>0 kJ/);
  assert.match(html, /Solar energy gap<\/dt><dd>0 kJ/);
  assert.doesNotMatch(html, /supply-night-power|data-proposal=/);
});

test('the inspector uses the guarded supply dispatcher with the offered destination, circuit and key', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const guard = app.indexOf("if (action.startsWith('supply-') && (inspectorOwner !== state || button.disabled)) return;");
  const click = app.indexOf("if (action === 'supply-night-power')");
  assert.ok(guard >= 0 && click > guard);
  const body = app.slice(click, app.indexOf("if (action === 'supply-draft-remove')", click));
  assert.match(body, /planNightPower\(state, site, circuit, proposal\)/);
  assert.match(body, /result\(r,/);
  const { s, life } = station(), { planNightPower } = controlBindings(() => s);
  const html = destinationPowerDetails(s, 'wreck', 'policy-2');
  const key = html.match(/data-proposal="([^"]+)"/)[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  assert.equal(planNightPower(s, 'wreck', life.circuit, key).ok, true);
  const pending = destinationPowerDetails(s, 'wreck', 'policy-2');
  assert.match(pending, /already planned or underway/);
  assert.doesNotMatch(pending, /data-action="supply-night-power"/);
});
