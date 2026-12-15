import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGame, at } from '../src/simulation.js';
import { setBunkOwner } from '../src/housing.js';
import { controlBindings } from '../src/controls.js';
import { bunkDetails, crewHousingDetails } from '../src/housing-panels.js';
import { comfortDetails } from '../src/comfort-panels.js';
import { siteDefinition } from '../src/region.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const field = (html, label) => html.match(new RegExp(`<dt>${label}<\\/dt><dd>([^<]*)<\\/dd>`))?.[1];
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fixture() {
  const s = createGame(119), c = s.crew[0], site = structuredClone(s.sites.surface);
  site.id = 'wreck';
  site.levels.push({ z: 1, name: 'Upper bunks' });
  site.tiles.push(...site.tiles.map(tile => ({ ...structuredClone(tile), z: 1 })));
  site.rooms.push(...site.rooms.map(room => ({ ...structuredClone(room), z: 1 })));
  s.sites.wreck = site;
  return { s, c, site, t: at(site, 12, 7, 1) };
}
function assign(s, site, t, c) {
  const result = setBunkOwner(s, site.id, t.x, t.y, c.id, t.z);
  assert.equal(result.ok, true, result.message);
}

test('remote bunk assignment stays collapsed and carries the actual site and all coordinates', () => {
  const { s, site, t } = fixture();
  s.crew.at(-1).health = 0;
  const before = JSON.stringify(s), html = bunkDetails(s, site, t);
  assert.equal(field(html, 'Location'), `${escape(siteDefinition(s, site.id).name)} · 12 / 7 / 1`);
  assert.equal(field(html, 'Owner'), 'Communal');
  assert.match(html, /<details data-bunk-assignment><summary>Change assignment/);
  assert.doesNotMatch(html, /<details[^>]*\sopen[\s>]/);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 1 + s.crew.filter(c => c.health > 0).length);
  for (const button of buttons) {
    assert.match(button, /data-simulation-action="housing.assign"/);
    assert.match(button, /data-site="wreck" data-x="12" data-y="7" data-z="1"/);
  }
  assert.ok(html.includes(`data-owner="${s.crew[0].id}"`));
  assert.ok(!html.includes(`data-owner="${s.crew.at(-1).id}"`));
  assert.equal(JSON.stringify(s), before);
});

test('bunk panels distinguish owners and sleep claims at equal coordinates on other sites and floors', () => {
  const { s, site, t } = fixture(), home = s.sites.surface, ground = at(site, t.x, t.y, 0);
  assign(s, home, at(home, t.x, t.y, 0), s.crew[0]);
  assign(s, site, ground, s.crew[1]);
  assign(s, site, t, s.crew[2]);
  for (const [i, location, z] of [[0, 'surface', 0], [1, 'wreck', 0], [2, 'wreck', 1]]) {
    s.crew[i].site = location;
    s.crew[i].intent = { type: 'rest', target: { x: t.x, y: t.y, z } };
  }
  const before = JSON.stringify(s);
  for (const [currentSite, tile, owner] of [[home, at(home, t.x, t.y, 0), s.crew[0]], [site, ground, s.crew[1]], [site, t, s.crew[2]]]) {
    const html = bunkDetails(s, currentSite, tile);
    assert.equal(field(html, 'Owner'), escape(owner.name));
    assert.equal(field(html, 'Current sleep claim'), escape(owner.name));
    assert.ok(html.includes(`data-owner="${owner.id}" data-site="${currentSite.id}" data-x="${tile.x}" data-y="${tile.y}" data-z="${tile.z}" aria-pressed="true"`));
  }
  assert.equal(JSON.stringify(s), before);
});

test('non-bunk tiles have no bunk assignment controls', () => {
  const { s, site, t } = fixture();
  assert.equal(bunkDetails(s, site, { ...t, building: 'floor' }), '');
});

test('crew housing names the assigned remote site and floor and uses that room for comfort', () => {
  const { s, c, site, t } = fixture();
  assign(s, site, t, c);
  s.sites.surface.rooms = [];
  const before = JSON.stringify(s), html = crewHousingDetails(s, c), comfort = comfortDetails(s, site, c.housing.bunk, c);
  assert.equal(field(html, 'Home bunk'), `${escape(siteDefinition(s, site.id).name)} · 12 / 7 / 1`);
  assert.match(comfort, /ROOM COMFORT/);
  assert.ok(html.endsWith(comfort));
  assert.match(html, /Select a bunk at any base or floor/);
  assert.equal(JSON.stringify(s), before);
});

test('surface assignments without bunkSite retain the actual surface name and explicit floor', () => {
  const s = createGame(119), c = s.crew[0], site = s.sites.surface, t = at(site, 12, 7, 0);
  assign(s, site, t, c);
  assert.equal(Object.hasOwn(c.housing, 'bunkSite'), false);
  const before = JSON.stringify(s), html = crewHousingDetails(s, c);
  assert.equal(field(html, 'Home bunk'), `${escape(siteDefinition(s, 'surface').name)} · 12 / 7 / 0`);
  assert.equal(JSON.stringify(s), before);
});

