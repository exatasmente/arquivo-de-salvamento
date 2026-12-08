// The ship's lines: the hull as smooth functions of the design and its solution, not as cells. Pure (no three).
//
// The ship's frame (the same as the boat's in src/isle/boat.js): +x to starboard, +y up, +z aft; the bow is at -z;
// y = 0 is the still waterline; the origin is amidships (half way between the stem head and the stern at the deck).
//
// A design station i (ship.js) becomes ALONG metres of ship and a cell across ACROSS metres, so that the lofted
// ship has the length and beam ship.js sails it with (shipOf: 0.9 × 2 m a cell along, 0.75 × 2 m across).
//
//   const L = linesOf(design, sol)
//   L.zOf(i), L.length, L.beam, L.draft; L.hb(z) half-breadth at the sheer; L.sheerY(z) top of the hull side;
//   L.deckY(z) the deck at the centreline; L.bot(z) the hull's bottom at the centreline (the keel below it);
//   L.section(z) → [[x, y]…] from the sheer down to the keel (starboard side); L.halfAt(z, y) the half-breadth at y;
//   L.soleY(l) the floor of hull level l; L.deckHalf(z) half the deck's width inside the bulwarks.
import { shipOf, SLEVEL, HEADROOM } from '../../world/ship.js';
import { BOWS, STERNS, SHEERS, RAILS } from './rules.js';

export const ALONG = 1.8, ACROSS = 1.5, LEVEL_H = SLEVEL;
/**
 * A deck stands this high over the floor under it: the headroom (ship.js: a person and a half) from the floor to the
 * underside of the beams, the beams (0.1) and the deck's planking (0.08) over them. A level is SLEVEL, so a floor
 * under another level has the same room or a little more.
 */
export const BEAMS = 0.1, PLANKING = 0.08, DECK_OVER = HEADROOM + BEAMS + PLANKING + 0.02;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// The lines of the last few hulls: the mending (settle.js) walks the same hull again after every change of a
// stair or a door, and a great hull's loft is costly. Keyed by what the lines read (the design's cells and parts,
// and the solution's stations, ends, rail and sheer), so a change of anything else finds them here.
const LINES = new Map();
export function linesOf(design, sol) {
  const key = JSON.stringify([design.cells, design.parts, sol.stations, sol.i0, sol.i1, sol.decks, sol.bow, sol.stern, sol.rail, sol.sheer]);
  const hit = LINES.get(key);
  if (hit) return hit;
  const L = loft(design, sol);
  if (LINES.size >= 4) LINES.delete(LINES.keys().next().value);
  LINES.set(key, L);
  return L;
}

