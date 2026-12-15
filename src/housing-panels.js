import { sameCell, positionOf } from './spatial.js';
import { COMFORT_PREFERENCES } from './comfort.js';
import { comfortDetails } from './comfort-panels.js';
import { bunkOwner, housingObstruction } from './housing.js';
import { siteDefinition } from './region.js';
const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function bunkDetails(s, site, t) {
  if (t.building !== 'bunk') return '';
  const owner = bunkOwner(s,site.id,t.x,t.y,t.z);
  const sleeper = s.crew.find(c=>c.health>0 && c.site===site.id && c.intent?.type==='rest' && sameCell(c.intent.target,positionOf(t)));
  return `<hr><div class="eyebrow">BUNK ASSIGNMENT</div><dl><dt>Location</dt><dd>${esc(siteDefinition(s,site.id)?.name || site.id)} · ${t.x} / ${t.y} / ${t.z ?? 0}</dd><dt>Owner</dt><dd>${owner ? esc(owner.name) : 'Communal'}</dd><dt>Current sleep claim</dt><dd>${sleeper ? esc(sleeper.name) : 'Available'}</dd></dl>
    <details data-bunk-assignment><summary>Change assignment</summary><div class="storage-filters">${[{id:'',name:'Communal'},...s.crew.filter(c=>c.health>0)].map(c=>`<button data-action="bunk-owner" data-simulation-action="housing.assign" data-owner="${esc(c.id)}" data-site="${esc(site.id)}" data-x="${t.x}" data-y="${t.y}" data-z="${t.z ?? 0}" aria-pressed="${(owner?.id || '')===c.id}" class="${(owner?.id || '')===c.id?'active':''}">${esc(c.name)}</button>`).join('')}</div></details>
    <p class="crew-hint">Personal bunks are reserved even while their owner is away. Each crew member can own one. If home is unsafe or unreachable, they use a communal bunk or floor rest.</p>`;
}

export function crewHousingDetails(s, c, pathTo) {
  const home = c.housing.bunk, homeSite = c.housing.bunkSite ?? 'surface', site = home ? s.sites[homeSite] : null;
  return `<hr><div class="eyebrow">HOUSING</div><dl><dt>Values</dt><dd>${COMFORT_PREFERENCES[c.housing.preference]}</dd><dt>Home bunk</dt><dd>${home ? `${esc(siteDefinition(s,homeSite)?.name || homeSite)} · ${home.x} / ${home.y} / ${home.z ?? 0}` : 'None assigned'}</dd><dt>Availability</dt><dd>${esc(housingObstruction(s,c,pathTo) || 'Ready for rest')}</dd></dl><p class="crew-hint">Select a bunk at any base or floor to change its assignment.</p>${home && site ? comfortDetails(s,site,home,c) : ''}`;
}
