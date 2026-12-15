import { tileAt } from './spatial.js';
import { extractionStatus } from './extraction.js';
import { extractionOrderAt, extractionOrderStatus } from './extraction-orders.js';
import { constructionExtractionDemand, constructionExtractionSummary } from './construction-extraction.js';
import { extractionStockDemand } from './extraction-stock.js';
import { MINERALS } from './mineral-laws.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sourceKey=source=>source?`${source.source}:${source.kind}`:'';
const sourceLabel=source=>source?`${source.kind} ${source.source}`:'No extractable source';
const stateLabels={active:'Batch in progress',queued:'Waiting for the next batch',waiting_construction:'Waiting for construction demand',waiting_stock:'Waiting for usable stock demand',paused:'Paused',completed:'Completed',depleted:'Original source depleted',source_changed:'Original source changed',blocked:'Waiting for work access'};
const constructionSource=source=>!!source&&((source.source==='deposit'&&source.kind==='ore')||(source.source==='terrain'&&['ore','rock'].includes(source.kind)));
const stockResourceForSource=source=>constructionSource(source)?'ore':source?.source==='deposit'&&source.kind==='ice'?'ice':null;
const snapshot=record=>JSON.stringify(record?[record.mode,record.remaining,record.priority,record.stock]:null);
function resetFields(draft) {
  draft.mode=draft.record?.mode || 'count';
  draft.count=String(Math.max(1,draft.record?.remaining || 1));
  draft.priority=String(draft.record?.priority || 3);
  draft.stockResource=stockResourceForSource(draft.source) || draft.record?.stock?.resource || 'ore';
  const mineral=draft.record?.stock?.mineral;
  draft.stockMineral=mineral&&(!draft.source||draft.source.assay?.id===mineral)?mineral:'';
  draft.stockTarget=String(draft.record?.stock?.target || 1);
  draft.snapshot=snapshot(draft.record);draft.dirty=false;
}

export function createExtractionOrderDrafts() {
  let ownerState=null,nextOwner=0;const drafts=new Map();
  const current=(state,site,x,y,z=0)=>{
    if(ownerState!==state){ownerState=state;drafts.clear();}
    const key=`${site}:${x}:${y}:${z}`,tile=state?.sites?.[site]&&tileAt(state.sites[site],{x,y,z});
    if(!tile){drafts.delete(key);return null;}
    const source=extractionStatus(tile,state.sites[site]),record=extractionOrderAt(state,site,x,y,z),identity=sourceKey(source),sourceOwner=source?.source==='deposit'?tile.deposit:null;
    if(!source&&!record){drafts.delete(key);return null;}
    let draft=drafts.get(key);
    if(!draft||draft.tile!==tile||draft.sourceKey!==identity||draft.sourceOwner!==sourceOwner||draft.record!==record){
      draft={owner:++nextOwner,state,site,tile,source,sourceKey:identity,sourceOwner,record};resetFields(draft);drafts.set(key,draft);
    } else {
      draft.source=source;draft.record=record;
      if(!draft.dirty&&draft.snapshot!==snapshot(record))resetFields(draft);
    }
    return draft;
  };
  return {current,reset(state,site,x,y,z=0){const draft=current(state,site,x,y,z);if(draft)resetFields(draft);return draft;}};
}

export function extractionOrderControlMatches(control,draft,site,selected) {
  const data=control?.dataset;
  return !!data&&!!draft&&!!selected&&!selected.crew&&data.extractionOwner===String(draft.owner)&&data.site===site&&
    Number(data.x)===selected.x&&Number(data.y)===selected.y&&Number(data.z)===(selected.z??0)&&
    data.extractionSource===draft.sourceKey&&data.extractionOrder===(draft.record?.id||'');
}

export function readExtractionOrderForm(form,draft) {
  if(!draft||!form?.elements)return false;
  const mode=form.elements['extraction-mode']?.value,count=form.elements['extraction-count']?.value,priority=form.elements['extraction-priority']?.value;
  const stockResource=form.elements['extraction-stock-resource']?.value,stockTarget=form.elements['extraction-stock-target']?.value;
  if(!['count','exhaust','construction','stock'].includes(mode)||mode==='construction'&&!constructionSource(draft.source)||mode==='stock'&&(!stockResourceForSource(draft.source)||typeof stockResource!=='string'||typeof stockTarget!=='string')||typeof count!=='string'||typeof priority!=='string')return false;
  if(typeof stockResource==='string')draft.stockResource=stockResource;
  const mineral=form.elements['extraction-stock-mineral']?.value;
  if(typeof mineral==='string')draft.stockMineral=mineral;
  if(typeof stockTarget==='string')draft.stockTarget=stockTarget;
  draft.mode=mode;draft.count=count;draft.priority=priority;draft.dirty=true;return true;
}

