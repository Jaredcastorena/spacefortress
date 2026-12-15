import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { expeditionDetails } from '../src/expedition-panels.js';
import { currentOutpost } from './helpers/current-outpost.js';

const report = (s, site = 'wreck') => expeditionDetails(s, site)
  .match(/<details data-panel-key="debris-cover"[^>]*>[\s\S]*?<\/details>/)?.[0];

test('preflight preserves the visible countdown and folds one global opt-in under it', () => {
  const s = createGame(74219);
  s.tick = 64;
  const before = JSON.stringify(s), html = expeditionDetails(s, 'wreck'), details = report(s);
  assert.match(html, /<dt>Next debris pass<\/dt><dd>1s<\/dd>/);
  assert.equal(html.match(/data-action="debris-cover"/g)?.length, 1);
  assert.doesNotMatch(details, /<details[^>]* open|Route estimates/);
  assert.match(details, /Debris cover · Off/);
  assert.match(details, /data-simulation-action="expedition\.debris_cover" data-enabled="true" aria-pressed="false"/);
  assert.match(details, /all debris sites/);
  assert.match(details, /construction deadlines/);
  assert.equal(report(s, 'solar'), undefined);
  assert.equal(report(s, 'comet'), undefined);
  assert.equal(JSON.stringify(s), before);
  s.tick = 65;
  assert.match(expeditionDetails(s, 'wreck'), /<dt>Next debris pass<\/dt><dd>65s<\/dd>/);
});

test('the same policy applies at generated sites and shows no former visitors on the flight home', () => {
  const s = currentOutpost('returning');
  const outcrop = Object.keys(s.sites).find(id => id.startsWith('outcrop-'));
  assert.ok(outcrop);
  assert.equal(executeAction(s, 'expedition.debris_cover', { enabled: true }, 'player').ok, true);
  for (const id of ['wreck', outcrop]) {
    assert.match(report(s, id), /Debris cover · On/);
    assert.match(report(s, id), /data-enabled="false" aria-pressed="true"/);
    assert.doesNotMatch(report(s, id), /Route estimates/);
  }
});

test('working visitors show estimated routes or current cover without changing their orders', () => {
  const s = currentOutpost();
  const docked = s.crew.find(c => c.id === 'crew-4');
  Object.assign(docked, { x: 4, y: 11, name: '<Reef>' });
  assert.equal(executeAction(s, 'expedition.debris_cover', { enabled: true }, 'player').ok, true);
  const before = JSON.stringify(s), details = report(s);
  assert.match(details, /Route estimates · next pass at tick 65/);
  assert.match(details, /data-entity="crew-4">&lt;Reef&gt;<\/dt><dd>At the dock/);
  assert.match(details, /data-entity="crew-2">[^<]+<\/dt><dd>\d+ steps? to dock · cover check in \d+s/);
  assert.equal(JSON.stringify(s), before);
  s.mission.returnCrew = ['crew-4'];
  assert.doesNotMatch(report(s), /data-entity="crew-2"/);
});

test('inspector rejects stale and disabled toggles and sends only the global boolean via the shared player action', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const source = app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;'));
  const state = createGame(74219), inspector = { contains: () => true }, requests = [];
  const context = { $: () => inspector, deckView: { matches: () => true }, inspectorView: {}, state,
    siteId: 'wreck', inspectorOwner: null, inspectorPress: null,
    executeAction: (s, id, args, source) => {
      requests.push({ id, args: { ...args }, source });
      return executeAction(s, id, { ...args }, source);
    }, result: r => assert.equal(r.ok, true) };
  vm.runInNewContext(source, context);
  const panel = { dataset: { site: 'wreck' } };
  const button = { dataset: { action: 'debris-cover', enabled: 'true' }, closest: () => panel };
  const click = () => inspector.onclick({ target: { closest: () => button } });
  click();
  context.inspectorOwner = state;
  button.disabled = true;
  click();
  button.disabled = false;
  panel.dataset.site = 'other';
  click();
  assert.equal(requests.length, 0);
  panel.dataset.site = 'wreck';
  click();
  click();
  assert.deepEqual(requests, [{ id: 'expedition.debris_cover', args: { enabled: true }, source: 'player' }]);
  button.dataset.enabled = 'false';
  click();
  assert.equal(requests.length, 2);
  assert.equal(Object.hasOwn(state, 'debrisCover'), false);
});
