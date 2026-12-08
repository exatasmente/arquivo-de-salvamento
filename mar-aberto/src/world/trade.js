// Ports, cargo, trade and the settlements that grow from them. Pure data and arithmetic, like the rest of the
// rules: which islands have a port, what each makes and wants, what things cost there right now, what freight its
// board offers, how a settlement grows with the trade that reaches it and with the routes that join it to others,
// where its houses stand, and where the trading ships of a route are at a moment of the sea's clock.
//
// A port is a settlement on an island. Some are there from the first day (portsOf(seed)); the two found others by
// putting down a trading post. What changes in a port (its wealth, level and stock) is in the sea's state
// (state.ports[id]); everything else comes from the seed.
import { rng, islands, useSea, SHELF, baseLevel, buildable, columnOf, cellOf, nearestIsland, islandsNear, seaCache, wrapDx, wrapX, CELL, terrainY, groundY, depthAt, reservedNear, pierAt } from './island.js';

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** What one of each thing is worth, in coins, where it is neither scarce nor plenty. Tools and stations are not traded. */
export const VALUE = {
  wood: 4, fiber: 4, stone: 4, clay: 5, sand: 4, shell: 5, coconut: 5, berry: 4, fish: 8, resin: 8, ore: 12,
  plank: 6, rope: 16, charcoal: 12, brick: 10, glass: 16, lime: 22, pitch: 20, cloth: 22, meal: 18, iron: 46,
};
/** What a settlement makes (and sells cheap) and wants (and pays well for), by the kind of its island, in the order it comes to trade them. */
export const TRADES = {
  prado: { makes: ['fiber', 'cloth', 'meal', 'rope', 'berry'], wants: ['iron', 'glass', 'brick', 'plank', 'pitch'] },
  mata: { makes: ['wood', 'plank', 'resin', 'pitch', 'charcoal'], wants: ['cloth', 'iron', 'meal', 'glass', 'rope'] },
  rocha: { makes: ['stone', 'ore', 'iron', 'lime', 'shell'], wants: ['meal', 'plank', 'rope', 'cloth', 'charcoal'] },
  areia: { makes: ['sand', 'glass', 'coconut', 'fish', 'shell'], wants: ['plank', 'cloth', 'iron', 'brick', 'pitch'] },
  serra: { makes: ['ore', 'clay', 'brick', 'stone', 'charcoal'], wants: ['meal', 'cloth', 'pitch', 'rope', 'glass'] },
};
/**
 * The five sizes of a settlement: the wealth that must have reached it, the routes that must join it to others,
 * how many houses stand, how many people live there, and the places it gains (what each house is for).
 */
export const LEVELS = [
  null,
  { name: 'pouso', wealth: 0, routes: 0, houses: 4, people: 6, gains: ['warehouse'] },
  { name: 'povoado', wealth: 500, routes: 1, houses: 9, people: 14, gains: ['tavern', 'market'] },
  { name: 'vila', wealth: 2000, routes: 2, houses: 18, people: 26, gains: ['smithy', 'chapel', 'warehouse'] },
  { name: 'cidade', wealth: 6000, routes: 3, houses: 30, people: 42, gains: ['office', 'shed', 'tower', 'warehouse'] },
  { name: 'porto grande', wealth: 15000, routes: 4, houses: 44, people: 60, gains: ['hall', 'lighthouse', 'warehouse'] },
];
export const TOP = 5;
/** The ground a house needs for what it is for, in columns of 2 m: [across the front's axis, along the front]. */
const LOT = { warehouse: [5, 3], tavern: [4, 3], market: [4, 3], smithy: [3, 3], chapel: [3, 5], office: [3, 3], shed: [3, 3], tower: [2, 2], hall: [4, 4], lighthouse: [2, 2] };
/** Storeys a house of each use rises to (a home: one to three, by the hash and the town's size). */
const HIGH = { warehouse: 2, tavern: 2, market: 1, smithy: 1, chapel: 2, office: 2, shed: 2, tower: 5, hall: 2, lighthouse: 6 };
/** The names of what a house is for, as the game says them. */
export const USES = { house: 'casa', warehouse: 'armazém', tavern: 'taverna', market: 'mercado', smithy: 'ferraria', chapel: 'capela', office: 'capitania', shed: 'galpão do estaleiro', tower: 'torre de vigia', hall: 'casa de câmara', lighthouse: 'farol' };
/** How long the stone quay is along the shore at each size (m); a pouso has only its pier. */
export const QUAY = [0, 0, 24, 40, 60, 84];
/** How many deliveries between two ports make a route of it. */
export const ROUTE_AT = 3;
/** Wealth a route brings each of its two ports, per hour, once it is open: its trading ships keep coming. */
export const TRICKLE = 60;
/** Seconds a port's stock takes to come all the way back to what it rests at. */
export const RESTOCK = 2400;
/** A board changes its offers this often (seconds of the sea's clock). */
export const BOARD_EVERY = 1500;
/** How many freights the two carry at once. */
export const MAX_CARGO = 4;
/** How near a port's pier head the boat must lie to load and unload: at a harbour, and at a jetty (the dinghy's reach too). */
export const PORT_REACH = { harbour: 120, jetty: 60 };
/** What the two start with in their purse. */
export const PURSE = 30;

/** The islands of a sea's own archipelago: ids 0 … 25; the lands of the globe come after. */
export const HOME_ISLANDS = 26;

// ---- the ports of a sea ---------------------------------------------------------------------------------------

