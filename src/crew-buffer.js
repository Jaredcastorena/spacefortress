import { MAX_CREW } from './crew-identity.js';
import { OUTPOST_RESERVES } from './outpost-readiness.js';
import { depotWithdrawalBudget, depotWithdrawalPermitted } from './depot-reserves.js';
import { availableInventory, outgoingWithdrawalInventory, sameInventoryLocation } from './inventory-reservations.js';
import { positionOf, tileAt } from './spatial.js';
import { emitEvent, tileEntityId } from './telemetry.js';

const resources = ['food', 'water', 'air'];
const sourceKind = tile => tile?.building === 'stockpile' ? 'stock' : tile?.building === 'dock' ? 'imports' : null;
export const crewBufferTarget = (count, resource) => count * (OUTPOST_RESERVES[resource + 'PerResident'] || 0);

// Only automatic hauling pays this extra floor. A crew member can still
// consume the public stock, including the last meal or suit refill.
export function haulWithdrawalBudget(tile, kind, resource, inventory, claims) {
  const available = depotWithdrawalBudget(tile, kind, resource, inventory, claims);
  if (!tile?.crewBuffer || kind !== sourceKind(tile)) return available;
  return Math.max(0, available - crewBufferTarget(tile.crewBuffer, resource));
}

function crossesBuffer(tile, kind, items, inventory, claims) {
  return tile?.crewBuffer && kind === sourceKind(tile) && resources.some(resource =>
    items[resource] > 0 && items[resource] > haulWithdrawalBudget(tile, kind, resource, inventory, claims?.[resource]));
}

export function haulWithdrawalPermitted(tile, kind, items, inventory, claims) {
  return depotWithdrawalPermitted(tile, kind, items, inventory, claims) && !crossesBuffer(tile, kind, items, inventory, claims);
}

export function crewBufferStatus(s, siteId, tile) {
  const source = sourceKind(tile);
  if (!source) return null;
  const count = tile.crewBuffer || 0, position = positionOf(tile);
  const status = { count, maximum: MAX_CREW, source, resources: {} };
  for (const resource of resources) {
    const available = availableInventory(s, siteId, position, source, resource);
    const minimum = crewBufferTarget(count, resource);
    status.resources[resource] = { target: minimum, available, haulable: Math.max(0, available - minimum) };
  }
  return status;
}

export function cancelBufferedPickup(s, crew, reason = 'pickup_recheck') {
  const intent = crew.intent;
  if (crew.carry || crew.airlockTraversal || crew.rescue || intent?.type !== 'haul') return false;
  const tile = tileAt(s.sites[crew.site], intent.target);
  if (!tile?.crewBuffer || sourceKind(tile) !== intent.source) return false;
  const claims = {};
  for (const resource of resources) if (intent.items[resource] > 0) {
    claims[resource] = outgoingWithdrawalInventory(s, crew.site, intent.target, intent.source, resource, crew);
  }
  if (!crossesBuffer(tile, intent.source, intent.items, tile[intent.source], claims)) return false;
  const source = { entity: tileEntityId(crew.site, tile.x, tile.y, tile.z), ...positionOf(tile), kind: intent.source };
  emitEvent(s, 'supply.crew_buffer.pickup_cancelled', {
    entity: crew.id, actor: crew.id, site: 'site:' + crew.site, source, items: { ...intent.items }, reason,
  });
  crew.intent = null;
  crew.activity = 'Pickup released for crew supplies';
  return true;
}

export function setCrewBuffer(s, siteId, x, y, count, z = 0) {
  const tile = Object.hasOwn(s.sites, siteId) && tileAt(s.sites[siteId], { x, y, z });
  const kind = sourceKind(tile);
  if (!kind || !Number.isSafeInteger(count) || count < 0 || count > MAX_CREW) {
    return { ok: false, code: 'crew_buffer', message: 'Choose a depot or landing dock and a crew count from 0 to ' + MAX_CREW + '.' };
  }
  const before = tile.crewBuffer || 0;
  if (count === before) return { ok: true };
  if (count) tile.crewBuffer = count;
  else delete tile.crewBuffer;
  emitEvent(s, 'supply.crew_buffer.changed', {
    entity: tileEntityId(siteId, x, y, z), site: 'site:' + siteId, x, y, z, source: kind, before, after: count,
  });
  if (count > before) for (const crew of s.crew) {
    const intent = crew.intent;
    if (crew.site === siteId && intent?.type === 'haul' && intent.source === kind && sameInventoryLocation(siteId, intent.target, tile)) {
      cancelBufferedPickup(s, crew, 'buffer_changed');
    }
  }
  return { ok: true };
}
