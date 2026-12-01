import { crewAreaStatus } from './crew-areas.js';
import { shelterStatus } from './crew-shelter.js';
import { siteDefinition } from './region.js';
import { CREW_TRAFFIC_POLICIES } from './crew-traffic.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const areas = s => s.crewAreas?.areas || [];

export function createCrewAreaView() {
  let owner = null, painting = null; const sites = new Map(), crews = new Map();
  const check = s => { if (owner !== s) { owner = s; sites.clear(); crews.clear(); painting = null; } };
  const current = (s, site) => {
    check(s); if (!sites.has(site)) sites.set(site, { area: null, name: '', rename: '' });
    const draft = sites.get(site);
    if (draft.area && !areas(s).some(area => area.id === draft.area && area.site === site)) { draft.area = null; draft.rename = ''; painting = null; }
    return draft;
  };
  const selected = (s, site) => areas(s).find(area => area.id === current(s, site).area && area.site === site) || null;
  const select = (s, site, id) => { const draft = current(s, site), area = areas(s).find(area => area.id === id && area.site === site); draft.area = area?.id || null; draft.rename = area?.name || ''; painting = null; return draft; };
  const paint = (s, site, z) => { check(s); const area = selected(s, site); if (painting && (!area || painting.area !== area.id || painting.site !== site || painting.z !== z)) painting = null; return painting; };
  const crewDraft = (s, id) => {
    check(s); const status = crewAreaStatus(s, id), snapshot = JSON.stringify([status.workArea?.id || null, status.shelterArea?.id || null]);
    let draft = crews.get(id);
    if (!draft || !draft.dirty && draft.snapshot !== snapshot) { draft = { workArea: status.workArea?.id || '', shelterArea: status.shelterArea?.id || '', dirty: false, snapshot }; crews.set(id, draft); }
    for (const key of ['workArea', 'shelterArea']) if (draft[key] && !areas(s).some(area => area.id === draft[key])) draft[key] = '';
    return draft;
  };
  return { current, selected, select, paint, crewDraft,
    setPaint(s, site, z, add) { const area = selected(s, site); painting = area ? { area: area.id, site, z, add } : null; return painting; },
    stopPaint() { painting = null; },
    resetCrew(s, id) { crews.delete(id); return crewDraft(s, id); },
    overlay(s, site, z) { const area = selected(s, site); return area ? { id: area.id, name: area.name, site, cells: area.cells.filter(cell => cell.z === z).map(cell => ({ ...cell })) } : null; },
  };
}

export function crewAreaEditor(s, site, z, draft, painting = null, selection = null) {
  if (!s.sites[site]) return '<details data-panel-key="crew-areas" data-crew-areas><summary data-area-focus="summary">Areas</summary><p>Select a physical site to edit its areas.</p></details>';
  const local = areas(s).filter(area => area.site === site), selected = local.find(area => area.id === draft.area);
  const assigned = selected ? s.crew.filter(crew => crew.health > 0 && crew.areaPolicy?.shelterArea === selected.id) : [];
  const roomSelection = selection && !selection.crew && selection.site === site && selection.z === z;
  return `<details data-panel-key="crew-areas" data-crew-areas><summary data-area-focus="summary">Areas · ${esc(siteDefinition(s, site)?.name || site)}</summary>
    <form class="production-form" data-area-create-form data-simulation-action="area.create"><label>New area name<input name="area-name" data-area-focus="name" value="${esc(draft.name)}" maxlength="40" required></label><button type="submit" data-area-focus="create">Create empty area</button></form>
    <div class="production-form"><label>Area & overlay<select data-area-select data-area-focus="selection"><option value="">No selected area</option>${local.map(area => `<option value="${esc(area.id)}" ${selected?.id === area.id ? 'selected' : ''}>${esc(area.name)} · ${area.cells.length} cells</option>`).join('')}</select></label></div>
    ${selected ? `<form class="production-form" data-area-rename-form data-simulation-action="area.rename"><label>Area name<input name="area-rename" data-area-focus="rename" value="${esc(draft.rename)}" maxlength="40" required></label><button type="submit" data-area-focus="rename-apply">Rename area</button></form>
      <p data-area-count>${selected.cells.length} cells total · ${selected.cells.filter(cell => cell.z === z).length} on floor ${z}.</p>
      <div class="production-form"><label>Crew traffic preference<select data-area-traffic data-area="${esc(selected.id)}" data-area-focus="traffic" data-simulation-action="area.traffic">${Object.entries(CREW_TRAFFIC_POLICIES).map(([value, policy]) => `<option value="${value}" ${(selected.traffic || 'normal') === value ? 'selected' : ''}>${esc(policy.label)}</option>`).join('')}</select></label></div>
      <p class="crew-hint" data-area-traffic-scope>Applies to all crew routes at this site, including handlers escorting animals, regardless of work or shelter assignments. Autonomous animals keep their usual routing. Preferences do not block access, change walking speed, or guarantee safety.</p>
      <div class="area-actions"><button data-area-action="paint-add" data-ui-action="crew.area.paint_mode" data-area-focus="paint-add" aria-pressed="${painting?.add === true}">Add hexes</button><button data-area-action="paint-erase" data-ui-action="crew.area.paint_mode" data-area-focus="paint-erase" aria-pressed="${painting?.add === false}">Erase hexes</button><button data-area-action="paint-stop" data-ui-action="crew.area.paint_stop" data-area-focus="paint-stop" ${painting ? '' : 'disabled'}>Finish marking</button></div>
      <p data-area-paint-status>${painting ? `${painting.add ? 'Adding' : 'Erasing'} hexes on floor ${z}. Click the map; drag still pans. Esc exits marking.` : 'Select Add or Erase, then click individual map hexes. Changing floor or site stops marking.'}</p>
      <div class="area-actions"><button data-area-action="room-add" data-simulation-action="area.room" data-area-focus="room-add" ${roomSelection ? '' : 'disabled'}>Add selected room</button><button data-area-action="room-remove" data-simulation-action="area.room" data-area-focus="room-remove" ${roomSelection ? '' : 'disabled'}>Remove selected room</button></div>
      <p class="crew-hint">${roomSelection ? `Selected tile: ${selection.x} / ${selection.y} · floor ${z}.` : 'Inspect a room tile, then reopen Crew to use room selection.'}</p>
      <p>${assigned.length} living crew assigned here for shelter.</p>
      <div class="area-actions"><button data-area-action="shelter-call" data-simulation-action="crew.shelter" data-area-focus="shelter-call" ${assigned.length ? '' : 'disabled'}>Call assigned crew</button><button data-area-action="shelter-cancel" data-simulation-action="crew.shelter" data-area-focus="shelter-cancel" ${assigned.length ? '' : 'disabled'}>Cancel assigned calls</button></div>
      <button data-area-action="remove" data-simulation-action="area.remove" data-area-focus="remove">Remove area & clear assignments</button>` : '<p>No area selected. New areas start empty.</p>'}
    <p class="crew-hint">Work areas limit routine work destinations. Supply routes and personal needs may leave them. Shelter calls preserve active care, airlocks and boarding; ordinary cargo is set down. An area is not a guarantee of safety.</p>
  </details>`;
}