function loft(design, sol) {
  const S = sol.stations, i0 = sol.i0, i1 = sol.i1, N = i1 - i0 + 1, D = sol.decks;
  const ship = shipOf(design);
  const L = N * ALONG, zBow = -L / 2, zSt = L / 2, ic = (i0 + i1) / 2;
  const zOf = (i) => (ic - i) * ALONG;
  const iOf = (z) => Math.round(ic - z / ALONG);
  const draft = ship.draft;
  // (a small boat's keel is shallow and its floor low in the bilge: the level's height is a person and a half, and
  // what of it is not under the water stands out of it as freeboard)
  const kd = D === 1 ? 0.3 : 0.36 + 0.14 * (D - 1);   // the keel below the body of the hull
  const dc = Math.max(0.8, draft - kd);          // the body's depth below the water
  const sole0 = -dc + (D === 1 ? 0.18 : 0.24);
  const soleY = (l) => sole0 + l * LEVEL_H;
  const deckOf = (top) => soleY(top) + DECK_OVER;
  const rail = RAILS[sol.rail];
  const big = D > 1;
  const bulwark = sol.rail === 'bulwark' ? (big ? 0.95 : 0.36) : 0.1;
  const BW_T = 0.08;

  // ---- the plan: one fair curve, never the cells' outline ----------------------------------------------------------
  // The design gives the greatest beam, where along the ship it is reached and left, and how full each end is; the
  // hull is a fair entry from the stem to that beam, a parallel (gently curved) middle, and a run to the stern.
  const wides = {};
  for (let i = i0; i <= i1; i++) wides[i] = S[i].wide;
  const maxW = Math.max(...Object.values(wides));
  let iFwd = i0, iAft = i1;
  for (let i = i1; i >= i0; i--) if (wides[i] === maxW) { iFwd = i; break; }
  for (let i = i0; i <= i1; i++) if (wides[i] === maxW) { iAft = i; break; }
  const half0 = (maxW * ACROSS) / 2;
  const B = BOWS[sol.bow], ST = STERNS[sol.stern];
  const fullBow = wides[i1] / maxW, fullStern = wides[i0] / maxW;
  let entry = clamp(zOf(iFwd) - zBow + 0.2, 0.32 * L, 0.6 * L), run = clamp(zSt - zOf(iAft) + 0.2, 0.3 * L, 0.58 * L);
  if (entry + run > 0.96 * L) { const k = (0.96 * L) / (entry + run); entry *= k; run *= k; }
  const entryB = (sol.bow === 'plumb' ? 0.55 : sol.bow === 'clipper' ? 0.78 : 0.66) - 0.22 * fullBow;
  const tw = sol.stern === 'canoe' ? 0 : clamp(ST.width * (0.75 + 0.45 * fullStern), 0.3, 0.9);
  function hbRaw(z) {
    let f = 1;
    const tb = (z - zBow) / entry;
    if (tb < 1) f *= Math.pow(Math.max(0, 1 - Math.pow(1 - Math.max(0, tb), 2.1)), entryB);
    const ts = (zSt - z) / run;
    if (ts < 1) {
      const u = Math.max(0, ts);
      f *= sol.stern === 'canoe' ? Math.pow(Math.max(0, 1 - Math.pow(1 - u, 2.0)), 0.6) : tw + (1 - tw) * (1 - Math.pow(1 - u, 2.2));
    }
    // a parallel middle still swells a little to its middle
    const zm = (zBow + entry + zSt - run) / 2, span = Math.max(0.5, (zSt - run) - (zBow + entry));
    if (z > zBow + entry && z < zSt - run) f *= 1 - 0.015 * ((z - zm) / (span / 2)) ** 2;
    return half0 * Math.max(0, f);
  }
  const PLAN = [], PSTEP = 0.1;
  for (let z = zBow; z <= zSt + 1e-6; z += PSTEP) PLAN.push(hbRaw(z));
  const plan = PLAN.map((v, k) => (k === 0 || k === PLAN.length - 1 ? v : (PLAN[k - 1] + 2 * v + PLAN[k + 1]) / 4));
  plan[0] = 0;
  if (sol.stern === 'canoe') plan[plan.length - 1] = 0;
  const hb = (z) => { const f = clamp((z - zBow) / PSTEP, 0, plan.length - 1), k = Math.floor(f), t = f - k; return k >= plan.length - 1 ? plan[plan.length - 1] : plan[k] * (1 - t) + plan[k + 1] * t; };
  const beam = 2 * Math.max(...plan);

  // ---- the sheer: the deck of each station, the sweep up to the bow, and a short ramp at a break ------------------
  const zLow = zBow + 0.6 * L;
  // (a short hull with a tall side wants more sweep, or its side reads as a wall)
  const free = deckOf(Math.max(...Object.values(S).map((st) => st.top)));
  const sweep = SHEERS[sol.sheer] * (L / 10) * (1 + 0.35 * clamp((free - 1.2) / 0.8, 0, 1) * clamp((24 - L) / 12, 0, 1));
  const rise = (z) => (z < zLow ? sweep * ((zLow - z) / (zLow - zBow)) ** 2 : 0.32 * sweep * ((z - zLow) / (zSt - zLow)) ** 2);
  const baseAt = (z) => deckOf(S[clamp(iOf(z), i0, i1)].top);
  function deckBase(z) {
    // a break between decks of two heights: a ramp of 0.3 m in the hull's line, a step in the deck itself
    const i = clamp(iOf(z), i0, i1), here = deckOf(S[i].top), zEdgeA = zOf(i) - ALONG / 2, zEdgeB = zOf(i) + ALONG / 2;
    const fwd = S[i + 1] ? deckOf(S[i + 1].top) : here, aft = S[i - 1] ? deckOf(S[i - 1].top) : here;
    if (fwd > here && z - zEdgeA < 0.15) return here + (fwd - here) * smooth((0.15 - (z - zEdgeA)) / 0.3);
    if (aft > here && zEdgeB - z < 0.15) return here + (aft - here) * smooth((0.15 - (zEdgeB - z)) / 0.3);
    return here;
  }
  const deckY = (z) => baseAt(z) + rise(z);
  const sheerY = (z) => deckBase(z) + rise(z) + bulwark;

  // ---- the profile: the stem, the forefoot, the run and the stern ---------------------------------------------------------
  const Ys0 = sheerY(zBow);
  const over = B.rake * clamp(0.12 * L, 0.35, 2.6);
  const zW = zBow + over;                                  // where the stem meets the water
  const ff = clamp(0.2 * L, 0.9, 3.4) * (sol.bow === 'plumb' ? 0.8 : 1);
  const zF = zW + ff;                                      // where the forefoot reaches the bottom
  const stemPts = [];
  {
    // deck to water: a line, or a curve bellied forward (spoon) or hollowed (clipper)
    const A = [zBow, Ys0], Bp = [zW, 0], len = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]);
    const nx = -(Bp[1] - A[1]) / len, ny = (Bp[0] - A[0]) / len;        // a normal to the line, pointing forward-down
    const C = [(A[0] + Bp[0]) / 2 - nx * B.curve * len * 0.5, (A[1] + Bp[1]) / 2 - ny * B.curve * len * 0.5];
    for (let k = 0; k <= 16; k++) { const s = k / 16; stemPts.push([(1 - s) ** 2 * A[0] + 2 * s * (1 - s) * C[0] + s * s * Bp[0], (1 - s) ** 2 * A[1] + 2 * s * (1 - s) * C[1] + s * s * Bp[1]]); }
    for (let k = 1; k <= 16; k++) { const a = (k / 16) * Math.PI / 2; stemPts.push([zW + ff * (1 - Math.cos(a)), -dc * Math.sin(a)]); }
    for (let k = 1; k < stemPts.length; k++) stemPts[k][0] = Math.max(stemPts[k][0], stemPts[k - 1][0]);
  }
  const zRun = zBow + (sol.stern === 'canoe' ? 0.52 : 0.56) * L;
  const yT = sol.stern === 'transom' ? -0.12 - 0.1 * (D - 1) : sol.stern === 'counter' ? sheerY(zSt) - 0.5 - 0.4 * (D - 1) : sheerY(zSt);
  function bot(z) {
    if (z <= zBow) return Ys0;
    if (z < stemPts[stemPts.length - 1][0]) {
      for (let k = 1; k < stemPts.length; k++) {
        const [za, ya] = stemPts[k - 1], [zb, yb] = stemPts[k];
        if (z <= zb) return zb - za < 1e-6 ? yb : ya + (yb - ya) * ((z - za) / (zb - za));
      }
    }
    if (z <= zRun) return -dc;
    const s = clamp((z - zRun) / (zSt - zRun), 0, 1);
    const p = sol.stern === 'counter' ? 2.1 : sol.stern === 'canoe' ? 2.4 : 1.9;
    return -dc + (dc + yT) * Math.pow(s, p);
  }

  // ---- sections: topsides with a little flare, then the bilge down to the keel ------------------------------------
  const flareAt = (z) => 0.03 + 0.11 * (1 - clamp((z - zBow) / entry, 0, 1)) + (sol.bow === 'clipper' ? 0.06 * (1 - clamp((z - zBow) / entry, 0, 1)) : 0);
  /** A dense section at z: [[x, y]…] from the sheer to the keel (x ≥ 0), or null where there is no hull. */
  const SEC = new Map();
  function sectionDense(z, n = 28) {
    const ck = Math.round(z * 1e4) * 64 + n;
    if (SEC.has(ck)) return SEC.get(ck);
    const r = sectionAt(z, n);
    if (SEC.size > 40000) SEC.clear();
    SEC.set(ck, r);
    return r;
  }
  function sectionAt(z, n) {
    const h = hb(z), top = sheerY(z), b = bot(z), d = top - b;
    if (d < 0.02) return null;
    const tf = clamp((z - zBow) / entry, 0, 1), ta = clamp((zSt - z) / run, 0, 1);
    // the bilge: tall and sharp forward (a V), round and full amidships, flatter and wide aft
    const rb = Math.min(d, Math.max(0.5, h * 0.75)) * (1 - tf) + Math.min(d, Math.max(0.5, h * 0.72)) * tf;
    const rbf = tf < 1 ? Math.min(d, rb + (d - rb) * (1 - tf) ** 1.5) : rb;
    const yb = b + rbf;
    const e = 1.45 + 1.0 * tf * (0.55 + 0.45 * ta);
    const fl = flareAt(z);
    const pts = [];
    const nt = 6;
    for (let k = 0; k <= nt; k++) {
      const y = top - (top - yb) * (k / nt), s = (y - yb) / Math.max(1e-6, top - yb);
      pts.push([h * (1 - fl * (1 - s) ** 1.4), y]);
    }
    const xb = h * (1 - fl);
    for (let k = 1; k <= n; k++) {
      const a = (k / n) * Math.PI / 2;
      pts.push([xb * Math.pow(Math.cos(a), 2 / e), yb - rbf * Math.pow(Math.sin(a), 2 / e)]);
    }
    pts[pts.length - 1][0] = 0;
    return pts;
  }
  /** The half-breadth of the outside of the hull at height y (0 outside the hull's height there). */
  function halfAt(z, y) {
    const p = sectionDense(z);
    if (!p || y > p[0][1] || y < p[p.length - 1][1]) return 0;
    for (let k = 1; k < p.length; k++) {
      const [xa, ya] = p[k - 1], [xb, yb] = p[k];
      if (y <= ya && y >= yb) return yb === ya ? Math.max(xa, xb) : xa + (xb - xa) * ((ya - y) / (ya - yb));
    }
    return 0;
  }
  const PLANK = 0.07;   // the hull's thickness, inside
  /** Half the deck's width at z, inside the bulwark. */
  const deckHalfAt = (z) => Math.max(0, halfAt(z, Math.min(deckY(z), sheerY(z) - 0.01)) - BW_T);
  const DH = [], DSTEP = 0.04;
  for (let z = zBow; z <= zSt + DSTEP; z += DSTEP) DH.push(deckHalfAt(Math.min(z, zSt)));
  const deckHalf = (z) => { const f = clamp((z - zBow) / DSTEP, 0, DH.length - 1), k = Math.floor(f), t = f - k; return k >= DH.length - 1 ? DH[DH.length - 1] : DH[k] * (1 - t) + DH[k + 1] * t; };
  /** Half the hull's inside width at z and height y (the hull's thickness and its frames off). */
  const innerAt = (z, y) => Math.max(0, halfAt(z, y) - PLANK - 0.05);
  /** innerAt at one height, as a table (fast). */
  const TABLES = new Map();
  const innerTable = (y) => {
    const ky = Math.round(y * 1000);
    if (TABLES.has(ky)) return TABLES.get(ky);
    const f = innerTableAt(y);
    if (TABLES.size > 64) TABLES.clear();
    TABLES.set(ky, f);
    return f;
  };
  const innerTableAt = (y) => {
    const T = [];
    for (let z = zBow; z <= zSt + DSTEP; z += DSTEP) T.push(innerAt(Math.min(z, zSt), y));
    return (z) => { const f = clamp((z - zBow) / DSTEP, 0, T.length - 1), k = Math.floor(f), t = f - k; return k >= T.length - 1 ? T[T.length - 1] : T[k] * (1 - t) + T[k + 1] * t; };
  };

  // ---- the keel, the rudder and where the propeller turns ---------------------------------------------------------------
  // (a deep hull whose counter sits low: the transom's height can come near the depth's below the water; the
  // rudder then stands where the counter's run gives it room, not at a power of a negative number)
  const zRud = sol.stern === 'transom' ? zSt - 0.08 : sol.stern === 'counter' ? zRun + (zSt - zRun) * Math.pow(Math.min(1, dc / Math.max(dc + yT, dc * 0.25)), 1 / 2.1) - 0.15 : zSt - Math.min(0.9, 0.08 * L);
  const keel = { z0: zF - 0.35 * ff, z1: zRud, bottom: -draft, half: 0.07 + 0.025 * D, topHalf: 0.2 + 0.03 * D };
  const camber = 0.03 + 0.012 * beam;

  return {
    N, length: L, beam, draft, depth: dc, kd, decks: D, zBow, zStern: zSt, zW, zF, zRun, zRud, yT, sole0, keel, camber,
    bulwark, BW_T, PLANK, free, railH: rail.h * (big ? 1.3 : 1), big,
    zOf, iOf, soleY, deckOf, deckY, sheerY, hb, bot, rise, deckBase,
    section: sectionDense, halfAt, deckHalf, innerAt, innerTable, stem: stemPts,
    camberAt: (z, x) => { const h = deckHalf(z); return h > 0 ? camber * (1 - (x / h) ** 2) : 0; },
    ship,
  };
}
