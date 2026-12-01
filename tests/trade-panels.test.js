import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame, serialize, cancelJob } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { contactTrader, updateTrade, tradeStatus, TRADE } from '../src/trade.js';
import { tradeDetails, restoreTradeFocus } from '../src/trade-panels.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const pad = s => s.sites.surface.tiles.find(t => t.building === 'shuttle' && (t.z ?? 0) === 0);
function visiting() {
  const s = createGame(251);
  assert.equal(contactTrader(s).ok, true);
  s.tick = s.trade.visitor.arrivesAt;
  updateTrade(s, cancelJob);
  assert.equal(tradeStatus(s).phase, 'visiting');
  return s;
}

test('trade panel starts collapsed at home and previews never initialize trade or alter state', () => {
  const s = createGame(251), before = serialize(s);
  const html = tradeDetails(s);
  assert.match(html, /<details data-panel-key="trade" data-trade><summary/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.match(html, /Trading · Contact merchants/);
  assert.match(html, /Tether Exchange · reputation 0/);
  assert.match(html, /3 completed exchanges until purchases cost 1 less alloy/);
  assert.match(html, /data-action="trade-contact" data-simulation-action="trade.contact"/);
  assert.equal(tradeDetails(s, 'wreck'), '');
  assert.equal(tradeDetails(s, 'universe'), '');
  assert.equal(serialize(s), before);
  assert.equal(Object.hasOwn(s, 'trade'), false);
  assert.match(app, /\$\{tradeDetails\(state\)\}/);
});

test('trade panel shows arrival holding and cooldown without contact or order buttons', () => {
  const s = createGame(251);
  assert.equal(contactTrader(s).ok, true);
  let html = tradeDetails(s);
  assert.match(html, /Merchant inbound/);
  assert.match(html, /Arrival in 30s/);
  assert.doesNotMatch(html, /data-action="trade-(contact|order)"/);
  s.tick = s.trade.visitor.arrivesAt;
  pad(s).hp = 0;
  updateTrade(s, cancelJob);
  const before = serialize(s);
  html = tradeDetails(s);
  assert.match(html, /Holding for a usable pad · diverts in 120s/);
  assert.match(html, /data-trade-blocked/);
  assert.equal(serialize(s), before);
  s.tick = s.trade.visitor.deadline;
  updateTrade(s, cancelJob);
  html = tradeDetails(s);
  assert.match(html, /Next contact in 300s/);
  assert.match(html, /Merchant diverted · tick/);
  assert.doesNotMatch(html, /data-action="trade-(contact|order)"/);
});

test('visiting trade panel shows finite offers and actual delivered payment before work', () => {
  const s = visiting();
  let html = tradeDetails(s);
  assert.match(html, /Departs in 240s/);
  assert.match(html, /Give 4 alloy · receive 2 components/);
  assert.match(html, /6 components left aboard/);
  assert.match(html, /Give 8 alloy · receive 1 power cell/);
  assert.match(html, /data-action="trade-order" data-offer="components" data-simulation-action="trade.order"/);
  assert.equal(executeAction(s, 'trade.order', { offer: 'components' }, 'player').ok, true);
  const status = tradeStatus(s), before = serialize(s);
  html = tradeDetails(s);
  assert.ok(html.includes(`data-trade-pending="${status.pending.id}"`));
  assert.match(html, /alloy payment at pad<\/dt><dd>0 \/ 4/);
  assert.match(html, /Exchange work<\/dt><dd>0% complete/);
  assert.match(html, /Received goods are left at the pad for hauling/);
  assert.match(html, /data-action="trade-order"[^>]*disabled/);
  assert.ok(html.includes(`data-action="cancel" data-job="${status.pending.id}" data-simulation-action="job.cancel"`));
  assert.equal(serialize(s), before);
});

test('trade panel retains completed history and earned pricing after a visitor leaves', () => {
  const s = visiting();
  // Display fixture isolates history presentation from core exchange mechanics.
  s.trade.reputation = TRADE.discountAfter;
  s.trade.history = Array.from({ length: 6 }, (_, index) => ({ id: `exchange-${index + 1}`, tick: index + 1, offer: 'components', cost: { alloy: 4 }, output: { components: 2 } }));
  let html = tradeDetails(s);
  assert.match(html, /Trusted purchase prices: each purchase costs 1 less alloy/);
  assert.match(html, /Give 3 alloy · receive 2 components/);
  assert.match(html, /Completed exchanges · 6/);
  assert.match(html, /Showing the latest 5 exchanges/);
  assert.match(html, /Tick 6 · gave 4 alloy · received 2 components/);
  assert.doesNotMatch(html, /Tick 1 ·/);
  s.tick = s.trade.visitor.expiresAt;
  updateTrade(s, cancelJob);
  html = tradeDetails(s);
  assert.match(html, /Merchant departed · tick/);
  assert.match(html, /Completed exchanges · 6/);
  assert.match(html, /Next contact in 300s/);
});

test('actual trade clicks dispatch one shared command with the player source and preserve selection', () => {
  const source = app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;'));
  const state = {}, selected = null, inspector = { contains: () => true }, requests = [], results = [];
  const context = { $: () => inspector, deckView: { matches: () => true }, inspectorView: {}, state, selected,
    executeAction: (s, id, args, source) => { requests.push({ s, id, args: { ...args }, source }); return { ok: true }; },
    result: r => results.push(r) };
  vm.runInNewContext(source, context);
  inspector.onclick({ target: { closest: () => ({ dataset: { action: 'trade-contact' } }) } });
  inspector.onclick({ target: { closest: () => ({ dataset: { action: 'trade-order', offer: 'components' } }) } });
  inspector.onclick({ target: { closest: () => ({ dataset: { action: 'trade-order', offer: 'export-food' } }) } });
  assert.deepEqual(requests, [
    { s: state, id: 'trade.contact', args: {}, source: 'player' },
    { s: state, id: 'trade.order', args: { offer: 'components' }, source: 'player' },
    { s: state, id: 'trade.order', args: { offer: 'export-food' }, source: 'player' },
  ]);
  assert.equal(results.length, 3);
  assert.equal(context.selected, selected);
});

test('exports show give and receive quantities, shared finite payout and unchanged trusted export rates', () => {
  const s = visiting();
  s.trade.reputation = TRADE.discountAfter;
  const before = serialize(s), html = tradeDetails(s);
  assert.match(html, /data-trade-direction="buy"><h3>Buy supplies/);
  assert.match(html, /data-trade-direction="sell"><h3>Sell surplus/);
  assert.match(html, /Merchant export payout: 12 alloy left aboard/);
  for (const [offer, give, receive] of [['food', '4 food', '3 alloy'], ['ore', '6 ore', '3 alloy'], ['ice', '4 ice', '2 alloy']]) {
    assert.match(html, new RegExp(`Give ${give} · receive ${receive}`));
    assert.match(html, new RegExp(`data-action="trade-order" data-offer="export-${offer}"[^>]*>Sell ${give}`));
  }
  assert.match(html, /Export payments stay the same/);
  assert.match(html, /Food exports require fresh portions/);
  assert.equal(serialize(s), before);
  // Presentation fixture: inspect a merchant with only enough remaining alloy for ice.
  s.trade.visitor.stock.alloy = 2;
  const depleted = tradeDetails(s);
  assert.match(depleted, /Merchant export payout: 2 alloy left aboard/);
  assert.match(depleted, /data-offer="export-food"[^>]*disabled/);
  assert.match(depleted, /data-offer="export-ore"[^>]*disabled/);
  assert.doesNotMatch(depleted, /data-offer="export-ice"[^>]*disabled/);
});

test('classic visitors display no invented export payout and keep exports unavailable', () => {
  const s = visiting();
  // Presentation fixture has the original visitor shape, with no new cargo or catalog.
  delete s.trade.visitor.catalog;
  s.trade.visitor.stock = { components: 6, cells: 2 };
  s.trade.visitor.received = { alloy: 0 };
  const before = serialize(s), html = tradeDetails(s);
  assert.match(html, /This merchant buys no colony exports/);
  assert.doesNotMatch(html, /Merchant export payout:/);
  for (const resource of ['food', 'ore', 'ice']) {
    const button = html.match(new RegExp(`<button[^>]*data-offer="export-${resource}"[^>]*>`));
    if (button) assert.match(button[0], /disabled/);
  }
  assert.equal(serialize(s), before);
});

test('food export payment shows fresh replacement needs and generic received goods', () => {
  const s = visiting();
  assert.equal(executeAction(s, 'trade.order', { offer: 'export-food' }, 'player').ok, true);
  const job = s.jobs.find(job => job.kind === 'trade');
  // Presentation fixture isolates replacement display from delivery/aging integration.
  job.materials.food = 2;
  job.missingFood = 2;
  job.foodSpoiled = 2;
  const before = serialize(s), html = tradeDetails(s);
  assert.match(html, /food payment at pad<\/dt><dd>2 \/ 4/);
  assert.match(html, /Fresh food replacements needed<\/dt><dd data-trade-food-replacement>2/);
  assert.match(html, /Food spoiled during delivery<\/dt><dd>2/);
  assert.match(html, /Received goods are left at the pad for hauling/);
  assert.doesNotMatch(html, /Purchased stock|alloy payment at pad/);
  assert.equal(serialize(s), before);
});

test('trade refresh preserves expansion and restores focus to an available control or summary', () => {
  const focused = [], control = (key, disabled = false) => ({ dataset: { tradeFocus: key }, disabled, focus: options => focused.push({ key, options }) });
  const summary = control('summary'), order = control('offer:components');
  let controls = [summary, order];
  const inspector = { querySelectorAll: () => controls };
  restoreTradeFocus(inspector, 'offer:components');
  assert.deepEqual(focused.pop(), { key: 'offer:components', options: { preventScroll: true } });
  order.disabled = true;
  restoreTradeFocus(inspector, 'offer:components');
  assert.equal(focused.pop().key, 'summary');
  controls = [summary];
  restoreTradeFocus(inspector, 'cancel');
  assert.equal(focused.pop().key, 'summary');
  restoreTradeFocus(inspector, null);
  assert.equal(focused.length, 0);
  assert.match(app, /openPanels\.get\(details\.dataset\.panelKey\)/);
  assert.match(app, /nextInspectorKey===inspectorKey\?document\.activeElement\.dataset\?\.tradeFocus:null/);
  assert.match(app, /restoreTradeFocus\(\$\('inspector'\), tradeFocus\)/);
});
