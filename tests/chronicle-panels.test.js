import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { CHRONICLE_KINDS, CHRONICLE_LIMIT } from '../src/chronicle.js';
import { chronicleDetails } from '../src/chronicle-panels.js';

// Synthetic ledger boundaries exercise presentation; producer/save validity has
// separate core and integration checks. Rendering must never change this input.
function fixture() {
  const s = createGame(188), [crew, second] = s.crew;
  s.tick = 100;
  const planetId = s.region.sites.surface.planetId;
  const entries = [
    ['survey', `planet:${planetId}`, 'site:surface', [crew.id], 'satellite.launched', { planetId }],
    ['discovery', 'site:wreck', 'site:wreck', [], 'world.sector.prepared', { planetId, x: 3, y: 4 }],
    ['arrival', 'site:wreck', 'site:wreck', [crew.id, second.id], 'expedition.arrived', { from: 'site:surface', to: 'site:wreck', route: 'surface-wreck' }],
    ['settlement', 'site:wreck', 'site:wreck', [crew.id], 'outpost.residents.changed', { residents: [crew.id] }],
    ['recruitment', second.id, 'site:surface', [second.id], 'crew.arrived', { offer: 'recruit-offer-1' }],
    ['death', second.id, 'site:surface', [second.id], 'crew.death.recorded', { tile: 'tile:surface:0:8:10' }],
    ['contact', 'trade-visit-1', 'site:surface', [], 'trade.contacted', { faction: 'faction:tether-exchange' }],
    ['trade', 'trade-exchange-1', 'site:surface', [crew.id], 'trade.exchanged', { faction: 'faction:tether-exchange', visit: 'trade-visit-1', offer: 'components', cost: { alloy: 4 }, output: { components: 2 } }],
  ].map(([kind, subject, site, actors, event, details], i) => ({ id: `chronicle-${i + 1}`, tick: i + 1, kind, subject, site, actors, event, details }));
  s.chronicle = { schema: 1, startedAt: 1, nextSequence: 9, dropped: 0, counts: Object.fromEntries(Object.keys(CHRONICLE_KINDS).map(kind => [kind, 1])), firstVisits: { 'site:wreck': { id: 'chronicle-3', tick: 3 } }, deaths: { [second.id]: { id: 'chronicle-6', tick: 6 } }, entries };
  return s;
}

const rows = html => [...html.matchAll(/data-chronicle-entry="([^"]+)"/g)].map(match => match[1]);

test('world history starts collapsed and distinguishes missing prior history from an empty filter', () => {
  const s = createGame(188), before = JSON.stringify(s), html = chronicleDetails(s);
  assert.match(html, /^<details data-chronicle><summary>World history · 0 recorded/);
  assert.doesNotMatch(html, /<details[^>]* open|data-simulation-action|data-action=/);
  assert.match(html, /No milestones recorded yet\. Earlier events are unavailable/);
  assert.match(html, /0 retained · 0 older entries omitted · newest 256 kept/);
  assert.equal(JSON.stringify(s), before);
});

test('all supported milestone kinds render newest first with stable entity and event references', () => {
  const s = fixture(), before = JSON.stringify(s), html = chronicleDetails(s);
  assert.deepEqual(rows(html), ['chronicle-8', 'chronicle-7', 'chronicle-6', 'chronicle-5', 'chronicle-4', 'chronicle-3', 'chronicle-2', 'chronicle-1']);
  for (const entry of s.chronicle.entries) {
    assert.ok(html.includes(`data-kind="${entry.kind}"`));
    assert.ok(html.includes(`data-event="${entry.event}"`));
    assert.ok(html.includes(`data-entity="${entry.subject}"`));
  }
  assert.match(html, /First recorded arrival/);
  assert.match(html, /History begins at tick 1\. Earlier milestones are unavailable/);
  assert.match(html, /Deaths use their recognition time; resident assignments do not prove sustained habitation/);
  assert.match(html, /Tether Exchange/);
  assert.match(html, /4 alloy paid for 2 components/);
  assert.match(html, /8 matching retained milestones/);
  assert.equal(JSON.stringify(s), before);
});

test('site, crew and kind filters intersect without changing durable totals or colony state', () => {
  const s = fixture(), before = JSON.stringify(s), actor = s.crew[0].id;
  assert.deepEqual(rows(chronicleDetails(s, { site: 'site:wreck' })), ['chronicle-4', 'chronicle-3', 'chronicle-2']);
  assert.deepEqual(rows(chronicleDetails(s, { actor })), ['chronicle-8', 'chronicle-4', 'chronicle-3', 'chronicle-1']);
  const html = chronicleDetails(s, { site: 'site:wreck', actor, kind: 'arrival' });
  assert.deepEqual(rows(html), ['chronicle-3']);
  assert.match(html, /World history · 8 recorded/);
  assert.match(html, /1 matching retained milestone · newest first/);
  assert.match(html, /value="site:wreck" selected/);
  assert.ok(html.includes(`value="${actor}" selected`));
  assert.match(html, /value="arrival" selected/);
  assert.match(chronicleDetails(s, { site: 'site:wreck', kind: 'trade' }), /No retained milestones match these filters/);
  assert.equal(JSON.stringify(s), before);
});

test('pruned history reports all-time counts while showing every matching retained entry', () => {
  const s = fixture(), prototype = s.chronicle.entries[6];
  s.tick = 400;
  s.chronicle.entries = Array.from({ length: CHRONICLE_LIMIT }, (_, i) => ({ ...prototype, id: `chronicle-${145 + i}`, tick: 145 + i, subject: `trade-visit-${145 + i}` }));
  s.chronicle.nextSequence = 401; s.chronicle.dropped = 144;
  s.chronicle.counts = Object.fromEntries(Object.keys(CHRONICLE_KINDS).map(kind => [kind, kind === 'contact' ? 400 : 0]));
  s.chronicle.firstVisits = {}; s.chronicle.deaths = {};
  const html = chronicleDetails(s);
  assert.match(html, /World history · 400 recorded/);
  assert.match(html, /256 retained · 144 older entries omitted/);
  assert.equal(rows(html).length, CHRONICLE_LIMIT);
  assert.equal(rows(html)[0], 'chronicle-400'); assert.equal(rows(html).at(-1), 'chronicle-145');
  assert.match(html, new RegExp(`${CHRONICLE_KINDS.contact.label} 400`));
});

test('original crew, site, planet and fallback labels are escaped in content and filters', () => {
  const s = fixture(), planetId = s.region.sites.surface.planetId;
  s.region = structuredClone(s.region);
  s.crew[0].name = '<img src=x onerror="oops"> & crew';
  s.region.sites.surface.name = '<script>site</script>';
  s.region.planets[planetId].name = 'Planet <b>name</b>';
  const html = chronicleDetails(s);
  assert.doesNotMatch(html, /<img|<script|<b>/);
  assert.match(html, /&lt;img src=x onerror=&quot;oops&quot;&gt; &amp; crew/);
  assert.match(html, /&lt;script&gt;site&lt;\/script&gt;/);
  assert.match(html, /Planet &lt;b&gt;name&lt;\/b&gt;/);
});
