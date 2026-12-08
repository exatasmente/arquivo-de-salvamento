// The shape of one island and the ground round it, and the blocks a whole world of islands is looked up by. Pure
// arithmetic with no sea in use: island.js keeps the sea that is being played and answers for it, globe.js makes
// the lands beyond the home waters on these same functions. Metres; +x east, +z south; the mean sea is y = 0.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;

/** A small seeded generator (mulberry32): the same seed gives the same numbers on every device. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- the world goes round ------------------------------------------------------------------------------------

/** The world: x runs -w/2 … w/2 and wraps (east of the eastern edge is the western edge); z ends in ice. */
export const WORLD = { w: 40960, h: 20480 };
/** The side of a block: the world is 40 × 20 of them, and what is near is looked up by block. */
export const BLOCK = 1024;
export const BLOCKS_X = WORLD.w / BLOCK, BLOCKS_Z = WORLD.h / BLOCK;
/** No water to sail north of -ICE nor south of ICE; the sea bottom rises towards it from ICE_FROM. */
export const ICE = 9900, ICE_FROM = 9300;
const HALF = WORLD.w / 2;

/** x brought into -w/2 … w/2: the same place on the round world. */
export const wrapX = (x) => (x >= -HALF && x < HALF ? x : ((x + HALF) % WORLD.w + WORLD.w) % WORLD.w - HALF);
/** The difference of two x's the shorter way round. */
export const wrapDx = (dx) => (dx > HALF || dx < -HALF ? dx - WORLD.w * Math.round(dx / WORLD.w) : dx);
/** The block (cx 0…39 from the west, cz 0…19 from the north) a point is in. */
export function blockOf(x, z) {
  return [Math.floor((wrapX(x) + HALF) / BLOCK), clamp(Math.floor((z + WORLD.h / 2) / BLOCK), 0, BLOCKS_Z - 1)];
}

// ---- the islands -----------------------------------------------------------------------------------------------

/** The kinds of island: what grows and what the ground looks like (the world gives each its palette and trees). */
export const KINDS = ['prado', 'mata', 'rocha', 'areia', 'serra'];
/** The still water's level: everything about depth is measured from it. */
export const SEA_LEVEL = -0.5;
/** How deep the open sea is, and how far out from a shore the shelf runs before it drops to that. */
export const DEEP = 30, SHELF = 60;
/**
 * How fast the bottom falls away from each kind of shore (metres down for each metre out): a sand island shelves
 * for a long way, a rock island drops off at once. A bay and the water off a harbour's pier are steep too.
 */
const FALL = { areia: 0.045, prado: 0.07, mata: 0.085, serra: 0.13, rocha: 0.34 };
const STEEP = 0.42;
/** The height of an island's flat middle. */
export const PLATEAU = 2.4;

export const wrap = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
/** How much of a bay there is in the direction `a`: 0 outside it, 1 at its middle. */
const inBay = (isl, a) => { let k = 0; for (const b of isl.bays) { const d = wrap(a - b.a) / b.w; k = Math.max(k, Math.exp(-d * d)); } return k; };

/**
 * How far an island's shore is from its middle, in the direction of angle `a` (radians, from +x towards +z): the
 * edge of its dry land. A bay bites into it.
 */
export function shoreOf(isl, a) {
  let k = 1;
  for (const [amp, n, ph] of isl.lobes) k += amp * Math.sin(n * a + ph);
  for (const b of isl.bays) { const d = wrap(a - b.a) / b.w; k -= b.bite * Math.exp(-d * d); }
  return isl.r * k;
}
export const reachOf = (isl) => { let k = 1; for (const [amp] of isl.lobes) k += Math.abs(amp); return isl.r * k; };

export function makePier(isl) {
  const a = isl.pier, s = shoreOf(isl, a), c = Math.cos(a), sn = Math.sin(a);
  // A deck from four metres inland out eighteen metres over the water, along the direction `a`.
  return { island: isl.id, a, x: isl.x, z: isl.z, c, s: sn, d0: s - 4, d1: s + 18, half: 1.6, y: 1.0 };
}

