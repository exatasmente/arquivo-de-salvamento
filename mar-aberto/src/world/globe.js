// The globe: the lands and waters of the world beyond the home waters, made from a sea's seed. Four continents, each
// a cluster of great islands whose shores overlap; more great islands, middling and small ones in archipelagos and
// alone; the ice at the north and south; and the sea named, in oceans, seas, gulfs, bays, straits and channels. It is
// made once, on the server, kept with the sea, and sent to everyone who sits down at it; only a local game (no
// server) makes it in the page, with this same file. The same seed gives the same globe, byte for byte.
//
// What it makes (see makeGlobe): { v, seed, tag, islands, continents, areas, grid }. `islands` are raw records (what
// island.js's islandsOf finishes), ids from 26 up; `areas` and `grid` say which water is which; `tag` names this
// exact globe so a device that holds it can tell it from another.
import { rng, KINDS, SHELF, TAU, WORLD, shoreOf, makeRiver, finishIsland, makeIndex, anchorageIn, wrapDx, blockOf } from './shape.js';
import { makeNamer } from './names.js';

// The queries live with the sea in use (island.js); they are here for whoever thinks of the globe first.
export { areaAt, areas, continents, globeOf } from './island.js';

export const GLOBE_VERSION = 1;
/** The first id of a land of the globe: the home waters have 0 … 25. */
export const FIRST_ID = 26;
/** Half the side of the home square, and the clear water kept round it, round the seam and short of the poles. */
const HOME = 1500, HOME_CLEAR = 700, SEAM_CLEAR = 900, POLE = 8700;
/** The ship the ports are tried for: a great one. */
const DRAFT = 3;
/** The raster the areas are told by: cells of CELL metres. */
export const CELL = 256, NX = WORLD.w / CELL, NZ = WORLD.h / CELL;
const ICE_ROWS = 4, N_CONT = 4;

const q = (v, k) => Math.round(v * k) / k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };

/** What a land's kind is by latitude: cold rock and mountains near the ice, sand and meadow near the middle. */
function kindAt(r, z, bias) {
  if (bias && r() < 0.6) return bias;
  const lat = Math.abs(z) / (WORLD.h / 2);
  const w = lat > 0.68 ? { rocha: 0.45, serra: 0.45, mata: 0.1 }
    : lat > 0.4 ? { mata: 0.3, prado: 0.25, serra: 0.2, rocha: 0.15, areia: 0.1 }
      : { areia: 0.35, prado: 0.3, mata: 0.2, serra: 0.1, rocha: 0.05 };
  let u = r();
  for (const k of KINDS) { u -= w[k] ?? 0; if (u < 0) return k; }
  return 'prado';
}

/**
 * The shape of a land with its middle at the origin: its lobes, bays, bars, ground and pier. `tier` is 'continent',
 * 'great', 'mid' or 'small'. Hills and a river are added once it has a place (see dress).
 */
