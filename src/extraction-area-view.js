import { tileAt } from './spatial.js';
import { previewExtractionArea } from './extraction-area.js';
import { constructionExtractionDemand, constructionExtractionSummary } from './construction-extraction.js';
import { extractionConstructionSummaryText, extractionStockDraftValue, extractionStockMineralField, extractionStockSummaryText, validStockMineralChoice } from './extraction-order-panels.js';
import { extractionStockDemand } from './extraction-stock.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sameView=(a,b)=>!!a&&!!b&&a.site===b.site&&a.z===b.z&&a.revision===b.revision;
const settings=()=>({enabled:false,mode:'exhaust',count:'1',priority:'3',kind:'all',stockResource:'ore',stockMineral:'',stockTarget:'1'});
const mineralFor=draft=>draft.stockResource==='ore'?draft.stockMineral:'';
function options(draft) {
  const result={mode:draft.mode,count:draft.mode==='count'?Number(draft.count):undefined,priority:Number(draft.priority),kind:draft.kind};
  if(draft.mode==='stock'){
    const mineral=mineralFor(draft);
    result.stock={resource:draft.stockResource,target:Number(draft.stockTarget),...(mineral?{mineral}:{})};
  }
  return result;
}
const point=(position,z)=>position&&Number.isSafeInteger(position.x)&&Number.isSafeInteger(position.y)&&position.x>=0&&position.y>=0&&(position.z??z)===z?{x:position.x,y:position.y}:null;

export function createExtractionAreaView(preview=previewExtractionArea) {
  let scope=null,draft=settings(),drag=null,nextOwner=0;
  const sync=(state,site,view,mode)=>{
    if(!scope||scope.state!==state){draft=settings();drag=null;scope=null;}
    if(!scope||scope.site!==site||scope.mode!==mode||!sameView(scope.view,view)){
      drag=null;if(mode!=='mine')draft.enabled=false;
      scope={state,site,view:{...view},mode,owner:++nextOwner};
    }
    return scope;
  };
  const getPreview=()=>{
    if(!drag)return null;
    if(!drag.to)return {ok:false,code:'outside_map',message:'Move back onto this floor before releasing.'};
    const o=drag.options;
    return preview(scope.state,scope.site,drag.from,drag.to,o.mode,o.count,o.priority,scope.view.z,o.kind,...(o.stock?[o.stock]:[]));
  };
  const current=(state,site,view,mode)=>{
    sync(state,site,view,mode);
    const stockValue=draft.mode==='stock'?extractionStockDraftValue(draft.stockResource,draft.stockTarget,mineralFor(draft)):null;
    return {owner:scope.owner,draft:{...draft},dragging:!!drag,preview:getPreview(),...(draft.mode==='construction'?{constructionDemand:constructionExtractionSummary(constructionExtractionDemand(state,site))}:{}),...(stockValue?.ok?{stockDemand:extractionStockDemand(state,site,stockValue.stock)}:{})};
  };
  return {
    current,
    setOptions(state,site,view,mode,owner,values){
      sync(state,site,view,mode);
      if(mode!=='mine'||String(scope.owner)!==String(owner)||!values||typeof values.enabled!=='boolean'||!['count','exhaust','construction','stock'].includes(values.mode)||!['all','ice','ore','rock','salvage','volatile'].includes(values.kind)||!['1','3','5'].includes(values.priority)||typeof values.count!=='string'||values.mode==='stock'&&(!['ore','ice'].includes(values.stockResource)||typeof values.stockTarget!=='string'))return false;
      if(values.stockMineral!==undefined&&!validStockMineralChoice(values.stockMineral))return false;
      draft={...draft,...values};drag=null;return true;
    },
    begin(state,site,view,mode,event,position){
      sync(state,site,view,mode);
      const from=point(position,view.z);
      if(drag||mode!=='mine'||event.button!==0||event.isPrimary===false||!Number.isSafeInteger(event.pointerId)||!(draft.enabled||event.shiftKey)||!from||!tileAt(state.sites[site],{...from,z:view.z}))return false;
      drag={pointerId:event.pointerId,from,to:{...from},options:options(draft)};return true;
    },
    move(state,site,view,mode,event,position){
      sync(state,site,view,mode);
      if(!drag||drag.pointerId!==event.pointerId)return false;
      drag.to=point(position,view.z);return true;
    },
    finish(state,site,view,mode,event,position,dispatch){
      sync(state,site,view,mode);
      if(!drag||drag.pointerId!==event.pointerId)return null;
      const active=drag,to=point(position,view.z);drag=null;
      if(event.button!==0)return null;
      if(!to)return {ok:false,code:'outside_map',message:'Area selection cancelled outside this floor.'};
      const o=active.options;
      return dispatch(state,site,active.from,to,o.mode,o.count,o.priority,view.z,o.kind,...(o.stock?[o.stock]:[]));
    },
    cancel(pointerId){if(pointerId===undefined||drag?.pointerId===pointerId)drag=null;},
    overlay(state,site,view,mode){
      sync(state,site,view,mode);if(!drag)return null;
      const result=getPreview(),to=drag.to||drag.from,from={x:Math.min(drag.from.x,to.x),y:Math.min(drag.from.y,to.y)},end={x:Math.max(drag.from.x,to.x),y:Math.max(drag.from.y,to.y)};
      const targets=new Map((result?.targets||[]).map(target=>[`${target.x}:${target.y}`,target])),cells=[];
      if((end.x-from.x+1)*(end.y-from.y+1)<=4096){
        for(let y=from.y;y<=end.y;y++)for(let x=from.x;x<=end.x;x++)if(tileAt(state.sites[site],{x,y,z:view.z})){
          const target=targets.get(`${x}:${y}`);cells.push({x,y,z:view.z,matched:!!target,kept:!!target?.order});
        }
      }else for(const p of [from,end])if(tileAt(state.sites[site],{...p,z:view.z}))cells.push({...p,z:view.z,matched:false,kept:false});
      return {site,z:view.z,ok:!!result?.ok,cells};
    },
  };
}

