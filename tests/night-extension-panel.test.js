import test from 'node:test';
import assert from 'node:assert/strict';
import { nightPowerDetails } from '../src/supply-run-panels.js';

// Isolate the display of both offers from the planner's choice of terrain.
const small = {
  key: 'one-bank', cost: { alloy: 10, components: 1 },
  placements: [{ building: 'battery', floor: true, x: 3, y: 6, z: 0 }, { building: 'solar', x: 4, y: 6, z: 0 }],
};
const full = {
  key: '["bank & cable",5]', fullCycle: true, chargeTicks: 112, cost: { alloy: 31, components: 5 },
  placements: [
    ...Array.from({ length: 5 }, (_, i) => ({ building: 'battery', floor: i < 4, x: 3 + i, y: 6, z: 0 })),
    { building: 'solar', x: 8, y: 6, z: 0 },
    { building: 'cable', x: 8, y: 7, z: 0 }, { building: 'cable', x: 8, y: 8, z: 0 },
  ],
};
const plan = {
  circuit: 'circuit-42', status: 'ready', message: 'Recheck the circuit after construction.',
  demandKW: 7, nightTicks: 80, requiredKJ: 560, capacityKJ: 0, storageGapKJ: 560,
  daylightTicks: 220, solarKW: 8, harvestGapKJ: 340, arraysNeeded: 1, banksNeeded: 5,
};
const render = (proposal, expansion, scope = 'run-1') =>
  nightPowerDetails({ ...plan, proposal, expansion }, 'wreck', scope);

test('a routed extension alone stays folded, names every site and quotes the full build and charging time', () => {
  const html = render(full);
  assert.match(html, /data-night-power>[\s\S]*<details data-panel-key="night-power-run-1-circuit-42-extension" data-night-extension>/);
  assert.doesNotMatch(html, /<details[^>]*\sopen\b|Add build plans/);
  assert.match(html, /1 array · 5 banks · 2 cables · 4 floors/);
  assert.match(html, /31 alloy · 5 components/);
  assert.match(html, /112 daylight ticks/);
  assert.match(html, /560 kJ assumes steady demand/);
  assert.match(html, /new banks start empty.*spare power/);
  const sites = html.match(/data-extension-sites>([\s\S]*?)<\/details>/)[1];
  assert.equal(sites.match(/Power cable/g)?.length, 2);
  assert.equal(sites.match(/Battery bank \+ floor/g)?.length, 4);
  for (const p of full.placements) assert.ok(sites.includes(`<dd>${p.x}, ${p.y} · Z ${p.z}</dd>`));
  assert.equal(html.match(/data-action="supply-night-power"/g)?.length, 1);
  assert.match(html, />Plan full extension<\/button>/);
});

test('a direct offer and full extension send distinct quoted keys via the same action under either parent', () => {
  for (const [scope, focus] of [['run-1', 'supply'], ['policy-2', 'policy']]) {
    const html = render(small, full, scope), buttons = html.match(/<button[^>]+>/g);
    assert.equal(buttons.length, 2);
    for (const tag of buttons) {
      assert.match(tag, /data-action="supply-night-power" data-simulation-action="construction\.power\.plan"/);
      assert.match(tag, /data-site="wreck" data-circuit="circuit-42"/);
    }
    assert.match(buttons[0], /data-proposal="one-bank"/);
    assert.match(buttons[1], /data-proposal="\[&quot;bank &amp; cable&quot;,5\]"/);
    assert.ok(buttons[0].includes(`data-${focus}-focus="night-power-${scope}-circuit-42-add"`));
    assert.ok(buttons[1].includes(`data-${focus}-focus="night-power-${scope}-circuit-42-extension-add"`));
    assert.match(html, /10 alloy · 1 component<\/dd>/);
    assert.match(html, /31 alloy · 5 components<\/dd>/);
  }
});

test('unknown charging time stays unknown and an ordinary small offer retains its compact view', () => {
  const html = render({ ...full, chargeTicks: null });
  assert.match(html, /Charge from empty<\/dt><dd>No estimate/);
  assert.doesNotMatch(html, /null|undefined|NaN/);
  const direct = render(small);
  assert.match(direct, /Add build plans/);
  assert.doesNotMatch(direct, /data-night-extension|Charge from empty|data-extension-sites/);
});

test('a pending circuit cannot expose either old proposal', () => {
  const html = nightPowerDetails({ ...plan, status: 'pending', proposal: small, expansion: full }, 'wreck', 'run-2');
  assert.doesNotMatch(html, /data-proposal|supply-night-power|data-night-extension/);
});
