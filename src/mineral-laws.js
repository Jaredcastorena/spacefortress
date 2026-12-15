// Fictional colony chemistry. Columns conserve family and charge. A press can
// shift a nucleus to another period in its own column, never across columns.
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

const families = ['spine', 'thread', 'veil', 'anchor'];
const charges = [2, 1, -1, -2];
export const ELEMENTS = freeze([
  ['Va Varyn',   'Lu Lumet',  'Mi Miren',  'Ko Korr'],
  ['Ta Talar',   'Si Silune', 'Ae Aevin',  'Du Durn'],
  ['Br Brannic', 'Io Iorin',  'Ne Neral',  'Or Orrel'],
  ['Ky Kyrith',  'Za Zaffir', 'Vy Veylin', 'Um Umbril'],
].flatMap((row, index) => row.map((entry, column) => {
  const [symbol, name] = entry.split(' ');
  return { symbol, name, period: index + 1, family: families[column], charge: charges[column] };
})));
const bySymbol = new Map(ELEMENTS.map(e => [e.symbol, e]));

// One neutral unit is a four-site cell. Neutrality alone would also admit
// two spines and two anchors, which leave the transport sites unoccupied.
export function solveLattice(symbols) {
  if (!Array.isArray(symbols) || symbols.length !== families.length) throw new Error('Expected four lattice sites.');
  const sites = symbols.map(symbol => bySymbol.get(symbol));
  if (sites.some(e => !e) || sites.reduce((q, e) => q + e.charge, 0) !== 0) throw new Error('Unknown or charged lattice.');
  const bands = Object.fromEntries(sites.map(e => [e.family, e.period]));
  if (Object.keys(bands).length !== families.length) throw new Error('Each family needs one site.');
  const formula = families.map(f => sites.find(e => e.family === f).symbol).join('');
  const {spine, thread, veil, anchor} = bands;
  const shifts = spine + thread + veil + anchor - 4;
  const layers = Math.ceil(shifts / 4);
  const scatter = Math.abs(spine - veil);
  // Heat travels on threads. A mismatch across the veil scatters it.
  // Anchors stop cracks and abrasion. Spine sets the cutting edge.
  return freeze({
    formula, bands, charge: 0, shifts, layers, toolInput: {alloy: 2, components: 1 + layers},
    hardness: (spine + anchor) / 2,
    speed: 1 + spine / 4, wear: 1 / anchor, conductivity: thread / (1 + 3 * scatter),
    damageMultiplier: 3 / (1 + 2 * anchor), work: 24 + 2 * shifts,
    // High spines require a warm die. A deep veil needs a cold cure.
    temperature: [5 + 7 * Math.max(0, spine - 2), 40 - 18 * Math.max(0, scatter - 2)],
    minSkill: layers === 0 ? 0 : layers + 2,
  });
}
function phase(name, symbols) {
  return { name, ...solveLattice(symbols.split(' ')) };
}
export const LATTICES = freeze({
  alloy: phase('Alloy', 'Va Lu Mi Ko'),
  composite: phase('Composite', 'Ta Lu Ne Du'),
  sunwire: phase('Sunwire', 'Ky Io Vy Ko'),
  frostglass: phase('Frostglass', 'Va Lu Vy Um'),
});

function mineral(id, name, symbols) {
  const {formula, hardness, bands} = phase(name, symbols);
  const cutting = {};
  for (const [material, edge] of Object.entries(LATTICES)) {
    const resistance = Math.max(0, hardness - edge.bands.spine);
    const abrasion = Math.max(0, hardness - edge.bands.anchor);
    cutting[material] = {
      speed: 1 + (edge.speed - 1) / (1 + resistance),
      wear: edge.wear * (1 + abrasion / 2),
    };
  }
  return {id, name, formula, bands, hardness, cutting};
}
export const MINERALS = freeze({
  miststone: mineral('miststone', 'Miststone', 'Va Si Vy Ko'),
  emberite: mineral('emberite', 'Emberite', 'Ta Lu Ne Du'),
  duskshale: mineral('duskshale', 'Duskshale', 'Br Za Mi Or'),
  starfall: mineral('starfall', 'Starfall', 'Ky Io Ae Um'),
});
const veins = [MINERALS.miststone, MINERALS.emberite, MINERALS.duskshale, MINERALS.starfall];

// Stable on reload and independent of depletion, visit order or global RNG.
// Local veins span patches. Impact deposits sit above the original geology.
export function assayOre(siteId, tile, source) {
  if (source === 'deposit') return MINERALS.starfall;
  let h = 2166136261;
  for (const char of siteId) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  for (const n of [tile.z ?? 0, Math.floor(tile.x / 3), Math.floor(tile.y / 3)]) {
    h = Math.imul(h ^ n, 16777619);
  }
  return veins[(h ^ (h >>> 16)) & 3];
}

// All four families occur once per cell. A liberated ore parcel relaxes to
// two neutral cells, while a fabricated component binds three alloy cells.
export const CELL_COUNTS = freeze({ore: 2, alloy: 1, components: 3});
export const METAL_RECIPES = freeze({
  refinery: {input: {ore: 1}, output: {alloy: CELL_COUNTS.ore}, duration: 20},
  fabricator: {input: {alloy: CELL_COUNTS.components}, output: {components: 1}, duration: 45},
});

export function mineralCells(stock) {
  return Object.entries(CELL_COUNTS).reduce((n, [resource, cells]) => n + (stock[resource] ?? 0) * cells, 0);
}

// A tool's mineral stock stays with its identity, regardless of condition.
// The reclaimed core comes back as goods. The rest is spent in separation.
export function mineralBalance(building, recipe, batch) {
  if (Object.hasOwn(METAL_RECIPES, building)) {
    const input = mineralCells(recipe.input), output = mineralCells(recipe.output);
    return {process: building, input, output, loss: input - output};
  }
  if (building !== 'toolbench') return null;
  const material = recipe.material ?? batch?._items?.[0]?.material;
  const phase = LATTICES[material];
  if (!phase) return null;
  const bound = mineralCells(phase.toolInput);
  const input = mineralCells(recipe.input) + (recipe.input.tools ? bound : 0);
  const output = mineralCells(recipe.output) + (recipe.output.tools ? bound : 0);
  return {
    process: recipe.reclaim ? 'reclaim' : recipe.repair ? 'repair' : 'bond',
    material, formula: phase.formula, input, output, loss: input - output,
  };
}
