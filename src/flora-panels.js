import { floraStatus, gatheringEligibility, plantingEligibility, wateringEligibility } from './flora.js';
import { CULTIVATION, FLORA } from './flora-data.js';
import { RECIPES } from './data.js';
import { foodKindName } from './food-panels.js';
import { constructionSupplyLocations, siteWorkAllowed } from './construction.js';
import { availableInventory } from './inventory-reservations.js';
import { crewPathToPosition } from './navigation.js';
import { horizontalNeighbors, positionOf, sameCell, tileAt } from './spatial.js';
import { quantity } from './inventory.js';
import { inventoryText } from './industry-panels.js';
import { cultivationOrderAt, cultivationOrderStatus } from './cultivation-orders.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=value=>Number(value.toFixed(2));
const edibleSpecies=Object.keys(FLORA).filter(species=>FLORA[species].foodKind);
const ordinaryJob=j=>!['feed','hygiene','operate','animalCare','animalHarvest','animalTreat','animalLead','extinguish'].includes(j.kind);
const hasCultivatedPlant=tile=>Object.values(tile?.flora||{}).some(patch=>patch.origin==='cultivated');
function designationStatus(s,site,tile,eligibility) {
  if(!eligibility.ok)return eligibility;
  if(!siteWorkAllowed(s,site.id)&&(s.mission?.site!==site.id||s.mission.phase!=='working'))return {ok:false,code:'field_work',message:'Resume field work before assigning expedition orders.'};
  if(s.jobs.some(j=>j.site===site.id&&sameCell(positionOf(j),positionOf(tile))&&ordinaryJob(j)))return {ok:false,code:'claimed',message:'Work already designated here.'};
  const goals=horizontalNeighbors(positionOf(tile));
  if(!s.crew.some(c=>c.site===site.id&&c.health>0&&crewPathToPosition(s,site,c,goals)!==null))return {ok:false,code:'unreachable',message:'No crew can reach this tile. Clear a route or send crew here.'};
  const cost=eligibility.cost||{},selector=cost.food?{rawOnly:true,foodKinds:{[eligibility.foodKind]:cost.food}}:false;
  const sources=constructionSupplyLocations(s,site.id).filter(({t})=>crewPathToPosition(s,site,t,[positionOf(t)])!==null&&crewPathToPosition(s,site,t,goals)!==null);
  if(Object.entries(cost).some(([resource,amount])=>sources.reduce((sum,{t,kind})=>sum+availableInventory(s,site.id,positionOf(t),kind,resource,null,resource==='food'?selector:false),0)+1e-9<amount))return {ok:false,code:'supplies',message:cost.food?`Needs ${cost.food} reachable raw ${foodKindName(eligibility.foodKind)}. Prepared meals cannot be planted.`:`Needs ${cost.water} reachable water in a depot or loose pile.`};
  return eligibility;
}
function jobProgress(s,job,label) {
  const worker=s.crew.find(c=>c.id===job.worker),waiting=job.sources.reduce((sum,source)=>sum+quantity(source.items),0);
  const transit=Math.max(0,quantity(job.cost)-waiting-quantity(job.materials)-(job.missingFood||0));
  return `<div data-entity="${esc(job.id)}"><p>${esc(label)} · ${Math.round(100*(1-job.remaining/job.work))}% · ${worker?esc(worker.name):'Awaiting worker'}${job.blockedReason?` · ${esc(job.blockedReason)}`:''}</p>${quantity(job.cost)?`<dl><dt>Delivered supplies</dt><dd>${esc(inventoryText(job.materials))}</dd><dt>Awaiting pickup</dt><dd>${number(waiting)} units</dd><dt>In transit</dt><dd>${number(transit)} units</dd>${job.missingFood?`<dt>Replacement raw food</dt><dd>${number(job.missingFood)} ${esc(foodKindName(job.plantSpecies))}</dd>`:''}</dl>`:''}<button data-action="cancel" data-job="${esc(job.id)}" data-simulation-action="job.cancel">Cancel ${esc(label.toLowerCase())}</button></div>`;
}
function automaticTending(s,site,tile,plant) {
  const position=positionOf(tile),patch=tile.flora?.[plant.species];
  if(s.sites[site.id]!==site||tileAt(site,position)!==tile||patch?.origin!=='cultivated'||patch.generation!==plant.generation)return '';
  const order=cultivationOrderAt(s,site.id,tile.x,tile.y,position.z),status=order?cultivationOrderStatus(s,order):null;
  const current=!order||(order.species===plant.species&&order.generation===plant.generation);
  const context=`data-site="${esc(site.id)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${position.z}" data-species="${esc(plant.species)}" data-generation="${esc(plant.generation)}"`;
  const state=status?.state||'unconfigured',readable=value=>String(value).replaceAll('_',' ');
  const reason=!current?'This bed has been replanted. Apply settings to this planting explicitly.':status?.blockedReason?readable(status.blockedReason):'';
  const water=order?.water??true,harvest=order?.harvest??true,priority=order?.priority??3;
  return `<details data-cultivation-order ${context}${order?` data-order="${esc(order.id)}" data-order-generation="${esc(order.generation)}" data-order-species="${esc(order.species)}"`:''} data-panel-key="cultivation-order:${esc(site.id)}:${tile.x}:${tile.y}:${position.z}:${esc(plant.species)}"><summary>Automatic tending · ${!order?'Off':!current?'Plant changed':order.enabled?'On':'Paused'}</summary>
    <p class="crew-hint">Optional Production work for this planting. Automatic watering delivers ${CULTIVATION.waterDose} water when a full dose fits. Automatic harvest gathers mature food for hauling. Workers still need real supplies and a route.</p>
    <p data-cultivation-order-state="${esc(state)}">${!order?'Off until started.':esc(readable(state))}${reason?` · ${esc(reason)}`:''}</p>
    ${order?.jobId?`<p data-entity="${esc(order.jobId)}">Already ordered work may finish.</p>`:''}
    <label><input type="checkbox" data-cultivation-water ${water?'checked':''}> Automatic watering · ${CULTIVATION.waterDose} water per job</label>
    <label><input type="checkbox" data-cultivation-harvest ${harvest?'checked':''}> Automatic harvest</label>
    <label>Work priority <select data-cultivation-priority>${[[1,'Low'],[3,'Normal'],[5,'High']].map(([value,label])=>`<option value="${value}" ${priority===value?'selected':''}>${label}</option>`).join('')}</select></label>
    <p class="crew-hint">Select watering, harvest or both. This does not plant replacement beds.</p>
    <button data-action="cultivation-order-configure" data-simulation-action="cultivation.configure" ${!current&&order?.jobId?'disabled':''}>${!order?'Start automatic tending':!current?'Use this planting':'Save tending settings'}</button>
    ${order?`<button data-action="cultivation-order-enable" data-simulation-action="cultivation.enable" data-order="${esc(order.id)}" data-enabled="${!order.enabled}" ${!order.enabled&&!current?'disabled':''}>${order.enabled?'Pause future tending':'Resume future tending'}</button><button data-action="cultivation-order-remove" data-simulation-action="cultivation.remove" data-order="${esc(order.id)}">Remove tending order</button>`:''}
    <p class="crew-hint">Pausing or removing future tending lets already ordered work finish. Cancelling a tending job pauses future tending.</p>
  </details>`;
}
function orphanTending(s,site,tile) {
  const position=positionOf(tile);
  if(s.sites[site.id]!==site||tileAt(site,position)!==tile||hasCultivatedPlant(tile))return '';
  const order=cultivationOrderAt(s,site.id,tile.x,tile.y,position.z);
  if(!order)return '';
  return `<details data-cultivation-order data-cultivation-absent="true" data-site="${esc(site.id)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${position.z}" data-species="${esc(order.species)}" data-generation="" data-order="${esc(order.id)}" data-order-generation="${esc(order.generation)}" data-order-species="${esc(order.species)}" data-panel-key="cultivation-order:${esc(site.id)}:${tile.x}:${tile.y}:${position.z}:missing"><summary>Automatic tending · Bed missing</summary><p class="crew-hint">The planted bed is gone. Its old tending order will not adopt a replacement.</p><button data-action="cultivation-order-remove" data-simulation-action="cultivation.remove" data-order="${esc(order.id)}">Remove tending order</button><p class="crew-hint">Removing the order leaves already admitted work and its supplies under normal job rules.</p></details>`;
}
export function handleCultivationOrderAction(s,siteId,selected,button,bindings) {
  const action=button?.dataset?.action;
  if(!['cultivation-order-configure','cultivation-order-enable','cultivation-order-remove'].includes(action))return null;
  const stale=()=>({ok:false,code:'stale_cultivation_target',message:'This bed or its tending order changed. Inspect the current planting and try again.'});
  const section=button.closest?.('[data-cultivation-order]'),data=section?.dataset,site=s.sites[siteId];
  if(button.disabled||!data||!site||selected?.site!==siteId||data.site!==siteId)return stale();
  const position={x:selected.x,y:selected.y,z:selected.z??0};
  if(!['x','y','z'].every(key=>Number.isSafeInteger(position[key])&&data[key]===String(position[key])))return stale();
  const tile=tileAt(site,position),species=data.species,patch=tile?.flora?.[species];
  if(!tile||!['fungalcap','sunberry'].includes(species))return stale();
  const order=cultivationOrderAt(s,siteId,position.x,position.y,position.z);
  if((data.order??null)!==(order?.id??null)||(order&&(data.orderGeneration!==order.generation||data.orderSpecies!==order.species||order.site!==siteId||!sameCell(positionOf(order),position))))return stale();
  if(data.cultivationAbsent!==undefined) {
    if(data.cultivationAbsent!=='true'||data.generation!==''||hasCultivatedPlant(tile)||action!=='cultivation-order-remove'||!order||species!==order.species||button.dataset.order!==order.id||typeof bindings?.removeCultivationOrder!=='function')return stale();
    return bindings.removeCultivationOrder(s,order.id);
  }
  if(patch?.origin!=='cultivated'||typeof patch.generation!=='string'||patch.generation!==data.generation)return stale();
  if(action==='cultivation-order-configure') {
    const water=section.querySelector?.('[data-cultivation-water]'),harvest=section.querySelector?.('[data-cultivation-harvest]'),priority=section.querySelector?.('[data-cultivation-priority]')?.value;
    if(typeof water?.checked!=='boolean'||typeof harvest?.checked!=='boolean'||(!water.checked&&!harvest.checked)||!['1','3','5'].includes(priority)||typeof bindings?.configureCultivationOrder!=='function')return stale();
    return bindings.configureCultivationOrder(s,siteId,position.x,position.y,species,water.checked,harvest.checked,Number(priority),position.z);
  }
  if(!order||button.dataset.order!==order.id)return stale();
  if(action==='cultivation-order-enable') {
    if(!['true','false'].includes(button.dataset.enabled)||typeof bindings?.setCultivationOrderEnabled!=='function'||button.dataset.enabled==='true'&&(order.generation!==patch.generation||order.species!==species))return stale();
    return bindings.setCultivationOrderEnabled(s,order.id,button.dataset.enabled==='true');
  }
  if(typeof bindings?.removeCultivationOrder!=='function')return stale();
  return bindings.removeCultivationOrder(s,order.id);
}
function lichenCutDetails(s, site, tile, plant, jobs) {
  const job = jobs.find(j => j.kind === 'cutLichen');
  const cut = plant.cut, status = job ? cut : designationStatus(s, site, tile, cut);
  const reason = job ? 'pending' : status.code || 'ready';
  const label = job ? 'Ordered' : status.ok ? 'Ready' : 'Unavailable';
  const reasonId = `${plant.id}:cut-status`, { input, output } = RECIPES.recycler;
  return `<details data-lichen-cut data-panel-key="cut-${esc(plant.id)}" data-site="${esc(site.id)}"
      data-x="${tile.x}" data-y="${tile.y}" data-z="${tile.z ?? 0}" data-generation="${esc(plant.generation)}">
    <summary data-lichen-focus="summary">Cut lichen · ${label}</summary>
    <p>Cut ${cut.biomass} biomass for ${cut.waste} waste left here. Requires ${cut.minimum} biomass and ${cut.work} Production work. At least ${cut.minimum - cut.biomass} biomass stays for regrowth.</p>
    <button type="button" data-action="cutLichen" data-simulation-action="job.order" data-lichen-focus="cut"
      aria-describedby="${esc(reasonId)}" ${!status.ok || job ? 'disabled' : ''}>Order cut</button>
    <p class="crew-hint" id="${esc(reasonId)}" data-cut-reason="${esc(reason)}">${esc(job && cut.ok ? 'Cut already ordered.' : status.message)}</p>
    ${job ? jobProgress(s, job, 'Lichen cutting') : ''}
    <p class="crew-hint">Grazers eat the same patch and can interrupt the cut. A powered nutrient recycler turns ${input.waste} waste and ${input.water} water into ${output.fertilizer} fertilizer.</p>
  </details>`;
}