/** The pier head of an island: where its pier ends over the water. */
export const pierHead = (isl) => ({ x: isl.dock.x + isl.dock.c * isl.dock.d1, z: isl.dock.z + isl.dock.s * isl.dock.d1 });
/** The landing of an island: where its pier meets the ground. */
export const landingOf = (isl) => ({ x: isl.dock.x + isl.dock.c * (isl.dock.d0 - 2), z: isl.dock.z + isl.dock.s * (isl.dock.d0 - 2) });

/** What a settlement on that island would be, whoever founds it: its name, trades and look. */
function portOn(isl, seed, base, born) {
  const t = TRADES[isl.kind];
  return {
    id: isl.id, name: isl.id === 0 ? 'Porto da Casa' : `${isl.harbour ? 'Porto' : 'Arraial'} ${cap1(isl.name)}`,
    kind: isl.kind, harbour: isl.harbour, style: (hash(`${seed}:${isl.id}:style`) & 1) ? 's' : 'v',
    base, born, makes: t.makes, wants: t.wants,
  };
}
/**
 * The ports a sea has from its first day, by its islands (call after useSea): { [islandId]: port }. About eight:
 * the nearest fair island to home, so the first sail finds one; the great harbours; and others by chance, harbours
 * before jetties. The home island has none until the two found it.
 */
export function portsOf(seed) {
  const key = seed >>> 0, isles = useSea(key), cache = seaCache();
  if (cache.ports) return cache.ports;
  // The home waters' ports are chosen as they always were, among the home islands; the lands of the globe that
  // the generator found an anchorage for (`port`) have one from the first day too.
  const list = isles.filter((i) => i.id !== 0 && i.id < HOME_ISLANDS && i.r >= 30), r = rng(key ^ 0x7ade5), out = {};
  const near = [...list].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  const scored = list.map((i) => ({ i, s: (i === near ? 10 : 0) + (i.harbour ? 1.2 : 0) + (i.r >= 150 ? 1 : 0) + r() * 1.6 })).sort((a, b) => b.s - a.s);
  for (const { i } of scored.slice(0, Math.min(8, scored.length))) out[i.id] = portOn(i, key, i.r >= 150 && i.harbour ? 2 : 1, true);
  for (const i of isles) if (i.id >= HOME_ISLANDS && i.port) out[i.id] = portOn(i, key, i.r >= 150 && i.harbour ? 2 : 1, true);
  cache.ports = out;
  return out;
}
/** The port on an island of this sea: one of the first day's, or one the two founded; null when there is none. */
export function portOf(state, id) {
  const born = portsOf(state.seed)[id];
  if (born) return born;
  const isl = state.ports?.[id]?.post != null ? islands()[id] : null;
  return isl ? portOn(isl, state.seed >>> 0, 1, false) : null;
}
/** Every port of a sea as it is now, by island id, in order. */
export function portIds(state) {
  const ids = new Set(Object.keys(portsOf(state.seed)).map(Number));
  for (const k of Object.keys(state.ports ?? {})) if (state.ports[k].post != null) ids.add(Number(k));
  return [...ids].sort((a, b) => a - b);
}
/** Whether an island could take a trading post: it has none, and is one of this sea's. */
export const canFound = (state, id) => Boolean(islands()[id]) && !portOf(state, id);

// ---- routes and growth ----------------------------------------------------------------------------------------

export const routeKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
/** The routes of a sea: [{ a, b, n, open }], `open` once ROUTE_AT deliveries have gone between the two. */
export function routesOf(state) {
  return Object.entries(state.routes ?? {}).map(([k, n]) => { const [a, b] = k.split('-').map(Number); return { a, b, n, open: n >= ROUTE_AT }; });
}
/** How many open routes reach a port. */
export const openRoutes = (state, id) => routesOf(state).filter((r) => r.open && (r.a === id || r.b === id)).length;

/** The level a port has earned: by the wealth that reached it and the routes that join it, never under what it was. */
export function levelOf(state, id) {
  const port = portOf(state, id);
  if (!port) return 0;
  const dyn = state.ports?.[id], wealth = dyn?.wealth ?? 0, routes = openRoutes(state, id);
  let level = 1;
  while (level < TOP && wealth >= LEVELS[level + 1].wealth && routes >= LEVELS[level + 1].routes) level++;
  return Math.max(level, port.base, dyn?.level ?? 0);
}
/** What a port trades at a level: the first few of what it makes and wants, more as it grows. */
export function goodsOf(port, level) {
  const n = Math.min(5, 2 + level);
  return { makes: port.makes.slice(0, n), wants: port.wants.slice(0, n) };
}
/** How much of one thing a port's warehouse holds at a level. */
export const capOf = (level) => 30 + 30 * level;

/** A port's changing part, made if it was never touched: { wealth, level, stock: { item: n }, at }. */
function dynOf(state, id) {
  const port = portOf(state, id);
  state.ports ??= {};
  const d = (state.ports[id] ??= { wealth: 0, level: port.base, stock: {}, at: null });
  d.stock ??= {};
  return d;
}
/** What a port's stock of a thing rests at: full of what it makes, out of what it wants. */
const restStock = (port, level, item) => (goodsOf(port, level).makes.includes(item) ? capOf(level) : 0);
/**
 * Brings a port's stored part up to the clock `t` (in place, on a state the caller owns): its stock drifts back
 * to what it rests at, its open routes bring it wealth, and it grows if it has earned it. A port never touched is
 * taken as at rest.
 */
