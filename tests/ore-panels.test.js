import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeStorage } from '../src/inventory.js';
import { storageDetails } from '../src/industry-panels.js';
import { oreDetails } from '../src/ore-panels.js';

function fixture(building) {
  const tile = { x: 12, y: 10, z: 0, terrain: 'floor', building };
  initializeStorage(tile);
  return tile;
}
function includes(html, ...parts) {
  for (const part of parts) assert.ok(html.includes(part), `Missing ${part}`);
}

test('ore details hide empty stock, escape both label uses and show trace amounts', () => {
  for (const empty of [undefined, {}, { ore: 0 }, { alloy: 1 }]) assert.equal(oreDetails(empty), '');
  const html = oreDetails({ ore: 0.0001, _ore: { emberite: 0.0001 } }, `"<&'>`);
  const escaped = '&quot;&lt;&amp;&#39;&gt;';
  includes(html, `data-panel-key="ore-${escaped}"`, `<summary>${escaped}`, '<dt>Emberite</dt><dd>&lt;0.001</dd>');
});

test('depot folds pooled and assayed portions together without changing inventory', () => {
  const depot = fixture('stockpile');
  depot.stock = { ore: 2, _ore: { starfall: 1, pooled: 1 } };
  const before = JSON.stringify(depot);
  const html = storageDetails(depot);
  includes(html, '<details data-ore-list data-panel-key="ore-Depot ore">',
    '<dt>Starfall</dt><dd>1</dd>', '<dt>Pooled ore</dt><dd>1</dd>',
    '<dt>Mean hardness</dt><dd>2.5</dd>', '<dt>Work per ore</dt><dd>23</dd>', '87% of base', '2 alloy');
  assert.equal(JSON.stringify(depot) === before, true);
});

test('refinery previews its input blend until a committed batch controls work', () => {
  const tile = fixture('refinery'), m = tile.machine;
  includes(storageDetails(tile), '1 ore → 2 alloy · 20 base work');
  m.input = { ore: 1, _ore: { miststone: 0.5, emberite: 0.5 } };
  includes(storageDetails(tile), '1 ore → 2 alloy · 21 work for the current input blend');
  m.batch = { ore: 1, _ore: { starfall: 1 } };
  m.progress = 4;
  const before = JSON.stringify(tile), html = storageDetails(tile);
  includes(html, '1 ore → 2 alloy · 26 work for this batch',
    '<dt>Normalized progress</dt><dd>4.0 / 20 points</dd>');
  const folded = html.match(/<details data-ore-list[^]*?<\/details>/g);
  assert.equal(folded.length, 2);
  includes(folded[0], 'Committed ore', 'Starfall', '76.9% of base');
  includes(folded[1], 'Input ore', 'Miststone', 'Emberite', '95.2% of base');
  assert.equal(JSON.stringify(tile) === before, true);
  m.batch = { ore: 1 };
  includes(storageDetails(tile), '20 work for this batch', 'Pooled ore', '<dt>Progress</dt><dd>4.0 / 20 work</dd>');
});