export function extractionOrderDraftValue(draft) {
  if(!draft?.source)return {ok:false,message:'Select a current extractable source before configuring an order.'};
  if(!['count','exhaust','construction','stock'].includes(draft.mode))return {ok:false,message:'Choose a batch count, exhaust the current source, extract for construction or set a usable stock target.'};
  if(draft.mode==='construction'&&!constructionSource(draft.source))return {ok:false,message:'Construction extraction requires an ore deposit, ore terrain or rock terrain.'};
  const priority=Number(draft.priority),count=draft.mode==='count'?Number(draft.count):undefined;
  if(![1,3,5].includes(priority))return {ok:false,message:'Choose low, normal or high priority for future batches.'};
  if(draft.mode==='count'&&(!Number.isSafeInteger(count)||count<1||count>1000))return {ok:false,message:'Choose 1 to 1000 remaining batches.'};
  if(draft.mode==='stock'){
    const value=extractionStockDraftValue(draft.stockResource,draft.stockTarget,draft.stockMineral);
    if(!value.ok)return value;
    if(stockResourceForSource(draft.source)!==value.stock.resource)return {ok:false,message:'Choose the ore or ice resource yielded by this source.'};
    if(value.stock.mineral&&value.stock.mineral!==draft.source.assay?.id)return {ok:false,message:'Choose the mineral yielded by this source.'};
    return {ok:true,mode:draft.mode,stock:value.stock,priority};
  }
  return {ok:true,mode:draft.mode,...(draft.mode==='construction'?{}:{count}),priority};
}

export const validStockMineralChoice=value=>value===''||typeof value==='string'&&Object.hasOwn(MINERALS,value);

export function extractionStockDraftValue(resource,targetText,mineral='') {
  const target=Number(targetText);
  if(!['ore','ice'].includes(resource))return {ok:false,message:'Choose ore or ice for the usable stock target.'};
  if(!Number.isSafeInteger(target)||target<1||target>1000)return {ok:false,message:'Choose a usable stock target from 1 to 1000.'};
  if(!validStockMineralChoice(mineral)||mineral&&resource!=='ore')return {ok:false,message:'Choose all ore or a single mineral for an ore target.'};
  return {ok:true,stock:{resource,target,...(mineral?{mineral}:{})}};
}

export function extractionStockMineralField(draft,area=false) {
  if(!area&&!draft.source?.assay)return '';
  const enabled=draft.mode==='stock'&&draft.stockResource==='ore';
  const choices=area?Object.values(MINERALS):[draft.source.assay];
  const options=choices.map(({id,name})=>`<option value="${esc(id)}"${draft.stockMineral===id?' selected':''}>Pure ${esc(name)}</option>`).join('');
  const field=area?'name="extraction-area-stock-mineral"':'name="extraction-stock-mineral" data-extraction-focus="stock-mineral"';
  return `<label${enabled?'':' hidden'}>Ore to count<select ${field}${enabled?'':' disabled'}><option value=""${draft.stockMineral?'':' selected'}>All ore</option>${options}</select></label>`;
}

const stockLabel = stock => stock.mineral ? `pure ${MINERALS[stock.mineral].name}` : stock.resource;
const priorityLabel = priority => ({ 1:'Low', 3:'Normal', 5:'High' })[priority] || 'None';