export function settle(state, id, t) {
  const port = portOf(state, id);
  if (!port) return null;
  const d = dynOf(state, id), level = levelOf(state, id), g = goodsOf(port, level), cap = capOf(level);
  // A port born with the sea rests full; one the two founded starts with empty shelves and fills from then on.
  const fresh = port.born ? null : 0;
  const dt = d.at == null ? 0 : clamp(t - d.at, 0, 86400);
  for (const item of [...g.makes, ...g.wants]) {
    const rest = restStock(port, level, item), have = d.stock[item] ?? (fresh ?? rest), step = cap * dt / RESTOCK;
    d.stock[item] = Math.round((have < rest ? Math.min(rest, have + step) : Math.max(rest, have - step)) * 10) / 10;
  }
  d.wealth = Math.round((d.wealth + openRoutes(state, id) * TRICKLE * dt / 3600) * 10) / 10;
  d.at = Math.round(t * 10) / 10;
  d.level = levelOf(state, id);
  return d;
}
/** Wealth reaching a port (in place): it may grow from it. */
export function enrich(state, id, wealth) {
  const d = dynOf(state, id);
  d.wealth = Math.round((d.wealth + wealth) * 10) / 10;
  d.level = levelOf(state, id);
}

// ---- prices ---------------------------------------------------------------------------------------------------

/** How dear a thing is at a stock: half its worth where the shelves are full, half as much again where they are bare. */
const dear = (stock, cap) => 1.5 - clamp(stock / cap, 0, 1);
/**
 * What `n` of a thing cost to buy at a port, or bring when sold to it, at the stock it has: { coins } or
 * { error }: 'item' (not traded there, or not that way: a port sells what it makes and buys what it wants), 'stock'
 * (it has not that many to sell), 'glut' (it wants no more than its warehouse takes).
 */
export function quote(port, level, stock, way, item, n) {
  const g = goodsOf(port, level), cap = capOf(level), v = VALUE[item];
  if (!v || !Number.isInteger(n) || n <= 0) return { error: 'item' };
  if (way === 'buy') {
    if (!g.makes.includes(item)) return { error: 'item' };
    if (n > Math.floor(stock)) return { error: 'stock' };
    return { coins: Math.max(1, Math.ceil(n * v * dear(stock - n / 2, cap) * 1.1)) };
  }
  if (!g.wants.includes(item)) return { error: 'item' };
  if (stock + n > cap) return { error: 'glut' };
  return { coins: Math.floor(n * v * dear(stock + n / 2, cap) * 0.9) };
}

/**
 * A port as one finds it at the clock `t`, for the game to show (nothing is stored): its name, level and what the
 * next one takes, and for each thing it trades the stock and the price of one, to buy or to sell.
 */
export function portView(state, id, t) {
  const port = portOf(state, id);
  if (!port) return null;
  const s = { seed: state.seed, ports: structuredClone(state.ports ?? {}), routes: state.routes };
  const d = settle(s, id, t), level = d.level, g = goodsOf(port, level), next = level < TOP ? LEVELS[level + 1] : null;
  const line = (item, way) => ({ item, way, stock: Math.floor(d.stock[item]), cap: capOf(level), one: quote(port, level, d.stock[item], way, item, 1).coins ?? null });
  return {
    ...port, level, title: LEVELS[level].name, wealth: Math.floor(d.wealth), routes: openRoutes(state, id),
    next: next && { title: next.name, wealth: next.wealth, routes: next.routes },
    sells: g.makes.map((i) => line(i, 'buy')), buys: g.wants.map((i) => line(i, 'sell')),
    people: LEVELS[level].people,
  };
}

// ---- where one deals --------------------------------------------------------------------------------------------

/**
 * Whether the boat lies at a port to load or unload its hold: at a harbour, within reach of the pier head; at a
 * jetty, where a ship cannot come in, the dinghy lying near the jetty will do (the cargo is lightered ashore).
 */
export function atPort(state, id) {
  const isl = islands()[id];
  if (!isl) return false;
  const h = pierHead(isl), far = (o) => Math.hypot(wrapDx(o.x - h.x), o.z - h.z);
  if (far(state.boat) <= (isl.harbour ? PORT_REACH.harbour : PORT_REACH.jetty)) return true;
  return state.dinghy?.on === 'water' && far(state.dinghy) <= PORT_REACH.jetty && far(state.boat) <= 600;
}

// ---- the board: freight to carry ------------------------------------------------------------------------------

const SIZES = [8, 12, 20, 30, 45, 60, 90];
/** How far (metres) a freight is carried to a port of the globe. */
export const FREIGHT_RANGE = 6000;
/** How far apart two ports are, pier head to pier head. */
export function between(a, b) { const p = pierHead(islands()[a]), q = pierHead(islands()[b]); return Math.hypot(wrapDx(p.x - q.x), p.z - q.z); }
/**
 * The freight a port's board offers at the clock `t`: [{ id, from, to, item, n, pay, far }], what is already taken
 * left out. The same for both, from the seed, the port, its level and the stretch of the clock; a jetty at either
 * end keeps a load small enough to lighter.
 */
