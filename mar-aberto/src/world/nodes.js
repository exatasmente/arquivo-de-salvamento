// What grows and lies on each island to be gathered: trees, palms, bushes, boulders, clay, sand banks, shells and
// ore, each at a fixed spot made from the sea's seed. Pure: the world draws exactly these, the rules decide on
// them, and both people find the same tree in the same place.
import { rng, islands, islandsNear, seaSeed, seaCache, shoreOf, groundY, reservedNear, pierAt, wrapDx, HOME_YARD, forward } from './island.js';

/**
 * The kinds of node: what each gives, how long it takes to come back (seconds of the sea's clock), and the tool
 * it needs (none = bare hands). `fast` is the tool that makes it quick.
 */
export const NODE_KINDS = {
  tree: { name: 'árvore', gives: { wood: 3 }, back: 720, fast: 'axe' },
  palm: { name: 'coqueiro', gives: { coconut: 2, fiber: 1 }, back: 480 },
  bush: { name: 'moita', gives: { fiber: 2 }, back: 300 },
  berry: { name: 'pé de fruta', gives: { berry: 2 }, back: 360 },
  boulder: { name: 'pedra', gives: { stone: 3 }, back: 1200, fast: 'pick' },
  clay: { name: 'barreiro', gives: { clay: 2 }, back: 600, tool: 'shovel' },
  sand: { name: 'banco de areia', gives: { sand: 2 }, back: 300, tool: 'shovel' },
  shell: { name: 'conchas', gives: { shell: 2 }, back: 480 },
  ore: { name: 'veio de minério', gives: { ore: 2 }, back: 1800, tool: 'pick' },
};
/** A tree of a forest or a pine wood also gives resin. */
const RESIN = { mata: 1, serra: 1 };

/** How many of each kind an island of each kind has, for every 1000 m² of it. */
const DENSITY = {
  prado: { tree: 9, bush: 4, berry: 1.6, boulder: 1.2, clay: 0.7 },
  mata: { tree: 20, bush: 5, berry: 2.2, boulder: 0.8, clay: 0.5 },
  rocha: { tree: 1.4, bush: 1, boulder: 9, ore: 2.6, clay: 0.3 },
  areia: { palm: 5, bush: 5, sand: 4, boulder: 0.3 },
  serra: { tree: 10, bush: 3, berry: 1, boulder: 5, ore: 1.3, clay: 1.3 },
};
/** Metres of shore for each patch of shells, by kind of island. */
const SHELL_EVERY = { prado: 40, mata: 55, rocha: 60, areia: 16, serra: 60 };
const MOST = 1800, APART = 2.4;