function shapeOf(r, tier, size, kind) {
  const big = tier === 'continent' || tier === 'great';
  const lobes = big
    ? [[0.10 + r() * 0.14, 2, r() * TAU], [0.06 + r() * 0.10, 3, r() * TAU], [0.04 + r() * 0.07, 5, r() * TAU], [0.02 + r() * 0.04, 7, r() * TAU], [0.012 + r() * 0.025, 11, r() * TAU]]
    : [[0.06 + r() * 0.1, 2, r() * TAU], [0.03 + r() * 0.07, 3, r() * TAU], [0.02 + r() * 0.04, 5, r() * TAU]];
  const isl = {
    kind, x: 0, z: 0, r: Math.round(size), plateau: q(1.6 + r() * 1.6, 100),
    lobes: lobes.map(([a, n, p]) => [q(a, 1000), n, q(p, 1000)]), hills: [], roll: q(0.2 + r() * 0.6, 100), pier: 0, bays: [], spits: [], river: null, harbour: false,
  };
  // Bays bite into the coast with deep water in them: a great land has two to four, some of them gulfs.
  const nb = isl.r < 45 ? 0 : big ? 2 + Math.floor(r() * 3) : r() < 0.5 ? 1 : 0;
  for (let i = 0; i < nb; i++) {
    const wide = big && r() < 0.4;
    isl.bays.push({ a: q(r() * TAU, 1000), w: q(wide ? 0.4 + r() * 0.3 : 0.3 + r() * 0.22, 1000), bite: q(wide ? 0.28 + r() * 0.2 : 0.2 + r() * 0.16, 1000) });
  }
  // A coast never bites through to the middle.
  for (let guard = 0; guard < 8; guard++) {
    let low = Infinity;
    for (let k = 0; k < 90; k++) low = Math.min(low, shoreOf(isl, k * TAU / 90) / isl.r);
    if (low >= 0.3) break;
    for (const b of isl.bays) b.bite = q(b.bite * 0.8, 1000);
    for (const l of isl.lobes) l[0] = q(l[0] * 0.9, 1000);
  }
  if (isl.bays.length) { isl.pier = q(isl.bays[0].a + (r() - 0.5) * 0.2, 1000); isl.harbour = true; } else isl.pier = q(r() * TAU, 1000);
  // A restinga: a long low bar of sand off a gentle shore.
  if ((kind === 'areia' || kind === 'prado') && isl.r >= 34 && r() < 0.6) {
    const a0 = isl.bays.length ? isl.bays[0].a + Math.PI * (0.5 + r() * 0.6) : r() * TAU;
    isl.spits.push({ a0: q(a0, 1000), a1: q(a0 + 0.7 + r() * 0.8, 1000), off: q(34 + r() * 22, 10), half: q(2.6 + r() * 1.6, 10) });
  }
  return isl;
}

/** Puts a shape where it stands, and gives it hills (mountain ranges on a great one) and, on a great one, a river. */
function dress(r, isl, tier, x, z) {
  isl.x = Math.round(x); isl.z = Math.round(z);
  const big = tier === 'continent' || tier === 'great', serra = isl.kind === 'serra';
  const spot = (d) => { const a = r() * TAU, k = r() * d; return [isl.x + Math.cos(a) * k, isl.z + Math.sin(a) * k]; };
  const push = (hx, hz, hr, h) => isl.hills.push({ x: Math.round(hx), z: Math.round(hz), r: Math.round(hr), h: q(h, 10) });
  const height = () => (serra ? 8 + r() * (big ? 24 : 12) : isl.kind === 'rocha' ? 3 + r() * 9 : 2.5 + r() * 5);
  if (big) {
    // Ranges: a line of hills along a bearing, the land's backbone.
    const ranges = serra ? 2 + Math.floor(r() * 2) : isl.kind === 'areia' ? 0 : r() < 0.7 ? 1 : 0;
    for (let k = 0; k < ranges; k++) {
      const [sx, sz] = spot(isl.r * 0.45), a = r() * TAU, hr = isl.r * (0.1 + r() * 0.08), count = 3 + Math.floor(r() * 4);
      for (let i = 0; i < count; i++) push(sx + Math.cos(a) * i * hr * 0.9 + (r() - 0.5) * hr * 0.5, sz + Math.sin(a) * i * hr * 0.9 + (r() - 0.5) * hr * 0.5, hr * (0.8 + r() * 0.5), height());
    }
    const lone = isl.kind === 'areia' ? 0 : 1 + Math.floor(r() * 3);
    for (let i = 0; i < lone; i++) { const [hx, hz] = spot(isl.r * 0.55); push(hx, hz, Math.max(8, isl.r * (0.12 + r() * 0.2)), height()); }
    const rv = makeRiver(isl, r, 40);
    isl.river = { a: q(rv.a, 1000), pts: rv.pts.map(([px, pz, t]) => [q(px, 10), q(pz, 10), q(t, 1000)]) };
  } else {
    const n = serra ? 2 + Math.floor(r() * 2) : isl.kind === 'areia' ? 0 : Math.floor(r() * 3);
    for (let i = 0; i < n; i++) { const [hx, hz] = spot(isl.r * 0.5); push(hx, hz, Math.max(8, isl.r * (0.2 + r() * 0.25)), height()); }
  }
  return isl;
}