export function boardOf(state, id, t, epoch = Math.floor(t / BOARD_EVERY)) {
  const port = portOf(state, id);
  if (!port) return [];
  // Freight goes to a home port, or to a port of the globe the two have found within a day's sail.
  const level = levelOf(state, id), others = portIds(state).filter((o) => o !== id && (o < HOME_ISLANDS || (state.found?.[o] && between(id, o) <= FREIGHT_RANGE && !acrossSeam(id, o))));
  if (!others.length) return [];
  const r = rng(hash(`${state.seed}:${id}:${epoch}`)), g = goodsOf(port, level), out = [];
  for (let i = 0; i < 2 + level; i++) {
    const item = g.makes[Math.floor(r() * g.makes.length)];
    // Two draws of where to: the one that wants the thing wins, else the first.
    const c1 = others[Math.floor(r() * others.length)], c2 = others[Math.floor(r() * others.length)];
    const wants = (o) => goodsOf(portOf(state, o), levelOf(state, o)).wants.includes(item);
    const to = !wants(c1) && wants(c2) ? c2 : c1;
    const small = !port.harbour || !islands()[to].harbour;
    const n = SIZES[Math.floor(r() * (small ? 3 : Math.min(SIZES.length, 2 + level)))];
    const far = between(id, to), offer = { id: `${id}.${epoch}.${i}`, from: id, to, item, n, pay: Math.round(n * VALUE[item] * (0.35 + far / 900)), far: Math.round(far) };
    if (!state.taken?.[offer.id]) out.push(offer);
  }
  return out;
}
/** Whether the shorter way between two islands is over the seam (the lanes are drawn on the flat). */
const acrossSeam = (a, b) => Math.abs(islands()[a].x - islands()[b].x) > 20480;
/** The offer of that id on a port's board now or in the stretch just past (so a click is not lost as the board turns), or null. */
export function offerOf(state, id, offerId, t) {
  const e = Math.floor(t / BOARD_EVERY);
  return boardOf(state, id, t, e).find((o) => o.id === offerId) ?? boardOf(state, id, t, e - 1).find((o) => o.id === offerId) ?? null;
}
/** How much of the hold the freight aboard takes. */
export const cargoIn = (state) => (state.cargo ?? []).reduce((n, c) => n + c.n, 0);

// ---- the town: where a settlement's houses stand --------------------------------------------------------------

const TOWNS = new Map();
/** Half the square's side, in columns: 8 m round a small island's square, 10 m a fair one's, 14 m a great land's. */
const squareHalf = (isl) => (isl.r < 150 ? 4 : isl.r < 350 ? 5 : 7);
/** How far in from its pier's root a born port's square lies: past the quay, a row of warehouses and a street. */
const squareBack = (isl) => (isl.r < 150 ? Math.min(22, isl.r * 0.4) : isl.r < 350 ? 30 : 38);
/** The middle of a settlement: its square. A founded one's is its trading post; a born one's lies inland of its landing. */
export function squareOf(state, id) {
  const isl = islands()[id], post = state.ports?.[id]?.post;
  const st = post != null ? (state.stations ?? []).find((s) => s.id === post) : null;
  if (st) return { x: st.x, z: st.z };
  const p = isl.dock, back = squareBack(isl);
  return { x: p.x + p.c * (p.d0 - back), z: p.z + p.s * (p.d0 - back) };
}
/** How long an island's stone quay is at a size (m): shorter at a jetty and on a small island. */
const quayLength = (isl, level) => 4 * Math.round(QUAY[level] * (isl.harbour ? 1 : 0.6) * (isl.r < 100 ? 0.7 : 1) / 4);
/** The way out to the sea at an island's pier, the way along its shore, and the pier's root on the shore. */
function shoreFrame(isl) {
  const p = isl.dock;
  return { out: [p.c, p.s], side: [-p.s, p.c], root: [p.x + p.c * (p.d0 + 4), p.z + p.s * (p.d0 + 4)] };
}
/**
 * Where the land meets the sea `t` metres along the shore from an island's pier root: the first point, going out
 * along the pier's line from well inland, where the ground falls under the high tide's wash. Null where it does not.
 */
function shoreAt(F, t) {
  const bx = F.root[0] + F.side[0] * t, bz = F.root[1] + F.side[1] * t;
  let was = terrainY(bx - F.out[0] * 30, bz - F.out[1] * 30) >= 0.2;
  for (let u = -29.5; u <= 40; u += 0.5) {
    const x = bx + F.out[0] * u, z = bz + F.out[1] * u, dry = terrainY(x, z) >= 0.2;
    if (was && !dry) return [x, z];
    was = dry;
  }
  return null;
}
/** The face of a stone quay of `length` metres along the shore at the landing: [[x, z]…] every 4 m, from one end to the other. */
function quayFace(isl, length) {
  if (!length) return [];
  const F = shoreFrame(isl), pts = [];
  for (let t = -length / 2; t <= length / 2 + 0.01; t += 4) { const p = shoreAt(F, t); if (p) pts.push([Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]); }
  return pts;
}
/**
 * The stone quay of a port at its size: { a: [x, z], b: [x, z], pts: [[x, z]…] (its face along the shore, every 4 m),
 * out: [dx, dz] (towards the water), length, level }; null for a pouso, which has only its pier.
 */
export function quayOf(state, id) {
  const isl = islands()[id];
  if (!isl || !portOf(state, id)) return null;
  const level = levelOf(state, id), length = quayLength(isl, level), pts = quayFace(isl, length);
  if (pts.length < 2) return null;
  return { a: pts[0], b: pts[pts.length - 1], pts, out: shoreFrame(isl).out, length, level };
}
/** How far out a yard's slip runs before a launched ship floats (rules.js LAUNCH; kept here so the rules need not be read). */
const YARD_RUN = 22;
/**
 * Where a port's own shipyard stands, planned once for the whole town: on its waterfront to one side of the quay,
 * where the ground is dry behind it and its slip runs into water a ship floats in. { x, z, yaw } (a yard station's
 * shape) or null where the coast has no such place.
 */
