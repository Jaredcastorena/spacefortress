import { itemOwners, itemResource } from './item-lots.js';
import { itemWithdrawalAllowed } from './item-holds.js';
import { tileAt, tileEntityId } from './spatial.js';
import { emitEvent } from './telemetry.js';

function cancelPickup(s, crew, reason, itemId = null) {
  const intent = crew.intent;
  if (crew.carry || crew.airlockTraversal || crew.rescue || !intent) return false;
  const claim = ['haul', 'salvage', 'equipTool'].includes(intent.type) ? intent : intent.type === 'leisure' ? intent.keepsake : null;
  if (!claim) return false;
  const kind = intent.type === 'salvage' ? 'drop' : claim.source;
  if (!['stock', 'drop', 'imports', 'output'].includes(kind)) return false;
  const tile = tileAt(s.sites[crew.site], claim.target);
  if (!tile) return false;
  const slot = kind === 'output' ? tile.building === 'sanitary' ? 'sanitary.output' : 'machine.output' : kind;
  const inventory = kind === 'output' ? tile.building === 'sanitary' ? tile.sanitary?.output : tile.machine?.output : tile[kind];
  const ids = intent.type === 'equipTool' ? [intent.item] : intent.type === 'leisure' ? [claim.id] : intent.items?._items?.map(item => item.id);
  const held = (inventory?._items || []).find(item => (!itemId || item.id === itemId) && !itemWithdrawalAllowed(item) && (ids ? ids.includes(item.id) : (intent.items?.[itemResource(item)] || 0) > 0));
  if (!held) return false;
  emitEvent(s, 'item.hold.pickup_cancelled', { entity: crew.id, actor: crew.id, item: held.id, source: { entity: tileEntityId(crew.site, tile.x, tile.y, tile.z ?? 0), slot }, reason });
  if (intent.type === 'leisure') { delete intent.keepsake; delete intent.searchedKeepsake; } else crew.intent = null;
  crew.activity = 'Item pickup held; reservation released';
  return true;
}
export const cancelHeldItemPickup = (s, crew, reason = 'pickup_recheck') => cancelPickup(s, crew, reason);

export function setItemHold(s, itemId, enabled) {
  if (typeof enabled !== 'boolean' || typeof itemId !== 'string' || !/^item-[1-9]\d*$/.test(itemId)) return { ok: false, message: 'Choose an actual item and whether to hold its pickup.' };
  const matches = itemOwners(s).flatMap(owner => (owner.inventory._items || []).filter(item => item.id === itemId && itemResource(item)).map(item => ({ item, owner: owner.location })));
  if (matches.length !== 1) return { ok: false, message: 'This item has no unique physical owner.' };
  const { item, owner } = matches[0];
  if ((item.withdrawalHold === true) === enabled) return { ok: true };
  if (enabled) item.withdrawalHold = true; else delete item.withdrawalHold;
  emitEvent(s, 'item.hold.changed', { entity: itemId, enabled, owner: { ...owner } });
  if (enabled) for (const crew of s.crew) cancelPickup(s, crew, 'hold_changed', itemId);
  else if (itemResource(item) === 'keepsakes' && ['stock', 'drop', 'imports', 'machine.output', 'sanitary.output'].includes(owner.slot)) {
    const siteId = Object.keys(s.sites).find(id => s.sites[id].tiles.some(tile => tileEntityId(id, tile.x, tile.y, tile.z ?? 0) === owner.entity));
    for (const crew of s.crew) if (crew.site === siteId && crew.intent?.type === 'leisure' && !crew.intent.keepsake && !crew.intent.rested) delete crew.intent.searchedKeepsake;
  }
  return { ok: true };
}
