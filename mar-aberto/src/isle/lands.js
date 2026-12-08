// The great lands' ground, in tiles. A continent's lands are islands up to 1400 m across whose shores overlap; drawn
// one by one as rings round their middles (ground.js) they would be a million vertices each and two shores where they
// meet. Here the ground of every such land is one surface over a grid of square tiles, each drawn from the height the
// rules give there (the highest of the lands that reach it, as terrainY does), so where two lands overlap there is
// one ground, one shore and one beach, and a river runs across as it is cut. Near the eye a tile is fine (4 m), and
// coarser the further it is (8, 16, 32 m) out to where the camera stops seeing (5 km); a skirt hangs from each tile's edge so a fine tile
// beside a coarse one shows no crack. Tiles are made over frames, nearest first, and dropped when the eye has gone.
//
//   const lands = createLands(kit, scene, { quality });
//   lands.update(eye, msBudget)  // each frame; returns ms spent
//   lands.ensure(x, z)           // the tile under a point, now
import { islandsNear, wrapDx, rng, SEA_LEVEL, WORLD } from '../world/island.js';
import { terrainOf } from '../world/shape.js';
import { GROUNDS } from './ground.js';
import { LEAVES } from './flora.js';

/** True for an island whose ground is drawn by tiles: the lands of a continent and every great island. */
export const tiled = (isl) => isl.continent != null || isl.r > 330;

export const TILE = 256;
const NI = WORLD.w / TILE, NJ = WORLD.h / TILE, X0 = -WORLD.w / 2, Z0 = -WORLD.h / 2;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The levels of detail: out to `d` metres from the eye a tile has `n` cells a side. */
export function lodsOf(phone) {
  return phone
    ? [{ d: 300, n: 32 }, { d: 850, n: 16 }, { d: 2000, n: 8 }, { d: 4000, n: 4 }]
    : [{ d: 400, n: 64 }, { d: 1000, n: 32 }, { d: 2400, n: 16 }, { d: 5000, n: 8 }];
}
/** Which level a tile at distance d has (or -1 beyond the last). */
export function lodAt(lods, d) { for (let i = 0; i < lods.length; i++) if (d < lods[i].d) return i; return -1; }
/** The tile (i, j) a point is in; i wraps round the world. */
export const tileOf = (x, z) => [((Math.floor((x - X0) / TILE) % NI) + NI) % NI, Math.max(0, Math.min(NJ - 1, Math.floor((z - Z0) / TILE)))];

// the groves' unit shapes (a stylised tree: a four-sided trunk under a ball or a cone), as flat triangle lists, made once
let UNIT = null;
function unitShapes(T) {
  if (UNIT) return UNIT;
  const flat = (g) => { const n = g.index ? g.toNonIndexed() : g; const a = Float32Array.from(n.attributes.position.array); g.dispose(); if (n !== g) n.dispose(); return a; };
  UNIT = { ball: flat(new T.IcosahedronGeometry(1, 0)), cone: flat(new T.ConeGeometry(1, 1, 6)), trunk: flat(new T.CylinderGeometry(0.7, 1, 1, 4)) };
  return UNIT;
}
const CANOPY = {
  prado: { leaves: ['B', 'A', 'C'], n: 0.0011, shape: 'ball', h: 4.2 },
  mata: { leaves: ['M1', 'M2', 'M3'], n: 0.0026, shape: 'ball', h: 6.5 },
  rocha: { leaves: ['R1'], n: 0.0002, shape: 'ball', h: 3.2 },
  areia: { leaves: ['P1'], n: 0.0005, shape: 'palm', h: 6 },
  serra: { leaves: ['S1', 'S2'], n: 0.0018, shape: 'cone', h: 6.5 },
};
const TRUNK = ['#6a4a3a', '#8a5a44'];

