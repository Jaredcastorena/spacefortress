import { WORK_SHIFTS, crewShiftStatus } from './crew-shifts.js';
import { LIFE_POLICIES } from './crew-life.js';
import { isResident } from './outposts.js';
import { planetDefinitions } from './region.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const local=(state,crew)=>!!state?.sites?.[crew?.site] && (crew.site==='surface'||isResident(state,crew.id,crew.site));
function currentOwner(view) {
  return !!view && view.state?.crew?.includes(view.crew) && view.crew.site===view.site && (view.crew.z??0)===view.z;
}

export function createCrewShiftView() {
  let state=null,nextOwner=0;const views=new Map();
  return {current(s,crew) {
    if(state!==s){state=s;views.clear();}
    if(!crew||!s?.crew?.includes(crew))return null;
    let view=views.get(crew.id);
    if(!view||view.crew!==crew||!currentOwner(view)){
      view={owner:++nextOwner,state:s,crew,site:crew.site,z:crew.z??0};views.set(crew.id,view);
    }
    return view;
  }};
}

export function crewShiftControlMatches(control,view) {
  const data=control?.dataset;
  return !!data && !control.disabled && currentOwner(view) && view.crew.health>0 && local(view.state,view.crew) &&
    data.crewShiftOwner===String(view.owner) && data.crew===view.crew.id && data.site===view.site &&
    data.z===String(view.z) && Object.hasOwn(WORK_SHIFTS,data.shift);
}

export function crewShiftDetails(state,crew,view=null) {
  if(!crew||!state?.crew?.includes(crew))return '';
  view ||= createCrewShiftView().current(state,crew);
  if(!currentOwner(view)||view.state!==state||view.crew!==crew)return '';
  const status=crewShiftStatus(state,crew),editable=crew.health>0&&local(state,crew);
  const planet=status.planetId&&planetDefinitions(state)[status.planetId],hasClock=typeof status.daylight==='boolean';
  const clock=hasClock?`${planet?.name||status.planetId} · ${status.daylight?'Daylight':'Night'}${Number.isFinite(status.ticksUntilChange)?` · ${status.daylight?'Night':'Daylight'} in ${status.ticksUntilChange} ticks`:''}`:'No local planet clock';
  const duty=crew.health<=0?'Deceased':status.manualRest?'Off duty · manual rest':status.offDuty?hasClock?'Off duty · outside scheduled shift':'Off duty · no local clock':'On duty · schedule permits work';
  return `<details data-panel-key="crew-shift-${esc(crew.id)}" data-crew-shift-panel><summary data-crew-shift-focus="summary">Work shift</summary>
    <dl><dt>Assigned shift</dt><dd data-crew-shift-assignment="${esc(status.shift)}">${esc(WORK_SHIFTS[status.shift])}</dd><dt>Local clock</dt><dd data-crew-shift-clock>${esc(clock)}</dd><dt>Current duty</dt><dd data-crew-shift-duty="${crew.health<=0?'deceased':status.offDuty?'off':'on'}">${duty}</dd><dt>Personal routine</dt><dd>${esc(LIFE_POLICIES[crew.life?.policy]||crew.life?.policy||'Balanced')}</dd></dl>
    <div class="job-priority" aria-label="Work shift">${Object.entries(WORK_SHIFTS).map(([shift,label])=>`<button type="button" data-action="crew-shift" data-simulation-action="crew.shift" data-crew="${esc(crew.id)}" data-shift="${shift}" data-crew-shift-owner="${view.owner}" data-site="${esc(view.site)}" data-z="${view.z}" data-crew-shift-focus="${shift}" aria-pressed="${status.shift===shift}" class="${status.shift===shift?'active':''}"${editable?'':' disabled'}>${esc(label)}</button>`).join('')}</div>
    ${editable?'':`<p class="crew-hint" data-crew-shift-readonly>${crew.health<=0?'Shifts can only be changed for living crew.':'Shifts can only be changed for surface crew or local residents. Travel and visiting crew are read only.'}</p>`}
    <p class="crew-hint">Day and night shifts follow this crew member’s local planet clock. Any time removes the schedule restriction. A scheduled shift without a local clock waits off duty.</p>
    <p class="crew-hint">Changing a shift keeps the personal routine unchanged. Manual Off duty still prevents new work; Focus on work does not override a shift. Normal recovery, safe cargo delivery, active rescue and committed travel keep their existing priority. Already paid ingredients and work progress are retained when an operator steps away.</p>
  </details>`;
}

export function restoreCrewShiftFocus(inspector,key) {
  if(!key)return;
  const controls=[...inspector.querySelectorAll('[data-crew-shift-focus]')];
  const target=controls.find(control=>control.dataset.crewShiftFocus===key&&!control.disabled)||controls.find(control=>control.dataset.crewShiftFocus==='summary');
  if(target&&(target.dataset.crewShiftFocus==='summary'||!target.closest('details:not([open])')))target.focus({preventScroll:true});
}