export function crewAreaDetails(s, crew, draft) {
  if (!crew) return '';
  const status = crewAreaStatus(s, crew), shelter = shelterStatus(s, crew);
  const options = selected => areas(s).map(area => `<option value="${esc(area.id)}" ${area.id === selected ? 'selected' : ''}>${esc(area.name)} · ${esc(siteDefinition(s, area.site)?.name || area.site)} · ${area.cells.length} cells</option>`).join('');
  return `<details data-panel-key="crew-area-${esc(crew.id)}" data-crew-area><summary data-area-focus="crew-summary">Work & shelter</summary>
    <dl><dt>Work area</dt><dd>${esc(status.workArea?.name || 'Unrestricted')}</dd><dt>Shelter area</dt><dd>${esc(status.shelterArea?.name || 'Unassigned')}</dd><dt>Shelter order</dt><dd data-crew-shelter-status>${status.sheltering ? `${esc(status.phase)}${status.reason ? ` · ${esc(status.reason.replaceAll('_', ' '))}` : ''}` : 'Inactive'}</dd>${shelter.active ? `<dt>Currently safe cells</dt><dd>${shelter.safeCells}</dd><dt>At a safe cell</dt><dd>${shelter.atSafeCell ? 'Yes' : 'No'}</dd><dt>Route available now</dt><dd>${shelter.routeAvailable ? 'Yes' : 'No'}</dd>` : ''}</dl>
    ${crew.health > 0 ? `<form class="production-form" data-crew-area-form data-crew="${esc(crew.id)}" data-simulation-action="crew.areas"><label>Routine work destinations<select name="work-area" data-area-focus="work"><option value="">Unrestricted</option>${options(draft.workArea)}</select></label><label>Shelter destination<select name="shelter-area" data-area-focus="shelter"><option value="">Unassigned</option>${options(draft.shelterArea)}</select></label><button type="submit" data-area-focus="assign">Apply assignments</button></form>
      <button data-action="crew-shelter-call" data-simulation-action="crew.shelter" data-crew="${esc(crew.id)}" data-area-focus="crew-call" ${status.shelterArea ? '' : 'disabled'}>Call to shelter</button><button data-action="crew-shelter-cancel" data-simulation-action="crew.shelter" data-crew="${esc(crew.id)}" data-area-focus="crew-cancel" ${status.sheltering ? '' : 'disabled'}>Cancel shelter call</button>` : ''}
    <p class="crew-hint">Work assignments restrict destinations, not walking routes or survival needs. Shelter preserves active care, airlock traversal and boarding; ordinary carried cargo is set down. Safe cells and routes are current observations, not an endurance promise.</p>
  </details>`;
}

export function restoreCrewAreaFocus(root, focus) {
  if (!focus) return;
  const controls = [...root.querySelectorAll('[data-area-focus]')];
  (controls.find(control => control.dataset.areaFocus === focus && !control.disabled) || controls.find(control => ['summary', 'crew-summary'].includes(control.dataset.areaFocus)))?.focus({ preventScroll: true });
}
