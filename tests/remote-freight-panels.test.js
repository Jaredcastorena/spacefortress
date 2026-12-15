import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { freightDetails } from '../src/outpost-panels.js';
import { currentOutpost } from './helpers/current-outpost.js';

const draft = { load: { items: { alloy: 1 }, resource: 'alloy', amount: 1 } };
const loadButton = html => html.match(/<button\b[^>]*data-action="freight-load"[^>]*>/)?.[0];

test('home and remote freight manifests remain collapsed and address the selected berth', () => {
  for (const [s, site] of [[createGame(), 'surface'], [currentOutpost(), 'wreck']]) {
    const before = JSON.stringify(s), html = freightDetails(s, site, draft);
    assert.ok(html.includes(`<details data-panel-key="freight-${site}-load">`));
    const button = loadButton(html);
    assert.ok(button?.includes(`data-site="${site}"`));
    assert.doesNotMatch(button, /disabled/);
    assert.equal(JSON.stringify(s), before);
  }
});

test('remote freight keeps the local draft visible while an absent, leaving or damaged ship blocks submission', () => {
  for (const change of [
    s => { s.mission = null; },
    s => { s.mission.phase = 'boarding'; },
    s => { s.departure = { site: 'comet', stage: 'boarding' }; },
    s => { s.sites.wreck.tiles.find(t => t.building === 'dock').hp = 0; },
  ]) {
    const s = currentOutpost(); change(s);
    const before = JSON.stringify(s), html = freightDetails(s, 'wreck', draft);
    assert.ok(html.includes('alloy · 1'));
    assert.match(loadButton(html), /disabled/);
    assert.equal(JSON.stringify(s), before);
  }
});

test('a remote empty manifest cannot submit an empty shipment', () => {
  const html = freightDetails(currentOutpost(), 'wreck');
  assert.match(loadButton(html), /disabled/);
  assert.ok(html.includes('No materials selected.'));
});
