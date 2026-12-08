// The lofted hull: one smooth surface through the sections of linesOf(), painted in bands that follow the sheer
// (a sheer strake, the topside strakes, a boot-top at the water, the bottom), with the stem, a transom, the keel,
// the deck of planks inside the bulwarks, the cap rail, and the rails or lifelines.
import { cross, norm } from '../geo.js';
import { breakDoorOf } from './plan.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Where along the dense section (by arc length) height y is crossed. */
function arcAt(pts, acc, y) {
  if (y >= pts[0][1]) return 0;
  for (let k = 1; k < pts.length; k++) {
    const ya = pts[k - 1][1], yb = pts[k][1];
    if (y <= ya && y >= yb) return acc[k - 1] + (acc[k] - acc[k - 1]) * (ya === yb ? 0 : (ya - y) / (ya - yb));
  }
  return acc[acc.length - 1];
}
function pointAt(pts, acc, s) {
  for (let k = 1; k < pts.length; k++) if (s <= acc[k] + 1e-9) { const t = acc[k] === acc[k - 1] ? 0 : (s - acc[k - 1]) / (acc[k] - acc[k - 1]); return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t]; }
  return pts[pts.length - 1].slice();
}

/** The hull's grid: stations along z, each a section of the same number of points, banded; and the band of each segment. */
export function hullGrid(L, { fine = 1 } = {}) {
  const NS = Math.max(28, Math.round((L.length / 0.32 + 10) * fine));
  const zs = [];
  for (let s = 0; s <= NS; s++) { const u = s / NS; zs.push(L.zBow + L.length * (0.6 * u + 0.4 * (0.5 - 0.5 * Math.cos(Math.PI * u)))); }
  zs[0] = L.zBow + 0.004;
  const midTop = L.sheerY(0);
  const yBT = 0.16 + 0.05 * (L.decks - 1);
  const strakes = clamp(Math.round((midTop - 0.16 - yBT) / 0.3), 1, 12);
  // (a tall side is broken by a band of another colour under the sheer, down to a rubbing strake: the wale)
  const nBand = strakes >= 4 ? clamp(Math.round(strakes * 0.3), 1, 3) : 0;
  const bands = ['trim'];
  for (let k = 0; k < strakes; k++) bands.push(k < nBand ? 'band' : k % 2 ? 'topB' : 'top');
  bands.push('boot');
  const NB = 8;
  for (let k = 0; k < NB; k++) bands.push('bottom');
  const rows = [];
  const stern = L.sternRake ?? 0;
  for (const z of zs) {
    const pts = L.section(z, 40);
    if (!pts) { rows.push(null); continue; }
    const acc = [0];
    for (let k = 1; k < pts.length; k++) acc.push(acc[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const top = pts[0][1];
    const marks = [0, arcAt(pts, acc, top - 0.16)];
    for (let k = 1; k <= strakes; k++) marks.push(arcAt(pts, acc, (top - 0.16) + ((yBT - (top - 0.16)) * k) / strakes));
    const sWL = arcAt(pts, acc, 0), sEnd = acc[acc.length - 1];
    marks.push(Math.max(marks[marks.length - 1], sWL));
    for (let k = 1; k <= NB; k++) marks.push(sWL + ((sEnd - sWL) * k) / NB);
    rows.push({ z, top, bottom: pts[pts.length - 1][1], p: marks.map((s) => pointAt(pts, acc, s)) });
  }
  void stern;
  return { zs, rows, bands, yBT, wale: nBand ? 1 + nBand : null };
}

export function drawHull(g, L, sol, { low = false } = {}) {
  const { rows, bands, wale } = hullGrid(L, { fine: low ? 0.7 : 1 });
  const transom = sol.stern !== 'canoe';
  const rakeT = sol.stern === 'transom' ? 0.24 : sol.stern === 'counter' ? 0.42 : 0;
  // points in 3D, with the transom's rake on the last row
  const P = rows.map((r, s) => r && r.p.map(([x, y]) => {
    let z = r.z;
    if (transom && s === rows.length - 1) z += rakeT * clamp((y - L.yT) / Math.max(0.2, r.top - L.yT), 0, 1);
    return [x, y, z];
  }));
  const M = bands.length;
  const nrm = (s, k) => {
    const a = P[Math.max(0, s - 1)] ?? P[s], b = P[Math.min(P.length - 1, s + 1)] ?? P[s];
    const ds = [b[k][0] - a[k][0], b[k][1] - a[k][1], b[k][2] - a[k][2]];
    // down the section: skip zero-length segments (bands that close where the hull is above the water)
    let k0 = k, k1 = k;
    const same = (u, v) => Math.abs(P[s][u][0] - P[s][v][0]) + Math.abs(P[s][u][1] - P[s][v][1]) < 1e-5;
    while (k0 > 0 && same(k0, k)) k0--;
    while (k1 < M && same(k1, k)) k1++;
    let dk = [P[s][k1][0] - P[s][k0][0], P[s][k1][1] - P[s][k0][1], P[s][k1][2] - P[s][k0][2]];
    if (Math.hypot(...dk) < 1e-6) dk = [0, -1, 0];
    let n = cross(ds, dk);
    if (Math.hypot(...n) < 1e-9) n = [1, 0, 0];
    n = norm(n);
    return n;
  };
  const N = P.map((row, s) => row && row.map((_, k) => nrm(s, k)));
  for (let s = 0; s + 1 < P.length; s++) {
    const A = P[s], Bp = P[s + 1];
    if (!A || !Bp) continue;
    for (let k = 0; k < M; k++) {
      const mat = bands[k];
      const a = A[k], b = Bp[k], c = Bp[k + 1], d = A[k + 1];
      const na = N[s][k], nb = N[s + 1][k], nc = N[s + 1][k + 1], nd = N[s][k + 1];
      g.triS(mat, a, b, c, na, nb, nc); g.triS(mat, a, c, d, na, nc, nd);
      const m = (p) => [-p[0], p[1], p[2]], mn = (n) => [-n[0], n[1], n[2]];
      g.triS(mat, m(a), m(c), m(b), mn(na), mn(nc), mn(nb)); g.triS(mat, m(a), m(d), m(c), mn(na), mn(nd), mn(nc));
    }
  }
  // the wale: a rubbing strake proud of the planking where the band under the sheer ends
  if (wale !== null) {
    for (let s = 0; s + 1 < P.length; s++) {
      const a = P[s]?.[wale], b = P[s + 1]?.[wale];
      if (!a || !b || a[0] < 0.08 || b[0] < 0.08) continue;
      for (const sd of [1, -1]) g.rod('trim', [sd * (a[0] + 0.035), a[1], a[2]], [sd * (b[0] + 0.035), b[1], b[2]], 0.055, 4);
    }
  }
  // the transom: a flat board closing the stern, in the topside colour with a trim band at the top
  // (its last section that has a hull: a stern too fine to have one at the very end closes on the one before)
  const last = transom ? [...P].reverse().find(Boolean) : null;
  if (transom && last) {
    const cy = (last[0][1] + last[M][1]) / 2, cz = (last[0][2] + last[M][2]) / 2;
    const n = norm([0, -rakeT, 1 * Math.max(0.2, last[0][1] - L.yT)]);
    for (let k = 0; k < M; k++) {
      const a = last[k], b = last[k + 1], mat = k === 0 ? 'trim' : 'transom';
      const c = [0, cy, cz];
      g.triS(mat, a, [-a[0], a[1], a[2]], [-b[0], b[1], b[2]], n, n, n);
      g.triS(mat, a, [-b[0], b[1], b[2]], b, n, n, n);
      void c;
    }
  }
  // the stem: a narrow post along the profile, from the stem head round the forefoot
  {
    const pts = L.stem.filter((p, k) => k % 2 === 0 || k === L.stem.length - 1);
    for (let k = 0; k + 1 < pts.length; k++) {
      const [za, ya] = pts[k], [zb, yb] = pts[k + 1];
      const w = 0.045;
      const fa = [-(yb - ya), (zb - za)], fl = Math.hypot(...fa) || 1;
      const ox = 0.035 * fa[0] / fl, oy = 0.035 * fa[1] / fl;   // a hair forward of the planking
      g.solid('trim', [
        [[w, ya, za], [w, yb, zb], [-w, yb, zb], [-w, ya, za]],
        [[w, ya - ox, za - oy], [w, yb - ox, zb - oy], [-w, yb - ox, zb - oy], [-w, ya - ox, za - oy]],
        [[w, ya, za], [w, yb, zb], [w, yb - ox, zb - oy], [w, ya - ox, za - oy]],
        [[-w, ya, za], [-w, yb, zb], [-w, yb - ox, zb - oy], [-w, ya - ox, za - oy]],
      ]);
    }
  }
  drawKeel(g, L);
}

/** The keel under the body: a fin from the forefoot to the rudder post, deep amidships, thick where it meets the hull. */
export function drawKeel(g, L) {
  const K = L.keel, lead = 0.8 + 0.12 * L.length, n = Math.max(10, Math.round((K.z1 - K.z0) / 0.4));
  const top = (z) => L.bot(z) + 0.04, bottom = (z) => {
    const y0 = L.bot(K.z0);
    return y0 + (K.bottom - y0) * Math.min(1, Math.pow(clamp((z - K.z0) / lead, 0, 1), 0.7));
  };
  const half = (z, atTop) => (atTop ? K.topHalf : K.half) * Math.min(1, ((z - K.z0) / 0.6) + 0.15);
  let prev = null;
  for (let s = 0; s <= n; s++) {
    const z = K.z0 + ((K.z1 - K.z0) * s) / n;
    const t = top(z), b = Math.min(bottom(z), t - 0.02), ht = half(z, true), hb = half(z, false);
    const cur = { z, t, b, ht, hb };
    if (prev) {
      for (const sd of [1, -1]) {
        const q = [[sd * prev.ht, prev.t, prev.z], [sd * cur.ht, cur.t, cur.z], [sd * cur.hb, cur.b, cur.z], [sd * prev.hb, prev.b, prev.z]];
        g.poly('bottom', sd > 0 ? q : [...q].reverse());
      }
      g.poly('keel', [[prev.hb, prev.b, prev.z], [cur.hb, cur.b, cur.z], [-cur.hb, cur.b, cur.z], [-prev.hb, prev.b, prev.z]].reverse());
    }
    prev = cur;
  }
  // the trailing edge: the rudder post
  g.poly('bottom', [[prev.ht, prev.t, prev.z], [prev.hb, prev.b, prev.z], [-prev.hb, prev.b, prev.z], [-prev.ht, prev.t, prev.z]].reverse());
}

/** Plank columns across the deck, fixed in x (each a plank's width), clipped to the deck's edge at each end. */
const PLANK_W = 0.2;

/**
 * The deck of each station (stations of one height join), planked fore and aft, with holes cut where a way goes
 * below; the inside of the bulwarks; the cap rail; and steps up where a raised deck begins.
 */
export function drawDeck(g, L, sol, holes, { low = false } = {}) {
  const S = sol.stations;
  const z0 = L.zBow + 0.02, z1 = L.zStern - 0.02;
  // slices along z: every 0.25 m, the station edges and the holes' ends
  const cuts = new Set();
  for (let z = z0; z < z1; z += 0.25) cuts.add(+z.toFixed(4));
  cuts.add(+z1.toFixed(4));
  for (let i = sol.i0; i <= sol.i1; i++) { const e = L.zOf(i) + 0.9; if (e > z0 && e < z1) cuts.add(+e.toFixed(4)); }
  for (const h of holes) { cuts.add(+h.z0.toFixed(4)); cuts.add(+h.z1.toFixed(4)); }
  const zz = [...cuts].sort((a, b) => a - b);
  const maxH = Math.max(...zz.map((z) => L.deckHalf(z)));
  const cols = [];
  for (let x = PLANK_W / 2; x < maxH + PLANK_W; x += PLANK_W) cols.push([x - PLANK_W, x]);
  // the columns cover [-maxH, maxH] as [−PLANK_W/2, PLANK_W/2], then outwards on each side
  const columns = [[-PLANK_W / 2, PLANK_W / 2]];
  for (let x = PLANK_W / 2; x < maxH; x += PLANK_W) { columns.push([x, x + PLANK_W]); columns.push([-x - PLANK_W, -x]); }
  for (let s = 0; s + 1 < zz.length; s++) {
    const za = zz[s], zb = zz[s + 1], zm = (za + zb) / 2;
    if (zb - za < 1e-4) continue;
    const i = L.iOf(zm), base = L.deckOf(S[Math.max(sol.i0, Math.min(sol.i1, i))].top);
    const ha = L.deckHalf(za), hbb = L.deckHalf(zb);
    if (ha < 0.03 && hbb < 0.03) continue;
    const y = (z, x, h) => base + L.rise(z) + (h > 0 ? L.camber * (1 - Math.min(1, (x / h) ** 2)) : 0);
    columns.forEach(([xa, xb], c) => {
      const xm = (xa + xb) / 2;
      if (holes.some((hh) => zm > hh.z0 && zm < hh.z1 && Math.abs(xm - (hh.x ?? 0)) < hh.half)) return;
      const ca = [Math.max(xa, -ha), Math.min(xb, ha)], cb = [Math.max(xb > 0 ? xa : xa, -hbb), Math.min(xb, hbb)];
      const okA = ca[1] > ca[0], okB = cb[1] > cb[0];
      if (!okA && !okB) return;
      const mat = Math.round(Math.abs(xm) / PLANK_W) % 2 ? 'deckB' : 'deck';
      const edge = (h, x) => clamp(x, -h, h);
      const pa0 = [okA ? ca[0] : edge(ha, xm), 0, za], pa1 = [okA ? ca[1] : edge(ha, xm), 0, za];
      const pb0 = [okB ? cb[0] : edge(hbb, xm), 0, zb], pb1 = [okB ? cb[1] : edge(hbb, xm), 0, zb];
      for (const p of [pa0, pa1]) p[1] = y(za, p[0], ha);
      for (const p of [pb0, pb1]) p[1] = y(zb, p[0], hbb);
      g.poly(mat, [pa0, pb0, pb1, pa1].filter((p, k, arr) => k === 0 || Math.hypot(p[0] - arr[k - 1][0], p[2] - arr[k - 1][2]) > 1e-6));
    });
    void cols;
  }
  // the rims of the holes: a coaming round each way below
  for (const h of holes) {
    const yb = L.deckY((h.z0 + h.z1) / 2), c = h.coaming ?? 0.2, t = 0.06;
    if (!(c > 0)) continue;
    g.frame([h.x ?? 0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    g.box('trim', -h.half - t, yb - 0.04, h.z0 - t, h.half + t, yb + c, h.z0);
    g.box('trim', -h.half - t, yb - 0.04, h.z1, h.half + t, yb + c, h.z1 + t);
    g.box('trim', -h.half - t, yb - 0.04, h.z0, -h.half, yb + c, h.z1);
    g.box('trim', h.half, yb - 0.04, h.z0, h.half + t, yb + c, h.z1);
  }
  // the faces where a raised deck begins
  for (let i = sol.i1; i > sol.i0; i--) {
    const a = S[i], b = S[i - 1];
    if (a.top === b.top) continue;
    const ze = L.zOf(i) + 0.9, lo = Math.min(L.deckOf(a.top), L.deckOf(b.top)) + L.rise(ze), hi = Math.max(L.deckOf(a.top), L.deckOf(b.top)) + L.rise(ze);
    const h = L.deckHalf(ze) + 0.02, n = a.top > b.top ? 1 : -1;
    // a door in it, into the room under the raised deck (settle.js puts one where nothing else reaches that room)
    const dd = sol.doors.find((d) => d.break && ((d.i === i && d.toward === -1) || (d.i === i - 1 && d.toward === 1)));
    const bd = dd ? breakDoorOf(L, sol, dd) : null;
    const face = (xa, xb, ya, yb) => { if (xb - xa < 0.01 || yb - ya < 0.01) return; const q = [[xa, ya, ze], [xb, ya, ze], [xb, yb, ze], [xa, yb, ze]]; g.poly('house', n > 0 ? q : [...q].reverse()); };
    if (!bd) face(-h, h, lo, hi + L.camber);
    else {
      const d0 = bd.x - 0.4, d1 = bd.x + 0.4;
      face(-h, d0, lo, hi + L.camber); face(d1, h, lo, hi + L.camber);
      face(d0, d1, lo, bd.y); face(d0, d1, bd.top, hi + L.camber);
      // its frame, and the door standing open against the face
      const zf = ze + n * 0.03;
      g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      for (const sx of [d0, d1]) g.box('trimH', sx - 0.05, bd.y, Math.min(ze, zf), sx + 0.05, bd.top + 0.05, Math.max(ze, zf) + 0.02);
      g.box('trimH', d0 - 0.05, bd.top, Math.min(ze, zf), d1 + 0.05, bd.top + 0.07, Math.max(ze, zf) + 0.02);
      // (inside, where the room's floor lies lower than the sill: two steps down to it)
      if (lo - bd.y > 0.12) for (const [k, top] of [[0, lo], [1, bd.y + (lo - bd.y) / 2]]) {
        const za = ze + bd.dir * (0.04 + k * 0.22), zb = ze + bd.dir * (0.26 + k * 0.22);
        g.box('trimH', d0 + 0.02, bd.y, Math.min(za, zb), d1 - 0.02, top, Math.max(za, zb));
      }
      if (!low) g.box('door', d1 + 0.05, bd.y + 0.02, Math.min(ze + n * 0.04, ze + n * 0.08), d1 + 0.83, bd.top - 0.03, Math.max(ze + n * 0.04, ze + n * 0.08));
    }
    // a rail along the raised deck's edge
    const yr = hi + 0.9;
    g.rod('woodL', [-h + 0.1, yr, ze + 0.06 * n], [h - 0.1, yr, ze + 0.06 * n], 0.035, 5);
    for (let x = -h + 0.15; x <= h - 0.1; x += 0.45) g.rod('woodL', [x, hi, ze + 0.06 * n], [x, yr, ze + 0.06 * n], 0.025, 4);
  }
  drawBulwarks(g, L, sol, { low });
}

/** Where one boards: an opening in the bulwark (a gangway door) or in the rail, on each side at the widest station. */
export function boardingOf(L, sol) {
  // (the mending chose it where the deck is joined to the wheel's: settle.js)
  if (sol.boardI !== undefined && sol.boardI >= sol.i0 && sol.boardI <= sol.i1) return [{ z: L.zOf(sol.boardI), half: 0.42 }];
  let best = null, bw = -1;
  for (let i = sol.i1 - 1; i >= sol.i0 + 1; i--) { const z = L.zOf(i), w = L.deckHalf(z); if (w > bw + 0.02) { bw = w; best = z; } }
  if (best === null) best = 0;
  // a station whose deck is free of a house is better
  return [{ z: best, half: 0.42 }];
}

/** The inside of the bulwarks, the cap rail along the sheer, and rails or lifelines above a low toe rail. */
export function drawBulwarks(g, L, sol, { low = false } = {}) {
  const gaps = boardingOf(L, sol);
  const inGap = (z) => gaps.some((q) => Math.abs(z - q.z) < q.half);
  const z0 = L.zBow + 0.05, z1 = L.zStern - 0.02, n = Math.max(24, Math.round((z1 - z0) / 0.25));
  const at = (s) => z0 + ((z1 - z0) * s) / n;
  for (const sd of [1, -1]) {
    for (let s = 0; s < n; s++) {
      const za = at(s), zb = at(s + 1);
      const ha = L.hb(za), hb2 = L.hb(zb), ta = L.sheerY(za), tb = L.sheerY(zb), da = L.deckY(za), db = L.deckY(zb);
      const ia = Math.max(0, L.halfAt(za, Math.min(da, ta - 0.01)) - L.BW_T), ib = Math.max(0, L.halfAt(zb, Math.min(db, tb - 0.01)) - L.BW_T);
      const gap = sol.rail === 'bulwark' && L.bulwark > 0.5 && inGap((za + zb) / 2);
      // the bulwark's inner face, deck to sheer
      if (ta > da + 0.02 || tb > db + 0.02) {
        const q = [[sd * ia, da, za], [sd * ib, db, zb], [sd * (hb2 - L.BW_T), tb, zb], [sd * (ha - L.BW_T), ta, za]];
        g.poly(gap ? 'gate' : 'bulwarkIn', sd > 0 ? [...q].reverse() : q);
      }
      // the cap rail: a flat strip along the sheer, a little proud of the hull, and its outer edge
      const cA = [sd * (ha + 0.035), ta + 0.045, za], cB = [sd * (hb2 + 0.035), tb + 0.045, zb], iA = [sd * (ha - L.BW_T - 0.03), ta + 0.045, za], iB = [sd * (hb2 - L.BW_T - 0.03), tb + 0.045, zb];
      const capQ = [cA, cB, iB, iA];
      g.poly('cap', sd > 0 ? capQ : [...capQ].reverse());
      const lA = [sd * (ha + 0.035), ta - 0.03, za], lB = [sd * (hb2 + 0.035), tb - 0.03, zb];
      const edgeQ = [lA, lB, cB, cA];
      g.poly('cap', sd > 0 ? edgeQ : [...edgeQ].reverse());
      const inQ = [iA, iB, [iB[0], tb - 0.01, zb], [iA[0], ta - 0.01, za]];
      g.poly('cap', sd > 0 ? inQ : [...inQ].reverse());
    }
    // a rail on turned posts, or wire on stanchions, above a low toe rail; open at the boarding gap
    if (sol.rail !== 'bulwark') {
      const H = L.railH, wire = sol.rail === 'lifelines';
      const posts = [];
      for (let z = z0 + 0.35; z < z1 - 0.15; z += wire ? 1.15 : 0.6) posts.push(z);
      posts.push(z1 - 0.12);
      let prevTop = null;
      for (const z of posts) {
        const x = sd * Math.max(0.05, L.hb(z) - L.BW_T - 0.05), y0 = L.sheerY(z), top = [x, L.deckY(z) + H, z];
        if (inGap(z)) { prevTop = null; continue; }
        if (wire) g.rod('metal', [x, y0, z], top, 0.022, 5);
        else { g.rod('woodL', [x, y0, z], top, 0.03, 5); }
        if (prevTop && !inGap((prevTop[2] + z) / 2)) {
          if (wire) { g.rod('wire', prevTop, top, 0.008, 3); g.rod('wire', [prevTop[0], prevTop[1] - H * 0.45, prevTop[2]], [top[0], top[1] - H * 0.45, top[2]], 0.008, 3); }
          else g.rod('cap', prevTop, top, 0.04, 5);
        }
        prevTop = top;
      }
    }
  }
  // the bow and stern pulpits of a boat on lifelines, a taffrail across a transom
  if (sol.rail === 'lifelines') {
    const zb = L.zBow + 0.6, y = L.deckY(zb) + L.railH, x = Math.max(0.12, L.hb(zb) - 0.12);
    g.rod('metal', [-x, y, zb], [0, y, L.zBow + 0.2], 0.022, 5); g.rod('metal', [x, y, zb], [0, y, L.zBow + 0.2], 0.022, 5);
  }
  void low;
}
