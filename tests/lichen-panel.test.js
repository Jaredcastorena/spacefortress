import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { floraDetails } from '../src/flora-panels.js';
import { jobDetails } from '../src/crew-panels.js';

const target = { site: 'surface', x: 10, y: 15, z: 0 };
function fixture() {
  const s = createGame(74219, { regionSchema: 2 }), site = s.sites.surface;
  const tile = at(site, target.x, target.y);
  tile.flora = { lichen: { origin: 'native', generation: 'native', biomass: 80, harvests: 0 } };
  return { s, tile, render: () => floraDetails(s, site, tile) };
}

test('the folded lichen control explains cutting, grazing and recycling at exactly 80 biomass', () => {
  const { s, render } = fixture(), before = JSON.stringify(s), html = render();
  assert.ok(JSON.stringify(s) === before);
  assert.match(html, /<details data-lichen-cut[^>]*data-generation="native">/);
  assert.doesNotMatch(html, /<details data-lichen-cut[^>]*\bopen\b|data-action="gather"/);
  assert.match(html, /Cut lichen · Ready/);
  assert.match(html, /Cut 60 biomass for 1 waste left here.*80 biomass and 12 Production work.*20 biomass/);
  assert.match(html, /Grazers.*interrupt.*recycler turns 1 waste and 0\.25 water into 0\.25 fertilizer/);
  assert.match(html, /data-action="cutLichen" data-simulation-action="job.order"/);
  assert.doesNotMatch(html, /data-action="cutLichen"[^>]*disabled/);
});

test('insufficient biomass, a competing job and missing crew explain a disabled cut', () => {
  const { s, tile, render } = fixture();
  function blocked(reason) {
    const html = render();
    assert.match(html, /data-action="cutLichen"[^>]*disabled/);
    assert.ok(html.includes(`data-cut-reason="${reason}"`));
  }
  tile.flora.lichen.biomass = 79;
  blocked('low_biomass');
  tile.flora.lichen.biomass = 80;
  s.jobs.push({ ...target, kind: 'build' });
  blocked('claimed');
  s.jobs.pop();
  s.crew = [];
  blocked('unreachable');
});

test('ordered cuts show progress, escaped blockers, cancellation and a crew job label', () => {
  const { s, tile, render } = fixture();
  const result = executeAction(s, 'job.order', { ...target, kind: 'cutLichen' }, 'player');
  assert.ok(result.ok, result.message);
  const job = s.jobs.find(j => j.id === result.job);
  assert.match(render(), /Lichen cutting · 0% · Awaiting worker/);
  job.remaining = 6;
  job.worker = s.crew[0].id;
  s.crew[0].name = '<crew>';
  job.blockedReason = '<route>';
  const html = render();
  assert.match(html, /Lichen cutting · 50% · &lt;crew&gt; · &lt;route&gt;/);
  assert.match(html, /data-action="cutLichen"[^>]*disabled/);
  assert.match(html, /data-cut-reason="pending"/);
  assert.ok(html.includes(`data-action="cancel" data-job="${job.id}" data-simulation-action="job.cancel"`));
  assert.match(jobDetails(job), /Lichen cutting/);
  tile.flora.lichen.biomass = 75;
  assert.match(render(), /Wait for at least 80 biomass/);
});

test('the inspector rejects stale controls and submits one shared cut without harvesting on click', () => {
  const { s, tile } = fixture(), calls = [], results = [];
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const source = app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;'));
  const inspector = { contains: () => true }, selected = { ...target }, deckView = { matches: () => true, z: 0 };
  const panel = { open: true, dataset: { site: 'surface', x: '10', y: '15', z: '0', generation: 'native' },
    querySelector: () => ({ focus() {} }) };
  const button = { dataset: { action: 'cutLichen' }, closest: () => panel };
  const context = { $: () => inspector, deckView, inspectorView: {}, inspectorOwner: null,
    inspectorLichen: tile.flora.lichen, inspectorPress: null, state: s, siteId: 'surface', selected, at,
    executeAction(state, id, args, source) {
      calls.push({ id, args: { ...args }, source });
      return executeAction(state, id, { ...args }, source);
    }, result: r => results.push(r) };
  runInNewContext(source, context);
  const click = () => inspector.onclick({ target: { closest: () => button } });
  click();
  context.inspectorOwner = s;
  for (const [object, key, stale] of [[selected, 'x', 11], [selected, 'site', 'wreck'], [deckView, 'z', 1],
    [panel, 'open', false], [button, 'disabled', true], [panel.dataset, 'generation', 'old'],
    [tile.flora, 'lichen', { ...tile.flora.lichen }]]) {
    const old = object[key];
    object[key] = stale;
    click();
    object[key] = old;
  }
  assert.equal(calls.length, 0);
  const before = JSON.stringify(tile);
  click();
  assert.deepEqual(calls, [{ id: 'job.order', args: { ...target, kind: 'cutLichen' }, source: 'player' }]);
  assert.ok(results[0].ok, results[0].message);
  assert.equal(JSON.stringify(tile), before);
});