function yardSite(isl, F, keepOff) {
  const qh = quayLength(isl, TOP) / 2, first = (isl.id * 2654435761 >>> 0) % 2 ? 1 : -1;
  for (let k = 0; k < 40; k++) {
    const t = (qh + 16 + 4 * (k >> 1)) * (k % 2 ? -first : first);
    const p = shoreAt(F, t), a = shoreAt(F, t - 4), b = shoreAt(F, t + 4);
    if (!p || !a || !b) continue;
    // the way to the water, square to the shore there
    let nx = b[1] - a[1], nz = -(b[0] - a[0]);
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    if (nx * F.out[0] + nz * F.out[1] < 0) { nx = -nx; nz = -nz; }
    if (nx * F.out[0] + nz * F.out[1] < 0.35) continue;
    const x = p[0] - nx * 3, z = p[1] - nz * 3, yaw = Math.atan2(-nx, -nz);
    if (groundY(x, z) === null || depthAt(x + nx * YARD_RUN, z + nz * YARD_RUN) < 2.2 || reservedNear(x, z)) continue;
    // its works stand on dry ground behind the slip and beside it, clear of the square and the main street
    const rx = -nz, rz = nx;
    let ok = true;
    for (const along of [-9, -5, -1]) for (const across of [-15, -10, -5, 0, 5]) {
      const qx = x + nx * along + rx * across, qz = z + nz * along + rz * across;
      if (groundY(qx, qz) === null || keepOff(qx, qz)) { ok = false; break; }
    }
    // and its slip runs out clear of the pier
    for (let along = 0; along <= 44 && ok; along += 4) for (const across of [-5, 5]) if (pierAt(x + nx * along + rx * across, z + nz * along + rz * across)) ok = false;
    if (ok) return { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, yaw: Math.round(yaw * 1000) / 1000 };
  }
  return null;
}
/** True where a point lies on a yard's works (its slip's dry head, the shed and the timber beside it). */
const onYard = (Y, x, z, pad = 0) => {
  if (!Y) return false;
  const f = [-Math.sin(Y.yaw), -Math.cos(Y.yaw)], dx = x - Y.x, dz = z - Y.z, along = dx * f[0] + dz * f[1], across = dx * -f[1] + dz * f[0];
  return along > -11 - pad && along < 46 && across > -17 - pad && across < 7 + pad;
};

/**
 * The plan of a port's whole town, as it stands at the top size with nothing of the two's on the island: the square,
 * the quay's band, the main street, the yard's ground, and every lot with the level it belongs to. Made once a
 * square (it never changes as the port grows, so a house that stood stays the house it was).
 */
