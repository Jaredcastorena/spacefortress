import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { cabinPlan } from '../src/cabin.js';
import { cabinDetails, residentDetails } from '../src/outpost-panels.js';

test('a fresh wreck offers one folded shell plan with live cost, route and a separate full build list', () => {
  const state = createGame(74219), before = JSON.stringify(state);
  const shell = cabinPlan(state, 'wreck');
  assert.equal(shell.stage, 'shell');
  assert.equal(shell.status, 'ready');
  const { cost, placements, steps } = shell.proposal, html = residentDetails(state, 'wreck');
  assert.match(html, /Residents & habitat[\s\S]*<details data-panel-key="cabin-wreck" data-cabin-plan/);
  assert.match(html, />Two-crew cabin · Shell<\/summary>/);
  assert.doesNotMatch(html, /<details[^>]*\sopen\b/);
  assert.ok(html.includes(`<dt>Stage cost</dt><dd>${cost.alloy} alloy`));
  assert.ok(html.includes(`<dt>Dock to entry</dt><dd>${steps} step`));
  assert.ok(html.includes(`>Build sites · ${placements.length}</summary>`));
  const list = html.match(/data-cabin-placements>([\s\S]*?)<\/details>/)[1];
  assert.equal(list.match(/<dt>/g)?.length, placements.length);
  for (const { x, y, z } of placements) assert.ok(list.includes(`<dd>${x}, ${y} · Z ${z}</dd>`));
  assert.match(list, /Pressure door/);
  assert.match(list, /Solar array/);
  assert.match(html, /return here to plan two bunks/);
  assert.equal(html.match(/data-simulation-action="construction\.cabin\.plan"/g)?.length, 1);
  assert.doesNotMatch(residentDetails(state, 'surface'), /data-cabin-plan/);
  assert.ok(JSON.stringify(state) === before);
});

test('equipment lists the outside foundation, commissioning checks and night power limits', () => {
  const placements = ['bunk', 'bunk', 'climate', 'scrubber', 'gasVent', 'gasTank', 'gasPipe', 'cable']
    .map((building, x) => ({ building, x, y: 6, z: 0, floor: building === 'gasTank' }));
  const html = cabinDetails('wreck', {
    stage: 'equipment', status: 'ready', anchor: { x: 2, y: 6, z: 0 }, message: 'Shell complete.',
    proposal: { key: 'equipment "A"', cost: { alloy: 30, components: 4 }, steps: 1, placements },
  });
  assert.match(html, /30 alloy, 4 components/);
  assert.match(html, /Gas supply tank \+ floor/);
  assert.match(html, /<dd>1 step<\/dd>/);
  assert.match(html, /data-cabin-proposal="equipment &quot;A&quot;"/);
  assert.match(html, />Plan cabin equipment<\/button>/);
  assert.match(html, /check pressure, temperature and supplies/);
  assert.match(html, /7 kW.*8 kW.*no breathing mix or batteries.*night power/);
});

test('unsupported sites omit the panel and inactive stages never offer construction', () => {
  assert.equal(cabinDetails('surface', null), '');
  for (const status of ['blocked', 'pending', 'installed']) {
    const stage = status === 'installed' ? 'complete' : 'shell';
    const html = cabinDetails('wreck', { stage, status, anchor: null, message: 'Check <site>', proposal: null });
    assert.match(html, /Check &lt;site&gt;/);
    assert.doesNotMatch(html, /data-action="cabin-plan"|data-cabin-placements|data-cabin-proposal/);
  }
});

test('the inspector guards stale views, restores summary focus and queues only the displayed stage', () => {
  const state = createGame(74219), shell = cabinPlan(state, 'wreck'), requests = [], results = [];
  const key = residentDetails(state, 'wreck').match(/data-cabin-proposal="([^"]+)"/)[1]
    .replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  let focused = false;
  const panel = { dataset: { site: 'wreck', cabinStatus: 'ready' }, querySelector: () => ({ focus() { focused = true; } }) };
  const button = { dataset: { action: 'cabin-plan', site: 'wreck', cabinProposal: key }, closest: () => panel };
  const inspector = { contains: () => true }, context = {
    $: () => inspector, deckView: { matches: () => true }, inspectorView: {}, inspectorOwner: null,
    state, siteId: 'wreck', inspectorPress: null, result: r => results.push(r),
    executeAction: (s, id, args, source) => {
      requests.push({ id, args: { ...args }, source });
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
  panel.dataset.site = 'elsewhere';
  click();
  assert.equal(requests.length, 0);
  panel.dataset.site = 'wreck';
  click();
  assert.deepEqual(requests, [{ id: 'construction.cabin.plan', args: { site: 'wreck', proposal: shell.proposal.key }, source: 'player' }]);
  assert.equal(results[0].ok, true);
  assert.equal(focused, true);
  assert.doesNotMatch(residentDetails(state, 'wreck'), /data-action="cabin-plan"/);
  click();
  assert.equal(results[1].ok, false, 'the planner rejects the outdated shell proposal');
});
