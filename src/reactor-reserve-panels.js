import { tileAt } from './spatial.js';
import { REACTOR_RESERVE_RULES, reactorReserveStatus } from './reactor-reserve.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=value=>Number(value.toFixed(2));
const snapshot=policy=>JSON.stringify(policy?[policy.startAt,policy.stopAt]:null);
function currentOwner(draft) {
  return !!draft&&draft.state?.sites?.[draft.site]===draft.siteOwner&&
    tileAt(draft.siteOwner,{x:draft.tile.x,y:draft.tile.y,z:draft.tile.z??0})===draft.tile&&
    draft.tile.building==='reactor'&&draft.tile.reactor===draft.reactor&&draft.tile.machine===draft.machine;
}
function resetFields(draft) {
  const policy=draft.tile.reactorReserve;
  draft.enabled=!!policy;draft.startAt=String(policy?.startAt??REACTOR_RESERVE_RULES.defaultStartAt);
  draft.stopAt=String(policy?.stopAt??REACTOR_RESERVE_RULES.defaultStopAt);
  draft.snapshot=snapshot(policy);draft.dirty=false;
}
export function createReactorReserveDrafts() {
  let ownerState=null,nextOwner=0;const drafts=new Map();
  const current=(state,site,x,y,z=0)=>{
    if(ownerState!==state){ownerState=state;drafts.clear();}
    const key=`${site}:${x}:${y}:${z}`,siteOwner=state?.sites?.[site],tile=siteOwner&&tileAt(siteOwner,{x,y,z});
    if(tile?.building!=='reactor'||!tile.reactor||!tile.machine){drafts.delete(key);return null;}
    let draft=drafts.get(key);
    if(!draft||!currentOwner(draft)||draft.tile!==tile){
      draft={owner:++nextOwner,state,site,siteOwner,tile,reactor:tile.reactor,machine:tile.machine};
      resetFields(draft);drafts.set(key,draft);
    }else if(!draft.dirty&&draft.snapshot!==snapshot(tile.reactorReserve))resetFields(draft);
    return draft;
  };
  return {current,reset(state,site,x,y,z=0){const draft=current(state,site,x,y,z);if(draft)resetFields(draft);return draft;}};
}
export function reactorReserveControlMatches(control,draft,site,selected) {
  const data=control?.dataset;
  return !!data&&currentOwner(draft)&&!!selected&&!selected.crew&&draft.site===site&&
    data.reactorReserveOwner===String(draft.owner)&&data.site===site&&data.building==='reactor'&&
    data.x===String(selected.x)&&data.y===String(selected.y)&&data.z===String(selected.z??0)&&
    selected.x===draft.tile.x&&selected.y===draft.tile.y&&(selected.z??0)===(draft.tile.z??0);
}
export function readReactorReserveForm(form,draft) {
  const enabled=form?.elements?.enabled?.checked,startAt=form?.elements?.startAt?.value,stopAt=form?.elements?.stopAt?.value;
  if(!currentOwner(draft)||typeof enabled!=='boolean'||typeof startAt!=='string'||typeof stopAt!=='string')return false;
  draft.enabled=enabled;draft.startAt=startAt;draft.stopAt=stopAt;draft.dirty=true;return true;
}
export function reactorReserveDraftValue(draft) {
  const startAt=Number(draft?.startAt),stopAt=Number(draft?.stopAt);
  if(!currentOwner(draft)||typeof draft.enabled!=='boolean'||String(draft.startAt).trim()===''||String(draft.stopAt).trim()===''||
    !Number.isSafeInteger(startAt)||!Number.isSafeInteger(stopAt)||startAt<REACTOR_RESERVE_RULES.minPercentage||
    stopAt>REACTOR_RESERVE_RULES.maxPercentage||startAt>=stopAt)
    return {ok:false,message:'Use whole percentages from 0 to 100, with stop above start.'};
  return {ok:true,enabled:draft.enabled,startAt,stopAt};
}
export function reactorReserveDetails(s,site,t,draft=null) {
  if(!s||s.sites?.[site?.id]!==site||!t)return '';
  const z=t.z??0,status=reactorReserveStatus(s,site.id,t.x,t.y,z);
  if(!status)return '';
  draft||=createReactorReserveDrafts().current(s,site.id,t.x,t.y,z);
  if(!currentOwner(draft)||draft.state!==s||draft.siteOwner!==site||draft.tile!==t)return '';
  const demand=running=>running?'Power requested':'Holding';
  const attrs=`data-reactor-reserve-owner="${draft.owner}" data-site="${esc(site.id)}" data-x="${t.x}" data-y="${t.y}" data-z="${z}" data-building="reactor"`;
  return `<details data-panel-key="reactor-reserve-${esc(site.id)}-${t.x}-${t.y}-${z}" data-reactor-reserve><summary data-reactor-reserve-focus="summary">Automatic battery reserve</summary>
    <p data-reactor-reserve-status="${status.configured?'configured':'unconfigured'}">${status.configured?'Automatic reserve configured':'Not configured · manual reactor control'}</p>
    <dl><dt>Connected battery charge</dt><dd>${number(status.charge)} / ${number(status.capacity)} kJ${status.percentage===null?'':` · ${number(status.percentage)}%`} · ${status.connectedBatteries} ${status.connectedBatteries===1?'bank':'banks'}</dd><dt>Circuit</dt><dd>${status.circuit===null?'Disconnected':esc(status.circuit)}</dd><dt>Committed automatic demand</dt><dd>${status.configured?demand(status.running):'Not configured'}</dd><dt>Next automatic demand</dt><dd>${status.configured?demand(status.nextRunning):'Not configured'}</dd>${status.configured?`<dt>Applied thresholds</dt><dd>Start at or below ${status.policy.startAt}% · stop at or above ${status.policy.stopAt}%</dd>`:''}</dl>
    ${status.capacity===0?'<p class="crew-hint" data-reactor-reserve-no-battery>No connected usable battery bank. An enabled reserve holds the reactor until a bank is connected.</p>':''}
    <form class="production-form" data-reactor-reserve-form data-simulation-action="reactor.reserve" ${attrs}>
      <label><input name="enabled" data-reactor-reserve-focus="enabled" type="checkbox" ${draft.enabled?'checked':''}>Enable automatic battery reserve</label>
      <label>Start at or below (%)<input name="startAt" data-reactor-reserve-focus="start" aria-label="Reactor start battery percentage" type="number" min="0" max="99" step="1" value="${esc(draft.startAt)}" required></label>
      <label>Stop at or above (%)<input name="stopAt" data-reactor-reserve-focus="stop" aria-label="Reactor stop battery percentage" type="number" min="1" max="100" step="1" value="${esc(draft.stopAt)}" required></label>
      <button type="submit" data-reactor-reserve-focus="apply">Apply reactor reserve</button>
      ${draft.dirty?'<p class="crew-hint" data-reactor-reserve-unsaved>Unsaved reserve settings.</p>':''}
    </form>
    <p class="crew-hint">Only usable battery banks on this reactor’s circuit count. Between thresholds, the committed automatic demand is retained. Next demand uses current charge before the next power transfer; applying settings assesses that charge immediately.</p>
    <p class="crew-hint">Power requested does not guarantee generation. Manual pause, output setting, fuel delivery, damage, fire and overheat protection still apply. Supply deliveries may continue. Clearing Enable and applying removes this reserve without changing manual controls or clearing an overheat trip.</p>
  </details>`;
}
export function restoreReactorReserveFocus(inspector,key) {
  if(!key)return;
  const controls=[...inspector.querySelectorAll('[data-reactor-reserve-focus]')];
  const target=controls.find(control=>control.dataset.reactorReserveFocus===key&&!control.disabled)||controls.find(control=>control.dataset.reactorReserveFocus==='summary');
  if(target&&(target.dataset.reactorReserveFocus==='summary'||!target.closest('details:not([open])')))target.focus({preventScroll:true});
}
