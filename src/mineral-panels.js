import { solveLattice, ELEMENTS, LATTICES, METAL_RECIPES, MINERALS } from './mineral-laws.js';
import { MATERIALS } from './material-data.js';
import { TOOL_RECIPES } from './tool-data.js';
import { thermalTrial } from './thermal-cycle.js';

const number = value => Number(value.toFixed(3));
const percent = ratio => `${number(100 * ratio)}%`;
const families = [...new Set(ELEMENTS.map(e => e.family))];
const periods = [...new Set(ELEMENTS.map(e => e.period))];
const materials = Object.entries(MATERIALS);

function periodicChart() {
  const headings = families.map(family => {
    const { charge } = ELEMENTS.find(e => e.family === family);
    return `<th scope="col">${family}<br>${charge > 0 ? '+' : '−'}${Math.abs(charge)}</th>`;
  }).join('');
  const rows = periods.map(period => {
    const cells = ELEMENTS.filter(e => e.period === period).map(e =>
      `<td><strong>${e.symbol}</strong>${e.name}</td>`).join('');
    return `<tr><th scope="row" aria-label="Period ${period}">${period}</th>${cells}</tr>`;
  }).join('');
  return `<table class="mineral-grid" aria-label="Fictional elements by period and family">
    <thead><tr><th scope="col" aria-label="Period"></th>${headings}</tr></thead>
    <tbody>${rows}</tbody></table>`;
}

