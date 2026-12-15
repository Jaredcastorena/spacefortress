import { RECIPES } from './data.js';
import { constructionProductionDemand, constructionMaterialDeliveries } from './construction-demand.js';
import { quantity } from './inventory.js';
import { extractionSupplyBudget } from './extraction-stock.js';
import { sameCell, tileEntityId } from './spatial.js';

export const CONSTRUCTION_EXTRACTION_RULES = Object.freeze({ schema: 1, resource: 'ore', mode: 'construction' });
const amount = inventory => Number.isFinite(inventory?.ore) ? Math.max(0, inventory.ore) : 0;
const refinery = tile => tile.building === 'refinery' && tile.machine?.enabled && tile.machine.order?.mode === 'construction';
const operating = (s, siteId, tile) => s.jobs.some(job => job.kind === 'operate' && job.site === siteId && job.building === tile.building && sameCell(job, tile));

// This is a pure site quantity budget, never a route, staffing or arrival
// guarantee. Input buffers retain their machine owner even below one batch.
export function constructionExtractionDemand(s, siteId) {
  const result = {
    resource: 'ore', plans: [], refineries: [], alloyMissing: 0, batches: 0,
    bufferOre: 0, bufferReadyBatches: 0, bufferTopups: 0, required: 0,
    coverage: { stock: 0, stockTransit: 0, output: 0, loose: 0, inbound: 0, mining: 0 }, available: 0, missing: 0,
  };
  if (typeof siteId !== 'string' || !Object.hasOwn(s.sites || {}, siteId)) return result;
  const site = s.sites[siteId], production = constructionProductionDemand(s, siteId);
  result.plans = [...production.plans];
  result.alloyMissing = production.missing.alloy;
  const input = RECIPES.refinery.input.ore;
  result.batches = Math.ceil(result.alloyMissing / RECIPES.refinery.output.alloy);
  const deliveries = constructionMaterialDeliveries(s, siteId, ['ore']), fractions = [];
  let full = 0;
  for (const tile of site.tiles.filter(refinery)) {
    result.refineries.push(tileEntityId(siteId, tile.x, tile.y, tile.z));
    const incoming = deliveries.filter(delivery => delivery.destination.kind === 'input' && sameCell(delivery.destination.target, tile)).reduce((sum, delivery) => sum + delivery.items.ore, 0);
    // An unpaid queued operation already promises alloy in the production
    // budget. Its input must not also back a second promised batch here.
    const queuedBacking = !quantity(tile.machine.batch) && operating(s, siteId, tile) ? input : 0;
    const usable = Math.max(0, amount(tile.machine.input) + incoming - queuedBacking);
    const ready = Math.floor(usable / input), fraction = usable - ready * input;
    result.bufferOre += usable;
    full += ready;
    if (fraction > 0) fractions.push(fraction);
  }
  result.bufferReadyBatches = Math.min(result.batches, full);
  const unbuffered = Math.max(0, result.batches - full);
  fractions.sort((a, b) => b - a);
  result.bufferTopups = fractions.slice(0, Math.min(unbuffered, fractions.length)).reduce((sum, fraction) => sum + fraction, 0);
  result.required = Math.max(0, unbuffered * input - result.bufferTopups);

  const supply = extractionSupplyBudget(s, siteId, 'ore', deliveries);
  result.coverage = supply.coverage;
  result.available = supply.available;
  result.missing = Math.max(0, result.required - result.available);
  return result;
}

export function constructionExtractionSummary(budget) {
  return { oreRequired: budget.required, oreAvailable: budget.available, oreMissing: budget.missing, refineries: budget.refineries.length, plans: budget.plans.length };
}
