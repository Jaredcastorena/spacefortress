import { productionLinksStatus } from './production-links.js';
import { sameCell, positionOf } from './spatial.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const copy = links => links === null ? null : links.map(link => ({ ...link }));
const key = link => `${link.x}:${link.y}:${link.z}:${link.kind || 'stock'}`;
const label = link => `${link.kind === 'imports' ? 'Dock imports' : 'Depot'} · floor ${link.z} · ${link.x} / ${link.y}`;

export function createProductionLinksDrafts() {
  let owner = null; const drafts = new Map();
  const current = (s, site, x, y, z = 0) => {
    if (owner !== s) { owner = s; drafts.clear(); }
    const status = productionLinksStatus(s, site, x, y, z);
    if (!status) return null;
    const address = `${site}:${x}:${y}:${z}`, snapshot = JSON.stringify([status.inputs, status.outputs]);
    let draft = drafts.get(address);
    if (!draft || !draft.dirty && draft.snapshot !== snapshot) {
      draft = { inputs: copy(status.inputs), outputs: copy(status.outputs), dirty: false, snapshot };
      drafts.set(address, draft);
    }
    return draft;
  };
  const reset = (s, site, x, y, z = 0) => { drafts.delete(`${site}:${x}:${y}:${z}`); return current(s, site, x, y, z); };
  return { current, reset };
}

export function toggleProductionLink(draft, side, store) {
  if (!draft || !['inputs', 'outputs'].includes(side)) return;
  draft[side] ??= [];
  const entry = side === 'inputs' ? { ...positionOf(store), kind: store.kind } : positionOf(store);
  const index = draft[side].findIndex(link => sameCell(link, entry) && (side === 'outputs' || link.kind === entry.kind));
  if (index >= 0) draft[side].splice(index, 1); else draft[side].push(entry);
  draft.dirty = true;
}

export function productionLinksDetails(s, siteId, x, y, z = 0, draft = null) {
  const status = productionLinksStatus(s, siteId, x, y, z);
  if (!status) return '';
  draft ||= { inputs: status.inputs, outputs: status.outputs, dirty: false };
  const owner = { x, y, z };
  const candidates = s.sites[siteId].tiles.filter(tile => !sameCell(positionOf(tile), owner)).flatMap(tile => tile.building === 'stockpile' && tile.stock ? [{ ...positionOf(tile), kind: 'stock', available: true }] : tile.building === 'dock' && tile.imports ? [{ ...positionOf(tile), kind: 'imports', available: true }] : []);
  const renderSide = side => {
    const input = side === 'inputs', configured = draft[side], stores = new Map(candidates.filter(store => input || store.kind === 'stock').map(store => [key(store), store]));
    for (const store of status[input ? 'inputStores' : 'outputStores']) stores.set(key(store), store);
    for (const link of configured || []) if (!stores.has(key(link))) stores.set(key(link), { ...link, kind: link.kind || 'stock', available: false });
    const selected = store => configured?.some(link => sameCell(link, store) && (!input || link.kind === store.kind));
    const stateLabel = configured === null ? 'Unrestricted' : configured.length ? `${configured.length} selected ${input ? 'source stores' : 'output depots'}` : 'Hold new pickups';
    return `<section data-production-link-side="${side}"><h3>${input ? 'Input sources' : 'Output destinations'}</h3>
      <div class="production-form"><label>${input ? 'Source' : 'Destination'} mode<select data-production-links-mode="${side}" data-production-links-focus="mode:${side}" aria-label="${input ? 'Input source mode' : 'Output destination mode'}"><option value="unrestricted" ${configured === null ? 'selected' : ''}>Unrestricted</option><option value="chosen" ${configured !== null ? 'selected' : ''}>Chosen stores only</option></select></label></div>
      <p data-production-links-summary="${side}">${stateLabel}${configured !== null && !configured.length ? ` · ${input ? 'no new input collections' : 'output stays at this machine'}.` : '.'}</p>
      ${configured === null ? '<p class="crew-hint">Uses the usual eligible stores and native hauling priorities.</p>' : `<div class="production-link-stores">${[...stores.values()].sort((a,b) => a.z - b.z || a.y - b.y || a.x - b.x || a.kind.localeCompare(b.kind)).map(store => `<button class="crew-row" data-action="production-link-store" data-ui-action="production.links.store.select" data-side="${side}" data-x="${store.x}" data-y="${store.y}" data-z="${store.z}" data-kind="${store.kind}" data-production-links-focus="${side}:${key(store)}" aria-pressed="${!!selected(store)}" ${!store.available && !selected(store) ? 'disabled' : ''}><span aria-hidden="true">${selected(store) ? '☑' : '☐'}</span><span class="crew-text"><strong>${esc(label(store))}</strong>${!store.available ? '<small>Unavailable store · remove this link to change it</small>' : ''}</span></button>`).join('') || '<p>No eligible stores at this site.</p>'}</div>`}
    </section>`;
  };
  return `<details data-panel-key="production-links-${siteId}-${x}-${y}-${z}" data-production-links><summary data-production-links-focus="summary">Supply routes</summary>
    ${renderSide('inputs')}${renderSide('outputs')}
    <button data-action="production-links-apply" data-simulation-action="production.links" data-production-links-focus="apply">Apply supply routes</button>
    ${draft.dirty ? '<p class="crew-hint" data-production-links-draft>Unsaved route choices.</p>' : ''}
    <p class="crew-hint">Changes apply to future pickups. Carried deliveries continue under their existing rules. These links do not reserve source stock for this machine or guarantee a route or available crew.</p>
  </details>`;
}

export function restoreProductionLinksFocus(inspector, focus) {
  if (!focus) return;
  const controls = [...inspector.querySelectorAll('[data-production-links-focus]')];
  (controls.find(control => control.dataset.productionLinksFocus === focus && !control.disabled) || controls.find(control => control.dataset.productionLinksFocus === 'summary'))?.focus({ preventScroll: true });
}