function planOf(seed, id, sq) {
  const isl = islands()[id], F = shoreFrame(isl);
  const r = rng(hash(`${seed}:${id}:town`)), [cx, cz] = columnOf(sq.x, sq.z), SQ = squareHalf(isl), land = landingOf(isl);
  const qh = quayLength(isl, TOP) / 2;
  // The shore along the quay's stretch, every 2 m: how far inland of it a point lies.
  const shore = new Map();
  const inlandOf = (x, z) => {
    const t = (x - F.root[0]) * F.side[0] + (z - F.root[1]) * F.side[1], k = Math.round(t / 2);
    if (!shore.has(k)) shore.set(k, shoreAt(F, k * 2));
    const p = shore.get(k);
    return p ? (p[0] - x) * F.out[0] + (p[1] - z) * F.out[1] : Infinity;
  };
  const sideOf = (x, z) => (x - F.root[0]) * F.side[0] + (z - F.root[1]) * F.side[1];
  // The main street: from the square down to the landing, three columns wide.
  const mainAt = (x, z) => {
    const ax = (cx + 0.5) * CELL, az = (cz + 0.5) * CELL, vx = land.x - ax, vz = land.z - az, l2 = vx * vx + vz * vz || 1;
    const u = clamp(((x - ax) * vx + (z - az) * vz) / l2, 0, 1.2);
    return Math.hypot(x - ax - vx * u, z - az - vz * u) < 3.2;
  };
  // The quay's band: the apron, the cranes and the freight, eight metres in from the shore along the quay.
  const bandAt = (x, z) => Math.abs(sideOf(x, z)) < qh + 6 && inlandOf(x, z) < 9;
  const keepOff = (x, z) => mainAt(x, z) || Math.max(Math.abs(Math.floor(x / CELL) - cx), Math.abs(Math.floor(z / CELL) - cz)) <= SQ;
  const yard = (isl.harbour || isl.r >= 100) ? yardSite(isl, F, (x, z) => keepOff(x, z) || bandAt(x, z)) : null;
  // What a column offers a house: memoised, the ground is asked once.
  const cols = new Map();
  const col = (gx, gz) => {
    const k = `${gx},${gz}`;
    let c = cols.get(k);
    if (c) return c;
    const x = (gx + 0.5) * CELL, z = (gz + 0.5) * CELL;
    const free = buildable(gx, gz) && Math.max(Math.abs(gx - cx), Math.abs(gz - cz)) > SQ && !mainAt(x, z) && !bandAt(x, z) && !onYard(yard, x, z, 2);
    c = { free, base: free ? baseLevel(gx, gz) : 0 };
    cols.set(k, c);
    return c;
  };
  // What each place of the plan is for, in the order the town gains them: each size's gains, then its homes.
  const cap = Math.round(isl.r * isl.r / 55), wants = LEVELS.map((l) => (l ? Math.min(l.houses, cap) : 0));
  const slots = [];
  for (let k = 1; k <= TOP; k++) {
    for (const use of LEVELS[k].gains) if (slots.length < wants[k]) slots.push({ n: slots.length, tier: k, use });
    while (slots.length < wants[k]) slots.push({ n: slots.length, tier: k, use: 'house' });
  }
  const taken = new Set();
  /** A lot whose lower corner is (gx, gz), `w` by `d` columns, if the ground takes it: { base, low } or null. */
  const fits = (gx, gz, w, d) => {
    let base = 0, low = Infinity;
    for (let x = -1; x <= w; x++) for (let z = -1; z <= d; z++) {
      if (taken.has(`${gx + x},${gz + z}`)) return null;
      if (x < 0 || x >= w || z < 0 || z >= d) continue;
      const c = col(gx + x, gz + z);
      if (!c.free) return null;
      base = Math.max(base, c.base); low = Math.min(low, c.base);
    }
    return base - low > 1 ? null : { base, low };
  };
  /** The axis-aligned way nearest to (dx, dz). */
  const axis = (dx, dz) => (Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dz) || 1]);
  /** A lot of `frontage` by `depth` columns, its door looking along `front`, with its middle at (x, z) (metres). */
  const shaped = (x, z, front, frontage, depth) => {
    const [w, d] = front[0] ? [depth, frontage] : [frontage, depth];
    return { gx: Math.round(x / CELL - w / 2), gz: Math.round(z / CELL - d / 2), w, d, front };
  };
  // Where each kind of house is looked for: candidate lots, best first.
  const towardSquare = (x, z) => axis((cx + 0.5) * CELL - x, (cz + 0.5) * CELL - z);
  function* aroundSquare(frontage, depth, from = 0) {
    for (let i = from; i < 1400; i++) {
      const ring = (SQ + 1.6 + Math.max(frontage, depth) / 2 + 0.92 * Math.sqrt(i)) * CELL, ang = i * 2.39996 + r() * 0.3;
      const x = (cx + 0.5) * CELL + Math.cos(ang) * ring, z = (cz + 0.5) * CELL + Math.sin(ang) * ring;
      yield shaped(x, z, towardSquare(x, z), frontage, depth);
    }
  }
  function* behindQuay(frontage, depth) {
    // in rows along the shore behind the quay's band, from the landing out to both sides, the doors to the water
    const front = axis(F.out[0], F.out[1]);
    for (const inland of [11 + depth, 13 + depth * 2 + 4, 15 + depth * 3 + 8]) for (let k = 0; k < 40; k++) {
      const t = (k >> 1) * 2 * (k % 2 ? -1 : 1), p = shoreAt(F, t);
      if (!p) continue;
      yield shaped(p[0] - F.out[0] * inland + F.side[0] * frontage, p[1] - F.out[1] * inland + F.side[1] * frontage, front, frontage, depth);
      yield shaped(p[0] - F.out[0] * inland - F.side[0] * frontage, p[1] - F.out[1] * inland - F.side[1] * frontage, front, frontage, depth);
    }
  }
  function* onTheHead() {
    // the lighthouse: on the shore past the quay's end, the side away from the yard, as near the water as it stands
    const away = yard ? -Math.sign(sideOf(yard.x, yard.z)) || 1 : 1;
    for (const sgn of [away, -away]) for (let k = 0; k < 24; k++) {
      const p = shoreAt(F, sgn * (qh + 10 + 3 * k));
      if (!p) continue;
      for (const inland of [4, 7, 10]) { const x = p[0] - F.out[0] * inland, z = p[1] - F.out[1] * inland; yield shaped(x, z, towardSquare(x, z), 2, 2); }
    }
  }
  function* byTheYard(frontage, depth) {
    if (!yard) return;
    const f = [-Math.sin(yard.yaw), -Math.cos(yard.yaw)], rx = -f[1], rz = f[0];
    for (const [along, across] of [[-16, -6], [-16, 2], [-18, -12], [-14, 10], [-22, -4], [-24, 6]]) {
      const x = yard.x + f[0] * along + rx * across, z = yard.z + f[1] * along + rz * across;
      yield shaped(x, z, axis(f[0], f[1]), frontage, depth);
    }
  }
  function* nearQuay(frontage, depth) {
    // the harbour office: at the quay's end of the main street, its door to the street's way down
    for (const inland of [12, 15, 19]) for (const t of [7, -7, 10, -10, 14, -14]) {
      const p = shoreAt(F, t);
      if (!p) continue;
      const x = p[0] - F.out[0] * inland, z = p[1] - F.out[1] * inland;
      yield shaped(x, z, axis(-F.side[0] * Math.sign(t), -F.side[1] * Math.sign(t)), frontage, depth);
    }
  }
  const where = (use, frontage, depth) => {
    if (use === 'warehouse') return [behindQuay(frontage, depth), aroundSquare(frontage, depth, 40)];
    if (use === 'lighthouse') return [onTheHead(), aroundSquare(frontage, depth, 200)];
    if (use === 'shed') return [byTheYard(frontage, depth), behindQuay(frontage, depth)];
    if (use === 'office') return [nearQuay(frontage, depth), aroundSquare(frontage, depth)];
    return [aroundSquare(frontage, depth)];
  };
  // The places that tell what a town is go down first, then the homes; each keeps its number in the town's order.
  const plan = [];
  const order = [...slots.filter((s) => s.use !== 'house'), ...slots.filter((s) => s.use === 'house')];
  let home = 0;
  for (const s of order) {
    const rw = r(), rd = r(), tall = r();
    let frontage, depth;
    if (LOT[s.use]) [frontage, depth] = LOT[s.use];
    else { frontage = 1 + Math.floor(rw * 2.2); depth = 1 + Math.floor(rd * 2.4); if (frontage * depth < 2) depth = 2; }
    let got = null;
    for (const gen of s.use === 'house' ? [aroundSquare(frontage, depth, home)] : where(s.use, frontage, depth)) {
      for (const c of gen) { const f = fits(c.gx, c.gz, c.w, c.d); if (f) { got = { ...c, ...f }; break; } }
      if (got) break;
    }
    if (s.use === 'house') home += 3;
    if (!got) continue;
    for (let x = 0; x < got.w; x++) for (let z = 0; z < got.d; z++) taken.add(`${got.gx + x},${got.gz + z}`);
    plan.push({ ...s, ...got, tall });
  }
  plan.sort((a, b) => a.n - b.n);
  return { plan, SQ, yard, land, F, qh, cx, cz };
}

