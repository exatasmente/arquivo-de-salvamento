// What there is to gather, what is made of what, and where. Pure data: the rules decide with it, the game shows
// it, the world draws the stations and the things in people's hands.

/** Every thing one can hold. `kind`: raw (gathered), made (from a recipe), tool (one is enough), station (put on the ground). */
export const ITEMS = {
  wood: { name: 'madeira', kind: 'raw' },
  fiber: { name: 'fibra', kind: 'raw' },
  stone: { name: 'pedra', kind: 'raw' },
  clay: { name: 'argila', kind: 'raw' },
  sand: { name: 'areia', kind: 'raw' },
  ore: { name: 'minério', kind: 'raw' },
  resin: { name: 'resina', kind: 'raw' },
  shell: { name: 'concha', kind: 'raw' },
  coconut: { name: 'coco', kind: 'raw' },
  berry: { name: 'fruta', kind: 'raw' },
  fish: { name: 'peixe', kind: 'raw' },
  plank: { name: 'tábua', kind: 'made' },
  rope: { name: 'corda', kind: 'made' },
  cloth: { name: 'pano', kind: 'made' },
  brick: { name: 'tijolo', kind: 'made' },
  glass: { name: 'vidro', kind: 'made' },
  lime: { name: 'cal', kind: 'made' },
  charcoal: { name: 'carvão', kind: 'made' },
  iron: { name: 'ferro', kind: 'made' },
  pitch: { name: 'breu', kind: 'made' },
  meal: { name: 'refeição', kind: 'made' },
  axe: { name: 'machado', kind: 'tool' },
  shovel: { name: 'pá', kind: 'tool' },
  pick: { name: 'picareta', kind: 'tool' },
  rod: { name: 'vara de pesca', kind: 'tool' },
  cutlass: { name: 'terçado', kind: 'tool' },
  harpoon: { name: 'arpão de mão', kind: 'tool' },
  lantern: { name: 'lanterna', kind: 'tool' },
  horn: { name: 'búzio', kind: 'tool' },
  shot: { name: 'bala de ferro', kind: 'made' },
  bench: { name: 'bancada', kind: 'station' },
  kiln: { name: 'forno', kind: 'station' },
  loom: { name: 'tear', kind: 'station' },
  forge: { name: 'forja', kind: 'station' },
  yard: { name: 'estaleiro', kind: 'station' },
  post: { name: 'entreposto', kind: 'station' },
  // Rare things found in the places of the lands (explore.js): for the ship, for the house, and one that only a quest asks for.
  pearl: { name: 'pérola', kind: 'rare', note: 'enfeite da casa' },
  amber: { name: 'âmbar', kind: 'rare', note: 'enfeite da casa' },
  idol: { name: 'ídolo de pedra', kind: 'rare', note: 'enfeite da casa' },
  silver: { name: 'prata', kind: 'rare', note: 'para a casa e para o navio' },
  lens: { name: 'lente antiga', kind: 'rare', note: 'para o navio' },
  hardwood: { name: 'madeira-de-lei', kind: 'rare', note: 'para o navio' },
  relic: { name: 'relíquia', kind: 'rare', note: 'pedida por um pedido do porto' },
};
/** The stations: a fire (the home island has one from the start) and the four one makes. */
export const STATIONS = { fire: 'fogueira', bench: 'bancada', kiln: 'forno', loom: 'tear', forge: 'forja', yard: 'estaleiro', post: 'entreposto' };

/**
 * The recipes: what goes in, what comes out, and the station it needs (`at`; none = by hand, anywhere).
 * In the order one meets them: by hand first, then the bench, the kiln, the loom, the forge.
 */