function stockSourceDetails(status) {
  const sources = status?.stockSources;
  if (!sources) return '';
  const priority = priorityLabel(status.priority);
  const readiness = sources.candidate ? 'Ready if needed' :
    status.state === 'active' && !status.enabled ? 'Active · future batches paused' :
    stateLabels[status.state] || 'Unavailable';
  return `<section data-extraction-stock-sources>
    <h3>Saved target · ${status.stock.target} ${esc(stockLabel(status.stock))}</h3>
    <p>${sources.selected} selected · ${sources.ready} ready · ${sources.active} active · ${sources.depleted} depleted</p>
    <dl><dt>This source</dt><dd data-stock-candidate="${sources.candidate}">${priority} · ${esc(readiness)}</dd>
      <dt>Highest ready</dt><dd>${priorityLabel(sources.bestPriority)}</dd>
      <dt>Ready above ${priority}</dt><dd>${sources.higherReady}</dd></dl>
    <p class="crew-hint">Across this site’s floors, High goes first among sources with the same resource, mineral choice and target. Normal follows, then Low. Ties rotate. Other orders keep their turns. More sources can help if demand remains. Crew and access are still required.</p>
  </section>`;
}

export function extractionStockSummaryText(summary) {
  if(!summary)return '';
  const amount=value=>String(Math.round(value*1000)/1000);
  const resource=stockLabel(summary);
  const purity=summary.mineral?' Mixed and unassayed ore are excluded.':'';
  return `Usable ${resource} stock: ${amount(summary.available)} available · ${summary.target} target · ${amount(summary.missing)} missing.${purity} ${summary.missing<=0?'Usable stock target is covered.':'Future batches wait for ordinary work access.'}`;
}

export function extractionConstructionSummaryText(summary) {
  if(!summary)return '';
  const amount=value=>String(Math.round(value*1000)/1000);
  return `Construction ore: ${amount(summary.oreRequired)} required · ${amount(summary.oreAvailable)} available · ${amount(summary.oreMissing)} missing. ${!summary.refineries?'Enable a refinery in construction mode.':summary.oreMissing<=0?'Construction ore demand is covered.':'Future batches wait for ordinary work access.'}`;
}