export function extractionAreaFormValue(form) {
  const fields=form?.elements;if(!fields)return null;
  const result={enabled:!!fields['extraction-area-enabled']?.checked,mode:fields['extraction-area-mode']?.value,count:fields['extraction-area-count']?.value,priority:fields['extraction-area-priority']?.value,kind:fields['extraction-area-kind']?.value};
  if(fields['extraction-area-stock-resource'])result.stockResource=fields['extraction-area-stock-resource'].value;
  if(fields['extraction-area-stock-mineral'])result.stockMineral=fields['extraction-area-stock-mineral'].value;
  if(fields['extraction-area-stock-target'])result.stockTarget=fields['extraction-area-stock-target'].value;
  return result;
}

export function extractionAreaPreviewText(preview) {
  if(!preview)return 'Shift + primary drag selects an area. Enable Area drag for touch. Right or middle drag still pans.';
  return preview.ok?`${preview.createCount} new targets · ${preview.keepCount} existing orders kept · ${preview.totalBatches} new batches · ${preview.ignored} ignored. Release to designate.`:`Blocked: ${preview.message}`;
}

export function extractionAreaEditor(current) {
  const {draft,owner,preview,constructionDemand,stockDemand}=current;
  return `<details data-extraction-area-panel><summary>Area extraction${draft.enabled?' · drag enabled':''}</summary>
    <form data-extraction-area-form data-area-owner="${owner}">
      <label class="extraction-area-toggle"><input type="checkbox" name="extraction-area-enabled"${draft.enabled?' checked':''}> Area drag</label>
      <label>Targets<select name="extraction-area-kind">${['all','ice','ore','rock','salvage','volatile'].map(kind=>`<option value="${kind}"${kind===draft.kind?' selected':''}>${kind==='all'?'All extractable sources':kind}</option>`).join('')}</select></label>
      <label>Repeat<select name="extraction-area-mode"><option value="exhaust"${draft.mode==='exhaust'?' selected':''}>Exhaust each current source</option><option value="count"${draft.mode==='count'?' selected':''}>Batch count per new target</option><option value="construction"${draft.mode==='construction'?' selected':''}>For construction</option><option value="stock"${draft.mode==='stock'?' selected':''}>Usable stock target</option></select></label>
      <label${draft.mode!=='count'?' hidden':''}>Batches per new target<input name="extraction-area-count" type="number" min="1" max="1000" step="1" value="${esc(draft.count)}"${draft.mode!=='count'?' disabled':' required'}></label>
      <label${draft.mode!=='stock'?' hidden':''}>Stock resource<select name="extraction-area-stock-resource"${draft.mode!=='stock'?' disabled':''}>${['ore','ice'].map(resource=>`<option value="${resource}"${draft.stockResource===resource?' selected':''}>${resource}</option>`).join('')}</select></label>
      ${extractionStockMineralField(draft,true)}
      <label${draft.mode!=='stock'?' hidden':''}>Usable stock above held/reserved quantities<input name="extraction-area-stock-target" type="number" min="1" max="1000" step="1" value="${esc(draft.stockTarget)}"${draft.mode!=='stock'?' disabled':' required'}></label>
      <label>Future priority<select name="extraction-area-priority">${[['1','Low'],['3','Normal'],['5','High']].map(([value,label])=>`<option value="${value}"${value===draft.priority?' selected':''}>${label}</option>`).join('')}</select></label>
    </form>
    <p>Gold: new targets. Cyan: existing orders kept unchanged. Red: blocked selection.</p>
    <p>Count applies to each new target. Exhaust snapshots each finite source. Existing orders are never edited.</p>
    <p>For construction uses only ore deposits, ore terrain and rock terrain within the target filter, then waits when local construction ore demand is covered.</p>
    <p data-extraction-construction-summary${constructionDemand?'':' hidden'}>${esc(extractionConstructionSummaryText(constructionDemand))}</p>
    <p>Stock targets select only sources yielding the chosen resource and mineral within the target filter. Held and reserved quantities are excluded. The finite source limit still applies.</p>
    <p data-extraction-stock-summary${stockDemand?'':' hidden'}>${esc(extractionStockSummaryText(stockDemand))}</p>
    <p data-extraction-area-status aria-live="polite">${esc(extractionAreaPreviewText(preview))}</p>
  </details>`;
}
