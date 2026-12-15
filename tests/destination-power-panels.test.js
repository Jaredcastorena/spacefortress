import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { destinationPowerDetails, supplyRunDetails } from '../src/supply-run-panels.js';
import { supplyPolicyDetails } from '../src/supply-policy-panels.js';

function remote() {
  const s = createGame(188, { regionSchema: 2 });
  s.tick = 296;
  const site = s.sites.wreck;
  const bank = site.tiles.find(t => t.x === 5 && t.y === 11 && !t.z);
  Object.assign(bank, { building: 'battery', hp: 100, charge: 12 });
  site.circuits = [
    { id: 'circuit-203', cells: ['5,11'], output: 0, demand: 6, used: 6, battery: 12, capacity: 120, charging: 0, curtailed: 0 },
    { id: 'circuit-205', cells: ['7,11'], output: 9, demand: 4, used: 4, battery: 0, capacity: 0, charging: 0, curtailed: 5 },
  ];
  return { s, bank };
}

test('missing, home and unwired destinations omit the folded power report', () => {
  const { s } = remote();
  s.sites.wreck.circuits = [];
  for (const id of ['missing', 'surface', 'wreck']) assert.equal(destinationPowerDetails(s, id, 'run-1'), '');
});

test('crew present and night estimates use living occupants and separate bank reserves', () => {
  const { s, bank } = remote();
  s.crew[0].site = s.crew[1].site = 'wreck';
  s.crew[1].health = 0;
  const html = destinationPowerDetails(s, 'wreck', 'run-1');
  assert.match(html, /Night · 4 ticks to sunrise · Crew present 1/);
  const [, first, second] = html.split('data-destination-circuit=');
  assert.match(first, /"circuit-203"/);
  assert.match(first, /Discharge preview<\/dt><dd>6 kW/);
  assert.match(first, /2 of 3 ticks at 6 kW · 6 kJ short/);
  assert.match(second, /"circuit-205"/);
  assert.match(second, /0 of 3 ticks at 4 kW · 12 kJ short/);
  assert.equal(bank.charge, 12);
});

test('daylight charge previews do not spend energy or count future charge toward night coverage', () => {
  const { s, bank } = remote();
  s.tick = 219;
  bank.hp = 25;
  Object.assign(s.sites.wreck.circuits[0], { output: 10, charging: 4 });
  const html = destinationPowerDetails(s, 'wreck', 'run-1');
  assert.match(html, /Daylight · 1 tick to sunset/);
  assert.match(html, /Generation<\/dt><dd>10 kW/);
  assert.match(html, /6 \/ 6 kW/);
  assert.match(html, /12 \/ 120 kJ/);
  assert.match(html, /Charge preview<\/dt><dd>4 kW/);
  assert.match(html, /0 of 80 ticks at 6 kW · Discharge rate too low/);
  assert.equal(bank.charge, 12);
});

test('returned trips and standing orders have distinct collapsed reports that follow the live destination', () => {
  const { s } = remote(), crewIds = s.crew.slice(0, 2).map(c => c.id);
  const order = { site: 'wreck', crewIds, targets: { alloy: 2 }, homeReserve: { alloy: 5 }, interval: 60, enabled: true };
  assert.equal(executeAction(s, 'supply.policy.configure', order, 'player').ok, true);
  s.supplyRun = { id: 'supply-1', site: 'wreck', crewIds, phase: 'complete', items: { alloy: 1 }, returnedAt: 295 };
  const run = supplyRunDetails(s), policy = supplyPolicyDetails(s);
  assert.match(run, /<details data-panel-key="destination-power-run-supply-1" data-destination-power>/);
  assert.match(policy, /<details data-panel-key="destination-power-policy-[^"]+" data-destination-power>/);
  for (const html of [run, policy]) {
    assert.match(html, />Destination power<\/summary>/);
    assert.match(html, /Crew present 0/);
  }
  s.tick = 299;
  assert.match(supplyRunDetails(s), /Sunrise next tick/);
  assert.match(supplyPolicyDetails(s), /Sunrise next tick/);
});
