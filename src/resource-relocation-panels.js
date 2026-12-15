import { RESOURCES } from './data.js';
import { tileAt } from './spatial.js';
import { pileHoldStatus } from './depot-holds.js';
import { RESOURCE_MOVE_RESOURCES, resourceRelocationSources, resourceRelocationStatus } from './resource-relocation.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = value => Number((value || 0).toFixed(3));
const slot = (tile,kind) => kind === 'output' ? tile?.building === 'sanitary' ? tile.sanitary?.output : tile?.machine?.output : tile?.[kind];
const kinds = ['stock','drop','imports','output'];
const choicesAt = (state,site,tile) => resourceRelocationSources(state,site,tile.x,tile.y,tile.z ?? 0)
  .map(choice => ({...choice,resources:choice.resources.filter(r=>RESOURCE_MOVE_RESOURCES.includes(r.resource))})).filter(choice=>choice.resources.length);
const selectedChoice = draft => draft?.choices.find(choice=>choice.kind===draft.source)?.resources.find(choice=>choice.resource===draft.resource);
const initialAmount = choice => String(Math.min(1,choice?.available || 1));

export function createResourceRelocationDrafts() {
  let state = null, nextOwner = 0; const drafts = new Map();
  return {
    current(s,site,x,y,z=0) {
      if (state !== s) { state = s; drafts.clear(); }
      const key = `${site}:${x}:${y}:${z}`, tile = s?.sites?.[site] && tileAt(s.sites[site],{x,y,z});
      if (!tile) { drafts.delete(key); return null; }
      let draft = drafts.get(key);
      if (!draft || draft.tile !== tile || draft.building !== tile.building || kinds.some(kind=>draft.slots[kind]!==slot(tile,kind))) {
        draft = {owner:++nextOwner,state:s,site,tile,building:tile.building,slots:Object.fromEntries(kinds.map(kind=>[kind,slot(tile,kind)])),source:null,resource:null,amount:'1'};
        drafts.set(key,draft);
      }
      draft.choices = choicesAt(s,site,tile);
      if (!selectedChoice(draft)) {
        const source = draft.choices.find(choice=>choice.kind===draft.source) || draft.choices[0];
        draft.source = source?.kind ?? null; draft.resource = source?.resources[0]?.resource ?? null;
        draft.amount = initialAmount(selectedChoice(draft));
      }
      return draft;
    },
  };
}

export function resourceRelocationFormMatches(form,draft,site,selected) {
  const data = form?.dataset;
  return !!data && !!draft && !!selected && !selected.crew && data.resourceMoveOwner === String(draft.owner) && data.site === site &&
    Number(data.x) === selected.x && Number(data.y) === selected.y && Number(data.z) === (selected.z ?? 0) &&
    (data.source === undefined || data.source === draft.source && data.resource === draft.resource);
}

export function readResourceRelocationForm(form,draft,field='amount') {
  if (!draft || !form?.elements) return false;
  if (field === 'resource-move-source') {
    const source = draft.choices.find(choice=>choice.kind===form.elements['resource-move-source']?.value);
    if (!source) return false;
    draft.source=source.kind; draft.resource=source.resources[0].resource; draft.amount=initialAmount(selectedChoice(draft)); return true;
  }
  if (field === 'resource-move-resource') {
    const resource=form.elements['resource-move-resource']?.value;
    if (!draft.choices.find(choice=>choice.kind===draft.source)?.resources.some(choice=>choice.resource===resource)) return false;
    draft.resource=resource; draft.amount=initialAmount(selectedChoice(draft)); return true;
  }
  if (form.elements['resource-move-source']?.value !== draft.source || form.elements['resource-move-resource']?.value !== draft.resource) return false;
  const amount=form.elements['resource-move-amount']?.value;
  if (typeof amount !== 'string') return false;
  draft.amount=amount; return true;
}

function sourceReason(state,site,origin,source,resource,amount,owner,tileOwner) {
  const tile=state?.sites?.[site] && tileAt(state.sites[site],origin);
  if (!tile || tile !== tileOwner || slot(tile,source) !== owner) return 'This source has changed. Select its current location.';
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter a finite quantity greater than zero.';
  const choice=choicesAt(state,site,tile).find(choice=>choice.kind===source)?.resources.find(choice=>choice.resource===resource);
  if (!choice) return 'This resource is no longer in that public source.';
  if (choice.held) return source === 'drop' ? 'Release this ground-pile hold before moving these supplies.' : 'Release this depot’s supply hold before moving these supplies.';
  if (amount > choice.available) return `Only ${number(choice.available)} ${resource} is available at this source.`;
  return null;
}