/** The box a river's points lie in, a little wide. */
export function riverBox(pts) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  return [x0 - 16, z0 - 16, x1 + 16, z1 + 16];
}
/** A river: a winding line of points from a spring inland to past the shore, each with how far along it is (0..1). */
export function makeRiver(isl, r, n = 22) {
  const a0 = r() * TAU, ph = r() * TAU, pts = [], start = isl.r * 0.14;
  const end = shoreOf(isl, a0) + 26;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = a0 + 0.5 * Math.sin(t * 4.4 + ph) * (1 - 0.75 * t), d = start + t * (end - start);
    pts.push([isl.x + Math.cos(a) * d, isl.z + Math.sin(a) * d, t]);
  }
  return { a: a0, pts, box: riverBox(pts) };
}
/** Half the river's width and its depth at how far along it is: a brook at the spring, wide at the mouth, with a bar across it. */
export const riverAt = (t) => ({ half: 2.6 + 5.4 * t, deep: (0.45 + 1.1 * t) * (1 - 0.6 * smooth(0.8, 0.88, t) * smooth(0.98, 0.9, t)) });

/** What an island is given once its shape is known: how far it reaches, how far its ground matters, its pier. */
export function finishIsland(isl) {
  isl.reach = reachOf(isl); isl.far = isl.reach + SHELF + 76; isl.dock = makePier(isl);
  if (isl.river && !isl.river.box) isl.river.box = riverBox(isl.river.pts);
  return isl;
}

/** The dry land of an island at a point `inland` metres in from its shore. */
function landY(isl, x, z, inland) {
  // A small island never reaches a wide one's plateau: its rise is as long as it has room for.
  const band = Math.min(10, isl.r * 0.35);
  let y = 0.25 + (isl.plateau - 0.25) * smooth(0, band, inland);
  y += isl.roll * Math.sin(x * 0.09 + 1.3) * Math.cos(z * 0.07 - 0.4) * smooth(band * 0.8, band * 2.2, inland);
  for (const h of isl.hills) y += h.h * smooth(h.r, h.r * 0.15, Math.hypot(x - h.x, z - h.z)) * smooth(0, band * 0.9, inland);
  return y;
}

/** How fast the bottom falls off an island's shore in the direction `a`. */
function fallAt(isl, a) {
  let k = FALL[isl.kind];
  k += (STEEP - k) * inBay(isl, a);
  // The water off a harbour's pier is deep enough for the boat to lie alongside.
  const d = wrap(a - isl.pier) / 0.22, near = Math.exp(-d * d);
  if (isl.harbour) k += (STEEP - k) * near;
  // Any other pier is a jetty for a dinghy: the bottom off it falls just enough for one to float at its end.
  else if (k < 0.13) k += (0.13 - k) * near;
  return k;
}

/** The river's bed and banks cut into a height `y` at (x, z), or `y` where the river does not reach. */
function carve(river, x, z, y) {
  const [x0, z0, x1, z1] = river.box;
  if (x < x0 || x > x1 || z < z0 || z > z1) return y;
  let best = Infinity, at = 0;
  const p = river.pts;
  for (let i = 0; i < p.length - 1; i++) {
    const ax = p[i][0], az = p[i][1], bx = p[i + 1][0] - ax, bz = p[i + 1][1] - az;
    const u = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
    const d = Math.hypot(x - ax - bx * u, z - az - bz * u);
    if (d < best) { best = d; at = p[i][2] + (p[i + 1][2] - p[i][2]) * u; }
  }
  const { half, deep } = riverAt(at), bank = 5;
  if (best >= half + bank) return y;
  // The bed, a shallow bowl; then a bank that climbs back to the land.
  const bed = SEA_LEVEL - deep * (1 - (Math.min(best, half) / half) ** 2);
  if (best <= half) return Math.min(y, bed);
  return Math.min(y, SEA_LEVEL + (y - SEA_LEVEL) * smooth(half, half + bank, best));
}

/** The height of an island's ground or of the sea bottom round it at (x, z); null far from it. */
export function terrainOf(isl, x, z) {
  const dx = x - isl.x, dz = z - isl.z, d = Math.hypot(dx, dz);
  if (d > isl.far) return null;
  const a = Math.atan2(dz, dx), shore = shoreOf(isl, a), inland = shore - d;
  let y;
  if (inland > 0) y = landY(isl, x, z, inland);
  else {
    // The beach goes on under the water: down the shelf, then off its edge into the deep.
    const out = -inland, k = fallAt(isl, a);
    y = 0.25 - k * Math.min(out, SHELF) - Math.max(0, out - SHELF) * 0.45;
    for (const sp of isl.spits) {
      const t = (wrap(a - sp.a0) + TAU) % TAU / ((sp.a1 - sp.a0) || 1);
      if (t < 0 || t > 1) continue;
      // The bar leaves the shore at one end and runs out to its distance; it tapers to nothing at the far end.
      const off = sp.off * smooth(0, 0.3, t), top = 0.75 * smooth(1, 0.82, t) * smooth(0, 0.06, t);
      const across = (out - off) / sp.half;
      if (Math.abs(across) < 1.6) y = Math.max(y, top - 0.55 * across * across);
    }
    if (y < -DEEP) y = -DEEP;
  }
  return isl.river ? carve(isl.river, x, z, y) : y;
}