export function createLands(kit, scene, { quality = 'alta' } = {}) {
  const T = kit.T, phone = quality === 'celular';
  const LODS = lodsOf(phone), FAR = LODS.at(-1).d;
  const group = new T.Group(); group.name = 'lands';
  scene.add(group);
  const mat = kit.dual();
  const groveMat = kit.dual({ flat: true });
  const info = new Map();    // "i,j" -> { cands } (the tiled lands that reach the tile), once per tile
  const tiles = new Map();   // "i,j" -> { i, j, lod, mesh, job }
  let lastEye = null, want = [];

  function infoOf(i, j) {
    const key = `${i},${j}`;
    let f = info.get(key);
    if (!f) {
      const cx = X0 + (i + 0.5) * TILE, cz = Z0 + (j + 0.5) * TILE;
      const cands = islandsNear(cx, cz, TILE * 0.72 + 90).filter(tiled);
      f = { cands, cx, cz };
      info.set(key, f);
    }
    return f;
  }

  /** Builds the mesh of tile (i, j) at level `lod`: a generator yielding between rows. */
  function* build(i, j, lod) {
    const n = LODS[lod].n, step = TILE / n, f = infoOf(i, j), cands = f.cands;
    const ox = X0 + i * TILE, oz = Z0 + j * TILE;
    const N = n + 1, nv = N * N;
    const H = new Float32Array(nv), K = new Int16Array(nv);
    let top = -Infinity;
    for (let b = 0; b < N; b++) {
      for (let a = 0; a < N; a++) {
        const x = ox + a * step, z = oz + b * step;
        let y = -30, k = -1;
        for (let c = 0; c < cands.length; c++) {
          const isl = cands[c], t = terrainOf(isl, isl.x + wrapDx(x - isl.x), z);
          if (t !== null && t > y) { y = t; k = c; }
        }
        H[b * N + a] = y; K[b * N + a] = k; if (y > top) top = y;
      }
      if (b % 4 === 3) yield 'lands:row';
    }
    // a tile all in deep water draws nothing (the sea's own bottom is enough)
    if (top < -9) return null;
    const skirt = step * 0.6 + 1.5;
    const pos = new Float32Array((nv + 4 * n) * 3), ca = new Float32Array((nv + 4 * n) * 3), cb = new Float32Array((nv + 4 * n) * 3);
    const cA = new T.Color(), cB = new T.Color(), tA = new T.Color(), tB = new T.Color();
    const SAND = [new T.Color('#f4dca4'), new T.Color('#f8e4b2')], WET = [new T.Color('#d8c08c'), new T.Color('#e4cc98')];
    const ROCK = [new T.Color('#b0a4c2'), new T.Color('#a6b0d6')];
    const R = rng(i * 7919 + j * 104729 + 3);
    const pal = new Map();
    const palOf = (kind) => { if (!pal.has(kind)) { const C = GROUNDS[kind] ?? GROUNDS.prado; pal.set(kind, C.base ? { low: C.low.map((c) => new T.Color(c)), high: C.high.map((c) => new T.Color(c)), base: C.base.map((c) => new T.Color(c)), peak: (C.peak ?? ['#c9b8cf', '#b8c4ff']).map((c) => new T.Color(c)) } : null); } return pal.get(kind); };
    const colour = (v, y, x, z) => {
      const isl = cands[K[v]], P = palOf(isl?.kind ?? 'prado');
      if (y < SEA_LEVEL - 0.2) { cA.copy(P.base[0]).lerp(WET[0], sm(-6, -0.6, y)); cB.copy(P.base[1]).lerp(WET[1], sm(-6, -0.6, y)); }
      else if (y < 0.7 && isl?.kind !== 'rocha') { cA.copy(SAND[0]); cB.copy(SAND[1]); if (y < 0.15) { cA.lerp(WET[0], 0.6); cB.lerp(WET[1], 0.6); } }
      else {
        // meadows and darker woods in broad patches, then the height
        const patch = 0.22 * Math.sin(x * 0.0071 + Math.cos(z * 0.0043) * 2) * Math.cos(z * 0.0063 - Math.sin(x * 0.0037) * 2) + 0.06 * Math.sin(x * 0.031) * Math.cos(z * 0.027);
        const k = Math.max(0, Math.min(1, 0.25 + sm(0.6, 14, y) * 0.75 + patch + (R() - 0.5) * 0.05));
        cA.copy(P.low[0]).lerp(P.high[0], k);
        cB.copy(P.low[1]).lerp(P.high[1], k);
        const rock = isl?.kind === 'rocha' ? 0.7 : sm(18, 30, y);
        if (rock > 0) { tA.copy(ROCK[0]); tB.copy(ROCK[1]); cA.lerp(tA, rock); cB.lerp(tB, rock); }
        if (y > 26) { cA.lerp(P.peak[0], sm(26, 34, y)); cB.lerp(P.peak[1], sm(26, 34, y)); }
      }
    };
    for (let v = 0; v < nv; v++) {
      const a = v % N, b = (v / N) | 0, x = a * step, z = b * step, y = Math.max(H[v], -14);
      pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
      colour(v, H[v], ox + x, oz + z);
      ca[v * 3] = cA.r; ca[v * 3 + 1] = cA.g; ca[v * 3 + 2] = cA.b; cb[v * 3] = cB.r; cb[v * 3 + 1] = cB.g; cb[v * 3 + 2] = cB.b;
    }
    yield 'lands:colour';
    const idx = [];
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const p = b * N + a, q = p + 1, r = p + N, s = r + 1;
      // the diagonal that follows the ground (fewer folds across a shore)
      if (Math.abs(H[p] - H[s]) < Math.abs(H[q] - H[r])) idx.push(p, r, s, p, s, q); else idx.push(p, r, q, q, r, s);
    }
    // the skirt: each edge's vertices again, hung down, faced both ways
    let sv = nv;
    const edge = (list) => {
      const first = sv;
      for (const v of list) { pos[sv * 3] = pos[v * 3]; pos[sv * 3 + 1] = pos[v * 3 + 1] - skirt; pos[sv * 3 + 2] = pos[v * 3 + 2]; ca.copyWithin(sv * 3, v * 3, v * 3 + 3); cb.copyWithin(sv * 3, v * 3, v * 3 + 3); sv++; }
      for (let k = 0; k < list.length - 1; k++) { const a = list[k], b = list[k + 1], c = first + k, d = first + k + 1; idx.push(a, c, b, b, c, d, a, b, c, b, d, c); }
    };
    const row = (b) => Array.from({ length: N }, (_, a) => b * N + a), col = (a) => Array.from({ length: N }, (_, b) => b * N + a);
    // four edges of N vertices: 4N skirt vertices (the buffers hold 4n; the corners are shared by giving each edge n)
    edge(row(0).slice(0, n)); edge(col(n).slice(0, n)); edge(row(n).slice(1)); edge(col(0).slice(1));
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('colA', new T.BufferAttribute(ca, 3));
    geo.setAttribute('colB', new T.BufferAttribute(cb, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    yield 'lands:mesh';
    const mesh = new T.Mesh(geo, mat);
    mesh.name = `land-${i},${j}`;
    mesh.position.set(ox, 0, oz);
    mesh.layers.enable(2);   // the sea's floor map reads the ground from layer 2
    mesh.receiveShadow = lod === 0; mesh.castShadow = false;
    // the groves: a stylised wood (the same trees at every level, fewer on a far tile), on the ground of the land that
    // holds each one; the gatherable trees near the eye are the nodes', drawn by the island in full
    const U = unitShapes(T), gpos = [], gA = [], gB = [];
    const put = (shape, x, y, z, sx, sy, sz, ry, a2, b2) => {
      const c = Math.cos(ry), s2 = Math.sin(ry);
      for (let q = 0; q < shape.length; q += 3) {
        const px = shape[q] * sx, py = shape[q + 1] * sy, pz = shape[q + 2] * sz;
        gpos.push(x + px * c + pz * s2, y + py, z - px * s2 + pz * c); gA.push(a2.r, a2.g, a2.b); gB.push(b2.r, b2.g, b2.b);
      }
    };
    const G = rng(i * 104723 + j * 7907 + 11), tr = [new T.Color(TRUNK[0]), new T.Color(TRUNK[1])], keep = lod >= 3 ? 0 : lod === 2 ? 0.35 : 1, trunks = lod === 0;
    const counts = cands.map((isl) => Math.round(TILE * TILE * (CANOPY[isl.kind] ?? CANOPY.prado).n));
    const total = counts.reduce((p, q) => Math.max(p, q), 0);
    for (let t = 0; t < total; t++) {
      const x = G() * TILE, z = G() * TILE, s3 = 0.75 + G() * 0.6, ry = G() * 6.28, pick = G();
      if (t >= total * keep) break;
      // the land whose ground is highest here holds the tree
      let y = -30, c = -1;
      for (let k = 0; k < cands.length; k++) { const isl = cands[k], h = terrainOf(isl, isl.x + wrapDx(ox + x - isl.x), oz + z); if (h !== null && h > y) { y = h; c = k; } }
      if (c < 0 || y < 1.2 || t >= counts[c] || y > 30) continue;
      const cp = CANOPY[cands[c].kind] ?? CANOPY.prado, leaf = LEAVES[cp.leaves[Math.floor(pick * cp.leaves.length)]] ?? LEAVES.A;
      const la = new T.Color(leaf[0]), lb = new T.Color(leaf[1]), h = cp.h * s3;
      // (trunks only near: from a few hundred metres the crowns are the wood)
      if (cp.shape === 'palm') { if (trunks) put(U.trunk, x, y + h * 0.5 - 0.3, z, 0.25, h, 0.25, ry, tr[0], tr[1]); put(U.ball, x, y + h, z, 2.6 * s3, 0.9 * s3, 2.6 * s3, ry, la, lb); continue; }
      if (trunks) put(U.trunk, x, y + h * 0.25 - 0.3, z, 0.35 * s3, h * 0.5, 0.35 * s3, ry, tr[0], tr[1]);
      if (cp.shape === 'cone') put(U.cone, x, y + h * 0.62, z, 1.9 * s3, h * 0.85, 1.9 * s3, ry, la, lb);
      else put(U.ball, x, y + h * 0.68, z, 2.4 * s3, 2.1 * s3, 2.4 * s3, ry, la, lb);
    }
    if (gpos.length) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(gpos, 3));
      g.setAttribute('colA', new T.Float32BufferAttribute(gA, 3));
      g.setAttribute('colB', new T.Float32BufferAttribute(gB, 3));
      g.computeVertexNormals();
      const gm = new T.Mesh(g, groveMat); gm.name = 'groves'; gm.castShadow = lod === 0; mesh.add(gm);
    }
    return mesh;
  }

  const disposeMesh = (m) => { if (!m) return; m.parent?.remove(m); m.traverse((o) => o.geometry?.dispose()); };
  const dist = (i, j, e) => {
    // from the eye to the tile's square, the shorter way round
    const x0 = X0 + i * TILE, z0 = Z0 + j * TILE;
    const dx = wrapDx(x0 + TILE / 2 - e.x), dz = z0 + TILE / 2 - e.z;
    return Math.hypot(Math.max(0, Math.abs(dx) - TILE / 2), Math.max(0, Math.abs(dz) - TILE / 2));
  };

  /** The tiles round the eye and the level each wants; recomputed when the eye has moved 48 m. */
  function plan(e) {
    const r = Math.ceil(FAR / TILE) + 1, [ci, cj] = tileOf(e.x, e.z), out = [];
    for (let dj = -r; dj <= r; dj++) {
      const j = cj + dj; if (j < 0 || j >= NJ) continue;
      for (let di = -r; di <= r; di++) {
        const i = (((ci + di) % NI) + NI) % NI;
        const f = infoOf(i, j); if (!f.cands.length) continue;
        const d = dist(i, j, e), lod = lodAt(LODS, d);
        if (lod >= 0) out.push({ i, j, d, lod });
      }
    }
    out.sort((a, b) => a.d - b.d);
    return out;
  }

  function step(t, budgetEnd) {
    while (now() < budgetEnd) {
      const s = t.job.gen.next();
      if (!s.done) continue;
      const mesh = s.value, old = t.mesh;
      t.mesh = mesh; t.lod = t.job.lod; t.job = null;
      if (mesh) group.add(mesh);
      disposeMesh(old);
      if (t.lod <= 1) version++;
      return true;
    }
    return false;
  }

  let eyeX = 0, version = 0;
  /** Each frame: drops tiles left behind, starts and runs the builds the eye wants, nearest first, within `budget` ms. */
  function update(e, budget = 3) {
    const t0 = now();
    eyeX = e.x;
    if (!lastEye || Math.hypot(wrapDx(e.x - lastEye[0]), e.z - lastEye[1]) > 48) {
      lastEye = [e.x, e.z];
      want = plan(e);
      const keep = new Set(want.map((w) => `${w.i},${w.j}`));
      for (const [k, t] of tiles) if (!keep.has(k)) { disposeMesh(t.mesh); tiles.delete(k); }
      for (const w of want) {
        const k = `${w.i},${w.j}`;
        let t = tiles.get(k);
        if (!t) { t = { i: w.i, j: w.j, lod: -1, mesh: null, job: null }; tiles.set(k, t); }
        t.want = w.lod; t.d = w.d;
        // a tile goes coarser only when it is well past its level's edge (no flicker at a border)
        if (t.lod >= 0 && w.lod > t.lod && w.d < LODS[t.lod].d * 1.15) t.want = t.lod;
      }
    }
    const end = t0 + budget;
    // tiles with nothing yet first, then the refinements; each in order of distance
    for (const pass of [0, 1]) for (const w of want) {
      if (now() >= end) break;
      const t = tiles.get(`${w.i},${w.j}`);
      if (!t || t.lod === t.want) continue;
      if (pass === 0 && t.lod >= 0) continue;
      if (!t.job || t.job.lod !== t.want) t.job = { lod: t.want, gen: build(t.i, t.j, t.want) };
      step(t, end);
    }
    // across the seam: each tile drawn the shorter way round from the eye
    for (const t of tiles.values()) if (t.mesh) { const ox = X0 + t.i * TILE; t.mesh.position.x = e.x + wrapDx(ox - e.x); }
    return now() - t0;
  }

  /** The tile under (x, z) and its neighbours, built now at the finest level (the land under one's feet, at once). */
  function ensure(x, z) {
    const [ci, cj] = tileOf(x, z);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = (((ci + di) % NI) + NI) % NI, j = cj + dj;
      if (j < 0 || j >= NJ || !infoOf(i, j).cands.length) continue;
      const k = `${i},${j}`;
      let t = tiles.get(k);
      if (!t) { t = { i, j, lod: -1, mesh: null, job: null, want: 0 }; tiles.set(k, t); }
      if (t.lod === 0) continue;
      t.job = { lod: 0, gen: build(i, j, 0) };
      step(t, Infinity);
      if (t.mesh) t.mesh.position.x = eyeX + wrapDx(X0 + i * TILE - eyeX);
    }
  }

  return {
    group, update, ensure, tiles,
    /** Grows each time a near tile changes (the sea's floor map is redrawn then). */
    get version() { return version; },
    get pending() { let n = 0; for (const t of tiles.values()) if (t.lod !== t.want) n++; return n; },
    get count() { let n = 0; for (const t of tiles.values()) if (t.mesh) n++; return n; },
    dispose() { for (const t of tiles.values()) disposeMesh(t.mesh); tiles.clear(); scene.remove(group); },
  };
}
