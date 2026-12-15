import { BUILDINGS } from './data.js';
import { DEFAULT_MATERIAL, MATERIALS } from './material-data.js';
import { constructionSpec, structuralBuilding } from './materials.js';
import { requiresConstructionFloor } from './construction-placement.js';
import { structureURL } from './vector-art.js';

// One home for each building. Other names, tasks and products are searchable.
const groups = {
  Shelter: {
    floor: 'base foundation deck tile room platform',
    wall: 'room seal barrier',
    door: 'room seal hatch gate airlock',
    stairwell: 'stairs ladder landing deck vertical floor up down',
    airlockController: 'air gas pressure doors recovery',
  },
  Power: {
    solar: 'generator electricity energy panel daylight',
    cable: 'wire wiring electricity grid',
    battery: 'electricity energy storage charge',
    powerRiser: 'vertical wire cable deck floor',
    fuseBox: 'overload circuit protection',
    breaker: 'switch disconnect isolate circuit',
    reactor: 'generator electricity fuel heat',
    radiator: 'cooling heat sink',
    advanced: 'solar generator electricity energy panel satellite',
  },
  Air: {
    scrubber: 'oxygen o2 co2 breathing mix atmosphere gas refill',
    atmosphere: 'oxygen o2 gas breathing mix water volatiles production',
    climate: 'temperature heater heating cooling ac',
    gasPipe: 'duct tubing plumbing oxygen',
    gasTank: 'oxygen storage breathing mix',
    gasReservoir: 'oxygen tank storage smoke',
    gasVent: 'oxygen supply pressure',
    gasPump: 'oxygen flow transfer',
    gasExtractor: 'exhaust filter smoke co2',
    gasRiser: 'vertical pipe oxygen deck floor',
  },
  Water: {
    iceProcessor: 'melt production',
    waterReclaimer: 'recycle waste reclaim production',
    waterPipe: 'plumbing tubing',
    waterTank: 'storage drain',
    waterReservoir: 'storage tank',
    waterPump: 'flow transfer',
    waterIntake: 'pump input pickup',
    waterOutlet: 'pump output discharge',
    bilgePump: 'flood drain salvage',
    waterRiser: 'vertical pipe deck floor',
  },
  Industry: {
    stockpile: 'stock storage warehouse supplies logistics hauling',
    refinery: 'smelt smelter ore metal alloy production',
    fabricator: 'component manufacture production',
    toolbench: 'repair mining engineering kit production',
    fuelSynthesizer: 'solar cell water rocket production',
    artisan: 'art keepsake workshop production',
  },
  Food: {
    farm: 'greenhouse crops grow plant fungalcap siltgrain sunberry',
    planter: 'garden crops grow farm fungalcap sunberry',
    recycler: 'fertilizer compost waste',
    grainMill: 'siltgrain flour production',
    galley: 'kitchen cook meals recipes',
  },
  Crew: {
    bunk: 'bed sleep rest bedroom housing',
    commons: 'dining games recreation comfort social',
    sanitary: 'toilet bathroom hygiene waste',
    medicalCot: 'bed hospital treatment clinic health',
    medlab: 'hospital medicine clinic health production',
    sculpture: 'statue decoration art comfort',
    holo: 'hologram decoration art comfort',
  },
  Animals: {
    fence: 'pen livestock barrier ranch',
    pastureGate: 'pen livestock door fence ranch',
    husbandryPost: 'pen pasture livestock ranch curd glaze food feeding',
    trap: 'tibble pest vermin capture',
  },
};
const paths = {
  All: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Shelter: 'M3 20V9l9-6 9 6v11h-6v-7H9v7z',
  Power: 'M14 2 4 14h7l-1 8 10-13h-7z',
  Air: 'M3 8h9a3 3 0 1 0-3-3 M3 12h15a3 3 0 1 0-3-3 M5 16h7a3 3 0 1 1-3 3',
  Water: 'M12 2C9 6 5 11 5 15a7 7 0 1 0 14 0c0-4-4-9-7-13Z M9 15q0 3 3 3',
  Industry: 'M3 21V5h4l1 8 6-4v4l7-4v12Z M7 17h1m3 0h1m3 0h1',
  Food: 'M5 19C0 6 15 6 20 3c1 13-4 18-15 16Z M3 21l11-11',
  Crew: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21a8 7 0 0 1 16 0Z',
  Animals: 'M7 15q5-8 10 0c5 8-3 5-5 5s-10 3-5-5Z M4 9v2m5-7v3m6-3v3m5 2v2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  clear: 'M6 6l12 12 M6 18 18 6',
  expand: 'm6 9 6 6 6-6',
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
const esc = value => String(value).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const price = cost => Object.entries(cost).map(([resource, amount]) =>
  `${amount} ${resource === 'components' && amount === 1 ? 'component' : resource}`
).join(' · ');

function foundationCost(material) {
  return `If missing, add ${price(constructionSpec('floor', material).cost)} for the ${material} floor`;
}

function cardValues(id, material) {
  const choice = structuralBuilding(id);
  const spec = constructionSpec(id, choice ? material : DEFAULT_MATERIAL);
  const support = requiresConstructionFloor(id) ? foundationCost(material) : choice ? MATERIALS[material].name : '';
  return {
    image: structureURL(id, { powered: true, material: spec.material }),
    cost: price(spec.cost), support, work: `${spec.work} build work`,
  };
}

export function buildingCard(id, material = DEFAULT_MATERIAL) {
  const { name, description, demand } = BUILDINGS[id];
  const { image, cost, support, work } = cardValues(id, material);
  return `<div class="bc-card" data-catalog-item="${id}">
    <button type="button" class="build-option" data-building="${id}" aria-pressed="false" title="${esc(description)}">
      <span class="build-icon"><img alt="" src="${esc(image)}" width="60" height="62"></span>
      <span class="bc-copy">
        <span class="build-name">${esc(name)}</span>
        <span class="bc-price"><span data-catalog-cost>${cost}</span>${demand ? `<span class="bc-draw" title="Power demand">${icon('Power')}${demand} kW</span>` : ''}</span>
        ${support ? `<span class="bc-support" data-catalog-support>${support}</span>` : ''}
      </span>
    </button>
    <details class="bc-info">
      <summary aria-label="Details for ${esc(name)}" title="Show building details">${icon('expand')}</summary>
      <p>${esc(description)}</p><span data-catalog-work>${work}</span>
    </details>
  </div>`;
}

function catalogHTML(material) {
  return `<div class="bc-tools">
    <div class="bc-search">
      ${icon('search')}
      <input type="search" data-catalog-search placeholder="Search buildings or tasks" aria-label="Search buildings or tasks" spellcheck="false" autocomplete="off">
      <button type="button" data-catalog-clear aria-label="Clear search" hidden>${icon('clear')}</button>
    </div>
    <div class="bc-groups" role="group" aria-label="Filter by purpose">
      ${['All', ...Object.keys(groups)].map(group => `<button type="button" data-catalog-group="${group}" aria-pressed="${group === 'All'}">${icon(group)}${group}</button>`).join('')}
    </div>
  </div>
  <div class="bc-results">
    <div class="bc-count" role="status" data-catalog-count></div>
    <div class="bc-empty" data-catalog-empty hidden><button type="button" data-catalog-reset>Show all buildings</button></div>
    ${Object.entries(groups).map(([group, entries]) => `<section data-catalog-section="${group}">
      <h3>${group}</h3>
      ${Object.keys(entries).map(id => buildingCard(id, material)).join('')}
    </section>`).join('')}
  </div>`;
}

const normalize = value => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const index = new Map(Object.entries(groups).flatMap(([group, entries]) =>
  Object.entries(entries).map(([id, aliases]) => [id, {
    group, words: normalize(`${group} ${BUILDINGS[id].name} ${id} ${aliases}`),
  }])
));

export function createBuildCatalog(root) {
  let material = DEFAULT_MATERIAL, group = 'All', selected = null;
  root.innerHTML = catalogHTML(material);
  const search = root.querySelector('[data-catalog-search]');
  const clear = root.querySelector('[data-catalog-clear]');
  const count = root.querySelector('[data-catalog-count]');
  const empty = root.querySelector('[data-catalog-empty]');
  const sections = root.querySelectorAll('[data-catalog-section]');
  const filters = root.querySelectorAll('[data-catalog-group]');
  const rows = root.querySelectorAll('[data-catalog-item]');

  function filter() {
    const terms = normalize(search.value || '').split(' ');
    const visible = new Set();
    let total = 0;
    for (const row of rows) {
      const entry = index.get(row.dataset.catalogItem);
      row.hidden = (group !== 'All' && group !== entry.group) || !terms.every(term => entry.words.includes(term));
      if (!row.hidden) { visible.add(entry.group); total++; }
    }
    for (const section of sections) section.hidden = !visible.has(section.dataset.catalogSection);
    for (const button of filters) button.setAttribute('aria-pressed', String(group === button.dataset.catalogGroup));
    clear.hidden = !search.value;
    empty.hidden = total !== 0;
    count.textContent = total ? `${total} building${total === 1 ? '' : 's'}` : 'No buildings match these filters';
  }

  function render(nextMaterial = DEFAULT_MATERIAL, selectedId = null) {
    if (material === nextMaterial && selected === selectedId) return;
    for (const row of rows) {
      const id = row.dataset.catalogItem;
      if (id === selected || id === selectedId) {
        const button = row.querySelector('[data-building]');
        button.classList.toggle('active', id === selectedId);
        button.setAttribute('aria-pressed', String(id === selectedId));
      }
      if (material === nextMaterial) continue;
      if (requiresConstructionFloor(id)) row.querySelector('[data-catalog-support]').textContent = foundationCost(nextMaterial);
      if (structuralBuilding(id)) {
        const values = cardValues(id, nextMaterial);
        row.querySelector('img').src = values.image;
        row.querySelector('[data-catalog-support]').textContent = values.support;
        row.querySelector('[data-catalog-cost]').textContent = values.cost;
        row.querySelector('[data-catalog-work]').textContent = values.work;
      }
    }
    material = nextMaterial;
    selected = selectedId;
  }

  function focus() { search.focus(); }
  function reset() { search.value = ''; group = 'All'; filter(); }
  search.addEventListener('input', filter);
  clear.addEventListener('click', () => { search.value = ''; filter(); focus(); });
  root.querySelector('[data-catalog-reset]').addEventListener('click', () => { reset(); focus(); });
  for (const button of filters) {
    button.addEventListener('click', () => { group = button.dataset.catalogGroup; filter(); });
  }
  root.addEventListener('keydown', event => {
    if (event.code === 'Space' && event.target.tagName === 'SUMMARY') event.stopPropagation();
    if (event.target !== search || event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      root.querySelector('[data-catalog-item]:not([hidden]) [data-building]:enabled')?.focus();
    }
    if (event.key === 'Escape' && !search.value) search.blur();
  });
  filter();
  return { render, focus, reset };
}
