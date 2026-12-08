// The ship's rules as data: what may stand where, what goes with what, and how much each is wanted. The solver
// (solve.js) reads only these tables, so a rule is changed here and nowhere else.
//
// The ship's grid (ship.js): i along (the bow is the highest i), l decks up from the bottom of the hold, j across.
// A "station" is one i: the hull is lofted through the stations, and the rooms below deck are runs of stations.

/** The bow: how the stem comes down to the water. `min`: the fewest stations a ship needs for it. */
export const BOWS = {
  plumb: { w: 3, min: 3, rake: 0.05, curve: 0, sprit: false },   // a straight stem, almost upright
  raked: { w: 4, min: 3, rake: 0.55, curve: 0, sprit: false },   // a straight stem leaning forward
  spoon: { w: 3, min: 4, rake: 0.9, curve: 0.45, sprit: false },  // a full curve, the overhang of a yacht
  clipper: { w: 3, min: 6, rake: 1.0, curve: -0.35, sprit: true }, // a hollow, sweeping stem and a bowsprit
};
/** The stern: how the hull ends aft. */
export const STERNS = {
  transom: { w: 4, min: 3, width: 0.74, lift: 0.15, over: 0 },     // a flat, raked board across the stern
  counter: { w: 3, min: 5, width: 0.45, lift: 0.9, over: 0.9 },    // a long overhang and a small transom high up
  canoe: { w: 3, min: 3, width: 0, lift: 0.6, over: 0.35 },        // a double-ender, pointed both ways
};
/** How much the deck edge sweeps up to the bow (metres per ten metres of ship). */
export const SHEERS = [0.32, 0.45, 0.6, 0.75];
/** Rails: a solid bulwark with a cap, a varnished rail on turned posts, or wire on stanchions. */
export const RAILS = {
  bulwark: { w: 4, h: 0.34, hBig: 0.9 },
  rail: { w: 3, h: 0.62, hBig: 0.95 },
  lifelines: { w: 2, h: 0.62, maxDecks: 1 },
};

/** Colours a ship may be painted, chosen by the sea's seed (never by the volume). */
export const COLOURS = {
  top: ['#fbf4e6', '#f4f6fa', '#1f3a5f', '#2f5d4a', '#7a2f2a', '#20242c', '#e9d8b4', '#3f6f8f'],
  boot: ['#ff6f61', '#f2c14e', '#ffffff', '#3fb8c8', '#e8e0cc'],
  bottom: ['#b4424e', '#8a3a2e', '#2a3a4a', '#a8653a'],
  trim: ['#2f7f9a', '#c8a050', '#b8452f', '#f6efe0', '#2f5d4a', '#3a8fd8'],
  house: ['#fbf4e6', '#c08a5e', '#f4f6fa', '#e9d8b4'],
  deck: ['#d8b48a', '#e6c8a0', '#c8a478'],
};

/**
 * What a hull compartment (one station at one level) is for. `when(c)` may it be this here; `w(c)` how much it is
 * wanted. c: { engine, under (a cabin stands over it), top (the top level of the hull there), low (the bottom
 * level of a ship of more than one), fore (the foremost station), aft (the aftmost), decks, wide (cells across) }.
 */
export const USES = {
  engine: { when: (c) => c.engine, w: () => 100 },
  fore: { when: (c) => c.fore && !c.engine && !c.under && c.long >= 4, w: () => 6 },
  living: { when: (c) => !c.engine && (c.under || c.top) && !(c.low && !c.under), w: (c) => (c.under ? 12 : c.decks === 1 ? 8 : 3) },
  hold: { when: (c) => !c.engine && !c.under, w: (c) => (c.low ? 8 : c.top ? (c.decks === 1 ? 0.4 : 1.5) : 4) },
  aft: { when: (c) => c.aft && !c.engine && !c.under, w: () => 2 },
};
/** Uses that may not stand side by side along the ship (both ways). */
export const USE_APART = [['fore', 'aft'], ['engine', 'fore']];

/** What a room of living space holds, station by station: a galley, a chart table, a saloon, berths. */
export const LIVING = ['saloon', 'galley', 'chart', 'berths'];