/**
 * The town of a port as it stands now: { id, level, style, square: { x, z, r }, quay, yard, routes, lots: [{ id,
 * use, style, w, d, cells: [[gx, level, gz]…], front: [dx, dz], beside }] }. The houses are volume in the same grid
 * the two build in, for the same solver to draw; `use` is what the house is for (USES), `front` the side its door
 * looks out of (one step along x or z), `beside` what lies there ('square', 'quay' or 'street'). `quay` is quayOf,
 * `yard` the port's own shipyard from cidade on (portYard), `routes` the open routes that reach it. The town gives
 * way to the two: a lot they have built on or beside is not raised (the town is a house smaller; what that house was
 * for moves to the last plain house). More houses stand as the port grows; those that stood stay where they were,
 * as tall as they were and for what they were, unless the island has no room left for what a level gains.
 */
export function townOf(state, id) {
  const port = portOf(state, id);
  if (!port) return null;
  const level = levelOf(state, id), sq = squareOf(state, id), isl = islands()[id];
  // What the two have built on this island, as columns: the town keeps a column's width from them.
  const mine = new Set();
  for (const key of Object.keys(state.built ?? {})) {
    const [gx, , gz] = cellOf(key);
    if (Math.abs(gx * 2 - isl.x) < isl.reach + 30 && Math.abs(gz * 2 - isl.z) < isl.reach + 30) mine.add(`${gx},${gz}`);
  }
  const routes = openRoutes(state, id);
  const memo = `${state.seed}:${id}:${level}:${routes}:${sq.x},${sq.z}:${[...mine].sort().join(';')}`;
  if (TOWNS.get(id)?.memo === memo) return TOWNS.get(id).town;
  const pmemo = `${state.seed}:${id}:${sq.x},${sq.z}`;
  let P = TOWNS.get(`plan:${id}`);
  if (P?.memo !== pmemo) { P = { memo: pmemo, plan: planOf(state.seed >>> 0, id, sq) }; TOWNS.set(`plan:${id}`, P); }
  const { plan, SQ, yard, land, cx, cz } = P.plan;
  // Those of this level that the two have not built on or beside.
  const free = (p) => { for (let x = -1; x <= p.w; x++) for (let z = -1; z <= p.d; z++) if (mine.has(`${p.gx + x},${p.gz + z}`)) return false; return true; };
  const stand = plan.filter((p) => p.tier <= level && free(p)).map((p) => ({ ...p }));
  // What a level gains and finds no house of its own for (a small island, or a lot the two took) takes the last
  // plain home standing, so a port never lacks its market.
  for (let k = 1; k <= level; k++) for (const use of new Set(LEVELS[k].gains)) {
    if (stand.some((p) => p.use === use)) continue;
    const home = stand.filter((p) => p.tier <= k && p.use === 'house').pop();
    if (home) home.use = use;
  }
  const lots = stand.map((p) => {
    const { n, gx, gz, w, d, base, use, tier } = p;
    const high = HIGH[use] ?? (p.tall < 0.12 * Math.max(0, tier - 2) ? 3 : p.tall < 0.3 + 0.08 * tier ? 2 : 1);
    const cells = [];
    for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) for (let l = baseLevel(gx + x, gz + z); l < base + high; l++) cells.push([gx + x, l, gz + z]);
    // The door looks towards the square (a warehouse to the quay, a shed to its yard), along the axis it is further away on.
    const mx = gx + w / 2 - cx - 0.5, mz = gz + d / 2 - cz - 0.5;
    const front = p.front ?? (Math.abs(mx) >= Math.abs(mz) ? [mx > 0 ? -1 : 1, 0] : [0, mz > 0 ? -1 : 1]);
    // What lies before the door: the square when the front's edge is at it, the quay when the door is to the water near the landing.
    const fx = front[0] ? (front[0] > 0 ? gx + w : gx - 1) : null, fz = front[1] ? (front[1] > 0 ? gz + d : gz - 1) : null;
    const edge = fx != null ? Math.abs(fx - cx) : Math.abs(fz - cz), mid = [(gx + w / 2) * CELL, (gz + d / 2) * CELL];
    const toSq = fx != null ? Math.sign(cx - fx) === front[0] && gz <= cz + SQ + 1 && gz + d > cz - SQ - 1 : Math.sign(cz - fz) === front[1] && gx <= cx + SQ + 1 && gx + w > cx - SQ - 1;
    const quay = Math.hypot(mid[0] - land.x, mid[1] - land.z) < 34 && (front[0] * P.plan.F.out[0] + front[1] * P.plan.F.out[1]) > 0.5;
    return { id: `${id}.${n}`, use, style: port.style, w, d, cells, front, beside: toSq && edge <= SQ + 3 ? 'square' : quay ? 'quay' : 'street' };
  });
  const town = { id, level, style: port.style, square: { x: sq.x, z: sq.z, r: SQ * 2 }, quay: quayOf(state, id), yard: level >= 4 ? yard : null, routes, lots };
  TOWNS.set(id, { memo, town });
  return town;
}
/** The port's own shipyard, from cidade on: { x, z, yaw } (a yard station's shape: berthOf and launchOf take it) or null. */
export function portYard(state, id) { const t = townOf(state, id); return t?.yard ?? null; }
/** The lot of a town that is its tavern, or null: the game of two is played at its table (build/town.js tableOf). */
export function tavernOf(state, id) { return townOf(state, id)?.lots.find((l) => l.use === 'tavern') ?? null; }

