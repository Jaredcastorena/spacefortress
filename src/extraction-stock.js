import { MINERALS } from './mineral-laws.js';
import { siteSupplyCoverage } from './supply-stock.js';
import { extractionStatus } from './extraction.js';
import { extractionJobValid } from './extraction-orders.js';
import { positionOf, tileAt, tileEntityId } from './spatial.js';

export const EXTRACTION_STOCK_RULES = Object.freeze({ schema: 2, mode: 'stock', resources: Object.freeze(['ore', 'ice']), minerals: Object.freeze(Object.keys(MINERALS)), maxTarget: 1000 });
const amount = (inventory, resource) => Number.isFinite(inventory?.[resource]) ? Math.max(0, inventory[resource]) : 0;

// Public usable stock excludes quantities already committed to a machine,
// construction or outgoing cargo. Claims move credit; they never create it.
export function extractionSupplyBudget(s, siteId, resource, deliveries = undefined, mineral = undefined) {
  const result = { coverage: { stock: 0, stockTransit: 0, output: 0, loose: 0, inbound: 0, mining: 0 }, available: 0 };
  if (typeof siteId !== 'string' || !Object.hasOwn(s.sites || {}, siteId) || !EXTRACTION_STOCK_RULES.resources.includes(resource)) return result;
  const site = s.sites[siteId];
  if (mineral !== undefined && (resource !== 'ore' || !Object.hasOwn(MINERALS, mineral))) return result;
  result.coverage = { ...siteSupplyCoverage(s, siteId, resource, deliveries, mineral), mining: 0 };
  const jobs = new Set(), cells = new Set();
  for (const job of s.jobs) {
    if (job.kind !== 'mine' || job.site !== siteId || jobs.has(job.id) || !extractionJobValid(s, job)) continue;
    const tile = tileAt(site, positionOf(job));
    if (!tile) continue;
    const cell = tileEntityId(siteId, tile.x, tile.y, tile.z), extraction = extractionStatus(tile, mineral ? site : undefined);
    if (mineral && extraction?.assay?.id !== mineral) continue;
    if (cells.has(cell) || !amount(extraction?.output, resource)) continue;
    jobs.add(job.id); cells.add(cell);
    result.coverage.mining += amount(extraction.output, resource);
  }
  result.available = Object.values(result.coverage).reduce((sum, count) => sum + count, 0);
  return result;
}

export function extractionStockDemand(s, siteId, stock) {
  const { resource, target, mineral } = stock, supply = extractionSupplyBudget(s, siteId, resource, undefined, mineral);
  return { resource, target, ...(mineral ? { mineral } : {}), ...supply, missing: Math.max(0, target - supply.available) };
}
