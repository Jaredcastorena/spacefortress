import {mineralReference} from './mineral-panels.js';
import {MATERIALS} from './material-data.js';
import {materialStatus,structuralBuilding,constructionSpec} from './materials.js';

export function materialChoice() {
  return `<details id="material-chooser"><summary>Construction material</summary><label for="building-material">Floors, hull walls and pressure doors</label><select id="building-material">${Object.entries(MATERIALS).map(([id,m])=>`<option value="${id}">${m.name}</option>`).join('')}</select><p class="crew-hint">Build costs below reflect your selection. Open doors and stair openings still transfer heat.</p>${mineralReference}</details>`;
}
export function constructionDescription(building, material) {
  if (!structuralBuilding(building)) return '';
  const m=MATERIALS[material],spec=constructionSpec(building,material);
  return `<p>${m.name} · ${spec.work} work · ${Math.round(m.structure.conductivity*100)}% solid conductivity${building==='floor'?' between stacked rooms':` · ${Math.round(m.structure.damageMultiplier*100)}% structure damage`}.</p>`;
}
function layerDetails([layer, material]) {
  const floor = layer === 'floor';
  const { thermal } = material;
  const rows = [
    [floor ? 'Floor slab' : 'Wall / door', material.name],
    ['Solid conductivity', `${Math.round(material.conductivity * 100)}%${floor ? ' between stacked compartments' : ''}`],
  ];
  if (thermal) {
    rows.push(['Layer temperature', `${thermal.temperature.toFixed(1)} °C`]);
    const condition = thermal.reason
      ? `Failed · thermal ${thermal.reason}`
      : `${thermal.remaining.toFixed(2)}%`;
    rows.push(['Thermal condition', condition]);
  }
  if (!floor) {
    rows.push(['Incoming structure damage', `${Math.round(material.damageMultiplier * 100)}%`]);
    rows.push(['Repair supplies', Object.entries(material.repairCost).map(([r,n]) => `${n} ${r}`).join(' · ')]);
  }
  return rows.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join('');
}

export function materialDetails(tile) {
  const layers = Object.entries(materialStatus(tile));
  if (!layers.length) return '';
  const worn = layers.some(([, material]) => material.thermal?.remaining < 100);
  const summary = worn ? 'Construction materials · thermal wear' : 'Construction materials';
  return `<details data-panel-key="materials"><summary>${summary}</summary>
    <dl>${layers.map(layerDetails).join('')}</dl>
    ${worn ? '<p class="crew-hint">Thermal wear increases heat transfer. Repair each affected layer separately.</p>' : ''}
    <p class="crew-hint">Floor and structure materials are separate. Gaps, open doors and stair openings bypass solid insulation. Dismantling returns half the structure’s cost, rounded down for each resource.</p></details>`;
}