export function createResourceRelocationPicker() {
  let pick=null;
  return {
    stop(){pick=null;},
    current(state,site){if(pick&&(pick.state!==state||pick.site!==site))pick=null;return pick;},
    begin(state,site,draft){
      if (!draft || draft.state !== state || draft.site !== site) return {ok:false,message:'Choose supplies at this site.'};
      const origin={x:draft.tile.x,y:draft.tile.y,z:draft.tile.z ?? 0}, amount=Number(draft.amount), owner=draft.slots[draft.source];
      const reason=sourceReason(state,site,origin,draft.source,draft.resource,amount,owner,draft.tile);
      if (reason) return {ok:false,message:reason};
      pick={state,site,origin,source:draft.source,resource:draft.resource,amount,owner,tile:draft.tile}; return {ok:true};
    },
    place(state,site,position,dispatch){
      const active=this.current(state,site);
      if (!active) return {ok:false,message:'Choose supplies at this site first.'};
      const reason=sourceReason(state,site,active.origin,active.source,active.resource,active.amount,active.owner,active.tile);
      if (reason) return {ok:false,message:reason};
      const result=dispatch(state,site,{...active.origin,kind:active.source},active.resource,active.amount,position.x,position.y,position.z ?? 0);
      if (result.ok) pick=null;
      return result;
    },
  };
}

export function resourceRelocationDetails(state,site,tile,draft) {
  if (!draft || draft.state !== state || draft.site !== site || draft.tile !== tile) return '';
  const held=pileHoldStatus(tile), pileResources=RESOURCES.filter(resource=>(tile.drop?.[resource] || 0)>0 || held.resources.includes(resource));
  if (!draft.choices.length && !pileResources.length) return '';
  const choice=selectedChoice(draft), source=draft.choices.find(item=>item.kind===draft.source), z=tile.z ?? 0;
  const attrs=`data-resource-move-owner="${draft.owner}" data-site="${esc(site)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${z}"`;
  return `<details data-resource-move-panel data-panel-key="resource-move-${esc(site)}-${tile.x}-${tile.y}-${z}"><summary data-resource-move-focus="summary">Move supplies and ground holds${held.resources.length?' · pickup held':''}</summary>
    <p class="crew-hint">Choose public supplies, then a destination on this site. Crew carry them there and hold that resource’s ground pile on arrival. Food can spoil during the move; lost food is not replaced.</p>
    ${choice ? `<form class="production-form" data-resource-move-form data-simulation-action="resource.relocate" ${attrs} data-source="${esc(draft.source)}" data-resource="${esc(draft.resource)}">
      <label>Source<select name="resource-move-source" data-resource-move-focus="source">${draft.choices.map(item=>`<option value="${esc(item.kind)}"${item.kind===draft.source?' selected':''}>${esc(item.label)}</option>`).join('')}</select></label>
      <label>Resource<select name="resource-move-resource" data-resource-move-focus="resource">${source.resources.map(item=>`<option value="${esc(item.resource)}"${item.resource===draft.resource?' selected':''}>${esc(item.resource)}${item.held?' · held':''}</option>`).join('')}</select></label>
      <p>${number(choice.stored)} stored · ${number(choice.available)} available${choice.held?` · ${draft.source==='drop'?'Ground-pile':'Depot supply'} pickup held`:''}.</p>
      <label>Quantity<input name="resource-move-amount" data-resource-move-focus="amount" type="number" step="any" min="0" value="${esc(draft.amount)}" required></label>
      <button type="submit" data-resource-move-focus="choose"${choice.held || choice.available<=0?' disabled':''}>Move and hold · choose destination</button>
      ${choice.held?'<p class="crew-hint">Release the source hold to make supplies available.</p>':''}
    </form>`:'<p>No bulk supplies are available at this cell.</p>'}
    ${pileResources.length?`<p class="crew-hint">Ground-pile holds persist when empty and include future arrivals. They do not stop wildlife feeding or decay.</p><ul class="crew-memories">${pileResources.map(resource=>{
      const enabled=held.resources.includes(resource);
      return `<li>${esc(resource)} · ${number(tile.drop?.[resource])} loose · ${enabled?'pickup held':'pickup allowed'}<br><button type="button" data-action="pile-hold" data-simulation-action="pile.hold" data-resource="${esc(resource)}" data-enabled="${!enabled}" data-resource-move-focus="pile:${esc(resource)}" ${attrs}>${enabled?'Release ground-pile hold':'Hold ground-pile pickup'}</button></li>`;
    }).join('')}</ul>`:''}
  </details>`;
}

export function resourceRelocationJobDetails(state,job) {
  if(job.kind!=='relocateResource')return '';
  const status=resourceRelocationStatus(state,job);
  return `<div class="eyebrow">SUPPLY MOVE</div><p>${number(status.requested)} ${esc(status.resource)} requested · ${number(status.reserved)} awaiting pickup · ${number(status.carried)} carried · ${number(status.staged)} staged${status.lost?` · ${number(status.lost)} lost to spoilage`:''}<br>Destination ${status.target.x} / ${status.target.y} · floor ${status.target.z}${status.blockedReason?`<br>${esc(status.blockedReason)}`:''}<br>Ground-pile pickup held on arrival.</p>`;
}

export function restoreResourceMoveFocus(root,key,reopen=false) {
  if (!key) return;
  const element=[...root.querySelectorAll('[data-resource-move-focus]')].find(node=>node.dataset.resourceMoveFocus===key);
  if(reopen && element){const panel=element.closest('[data-resource-move-panel]');if(panel)panel.open=true;}
  if(element&&!element.disabled&&!element.closest('details:not([open])'))element.focus({preventScroll:true});
}
