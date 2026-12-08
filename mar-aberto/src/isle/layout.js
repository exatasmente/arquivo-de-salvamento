// Where each island's things stand. What can be gathered (trees, palms, bushes, fruit bushes, boulders, clay, sand,
// shells, ore) is the sea's own list (world/nodes.js: `nodesOf`), drawn as it is; this file lays only the decoration
// round those nodes: the shore rocks, the grass and the flowers, and on the home island the paths with their stepping
// stones and the lighthouse on the north-east hill (the home fire is a station, drawn by stations.js). Pure arithmetic over island.js (no three), from the sea's seed and the island's id, so the same sea lays
// the same islands on every device; the seed is shown by the world as `world.seed`.
//
// The layouts are generators: each yields between pieces of work, so the world can spread an island's building over
// frames (islands.js). `run(gen)` runs one to the end at once.
import { shoreOf, groundY, terrainY, riverAt, onPier, reservedNear, columnOf, buildable, SPAWN, HOME_YARD, forward, islands, rng } from '../world/island.js';
import { LAUNCH } from '../world/rules.js';
import { nodesOf } from '../world/nodes.js';

const HOME_ID = 0;

/**
 * The water's edges an island has besides its shore: reeds along a river's banks, dune grass along a restinga's
 * crest. Each [x, y, z, size, turn].
 */
export function* edgesOf(isl, quality = 'alta') {
  const R = rng(isl.id * 977 + 13), reeds = [], dunes = [], every = quality === 'celular' ? 1.6 : 0.9;
  if (isl.river) {
    const p = isl.river.pts;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az, at] = p[i], [bx, bz, bt] = p[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / every);
      for (let k = 0; k < n; k++) {
        const u = k / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u, t = at + (bt - at) * u, { half } = riverAt(t);
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        for (const sd of [-1, 1]) {
          const d = half + 0.3 + R() * 2.2, rx = x + nx * sd * d, rz = z + nz * sd * d, y = terrainY(rx, rz);
          if (y > -0.75 && y < 0.7) reeds.push([rx, y, rz, 0.8 + R() * 0.7, R() * 3]);
        }
      }
      if (i % 4 === 3) yield 'edges:river';
    }
  }
  for (const sp of isl.spits) {
    const n = Math.round(((sp.a1 - sp.a0) * (shoreOf(isl, sp.a0) + sp.off)) / (every * 0.8));
    for (let k = 0; k < n; k++) {
      const t = R(), a = sp.a0 + (sp.a1 - sp.a0) * t, off = sp.off * Math.min(1, t / 0.3) + (R() - 0.5) * sp.half * 1.1;
      const r = shoreOf(isl, a) + off, x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r, y = terrainY(x, z);
      if (y > -0.2) dunes.push([x, y, z, 0.9 + R() * 0.8, R() * 3]);
    }
    yield 'edges:spit';
  }
  return { reeds, dunes };
}

/** Runs a layout generator to the end and gives what it returns. */
export function run(gen) { for (;;) { const r = gen.next(); if (r.done) return r.value; } }

/** How far inland (x, z) is on island `isl`: negative in the water. */
export const inlandOf = (isl, x, z) => shoreOf(isl, Math.atan2(z - isl.z, x - isl.x)) - Math.hypot(x - isl.x, z - isl.z);

/** The lighthouse of the home island: on the north-east hill's top. */
export const lighthouseOf = (isl) => { const h = isl.hills[0]; return { at: [h.x, h.z], r: 2.7 }; };
/** The fire ring where the two arrive, north of where they stand. */
export const FIRE = { at: [0, 6.5], r: 0.75, seats: 2.3 };

const catmull = (pts, step) => {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(1, Math.round(len / step));
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
};

/** A grid of points for spacing checks (no O(n²) scan). */
function spacer(cell) {
  const g = new Map();
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  return {
    near(x, z, d) {
      const i0 = Math.floor((x - d) / cell), i1 = Math.floor((x + d) / cell), j0 = Math.floor((z - d) / cell), j1 = Math.floor((z + d) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const l = g.get(key(i, j)); if (!l) continue;
        for (const [px, pz] of l) if ((px - x) ** 2 + (pz - z) ** 2 < d * d) return true;
      }
      return false;
    },
    add(x, z) { const k = key(Math.floor(x / cell), Math.floor(z / cell)); if (!g.has(k)) g.set(k, []); g.get(k).push([x, z]); },
  };
}