/**
 * What stands on the weather deck of a station, round the centreline. `when(c)`: c is { mast, helm, davit, house
 * (a deckhouse covers it), companion (a way below is wanted here), bow (foremost), stern (aftmost), below (the use
 * of the compartment under it), funnel (the engine's smoke rises here), wide, decks }.
 */
export const DECK = {
  house: { when: (c) => c.house, w: () => 100 },
  mast: { when: (c) => c.mast && !c.house, w: () => 100 },
  helm: { when: (c) => c.helm && !c.house, w: () => 100 },
  companion: { when: (c) => c.companion && !c.house && !c.mast && !c.helm, w: () => 100 },   // to one side on a door's landing
  funnel: { when: (c) => c.funnel && !c.house && !c.mast && !c.helm && !c.companion, w: () => 100 },
  windlass: { when: (c) => c.bow && !c.house && !c.mast && !c.helm && !c.landing, w: () => 40 },
  hatch: { when: (c) => !c.house && !c.mast && !c.helm && !c.bow && !c.landing && c.wide >= 2 && (c.below === 'hold' || c.below === 'fore'), w: (c) => (c.below === 'hold' ? 6 : 2) },
  skylight: { when: (c) => !c.house && !c.mast && !c.helm && !c.bow && !c.landing && c.wide >= 2 && (c.below === 'living' || c.below === 'engine'), w: () => 5 },
  capstan: { when: (c) => !c.house && !c.mast && !c.helm && !c.bow && !c.landing && c.decks > 1 && c.wide >= 3, w: () => 1.5 },
  plain: { when: (c) => !c.house && !c.mast && !c.helm && !c.companion && !c.funnel, w: () => 3 },
};
/** Deck things that may not stand next to each other along the deck (both ways), and that may not repeat side by side. */
export const DECK_APART = [['hatch', 'skylight'], ['capstan', 'windlass'], ['capstan', 'capstan'], ['skylight', 'skylight'], ['hatch', 'hatch']];

/**
 * The hull's side at a station and level: plain planking, a porthole, two, or a cargo port. c: { dry (the middle of
 * this level stands well above the water), use, decks, level }.
 */
export const SIDE = {
  plain: { when: () => true, w: (c) => (c.use === 'hold' || c.use === 'fore' ? 6 : 1) },
  port: { when: (c) => c.dry && c.use !== 'engine', w: (c) => (c.use === 'living' ? 5 : c.use === 'hold' ? 1 : 2) },
  ports: { when: (c) => c.dry && c.use === 'living' && c.wide >= 2, w: () => 3 },
  cargo: { when: (c) => c.dry && c.use === 'hold' && c.decks > 1 && c.level === c.decks - 1, w: () => 2 },
};
export const SIDE_APART = [['cargo', 'cargo'], ['ports', 'cargo']];

/** Deckhouse styles: a low trunk with portholes, a deckhouse with square windows, a wheelhouse with a raked front. */
export const HOUSES = {
  trunk: { w: 4, low: true },
  house: { w: 3, low: false },
  wheel: { w: 2, low: false, helm: true },
};

/** The rig, from the masts the two put up: their count and where they stand against the wheel. */
export function rigKind(masts, helmI, bowI, sternI) {
  // masts: stations of the masts, foremost first.
  if (!masts.length) return 'none';
  if (masts.length === 1) return bowI - masts[0] >= 3 && bowI - sternI >= 5 ? 'cutter' : 'sloop';
  if (masts.length === 2) {
    // How far aft each stands: 0 at the bow, 1 at the stern.
    const frac = (i) => (bowI - i) / Math.max(1, bowI - sternI), aft = masts[1];
    if (helmI !== null && aft < helmI) return 'yawl';       // a small mast abaft the wheel
    // The aft mast well aft (and the wheel behind it): a ketch, its mizzen the smaller. Else a schooner, the aft
    // mast the taller.
    return frac(aft) >= 0.66 ? 'ketch' : 'schooner';
  }
  return 'schooner';
}
export const CUTS = { gaff: { w: 3 }, bermudan: { w: 3 } };