function nodesOfIsland(isl, seed) {
  const r = rng((seed ^ Math.imul(isl.id + 1, 0x9e3779b1)) >>> 0), out = [], grid = new Map();
  const cellKey = (x, z) => `${Math.floor(x / APART)},${Math.floor(z / APART)}`;
  const free = (x, z) => {
    const cx = Math.floor(x / APART), cz = Math.floor(z / APART);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const o = grid.get(`${cx + i},${cz + j}`); if (o && Math.hypot(o[0] - x, o[1] - z) < APART) return false; }
    return true;
  };
  const put = (kind, x, z) => {
    x = Math.round(x * 10) / 10; z = Math.round(z * 10) / 10;
    if (out.length >= MOST || groundY(x, z) === null || pierAt(x, z) || reservedNear(x, z) || !free(x, z)) return false;
    grid.set(cellKey(x, z), [x, z]);
    out.push({ id: `${isl.id}.${out.length}`, island: isl.id, kind, x, z, s: Math.round((0.8 + r() * 0.5) * 100) / 100, v: Math.floor(r() * 8) });
    return true;
  };
  // A great island is not planted as thick as a small one: past fifty thousand square metres the count stops growing.
  // The lands of the globe are far bigger than the home islands and keep growing, slowly, up to four times as thick a stand.
  const whole = Math.PI * isl.r * isl.r / 1000;
  const area = isl.id < 26 ? Math.min(50, whole) : Math.min(200, Math.min(50, whole) + Math.max(0, whole - 50) * 0.06);
  // The rare kinds first, so a big island's trees never crowd out its clay or its ore.
  for (const [kind, per] of Object.entries(DENSITY[isl.kind]).sort((p, q) => p[1] - q[1])) {
    const want = Math.round(per * area);
    for (let n = 0, tries = 0; n < want && tries < want * 12; tries++) {
      const a = r() * Math.PI * 2, shore = shoreOf(isl, a);
      // Sand lies near the water; everything else keeps a few metres back from the shore.
      const d = kind === 'sand' ? shore - 1 - r() * 8 : Math.sqrt(r()) * (shore - 3.5);
      if (d > 0 && put(kind, isl.x + Math.cos(a) * d, isl.z + Math.sin(a) * d)) n++;
    }
  }
  const round = Math.PI * 2 * isl.r, shells = Math.min(40, Math.round(round / SHELL_EVERY[isl.kind]));
  for (let n = 0, tries = 0; n < shells && tries < shells * 10; tries++) {
    const a = r() * Math.PI * 2, d = shoreOf(isl, a) - 0.8 - r() * 1.6;
    if (put('shell', isl.x + Math.cos(a) * d, isl.z + Math.sin(a) * d)) n++;
  }
  // Nothing grows on the home yard's slip. Taken out after the ids are given, so every other node keeps its own.
  return isl.id === 0 ? out.filter((n) => !onHomeSlip(n.x, n.z)) : out;
}
/** True on the strip the home yard's rails run down, from behind its berth to past where a ship is launched. */
function onHomeSlip(x, z) {
  const f = forward(HOME_YARD.yaw), dx = x - HOME_YARD.x, dz = z - HOME_YARD.z, along = dx * f[0] + dz * f[2], across = dz * f[0] - dx * f[2];
  return along > -7 && along < 28 && (Math.abs(across) < 6 || (along < 5 && across > -8.5 && across < 0));   // the slip, and the yard's shed beside it
}

/**
 * The nodes of one island of the sea in use, made the first time they are asked for and kept with the sea: the whole
 * globe is never made at once. `byId` finds a node by the number after its island's.
 */
function listOf(islandId) {
  const cache = (seaCache().nodes ??= new Map());
  let entry = cache.get(islandId);
  if (!entry) {
    const isl = islands()[islandId];
    if (!isl) return { list: [], byId: new Map() };
    const list = nodesOfIsland(isl, seaSeed());
    entry = { list, byId: new Map(list.map((n) => [n.id, n])) };
    cache.set(islandId, entry);
  }
  return entry;
}
/**
 * The nodes of the sea in use by island, as it used to be: `all().lists[islandId]` is that island's list and
 * `all().byId.get(id)` a node. Both are lazy now: an island's nodes are made when it is asked for.
 */
export function all() {
  return {
    lists: new Proxy([], { get: (_, k) => (typeof k === 'string' && /^\d+$/.test(k) ? listOf(Number(k)).list : k === 'length' ? islands().length : undefined) }),
    byId: { get: (id) => nodeById(id) },
  };
}
export const nodesOf = (islandId) => listOf(islandId).list;
export const nodeById = (id) => listOf(Number(String(id).split('.')[0])).byId.get(id) ?? null;

/** What a node gives when gathered. */
export function yieldOf(node) {
  const g = { ...NODE_KINDS[node.kind].gives };
  if (node.kind === 'tree') { const k = islands()[node.island].kind; if (RESIN[k] && node.v % 2 === 0) g.resin = RESIN[k]; }
  return g;
}
/** True when a node gathered at `goneAt` has come back by `t`. */
export const isBack = (node, goneAt, t) => goneAt == null || t - goneAt >= NODE_KINDS[node.kind].back;

/** The nodes within `reach` metres of (x, z): only the islands round the point are asked. */
export function nodesNear(x, z, reach) {
  const out = [];
  for (const isl of islandsNear(x, z, reach)) {
    for (const n of nodesOf(isl.id)) if (Math.hypot(wrapDx(n.x - x), n.z - z) <= reach) out.push(n);
  }
  return out;
}
