import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { extract, add } from '../src/inventory.js';
import { planetDefinitions, siteDefinition } from '../src/region.js';
import { sectorWorld, sectorDefinition, sectorSiteId } from '../src/sector-sites.js';
import { createSectorSite } from '../src/sector-generation.js';
import { onwardRoute, onwardStatus } from '../src/onward-travel.js';
import { onwardDetails, restoreOnwardFocus } from '../src/onward-panels.js';
import { expeditionDetails, missionStatus } from '../src/expedition-panels.js';
import { currentOutpost } from './helpers/current-outpost.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const target = s => Object.keys(s.sites).find(id => id.startsWith('outcrop-'));
const routeSection = (html, id) => html.match(new RegExp(`<section data-onward-destination="${id}">([\\s\\S]*?)</section>`))?.[1];
function field(supplied = false) {
  // This synthetic mission tests presentation only. All optional loaded freight
  // is transferred from finite home stock; paid journeys have separate checks.
  const s = currentOutpost();
  if (supplied) {
    const status = onwardStatus(s, target(s));
    const stock = s.sites.surface.tiles.find(t => t.x === 8 && t.y === 10).stock;
    const parcel = extract(stock, status.missing);
    assert.ok(parcel);
    add(s.shuttle.freight, parcel);
    assert.equal(onwardStatus(s, target(s)).ok, true);
  }
  return s;
}

