import { BUILDINGS } from './data.js';
import { tileAt } from './spatial.js';
import { constructionPlansAt, constructionPlanStatus } from './construction-plans.js';
import { requiresConstructionFloor } from './construction-placement.js';
import { constructionSpec } from './materials.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={ready:'Ready for crew work',waiting:'Waiting',blocked:'Blocked',paused:'Paused'};
const snapshot=record=>JSON.stringify(record);

// Tokens belong to the current colony, site, tile and exact pending intent.
export function createConstructionPlanView() {
  let ownerState=null,nextOwner=0;const views=new Map();
  const current=(state,site,x,y,z=0,planId=undefined)=>{
    if(ownerState!==state){ownerState=state;views.clear();}
    for(const [id,view] of views)if(!state?.constructionPlans?.plans.includes(view.record))views.delete(id);
    const siteOwner=state?.sites?.[site],tile=siteOwner&&tileAt(siteOwner,{x,y,z}),records=tile?constructionPlansAt(state,site,x,y,z):[];
    const record=planId===undefined?records[0]:records.find(record=>record.id===planId);
    if(!record)return null;
    const signature=snapshot(record);let view=views.get(record.id);
    if(!view||view.siteOwner!==siteOwner||view.tile!==tile||view.record!==record||view.signature!==signature){
      view={owner:++nextOwner,state,site,siteOwner,tile,record,signature};views.set(record.id,view);
    }
    return view;
  };
  return {current,at(state,site,x,y,z=0){return constructionPlansAt(state,site,x,y,z).map(record=>current(state,site,x,y,z,record.id));}};
}

function currentView(view) {
  return !!view&&view.state?.sites?.[view.site]===view.siteOwner&&
    tileAt(view.siteOwner,{x:view.tile.x,y:view.tile.y,z:view.tile.z??0})===view.tile&&
    constructionPlansAt(view.state,view.site,view.tile.x,view.tile.y,view.tile.z??0).includes(view.record)&&snapshot(view.record)===view.signature;
}

export function constructionFoundationCost(building,material) {
  if(!requiresConstructionFloor(building))return '';
  return `Missing floor: + ${Object.entries(constructionSpec('floor',material).cost).map(([resource,amount])=>`${amount} ${resource}`).join(' · ')} (${material} floor)`;
}

export function constructionPlansDetails(state,site,tile,views) {
  return views.at(state,site,tile.x,tile.y,tile.z??0).map(view=>constructionPlanDetails(state,site,tile,view)).join('');
}

export function constructionPlanControlMatches(control,view,site,selected) {
  const data=control?.dataset;
  return !!data&&currentView(view)&&!!selected&&!selected.crew&&view.site===site&&
    (selected.site===undefined||selected.site===site)&&data.planOwner===String(view.owner)&&data.planId===view.record.id&&
    data.site===site&&Number(data.x)===selected.x&&Number(data.y)===selected.y&&Number(data.z)===(selected.z??0)&&
    view.tile.x===selected.x&&view.tile.y===selected.y&&(view.tile.z??0)===(selected.z??0);
}

export function constructionPlanDetails(state,site,tile,view) {
  if(!currentView(view)||view.state!==state||view.site!==site||view.tile!==tile)return '';
  const record=view.record,status=constructionPlanStatus(state,record);
  const attrs=`data-plan-owner="${view.owner}" data-plan-id="${esc(record.id)}" data-site="${esc(site)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${tile.z??0}"`;
  const foundation=status.foundation,focus=key=>`${esc(record.id)}:${key}`;
  const foundationText=foundation?.state==='planned'?`Waits for the separate ${foundation.material||''} floor plan.`:foundation?.state==='active'?`Waits for the paid ${foundation.material||''} floor job to finish.`:foundation?.state==='missing'?'Needs a habitat floor. Add a floor plan at this tile to continue.':'';
  return `<details data-construction-plan-panel data-panel-key="construction-plan-${esc(record.id)}"><summary data-construction-plan-focus="${focus('summary')}">Construction plan · ${esc(BUILDINGS[record.building]?.name||record.building)} · ${esc(labels[status.state]||status.state)}</summary>
    <p>${esc(BUILDINGS[record.building]?.name||record.building)} · floor ${record.z}${record.material?` · ${esc(record.material)}`:''} · ${record.priority===5?'High':record.priority===1?'Low':'Normal'} priority</p>
    <p data-construction-plan-status="${esc(status.state)}">${esc(labels[status.state]||status.state)}${status.blockedReason?`<br>${esc(status.blockedReason)}`:''}</p>
    ${foundation?`<p data-construction-foundation="${esc(foundation.state)}" data-foundation-plan="${esc(foundation.plan||'')}" data-foundation-job="${esc(foundation.job||'')}">${esc(foundationText)} Equipment supplies are reserved only after the floor is complete.</p>`:''}
    <dl>${Object.entries(status.cost).map(([resource,amount])=>`<dt>${esc(resource)}</dt><dd>${esc(status.available[resource]??0)} reachable / ${esc(amount)} needed</dd>`).join('')}</dl>
    <button type="button" data-action="construction-plan-enable" data-simulation-action="construction.plan.enable" data-enabled="${!record.enabled}" data-construction-plan-focus="${focus('enable')}" ${attrs}>${record.enabled?'Pause plan':'Resume plan'}</button>
    <button type="button" data-action="construction-plan-remove" data-simulation-action="construction.plan.remove" data-construction-plan-focus="${focus('remove')}" ${attrs}>Remove plan</button>
    <p class="crew-hint">This plan holds no supplies. When workers, access and materials are ready, it becomes an ordinary construction job and this plan disappears. Existing work at this tile stays separate.</p>
    ${foundation?'<p class="crew-hint">Pause or remove affects only this plan. A removed floor plan is not recreated automatically.</p>':''}
  </details>`;
}

export function restoreConstructionPlanFocus(root,key) {
  if(!key)return;
  const field=[...root.querySelectorAll('[data-construction-plan-focus]')].find(element=>element.dataset.constructionPlanFocus===key);
  if(field&&!field.disabled&&!field.closest('details:not([open])'))field.focus({preventScroll:true});
}