// ---- the blocks ------------------------------------------------------------------------------------------------

const NONE = Object.freeze([]);
/**
 * An index of a list of islands (`isl.id` its position in it) by block: each block holds the islands whose ground
 * reaches it (their `far`), so a question about a point looks at the block it is in and no other.
 */
export function makeIndex(list) {
  const cells = new Array(BLOCKS_X * BLOCKS_Z).fill(null);
  for (const isl of list) {
    const x0 = Math.floor((isl.x - isl.far + HALF) / BLOCK), x1 = Math.floor((isl.x + isl.far + HALF) / BLOCK);
    const z0 = clamp(Math.floor((isl.z - isl.far + WORLD.h / 2) / BLOCK), 0, BLOCKS_Z - 1), z1 = clamp(Math.floor((isl.z + isl.far + WORLD.h / 2) / BLOCK), 0, BLOCKS_Z - 1);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = cz * BLOCKS_X + ((cx % BLOCKS_X) + BLOCKS_X) % BLOCKS_X;
      (cells[k] ??= []).push(isl);
    }
  }
  let top = 0;
  for (const isl of list) top = Math.max(top, isl.id);
  return { cells, list, seen: new Int32Array(top + 1), stamp: 0 };
}
/** The islands of the block (x, z) is in (x already brought round). */
const listAt = (ix, x, z) => ix.cells[clamp(Math.floor((z + WORLD.h / 2) / BLOCK), 0, BLOCKS_Z - 1) * BLOCKS_X + Math.floor((x + HALF) / BLOCK)] ?? NONE;
export { listAt as blockList };

/** The height of the ground at (x, z) of an indexed set of islands, dry or under water; the bottom of the open sea (-DEEP) where nothing is. */
export function terrainIn(ix, x, z) {
  if (x < -HALF || x >= HALF) x = wrapX(x);
  let cz = Math.floor((z + 10240) / BLOCK);
  cz = cz < 0 ? 0 : cz > 19 ? 19 : cz;
  const list = ix.cells[cz * BLOCKS_X + Math.floor((x + HALF) / BLOCK)];
  let y = -DEEP;
  if (list !== null) {
    for (let i = 0; i < list.length; i++) {
      const isl = list[i], far = isl.far;
      if (x - isl.x > far || isl.x - x > far || z - isl.z > far || isl.z - z > far) continue;
      const t = terrainOf(isl, x, z);
      if (t !== null && t > y) y = t;
    }
  }
  // Towards the poles the bottom rises to the ice.
  if (z > ICE_FROM || z < -ICE_FROM) y = Math.max(y, -DEEP + (DEEP - 1) * smooth(ICE_FROM, ICE + 100, z < 0 ? -z : z));
  return y;
}

/** The islands whose shore is within `radius` metres of (x, z), the shorter way round. */
export function near(ix, x, z, radius) {
  x = wrapX(x);
  const out = [], stamp = ++ix.stamp, seen = ix.seen;
  const bx0 = Math.floor((x - radius + HALF) / BLOCK), bx1 = Math.floor((x + radius + HALF) / BLOCK);
  const bz0 = clamp(Math.floor((z - radius + WORLD.h / 2) / BLOCK), 0, BLOCKS_Z - 1), bz1 = clamp(Math.floor((z + radius + WORLD.h / 2) / BLOCK), 0, BLOCKS_Z - 1);
  const n = Math.min(bx1 - bx0 + 1, BLOCKS_X);
  for (let i = 0; i < n; i++) {
    const cx = (((bx0 + i) % BLOCKS_X) + BLOCKS_X) % BLOCKS_X;
    for (let cz = bz0; cz <= bz1; cz++) {
      const list = ix.cells[cz * BLOCKS_X + cx];
      if (!list) continue;
      for (const isl of list) {
        if (seen[isl.id] === stamp) continue;
        seen[isl.id] = stamp;
        if (Math.hypot(wrapDx(x - isl.x), z - isl.z) <= isl.reach + radius) out.push(isl);
      }
    }
  }
  return out;
}

/**
 * The island whose shore is nearest (x, z), and how far inland the point is (negative out at sea): looked for in
 * a widening ring of blocks, with every island that cannot beat the best so far passed over.
 */