export const RECIPES = [
  { id: 'rope', out: { rope: 1 }, in: { fiber: 3 }, at: null },
  { id: 'axe', out: { axe: 1 }, in: { wood: 2, stone: 2, fiber: 1 }, at: null },
  { id: 'shovel', out: { shovel: 1 }, in: { wood: 2, stone: 1, fiber: 1 }, at: null },
  { id: 'bench', out: { bench: 1 }, in: { wood: 6, stone: 2 }, at: null },
  { id: 'meal', out: { meal: 1 }, in: { fish: 1, coconut: 1 }, at: 'fire' },
  { id: 'meal-berry', out: { meal: 1 }, in: { fish: 1, berry: 2 }, at: 'fire' },
  { id: 'pitch', out: { pitch: 1 }, in: { resin: 2 }, at: 'fire' },
  { id: 'plank', out: { plank: 2 }, in: { wood: 2 }, at: 'bench' },
  { id: 'rod', out: { rod: 1 }, in: { wood: 2, rope: 2 }, at: 'bench' },
  { id: 'pick', out: { pick: 1 }, in: { wood: 2, stone: 3, rope: 1 }, at: 'bench' },
  { id: 'kiln', out: { kiln: 1 }, in: { stone: 8, clay: 4 }, at: 'bench' },
  { id: 'loom', out: { loom: 1 }, in: { plank: 6, rope: 4 }, at: 'bench' },
  { id: 'charcoal', out: { charcoal: 1 }, in: { wood: 2 }, at: 'kiln' },
  { id: 'brick', out: { brick: 2 }, in: { clay: 2, wood: 1 }, at: 'kiln' },
  { id: 'glass', out: { glass: 1 }, in: { sand: 2, wood: 1 }, at: 'kiln' },
  { id: 'lime', out: { lime: 1 }, in: { shell: 3, wood: 1 }, at: 'kiln' },
  { id: 'forge', out: { forge: 1 }, in: { stone: 10, brick: 6 }, at: 'kiln' },
  { id: 'cloth', out: { cloth: 1 }, in: { fiber: 4 }, at: 'loom' },
  { id: 'iron', out: { iron: 1 }, in: { ore: 2, charcoal: 1 }, at: 'forge' },
  // Arms (fight.js): a cutlass from the forge, a hand harpoon, a lantern and a conch horn from the bench, shot for a ship's cannon.
  { id: 'cutlass', out: { cutlass: 1 }, in: { iron: 2, wood: 1, rope: 1 }, at: 'forge' },
  { id: 'shot', out: { shot: 4 }, in: { iron: 2, charcoal: 1 }, at: 'forge' },
  { id: 'harpoon', out: { harpoon: 1 }, in: { wood: 2, iron: 1, rope: 2 }, at: 'bench' },
  { id: 'lantern', out: { lantern: 1 }, in: { glass: 1, iron: 1, pitch: 1 }, at: 'bench' },
  { id: 'horn', out: { horn: 1 }, in: { shell: 3, rope: 1 }, at: 'bench' },
  // The shipyard: a slip at the water's edge where the boat is hauled out, changed and launched again.
  { id: 'yard', out: { yard: 1 }, in: { plank: 20, rope: 8, iron: 4 }, at: 'bench' },
  // The trading post: put down on an island with no port, it founds a settlement there.
  { id: 'post', out: { post: 1 }, in: { plank: 12, rope: 4, brick: 6 }, at: 'bench' },
];
export const RECIPE_BY_ID = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

/** What a room costs, by architecture. Taking a room gives half of it back. */
export const ROOM_COST = { v: { wood: 3, stone: 2 }, s: { plank: 2, glass: 1, iron: 1 } };
/** What each of the two has on the first day: enough for a few village rooms and the first tools. */
export const START = { wood: 14, stone: 10, fiber: 8 };
/** How much one person carries, the boat's hold and the stash by the home fire hold (things, of any kind). */
export const CARRY = 60, HOLD = 240, STASH = 600;

export const countIn = (bag) => { let n = 0; for (const k in bag) n += bag[k]; return n; };
/**
 * What serves in place of what: a thing made of another still is that other. Where a recipe or a room asks for
 * wood, planks will do once the raw wood is spent, one for one. (Never the other way, and never into the recipe
 * that makes the thing itself: planks do not saw into planks.)
 */
export const SUBS = { wood: ['plank'] };
/** And at one station only: in the kiln wood is fuel, so charcoal burns in its place too (after wood and planks). */
export const SUBS_AT = { kiln: { wood: ['charcoal'] } };
/** What serves in place of a thing, in the order it is spent; `at` is the station the recipe is made at. */
export const subsOf = (item, at) => [...(SUBS[item] ?? []), ...(SUBS_AT[at]?.[item] ?? [])];
/**
 * How a bag pays `need`: each thing itself first, then what serves in its place. { use: { item: n } taken from the
 * bag, short: { item: n } still missing }. `skip` names things that may not stand in (a recipe's own output); `at` is
 * the station the recipe is made at.
 */
export function payment(bag, need, skip, at) {
  const left = { ...bag }, use = {}, short = {}, rest = {};
  const draw = (k, n) => { const d = Math.min(n, left[k] ?? 0); if (d > 0) { left[k] -= d; use[k] = (use[k] ?? 0) + d; } return n - d; };
  for (const k in need) rest[k] = draw(k, need[k]);
  for (const k in rest) { let n = rest[k]; for (const s of subsOf(k, at)) if (n > 0 && !skip?.[s]) n = draw(s, n); if (n > 0) short[k] = n; }
  return { use, short };
}
export const has = (bag, need, skip, at) => { for (const k in payment(bag, need, skip, at).short) return false; return true; };
/** What is missing from a bag to pay `need`: { item: n } (empty when it can pay). */
export const missing = (bag, need, skip, at) => payment(bag, need, skip, at).short;
/** Takes `need` out of a bag (as far as it has it), what serves in place included; returns what was taken. */
export function take(bag, need, skip, at) { const { use } = payment(bag, need, skip, at); for (const k in use) { bag[k] -= use[k]; if (bag[k] <= 0) delete bag[k]; } return use; }
export function give(bag, got) { for (const k in got) bag[k] = (bag[k] ?? 0) + got[k]; }
/** "3 madeira, 2 pedra". */
export const listed = (bag) => Object.entries(bag).map(([k, n]) => `${n} ${ITEMS[k]?.name ?? k}`).join(', ');
