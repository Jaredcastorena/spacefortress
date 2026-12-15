import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, order, cancelJob } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { updateExtractionOrders } from '../src/extraction-orders.js';
import { createExtractionOrderDrafts, extractionOrderDetails } from '../src/extraction-order-panels.js';

function fixture() {
  const s = createGame(132, { regionSchema: 2 }), site = s.sites.surface;
  const drafts = createExtractionOrderDrafts();
  function act(id, args) {
    const r = executeAction(s, id, args, 'player');
    assert.ok(r.ok, r.message);
    return r;
  }
  function source(x, priority, stock = { resource: 'ice', target: 9 }) {
    const tile = at(site, x, 15);
    Object.assign(tile, { terrain: 'ground', building: null, deposit: { resource: stock.resource, remaining: 12 } });
    const location = { site: site.id, x, y: tile.y, z: 0 };
    const draft = () => drafts.current(s, site.id, x, tile.y);
    const render = () => extractionOrderDetails(s, site.id, tile, draft());
    const configure = args => act('extraction.configure', { ...location, ...args });
    const saved = configure({ mode: 'stock', priority, stock });
    const pause = () => act('extraction.enable', { order: saved.order, enabled: false });
    return { tile, draft, render, configure, pause };
  }
  return { s, source };
}

test('matching targets show saved priorities and ready competitors in the folded repeat panel', () => {
  const { s, source } = fixture(), low = source(10, 1);
  source(11, 5);
  source(12, 3);
  source(13, 5, { resource: 'ice', target: 10 });
  const before = JSON.stringify(s), html = low.render();
  assert.ok(JSON.stringify(s) === before);
  assert.match(html, /<details data-extraction-order-panel[^>]*>[\s\S]*data-extraction-stock-sources/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.match(html, /Saved target · 9 ice/);
  assert.match(html, /3 selected · 3 ready · 0 active · 0 depleted/);
  assert.match(html, /data-stock-candidate="true">Low · Ready if needed/);
  assert.match(html, /Highest ready<\/dt><dd>High</);
  assert.match(html, /Ready above Low<\/dt><dd>2</);
  assert.match(html, /Ties rotate.*Other orders keep their turns.*if demand remains/);
});

test('editing target and priority keeps the live group separate from the draft', () => {
  const { source } = fixture(), low = source(10, 1);
  source(11, 5);
  Object.assign(low.draft(), { dirty: true, stockTarget: '17', priority: '5' });
  const html = low.render();
  assert.match(html, /Unsaved preview · Usable ice stock: .*17 target/);
  assert.match(html, /Saved target · 9 ice/);
  assert.match(html, /2 selected · 2 ready/);
  assert.match(html, /Ready above Low<\/dt><dd>1</);
  low.configure({ mode: 'exhaust', priority: 5 });
  assert.doesNotMatch(low.render(), /data-extraction-stock-sources/);
});

test('paused and depleted sources still count as selected but lose preference', () => {
  const { source } = fixture(), high = source(10, 5), other = source(11, 3);
  high.pause();
  assert.match(high.render(), /data-stock-candidate="false">High · Paused/);
  assert.match(other.render(), /Highest ready<\/dt><dd>Normal</);
  other.tile.deposit.remaining = 0;
  const depleted = other.render();
  assert.match(depleted, /2 selected · 0 ready · 0 active · 1 depleted/);
  assert.match(depleted, /Original source depleted/);
  assert.match(depleted, /Highest ready<\/dt><dd>None</);
});

test('a paused active batch still covers demand and an idle candidate can wait', () => {
  const { s, source } = fixture(), stock = { resource: 'ice', target: 1 };
  const high = source(10, 5, stock), low = source(11, 1, stock);
  updateExtractionOrders(s, { order, cancelJob });
  high.pause();
  assert.match(high.render(), /High · Active · future batches paused/);
  const waiting = low.render();
  assert.match(waiting, /data-extraction-status="waiting_stock"/);
  assert.match(waiting, /2 selected · 1 ready · 1 active · 0 depleted/);
  assert.match(waiting, /data-stock-candidate="true">Low · Ready if needed/);
});

test('pure and pooled ore are displayed as separate source groups', () => {
  const { source } = fixture();
  const pure = source(10, 3, { resource: 'ore', target: 7, mineral: 'starfall' });
  source(11, 5, { resource: 'ore', target: 7 });
  const html = pure.render();
  assert.match(html, /Saved target · 7 pure Starfall/);
  assert.match(html, /1 selected · 1 ready/);
  assert.match(html, /Ready above Normal<\/dt><dd>0</);
});
