import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { at, createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { pestControl } from '../src/pest-control.js';
import { pestPanel, fillPestPanel, pestReport, pestWarning, pestWarningTarget } from '../src/pest-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
function landing() {
  const state = createGame(74219);
  const pest = { id: 'tibble-1', species: 'tibble', site: 'surface', x: 8, y: 10, z: 0, health: 100, fed: 30, age: 0 };
  state.creatures.push(pest);
  return { state, pest, depot: at(state.sites.surface, 8, 10) };
}

test('warning counts only living local tibbles and opens a stable depot even after the pest moves', () => {
  const { state, pest } = landing();
  state.creatures.push({ ...pest, id: 'tibble-2', health: 0 });
  assert.match(pestWarning(state, 'surface'), /data-pest-warning="surface".*>1 tibble · Pest control/);
  assert.equal(pestWarning(state, 'wreck'), '');
  assert.equal(pestWarning(state, 'universe'), '');
  pest.x = 9;
  assert.deepEqual(pestWarningTarget(state, 'surface'), { x: 8, y: 10, z: 0 });
  pest.health = 0;
  assert.equal(pestWarning(state, 'surface'), '');
  assert.equal(pestWarningTarget(state, 'surface'), null);
});

test('depots, traps and tibbles share a single folded panel and a live report only when open', () => {
  const { state, pest, depot } = landing();
  const shell = pestPanel(state, 'surface', depot);
  assert.equal(shell.match(/data-pest-control/g)?.length, 1);
  assert.doesNotMatch(shell, /\sopen\b|data-proposal/);
  const tile = { x: 9, y: 10, z: 0 };
  assert.equal(pestPanel(state, 'surface', tile), '');
  assert.match(pestPanel(state, 'surface', { ...tile, building: 'trap' }), /data-pest-control/);
  pest.x = tile.x;
  assert.match(pestPanel(state, 'surface', tile), /data-pest-control/);
  const before = JSON.stringify(state), body = { innerHTML: '' };
  const panel = { open: false, dataset: { site: 'surface' }, querySelector: () => body };
  fillPestPanel(state, 'surface', panel);
  panel.open = true;
  fillPestPanel(state, 'wreck', panel);
  assert.equal(body.innerHTML, '');
  fillPestPanel(state, 'surface', panel);
  assert.match(body.innerHTML, /data-pest-status="ready"/);
  assert.match(body.innerHTML, /3 alloy/);
  assert.match(body.innerHTML, /Reachable bait/);
  assert.match(body.innerHTML, /6 hexes.*10 ticks.*0.25 food/);
  assert.ok(JSON.stringify(state) === before);
});

test('trap condition, shared bait and a blocked proposal are visible without promising protection', () => {
  const { state } = landing();
  const report = pestControl(state, 'surface');
  const html = pestReport({ ...report, status: 'no_bait', message: 'Supply <food>.', traps: [
    { x: 3, y: 4, z: 1, bait: 0.125, inRange: 2, status: 'no_bait' },
    { x: 4, y: 4, z: 1, bait: 0, inRange: 1, status: 'broken' },
  ] });
  assert.match(html, /Supply &lt;food&gt;/);
  assert.match(html, /No reachable bait/);
  assert.match(html, /Needs repair/);
  assert.match(html, /Traps share reachable bait/);
  assert.doesNotMatch(html, /data-action="trap-plan"/);
});

test('the inspector forwards the exact site proposal, guarding owner, selection and stale plans', () => {
  const { state } = landing(), report = pestControl(state, 'surface'), html = pestReport(report);
  const tag = html.match(/<button[^>]*data-action="trap-plan"[^>]*>/)[0];
  assert.ok(html.includes(`${report.proposal.x}, ${report.proposal.y} · Z ${report.proposal.z}`));
  const proposal = tag.match(/data-proposal="([^"]+)"/)[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  const panel = { open: true, dataset: { site: 'surface', x: '8', y: '10', z: '0' }, querySelector: () => ({ focus() {} }) };
  const button = { dataset: { action: 'trap-plan', site: 'surface', proposal }, closest: () => panel };
  const inspector = { contains: () => true }, calls = [], results = [];
  const context = {
    $: () => inspector, deckView: { matches: () => true, z: 0 }, inspectorView: {}, inspectorOwner: null, inspectorPress: null,
    state, siteId: 'surface', selected: { site: 'surface', x: 8, y: 10, z: 0 },
    executeAction: (s, id, args, source) => {
      calls.push({ id, args: { ...args }, source });
      return executeAction(s, id, { ...args }, source);
    }, result: r => results.push(r),
  };
  runInNewContext(app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;')), context);
  const click = () => inspector.onclick({ target: { closest: () => button } });
  click();
  context.inspectorOwner = state;
  panel.dataset.site = 'wreck';
  click();
  panel.dataset.site = 'surface';
  context.selected.z = 1;
  click();
  assert.equal(calls.length, 0);
  context.selected.z = 0;
  click();
  assert.deepEqual(calls, [{ id: 'construction.trap.plan', args: { site: 'surface', proposal: report.proposal.key }, source: 'player' }]);
  assert.equal(results[0].ok, true);
  assert.match(pestReport(pestControl(state, 'surface')), /data-pest-status="planned"/);
  click();
  assert.equal(results[1].ok, false);
});
