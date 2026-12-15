import { TOOL_RECIPES, toolRecipeAcceptsItem } from './tool-data.js';
import { itemOwners } from './item-lots.js';
import { planItemWithdrawal } from './item-holds.js';
import { availableInventory, availableItemInventory } from './inventory-reservations.js';
import { depotWithdrawalAllowed } from './depot-holds.js';
import { depotWithdrawalPermitted } from './depot-reserves.js';
import { productionHaulAllowed } from './production-links.js';
import { extract, quantity, spill } from './inventory.js';
import { tileAt, tileEntityId, positionOf, sameCell } from './spatial.js';
import { productionBlock, releaseOperationsAt } from './production.js';
import { emitEvent } from './telemetry.js';

const ownersOf = (s, id) => itemOwners(s).flatMap(owner => (owner.inventory._items || []).filter(item => item.id === id).map(item => ({ ...owner, item })));
const sourceKind = slot => slot === 'machine.output' ? 'output' : slot;
const publicSource = (site, owner) => {
  const tile = site.tiles.find(t => tileEntityId(site.id,t.x,t.y,t.z) === owner.location.entity), kind = sourceKind(owner.location.slot);
  return tile && (kind === 'drop' || kind === 'stock' && tile.building === 'stockpile' || kind === 'imports' && tile.building === 'dock' || kind === 'output' && tile.building === 'toolbench' && tile.hp > 0) ? { tile, kind } : null;
};

// A selector describes future demand. Only native inventory and batches own tools.
export const reclamationItemMatches = (tile, recipe, item) => toolRecipeAcceptsItem(recipe,item) && (!tile?.machine?.reclaimItem || item.id === tile.machine.reclaimItem);

export function clearReclamationPickups(s, siteId, tile) {
  for (const c of s.crew) if (c.site === siteId && !c.carry && c.intent?.type === 'haul' && c.intent.destination?.kind === 'input' && sameCell(c.intent.destination.target, positionOf(tile))) c.intent = null;
}
export function clearItemReclamation(s, siteId, tile, reason) {
  if (!tile.machine?.reclaimItem) return false;
  const status = itemReclamationStatus(s,siteId,tile.x,tile.y,positionOf(tile).z);
  emitEvent(s,'production.reclamation.cancelled',{entity:tileEntityId(siteId,tile.x,tile.y,tile.z),item:tile.machine.reclaimItem,recipe:tile.machine.recipeId,from:status?.owner || null,reason});
  delete tile.machine.reclaimItem;
  clearReclamationPickups(s,siteId,tile);
  if (!quantity(tile.machine.batch)) releaseOperationsAt(s,siteId,tile.x,tile.y,positionOf(tile).z);
  return true;
}

export function itemReclamationStatus(s, siteId, x, y, z = 0) {
  const site = s.sites[siteId], tile = tileAt(site,{x,y,z}), m = tile?.machine;
  if (tile?.building !== 'toolbench' || !m) return null;
  const active = TOOL_RECIPES[m.batchRecipeId], committed = active?.reclaim && quantity(m.batch) && m.batch._items?.[0];
  if (committed) return {item:committed.id,recipe:active.id,pending:false,stage:'committed',owner:{entity:tileEntityId(siteId,x,y,z),slot:'machine.batch'},carrier:null,blockedReason:productionBlock(s,site,tile)};
  if (!m.reclaimItem) return null;
  const result = {item:m.reclaimItem,recipe:m.recipeId,pending:true,stage:'unavailable',owner:null,carrier:null,blockedReason:'Selected tool is unavailable at this workshop'};
  const owners = ownersOf(s,m.reclaimItem);
  if (owners.length !== 1) return result;
  const owner = owners[0]; result.owner = {...owner.location};
  if (!reclamationItemMatches(tile,TOOL_RECIPES[m.recipeId],owner.item)) return result;
  if (owner.location.entity === tileEntityId(siteId,x,y,z) && owner.location.slot === 'machine.input') return {...result,stage:'input',blockedReason:productionBlock(s,site,tile)};
  const carrier = owner.location.slot === 'carry' && s.crew.find(c => c.id === owner.location.entity && c.site === siteId && c.delivery?.kind === 'input' && sameCell(c.delivery.target,{x,y,z}));
  if (carrier) return {...result,stage:'carried',carrier:carrier.id,blockedReason:null};
  const source = publicSource(site,owner);
  if (!source) return result;
  result.stage = 'waiting';
  if (!depotWithdrawalAllowed(source.tile,source.kind,'tools')) result.blockedReason = 'Source depot pickup is held';
  else if (!planItemWithdrawal(availableItemInventory(s,siteId,positionOf(source.tile),source.kind,owner.inventory),{tools:1,_items:[{id:m.reclaimItem}]})) result.blockedReason = 'Selected tool pickup is held or claimed';
  else if (!depotWithdrawalPermitted(source.tile,source.kind,{tools:1},owner.inventory) || availableInventory(s,siteId,positionOf(source.tile),source.kind,'tools') < 1) result.blockedReason = 'Source depot minimum or existing pickup claims retain this tool';
  else if (['drop','output'].includes(source.kind)) result.blockedReason = 'Waiting for ordinary hauling to a cargo depot';
  else if (!productionHaulAllowed(s,siteId,positionOf(source.tile),source.kind,{kind:'input',target:positionOf(tile)})) result.blockedReason = 'Waiting for an allowed workshop supply route';
  else result.blockedReason = productionBlock(s,site,tile) || 'Waiting for selected tool delivery';
  return result;
}

