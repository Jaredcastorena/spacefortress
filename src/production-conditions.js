import { RECIPES, RESOURCES } from './data.js';
import { ITEM_RESOURCES, itemResource } from './item-lots.js';
import { sameCell, tileAt, tileEntityId } from './spatial.js';
import { sameInventoryLocation } from './inventory-reservations.js';
import { emitEvent } from './telemetry.js';
import { depotWithdrawalBudget } from './depot-reserves.js';
import { withdrawableItemInventory, planItemWithdrawal } from './item-holds.js';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const supported = tile => !!tile && Object.hasOwn(RECIPES, tile.building) &&
  !RECIPES[tile.building].automatic && !RECIPES[tile.building].lifeSupport && record(tile.machine);
const amount = (inventory, resource) => Number.isFinite(inventory?.[resource]) ? Math.max(0, inventory[resource]) : 0;
const committed = tile => RESOURCES.some(resource => amount(tile.machine?.batch, resource) > 0);
const position = value => ({ x: value.x, y: value.y, z: value.z });
const copyRules = rules => (rules || []).map(({ resource, operator, amount }) => ({ resource, operator, amount }));
const ownData = (value, key) => Object.getOwnPropertyDescriptor(value, key)?.enumerable && Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value');

function validRules(rules) {
  if (!Array.isArray(rules) || rules.length > 8 || Reflect.ownKeys(rules).length !== rules.length + 1) return false;
  const seen = new Set();
  for (let i = 0; i < rules.length; i++) {
    if (!ownData(rules, String(i))) return false;
    const rule = rules[i], keys = ['resource', 'operator', 'amount'];
    if (!record(rule) || Reflect.ownKeys(rule).length !== keys.length || !keys.every(key => ownData(rule, key)) ||
        !RESOURCES.includes(rule.resource) || !['at_least', 'below'].includes(rule.operator) ||
        !Number.isFinite(rule.amount) || rule.amount < 0 || rule.amount > 1000000 ||
        ITEM_RESOURCES.includes(rule.resource) && !Number.isInteger(rule.amount)) return false;
    const key = `${rule.resource}:${rule.operator}`;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

const eligibleDestination = (siteId, owner, destination) => !destination || destination.kind === 'stock' ||
  destination.kind === 'input' && sameInventoryLocation(siteId, destination.target, owner);

// Count physical packaged stock once. Claims are promises against their source,
// never extra inventory; only promises to another consumer reduce availability.
export function productionConditionStock(s, siteId, owner) {
  const total = Object.fromEntries(RESOURCES.map(resource => [resource, 0])), site = s.sites?.[siteId];
  if (!site) return total;
  const crew = (s.crew || []).filter(c => c.site === siteId && c.health > 0);
  const pickups = crew.filter(c => !c.carry && c.intent);
  const stockClaims = new Map(), stockEligible = new Map();
  const count = (tile, kind, inventory) => {
    if (!inventory) return;
    const available = kind === 'input' ? { ...inventory } : withdrawableItemInventory(inventory);
    const reserved = {};
    const reserveItems = request => {
      const selected = planItemWithdrawal(available, request);
      if (!selected?._items?.length) return;
      const ids = new Set(selected._items.map(item => item.id));
      available._items = (available._items || []).filter(item => !ids.has(item.id));
      for (const item of selected._items) {
        const resource = itemResource(item);
        available[resource]--;
        reserved[resource] = (reserved[resource] || 0) + 1;
      }
    };
    for (const c of pickups) {
      const intent = c.intent;
      if ((intent.type === 'haul' && intent.source === kind && !eligibleDestination(siteId, owner, intent.destination) ||
          intent.type === 'salvage' && kind === 'drop') && sameInventoryLocation(siteId, intent.target, tile)) {
        for (const resource of RESOURCES) if (!ITEM_RESOURCES.includes(resource)) reserved[resource] = (reserved[resource] || 0) + amount(intent.items, resource);
        reserveItems(intent.items);
      }
      const personal = intent.type === 'equipTool' ? { ...intent, id: intent.item } : intent.keepsake;
      if (personal?.source === kind && sameInventoryLocation(siteId, personal.target, tile)) {
        const item = inventory._items?.find(item => item.id === personal.id);
        const resource = item && itemResource(item);
        if (resource) reserveItems({ [resource]: 1, _items: [{ id: item.id }] });
      }
    }
    for (const resource of RESOURCES) {
      const eligible = Math.max(0, amount(available, resource) - (ITEM_RESOURCES.includes(resource) ? 0 : reserved[resource] || 0));
      total[resource] += Math.min(eligible, depotWithdrawalBudget(tile, kind, resource, inventory, reserved[resource] || 0));
    }
    if (kind === 'stock') { stockClaims.set(tile, reserved); stockEligible.set(tile, available); }
  };
  for (const tile of site.tiles) {
    if (tileAt(site, tile) !== tile) continue;
    if (tile.building === 'stockpile') count(tile, 'stock', tile.stock);
    count(tile, 'drop', tile.drop);
    if (tile.building === 'dock') count(tile, 'imports', tile.imports);
    if (tile.building === 'sanitary') count(tile, 'output', tile.sanitary?.output);
    else if (Object.hasOwn(RECIPES, tile.building)) count(tile, 'output', tile.machine?.output);
    if (tile === owner) count(tile, 'input', tile.machine?.input);
  }
  const arriving = new Map();
  for (const c of crew) if (c.carry && eligibleDestination(siteId, owner, c.delivery)) {
    const target = c.delivery?.kind === 'stock' && tileAt(site, c.delivery.target);
    const prior = arriving.get(target) || { physical: {}, eligible: {} }, carriedEligible = withdrawableItemInventory(c.carry);
    for (const resource of RESOURCES) {
      const n = amount(c.carry, resource);
      if (target?.storage?.withdrawalReserves?.[resource]) {
        const before = { [resource]: amount(target.stock, resource) + amount(prior.physical, resource) };
        const claimed = stockClaims.get(target)?.[resource] || 0;
        const eligible = Math.max(0, amount(stockEligible.get(target), resource) - (ITEM_RESOURCES.includes(resource) ? 0 : claimed)) + amount(prior.eligible, resource);
        total[resource] += Math.min(eligible + amount(carriedEligible, resource), depotWithdrawalBudget(target, 'stock', resource, { [resource]: before[resource] + n }, claimed)) - Math.min(eligible, depotWithdrawalBudget(target, 'stock', resource, before, claimed));
      } else total[resource] += n;
      prior.physical[resource] = amount(prior.physical, resource) + n;
      prior.eligible[resource] = amount(prior.eligible, resource) + amount(carriedEligible, resource);
    }
    arriving.set(target, prior);
  }
  return total;
}

export function productionConditionsStatus(s, siteId, x, y, z = 0) {
  const tile = tileAt(s.sites?.[siteId], { x, y, z });
  if (!supported(tile)) return null;
  const rules = tile.machine.productionConditions || [], stock = rules.length ? productionConditionStock(s, siteId, tile) : null;
  const conditions = rules.map(rule => ({ ...rule, available: stock[rule.resource],
    met: rule.operator === 'at_least' ? stock[rule.resource] >= rule.amount : stock[rule.resource] < rule.amount }));
  return { conditions, met: conditions.every(rule => rule.met), committed: committed(tile) };
}

export function productionConditionsMet(s, siteId, tile) {
  if (!supported(tile) || !tile.machine.productionConditions?.length) return true;
  const stock = productionConditionStock(s, siteId, tile);
  return tile.machine.productionConditions.every(rule => rule.operator === 'at_least' ? stock[rule.resource] >= rule.amount : stock[rule.resource] < rule.amount);
}

export function cancelUnmetProductionPickup(s, crew, reason = 'conditions_changed') {
  const intent = crew.intent, destination = intent?.destination;
  if (crew.carry || intent?.type !== 'haul' || destination?.kind !== 'input') return false;
  const target = tileAt(s.sites?.[crew.site], destination.target);
  if (!supported(target) || productionConditionsMet(s, crew.site, target)) return false;
  const endpoint = (target, kind) => ({ entity: tileEntityId(crew.site, target.x, target.y, target.z), ...position(target), kind });
  emitEvent(s, 'production.conditions.pickup_cancelled', {
    entity: crew.id, actor: crew.id, site: `site:${crew.site}`,
    source: endpoint(intent.target, intent.source), destination: endpoint(destination.target, destination.kind), reason,
    assessment: productionConditionsStatus(s, crew.site, target.x, target.y, target.z),
  });
  crew.intent = null;
  crew.activity = 'Start conditions unmet; pickup released';
  return true;
}

export function setProductionConditions(s, siteId, x, y, conditions, z = 0) {
  const tile = tileAt(s.sites?.[siteId], { x, y, z });
  if (!supported(tile)) return { ok: false, code: 'production_owner', message: 'Select a staffed production machine.' };
  if (!validRules(conditions)) return { ok: false, code: 'production_conditions', message: 'Choose up to eight unique resource conditions with valid amounts.' };
  const previous = copyRules(tile.machine.productionConditions);
  tile.machine.productionConditions = copyRules(conditions);
  emitEvent(s, 'production.conditions.changed', { entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, x, y, z,
    previous, next: copyRules(tile.machine.productionConditions) });
  for (const crew of s.crew || []) if (crew.site === siteId && crew.intent?.destination?.kind === 'input' && sameCell(crew.intent.destination.target, tile)) {
    cancelUnmetProductionPickup(s, crew);
  }
  return { ok: true };
}