export function nearestIn(ix, x, z) {
  x = wrapX(x);
  let best = null, inland = -Infinity;
  const stamp = ++ix.stamp, seen = ix.seen;
  for (let R = 700; ; R *= 2.2) {
    const bx0 = Math.floor((x - R + HALF) / BLOCK), bx1 = Math.floor((x + R + HALF) / BLOCK);
    const bz0 = clamp(Math.floor((z - R + WORLD.h / 2) / BLOCK), 0, BLOCKS_Z - 1), bz1 = clamp(Math.floor((z + R + WORLD.h / 2) / BLOCK), 0, BLOCKS_Z - 1);
    const n = Math.min(bx1 - bx0 + 1, BLOCKS_X);
    for (let i = 0; i < n; i++) {
      const cx = (((bx0 + i) % BLOCKS_X) + BLOCKS_X) % BLOCKS_X;
      for (let cz = bz0; cz <= bz1; cz++) {
        const list = ix.cells[cz * BLOCKS_X + cx];
        if (!list) continue;
        for (const isl of list) {
          if (seen[isl.id] === stamp) continue;
          seen[isl.id] = stamp;
          const dx = wrapDx(x - isl.x), dz = z - isl.z, d = Math.hypot(dx, dz);
          if (isl.reach - d <= inland) continue;
          const v = shoreOf(isl, Math.atan2(dz, dx)) - d;
          if (v > inland) { inland = v; best = isl; }
        }
      }
    }
    // Whatever was not looked at is further than R beyond its own reach: it cannot beat -R.
    if (inland >= -R || R > WORLD.w) break;
  }
  return { island: best, inland };
}

/** Where (x, z) is on a pier of an indexed set of islands: that pier, or null. */
export function pierIn(ix, x, z) {
  x = wrapX(x);
  for (const isl of listAt(ix, x, z)) {
    const p = isl.dock, dx = x - p.x, dz = z - p.z;
    if (Math.abs(dx) > isl.reach + 24 || Math.abs(dz) > isl.reach + 24) continue;
    const along = dx * p.c + dz * p.s, across = -dx * p.s + dz * p.c;
    if (along >= p.d0 && along <= p.d1 && Math.abs(across) <= p.half) return p;
  }
  return null;
}

// ---- where a ship lies -----------------------------------------------------------------------------------------

/** Where a ship ties up at an island: beside the end of its pier, lying along it. { x, z, h } with h the ship's heading. */
export function mooringIn(isl) {
  const p = isl.dock, d = p.d1 - 6, off = p.half + 2.6;
  return { x: p.x + p.c * d - p.s * off, z: p.z + p.s * d + p.c * off, h: Math.atan2(-p.c, -p.s) };
}
/** Water a keel needs under it besides its draft (the same as sail.js's). */
const UNDER = 0.25;
/** True where a ship drawing `draft` floats: inside the ice, clear of a pier's piles, in water deep enough. */
export const floatsIn = (ix, x, z, draft) => Math.abs(z) <= ICE && SEA_LEVEL - terrainIn(ix, x, z) >= draft + UNDER && !pierIn(ix, x, z);
/**
 * Whether a ship drawing `draft` can sail out from (x, z) into open water: some straight run of `dist` metres from
 * it, in any of sixteen directions, over water it floats in all the way.
 */
export function opensOutIn(ix, x, z, draft, dist = 500) {
  for (let k = 0; k < 16; k++) {
    const a = k * TAU / 16, c = Math.cos(a), s = Math.sin(a);
    let ok = true;
    for (let d = 20; d <= dist && ok; d += 20) ok = floatsIn(ix, x + c * d, z + s * d, draft);
    if (ok) return true;
  }
  return false;
}
/**
 * Where a ship drawing `draft` lies at an island: its mooring if the water there takes it and it can sail out; else
 * the nearest place out from the pier that does, lying along the pier like the mooring; null when there is none.
 */
export function anchorageIn(ix, isl, draft = 1.6) {
  const m = mooringIn(isl), p = isl.dock, r1 = (v) => Math.round(v * 10) / 10;
  if (floatsIn(ix, m.x, m.z, draft) && opensOutIn(ix, m.x, m.z, draft)) return { x: m.x, z: m.z, h: m.h };
  for (let out = 6; out <= 240; out += 6) {
    for (const side of [0, 8, -8, 18, -18, 34, -34]) {
      const x = m.x + p.c * out - p.s * side, z = m.z + p.s * out + p.c * side;
      if (floatsIn(ix, x, z, draft) && opensOutIn(ix, x, z, draft)) return { x: r1(x), z: r1(z), h: m.h };
    }
  }
  return null;
}