export function orderItemReclamation(s, itemId, siteId, x, y, z = 0) {
  const reject = message => ({ok:false,message}), site = s.sites[siteId], tile = tileAt(site,{x,y,z}), m = tile?.machine;
  if (typeof itemId !== 'string' || !/^item-[1-9]\d*$/.test(itemId) || ![x,y,z].every(Number.isSafeInteger) || tile?.building !== 'toolbench' || !m || !(tile.hp > 0)) return reject('Choose a live workshop on an installed floor.');
  if (quantity(m.batch)) return reject('Finish the committed workshop batch before selecting a tool.');
  if (m.reclaimItem === itemId) return {ok:true};
  if (Object.values(s.sites).some(other => other.tiles.some(t => t !== tile && t.machine?.reclaimItem === itemId))) return reject('Another workshop already has this tool selected.');
  const owners = ownersOf(s,itemId);
  if (owners.length !== 1) return reject('This tool has no unique physical owner.');
  const owner = owners[0], recipe = TOOL_RECIPES[`reclaim_${owner.item.material}_tool`];
  if (!toolRecipeAcceptsItem(recipe,owner.item)) return reject('Choose a tool made from a recoverable material.');
  const ownInput = owner.location.entity === tileEntityId(siteId,x,y,z) && owner.location.slot === 'machine.input', source = publicSource(site,owner);
  if (!ownInput) {
    if (!source) return reject('Choose public stock at this site or this workshop’s waiting input.');
    if (!depotWithdrawalAllowed(source.tile,source.kind,'tools')) return reject('Release the source depot pickup hold first.');
    if (!planItemWithdrawal(availableItemInventory(s,siteId,positionOf(source.tile),source.kind,owner.inventory),{tools:1,_items:[{id:itemId}]})) return reject('Release this tool’s pickup hold or existing claim first.');
    if (!depotWithdrawalPermitted(source.tile,source.kind,{tools:1},owner.inventory) || availableInventory(s,siteId,positionOf(source.tile),source.kind,'tools') < 1) return reject('Retain the source depot minimum before selecting this tool.');
  }
  // Complete the input plan before changing any configuration or physical owner.
  const rest = {...m.input}, retained = extract(rest,ownInput ? {tools:1,_items:[{id:itemId}]} : {});
  if (!retained) return reject('Waiting inputs changed; retry tool selection.');
  clearItemReclamation(s,siteId,tile,'selection_replaced');
  clearReclamationPickups(s,siteId,tile);
  spill(tile,rest); m.input = retained; m.batch = {};
  m.recipeId = recipe.id; m.reclaimItem = itemId;
  m.order = {mode:'batches',limit:1,remaining:1,priority:m.order.priority};
  releaseOperationsAt(s,siteId,x,y,z);
  m.status = 'Exact tool selected; waiting for native delivery';
  emitEvent(s,'production.reclamation.selected',{entity:tileEntityId(siteId,x,y,z),item:itemId,recipe:recipe.id,from:{...owner.location}});
  return {ok:true};
}

export function cancelItemReclamation(s, siteId, x, y, z = 0) {
  const tile = tileAt(s.sites[siteId],{x,y,z});
  if (tile?.building !== 'toolbench' || !tile.machine?.reclaimItem) return {ok:false,message:'This workshop has no pending exact tool selection.'};
  clearItemReclamation(s,siteId,tile,'cancelled');
  tile.machine.order = {mode:'batches',limit:0,remaining:0,priority:tile.machine.order.priority};
  tile.machine.status = 'Selected reclamation cancelled';
  return {ok:true};
}