export function extractionOrderDetails(state,site,tile,draft) {
  if(!draft||draft.state!==state||draft.site!==site||draft.tile!==tile||tileAt(state.sites[site],{x:tile.x,y:tile.y,z:tile.z??0})!==tile)return '';
  const record=extractionOrderAt(state,site,tile.x,tile.y,tile.z??0),source=extractionStatus(tile);
  if(record!==draft.record||sourceKey(source)!==draft.sourceKey||(source?.source==='deposit'?tile.deposit:null)!==draft.sourceOwner)return '';
  if(!source&&!record)return '';
  const status=record&&extractionOrderStatus(state,record),ceiling=source?.source==='deposit'?Math.ceil(source.remaining/source.output[source.kind]):source?1:0;
  const constructionDemand=status?.constructionDemand||(draft.mode==='construction'?constructionExtractionSummary(constructionExtractionDemand(state,site)):null);
  const stockValue=draft.mode==='stock'?extractionOrderDraftValue(draft):null;
  const previewStock=stockValue?.ok&&(draft.dirty||!status?.stockDemand);
  const stockDemand=previewStock?extractionStockDemand(state,site,stockValue.stock):status?.stockDemand;
  const changed=record&&sourceKey(source)!==`${record.source}:${record.kind}`,canConfigure=!!source&&!(changed&&record.jobId);
  const attrs=`data-extraction-owner="${draft.owner}" data-site="${esc(site)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${tile.z??0}" data-extraction-source="${esc(draft.sourceKey)}" data-extraction-order="${esc(record?.id||'')}"`;
  return `<details data-extraction-order-panel data-panel-key="extraction-order-${esc(site)}-${tile.x}-${tile.y}-${tile.z??0}"><summary data-extraction-focus="summary">Repeat extraction${status?` · ${esc(stateLabels[status.state]||status.state)}`:''}</summary>
    <p>${esc(sourceLabel(source))} · floor ${tile.z??0}${source?` · ${ceiling} ${ceiling===1?'batch':'batches'} currently available`:''}</p>
    ${status?`<p data-extraction-status="${esc(status.state)}">${esc(stateLabels[status.state]||status.state)} · ${status.completed} completed · ${status.remaining} remaining · ${status.requested} requested${status.jobId?`<br>Active batch: ${esc(status.jobId)}`:''}${status.blockedReason?`<br>${esc(status.blockedReason)}`:''}</p>`:'<p>No repeating order at this target.</p>'}
    ${constructionDemand?`<p data-extraction-construction-summary>${esc(extractionConstructionSummaryText(constructionDemand))}</p>`:''}
    ${stockDemand?`<p data-extraction-stock-summary>${previewStock?'Unsaved preview · ':''}${esc(extractionStockSummaryText(stockDemand))}</p>`:''}
    ${stockSourceDetails(status)}
    ${record?`<button type="button" data-action="extraction-enable" data-simulation-action="extraction.enable" data-enabled="${!record.enabled}" data-extraction-focus="enable" ${attrs}${!record.enabled&&(!record.remaining||['completed','depleted','source_changed'].includes(record.stopReason)||changed)?' disabled':''}>${record.enabled?'Pause future batches':'Resume order'}</button>
    <button type="button" data-action="extraction-remove" data-simulation-action="extraction.remove" data-extraction-focus="remove" ${attrs}>Remove repeat order</button>`:''}
    <form class="production-form" data-extraction-order-form data-simulation-action="extraction.configure" ${attrs}>
      <label>Repeat mode<select name="extraction-mode" data-extraction-focus="mode"><option value="count"${draft.mode==='count'?' selected':''}>Remaining batch count</option><option value="exhaust"${draft.mode==='exhaust'?' selected':''}>Exhaust current source</option>${constructionSource(source)?`<option value="construction"${draft.mode==='construction'?' selected':''}>For construction</option>`:''}${stockResourceForSource(source)?`<option value="stock"${draft.mode==='stock'?' selected':''}>Usable stock target</option>`:''}</select></label>
      <label${draft.mode!=='count'?' hidden':''}>Remaining batches<input name="extraction-count" data-extraction-focus="count" type="number" min="1" max="1000" step="1" value="${esc(draft.count)}"${draft.mode!=='count'?' disabled':' required'}></label>
      <label${draft.mode!=='stock'?' hidden':''}>Stock resource<select name="extraction-stock-resource" data-extraction-focus="stock-resource"${draft.mode!=='stock'?' disabled':''}>${['ore','ice'].map(resource=>`<option value="${resource}"${draft.stockResource===resource?' selected':''}${stockResourceForSource(source)!==resource?' disabled':''}>${resource}</option>`).join('')}</select></label>
      ${extractionStockMineralField(draft)}
      <label${draft.mode!=='stock'?' hidden':''}>Usable stock above held/reserved quantities<input name="extraction-stock-target" data-extraction-focus="stock-target" type="number" min="1" max="1000" step="1" value="${esc(draft.stockTarget)}"${draft.mode!=='stock'?' disabled':' required'}></label>
      <label>Future batch priority<select name="extraction-priority" data-extraction-focus="priority">${[1,3,5].map(priority=>`<option value="${priority}"${String(priority)===draft.priority?' selected':''}>${priorityLabel(priority)}</option>`).join('')}</select></label>
      <button type="submit" data-extraction-focus="apply"${canConfigure?'':' disabled'}>${record?'Apply repeat order':'Start repeat order'}</button>
      ${draft.dirty?'<p class="crew-hint">Unsaved choices.</p>':''}
    </form>
    <p class="crew-hint">Count includes the active associated batch. Exhaust snapshots this source’s current batch limit; later impacts do not extend it. The order stops when this source changes or runs out.</p>
    ${constructionSource(source)?'<p class="crew-hint">For construction snapshots the same finite source and mines only while local building plans need ore. Use a refinery in construction mode. Covered demand waits; active work continues.</p>':''}
    ${stockResourceForSource(source)?'<p class="crew-hint">Usable stock targets snapshot the finite source. Held and reserved supplies do not cover the target; valid deliveries and mining promises do. Active work continues when the target is covered.</p>':''}
    <p class="crew-hint">Pause or remove stops future scheduling; active work continues. Future priority does not change an active batch. Manual job cancellation pauses its repeat order. Crew still need ordinary work access; extracted material stays in physical piles.</p>
    ${changed&&record.jobId?'<p class="crew-hint">The source changed while a batch was associated. Resolve that batch before targeting the new source.</p>':''}
  </details>`;
}

export function restoreExtractionOrderFocus(root,key) {
  if(!key)return;
  const field=[...root.querySelectorAll('[data-extraction-focus]')].find(element=>element.dataset.extractionFocus===key);
  if(field&&!field.disabled&&!field.closest('details:not([open])'))field.focus({preventScroll:true});
}