/** The island's nodes, and a quick test of how near (x, z) is to one (of the flat kinds only, or any). */
function nodeSpace(islId) {
  const nodes = nodesOf(islId), sp = spacer(4), flat = spacer(4);
  for (const n of nodes) { sp.add(n.x, n.z); if (n.kind === 'clay' || n.kind === 'sand' || n.kind === 'shell') flat.add(n.x, n.z); }
  return { nodes, near: (x, z, d) => sp.near(x, z, d), nearFlat: (x, z, d) => flat.near(x, z, d) };
}

/**
 * What each kind grows: how dense, which trees (kind, share, size), the leaf colours (names in looks.js or
 * [golden, day] pairs), the tufts and flowers.
 */
export const RECIPES = {
  prado: { spacing: 3.6, cover: 0.32, trees: [['round', 0.45, 0.8, 0.5], ['cone', 0.33, 0.8, 0.45], ['double', 0.17, 0.85, 0.4], ['big', 0.05, 1.6, 0.5]], tufts: 0.26, flowers: 1, rocks: 0.5, coast: 1 },
  mata: { spacing: 2.7, cover: 0.85, trees: [['tall', 0.55, 1.0, 0.5], ['cone', 0.25, 1.15, 0.5], ['round', 0.2, 0.75, 0.35]], tufts: 0.32, flowers: 0.15, rocks: 0.35, coast: 0.9 },
  rocha: { spacing: 7, cover: 0.12, trees: [['bent', 1, 0.75, 0.4]], tufts: 0.09, flowers: 0, rocks: 3.2, coast: 2.4 },
  areia: { spacing: 4.4, cover: 0.3, trees: [['palm', 1, 0.85, 0.35]], tufts: 0.2, flowers: 0, rocks: 0.15, coast: 0.25 },
  serra: { spacing: 3.3, cover: 0.55, trees: [['pine', 0.8, 0.9, 0.55], ['round', 0.2, 0.8, 0.4]], tufts: 0.24, flowers: 0.35, rocks: 0.8, coast: 1 },
};

/**
 * True inside the home yard's ground: the yard with its winch, sheer legs and shed, its slip down the beach and on
 * into the water to where a ship is launched (rules.js launchOf), and the strip of beach between it and the pier.
 * Nothing of the island's (a rock, a tuft, a flower, a stepping stone) is drawn there.
 */
export function inHomeYard(x, z, pad = 0) {
  const Y = HOME_YARD, f = forward(Y.yaw), rx = -f[2], rz = f[0];
  const dx = x - Y.x, dz = z - Y.z, along = dx * f[0] + dz * f[2], across = dx * rx + dz * rz;
  if (along > -6 - pad && along < LAUNCH + 5 + pad && Math.abs(across) < 4.8 + pad) return true;
  // the shed and the sawhorse on the yard's port side (the station's -x)
  if (along > -6 - pad && along < 4 + pad && across > -(7.5 + pad) && across < 0) return true;
  // the beach between the yard and the home pier's root
  const P = islands()[0]?.dock;
  if (!P) return false;
  const px = P.x + P.c * P.d0, pz = P.z + P.s * P.d0, sx = px - Y.x, sz = pz - Y.z, l2 = sx * sx + sz * sz, t = Math.max(0, Math.min(1, (dx * sx + dz * sz) / l2));
  return Math.hypot(dx - sx * t, dz - sz * t) < 5 + pad;
}