/** A base-36 name of some text, for a globe's tag. */
function tagOf(text) {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 33) ^ c) >>> 0; }
  return a.toString(36) + b.toString(36);
}
const base64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); };

/** A raw land with its keys in a fixed order (so the globe's text is the same every time). */
function orderOf(raw) {
  const { id, name, kind, x, z, r, plateau, lobes, hills, roll, pier, bays, spits, river, harbour, continent, region, area, port } = raw;
  const out = { id, kind, name, x, z, r, plateau, lobes, hills, roll, pier, bays, spits, river, harbour, continent, region, area };
  if (port) out.port = port;
  return out;
}

/**
 * The globe of a sea: { v, seed, tag, islands: [raw lands, ids 26 …], continents: [{ id, name, islands, x, z }],
 * areas: [{ id, kind, name, x, z, n }], grid: { cell, nx, nz, data (base64 of one byte of area id per raster cell) } }.
 */
export function makeGlobe(seed) {
  seed >>>= 0;
  const r = rng((seed ^ 0x610be5) >>> 0), names = makeNamer(seed);
  const lands = [], ready = [], tiers = [], bucket = new Map();
  const CB = 2048;

  // ---- placing --------------------------------------------------------------------------------------------------

  /** Whether a land of that reach may stand there: clear of the home square, the seam and the poles. */
  const clearSite = (x, z, reach) => {
    const hx = Math.max(0, Math.abs(x) - HOME), hz = Math.max(0, Math.abs(z) - HOME);
    return Math.hypot(hx, hz) >= reach + HOME_CLEAR && WORLD.w / 2 - Math.abs(x) >= reach + SEAM_CLEAR && Math.abs(z) + reach <= POLE;
  };
  /** Whether another land (of another owner) stands too close: a channel is left between lands. */
  const crowded = (x, z, reach, owner) => {
    const span = Math.ceil((reach + 2700) / CB), ci = Math.floor(x / CB), cj = Math.floor(z / CB);
    for (let i = ci - span; i <= ci + span; i++) for (let j = cj - span; j <= cj + span; j++) {
      for (const o of bucket.get(`${i},${j}`) ?? []) {
        if (owner !== null && o.owner === owner) continue;
        if (Math.hypot(o.x - x, o.z - z) < o.reach + reach + 2 * SHELF + 90) return true;
      }
    }
    return false;
  };
  const add = (raw, tier, owner, continent) => {
    raw.id = FIRST_ID + lands.length;
    raw.continent = continent;
    lands.push(raw); tiers.push(tier);
    const rd = finishIsland({ ...raw, river: raw.river ? { ...raw.river } : null });
    rd.owner = owner;
    ready.push(rd);
    const key = `${Math.floor(rd.x / CB)},${Math.floor(rd.z / CB)}`;
    if (!bucket.has(key)) bucket.set(key, []);
    bucket.get(key).push(rd);
    return rd;
  };
  /** Makes and places a land at (x, z) if the site is free. */
  const plant = (tier, size, kind, x, z, owner, continent) => {
    const shape = shapeOf(r, tier, size, kind);
    const probe = finishIsland({ ...shape, id: -1, river: null, x, z });
    if (!clearSite(x, z, probe.reach) || crowded(x, z, probe.reach, owner)) return null;
    return add(dress(r, shape, tier, x, z), tier, owner, continent);
  };

  // ---- the continents -------------------------------------------------------------------------------------------

  const quadrants = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (let i = quadrants.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [quadrants[i], quadrants[j]] = [quadrants[j], quadrants[i]]; }
  const continentList = [];
  for (let c = 0; c < N_CONT; c++) {
    const [sx, sz] = quadrants[c];
    let cx = sx * (8200 + r() * 4600), cz = sz * (2400 + r() * 3000);
    const bias = kindAt(r, cz, null), members = [], want = 5 + Math.floor(r() * 5);
    for (let guard = 0; members.length < want && guard < 600; guard++) {
      const size = 600 + r() * 800, kind = kindAt(r, cz, bias);
      if (!members.length) {
        // The first one stands where the continent's middle is; if that is taken by another continent, the middle moves.
        const m = plant('continent', size, kind, cx, cz, c, c);
        if (m) members.push(m); else { cx = sx * (8200 + r() * 4600); cz = sz * (2400 + r() * 3000); }
        continue;
      }
      // Joined to a member it overlaps: along the line between the two their shores meet and overlap by some of its length.
      const par = members[Math.floor(r() * members.length)], a = r() * TAU;
      const shape = shapeOf(r, 'continent', size, kind);
      const sP = shoreOf(par, a), sC = shoreOf(shape, a + Math.PI);
      const overlap = r() < 0.25 ? 0.04 + r() * 0.08 : 0.1 + r() * 0.4;
      const d = (sP + sC) / (1 + overlap), x = par.x + Math.cos(a) * d, z = par.z + Math.sin(a) * d;
      if (Math.hypot(x - cx, z - cz) > 5200) continue;
      const probe = finishIsland({ ...shape, id: -1, river: null, x, z });
      if (!clearSite(x, z, probe.reach) || crowded(x, z, probe.reach, c)) continue;
      members.push(add(dress(r, shape, 'continent', x, z), 'continent', c, c));
    }
    continentList.push({ id: c, islands: members.map((m) => m.id) });
  }

  // ---- the other great islands, the archipelagos, the lone ones ---------------------------------------------------

  const worldPoint = () => [(r() - 0.5) * (WORLD.w - 2 * SEAM_CLEAR - 400), (r() - 0.5) * 2 * POLE];
  const count = (tier) => tiers.filter((t) => t === tier).length;
  const sizeOf = { great: () => 350 + r() * 450, mid: () => 110 + r() * 190, small: () => 22 + r() * 78 };
  const make = (tier, x, z) => plant(tier, sizeOf[tier](), kindAt(r, z, null), x, z, null, null);
  for (let guard = 0; count('great') < 12 && guard < 600; guard++) { const [x, z] = worldPoint(); make('great', x, z); }
  // Archipelagos: groups of small and middling islands, each round a centre.
  for (let a = 0; a < 15; a++) {
    const [cx, cz] = worldPoint(), spread = 1400 + r() * 2000, members = 5 + Math.floor(r() * 16);
    for (let k = 0, guard = 0; k < members && guard < 120; guard++) {
      const ang = r() * TAU, d = spread * Math.sqrt(r());
      if (make(r() < 0.3 ? 'mid' : 'small', cx + Math.cos(ang) * d, cz + Math.sin(ang) * d)) k++;
    }
  }
  for (let guard = 0; count('mid') < 60 && guard < 1500; guard++) { const [x, z] = worldPoint(); make('mid', x, z); }
  for (let guard = 0; count('small') < 150 && guard < 3000; guard++) { const [x, z] = worldPoint(); make('small', x, z); }

  // ---- the raster: land, ice, home ------------------------------------------------------------------------------

  const ID_HOME = 0xfffe, ID_ICE = 0xffff;
  const cellAt = (x, z) => [Math.floor((x + WORLD.w / 2) / CELL), clamp(Math.floor((z + WORLD.h / 2) / CELL), 0, NZ - 1)];
  const idx = (i, j) => j * NX + (((i % NX) + NX) % NX);
  const xOf = (i) => (i + 0.5) * CELL - WORLD.w / 2, zOf = (j) => (j + 0.5) * CELL - WORLD.h / 2;
  const solid = new Uint8Array(NX * NZ), landId = new Uint16Array(NX * NZ), landVal = new Float32Array(NX * NZ).fill(-1e9);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = idx(i, j);
    if (j < ICE_ROWS || j >= NZ - ICE_ROWS) { solid[k] = 1; landId[k] = ID_ICE; }
    else if (Math.abs(xOf(i)) <= HOME && Math.abs(zOf(j)) <= HOME) { solid[k] = 1; landId[k] = ID_HOME; }
  }
  const rasterize = (isl) => {
    const R = isl.reach + 110, [i0, j0] = cellAt(isl.x - R, isl.z - R), [i1, j1] = cellAt(isl.x + R, isl.z + R);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = xOf(i) - isl.x, dz = zOf(j) - isl.z, d = Math.hypot(dx, dz);
      if (d > R) continue;
      const v = shoreOf(isl, Math.atan2(dz, dx)) - d, k = idx(i, j);
      if (v > -110 && landId[k] !== ID_ICE && landId[k] !== ID_HOME) { solid[k] = 1; if (v > landVal[k]) { landVal[k] = v; landId[k] = isl.id + 1; } }
    }
  };
  const NEIGH = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  /** Steps (cells, in the king's move) from every cell to the nearest solid one. */
  const distances = () => {
    const d = new Uint8Array(NX * NZ).fill(255), queue = new Int32Array(NX * NZ);
    let head = 0, tail = 0;
    for (let k = 0; k < d.length; k++) if (solid[k]) { d[k] = 0; queue[tail++] = k; }
    while (head < tail) {
      const k = queue[head++], i = k % NX, j = (k - i) / NX;
      for (const [di, dj] of NEIGH) { const nj = j + dj; if (nj < 0 || nj >= NZ) continue; const n = idx(i + di, nj); if (d[n] === 255) { d[n] = d[k] + 1; queue[tail++] = n; } }
    }
    return d;
  };
  for (const isl of ready) rasterize(isl);

  // ---- islands where the sea is too wide ---------------------------------------------------------------------------

  {
    const cellsApart = (a, b) => { const ai = a % NX, bi = b % NX, di = Math.abs(ai - bi); return Math.max(Math.min(di, NX - di), Math.abs((a - ai) / NX - (b - bi) / NX)); };
    let D = distances();
    const best = (skip, exempt) => {
      let at = -1, top = 0;
      for (let k = 0; k < D.length; k++) {
        if (D[k] <= top || skip.has(k) || exempt.some(([e, er]) => cellsApart(k, e) <= er)) continue;
        top = D[k]; at = k;
      }
      return at;
    };
    // The two widest oceans stay as wide as they are: the widest void, and the widest one 30 cells or more from it.
    const exempt = [], k1 = best(new Set(), []);
    if (k1 >= 0) {
      exempt.push([k1, D[k1] + 1]);
      const near1 = new Set(); for (let k = 0; k < D.length; k++) if (cellsApart(k, k1) <= 30) near1.add(k);
      const k2 = best(near1, []);
      if (k2 >= 0) exempt.push([k2, D[k2] + 1]);
    }
    const skip = new Set();
    for (let it = 0; it < 120; it++) {
      const k = best(skip, exempt);
      if (k < 0 || D[k] * CELL <= 2500) break;
      const i = k % NX, j = (k - i) / NX, tier = r() < 0.7 ? 'small' : 'mid';
      const made = plant(tier, sizeOf[tier](), kindAt(r, zOf(j), null), xOf(i) + (r() - 0.5) * 120, zOf(j) + (r() - 0.5) * 120, null, null);
      if (!made) { skip.add(k); continue; }
      rasterize(made);
      D = distances();
    }
  }

  // ---- piers and ports -------------------------------------------------------------------------------------------

  const ix = makeIndex(ready);
  const setPier = (rd, raw, a, harbour) => { raw.pier = q(a, 1000); raw.harbour = harbour; rd.pier = raw.pier; rd.harbour = harbour; finishIsland(rd); };
  for (let n = 0; n < ready.length; n++) {
    const rd = ready[n], raw = lands[n], tier = tiers[n];
    const inBay = (a) => rd.bays.some((b) => Math.abs(wrap(a - b.a)) <= b.w * 0.3);
    const wanted = [raw.pier, ...rd.bays.map((b) => b.a)], off = r() * TAU;
    for (let k = 0; k < 24; k++) wanted.push(off + k * TAU / 24);
    let ok = false;
    for (const a of wanted) { setPier(rd, raw, a, inBay(a)); if (anchorageIn(ix, rd, DRAFT)) { ok = true; break; } }
    if (!ok) setPier(rd, raw, wanted[0], inBay(wanted[0]));
    // A port: every land of the continents and great islands that has an anchorage, half of the middling ones, a few small.
    const chance = tier === 'continent' || tier === 'great' ? 1 : tier === 'mid' ? 0.55 : 0.12, roll = r();
    if (ok && rd.r >= 30 && roll < chance) raw.port = 1;
  }

  // ---- the areas ---------------------------------------------------------------------------------------------------

  const D = distances();
  const DIRS = Array.from({ length: 16 }, (_, k) => [Math.cos(k * TAU / 16), Math.sin(k * TAU / 16)]);
  /** For each water cell, how many of sixteen directions run into land or ice within R cells. */
  const enclosure = (R) => {
    const out = new Uint8Array(NX * NZ);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      if (solid[idx(i, j)]) continue;
      let hits = 0;
      for (const [dx, dz] of DIRS) {
        for (let s = 1; s <= R; s++) {
          const cj = Math.floor(j + 0.5 + dz * s), ci = Math.floor(i + 0.5 + dx * s);
          if (cj < 0 || cj >= NZ || solid[idx(ci, cj)]) { hits++; break; }
        }
      }
      out[idx(i, j)] = hits;
    }
    return out;
  };
  const far = enclosure(14), mid = enclosure(6);
  const NONE = 255, label = new Uint8Array(NX * NZ).fill(NONE), records = [];
  const make1 = (kind) => { const id = records.length; records.push({ id, kind, name: '', x: 0, z: 0, n: 0 }); return id; };
  make1('mar');                      // 0: the home waters
  const iceN = make1('gelo'), iceS = make1('gelo');
  for (let k = 0; k < label.length; k++) {
    if (landId[k] === ID_HOME) label[k] = 0;
    else if (landId[k] === ID_ICE) label[k] = k < NX * ICE_ROWS ? iceN : iceS;
  }
  const cellDist = (a, b) => { const ai = a % NX, aj = (a - ai) / NX, bi = b % NX, bj = (b - bi) / NX, di = Math.abs(ai - bi); return Math.hypot(Math.min(di, NX - di), aj - bj); };
  const farFrom = (k, sites, gap) => sites.every((s) => cellDist(k, s) >= gap);
  const water = []; for (let k = 0; k < solid.length; k++) if (!solid[k]) water.push(k);

  // Oceans: five or six, in the cells furthest from any land.
  const oceanSites = [], nOcean = 5 + (r() < 0.5 ? 1 : 0);
  for (const k of water.slice().sort((a, b) => D[b] - D[a] || a - b)) { if (oceanSites.length >= nOcean) break; if (farFrom(k, oceanSites, 24)) oceanSites.push(k); }
  const oceanIds = oceanSites.map(() => make1('oceano'));
  // Seas: twelve to seventeen, in water half closed by land.
  const seaSites = [], nSea = 12 + Math.floor(r() * 6);
  for (const floor of [0.5, 0.4, 0.3, 0.2, 0.1, 0]) {
    const cand = water.filter((k) => far[k] >= floor * 16 && D[k] >= 2 && !oceanSites.includes(k) && !seaSites.includes(k)).map((k) => [far[k] + r() * 2.4, k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [, k] of cand) { if (seaSites.length >= nSea) break; if (farFrom(k, seaSites.concat(oceanSites), 10)) seaSites.push(k); }
    if (seaSites.length >= nSea) break;
  }
  const seaIds = seaSites.map(() => make1('mar'));
  const keep = new Set([...oceanSites, ...seaSites]);

  // Oceans take all the water by nearest, through water.
  {
    const queue = [];
    oceanSites.forEach((k, n) => { label[k] = oceanIds[n]; queue.push(k); });
    for (let head = 0; head < queue.length; head++) {
      const k = queue[head], i = k % NX, j = (k - i) / NX;
      for (const [di, dj] of NEIGH) { const nj = j + dj; if (nj < 0 || nj >= NZ) continue; const n = idx(i + di, nj); if (label[n] === NONE && !solid[n]) { label[n] = label[k]; queue.push(n); } }
    }
  }
  // Seas take what is near their site and closed in.
  {
    const reachOf = seaSites.map(() => 7 + Math.floor(r() * 7)), claimed = new Uint8Array(NX * NZ), queue = [];
    seaSites.forEach((k, n) => { label[k] = seaIds[n]; claimed[k] = 1; queue.push([k, n, 0]); });
    for (let head = 0; head < queue.length; head++) {
      const [k, n, depth] = queue[head];
      if (depth >= reachOf[n]) continue;
      const i = k % NX, j = (k - i) / NX;
      for (const [di, dj] of NEIGH) {
        const nj = j + dj; if (nj < 0 || nj >= NZ) continue;
        const m = idx(i + di, nj);
        if (claimed[m] || solid[m] || far[m] < 5 || oceanSites.includes(m)) continue;
        claimed[m] = 1; label[m] = seaIds[n]; queue.push([m, n, depth + 1]);
      }
    }
  }
  /** Connected sets (the king's move) of the cells a test holds. */
  const components = (test) => {
    const seen = new Uint8Array(NX * NZ), out = [];
    for (let k = 0; k < seen.length; k++) {
      if (seen[k] || !test(k)) continue;
      const comp = [k]; seen[k] = 1;
      for (let head = 0; head < comp.length; head++) {
        const c = comp[head], i = c % NX, j = (c - i) / NX;
        for (const [di, dj] of NEIGH) { const nj = j + dj; if (nj < 0 || nj >= NZ) continue; const m = idx(i + di, nj); if (!seen[m] && test(m)) { seen[m] = 1; comp.push(m); } }
      }
      out.push(comp);
    }
    return out;
  };
  // Straits and channels: narrow water between two different lands.
  const isFeature = new Uint8Array(NX * NZ);
  {
    const AX = [[1, 0], [0, 1], [1, 1], [1, -1]], CAP = 6, narrow = new Uint8Array(NX * NZ), width = new Uint8Array(NX * NZ);
    const hit = (i, j, dx, dz) => {
      for (let s = 1; s <= CAP; s++) { const cj = j + dz * s; if (cj < 0 || cj >= NZ) return null; const m = idx(i + dx * s, cj); if (solid[m]) return [s, landId[m]]; }
      return null;
    };
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = idx(i, j);
      if (solid[k]) continue;
      let best = 99;
      for (const [dx, dz] of AX) {
        const a = hit(i, j, dx, dz), b = hit(i, j, -dx, -dz);
        if (a && b && a[1] !== b[1] && a[1] < ID_HOME && b[1] < ID_HOME && a[0] + b[0] - 1 < best) best = a[0] + b[0] - 1;
      }
      if (best <= 3) { narrow[k] = 1; width[k] = best; }
    }
    const scored = components((k) => narrow[k] === 1).filter((c) => c.length >= 4).map((c) => ({ c, avg: c.reduce((s, k) => s + width[k], 0) / c.length })).sort((a, b) => b.c.length - a.c.length || a.c[0] - b.c[0]);
    let straits = 0, channels = 0;
    for (const { c, avg } of scored) {
      const kind = avg >= 2.2 ? 'estreito' : 'canal';
      if (kind === 'estreito' ? straits >= 12 : channels >= 20) continue;
      if (kind === 'estreito') straits++; else channels++;
      const id = make1(kind);
      for (const k of c) { isFeature[k] = 1; if (!keep.has(k)) label[k] = id; }
    }
  }
  // Gulfs and bays: water closed in on most sides, close by.
  {
    const scored = components((k) => !solid[k] && !isFeature[k] && mid[k] >= 11 && Math.abs(zOf(Math.floor(k / NX))) < 8200).filter((c) => c.length >= 3).sort((a, b) => b.length - a.length || a[0] - b[0]);
    let gulfs = 0, bays = 0;
    for (const c of scored) {
      const kind = c.length >= 8 ? 'golfo' : 'baía';
      if (kind === 'golfo' ? gulfs >= 12 : bays >= 22) continue;
      if (kind === 'golfo') gulfs++; else bays++;
      const id = make1(kind);
      for (const k of c) if (!keep.has(k)) label[k] = id;
    }
  }
  // Whatever is still unnamed (a pond inland, the land itself) takes the nearest water's.
  {
    const queue = [];
    for (let k = 0; k < label.length; k++) if (label[k] !== NONE) queue.push(k);
    for (let head = 0; head < queue.length; head++) {
      const k = queue[head], i = k % NX, j = (k - i) / NX;
      for (const [di, dj] of NEIGH) { const nj = j + dj; if (nj < 0 || nj >= NZ) continue; const n = idx(i + di, nj); if (label[n] === NONE) { label[n] = label[k]; queue.push(n); } }
    }
  }
  // An area every water cell of which was taken is dropped; the ids close up.
  const wet = new Uint16Array(records.length);
  for (let k = 0; k < label.length; k++) if (!solid[k]) wet[label[k]]++;
  const remap = new Int16Array(records.length).fill(-1), kept = [];
  for (const rec of records) if (rec.id < 3 || wet[rec.id] > 0) { remap[rec.id] = kept.length; kept.push(rec); }
  for (let k = 0; k < label.length; k++) label[k] = remap[label[k]] >= 0 ? remap[label[k]] : 0;
  kept.forEach((rec, n) => { rec.id = n; });
  // Each area's centre: the water cell of it nearest the middle of its cells.
  for (const rec of kept) {
    const cells = []; for (let k = 0; k < label.length; k++) if (label[k] === rec.id && (!solid[k] || rec.id < 3)) cells.push(k);
    if (!cells.length) for (let k = 0; k < label.length; k++) if (label[k] === rec.id) cells.push(k);
    let sx = 0, sy = 0, sz = 0;
    for (const k of cells) { const i = k % NX, a = (i + 0.5) / NX * TAU; sx += Math.cos(a); sy += Math.sin(a); sz += zOf((k - i) / NX); }
    const mx = (Math.atan2(sy, sx) / TAU) * WORLD.w, mz = sz / cells.length;
    let bestK = cells[0], bestD = Infinity;
    for (const k of cells) { const i = k % NX, d = Math.hypot(wrapDx(xOf(i) - mx), zOf((k - i) / NX) - mz); if (d < bestD) { bestD = d; bestK = k; } }
    const i = bestK % NX;
    rec.x = Math.round(xOf(i)); rec.z = Math.round(zOf((bestK - i) / NX)); rec.n = cells.length;
  }

  // ---- the names ---------------------------------------------------------------------------------------------------

  const continents = continentList.map((c) => {
    const ms = c.islands.map((id) => ready[id - FIRST_ID]);
    return { id: c.id, name: names.continent(), islands: c.islands, x: Math.round(ms.reduce((s, m) => s + m.x, 0) / ms.length), z: Math.round(ms.reduce((s, m) => s + m.z, 0) / ms.length) };
  });
  const archipelago = names.archipelago();
  for (const raw of lands) raw.name = names.land();
  for (const rec of kept) rec.name = rec.id === 0 ? `Mar de ${archipelago}` : rec.kind === 'gelo' ? names.water('gelo', rec.id === 1 ? 'Boreal' : 'Austral') : names.water(rec.kind);
  // Which water each land's pier looks out on, and the block it is in.
  lands.forEach((raw, n) => {
    const p = ready[n].dock, [i, j] = cellAt(p.x + p.c * (p.d1 + 40), p.z + p.s * (p.d1 + 40));
    raw.area = label[idx(i, j)];
    raw.region = blockOf(raw.x, raw.z);
  });

  const globe = {
    v: GLOBE_VERSION, seed, tag: '',
    islands: lands.map(orderOf), continents, areas: kept,
    grid: { cell: CELL, nx: NX, nz: NZ, data: base64(label) },
  };
  globe.tag = tagOf(JSON.stringify([globe.islands, globe.continents, globe.areas, globe.grid.data]));
  return globe;
}
