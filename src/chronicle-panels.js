import { CHRONICLE_KINDS, CHRONICLE_LIMIT, chronicleStatus } from './chronicle.js';
import { siteDefinitions, siteDefinition, planetDefinitions } from './region.js';
import { TRADE } from './trade.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const emptyFilters = () => ({ site: '', actor: '', kind: '' });
const number = value => Number(Number(value).toFixed(2));
const stock = items => Object.entries(items).map(([key, value]) => `${number(value)} ${key}`).join(', ') || 'None';
const siteName = (s, id) => siteDefinition(s, id.replace(/^site:/, ''))?.name || id;
const crewName = (s, id) => s.crew.find(c => c.id === id)?.name || id;
const reference = (id, label) => `<span data-entity="${esc(id)}" title="${esc(id)}">${esc(label)}</span>`;
const siteReference = (s, id) => reference(id, siteName(s, id));
const crewReference = (s, id) => reference(id, crewName(s, id));
const factionName = id => id.replace(/^faction:/, '') === TRADE.faction.id ? TRADE.faction.name : id;

function entryText(s, entry) {
  const d = entry.details;
  switch (entry.kind) {
    case 'survey': return `Satellite survey · ${reference(entry.subject, planetDefinitions(s)[d.planetId]?.name || d.planetId)}`;
    case 'discovery': return `Prepared destination · ${siteReference(s, entry.subject)} · sector ${d.x} / ${d.y}`;
    case 'arrival': return `Arrival · ${siteReference(s, d.from)} → ${siteReference(s, d.to)}`;
    case 'settlement': return `First resident assignment · ${d.residents.map(id => crewReference(s, id)).join(', ')}`;
    case 'recruitment': return `Crew joined · ${crewReference(s, entry.subject)}`;
    case 'death': return `Death recorded · ${crewReference(s, entry.subject)} · ${reference(d.tile, d.tile)}`;
    case 'contact': return `Merchant contacted · ${reference(entry.subject, factionName(d.faction))}`;
    case 'trade': return `Exchange completed · ${reference(entry.subject, factionName(d.faction))} · ${esc(stock(d.cost))} paid for ${esc(stock(d.output))}`;
    default: return esc(CHRONICLE_KINDS[entry.kind]?.label || entry.kind);
  }
}

function filterControl(key, title, choices, selected) {
  return `<label>${title}<select data-chronicle-filter="${key}" aria-label="History ${title.toLowerCase()}"><option value="">All ${title.toLowerCase()}</option>${choices.map(([id, label]) => `<option value="${esc(id)}"${selected === id ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
}

function chronicleContents(s, filters) {
  const status = chronicleStatus(s, { ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)), limit: CHRONICLE_LIMIT });
  const sites = Object.entries(siteDefinitions(s)).map(([id, def]) => [`site:${id}`, def.name]);
  const crew = s.crew.map(c => [c.id, c.name]);
  const kinds = Object.entries(CHRONICLE_KINDS).map(([id, def]) => [id, def.label]);
  const limitation = status.startedAt === null
    ? 'No milestones recorded yet. Earlier events are unavailable; future milestones are saved with the colony.'
    : `History begins at tick ${status.startedAt}. Earlier milestones are unavailable. Deaths use their recognition time; resident assignments do not prove sustained habitation.`;
  const counts = kinds.map(([id, label]) => `${esc(label)} ${status.counts[id] || 0}`).join(' · ');
  const entries = status.entries.map(entry => `<li data-chronicle-entry="${esc(entry.id)}" data-kind="${esc(entry.kind)}" data-event="${esc(entry.event)}">
    <div><time>Tick ${entry.tick}</time> <strong>${esc(CHRONICLE_KINDS[entry.kind].label)}</strong></div>
    <p>${entryText(s, entry)}</p>
    <small>${entry.site ? siteReference(s, entry.site) : 'In transit'}${entry.actors.length ? ` · ${entry.actors.map(id => crewReference(s, id)).join(', ')}` : ''}${status.firstVisits[entry.site]?.id === entry.id ? ' · First recorded arrival' : ''}</small>
  </li>`).join('');
  return `<summary>World history · ${status.total} recorded</summary>
    <p class="chronicle-counts" data-chronicle-counts>${status.retained} retained · ${status.dropped} older entries omitted · newest ${CHRONICLE_LIMIT} kept</p>
    <p class="chronicle-note" data-chronicle-limitation>${limitation}</p>
    <p class="chronicle-note" data-chronicle-totals>All-time recorded totals: ${counts}. ${Object.keys(status.firstVisits).length} destinations first visited.</p>
    <div class="chronicle-filters">${filterControl('site', 'Sites', sites, filters.site)}${filterControl('actor', 'Crew', crew, filters.actor)}${filterControl('kind', 'Kinds', kinds, filters.kind)}</div>
    <p class="chronicle-note" data-chronicle-matches>${status.entries.length} matching retained ${status.entries.length === 1 ? 'milestone' : 'milestones'} · newest first</p>
    <ol class="chronicle-entries">${entries || '<li class="chronicle-empty">No retained milestones match these filters.</li>'}</ol>`;
}

export function chronicleDetails(s, filters = {}) {
  return `<details data-chronicle>${chronicleContents(s, { ...emptyFilters(), ...filters })}</details>`;
}

// View choices live in this closure, never in colony saves or simulation actions.
// Keep the outer details node and active selects intact across periodic refreshes.
export function createChronicleView(root) {
  let state = null, filters = emptyFilters(), previous = '', details = null;
  const render = (s, force = false) => {
    if (state !== s) {
      state = s; filters = emptyFilters(); previous = '';
      root.innerHTML = '<details data-chronicle></details>';
      details = root.querySelector('[data-chronicle]');
    }
    const active = root.ownerDocument.activeElement;
    const focusKey = root.contains(active) ? active.dataset?.chronicleFilter : null;
    if (focusKey && !force) return;
    const html = chronicleContents(s, filters);
    if (html === previous) return;
    const summaryFocused = active === details.querySelector('summary');
    details.innerHTML = html; previous = html;
    if (focusKey) details.querySelector(`[data-chronicle-filter="${focusKey}"]`)?.focus({ preventScroll: true });
    else if (summaryFocused) details.querySelector('summary')?.focus({ preventScroll: true });
  };
  root.addEventListener('change', event => {
    const key = event.target.dataset?.chronicleFilter;
    if (!Object.hasOwn(filters, key)) return;
    filters[key] = event.target.value; render(state, true);
  });
  root.addEventListener('focusout', () => queueMicrotask(() => { if (state) render(state); }));
  return { render };
}
