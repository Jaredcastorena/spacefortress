import { buffer } from './industry.js';
import { productionHaulAllowed } from './production-links.js';
import { resourceRelocationOutputInventory, isResourceRelocation } from './resource-relocation.js';
import { relocationOutputInventory, isItemRelocation } from './item-relocation.js';
import { ITEM_RESOURCES } from './item-lots.js';
import { quantity, OUTPUT_CAPACITY } from './inventory.js';
import { SANITARY_CAPACITY } from './sanitation.js';
import { tileAt, positionOf, tileEntityId } from './spatial.js';
import { emitEvent, emitInventoryMovement } from './telemetry.js';

export const CONSTRUCTION_OUTPUT_RULES = Object.freeze({ schema: 1, sourceKind: 'output', storedSourcesFirst: true, requiresUnrestrictedOutputs: true });
export const constructionOutputInventory = tile => buffer(tile, 'output');

// A chosen-store or held output remains committed to that policy. Passing the
// producer itself as the target makes this an unrestricted-output check only.
export function constructionOutputAvailable(s, siteId, tile) {
  return !!tile && tileAt(s.sites?.[siteId], positionOf(tile)) === tile && !!constructionOutputInventory(tile) &&
    productionHaulAllowed(s, siteId, positionOf(tile), 'output', { kind: 'job', target: positionOf(tile) });
}

// Inspect detached subsets with the established raw and identity-family
// validators, then fit the whole parcel into one physical output buffer.
export function constructionOutputReturnInventory(tile, items) {
  const inventory = constructionOutputInventory(tile);
  if (!inventory || !(tile.hp > 0) || !quantity(items)) return null;
  const raw = structuredClone(items), discrete = {};
  for (const resource of ITEM_RESOURCES) {
    if (Object.hasOwn(items, resource)) discrete[resource] = items[resource];
    delete raw[resource];
  }
  if (Object.hasOwn(items, '_items')) discrete._items = structuredClone(items._items);
  delete raw._items;
  if (quantity(raw) && resourceRelocationOutputInventory(tile, raw) !== inventory) return null;
  if ((quantity(discrete) || Object.hasOwn(discrete, '_items')) && relocationOutputInventory(tile, discrete) !== inventory) return null;
  const capacity = tile.building === 'sanitary' ? SANITARY_CAPACITY : OUTPUT_CAPACITY;
  return quantity(inventory) + quantity(items) <= capacity + 1e-9 ? inventory : null;
}

const outputOwner = (siteId, tile) => ({ entity: tileEntityId(siteId, tile.x, tile.y, tile.z), slot: tile.building === 'sanitary' ? 'sanitary.output' : 'machine.output' });
export function recordConstructionOutputReservations(s, job, startIndex = 0) {
  if (!job || isResourceRelocation(job) || isItemRelocation(job) || !Number.isSafeInteger(startIndex) || startIndex < 0) return;
  for (let index = startIndex; index < (job.sources?.length || 0); index++) {
    const source = job.sources[index];
    if (source.kind !== 'output' || !quantity(source.items)) continue;
    const tile = tileAt(s.sites[job.site], positionOf(source));
    if (!tile) continue;
    const from = outputOwner(job.site, tile), to = { entity: job.id, slot: `sources.${index}` };
    emitInventoryMovement(s, source.items, null, from, to);
    emitEvent(s, 'construction.output.reserved', { entity: job.id, job: job.id, site: `site:${job.site}`, sourceIndex: index,
      source: { site: job.site, ...positionOf(source), kind: 'output' }, cargo: structuredClone(source.items), from, to });
  }
}