test('direct travel is collapsed at the current remote site and its full preview is pure', () => {
  const s = field(), to = target(s), before = JSON.stringify(s), route = onwardRoute(s, 'wreck', to);
  const html = onwardDetails(s, 'wreck'), section = routeSection(html, to);
  assert.match(html, /<details data-panel-key="onward-wreck" data-onward><summary/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.ok(section.includes(`${route.travel}s · ${route.fuel} fuel`));
  assert.match(section, /Consumed at departure/);
  assert.match(section, /Fuel kept for home recall/);
  assert.match(section, /data-onward-status="missing_supplies"/);
  assert.match(section, /data-onward-missing>[^<]*food/);
  assert.match(section, /data-action="onward"[^>]*disabled/);
  assert.doesNotMatch(html, /data-onward-destination="(?:surface|wreck)"/);
  assert.equal(onwardDetails(s, to), '');
  assert.equal(onwardDetails(s, 'surface'), '');
  assert.equal(onwardDetails(createGame(12), 'surface'), '');
  assert.equal(JSON.stringify(s), before, 'rendering must preserve RNG, identities, stock and mission');
});

test('loaded freight contributions enable direct travel while a locked route makes no supply claim', () => {
  const s = field(true), to = target(s), status = onwardStatus(s, to), before = JSON.stringify(s);
  const html = onwardDetails(s, 'wreck'), section = routeSection(html, to);
  assert.ok(Object.keys(status.fromFreight).length > 0);
  assert.match(section, /Taken from loaded freight<\/dt><dd>[^<]*fuel[^<]*food/);
  assert.match(section, /Still missing<\/dt><dd data-onward-missing>None/);
  assert.match(section, /data-action="onward"[^>]*data-simulation-action="expedition.onward"/);
  assert.doesNotMatch(section, /data-action="onward"[^>]*disabled/);
  const solar = routeSection(html, 'solar');
  assert.match(solar, /data-onward-status="solar_locked"/);
  assert.doesNotMatch(solar, /Still missing|Total needed aboard|0 fuel<\/dd>/);
  assert.equal(JSON.stringify(s), before);
});

test('pending travel shows source, destination and boarding progress, with cancellation and home recall', () => {
  const s = field(true), to = target(s);
  assert.equal(executeAction(s, 'expedition.onward', { site: to }, 'player').ok, true);
  let before = JSON.stringify(s), html = expeditionDetails(s, 'wreck');
  assert.match(html, /Direct travel · Boarding/);
  assert.ok(html.includes(`${siteDefinition(s, 'wreck').name} → ${siteDefinition(s, to).name}`));
  assert.match(html, /Waiting for selected passengers to board/);
  assert.match(html, /steps to shuttle/);
  assert.match(html, /Cancel direct travel and resume field work/);
  assert.doesNotMatch(html, /data-action="recall"[^>]*disabled/);
  assert.doesNotMatch(html, /data-action="onward"/);
  assert.match(missionStatus(s.mission), /Assigned onward passengers/);
  assert.equal(JSON.stringify(s), before);
  for (const id of s.mission.returnCrew) Object.assign(s.crew.find(c => c.id === id), { x: 4, y: 11 });
  before = JSON.stringify(s); html = onwardDetails(s, 'wreck');
  assert.match(html, /All selected passengers are at the shuttle/);
  assert.match(html, /At shuttle/);
  assert.equal(JSON.stringify(s), before);
});

test('ordinary return boarding keeps its home recall disabled and direct choices unavailable', () => {
  const s = field();
  s.mission.phase = 'boarding';
  const html = expeditionDetails(s, 'wreck');
  assert.match(html, /data-action="recall"[^>]*disabled/);
  assert.match(html, /Resume field work before choosing another destination/);
  assert.match(html, /data-action="onward"[^>]*disabled/);
  assert.doesNotMatch(html, /Cancel direct travel/);
  s.mission.phase = 'outbound';
  assert.equal(onwardDetails(s, 'wreck'), '');
});

test('prepared sector destinations show their landing kit without creating any new map', () => {
  const s = field(), planet = Object.values(planetDefinitions(s)).find(p => p.home === 'surface');
  const world = sectorWorld(s, planet.id), entry = { planetId: planet.id, x: (world.landing.x + 1) % world.width, y: world.landing.y };
  const id = sectorSiteId(planet.id, entry.x, entry.y), generated = createSectorSite(s, sectorDefinition(s, entry));
  s.sectorSites = { [id]: entry }; s.sites[id] = generated.site;
  s.creatures.push(...generated.creatures); s.outposts[id] = { established: false, residents: [] };
  const before = JSON.stringify(s), section = routeSection(onwardDetails(s, 'wreck'), id);
  assert.ok(section);
  assert.match(section, /first-landing kit/);
  assert.match(section, /6 alloy, 2 components/);
  assert.equal(JSON.stringify(s), before);
});

test('actual onward click dispatches the exact shared player action and preserves rejected state', () => {
  const s = field(), before = JSON.stringify(s), requests = [], results = [], inspector = { contains: () => true };
  const source = app.slice(app.indexOf("$('inspector').onclick ="), app.indexOf('let pointer = null;'));
  vm.runInNewContext(source, { $: () => inspector, deckView: { matches: () => true }, inspectorView: {}, state: s,
    executeAction: (state, id, args, source) => { requests.push({ id, args: { ...args }, source }); return executeAction(state, id, args, source); },
    result: r => results.push(r) });
  inspector.onclick({ target: { closest: () => ({ dataset: { action: 'onward', site: 'wreck' } }) } });
  assert.deepEqual(requests, [{ id: 'expedition.onward', args: { site: 'wreck' }, source: 'player' }]);
  assert.equal(results.length, 1); assert.equal(results[0].ok, false);
  assert.equal(JSON.stringify(s), before);
});

test('held onward arrival explains the landing obstruction and retains home recall without mutation', () => {
  const s = field(true), to = target(s);
  // Presentation-only flight boundary; runtime departure is checked separately.
  Object.assign(s.mission, { site: to, phase: 'outbound', remaining: 1, onward: { from: 'wreck', to } });
  const dock = s.sites[to].tiles.find(t => t.building === 'dock');
  dock.hp = 0;
  let before = JSON.stringify(s), html = expeditionDetails(s, to);
  assert.match(html, /data-onward-arrival-blocked>Arrival held/);
  assert.match(html, /Home recall takes \d+s/);
  assert.match(html, /Direct transit duration/);
  assert.doesNotMatch(html, /data-action="recall"[^>]*disabled/);
  assert.equal(JSON.stringify(s), before);
  dock.hp = 100; before = JSON.stringify(s); html = onwardDetails(s, to);
  assert.doesNotMatch(html, /data-onward-arrival-blocked/);
  assert.equal(JSON.stringify(s), before);
});

test('periodic inspector refresh restores onward keyboard focus or its collapsed summary', () => {
  const focused = [], control = (key, disabled = false) => ({ dataset: { onwardFocus: key }, disabled, focus: options => focused.push({ key, options }) });
  const summary = control('summary'), destination = control('destination:solar');
  let controls = [summary, destination];
  const inspector = { querySelectorAll: () => controls };
  restoreOnwardFocus(inspector, 'destination:solar');
  assert.deepEqual(focused.pop(), { key: 'destination:solar', options: { preventScroll: true } });
  destination.disabled = true; restoreOnwardFocus(inspector, 'destination:solar');
  assert.equal(focused.pop().key, 'summary');
  controls = [summary]; restoreOnwardFocus(inspector, 'destination:solar');
  assert.equal(focused.pop().key, 'summary');
  restoreOnwardFocus(inspector, null); assert.equal(focused.length, 0);
  assert.match(app, /openPanels\.get\(details\.dataset\.panelKey\)/);
  assert.match(app, /restoreOnwardFocus\(\$\('inspector'\), onwardFocus\)/);
});
