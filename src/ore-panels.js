import { METAL_RECIPES, MINERALS } from './mineral-laws.js';
import { oreProfile } from './ore-lots.js';
import { ORE_FILTERS, depotOreFilterStatus } from './depot-ore-filters.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const number = value => Number(value.toFixed(3));
const amount = value => value > 0 && number(value) === 0 ? '&lt;0.001' : number(value);
const recipe = METAL_RECIPES.refinery;

function profileDetails(profile, label) {
  if (!profile) return '';
  const rows = Object.entries(profile.composition).map(([id, units]) => {
    const name = id === 'pooled' ? 'Pooled ore' : MINERALS[id].name;
    return `<dt>${esc(name)}</dt><dd>${amount(units)}</dd>`;
  });
  return `<details data-ore-list data-panel-key="ore-${esc(label)}">
    <summary>${esc(label)} · ${amount(profile.amount)} ${profile.amount === 1 ? 'unit' : 'units'}</summary>
    <dl>${rows.join('')}<dt>Mean hardness</dt><dd>${number(profile.hardness)}</dd>
      <dt>Work per ore</dt><dd>${number(profile.work)}</dd><dt>Refining speed</dt><dd>${Number((100 * profile.efficiency).toFixed(1))}% of base</dd></dl>
    <p class="crew-hint">Each portion keeps the same proportions. Harder blends take more work. Each ore still yields ${recipe.output.alloy} alloy.</p>
  </details>`;
}

export function oreDetails(inventory, label = 'Ore') {
  return inventory?.ore ? profileDetails(oreProfile(inventory), label) : '';
}

function gradeName(id) {
  if (id === null) return 'Any';
  if (id === 'mixed') return 'Mixed';
  if (id === 'pooled') return 'Pooled';
  return MINERALS[id].name;
}

export function depotOreFilterDetails(tile, site) {
  if (tile?.building !== 'stockpile') return '';
  const { rule, grade, rejected } = depotOreFilterStatus(tile.stock, tile.storage.oreFilter);
  const stock = grade
    ? `${amount(tile.stock.ore)} · ${esc(gradeName(grade))} · ${rejected ? 'Outside filter' : 'Matches filter'}`
    : 'Empty';
  const buttons = [null, ...ORE_FILTERS].map(id =>
    `<button type="button" data-action="depot-ore-filter" data-simulation-action="depot.ore_filter" data-filter="${esc(id ?? '')}" data-depot-ore-focus="${esc(id ?? 'any')}" aria-pressed="${rule === id}">${esc(gradeName(id))}</button>`
  ).join('');
  return `<details data-panel-key="depot-ore-filter" data-depot-ore-filter data-site="${esc(site)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${tile.z ?? 0}">
    <summary data-depot-ore-focus="summary">Ore deliveries · ${esc(gradeName(rule))}${rejected ? ' · Waiting' : ''}</summary>
    <div role="group" aria-label="Incoming ore grade" class="storage-filters">${buttons}</div>
    ${tile.storage.accepted.includes('ore') ? '' : '<p class="crew-hint">Ore deliveries are off under Accepted resources.</p>'}
    <dl><dt>Stored ore</dt><dd>${stock}</dd></dl>
    ${rejected ? '<p class="crew-hint">All new ore deliveries wait until the stored ore leaves or you change the filter. Holds and reserves can keep it here.</p>' : ''}
    <p class="crew-hint">Choose a mineral for pure loads. Pooled means unassayed ore. Mixed requires at least two kinds. Pooled ore counts as one kind.</p>
    <p class="crew-hint">Deliveries blend with stock. Haulers cannot separate a blend. Existing ore stays usable under your holds and reserves.</p>
  </details>`;
}

export function refineryOre(machine) {
  const batch = oreProfile(machine.batch), input = oreProfile(machine.input);
  const active = batch || input;
  return {
    work: active ? `${number(active.work)} work for ${batch ? 'this batch' : 'the current input blend'}` : `${recipe.duration} base work, varies with ore hardness`,
    scaled: active?.efficiency < 1,
    details: profileDetails(batch, 'Committed ore') + profileDetails(input, 'Input ore'),
  };
}
