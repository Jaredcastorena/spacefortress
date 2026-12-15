import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { at, createGame } from '../src/simulation.js';
import { neighbors } from '../src/geometry.js';
import { updateRooms } from '../src/atmosphere.js';
import { refreshPower } from '../src/power.js';
import { gasFeedPlans } from '../src/gas-feed.js';
import { residentDetails } from '../src/outpost-panels.js';
import { executeAction } from '../src/controls.js';

// A single empty compartment with a door to the exterior and one nearby power source.
function cabin(powered = true) {
  const s = createGame(74219), site = s.sites.wreck;
  Object.assign(at(site, 10, 8), { terrain: 'floor', building: null });
  for (const [x, y] of neighbors(10, 8)) Object.assign(at(site, x, y), { terrain: 'deck', building: 'wall', hp: 100 });
  Object.assign(at(site, 10, 9), { building: 'door', doorMode: 'auto', doorUntil: 0 });
  if (powered) Object.assign(at(site, 10, 10), { terrain: 'deck', building: 'solar', hp: 100 });
  updateRooms(site);
  refreshPower(s, site);
  return s;
}

test('no gas supply panel appears for home or an empty wreck', () => {
  const s = createGame(74219);
  for (const id of ['surface', 'wreck']) assert.doesNotMatch(residentDetails(s, id), /data-gas-feed/);
});

test('the folded resident panel quotes the real external line, including its foundation and cable', () => {
  const s = cabin(), before = JSON.stringify(s), [plan] = gasFeedPlans(s, 'wreck');
  assert.equal(plan.status, 'ready');
  const html = residentDetails(s, 'wreck');
  assert.match(html, /Residents & habitat[\s\S]*<details data-panel-key="gas-feed-wreck" data-gas-feed data-site="wreck">/);
  assert.match(html, />External gas supply · 1 room<\/summary>/);
  assert.match(html, /Compartment 10, 8 · Z 0 · Ready to plan/);
  assert.match(html, /Vent demand<\/dt><dd>2 kW/);
  assert.match(html, /Gas supply tank \+ floor/);
  assert.match(html, /Power cable/);
  assert.match(html, /Gas pipe \/ valve/);
  assert.match(html, /Regulated gas vent/);
  for (const { x, y, z } of plan.proposal.placements) assert.ok(html.includes(`<dd>${x}, ${y} · Z ${z}</dd>`));
  assert.match(html, /Total cost<\/dt><dd>13 alloy, 2 components/);
  assert.match(html, /breathing mix.*Heating and CO₂ recycling are separate/);
  assert.equal(html.match(/data-simulation-action="construction\.gas\.plan"/g)?.length, 1);
  assert.ok(JSON.stringify(s) === before, 'preview must leave the room and all supplies untouched');
});

test('a site without a power source asks for generation or storage without offering construction', () => {
  const s = cabin(false), html = residentDetails(s, 'wreck');
  assert.match(html, /Compartment 10, 8 · Z 0 · Blocked/);
  assert.match(html, /Install a generator or battery for the vent/);
  assert.doesNotMatch(html, /data-action="gas-feed-plan"|data-proposal=/);
});

test('a room without a nearby circuit reports its blocker without an actionable proposal', () => {
  const s = cabin(false), site = s.sites.wreck;
  Object.assign(at(site, 5, 10), { terrain: 'deck', building: 'solar', hp: 100 });
  refreshPower(s, site);
  const html = residentDetails(s, 'wreck');
  assert.match(html, /Compartment 10, 8 · Z 0 · Blocked/);
  assert.match(html, /nearby power circuit/);
  assert.doesNotMatch(html, /data-action="gas-feed-plan"|data-proposal=/);
});

test('the guarded inspector forwards the displayed site, room and exact proposal to the player action', () => {
  const state = cabin(), [plan] = gasFeedPlans(state, 'wreck'), calls = [], results = [];
  const html = residentDetails(state, 'wreck');
  const tag = html.match(/<button[^>]*data-action="gas-feed-plan"[^>]*>/)[0];
  const dataset = Object.fromEntries([...tag.matchAll(/data-(action|site|room|proposal)="([^"]*)"/g)]
    .map(([, key, value]) => [key, value.replaceAll('&quot;', '"').replaceAll('&amp;', '&')]));
  const panel = { dataset: { site: 'wreck' }, querySelector: () => ({ focus() {} }) };
  const row = { dataset: { gasFeedRoom: plan.room } };
  const button = { dataset, closest: selector => selector === '[data-gas-feed]' ? panel : row };
  const inspector = { contains: () => true }, context = {
    $: () => inspector, deckView: { matches: () => true }, inspectorView: {}, inspectorOwner: null,
    state, siteId: 'wreck', inspectorPress: null, result: r => results.push(r),
    executeAction: (s, id, args, source) => {
      calls.push({ id, args: { ...args }, source });
      return executeAction(s, id, { ...args }, source);
    },
  };
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  vm.runInNewContext(app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;')), context);
  const click = () => inspector.onclick({ target: { closest: () => button } });
  click();
  context.inspectorOwner = state;
  button.disabled = true;
  click();
  button.disabled = false;
  row.dataset.gasFeedRoom = 'stale';
  click();
  assert.equal(calls.length, 0);
  row.dataset.gasFeedRoom = plan.room;
  click();
  assert.deepEqual(calls, [{ id: 'construction.gas.plan', args: { site: 'wreck', room: plan.room, proposal: plan.proposal.key }, source: 'player' }]);
  assert.equal(results[0].ok, true);
  const pending = residentDetails(state, 'wreck');
  assert.match(pending, /Vent planned/);
  assert.doesNotMatch(pending, /data-action="gas-feed-plan"/);
  click();
  assert.equal(results[1].ok, false, 'the shared action rejects an obsolete offer');
});