function comparison(caption, columns, rows) {
  return `<table class="mineral-comparison"><caption>${caption}</caption>
    <thead><tr>${columns.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([label, ...cells]) => `<tr><th scope="row">${label}</th>${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

function cuttingTable(caption, cutting) {
  return comparison(caption, ['Material', 'Speed', 'Wear'], materials.map(([id, m]) => {
    const { speed, wear } = cutting ? cutting[id] : m.tool;
    return [m.name, `×${number(speed)}`, number(wear)];
  }));
}

function workshopProfile(id, m) {
  const { input, duration, minSkill, temperature } = TOOL_RECIPES[id + '_pick'];
  const inputs = Object.entries(input).map(([key, amount]) =>
    `${amount} ${key === 'components' && amount === 1 ? 'component' : key}`).join(' + ');
  return `<li><b>${m.name}</b> <code>${LATTICES[id].formula}</code>
    <br>${inputs} · ${duration} work<br>Production ${minSkill}+ · ${temperature.join('–')} °C</li>`;
}

// Shared, read-only catalogue. The inspector rebuilds during play, so keep a
// stable panel key for each disclosure and assemble the static tables once.
export const mineralReference = `<details class="mineral-panel" data-panel-key="material-profiles">
  <summary>Compare materials</summary>
  ${comparison('Solid construction', ['Material', 'Heat', 'Damage', 'Work'], materials.map(([, m]) =>
    [m.name, percent(m.structure.conductivity), percent(m.structure.damageMultiplier), `×${number(m.structure.workMultiplier)}`]))}
  <p>Heat conduction and damage taken are relative to alloy. Damage applies to walls and doors.</p>
  ${cuttingTable('Base tool performance')}
  <p>Quality 1. Wear is condition lost per unit of work. Inspect a seam to see how hardness changes these rates.</p>
  <h3>Mining tools and engineering kits</h3>
  <ul>${materials.map(([id, m]) => workshopProfile(id, m)).join('')}</ul>
</details>
<details class="mineral-panel" data-panel-key="periodic-chart">
  <summary>Periodic chart · ${ELEMENTS.length} elements</summary>
  ${periodicChart()}
  <p>Rows are periods. Every neutral cell has one element from each family. Compression changes an element’s period within its column.</p>
  <p>Spine controls cutting speed and anchor controls durability. Thread carries heat. A mismatch between spine and veil scatters it.</p>
  ${comparison('Ore minerals', ['Seam', 'Formula', 'Hardness'], Object.values(MINERALS).map(m =>
    [m.name, `<code>${m.formula}</code>`, m.hardness]))}
  <p>One ore yields ${METAL_RECIPES.refinery.output.alloy} alloy at the refinery. A fabricator binds ${METAL_RECIPES.fabricator.input.alloy} alloy into one component.</p>
</details>`;

export function mineralDetails(tile, assay) {
  if (!assay) return ['refinery', 'fabricator', 'toolbench'].includes(tile.building) ? mineralReference : '';
  return `<div class="mineral-assay"><b>${assay.name}</b> <code>${assay.formula}</code>
    <br>Seam hardness ${assay.hardness}</div>
    <details class="mineral-panel" data-panel-key="seam-tools">
      <summary>Compare mining tools here</summary>
      ${cuttingTable(`Cutting ${assay.name}`, assay.cutting)}
      <p>Quality 1 on this seam. Wear is condition lost per unit of work.</p>
    </details>${mineralReference}`;
}

// Only the build drawer has a persistent chart. The inspector is rebuilt on
// ticks, so its table stays a reference. Probes never change a build order.
export function previewFormula(symbols) {
  const phase = solveLattice(symbols);
  const known = Object.values(LATTICES).find(m => m.formula === phase.formula);
  const seam = Object.values(MINERALS).find(m => m.formula === phase.formula);
  return `<strong>${phase.formula}</strong> · ${known?.name ?? 'No production recipe'}
    ${seam ? '<br>Found in ' + seam.name : ''}
    <br>${phase.shifts} period shifts · charge ${phase.charge}
    <br>Cut ×${number(phase.speed)} · wear ${number(phase.wear)}
    <br>Heat ${percent(phase.conductivity)} · damage ${percent(phase.damageMultiplier)}
    <br>Tool cure ${phase.temperature.join('–')} °C · ${phase.work} work`;
}

function cycleComparison(phase, swing, cycles) {
  const trial = thermalTrial(phase, swing, cycles);
  const samples = Object.values(LATTICES);
  if (!samples.some(m => m.formula === phase.formula)) samples.unshift(phase);
  const rows = samples.map(m => {
    const selected = m.formula === phase.formula;
    const {oneWay, remaining, reason, failedAt} = selected ? trial : thermalTrial(m, swing, cycles);
    const name = m.name ?? m.formula;
    const result = reason
      ? `<span class="warn">0% · ${reason === 'shock' ? 'Shock' : 'Fatigue'} on cycle ${Math.ceil(failedAt / 2)}</span>`
      : `${number(remaining)}%`;
    const bar = `<svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
      <rect width="${number(remaining)}" height="4" fill="currentColor"/></svg>`;
    return [selected ? `<strong>${name}</strong>` : name, `${number(oneWay)}%`, result + bar];
  });
  return `<p><code>${phase.formula}</code> · No wear through ${trial.elastic} °C of change. Shock at ${trial.shock} °C or more.</p>`
    + comparison(`${cycles} full ${cycles === 1 ? 'cycle' : 'cycles'} · ${swing} °C swing`,
      ['Sample', 'Loss on first heat', 'Condition left'], rows);
}

function cyclePanel(document) {
  const panel = document.createElement('details');
  panel.className = 'thermal-trial';
  const summary = document.createElement('summary');
  summary.textContent = 'Thermal cycling test';
  const hint = document.createElement('p');
  hint.textContent = 'Each sample heats up and cools back down once per cycle. This preview leaves colony structures unchanged.';
  const controls = document.createElement('div');
  const results = document.createElement('div');
  results.setAttribute('aria-live', 'polite');
  let symbols;
  function slider(name, min, max, value, unit) {
    const label = document.createElement('label');
    const text = document.createElement('span');
    const input = document.createElement('input');
    Object.assign(input, {type:'range', min, max, value});
    input.setAttribute('aria-label', name);
    function update() {
      text.textContent = name + ' · ' + input.value + unit;
      input.setAttribute('aria-valuetext', input.value + unit);
    }
    update();
    input.addEventListener('input', () => { update(); render(); });
    label.append(text, input);
    controls.append(label);
    return input;
  }
  const swing = slider('Swing', 0, 150, 40, ' °C');
  const cycles = slider('Cycles', 1, 100, 10, '');
  function render() {
    if (panel.open) results.innerHTML = cycleComparison(solveLattice(symbols), Number(swing.value), Number(cycles.value));
  }
  panel.addEventListener('toggle', render);
  panel.append(summary, hint, controls, results);
  return {panel, show(selection) { symbols = selection; render(); }};
}

export function bindMineralChart(chooser) {
  const document = chooser.ownerDocument;
  const table = chooser.querySelector('.mineral-grid');
  const material = chooser.querySelector('#building-material');
  const result = document.createElement('output');
  result.className = 'mineral-preview';
  const cycling = cyclePanel(document);
  table.after(result, cycling.panel);
  const hint = document.createElement('p');
  hint.textContent = 'Pick one element per column to predict a material. Your build selection stays unchanged.';
  table.before(hint);
  const buttons = [...table.querySelectorAll('td')].map((cell, index) => {
    const e = ELEMENTS[index], button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', e.name + ', ' + e.family + ', period ' + e.period);
    button.append(...cell.childNodes);
    cell.append(button);
    return {e, button};
  });
  function show(bands) {
    const symbols = [];
    for (const {e, button} of buttons) {
      const chosen = bands[e.family] === e.period;
      button.setAttribute('aria-pressed', String(chosen));
      if (chosen) symbols.push(e.symbol);
    }
    result.innerHTML = previewFormula(symbols);
    cycling.show(symbols);
  }
  let bands;
  function reset() {
    bands = {...LATTICES[material.value].bands};
    show(bands);
  }
  for (const {e, button} of buttons) button.addEventListener('click', () => {
    bands[e.family] = e.period;
    show(bands);
  });
  material.addEventListener('change', reset);
  reset();
}
