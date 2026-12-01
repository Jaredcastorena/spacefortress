// Definitions stay independent of the live simulation and inventory owners.
const offer = (name, direction, cost, output) => Object.freeze({ name, direction, cost: Object.freeze(cost), output: Object.freeze(output) });
const offers = Object.freeze({
  components: offer('Components', 'buy', { alloy: 4 }, { components: 2 }),
  cells: offer('Power cell', 'buy', { alloy: 8 }, { cells: 1 }),
  'export-food': offer('Provisions', 'sell', { food: 4 }, { alloy: 3 }),
  'export-ore': offer('Ore', 'sell', { ore: 6 }, { alloy: 3 }),
  'export-ice': offer('Ice', 'sell', { ice: 4 }, { alloy: 2 }),
});
export const TRADE_CATALOGS = Object.freeze({
  1: Object.freeze({ stock: Object.freeze({ components: 6, cells: 2 }), received: Object.freeze({ alloy: 0 }), offers: Object.freeze(['components', 'cells']) }),
  2: Object.freeze({ stock: Object.freeze({ components: 6, cells: 2, alloy: 12 }), received: Object.freeze({ alloy: 0, food: 0, ore: 0, ice: 0 }), offers: Object.freeze(Object.keys(offers)) }),
});
export const TRADE = Object.freeze({
  faction: Object.freeze({ id: 'tether-exchange', name: 'Tether Exchange' }),
  travelTicks: 30, holdingTicks: 120, visitTicks: 240, cooldown: 300, work: 8, discountAfter: 3,
  catalog: 2, stock: TRADE_CATALOGS[2].stock, offers,
});
// Absence means the original catalog; an explicit unsupported value is invalid.
export const tradeCatalogId = record => Object.hasOwn(record || {}, 'catalog') ? record.catalog : 1;
export const tradeCatalog = id => Number.isSafeInteger(id) && Object.hasOwn(TRADE_CATALOGS, id) ? TRADE_CATALOGS[id] : null;
export const isTradeOffer = (id, catalog = TRADE.catalog) => !!tradeCatalog(catalog)?.offers.includes(id);
export function tradePrice(id, reputation = 0) {
  const definition = Object.hasOwn(offers, id) && offers[id];
  if (!definition) return null;
  return definition.direction === 'buy' ? { alloy: definition.cost.alloy - (reputation >= TRADE.discountAfter ? 1 : 0) } : { ...definition.cost };
}
