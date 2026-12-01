import { packagedAirStatus, packagedIceStatus, packagedWaterStatus } from './packaged-water.js';
import { KELVIN_ZERO } from './thermal-units.js';
import {TOOL_RECIPES,TOOL_MATERIALS,TOOL_KINDS} from './tool-data.js';
import { itemsDetails } from './possession-panels.js';
import { foodDetails, foodKindName, foodComposition } from './food-panels.js';
import { temperatureAt } from './thermal.js';
import { DEPOT_CAPACITY, depotUsage, depotResourceUsage } from './storage.js';
import { RESOURCES } from './data.js';
import { OUTPUT_CAPACITY } from './industry.js';
import { quantity, resourceEntries } from './inventory.js';
import { recipeFor, productionEligibility } from './production.js';
import { CROPS, MEAL_RECIPES } from './food-data.js';
import { productionLinksDetails } from './production-links-panels.js';
import { productionConditionsDetails } from './production-conditions-panels.js';
import { depotItemFilterDetails } from './depot-item-filter-panels.js';
import { depotFoodFilterDetails } from './depot-food-filter-panels.js';
import { depotHoldDetails } from './depot-hold-panels.js';
import { itemReclamationDetails } from './item-reclamation-panels.js';

export const inventoryText = items => resourceEntries(items).filter(([, n]) => n > 0).map(([r, n]) => `${Number(n.toFixed(2))} ${r === 'air' ? 'breathing mix' : r}`).join(', ') || 'Empty';
export function physicalInventoryText(items) {
  const parts = [inventoryText(items)];
  const phases = {solid: 'ice', mixed: 'ice and liquid', liquid: 'liquid'};
  for (const [name, state] of [['packaged water', packagedWaterStatus(items)], ['mined ice', packagedIceStatus(items)]]) {
    if (state) parts.push(`${name}: ${(state.kelvin - KELVIN_ZERO).toFixed(1)} °C (${phases[state.phase]})`);
  }
  const mix = packagedAirStatus(items);
  if (mix) parts.push(`breathing mix at ${(mix.kelvin - KELVIN_ZERO).toFixed(1)} °C`);
  return parts.join(' · ');
}
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const number=value=>Number(value.toFixed(3));
function recipeInput(recipe) {
  if(recipe.reclaim)return `${recipe.input.tools} ${TOOL_MATERIALS[recipe.material].name} tool`;
  if(recipe.repair)return `${recipe.input.tools} worn tool, ${inventoryText({...recipe.input,tools:0})}`;
  if(!recipe.foodKinds)return inventoryText(recipe.input);
  return [foodComposition(recipe.foodKinds),inventoryText({...recipe.input,food:0})].filter(v=>v!=='Empty').join(', ');
}
function recipeOutput(recipe) {
  if(recipe.repair)return `${recipe.output.tools} repaired tool (same item)`;
  if(recipe.toolKind)return `${recipe.output.tools} ${TOOL_MATERIALS[recipe.material].name} ${TOOL_KINDS[recipe.toolKind].name}`;
  return recipe.outputKind?`${recipe.output.food} ${foodKindName(recipe.outputKind)}`:inventoryText(recipe.output);
}
const recipeTier=recipe=>recipe.tier===undefined?'':` · tier ${recipe.tier}`;
const reclamationDetails=recipe=>`<p class="crew-hint" data-tool-reclamation="${esc(recipe.id)}">Permanently removes one supplied ${esc(TOOL_MATERIALS[recipe.material].name)} tool of either kind, at any quality or condition. Fixed return: ${esc(inventoryText(recipe.output))} · ${recipe.duration} work.</p>`;
function recipeDetails(t,s,siteId) {
  const choices=t.building==='farm'?CROPS:t.building==='galley'?MEAL_RECIPES:t.building==='toolbench'?TOOL_RECIPES:null;
  if(!choices)return '';
  const selected=recipeFor(t,'selected'),active=recipeFor(t),batch=quantity(t.machine.batch)>0;
  const eligibility=s&&siteId?productionEligibility(s,s.sites[siteId],t,selected.id):null;
  const label=t.building==='farm'?'Crop':'Recipe';
  const requirementsLabel=batch?(active.id===selected.id?'Current batch requirements':'Next batch requirements'):'Recipe requirements';
  return `<form class="production-form" data-recipe-form data-simulation-action="production.recipe"><label>${label}<select name="production-recipe" aria-label="${label}">${Object.values(choices).filter(r=>r.selectable!==false).map(r=>`<option value="${esc(r.id)}" ${r.id===selected.id?'selected':''}>${esc(r.name)}${r.reclaim?' · destroys tool':''}${recipeTier(r)} · Production ${r.minSkill}</option>`).join('')}</select></label><button type="submit">Apply ${label.toLowerCase()}</button></form><dl>${batch?`<dt>Current batch</dt><dd>${esc(active.name)} · finishes before a change</dd>`:''}<dt>${batch?'Next batch':'Selected '+label.toLowerCase()}</dt><dd>${esc(selected.name)}${recipeTier(selected)} · requires Production ${selected.minSkill}</dd></dl>${selected.reclaim?reclamationDetails(selected):''}${eligibility?`<p class="crew-hint" data-production-reason="${esc(eligibility.blockedCode||'ready')}">${esc(eligibility.message||'Qualified crew can operate this recipe.')}</p><dl aria-label="${requirementsLabel}">${eligibility.requirements.map(r=>`<dt>${esc(r.kind?foodKindName(r.kind):r.resource==='food'?'Unprepared food':r.resource==='tools'&&selected.reclaim?`${TOOL_MATERIALS[selected.material].name} tool`:r.resource==='tools'&&selected.repair?'Worn tool':r.resource)}</dt><dd>Needs ${number(r.required)} · ${number(r.delivered)} delivered · ${number(r.available)} available · ${number(r.missing)} missing</dd>`).join('')}</dl>`:''}<p class="crew-hint">Changes apply to the next batch. The current batch keeps its ingredients and work.</p>`;
}
function depotLimitsDetails(t, s, siteId) {
  return `<details data-panel-key="depot-limits"><summary>Delivery limits</summary>
    <p class="crew-hint">Blank uses the shared ${DEPOT_CAPACITY}-unit capacity. Zero stops new deliveries of that resource. Lowering a limit keeps existing stock and reservations.</p>
    ${RESOURCES.map(resource => {
      const usage = s ? depotResourceUsage(s, siteId, t, resource) : { stored: t.stock?.[resource] || 0, reserved: 0, incoming: 0, limit: t.storage.limits?.[resource] ?? null };
      const label = resource === 'air' ? 'Breathing mix' : resource;
      return `<form class="production-form" data-depot-limit-form data-resource="${resource}" data-simulation-action="depot.limit"><label>${label} limit<input name="depot-limit" aria-label="${label} delivery limit" type="number" min="0" max="${DEPOT_CAPACITY}" step="1" value="${usage.limit ?? ''}" placeholder="Shared capacity"></label><p class="crew-hint">Stored ${number(usage.stored)} · reserved ${number(usage.reserved)} · incoming ${number(usage.incoming)}</p><button type="submit">Apply limit</button></form>`;
    }).join('')}
  </details>`;
}
export function storageDetails(t, s = null, siteId = null, linksDraft = null, conditionsDraft = null, itemFilterDraft = null, foodFilterDraft = null, holdsDraft = null, reclamationDraft = null) {
  const temp = s ? temperatureAt(s.sites[siteId],t.x,t.y,t.z) : 20;
  if (t.building === 'stockpile') {
    const usage = s ? depotUsage(s, siteId, t) : { used: quantity(t.stock), reserved: 0, incoming: 0 };
    return `<hr><div class="eyebrow">DEPOT STORAGE</div><p>${esc(physicalInventoryText(t.stock))}</p>${foodDetails(t.stock, temp)}${itemsDetails(t.stock,null,s?{state:s,site:siteId,tile:t,source:'stock'}:null)}
      <dl><dt>Occupied</dt><dd>${Number(usage.used.toFixed(2))} / ${DEPOT_CAPACITY} units</dd><dt>Reserved for jobs</dt><dd>${Number(usage.reserved.toFixed(2))}</dd><dt>On the way</dt><dd>${Number(usage.incoming.toFixed(2))}</dd></dl>
      <div class="eyebrow">ACCEPTED RESOURCES</div><div class="storage-filters">${RESOURCES.map(r => `<button data-action="depot-filter" data-resource="${r}" aria-pressed="${t.storage.accepted.includes(r)}" class="${t.storage.accepted.includes(r) ? 'active' : ''}">${r === 'air' ? 'Breathing mix' : r}</button>`).join('')}</div>
      <p class="crew-hint">Room purpose can further restrict deliveries. Rejected stock stays usable until hauled to another accepting depot. Full depots leave excess cargo on the ground. Reserved supplies occupy space until collected.</p>
      ${depotLimitsDetails(t, s, siteId)}
      ${depotItemFilterDetails(t, siteId, itemFilterDraft)}
      ${depotFoodFilterDetails(t, siteId, foodFilterDraft)}
      ${depotHoldDetails(t, siteId, holdsDraft)}
      <div class="eyebrow">HAULING PRIORITY</div><div class="job-priority">${[[1, 'Low'], [3, 'Normal'], [5, 'Urgent']].map(([n, label]) => `<button data-action="depot-priority" data-priority="${n}" aria-pressed="${t.storage.priority === n}" class="${t.storage.priority === n ? 'active' : ''}">${label}</button>`).join('')}</div>
      <p class="crew-hint">Haulers prefer urgent destinations and restock higher-priority depots from lower-priority ones. Life-support deliveries are urgent; other machine deliveries follow their production priority. The resource bar counts available depot stock.</p>`;
  }
  const recipe = recipeFor(t), m = t.machine;
  if (!recipe || !m) return '';
  const supplyLinks = s && siteId ? productionLinksDetails(s, siteId, t.x, t.y, t.z ?? 0, linksDraft) : '';
  if (recipe.automatic) return supplyLinks;
  if (recipe.lifeSupport) return `<hr><div class="eyebrow">LIFE SUPPORT</div><p>${esc(m.status)}</p><dl><dt>Make-up supply</dt><dd>${esc(physicalInventoryText(m.input))}</dd></dl><p class="crew-hint">Power recycles exhaled gas. Crew deliver breathing mix to replace leaks and suit refills. Make more in an atmosphere processor.</p><button data-action="machine" aria-pressed="${m.enabled}">${m.enabled ? 'Pause life support' : 'Resume life support'}</button>${supplyLinks}`;
  const startConditions = s && siteId ? productionConditionsDetails(s, siteId, t.x, t.y, t.z ?? 0, conditionsDraft) : '';
  const job = s?.jobs.find(j => j.kind === 'operate' && j.site === siteId && j.x === t.x && j.y === t.y);
  const operator = s?.crew.find(c => c.id === job?.worker), o = m.order, selectedRecipe = recipeFor(t,'selected');
  const stockOrders = !selectedRecipe.repair && !selectedRecipe.reclaim;
  const ice = t.building === 'iceProcessor' && s && siteId
    ? productionEligibility(s, s.sites[siteId], t).iceProcessing : null;
  return `<hr><div class="eyebrow">PRODUCTION</div><p>${esc(m.status)}</p>${recipeDetails(t,s,siteId)}${recipe.reclaim&&recipe.id!==selectedRecipe.id?reclamationDetails(recipe):''}<p data-production-yield>${esc(recipeInput(recipe))} → ${esc(recipeOutput(recipe))} · ${recipe.duration} work</p>${s&&siteId?itemReclamationDetails(s,siteId,t,reclamationDraft):''}
    <dl><dt>Operator</dt><dd>${operator ? esc(operator.name) : "Unassigned"}</dd><dt>Completed batches</dt><dd>${m.completed}</dd>${o.mode === "batches" ? `<dt>Batches remaining</dt><dd>${o.remaining}</dd>` : ""}<dt>Input buffer</dt><dd>${esc(physicalInventoryText(m.input))}</dd><dt>Active batch</dt><dd>${esc(physicalInventoryText(m.batch))}</dd><dt>Progress</dt><dd>${m.progress.toFixed(1)} / ${recipe.duration} work</dd>${ice ? `<dt>Heat still needed to melt ice</dt><dd>${number(ice.heatRemaining)} kJ</dd>` : ''}<dt>Output (${quantity(m.output)} / ${OUTPUT_CAPACITY})</dt><dd>${esc(physicalInventoryText(m.output))}</dd></dl>
    ${t.building==='galley'?'<p class="crew-hint">Uses unprepared food only. Stock target counts prepared food; cooking preserves ingredient age. Quality benefits crew when eaten.</p>':''}
    ${m.legacyCrop ? '<p class="crew-hint">This crop was started before nutrient supplies were introduced. It finishes with its original water; the next crop needs fertilizer.</p>' : ''}
    ${foodDetails(m.input, temp, "Input food")}${foodDetails(m.batch, temp, "Batch ingredients")}${foodDetails(m.output, temp, "Output food")}${itemsDetails(m.input,'Input items')}${itemsDetails(m.batch,'Active batch items')}${itemsDetails(m.output,'Output items',s?{state:s,site:siteId,tile:t,source:'output'}:null)}
    <p class="crew-hint">Enable Production for operators and Hauling for deliveries. Skill and recovery affect throughput. Started batches keep their ingredients and work.</p>
    <form class="production-form" data-production-form>
      <label>Production order<select name="production-mode" aria-label="Production order">${[['continuous', 'Continuous'], ['batches', 'Fixed batches'], ...(stockOrders?[['stock', 'Stock target']]:[])].map(([mode, name]) => `<option value="${mode}" ${o.mode === mode ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
      <label>${stockOrders?'Batch count / stock target':'Batch count'}<input name="production-limit" aria-label="${stockOrders?'Batch count or stock target':'Batch count'}" type="number" required min="0" max="1000" step="1" value="${o.limit}"></label>
      <p class="crew-hint">${selectedRecipe.reclaim?'Continuous permanently reclaims every matching supplied tool and ignores the amount. Fixed batches stop after their count; stock targets are unavailable. Source links and depot supply holds can restrict supplies.':selectedRecipe.repair?'Continuous repairs supplied worn tools and ignores the amount. Fixed batches stop after their count; stock targets are unavailable.':'Continuous ignores the amount. Stock targets count available products and promised output on this site.'} Existing batches finish when you change an order.</p><button type="submit">Apply order</button>
    </form><div class="job-priority" aria-label="Production priority">${[[1, 'Low'], [3, 'Normal'], [5, 'Urgent']].map(([n, label]) => `<button data-action="production-priority" data-priority="${n}" aria-pressed="${o.priority === n}" class="${o.priority === n ? 'active' : ''}">${label}</button>`).join('')}</div><button data-action="machine" aria-pressed="${m.enabled}">${m.enabled ? 'Pause production' : 'Resume production'}</button>${supplyLinks}${startConditions}`;
}