export function floraDetails(s,site,tile) {
  const plants=floraStatus(s,site,tile),jobs=s.jobs.filter(j=>j.site===site.id&&sameCell(positionOf(j),positionOf(tile)));
  const suitable=edibleSpecies.some(species=>plantingEligibility(s,site,tile,species).ok),floorSuffix=(tile.z??0)===0?'':`:${tile.z}`;
  const cultivate=suitable&&!plants.some(plant=>plant.foodKind);
  const plantJob=jobs.find(j=>j.kind==='plant');
  const orphanJobs=jobs.filter(j=>['waterPlant','gather'].includes(j.kind)&&!plants.some(plant=>plant.species===j.plantSpecies));
  const orphan=orphanTending(s,site,tile);
  if(!plants.length&&!cultivate&&!plantJob&&!orphanJobs.length&&!orphan)return '';
  const choices=cultivate?`<details data-cultivation data-panel-key="cultivate:${esc(site.id)}:${tile.x}:${tile.y}${floorSuffix}"><summary>Cultivate · ${tile.building==='planter'?'planter bed':'ground beds'}</summary><p class="crew-hint">Plant one food patch here. A Production worker carries matching raw food, then plants it. Dormant weather can pause later growth.</p>${edibleSpecies.map(species=>{
    const eligible=plantingEligibility(s,site,tile,species),status=designationStatus(s,site,tile,eligible),id=`cultivate:${site.id}:${tile.x}:${tile.y}:${species}${floorSuffix}:status`;
    return `<article><h3>${esc(foodKindName(eligible.foodKind))}</h3><p class="crew-hint">${eligible.cost.food} raw ${esc(foodKindName(eligible.foodKind))} · ${eligible.work} Production work</p><button data-action="plant" data-species="${esc(species)}" data-simulation-action="job.order" aria-describedby="${esc(id)}" ${!status.ok?'disabled':''}>Plant ${esc(foodKindName(eligible.foodKind))}</button><p class="crew-hint" id="${esc(id)}" data-plant-reason="${esc(plantJob?'pending':status.code||'ready')}">${esc(plantJob?'Planting already ordered.':status.message||'Ready for a Production worker.')}</p></article>`;
  }).join('')}<p class="crew-hint">Cultivated regrowth uses finite moisture. Watering costs ${CULTIVATION.waterDose} water and ${CULTIVATION.waterWork} Production work.</p></details>`:'';
  return `<section class="flora-panel"><hr><div class="eyebrow">${plants.some(p=>p.origin==='cultivated')?'FLORA & CULTIVATION':plants.length?'WILD FLORA':'CULTIVATION'}</div>${plants.map(plant=>{
    const cultivated=plant.origin==='cultivated',name=cultivated?`Cultivated ${foodKindName(plant.foodKind).toLowerCase()}`:plant.name;
    const job=jobs.find(j=>j.kind==='gather'&&j.plantSpecies===plant.species),waterJob=jobs.find(j=>j.kind==='waterPlant'&&j.plantSpecies===plant.species);
    const eligibility=plant.foodKind?designationStatus(s,site,tile,gatheringEligibility(s,site,tile,plant.species)):null;
    const reasonId=`${plant.id}:gather-status`;
    const water=cultivated?designationStatus(s,site,tile,wateringEligibility(s,site,tile,plant.species)):null,waterId=`${plant.id}:water-status`;
    return `<article data-entity="${esc(plant.id)}" data-generation="${esc(plant.generation)}"><h3>${esc(name)} · ${esc(plant.stage)}</h3><p class="crew-hint">${esc(cultivated?`A planted ${tile.building==='planter'?'planter':'ground'} bed on floor ${tile.z??0}. Harvesting leaves living biomass for regrowth.`:plant.description)}</p><dl><dt>Biomass</dt><dd>${number(plant.biomass)} / 100</dd><dt>Growth</dt><dd>${esc(plant.growthReason||(plant.growthAllowed?'Suitable growing conditions':'Growth paused'))}</dd>${cultivated?`<dt>Moisture</dt><dd>${number(plant.moisture)} / ${CULTIVATION.moistureCapacity} water</dd>`:''}${plant.foodKind?`<dt>Harvest</dt><dd>${plant.yield} ${esc(foodKindName(plant.foodKind))} · ${plant.work} Production work</dd>`:''}</dl>${water?`<button data-action="waterPlant" data-species="${esc(plant.species)}" data-simulation-action="job.order" aria-describedby="${esc(waterId)}" ${!water.ok||waterJob?'disabled':''}>Water · ${CULTIVATION.waterDose} water</button><p class="crew-hint" id="${esc(waterId)}" data-water-reason="${esc(waterJob?'pending':water.code||'ready')}">${esc(waterJob?'Watering already ordered.':water.message||'Ready for a Production worker.')} · ${CULTIVATION.waterWork} Production work</p>${waterJob?jobProgress(s,waterJob,'Watering'):''}`:''}${eligibility?`<button data-action="gather" data-species="${esc(plant.species)}" data-simulation-action="job.order" aria-describedby="${esc(reasonId)}" ${!eligibility.ok||job?'disabled':''}>Gather ${esc(name)}</button><p class="crew-hint" id="${esc(reasonId)}" data-gather-reason="${esc(job?'pending':eligibility.code||'ready')}">${esc(job?'Gathering already ordered.':eligibility.message||'Ready for a Production worker. Gathered food waits here for hauling.')}</p>${job?jobProgress(s,job,'Gathering'):''}`:`<p class="crew-hint">Supports grazing. This lichen cannot be gathered for food.</p>${lichenCutDetails(s, site, tile, plant, jobs)}`}${cultivated?automaticTending(s,site,tile,plant):''}</article>`;
  }).join('')}${orphan}${choices}${plantJob?jobProgress(s,plantJob,'Planting'):''}${orphanJobs.map(job=>jobProgress(s,job,job.kind==='gather'?'Gathering':'Watering')).join('')}${plants.some(p=>p.origin!=='cultivated')?'<p class="crew-hint">Native regrowth uses no stored water or air. Harvested food keeps its age while carried or cooked.</p>':''}</section>`;
}
