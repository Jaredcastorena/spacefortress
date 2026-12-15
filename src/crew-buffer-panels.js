import { crewBufferStatus } from './crew-buffer.js';
import { tileAt } from './spatial.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const number = value => Number(value.toFixed(3));

export function crewBufferPanel(s, site, tile) {
  const status = crewBufferStatus(s, site, tile);
  if (!status) return '';
  const { count, maximum, source, resources } = status;
  const location = source === 'imports' ? 'this dock’s imports' : 'this depot’s stock';
  const rows = [['food', 'Food'], ['water', 'Water'], ['air', 'Packaged air']].map(([key, label]) => {
    const { target, available, haulable } = resources[key];
    return `<dt>${label}</dt><dd data-buffer-resource="${key}">${number(target)} / ${number(available)} / ${number(haulable)}</dd>`;
  }).join('');
  return `<details data-crew-buffer data-panel-key="crew-buffer:${esc(site)}:${tile.x}:${tile.y}:${tile.z ?? 0}:${source}">
    <summary data-crew-buffer-focus="summary">Crew supply buffer · ${count ? count + ' crew' : 'Off'}</summary>
    <p>Keep 2 food, 1 water and 5 packaged air per person in ${location} for crew use. Automatic machine and storage pickups, including priority tank fills, take only the surplus.</p>
    <p class="crew-hint">Target / Available / Haulable</p>
    <dl>${rows}</dl>
    <form class="production-form" data-crew-buffer-form="${source}" data-simulation-action="supply.crew_buffer" data-count="${count}"
      data-site="${esc(site)}" data-x="${tile.x}" data-y="${tile.y}" data-z="${tile.z ?? 0}">
      <label>Crew to supply here (1–${maximum})<input type="number" inputmode="numeric" min="1" max="${maximum}" step="1" required name="buffer-count" data-crew-buffer-focus="count" value="${count || 1}"></label>
      <button type="submit" data-crew-buffer-focus="set">Set buffer</button>
      <button type="submit" data-crew-buffer-focus="clear" formnovalidate${count ? '' : ' disabled'}>Clear buffer</button>
    </form>
    <p class="crew-hint">Available excludes claims, holds and locked minimums. Crew and medical care can still use the buffer. Jobs already paid, flights and carried supplies stay unchanged.</p>
    <p class="crew-hint">Amounts alone cannot confirm access, whole meals, safe drinking water or settlement readiness.</p>
  </details>`;
}

export function crewBufferOrder(s, site, selected, deck, owner, form, clear) {
  if (!owner || !selected || selected.crew || selected.site !== site || !form.closest('[data-crew-buffer]')?.open) return null;
  const { x, y, z = 0 } = selected, data = form.dataset;
  if (deck !== z || data.site !== site || data.x !== String(x) || data.y !== String(y) || data.z !== String(z)) return null;
  const location = s.sites[site], tile = location && tileAt(location, { x, y, z });
  if (!tile || location !== owner.site || tile !== owner.tile || tile.storage !== owner.storage) return null;
  const status = crewBufferStatus(s, site, tile);
  if (!status || status.source !== data.crewBufferForm || String(status.count) !== data.count) return null;
  const count = clear ? 0 : form.elements['buffer-count'].valueAsNumber;
  if (clear ? !status.count : !Number.isSafeInteger(count) || count < 1 || count > status.maximum) return null;
  return { site, x, y, z, count };
}
