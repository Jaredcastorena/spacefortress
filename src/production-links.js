import { RECIPES } from './data.js';
import { sameCell, tileAt, tileEntityId } from './spatial.js';
import { emitEvent } from './telemetry.js';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const supported = tile => !!tile && Object.hasOwn(RECIPES, tile.building) && record(tile.machine);
const position = value => ({ x: value.x, y: value.y, z: value.z });
const detached = links => links === null ? null : links.map(link => ({ ...link }));
const linkState = machine => machine.supplyLinks ? {
  inputs: detached(machine.supplyLinks.inputs), outputs: detached(machine.supplyLinks.outputs),
} : null;
const storeAvailable = (site, link, kind) => {
  const tile = tileAt(site, link);
  return kind === 'stock' ? tile?.building === 'stockpile' && record(tile.stock)
    : kind === 'imports' && tile?.building === 'dock' && record(tile.imports);
};

function validLinks(site, owner, links, input) {
  if (links === null) return true;
  if (!Array.isArray(links) || Object.keys(links).length !== links.length) return false;
  const seen = new Set(), keys = input ? ['x', 'y', 'z', 'kind'] : ['x', 'y', 'z'];
  for (const link of links) {
    if (!record(link) || Object.keys(link).length !== keys.length || !keys.every(key => Object.hasOwn(link, key)) ||
        !['x', 'y', 'z'].every(key => Number.isSafeInteger(link[key])) || !tileAt(site, link) || sameCell(owner, link)) return false;
    const key = `${link.x},${link.y},${link.z}`;
    if (seen.has(key) || !storeAvailable(site, link, input ? link.kind : 'stock')) return false;
    seen.add(key);
  }
  return true;
}

// Links only constrain future ordinary haul pickups. Carried parcels retain
// their native destination, capacity checks and recovery routes.
export function productionHaulAllowed(s, siteId, sourcePosition, sourceKind, destination) {
  const site = s.sites?.[siteId], source = tileAt(site, sourcePosition), target = tileAt(site, destination?.target);
  if (destination?.kind === 'input' && supported(target)) {
    const inputs = target.machine.supplyLinks?.inputs;
    if (inputs !== undefined && inputs !== null &&
        !inputs.some(link => link.kind === sourceKind && sameCell(link, sourcePosition))) return false;
  }
  if (sourceKind === 'output' && supported(source)) {
    const outputs = source.machine.supplyLinks?.outputs;
    if (outputs !== undefined && outputs !== null &&
        (destination?.kind !== 'stock' || !outputs.some(link => sameCell(link, destination.target)))) return false;
  }
  return true;
}

export function cancelDisallowedProductionPickup(s, crew, reason = 'supply_links_changed') {
  const intent = crew.intent;
  if (crew.carry || intent?.type !== 'haul' || productionHaulAllowed(s, crew.site, intent.target, intent.source, intent.destination)) return false;
  const endpoint = (target, kind) => ({ entity: tileEntityId(crew.site, target.x, target.y, target.z), ...position(target), kind });
  emitEvent(s, 'production.links.pickup_cancelled', {
    entity: crew.id, actor: crew.id, site: `site:${crew.site}`,
    source: endpoint(intent.target, intent.source), destination: endpoint(intent.destination.target, intent.destination.kind), reason,
  });
  crew.intent = null;
  crew.activity = 'Supply route changed; pickup released';
  return true;
}

export function setProductionLinks(s, siteId, x, y, inputs, outputs, z = 0) {
  const site = s.sites?.[siteId], owner = { x, y, z }, tile = tileAt(site, owner);
  if (!supported(tile)) return { ok: false, code: 'production_owner', message: 'Select a production machine.' };
  if (!validLinks(site, owner, inputs, true) || !validLinks(site, owner, outputs, false)) {
    return { ok: false, code: 'production_links', message: 'Choose unique source depots or dock imports and output depots on installed floors.' };
  }
  const previous = linkState(tile.machine), next = { inputs: detached(inputs), outputs: detached(outputs) };
  tile.machine.supplyLinks = next;
  emitEvent(s, 'production.links.changed', { entity: tileEntityId(siteId, x, y, z), site: `site:${siteId}`, x, y, z, previous, next: linkState(tile.machine) });
  for (const crew of s.crew || []) {
    const intent = crew.intent;
    if (crew.site !== siteId || intent?.type !== 'haul') continue;
    if (intent.source === 'output' && sameCell(intent.target, owner) || intent.destination?.kind === 'input' && sameCell(intent.destination.target, owner)) {
      cancelDisallowedProductionPickup(s, crew);
    }
  }
  return { ok: true };
}

export function productionLinksStatus(s, siteId, x, y, z = 0) {
  const site = s.sites?.[siteId], tile = tileAt(site, { x, y, z });
  if (!supported(tile)) return null;
  const { inputs, outputs } = linkState(tile.machine) || { inputs: null, outputs: null };
  const describe = (links, input) => (links || []).map(link => {
    const kind = input ? link.kind : 'stock';
    return { ...link, kind, available: storeAvailable(site, link, kind), entity: tileEntityId(siteId, link.x, link.y, link.z) };
  });
  return { inputs, outputs, inputStores: describe(inputs, true), outputStores: describe(outputs, false),
    heldInputs: inputs !== null && inputs.length === 0, heldOutputs: outputs !== null && outputs.length === 0 };
}
