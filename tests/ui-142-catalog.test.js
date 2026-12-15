import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS } from '../src/data.js';
import { MATERIALS } from '../src/material-data.js';
import { constructionSpec, structuralBuilding } from '../src/materials.js';
import { requiresConstructionFloor } from '../src/construction-placement.js';
import { buildingCard, createBuildCatalog } from '../src/build-catalog.js';

// Keep identity and handlers, but never emulate browser layout or actual gameplay.
function control(dataset = {}) {
  const children = new Map();
  return {
    dataset, events: {}, classList: { toggle() {} },
    setAttribute(key, value) { this[key] = value; },
    addEventListener(type, fn) { this.events[type] = fn; },
    querySelector(selector) {
      if (!children.has(selector)) children.set(selector, control());
      return children.get(selector);
    },
  };
}

function fixture() {
  const root = control(), sets = new Map();
  root.querySelectorAll = selector => {
    const attr = selector.slice(1, -1);
    const key = attr.slice(5).replace(/-(.)/g, (_, c) => c.toUpperCase());
    const matches = [...root.innerHTML.matchAll(new RegExp(attr + '="([^"]+)"', 'g'))];
    const nodes = matches.map(match => control({ [key]: match[1] }));
    sets.set(key, nodes);
    return nodes;
  };
  const catalog = createBuildCatalog(root);
  const search = root.querySelector('[data-catalog-search]');
  const rows = sets.get('catalogItem');
  return {
    root, rows, search, catalog,
    type(value) { search.value = value; search.events.input(); },
    group(name) { sets.get('catalogGroup').find(b => b.dataset.catalogGroup === name).events.click(); },
    visible() { return rows.filter(row => !row.hidden).map(row => row.dataset.catalogItem); },
  };
}

test('build catalog lists each building once with its own SVG, purpose, price and operating demand', () => {
  const { root, visible } = fixture();
  assert.deepEqual(visible().sort(), Object.keys(BUILDINGS).sort());
  assert.equal([...root.innerHTML.matchAll(/data-building="/g)].length, Object.keys(BUILDINGS).length);
  for (const [id, b] of Object.entries(BUILDINGS)) {
    const html = buildingCard(id);
    assert.ok(html.includes(`data-building="${id}"`), id);
    assert.ok(html.includes('<img alt="" src="data:image/svg+xml'), id);
    assert.ok(html.includes(b.name), id);
    assert.ok(html.includes(b.description.replaceAll('&', '&amp;').replaceAll('"', '&quot;')), id);
    for (const [res, qty] of Object.entries(b.cost)) {
      const unit = res === 'components' && qty === 1 ? 'component' : res;
      assert.ok(html.includes(`${qty} ${unit}`), id);
    }
    if (b.demand) assert.ok(html.includes(`${b.demand} kW`), id);
  }
});

test('search, purpose, selection and native controls survive material changes and refresh', () => {
  const { root, catalog, search, group, rows, type, visible } = fixture();
  const initial = root.innerHTML;
  group('Water');
  type('WASTE');
  assert.deepEqual(visible(), ['waterReclaimer']);
  for (const material of [...Object.keys(MATERIALS).filter(m => m !== 'alloy'), 'alloy']) {
    catalog.render(material, 'waterReclaimer');
    catalog.render(material, 'waterReclaimer');
    assert.equal(search.value, 'WASTE');
    assert.deepEqual(visible(), ['waterReclaimer']);
    assert.ok(root.innerHTML === initial, 'no replacement of search or native details');
    for (const row of rows) {
      const id = row.dataset.catalogItem;
      const support = row.querySelector('[data-catalog-support]').textContent;
      if (id === 'waterReclaimer') assert.equal(row.querySelector('[data-building]')['aria-pressed'], 'true');
      if (structuralBuilding(id)) {
        const spec = constructionSpec(id, material);
        assert.equal(support, MATERIALS[material].name);
        assert.equal(row.querySelector('[data-catalog-work]').textContent, spec.work + ' build work');
        assert.ok(row.querySelector('[data-catalog-cost]').textContent.includes(spec.cost.alloy + ' alloy'));
      }
      if (requiresConstructionFloor(id)) {
        const floor = constructionSpec('floor', material).cost;
        assert.ok(support.includes(material + ' floor'), id);
        assert.ok(support.includes(floor.alloy + ' alloy'), id);
        if (floor.components) assert.ok(support.includes(floor.components + ' component'), id);
      }
    }
  }
  type('xyzzy');
  assert.deepEqual(visible(), []);
  assert.equal(root.querySelector('[data-catalog-empty]').hidden, false);
  catalog.reset();
  assert.equal(search.value, '');
  assert.equal(visible().length, Object.keys(BUILDINGS).length);
  type('oxygen');
  assert.ok(visible().includes('scrubber'));
  type('solar panel');
  assert.ok(visible().includes('solar'));
});