/** The layout of any island of the sea (the home island has its own, below). */
export function* layoutIsland(isl, quality = 'alta') {
  if (isl.id === HOME_ID) return yield* layoutHome(isl, quality);
  const phone = quality === 'celular';
  const rec = RECIPES[isl.kind] ?? RECIPES.prado;
  const R = rng((isl.id * 7919) ^ 0x2f6b);
  const inl = (x, z) => inlandOf(isl, x, z);
  const p = isl.dock;
  const offPier = (x, z, pad) => {
    const dx = x - p.x, dz = z - p.z, along = dx * p.c + dz * p.s, across = -dx * p.s + dz * p.c;
    if (along > p.d0 - 6 - pad && along < p.d1 + 2 && Math.abs(across) < p.half + 2.5 + pad) return false;
    // a clearing where one comes ashore, a little bigger than the landing the rules keep free
    if (Math.hypot(along - (p.d0 - 6), across) < 9 + pad) return false;
    return !reservedNear(x, z);
  };
  const reach = isl.reach, area = Math.PI * isl.r * isl.r;
  const N = nodeSpace(isl.id);
  // the wind the island's lone trees grew bent by: its own prevailing quarter
  const bend = R() * Math.PI * 2;
  yield 'layout:2';
  // rocks: a ring along the shore, half in the water; on rocha, crags all round and heaps inland
  const rocks = [];
  const rock = (x, z, s, sink, tall = 0.72) => { const y = groundY(x, z); rocks.push({ x, z, y: (y ?? -0.8) - s * sink, s, h: tall, rx: R() * 3, ry: R() * 3, rz: R() * 3 }); };
  const ringN = Math.round((2 * Math.PI * isl.r / 3.6) * rec.coast * (phone ? 0.6 : 1));
  for (let k = 0; k < ringN; k++) {
    const a = R() * Math.PI * 2, d = shoreOf(isl, a) - 1.4 + R() * 1.7;
    const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
    if (!offPier(x, z, 0) || N.near(x, z, 1.6)) continue;
    const crag = isl.kind === 'rocha' && R() < 0.45;
    const s = crag ? 1.4 + R() * 2.2 : 0.5 + R() * R() * 1.6;
    rock(x, z, s, crag ? 0.2 : 0.3, crag ? 1.2 + R() * 0.8 : 0.72);
    if (R() < 0.35) rock(x - Math.cos(a) * 0.9, z - Math.sin(a) * 0.9, s * 0.55, 0.3);
  }
  yield 'layout:3';
  // grass and flowers
  const tufts = [], flowers = [];
  const nt = Math.round(area * rec.tufts * (phone ? 0.33 : 1));
  for (let k = 0; k < nt; k++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * reach;
    const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
    if (inl(x, z) < 0.6 || onPier(x, z) || N.nearFlat(x, z, 1.3)) continue;
    const y = groundY(x, z); if (y === null) continue;
    tufts.push({ x, z, y, s: (isl.kind === 'areia' ? 1.3 : isl.kind === 'mata' ? 1.2 : 0.8) + R() * 0.8, r: R() * 3 });
    if (k % 1000 === 999) yield 'layout:4';
  }
  const drifts = Math.round(area / 1400 * rec.flowers * (phone ? 0.6 : 1));
  for (let i = 0; i < drifts; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * (isl.r - 6);
    const cx = isl.x + Math.cos(a) * d, cz = isl.z + Math.sin(a) * d, colour = ['A', 'C', 'W'][i % 3];
    for (let k = 0, n = phone ? 10 : 18; k < n; k++) {
      const x = cx + (R() - 0.5) * 6, z = cz + (R() - 0.5) * 6;
      if (inl(x, z) < 1.5 || !offPier(x, z, -1) || N.near(x, z, 1.0)) continue;
      flowers.push({ x, z, y: groundY(x, z), s: 0.8 + R() * 0.5, leaf: colour });
    }
  }
  return { nodes: N.nodes, rocks, stones: [], tufts, flowers, kind: isl.kind, bend };
}