test('unassigned crew show no personal room and rendering escapes site and crew names', () => {
  const { s, c, site, t } = fixture();
  const empty = crewHousingDetails(s, c);
  assert.equal(field(empty, 'Home bunk'), 'None assigned');
  assert.doesNotMatch(empty, /ROOM COMFORT/);
  c.name = '<Pilot & "Friend">';
  s.region = structuredClone(s.region);
  s.region.sites.wreck.name = '<Remote & "Base">';
  assign(s, site, t, c);
  for (const html of [bunkDetails(s, site, t), crewHousingDetails(s, c)]) {
    assert.ok(html.includes('&lt;Remote &amp; &quot;Base&quot;&gt;'));
    assert.doesNotMatch(html, /<Remote|<Pilot/);
  }
  assert.ok(bunkDetails(s, site, t).includes('&lt;Pilot &amp; &quot;Friend&quot;&gt;'));
});

function clickHarness(real = false) {
  const f = real ? fixture() : { s: {}, c: { id: 'crew-test' }, site: { id: 'wreck' }, t: { x: 12, y: 7, z: 1 } };
  const inspector = { contains: () => true }, deckView = { matches: () => true }, calls = [], results = [];
  const button = { disabled: false, dataset: { action: 'bunk-owner', owner: f.c.id, site: f.site.id, x: '12', y: '7', z: '1' } };
  const context = { state: f.s, inspectorOwner: f.s, selected: { x: 12, y: 7, z: 1 }, siteId: f.site.id, inspectorView: {}, deckView, $: () => inspector,
    setBunkOwner: (...args) => { calls.push(args); return real ? controlBindings(() => f.s).setBunkOwner(...args) : { ok: true }; }, result: r => results.push(r) };
  const start = app.indexOf("$('inspector').onclick ="), headerEnd = app.indexOf("  if(action==='hydrate')", start);
  const bunkStart = app.indexOf("  if (action === 'bunk-owner')", headerEnd), bunkEnd = app.indexOf("  if (action === 'room-role'", bunkStart);
  assert.ok(start >= 0 && headerEnd > start && bunkStart > headerEnd && bunkEnd > bunkStart);
  runInNewContext(app.slice(start, headerEnd) + app.slice(bunkStart, bunkEnd) + '\n};', context);
  return { ...f, inspector, deckView, context, calls, results, button, click: () => inspector.onclick({ target: { closest: () => button } }) };
}

test('remote upper-floor clicks use the shared housing action without changing residence, position or time', () => {
  const h = clickHarness(true), before = { residence: structuredClone(h.c.residence), site: h.c.site, x: h.c.x, y: h.c.y, z: h.c.z, tick: h.s.tick };
  h.click();
  assert.equal(h.results[0].ok, true, h.results[0].message);
  assert.deepEqual(h.calls[0].slice(1), ['wreck', 12, 7, h.c.id, 1]);
  assert.deepEqual(h.c.housing.bunk, { x: 12, y: 7, z: 1 });
  assert.equal(h.c.housing.bunkSite, 'wreck');
  assert.deepEqual({ residence: h.c.residence, site: h.c.site, x: h.c.x, y: h.c.y, z: h.c.z, tick: h.s.tick }, before);
});

test('communal remote clicks clear ownership through the same shared action', () => {
  const h = clickHarness(true);
  assign(h.s, h.site, h.t, h.c);
  const residence = structuredClone(h.c.residence);
  h.button.dataset.owner = '';
  h.click();
  assert.equal(h.results[0].ok, true, h.results[0].message);
  assert.deepEqual(h.calls[0].slice(1), ['wreck', 12, 7, null, 1]);
  assert.equal(h.c.housing.bunk, null);
  assert.equal(Object.hasOwn(h.c.housing, 'bunkSite'), false);
  assert.deepEqual(h.c.residence, residence);
});

test('bunk clicks reject stale colonies, sites, cells, floor views and detached or disabled controls', () => {
  const mutations = [
    ['replaced colony', h => { h.context.inspectorOwner = {}; }],
    ['missing selection', h => { h.context.selected = null; }],
    ['crew selection', h => { h.context.selected = { ...h.context.selected, crew: h.c.id }; }],
    ['different site', h => { h.context.siteId = 'surface'; }],
    ...['x', 'y', 'z'].map(key => [`different ${key}`, h => { h.context.selected[key]++; }]),
    ...['site', 'x', 'y', 'z'].map(key => [`missing ${key}`, h => { delete h.button.dataset[key]; }]),
    ['old floor view', h => { h.deckView.matches = () => false; }],
    ['detached control', h => { h.inspector.contains = () => false; }],
    ['disabled control', h => { h.button.disabled = true; }],
  ];
  for (const [label, mutate] of mutations) {
    const h = clickHarness(); mutate(h); h.click();
    assert.equal(h.calls.length, 0, label);
    assert.equal(h.results.length, 0, label);
  }
});

test('a surface selection with omitted floor still sends explicit floor zero', () => {
  const h = clickHarness();
  h.context.siteId = h.button.dataset.site = 'surface';
  delete h.context.selected.z;
  h.button.dataset.z = '0';
  h.click();
  assert.deepEqual(h.calls[0].slice(1), ['surface', 12, 7, h.c.id, 0]);
});
