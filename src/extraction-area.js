import { extractionStatus } from './extraction.js';
import { extractionOrderAt, preflightExtractionOrder, configureExtractionOrder, validExtractionStock, stockExtractionSource } from './extraction-orders.js';
import { tileAt } from './spatial.js';
import { emitEvent } from './telemetry.js';

const reject = (code, message) => ({ ok: false, code, message });
const kinds = ['all', 'ice', 'ore', 'rock', 'salvage', 'volatile'];
function corner(value) {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Reflect.ownKeys(value).length !== 2) return false;
  return ['x', 'y'].every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor?.enumerable && Object.hasOwn(descriptor, 'value') && Number.isSafeInteger(descriptor.value) && descriptor.value >= 0;
  });
}

export function previewExtractionArea(s, siteId, from, to, mode = 'exhaust', count = undefined, priority = 3, z = 0, kind = 'all', stock = undefined) {
  if (typeof siteId !== 'string' || !corner(from) || !corner(to) || !Number.isSafeInteger(z) || !['count', 'exhaust', 'construction', 'stock'].includes(mode) ||
      (mode === 'count' ? !Number.isSafeInteger(count) || count < 1 || count > 1000 : count !== undefined) ||
      (mode === 'stock' ? !validExtractionStock(stock) : stock !== undefined) || ![1, 3, 5].includes(priority) || !kinds.includes(kind)) {
    return reject('invalid_extraction_area', 'Choose installed area corners, an extraction mode with its required settings, a filter and priority.');
  }
  const site = Object.hasOwn(s.sites, siteId) ? s.sites[siteId] : null;
  const start = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y) }, end = { x: Math.max(from.x, to.x), y: Math.max(from.y, to.y) };
  if (!tileAt(site, { ...start, z }) || !tileAt(site, { ...end, z })) return reject('extraction_area_bounds', 'Choose corners on one installed site and floor.');
  const selected = (end.x - start.x + 1) * (end.y - start.y + 1);
  if (!Number.isSafeInteger(selected) || selected > 4096) return reject('extraction_area_limit', 'Select at most 4096 cells at once.');
  const targets = [];
  let createCount = 0, keepCount = 0, totalBatches = 0, ignored = 0;
  for (let y = start.y; y <= end.y; y++) for (let x = start.x; x <= end.x; x++) {
    const source = extractionStatus(tileAt(site, { x, y, z }), stock?.mineral ? site : undefined);
    if (!source || mode === 'construction' && !(source.output.ore > 0) || mode === 'stock' && !stockExtractionSource(source, stock.resource, stock.mineral) || kind !== 'all' && source.kind !== kind) { ignored++; continue; }
    const existing = extractionOrderAt(s, siteId, x, y, z);
    const plan = existing ? null : preflightExtractionOrder(s, siteId, x, y, mode, count, priority, z, stock);
    if (plan && !plan.ok) return plan;
    const batches = existing ? existing.remaining : plan.remaining;
    targets.push({ x, y, z, source: source.source, kind: source.kind, batches, order: existing?.id ?? null });
    if (existing) keepCount++; else { createCount++; totalBatches += batches; }
  }
  const preview = { ok: true, site: siteId, z, from: start, to: end, settings: { mode, count, priority, kind, ...(mode === 'stock' ? { stock: structuredClone(stock) } : {}) }, targets, createCount, keepCount, totalBatches, ignored };
  if (!targets.length) return { ...preview, ...reject('extraction_area_empty', 'No current extraction sources match this area and filter.') };
  if ((s.extractionOrders?.orders.length || 0) + createCount > 256 || createCount && (!Number.isSafeInteger(s.nextId) || s.nextId < 1 || !Number.isSafeInteger(s.nextId + createCount))) {
    return { ...preview, ...reject('extraction_order_limit', 'The whole selection exceeds the extraction order or identity limit. Reduce the area or remove orders first.') };
  }
  return preview;
}

export function configureExtractionArea(s, siteId, from, to, mode = 'exhaust', count = undefined, priority = 3, z = 0, kind = 'all', stock = undefined) {
  const preview = previewExtractionArea(s, siteId, from, to, mode, count, priority, z, kind, stock);
  if (!preview.ok) return preview;
  // Admission is complete before the first mutation. These synchronous calls
  // share the same preflight and cannot change another selected cell's source.
  const created = [], kept = [];
  for (const target of preview.targets) {
    if (target.order !== null) kept.push(target.order);
    else created.push(configureExtractionOrder(s, siteId, target.x, target.y, mode, count, priority, z, stock).order);
  }
  emitEvent(s, 'extraction.area.configured', { entity: 'colony', site: `site:${siteId}`, z, from: preview.from, to: preview.to, mode, count, priority, kind, created, kept, ignored: preview.ignored, totalBatches: preview.totalBatches, ...(mode === 'stock' ? { stock: structuredClone(stock) } : {}) });
  return { ok: true, created, kept, ignored: preview.ignored, totalBatches: preview.totalBatches };
}