/** The home island: the island of the videos, its paths with their stepping stones round its nodes, the lighthouse. */
export function* layoutHome(isl, quality = 'alta') {
  const R = rng(1717);
  const phone = quality === 'celular';
  const shoreAt = (a) => shoreOf(isl, a), RADIUS = isl.r, HILLS = isl.hills, LH = lighthouseOf(isl);
  const inland = (x, z) => inlandOf(isl, x, z);
  const P = isl.dock;
  const PIER = { x: P.x, z0: P.z + P.d0, z1: P.z + P.d1, half: P.half };
  const PATHS = [
    [[0, 9.4], [0.6, 14], [-2.5, 30], [1.5, 46], [0, PIER.z0 - 1], [0, PIER.z0 + 0.5]],
    [[3.2, 5.2], [12, 0], [22, -10], [30, -24], [LH.at[0] - 3.2, LH.at[1] + 2.4]],
    [[-3.2, 5.4], [-14, 6.5], [-26, 6], [HILLS[1].x + 2, HILLS[1].z]],
    [[1.2, 30], [18, 34], [34, 26], [46, 12], [50, -6], [42, -20], [LH.at[0] + 3, LH.at[1] + 3]],
  ].map((p) => catmull(p, 1));
  const distToPaths = (x, z) => {
    let d = Infinity;
    for (const p of PATHS) for (const [px, pz] of p) { const e = (px - x) ** 2 + (pz - z) ** 2; if (e < d) d = e; }
    return Math.sqrt(d);
  };
  const offPlaces = (x, z, pad) => {
    if (Math.hypot(x - FIRE.at[0], z - FIRE.at[1]) < FIRE.seats + 2.5 + pad) return false;
    if (Math.hypot(x - LH.at[0], z - LH.at[1]) < LH.r + 3 + pad) return false;
    if (Math.abs(x - PIER.x) < PIER.half + 2 + pad && z > PIER.z0 - 6) return false;
    for (const s of Object.values(SPAWN)) if (Math.hypot(x - s.pos[0], z - s.pos[2]) < 4 + pad) return false;
    return !inHomeYard(x, z, pad);
  };
  const N = nodeSpace(isl.id);
  const rocks = [];
  const rock = (x, z, s, sink = 0.35) => { const y = groundY(x, z); rocks.push({ x, z, y: (y ?? -0.8) - s * sink, s, h: 0.72, rx: R() * 3, ry: R() * 3, rz: R() * 3 }); };
  for (let i = 0, n = phone ? 70 : 120; i < n; i++) {
    const a = R() * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.07) continue;
    const d = shoreAt(a) - 1.4 + R() * 1.7;
    const s = 0.5 + R() * R() * 1.6;
    if (N.near(Math.cos(a) * d, Math.sin(a) * d, 1.6) || inHomeYard(Math.cos(a) * d, Math.sin(a) * d, 1 + s)) continue;
    rock(Math.cos(a) * d, Math.sin(a) * d, s, 0.3);
    if (R() < 0.35) rock(Math.cos(a + 0.03) * (d - 0.9), Math.sin(a + 0.03) * (d - 0.9), s * 0.55, 0.3);
  }
  yield 'layout:rocks';
  const stones = [];
  for (const p of PATHS) p.forEach(([x, z], i) => {
    const next = p[Math.min(p.length - 1, i + 1)], prev = p[Math.max(0, i - 1)];
    const dx = next[0] - prev[0], dz = next[1] - prev[1], l = Math.hypot(dx, dz) || 1;
    const off = (i % 2 ? 1 : -1) * 0.32;
    const sx = x - (dz / l) * off, sz = z + (dx / l) * off;
    const y = groundY(sx, sz);
    // the stones step round the nodes on the way (a tree on the path is passed, not cut)
    if (y === null || onPier(sx, sz) || inHomeYard(sx, sz) || Math.hypot(sx - FIRE.at[0], sz - FIRE.at[1]) < FIRE.seats + 0.9 || N.near(sx, sz, 0.9)) return;
    stones.push({ x: sx, z: sz, y, s: 0.85 + R() * 0.3, r: R() * 3 });
  });
  yield 'layout:6';
  const tufts = [], flowers = [];
  const nt = phone ? 1400 : 4200;
  for (let i = 0; i < nt; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * (RADIUS * 1.15);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (inland(x, z) < 0.6 || onPier(x, z)) continue;
    if (Math.hypot(x - FIRE.at[0], z - FIRE.at[1]) < FIRE.r + 0.4 || N.nearFlat(x, z, 1.3) || inHomeYard(x, z)) continue;
    tufts.push({ x, z, y: groundY(x, z), s: 0.7 + R() * 0.8, r: R() * 3 });
    if (i % 1000 === 999) yield 'layout:home-tufts';
  }
  const drifts = phone ? 26 : 44;
  for (let i = 0; i < drifts; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * (RADIUS - 6);
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d, colour = ['A', 'C', 'W'][i % 3];
    for (let k = 0, n = phone ? 10 : 18; k < n; k++) {
      const x = cx + (R() - 0.5) * 6, z = cz + (R() - 0.5) * 6;
      if (inland(x, z) < 1.5 || !offPlaces(x, z, -1) || distToPaths(x, z) < 0.8 || N.near(x, z, 1.0)) continue;
      flowers.push({ x, z, y: groundY(x, z), s: 0.8 + R() * 0.5, leaf: colour });
    }
  }
  return { nodes: N.nodes, rocks, stones, tufts, flowers, kind: 'prado', paths: PATHS, bend: 0 };
}

/** How much of the home island's buildable ground the trees take (their trunks' columns); slow, for a tool. */
export function treeShare(L) {
  const cols = new Set();
  for (const t of L.nodes.filter((n) => n.kind === 'tree')) { const [gx, gz] = columnOf(t.x, t.z); if (buildable(gx, gz)) cols.add(`${gx},${gz}`); }
  let nb = 0;
  for (let gx = -45; gx <= 45; gx++) for (let gz = -45; gz <= 45; gz++) if (buildable(gx, gz)) nb++;
  return +(cols.size / nb).toFixed(3);
}
