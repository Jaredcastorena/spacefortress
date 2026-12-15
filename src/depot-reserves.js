import { DEPOT_CAPACITY, RESOURCES, RECIPES } from './data.js';
import { depotWithdrawalAllowed } from './depot-holds.js';

export const DEPOT_RESERVE_RULES = Object.freeze({ maximum: DEPOT_CAPACITY, resources: Object.freeze([...RESOURCES]), integerResources: Object.freeze(['tools', 'keepsakes']) });
const amount = (inventory, resource) => Number.isFinite(inventory?.[resource]) ? Math.max(0, inventory[resource]) : 0;

export function validDepotWithdrawalReserves(value) {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false;
  const keys = Reflect.ownKeys(value);
  return keys.length > 0 && keys.every(resource => {
    const descriptor = Object.getOwnPropertyDescriptor(value, resource);
    return RESOURCES.includes(resource) && descriptor.enumerable && Object.hasOwn(descriptor, 'value') &&
      Number.isFinite(descriptor.value) && descriptor.value > 0 && descriptor.value <= DEPOT_CAPACITY &&
      (!DEPOT_RESERVE_RULES.integerResources.includes(resource) || Number.isInteger(descriptor.value));
  });
}

function sourceInventory(tile, kind) {
  if (kind === 'stock') return tile?.building === 'stockpile' ? tile.stock : null;
  if (kind === 'imports') return tile?.building === 'dock' ? tile.imports : null;
  if (kind === 'drop') return tile?.drop;
  if (kind === 'output' && tile?.building === 'sanitary') return tile.sanitary?.output;
  return RECIPES[tile?.building] && ['input', 'output'].includes(kind) ? tile.machine?.[kind] : null;
}

// This is an amount cap, not an inventory view. Native food/item/heat metadata
// and exact selectors remain owned by their existing extraction paths.
export function depotWithdrawalBudget(tile, kind, resource, inventory = sourceInventory(tile, kind), otherClaims = 0) {
  if (!RESOURCES.includes(resource) || !depotWithdrawalAllowed(tile, kind, resource)) return 0;
  const minimum = kind === 'stock' && tile?.building === 'stockpile' ? tile.storage?.withdrawalReserves?.[resource] || 0 : 0;
  return Math.max(0, amount(inventory, resource) - minimum - (Number.isFinite(otherClaims) ? Math.max(0, otherClaims) : 0));
}

export function depotWithdrawalPermitted(tile, kind, items, inventory = sourceInventory(tile, kind), otherClaims = {}) {
  if (!items || typeof items !== 'object' || Array.isArray(items)) return false;
  return Object.entries(items).filter(([resource]) => RESOURCES.includes(resource)).every(([resource, requested]) =>
    Number.isFinite(requested) && requested >= 0 && requested <= depotWithdrawalBudget(tile, kind, resource, inventory, otherClaims?.[resource] || 0));
}

export function depotReserveStatus(tile) {
  if (tile?.building !== 'stockpile' || !tile.storage || !tile.stock) return null;
  const minimums = { ...tile.storage.withdrawalReserves }, quantities = {}, surplus = {};
  for (const resource of Object.keys(minimums)) {
    quantities[resource] = amount(tile.stock, resource);
    surplus[resource] = depotWithdrawalBudget(tile, 'stock', resource);
  }
  return { minimums, quantities, surplus };
}

// Capacitated source/kind matching. Residual edges can reassign an earlier
// flexible source when a later source can supply only one required ingredient.
// Sources and kinds retain caller order; this never selects or mutates food lots.
export function allocateFoodWithdrawal(sources, required) {
  const kinds = Object.keys(required), sink = 1 + sources.length + kinds.length;
  const graph = Array.from({ length: sink + 1 }, () => []);
  const edge = (from, to, capacity) => {
    const forward = { to, reverse: graph[to].length, capacity }, backward = { to: from, reverse: graph[from].length, capacity: 0 };
    graph[from].push(forward); graph[to].push(backward); return forward;
  };
  const positive = value => Number.isFinite(value) ? Math.max(0, value) : 0;
  const budgets = sources.map(source => positive(source.capacity));
  const sourceEdges = sources.map((source, index) => edge(0, 1 + index, budgets[index]));
  const kindEdges = sources.map((source, index) => kinds.map((kind, k) => edge(1 + index, 1 + sources.length + k, positive(source.available?.[kind]))));
  const demandEdges = kinds.map((kind, k) => edge(1 + sources.length + k, sink, positive(required[kind])));
  for (;;) {
    const previous = new Array(graph.length).fill(null), queue = [0]; previous[0] = [-1, -1];
    for (let i = 0; i < queue.length && previous[sink] === null; i++) {
      const from = queue[i];
      for (let j = 0; j < graph[from].length; j++) {
        const next = graph[from][j];
        if (!(next.capacity > 0) || previous[next.to] !== null) continue;
        previous[next.to] = [from, j]; queue.push(next.to);
      }
    }
    if (previous[sink] === null) break;
    let moved = Infinity;
    for (let to = sink; to !== 0;) { const [from, index] = previous[to]; moved = Math.min(moved, graph[from][index].capacity); to = from; }
    for (let to = sink; to !== 0;) {
      const [from, index] = previous[to], forward = graph[from][index];
      forward.capacity -= moved; graph[to][forward.reverse].capacity += moved; to = from;
    }
  }
  const allocations = kindEdges.map(edges => Object.fromEntries(edges.flatMap((forward, k) => {
    const n = graph[forward.to][forward.reverse].capacity;
    return n > 0 ? [[kinds[k], n]] : [];
  })));
  const quantities = sourceEdges.map((forward, index) => budgets[index] - forward.capacity);
  const remaining = Object.fromEntries(kinds.map((kind, k) => [kind, demandEdges[k].capacity]));
  const fulfilled = Object.fromEntries(kinds.map(kind => [kind, positive(required[kind]) - remaining[kind]]));
  return { allocations, quantities, fulfilled, remaining, total: quantities.reduce((sum, n) => sum + n, 0), complete: demandEdges.every(forward => forward.capacity === 0) };
}