// ---- the trading ships of a route ------------------------------------------------------------------------------

/** How fast a trading ship sails (m/s) and how long it lies at each end (s). */
export const TRADER = { speed: 3.2, stay: 150 };
/** Where a ship stands off an island before coming in to its pier: out along the pier's line, past the shelf. */
function offing(isl) { const d = isl.reach + SHELF + 40; return [isl.x + isl.dock.c * d, isl.z + isl.dock.s * d]; }
/**
 * The lane between two ports: points [[x, z]…] from one pier head to the other, standing off each island and
 * going round every island in the way, in water a ship floats in. The same both ways (b to a is it reversed).
 */
export function laneOf(a, b) {
  if (a > b) return laneOf(b, a).slice().reverse();
  const all = islands(), ia = all[a], ib = all[b], ha = pierHead(ia), hb = pierHead(ib);
  let mid = [offing(ia), offing(ib)];
  // Only the islands round the lane matter: the lane is made of straight runs that go round whatever they cut.
  const span = Math.hypot(ha.x - hb.x, ha.z - hb.z), cand = islandsNear((ha.x + hb.x) / 2, (ha.z + hb.z) / 2, span * 0.8 + 2500);
  const keep = (isl) => isl.reach + SHELF + 24;
  for (let pass = 0; pass < 40; pass++) {
    let hit = null;
    for (let i = 0; i + 1 < mid.length && !hit; i++) {
      const [px, pz] = mid[i], [qx, qz] = mid[i + 1], vx = qx - px, vz = qz - pz, l2 = vx * vx + vz * vz || 1;
      let worst = 0;
      for (const isl of cand) {
        const t = clamp(((isl.x - px) * vx + (isl.z - pz) * vz) / l2, 0, 1), nx = px + vx * t, nz = pz + vz * t;
        const dist = Math.hypot(nx - isl.x, nz - isl.z), R = keep(isl);
        // The ends of the lane stand just outside their own island's ring: only a real cut through counts.
        if (dist >= R - 1 || t <= 0.001 || t >= 0.999) continue;
        if (R - dist > worst) {
          worst = R - dist;
          let ox = nx - isl.x, oz = nz - isl.z, ol = Math.hypot(ox, oz);
          if (ol < 1e-3) { ox = -vz; oz = vx; ol = Math.hypot(ox, oz); }
          hit = { at: i + 1, p: [isl.x + ox / ol * R * 1.12, isl.z + oz / ol * R * 1.12] };
        }
      }
    }
    if (!hit) break;
    mid.splice(hit.at, 0, hit.p);
  }
  return [[ha.x, ha.z], ...mid, [hb.x, hb.z]].map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
}
/** The trading ships a sea's open routes put on the water: [{ id, a, b, lane, length, offset }], one a route, two on a busy one. */
export function tradersOf(state) {
  const out = [];
  for (const rt of routesOf(state)) {
    if (!rt.open) continue;
    const lane = laneOf(rt.a, rt.b);
    let length = 0;
    for (let i = 0; i + 1 < lane.length; i++) length += Math.hypot(lane[i + 1][0] - lane[i][0], lane[i + 1][1] - lane[i][1]);
    const ships = rt.n >= ROUTE_AT * 4 ? 2 : 1;
    for (let k = 0; k < ships; k++) out.push({ id: `${rt.a}-${rt.b}.${k}`, a: rt.a, b: rt.b, lane, length, offset: (hash(`${state.seed}:${rt.a}-${rt.b}`) % 1000) / 1000 + k / ships });
  }
  return out;
}
/**
 * Where a trading ship is at the clock `t`: { x, z, h, at } with `h` its heading (as the boat's: the bow points
 * along [-sin h, -cos h]) and `at` the port it lies at, or null under way. It sails the lane there and back,
 * lying a while at each end: a pure function of the clock, so both see it in the same place.
 */
export function traderAt(trader, t) {
  const { lane, length } = trader, leg = length / TRADER.speed, round = 2 * (leg + TRADER.stay);
  let u = ((t / round + trader.offset) % 1 + 1) % 1 * round, back = false;
  if (u >= leg + TRADER.stay) { u -= leg + TRADER.stay; back = true; }
  const pts = back ? lane.slice().reverse() : lane, end = back ? trader.a : trader.b;
  const heading = (i) => Math.atan2(-(pts[i + 1][0] - pts[i][0]), -(pts[i + 1][1] - pts[i][1]));
  if (u >= leg) { const p = pts[pts.length - 1]; return { x: p[0], z: p[1], h: heading(pts.length - 2), at: end }; }
  let along = u * TRADER.speed;
  for (let i = 0; i + 1 < pts.length; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    if (along <= l || i + 2 === pts.length) { const k = l ? clamp(along / l, 0, 1) : 0; return { x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, z: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k, h: heading(i), at: null }; }
    along -= l;
  }
  return { x: pts[0][0], z: pts[0][1], h: 0, at: null };
}

/** The island a point is on, if any: for founding a post. */
export function islandAt(x, z) { const n = nearestIsland(x, z); return n.island && n.inland >= 0 ? n.island.id : null; }
