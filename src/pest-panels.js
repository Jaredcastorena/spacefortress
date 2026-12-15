import { pestControl, TRAP_RULES } from './pest-control.js';
import { positionOf, sameCell } from './spatial.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const liveTibble = (c, siteId) => c.site === siteId && c.species === 'tibble' && c.health > 0;
const food = n => n > 0 && n < .01 ? 'under 0.01' : Number(n.toFixed(2));
const location = t => `${t.x}, ${t.y} · Z ${t.z ?? 0}`;

// The map warning counts live pests only. Check paths and bait on demand.
export function pestWarning(s, siteId) {
  if (!s.sites[siteId]) return '';
  let count = 0;
  for (const c of s.creatures) if (liveTibble(c, siteId)) count++;
  return count ? `<button type="button" class="env-chip warn" data-pest-warning="${esc(siteId)}" data-ui-action="site.tile.inspect">${count} ${count === 1 ? 'tibble' : 'tibbles'} · Pest control</button>` : '';
}

export function pestWarningTarget(s, siteId) {
  const site = s.sites[siteId], pest = s.creatures.find(c => liveTibble(c, siteId));
  if (!site || !pest) return null;
  // Prefer a fixed inspection target so a moving tibble won't close the panel.
  const target = site.tiles.find(t => t.building === 'stockpile' && t.stock?.food > 0) ||
    site.tiles.find(t => t.building === 'stockpile' || t.building === 'trap') || pest;
  return positionOf(target);
}

export function pestPanel(s, siteId, tile) {
  if (tile.building !== 'stockpile' && tile.building !== 'trap' &&
      !s.creatures.some(c => liveTibble(c, siteId) && sameCell(positionOf(c), positionOf(tile)))) return '';
  return `<details data-panel-key="pests-${esc(siteId)}" data-pest-control data-site="${esc(siteId)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${tile.z ?? 0}">
    <summary data-pest-focus="summary">Depot pest control</summary>
    <div data-pest-body></div>
  </details>`;
}

export function pestReport(report) {
  if (!report) return '<p>No depots, traps or live tibbles here.</p>';
  const { site, pests, exposedFood, coveredFood, readyTraps, pending, traps, status, message, proposal } = report;
  const reasons = { ready: 'Ready', broken: 'Needs repair', no_bait: 'No reachable bait' };
  return `<p data-pest-status="${esc(status)}">${esc(message)}</p>
    <dl><dt>Live tibbles</dt><dd>${pests}</dd>
      <dt>Exposed depot food</dt><dd>${food(exposedFood)}</dd>
      <dt>Food in trap range</dt><dd>${food(coveredFood)}</dd>
      <dt>Ready traps</dt><dd>${readyTraps}</dd><dt>Pending traps</dt><dd>${pending}</dd></dl>
    ${status === 'ready' && proposal ? `<dl><dt>Proposed trap</dt><dd>${location(proposal)}</dd>
      <dt>Build cost</dt><dd>${proposal.alloy} alloy</dd><dt>Reachable bait</dt><dd>${food(proposal.bait)} food</dd>
      <dt>Tibbles in range</dt><dd>${proposal.inRange}</dd></dl>
      <button type="button" data-action="trap-plan" data-simulation-action="construction.trap.plan" data-site="${esc(site)}" data-proposal="${esc(proposal.key)}" data-pest-focus="plan">Plan biofilter trap</button>` : ''}
    ${traps.length ? `<dl data-pest-traps>${traps.map(t => `<dt>${location(t)}</dt><dd>${reasons[t.status]} · ${food(t.bait)} food · ${t.inRange} in range</dd>`).join('')}</dl>` : ''}
    <p class="crew-hint">Each working trap can catch one tibble within ${TRAP_RULES.range} hexes on its deck every ${TRAP_RULES.cadence} ticks. Each catch costs ${TRAP_RULES.bait} food. Traps share reachable bait. Planning reserves none, and pests can still reach food.</p>`;
}

export function fillPestPanel(s, siteId, panel) {
  if (!panel?.open || panel.dataset.site !== siteId) return;
  const body = panel.querySelector('[data-pest-body]');
  if (body && !body.firstElementChild) body.innerHTML = pestReport(pestControl(s, siteId));
}
