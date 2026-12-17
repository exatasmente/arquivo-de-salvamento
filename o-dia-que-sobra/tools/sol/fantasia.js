// The replica of the Sol's mascot costume in the old storeroom (stage 4, part 6): the model the new picture draws where the 1998 mode
// keeps the cardboard standee (scenes/posto.js, the depot). Built by code in this page and written by tools/sol/fantasia.mjs into
// assets/patio/fantasia.glb (the apron's set, models/patio: placed in the world's frame, loaded all or nothing with the rest).
//
//  - The head is the very head Valdir wears (models/sol dressSol, on the same figure), as `replica`: whole, dusty, water-stained, its
//    net uncut, no teeth behind it; only the dark of the mouth's backing shows through the mesh. Its rays are the same foam rays,
//    gone limp and grey with dust on top, none of them torn.
//  - The jumpsuit hangs empty on a costume stand: a steel pole on three feet, a wooden shoulder hanger, a padded rest at the top
//    that the head sits on (a hand's width of bare pole between the collar and the rim: nobody inside). Foam-padded ochre cloth, the
//    folds of something empty, the zip open down the back (the dark lining inside), gloves in the cuffs, the big foam shoes on the
//    floor under the legs. No rays on the suit. Dust on all that faces up, a tide line where the legs drank from a wet floor.
//  - Nothing here reads a clock or an unseeded random number: the same bytes every time.
//
//   window.__fant.ready -> true when built
//   window.__fant.nodes() -> { nodes: [{ name, map, position, normal, uv, color, index, count }], images: [{ name, mime, data }], tris }
//                            (arrays as base64; positions in the world's frame; images as data URLs)
//   window.__fant.preview({ yaw, pitch, dist, fov, at, w, h, lamp }) -> data URL     the costume alone, in a lit test room
import * as THREE from 'three';
import { createRender } from '../../src/render.js';
import { buildCustomer } from '../../src/models/customer.js';
import { loadClientes } from '../../src/models/clientes/index.js';
import { dressSol, VALDIR_BODY } from '../../src/models/sol/index.js';

/** Where the standee stands in scenes/posto.js (the depot): the costume takes its place and its turn (its front toward the camera). */
export const AT = { x: 22.5, z: 15.4, ry: 2.8 };
const SEED = 1998;

// ---------------------------------------------------------------------------------------------------- small maths
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c, d, t) => [lerp(c[0], d[0], t), lerp(c[1], d[1], t), lerp(c[2], d[2], t)];
const scale3 = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
function hash(a, b, s) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul((s | 0) + 1, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
/** Value noise in [0, 1]; with `per`, it repeats every `per` cells (the tiling texture). */
function vnoise(x, y, s, per = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const w = (i) => (per ? ((i % per) + per) % per : i);
  const a = hash(w(xi), w(yi), s), b = hash(w(xi + 1), w(yi), s), c = hash(w(xi), w(yi + 1), s), d = hash(w(xi + 1), w(yi + 1), s);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Catmull-Rom through points, at u in [0, n - 1]. */
function spline(P, u) {
  const n = P.length, i = Math.max(0, Math.min(n - 2, Math.floor(u))), t = u - i;
  const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(n - 1, i + 2)];
  return p1.map((_, k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t));
}
const S = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), 2 / p);   // (a superellipse's coordinate)

// ---------------------------------------------------------------------------------------------------- colours
const SUIT = [0.7, 0.48, 0.15];            // the ochre-yellow cloth (a shade under the head's, dyed in another lot)
const TRIM = [0.5, 0.27, 0.11];             // the orange-brown bands at the collar and the cuffs
const LINING = [0.15, 0.125, 0.1];          // the dark lining inside
const GLOVE = [0.84, 0.8, 0.68];            // the gloves, white gone yellow
const SHOE = [0.5, 0.25, 0.085];            // the foam shoes, orange-brown felt
const SOLE = [0.16, 0.145, 0.13];
const DUST = [0.6, 0.57, 0.5];
const STEEL = [0.5, 0.51, 0.52], IRON = [0.22, 0.22, 0.23], WOOD = [0.43, 0.29, 0.16], PAD = [0.27, 0.26, 0.25];
/** Dust settled on what faces up, in drifts; and the years' fading toward grey. */
function aged(c, n, p, k = 1) {
  const up = n[1], drift = vnoise(p[0] * 31 + p[2] * 17, p[1] * 29, 91);
  const a = clamp01((0.07 + 0.45 * smooth(0.3, 0.95, up)) * (0.6 + 0.7 * drift)) * k;
  let out = mix(c, DUST, a);
  const l = (out[0] + out[1] + out[2]) / 3;
  return mix(out, [l * 1.02, l * 0.98, l * 0.86], 0.13);
}

// ---------------------------------------------------------------------------------------------------- pieces
const pieces = new Map();   // name -> { map, pos, nrm, uv, col, idx }
function piece(name, map = null) {
  if (!pieces.has(name)) pieces.set(name, { name, map, pos: [], nrm: [], uv: [], col: [], idx: [] });
  return pieces.get(name);
}

/**
 * A surface from a grid of points (R rows x C columns, row-major; `wrap` closes the rows round). Normals from the grid, away from
 * `ref(r)` (a point inside, per row); uv by arc length (metres / tile); colour by `col(r, c, p, n)`. `inner`: a lining `thick` inside,
 * the open boundaries closed by a band (`edges`: 'top' | 'bottom' | 'sides').
 */
function surface(pc, P, R, C, { wrap = false, ref, col, tile = 0.25, inner = null, edges = [], disp = null }) {
  const at = (r, c) => P[r * C + (wrap ? ((c % C) + C) % C : c)];
  const normals = (Q) => {
    const N = new Array(R * C);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const g = (rr, cc) => Q[rr * C + (wrap ? ((cc % C) + C) % C : cc)];
      const cl = wrap ? c - 1 : Math.max(0, c - 1), cr = wrap ? c + 1 : Math.min(C - 1, c + 1), ru = Math.max(0, r - 1), rd = Math.min(R - 1, r + 1);
      let n = cross(sub(g(r, cr), g(r, cl)), sub(g(rd, c), g(ru, c)));
      const out = sub(Q[r * C + c], ref(r, c));
      if (Math.hypot(...n) < 1e-12) n = out;
      n = norm(n); if (dot(n, out) < 0) n = mul(n, -1);
      N[r * C + c] = n;
    }
    return N;
  };
  let N = normals(P);
  if (disp) { P = P.map((p, k) => add(p, mul(N[k], disp(Math.floor(k / C), k % C, p, N[k])))); N = normals(P); }
  const Cout = wrap ? C + 1 : C;
  // uv: u along each row, v down each column, in metres over the tile
  const U = new Float64Array(R * Cout), V = new Float64Array(R * Cout);
  for (let r = 0; r < R; r++) { let s = 0; for (let c = 0; c < Cout; c++) { if (c) s += Math.hypot(...sub(at(r, c), at(r, c - 1))); U[r * Cout + c] = s / tile; } }
  for (let c = 0; c < Cout; c++) { let s = 0; for (let r = 0; r < R; r++) { if (r) s += Math.hypot(...sub(at(r, c), at(r - 1, c))); V[r * Cout + c] = s / tile; } }
  const emit = (Q, NN, flip, colOf) => {
    const v0 = pc.pos.length / 3;
    for (let r = 0; r < R; r++) for (let c = 0; c < Cout; c++) {
      const k = r * C + (c % C), p = Q[k], n = flip ? mul(NN[k], -1) : NN[k];
      pc.pos.push(...p); pc.nrm.push(...n); pc.uv.push(U[r * Cout + c], V[r * Cout + c]); pc.col.push(...colOf(r, c % C, p, NN[k]));
    }
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < Cout - 1; c++) {
      const a = v0 + r * Cout + c, b = a + 1, d = a + Cout, e = d + 1;
      // the winding that faces the way the normals do
      const pa = Q[r * C + (c % C)], pb = Q[r * C + ((c + 1) % C)], pd = Q[(r + 1) * C + (c % C)];
      const g = cross(sub(pd, pa), sub(pb, pa)), nn = add(add(NN[r * C + (c % C)], NN[r * C + ((c + 1) % C)]), NN[(r + 1) * C + (c % C)]);
      const front = (dot(g, nn) >= 0) !== flip;
      if (front) pc.idx.push(a, d, b, b, d, e); else pc.idx.push(a, b, d, b, e, d);
    }
  };
  emit(P, N, false, col);
  if (inner) {
    const Q = P.map((p, k) => sub(p, mul(N[k], inner.thick)));
    emit(Q, N, true, (r, c, p, n) => inner.col(r, c, p, n));
    // the bands that close the cloth's cut edges (both faces: it is thin)
    const band = (list) => {
      for (let i = 0; i + 1 < list.length; i++) {
        const [k0, k1] = [list[i], list[i + 1]], A = P[k0], B = P[k1], A2 = Q[k0], B2 = Q[k1];
        const out = norm(cross(sub(B, A), N[k0]));
        const c0 = inner.edge ?? scale3(LINING, 1.6);
        for (const s of [1, -1]) {
          const v0 = pc.pos.length / 3, n = mul(out, s);
          for (const p of [A, B, A2, B2]) { pc.pos.push(...p); pc.nrm.push(...n); pc.uv.push(0, 0); pc.col.push(...c0); }
          if (s > 0) pc.idx.push(v0, v0 + 2, v0 + 1, v0 + 1, v0 + 2, v0 + 3); else pc.idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
        }
      }
    };
    if (edges.includes('top')) band(Array.from({ length: wrap ? C + 1 : C }, (_, c) => c % C));
    if (edges.includes('bottom')) band(Array.from({ length: wrap ? C + 1 : C }, (_, c) => (R - 1) * C + (c % C)));
    if (edges.includes('sides') && !wrap) { band(Array.from({ length: R }, (_, r) => r * C)); band(Array.from({ length: R }, (_, r) => r * C + C - 1)); }
  }
  return { P, N };
}

/** A tube along a spline (control points), rings of `cols` round it: `ring(s)` -> { a, b, p } (half sizes along the frame's N and B,
 *  the superellipse's power); B starts along `side` (moved along the tube by parallel transport). Ends closed with `tip`. */
function tube(pc, ctrl, rows, cols, { ring, side = [0, 0, 1], wobble = null, twist = null, col, disp = null, tile = 0.25, closeEnd = false, closeStart = false, inner = null, edges = [] }) {
  const n = ctrl.length - 1, C = [], T = [];
  for (let r = 0; r < rows; r++) {
    const u = (n * r) / (rows - 1); let c = spline(ctrl, u);
    if (wobble) c = add(c, wobble(r / (rows - 1), c));
    C.push(c);
  }
  for (let r = 0; r < rows; r++) T.push(norm(sub(C[Math.min(rows - 1, r + 1)], C[Math.max(0, r - 1)])));
  const P = [];
  let B = norm(sub(side, mul(T[0], dot(side, T[0]))));
  for (let r = 0; r < rows; r++) {
    if (r) { B = sub(B, mul(T[r], dot(B, T[r]))); B = norm(B); }
    const s = r / (rows - 1), tw = twist ? twist(s) : 0, B0 = B, N0 = cross(B, T[r]);
    const Bt = add(mul(B0, Math.cos(tw)), mul(N0, Math.sin(tw))), Nn = cross(Bt, T[r]), { a, b, p = 2 } = ring(s, C[r]);
    let k = 1;
    if (closeEnd && s > 0.8) k = Math.sqrt(clamp01(1 - ((s - 0.8) / 0.2) ** 2)) * 0.97 + 0.03;
    if (closeStart && s < 0.2) k = Math.min(k, Math.sqrt(clamp01(1 - ((0.2 - s) / 0.2) ** 2)) * 0.97 + 0.03);
    for (let c = 0; c < cols; c++) {
      const th = (2 * Math.PI * c) / cols, x = a * k * S(Math.sin(th), p), z = b * k * S(Math.cos(th), p);
      P.push(add(C[r], add(mul(Nn, x), mul(Bt, z))));
    }
  }
  return surface(pc, P, rows, cols, { wrap: true, ref: (r) => C[r], col, disp, tile, inner, edges });
}

/** A box (a stand's foot), centre, half sizes, turned by `ry`, flat-shaded. */
function box(pc, c, h, ry, colOf) {
  const cs = Math.cos(ry), sn = Math.sin(ry), tr = (x, y, z) => [c[0] + x * cs + z * sn, c[1] + y, c[2] - x * sn + z * cs];
  const F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
  for (const [nn, u, v] of F) {
    if (nn[1] < 0) continue;   // (the underside on the floor)
    const v0 = pc.pos.length / 3, n = norm(tr(...nn).map((x, i) => x - c[i]));
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const l = [0, 1, 2].map((i) => nn[i] * h[i] + u[i] * su * h[i] + v[i] * sv * h[i]);
      const p = tr(l[0], l[1], l[2]); pc.pos.push(...p); pc.nrm.push(...n); pc.uv.push(0, 0); pc.col.push(...colOf(p, n));
    }
    const a = pc.pos.length / 3 - 4, A = pc.pos.slice(a * 3, a * 3 + 3), Bp = pc.pos.slice(a * 3 + 3, a * 3 + 6), Cp = pc.pos.slice(a * 3 + 6, a * 3 + 9);
    if (dot(cross(sub(Bp, A), sub(Cp, A)), n) >= 0) pc.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); else pc.idx.push(v0, v0 + 2, v0 + 1, v0, v0 + 3, v0 + 2);
  }
}

// ---------------------------------------------------------------------------------------------------- the suit (local frame: the pole
// on the floor at the origin, +z the costume's front, y up)
const HANGER_Y = 1.39, COLLAR_Y = 1.445, ZIP_END = 0.93;
function buildSuit() {
  const pc = piece('fantasia-macacao', 'fleece');
  // ---- the torso: a bag of padded cloth hanging from the hanger's ends; rows down from the collar, columns from the zip's left
  // edge round the front to its right edge (the zip open down to ZIP_END, closed below it)
  const PROF = [   // y, half width, half depth, the front's push (the foam belly)
    [COLLAR_Y, 0.07, 0.058, 0], [1.43, 0.082, 0.06, 0], [1.405, 0.14, 0.048, 0], [1.38, 0.188, 0.042, 0], [1.355, 0.21, 0.042, 0],
    [1.3, 0.218, 0.044, 0.002], [1.22, 0.22, 0.05, 0.005], [1.12, 0.21, 0.058, 0.01], [1.02, 0.205, 0.072, 0.016], [0.95, 0.21, 0.08, 0.018],
    [0.88, 0.214, 0.074, 0.012], [0.82, 0.2, 0.064, 0.006], [0.775, 0.155, 0.054, 0.002], [0.748, 0.09, 0.042, 0], [0.734, 0.03, 0.024, 0]];
  const R = 34, Cn = 36, P = [], rowY = [], rowZ = [];
  for (let r = 0; r < R; r++) {
    const [y, a, b, zf] = spline(PROF, ((PROF.length - 1) * r) / (R - 1));
    const open = smooth(ZIP_END, ZIP_END + 0.2, y) * 0.05 + smooth(1.3, COLLAR_Y, y) * 0.03;   // the zip's opening, its half width (m)
    const th0 = open / Math.max(0.03, a);
    rowY.push(y); rowZ.push(zf);
    for (let c = 0; c < Cn; c++) {
      const u = c / (Cn - 1), th = Math.PI + th0 + u * (2 * Math.PI - 2 * th0);
      let yy = y;
      if (r < 4) yy -= (0.034 * Math.max(0, Math.cos(th)) ** 2) * (1 - r / 4);   // (the front of the empty collar droops)
      P.push([a * S(Math.sin(th), 2.6), yy, zf + b * S(Math.cos(th), 2.6)]);
    }
  }
  const foldsOf = (r, c, p) => {
    const y = rowY[r], u = c / (Cn - 1), th = Math.PI + u * 2 * Math.PI, front = Math.max(0, Math.cos(th)), ax = Math.abs(p[0]);
    let d = 0;
    // the drape: soft vertical folds, more of them and deeper toward the bottom
    const amp = (0.005 + 0.017 * smooth(1.36, 0.9, y)) * smooth(COLLAR_Y, 1.38, y);
    const fold = (x) => 2 * Math.abs(Math.sin(x)) - 1;        // (round ridges, sharp valleys: cloth hanging)
    d += amp * (0.65 * fold(th * 2.5 + 1.3 + 0.9 * Math.sin(y * 4.3)) + 0.35 * fold(th * 4.5 + 4.1 + 2.2 * y));
    // the cowl under the empty collar: U folds across the chest
    for (let k = 0; k < 3; k++) {
      const yc = 1.372 - k * 0.04 - 0.05 * Math.max(0, 1 - (p[0] / 0.21) ** 2);
      d += 0.008 * (1 - 0.3 * k) * Math.exp(-(((y - yc) / 0.0095) ** 2)) * front ** 1.5 * smooth(0.22, 0.12, ax);
    }
    // from each end of the hanger, the cloth's weight pulls two folds down toward the middle (front and back)
    for (const sd of [-1, 1]) for (const [x0, y0, x1, y1] of [[0.21, 1.37, 0.06, 1.12], [0.2, 1.33, 0.12, 1.02]]) {
      const ax0 = sd * x0, ax1 = sd * x1, dx = ax1 - ax0, dy = y1 - y0, t = clamp01(((p[0] - ax0) * dx + (y - y0) * dy) / (dx * dx + dy * dy));
      const dl = Math.hypot(p[0] - ax0 - dx * t, y - y0 - dy * t);
      d += 0.014 * Math.exp(-((dl / 0.013) ** 2)) * (1 - 0.5 * t);
    }
    // above the crotch the empty cloth buckles
    d += 0.011 * Math.sin(y * (2 * Math.PI / 0.065) + th * 1.2 + 0.6 * Math.sin(th * 3)) * smooth(1.04, 0.92, y) * smooth(0.77, 0.86, y);
    // the zip's edges fall open a little
    const edge = Math.max(smooth(0.08, 0, u), smooth(0.92, 1, u)) * smooth(ZIP_END, ZIP_END + 0.12, y);
    d += 0.012 * edge;
    return d;
  };
  const F = new Map();
  const stains = [[0.12, 1.05, 1, 0.05], [-0.08, 0.86, 1, 0.04], [0.16, 1.22, -1, 0.035], [-0.15, 0.98, -1, 0.05]];   // x, y, front(1)/back(-1), radius
  const torsoCol = (r, c, p, n) => {
    const y = rowY[r], u = c / (Cn - 1), d = F.get(r * Cn + c) ?? 0;
    let k = (0.9 + 0.12 * vnoise(p[0] * 40, y * 40, 3)) * (0.7 + 0.3 * clamp01(0.5 + d / 0.018));
    k *= 1 - 0.28 * smooth(0.86, 0.74, y);                                      // (the crotch, in the legs' shade)
    k *= 1 - 0.14 * smooth(0.2, 0.25, Math.abs(p[0])) * smooth(1.36, 1.25, y);   // (under the arms)
    let cc = r < 2 ? TRIM : SUIT;
    // the zip: a dark tape along each edge, its teeth a grey line
    const zipped = y > ZIP_END - 0.005;
    if (zipped && (u < 0.035 || u > 0.965)) cc = u < 0.017 || u > 0.983 ? [0.48, 0.46, 0.42] : [0.2, 0.17, 0.14];
    else if (!zipped && Math.abs(u - 0.5) > 0.47 && y > ZIP_END - 0.03) cc = [0.36, 0.34, 0.3];   // (the slider, at the end of the opening)
    cc = scale3(cc, k);
    for (const [sx, sy, sf, sr] of stains) {
      if (Math.sign(p[2] - rowZ[r]) !== sf) continue;
      const dd = Math.hypot(p[0] - sx, y - sy) / sr * (1 + 0.3 * (vnoise(p[0] * 60, y * 60, 9) - 0.5)); if (dd > 1.1) continue;
      cc = scale3(cc, 1 - 0.12 * (1 - smooth(0.5, 1, dd)) - 0.16 * smooth(0.8, 0.95, dd) * (1 - smooth(0.98, 1.1, dd)));
    }
    return aged(cc, n, p);
  };
  const ref = (r) => [0, rowY[r], rowZ[r]];
  const lin = (r, c, p) => scale3(LINING, 0.9 + 0.2 * vnoise(p[0] * 30, p[1] * 30, 5));
  surface(pc, P, R, Cn, { ref, disp: (r, c, p) => { const d = foldsOf(r, c, p); F.set(r * Cn + c, d); return d; }, col: torsoCol,
    inner: { thick: 0.009, col: lin, edge: scale3(SUIT, 0.55) }, edges: ['top', 'sides'] });

  // ---- the sleeves: from inside the shoulder, out and down the sides, flat (empty), creased at the elbow, bunched at the glove
  for (const sd of [-1, 1]) {
    const fw = sd > 0 ? 0 : 1;   // (the figure's right sleeve hangs a little forward, its glove turned in)
    const ctrl = [[sd * 0.158, 1.33, 0], [sd * 0.2, 1.31, 0.0], [sd * 0.226, 1.23, 0.006 * sd], [sd * 0.232, 1.09, 0.014 + 0.01 * fw], [sd * (0.229 - 0.008 * fw), 0.96, 0.012 + 0.03 * fw], [sd * (0.226 - 0.012 * fw), 0.85, 0.03 + 0.045 * fw], [sd * (0.222 - 0.014 * fw), 0.765, 0.04 + 0.05 * fw]];
    tube(pc, ctrl, 22, 14, {
      ring: (s) => ({ a: lerp(0.04, 0.058, smooth(0, 0.18, s)) - 0.01 * smooth(0.5, 1, s) + 0.006 * Math.sin(s * 23 + sd), b: lerp(0.028, 0.02, s) + 0.01 * smooth(0.78, 1, s), p: 2.2 }),
      twist: (s) => sd * 0.5 * smooth(0.15, 1, s),
      wobble: (s) => [sd * 0.005 * Math.sin(s * 19) * smooth(0.7, 1, s), 0, 0],
      disp: (r, c, p) => {
        const s = r / 21, th = (2 * Math.PI * c) / 14;
        return 0.007 * Math.exp(-(((s - 0.55) / 0.05) ** 2)) * Math.sin(th * 2 + sd) + 0.008 * smooth(0.78, 0.95, s) * Math.sin(s * 60 + th * 1.5) + 0.004 * Math.sin(th * 4 + s * 7 + sd * 2);
      },
      col: (r, c, p, n) => { const s = r / 21; let cc = s > 0.9 ? TRIM : SUIT; cc = scale3(cc, (0.88 + 0.12 * vnoise(p[1] * 50, c, 7)) * (1 - 0.18 * smooth(0.3, 0, s))); return aged(cc, n, p); },
    });
  }

  // ---- the legs: down from inside the hips to the shoes, the empty cloth stacked in rings over them; a tide line from a wet floor
  const SHOES = [{ sd: -1, x: -0.13, z: 0.065, ry: -0.12 }, { sd: 1, x: 0.135, z: 0.07, ry: 0.21 }];
  for (const { sd, x: sx, z: sz } of SHOES) {
    const ctrl = [[sd * 0.1, 0.88, 0.012], [sd * 0.113, 0.7, 0.016], [sd * 0.124, 0.46, 0.02], [sx + sd * 0.002, 0.26, 0.022], [sx, 0.1, sz - 0.01]];
    tube(pc, ctrl, 30, 18, {
      ring: (s, c) => ({ a: lerp(0.1, 0.086, s) - 0.008 * Math.exp(-(((c[1] - 0.48) / 0.08) ** 2)) + 0.008 * smooth(0.25, 0.1, c[1]), b: lerp(0.042, 0.032, s) + 0.028 * smooth(0.3, 0.1, c[1]), p: 2.0 }),
      twist: (s) => sd * 0.35 * Math.sin(Math.PI * s),
      wobble: (s, c) => [0.009 * Math.sin(c[1] * (2 * Math.PI / 0.11) + sd) * smooth(0.36, 0.16, c[1]), 0, 0.006 * Math.cos(c[1] * 40) * smooth(0.36, 0.16, c[1])],
      disp: (r, c, p) => {
        const th = (2 * Math.PI * c) / 18, y = p[1];
        return 0.011 * smooth(0.34, 0.14, y) * Math.sin(y * (2 * Math.PI / 0.055) + 0.8 * Math.sin(th * 2 + sd)) + 0.009 * (2 * Math.abs(Math.sin(th * 2 + sd * 2 + y * 3)) - 1) * smooth(0.88, 0.45, y);
      },
      col: (r, c, p, n) => {
        const y = p[1], th = (2 * Math.PI * c) / 18;
        let cc = r >= 28 ? TRIM : SUIT, k = 0.88 + 0.12 * vnoise(y * 50, c, 11);
        k *= 1 - 0.2 * Math.max(0, -sd * n[0]);                          // (the inside of the leg, toward the other)
        const tide = 0.245 + 0.018 * Math.sin(th * 3 + sd * 1.7) + 0.01 * (vnoise(th * 3, sd, 13) - 0.5);
        if (y < tide) { cc = mix(cc, [0.4, 0.32, 0.2], 0.25); k *= 0.88; }
        if (Math.abs(y - tide) < 0.007) k *= 0.72;
        return aged(scale3(cc, k), n, p);
      },
    });
  }

  // ---- the gloves: tucked into the cuffs, hanging, deflated; three fat fingers and a thumb, curled a little toward the body
  const gl = piece('fantasia-luvas', 'fleece');
  for (const sd of [-1, 1]) {
    const fw = sd > 0 ? 0 : 1, cx = sd * (0.222 - 0.014 * fw), cz = 0.04 + 0.05 * fw;   // (at the cuff of each sleeve)
    const gcol = (tipAt) => (r, c, p, n) => {
      let cc = scale3(GLOVE, 0.9 + 0.1 * vnoise(p[1] * 80, p[2] * 80, 17));
      cc = mix(cc, [0.55, 0.5, 0.4], 0.5 * smooth(tipAt + 0.02, tipAt - 0.01, p[1]));   // (grime at the fingertips)
      return aged(cc, n, p, 0.8);
    };
    tube(gl, [[cx, 0.8, cz], [cx, 0.765, cz + 0.002], [cx, 0.728, cz + 0.004]], 5, 12, { ring: () => ({ a: 0.044, b: 0.03 }), col: gcol(0) });   // (the wrist)
    tube(gl, [[cx, 0.735, cz + 0.004], [cx + sd * 0.002, 0.7, cz + 0.008], [cx, 0.655, cz + 0.01], [cx - sd * 0.003, 0.624, cz + 0.012]], 9, 14, {
      ring: (s) => ({ a: 0.024 * (0.7 + 0.3 * Math.sin(Math.PI * Math.min(1, s * 1.2))), b: 0.052 * Math.sin(Math.PI * (0.18 + 0.82 * s) * 0.92) + 0.01, p: 2.4 }),
      closeEnd: true, side: [0, 0, 1], col: gcol(0.6),
      disp: (r, c) => -0.004 * Math.max(0, Math.cos((2 * Math.PI * c) / 14) ** 2 - 0.3) * Math.sin((Math.PI * r) / 8),   // (the flat sides sunk in)
    });
    for (const [fz, len] of [[-0.03, 0.062], [0.0, 0.07], [0.03, 0.064]]) {
      const x0 = cx - sd * 0.002, y0 = 0.64, z0 = cz + 0.01 + fz;
      tube(gl, [[x0, y0 + 0.012, z0], [x0 - sd * 0.003, y0 - len * 0.45, z0 + 0.004], [x0 - sd * 0.011, y0 - len * 0.85, z0 + 0.012], [x0 - sd * 0.018, y0 - len, z0 + 0.022]], 8, 8, {
        ring: () => ({ a: 0.0125, b: 0.0165 }), closeEnd: true, side: [0, 0, 1], col: gcol(y0 - len + 0.012),
      });
    }
    tube(gl, [[cx, 0.685, cz + 0.045], [cx, 0.664, cz + 0.066], [cx - sd * 0.006, 0.636, cz + 0.077]], 7, 8, { ring: () => ({ a: 0.012, b: 0.0155 }), closeEnd: true, side: [1, 0, 0], col: gcol(0.64) });
  }

  // ---- the shoes: big foam shoes on the floor, the toes swollen, a rubber sole; one turned out more than the other
  const sh = piece('fantasia-pes', 'fleece');
  for (const { x, z, ry } of SHOES) {
    const R2 = 14, C2 = 22, Q = [], cs = Math.cos(ry), sn = Math.sin(ry);
    const ctr = [0, 0.062, 0.035];
    for (let r = 0; r < R2; r++) {
      const ph = (Math.PI * (r + 0.5)) / R2;
      for (let c = 0; c < C2; c++) {
        const th = (2 * Math.PI * c) / C2, dx = Math.sin(ph) * Math.sin(th), dy = Math.cos(ph), dz = Math.sin(ph) * Math.cos(th);
        const fwd = dz > 0, rx = fwd ? 0.086 : 0.068, rz = fwd ? 0.168 : 0.098, ry2 = dy > 0 ? 0.058 + 0.014 * Math.max(0, dz) - 0.012 * Math.max(0, -dz) : 0.056;
        let lx = rx * S(dx, 2.5), ly = ctr[1] + ry2 * S(dy, 2.5), lz = ctr[2] + rz * S(dz, 2.5);
        ly = Math.max(ly, 0.003 + 0.006 * smooth(0.12, 0.2, lz) * smooth(-0.02, 0.0, lz));   // (the flat sole, the toe lifting off the floor)
        Q.push([x + lx * cs + lz * sn, ly, z - lx * sn + lz * cs]);
      }
    }
    surface(sh, Q, R2, C2, { wrap: true, ref: () => [x, ctr[1], z + ctr[2] * cs], col: (r, c, p, n) => {
      let cc = p[1] < 0.026 ? SOLE : SHOE, k = 0.88 + 0.12 * vnoise(p[0] * 60, p[2] * 60, 19);
      if (p[1] < 0.03 && p[1] > 0.022) k *= 0.7;
      return aged(scale3(cc, k), n, p, cc === SOLE ? 0.4 : 1);
    } });
  }

  // ---- the stand: three iron feet, a steel pole, the wooden hanger and its clamp, the padded rest the head sits on
  const st = piece('fantasia-suporte');
  const iron = (p, n) => aged(scale3(IRON, 0.9 + 0.15 * vnoise(p[0] * 20, p[2] * 20, 23)), n, p, 1.2);
  for (const [a, L] of [[0, 0.22], [Math.PI - 0.95, 0.3], [Math.PI + 0.95, 0.3]]) {
    box(st, [Math.sin(a) * L / 2, 0.016, Math.cos(a) * L / 2], [0.02, 0.014, L / 2], a, iron);
    box(st, [Math.sin(a) * (L - 0.015), 0.008, Math.cos(a) * (L - 0.015)], [0.024, 0.008, 0.02], a, (p, n) => aged(PAD, n, p, 0.6));
  }
  return { st, SHOES };
}
/** The pole, the hanger and the rest, once the head's height is known (the rest under the inside of its crown). */
function buildStand(st, restY) {
  const steel = (r, c, p, n) => aged(scale3(STEEL, 0.85 + 0.2 * vnoise(p[1] * 9, c, 29)), n, p, 0.9);
  tube(st, [[0, 0.03, 0], [0, restY - 0.03, 0]], 2, 8, { ring: () => ({ a: 0.0125, b: 0.0125 }), col: steel });
  tube(st, [[0, HANGER_Y - 0.022, 0], [0, HANGER_Y + 0.02, 0]], 2, 10, { ring: () => ({ a: 0.021, b: 0.021 }), col: steel, inner: { thick: 0.006, col: () => scale3(STEEL, 0.4) }, edges: ['top'] });
  const arch = Array.from({ length: 9 }, (_, i) => { const x = -0.19 + (0.38 * i) / 8; return [x, HANGER_Y + 0.006 - 0.028 * (x / 0.19) ** 2, 0]; });
  tube(st, arch, 17, 8, { ring: () => ({ a: 0.006, b: 0.017 }), side: [0, 1, 0], closeEnd: true, closeStart: true, col: (r, c, p, n) => aged(scale3(WOOD, 0.85 + 0.2 * vnoise(p[0] * 70, 1, 31)), n, p) });
  // the rest: a squat padded cylinder and its dome
  tube(st, [[0, restY - 0.035, 0], [0, restY - 0.012, 0], [0, restY, 0]], 3, 12, { ring: (s) => ({ a: 0.05 * (1 - 0.35 * s * s), b: 0.05 * (1 - 0.35 * s * s) }), closeEnd: true, col: (r, c, p, n) => aged(PAD, n, p) });
}

// ---------------------------------------------------------------------------------------------------- the head (Valdir's, as a replica)
const r = createRender(document.getElementById('c'), { mode: 'novo', tier: 'alto' });
await loadClientes();
function buildHead() {
  const cust = buildCustomer(r, {
    categoria: 'sobrenatural', roupa: 'frentista-antigo', sobrenatural: 'frentista-antigo', seed: SEED, castsShadow: false,
    acessorios: [], look: { height: 2.02, build: 'lean', skin: '#a89a86', hair: '#7e7c78', hairStyle: 'short' },
  }, { seed: SEED, dressLater: true });   // (the figure Valdir is: models/entity.js)
  const dress = cust.dressNow({ numbers: VALDIR_BODY, hair: 'raspado', beard: 'none', neck: { drop: -0.066, r: 9 }, shirt: { shade: 0.15, collar: true, buttons: true, pocket: true, hem: true, buckle: true, neckSkin: true }, abduct: 4 });
  const sol = dressSol(r, dress, { seed: SEED, replica: true });
  sol.setStage(1);
  cust.root.updateMatrixWorld(true);
  const socket = sol.mask.mesh.parent, inv = socket.matrixWorld.clone().invert();
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); socket.matrixWorld.decompose(pos, q, sc);
  const k = sc.x;
  // every piece in the socket's frame (the base body's: +z the face), at the figure's size
  const out = [];
  socket.traverse((o) => {
    if (!o.isMesh || o.visible === false) return;
    if (!['cabeca-mascote', 'cabeca-mascote-espuma', 'cabeca-mascote-borda', 'cabeca-mascote-furos', 'tela-boca', 'tela-olho', 'boca-fundo', 'raios'].some((n) => o.name.startsWith(n))) return;
    const m = inv.clone().multiply(o.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(m), g = o.geometry;
    const P = [], N = [], U = [], Cc = [], I = [];
    const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, ca = g.attributes.color, v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(m).multiplyScalar(k); P.push(v.x, v.y, v.z);
      if (na) { v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); } else N.push(0, 1, 0);
      U.push(ua ? ua.getX(i) : 0, ua ? ua.getY(i) : 0);
      if (ca) Cc.push(ca.getX(i), ca.getY(i), ca.getZ(i));
    }
    if (g.index) I.push(...g.index.array); else for (let i = 0; i < pa.count; i++) I.push(i);
    const mat = o.material, base = mat.uniforms?.uColor?.value ?? mat.color ?? new THREE.Color(1, 1, 1);
    out.push({ name: o.name, P, N, U, C: Cc.length ? Cc : null, I, base: [base.r, base.g, base.b], double: mat.side === THREE.DoubleSide });
  });
  return { out, sheet: sol.mask.texture.image, net: sol.mask.net.texture.image, scale: k, overall: sol.overall, quat: q.toArray().map((x) => +x.toFixed(4)) };
}

// ---------------------------------------------------------------------------------------------------- assembling
const RIM_Y = 1.478;                              // where the head's open bottom sits: a hand's width over the collar
const HEAD_TURN = { yaw: 0.32, roll: 0.075, pitch: 0.07 };   // (set down on its rest a little askew)
const built = (() => {
  const { st } = buildSuit();
  const H = buildHead();
  // the head's own measures: its open bottom, the inside of its crown
  let rimMin = Infinity, innerTop = -Infinity, cx = 0, cz = 0, n = 0;
  for (const p of H.out) {
    for (let i = 0; i < p.P.length; i += 3) {
      if (p.name === 'cabeca-mascote') { rimMin = Math.min(rimMin, p.P[i + 1]); cx += p.P[i]; cz += p.P[i + 2]; n++; }
      if (p.name === 'cabeca-mascote-espuma') innerTop = Math.max(innerTop, p.P[i + 1]);
    }
  }
  cx /= n; cz /= n;
  const restY = RIM_Y + (innerTop - rimMin) + 0.003;   // (the pad presses a little into the foam)
  // the head on the rest: its crown's inside on the rest's top, turned a little about it
  const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(HEAD_TURN.pitch, HEAD_TURN.yaw, HEAD_TURN.roll, 'YXZ'));
  const place = new THREE.Matrix4().makeTranslation(0, restY, 0).multiply(turn).multiply(new THREE.Matrix4().makeTranslation(-cx, -(rimMin + (restY - RIM_Y)), -cz));
  const pn = new THREE.Matrix3().getNormalMatrix(place), v = new THREE.Vector3();
  const NODE = { 'cabeca-mascote': ['fantasia-cabeca', 'head'], 'cabeca-mascote-espuma': ['fantasia-espuma', 'head'], 'cabeca-mascote-borda': ['fantasia-borda', null],
    'cabeca-mascote-furos': ['fantasia-furos', null], 'tela-boca': ['fantasia-tela', 'net'], 'tela-olho': ['fantasia-tela', 'net'], 'boca-fundo': ['fantasia-boca', null], raios: ['fantasia-raios', 'fleece'] };
  for (const p of H.out) {
    const key = Object.keys(NODE).sort((x, y) => y.length - x.length).find((k) => p.name.startsWith(k)), [name, map] = NODE[key], pc = piece(name, map), v0 = pc.pos.length / 3;
    const cnt = p.P.length / 3;
    const colOf = (i) => (p.C ? [p.C[i * 3] * p.base[0], p.C[i * 3 + 1] * p.base[1], p.C[i * 3 + 2] * p.base[2]] : p.base);
    for (const side of p.double ? [1, -1] : [1]) {
      const s0 = pc.pos.length / 3;
      for (let i = 0; i < cnt; i++) {
        v.set(p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]).applyMatrix4(place); pc.pos.push(v.x, v.y, v.z);
        v.set(p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]).applyMatrix3(pn).normalize().multiplyScalar(side); pc.nrm.push(v.x, v.y, v.z);
        pc.uv.push(p.U[i * 2], p.U[i * 2 + 1]);
        let c = colOf(i);
        if (name === 'fantasia-raios' || name === 'fantasia-borda') c = c.map((x) => Math.min(1, x));
        pc.col.push(...c);
      }
      for (let t = 0; t < p.I.length; t += 3) side > 0 ? pc.idx.push(s0 + p.I[t], s0 + p.I[t + 1], s0 + p.I[t + 2]) : pc.idx.push(s0 + p.I[t], s0 + p.I[t + 2], s0 + p.I[t + 1]);
    }
    void v0;
  }
  buildStand(st, restY);
  return { H, restY, rimMin, innerTop };
})();

// ---------------------------------------------------------------------------------------------------- the textures
/** The cloth's own weave for the suit, the gloves, the shoes and the rays: a fleece, near white (the colours are the vertices'), tiling. */
function fleece(size = 256) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'), im = g.createImageData(size, size), d = im.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n1 = vnoise(x / 16, y / 16, 41, size / 16), n2 = vnoise(x / 4, y / 4, 43, size / 4), f = hash(x, y, 47);
    const k = 0.86 + 0.07 * n1 + 0.05 * n2 + 0.04 * (f - 0.5) + (hash(x >> 1, y, 49) > 0.93 ? 0.05 : 0);
    const o = (y * size + x) * 4; d[o] = d[o + 1] = d[o + 2] = Math.round(255 * Math.min(1, k)); d[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return cv;
}
const TEX = { head: { cv: built.H.sheet, mime: 'image/png', wrap: ['repeat', 'clamp'] }, net: { cv: built.H.net, mime: 'image/jpeg', wrap: ['clamp', 'clamp'] }, fleece: { cv: fleece(), mime: 'image/jpeg', wrap: ['repeat', 'repeat'] } };

// ---------------------------------------------------------------------------------------------------- the page's api
const b64 = (arr) => { const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const ORDER = ['fantasia-cabeca', 'fantasia-espuma', 'fantasia-borda', 'fantasia-furos', 'fantasia-tela', 'fantasia-boca', 'fantasia-raios', 'fantasia-macacao', 'fantasia-luvas', 'fantasia-pes', 'fantasia-suporte'];
/** One piece in the world's frame: the costume turned like the standee and stood on its spot. */
function worldOf(pc) {
  const cs = Math.cos(AT.ry), sn = Math.sin(AT.ry), n = pc.pos.length / 3;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = pc.pos[i * 3], y = pc.pos[i * 3 + 1], z = pc.pos[i * 3 + 2], nx = pc.nrm[i * 3], ny = pc.nrm[i * 3 + 1], nz = pc.nrm[i * 3 + 2];
    P[i * 3] = AT.x + x * cs + z * sn; P[i * 3 + 1] = y; P[i * 3 + 2] = AT.z - x * sn + z * cs;
    N[i * 3] = nx * cs + nz * sn; N[i * 3 + 1] = ny; N[i * 3 + 2] = -nx * sn + nz * cs;
  }
  return { P, N };
}
function nodes() {
  let tris = 0;
  const list = ORDER.filter((k) => pieces.has(k)).map((k) => {
    const pc = pieces.get(k), n = pc.pos.length / 3, { P, N } = worldOf(pc);
    const U = new Float32Array(n * 2); for (let i = 0; i < n; i++) { U[i * 2] = pc.uv[i * 2]; U[i * 2 + 1] = 1 - pc.uv[i * 2 + 1]; }   // (glTF's v runs down)
    const C = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) C[i * 4 + j] = Math.round(255 * clamp01(pc.col[i * 3 + j])); C[i * 4 + 3] = 255; }
    const I = n > 65535 ? new Uint32Array(pc.idx) : new Uint16Array(pc.idx);
    tris += pc.idx.length / 3;
    const hasCol = k !== 'fantasia-cabeca' && k !== 'fantasia-tela';   // (those two are all texture)
    return { name: k, map: pc.map, count: n, tris: pc.idx.length / 3, position: b64(P), normal: b64(N), uv: b64(U), color: hasCol ? b64(C) : null, index: b64(I), index32: n > 65535 };
  });
  const images = Object.entries(TEX).map(([name, t]) => ({ name, mime: t.mime, wrap: t.wrap, data: t.cv.toDataURL(t.mime, 0.88) }));
  return { nodes: list, images, tris, info: { scale: built.H.scale, quat: built.H.quat, restY: built.restY, headTall: built.innerTop - built.rimMin, overall: built.H.overall } };
}

// ---- the preview: the costume alone (local frame), in a little lit room
r.resize(480, 480);
r.light({ ambient: '#3a3c46', key: '#5a5a64', keyDir: [-0.3, -1, -0.5], fog: '#07080d', fogNear: 12, fogFar: 40 });
r.camera.rotation.order = 'YXZ';
for (let i = 0; i < r.POINT_LIGHTS; i++) r.point(i, { pos: [0, -50, 0], color: new THREE.Color(0, 0, 0), range: 1 });
r.point(0, { pos: [0.8, 2.6, 1.6], color: new THREE.Color(0.8, 0.82, 0.8), range: 6 });
r.point(1, { pos: [-1.4, 1.5, -1.2], color: new THREE.Color(0.3, 0.26, 0.2), range: 5 });
r.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), r.mat(0x8a8a8a, { map: 'floor', repeat: 4 })));
const back = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), r.mat('#4a4e58', { map: 'wall', repeat: 3 })); back.position.set(0, 2, -1.6); r.scene.add(back);
const texOf = (name) => {
  const t = TEX[name]; if (!t) return null;
  const x = new THREE.CanvasTexture(t.cv); x.colorSpace = THREE.NoColorSpace; x.wrapS = t.wrap[0] === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; x.wrapT = t.wrap[1] === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter; return x;
};
const group = new THREE.Group(); r.scene.add(group);
for (const k of ORDER) {
  const pc = pieces.get(k); if (!pc) continue;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pc.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pc.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pc.uv, 2));
  const hasCol = k !== 'fantasia-cabeca' && k !== 'fantasia-tela';
  if (hasCol) g.setAttribute('color', new THREE.Float32BufferAttribute(pc.col, 3));
  g.setIndex(pc.idx);
  group.add(new THREE.Mesh(g, r.mat('#ffffff', { map: texOf(pc.map), vertexColors: hasCol })));
}
function preview({ yaw = 0, pitch = 0.05, dist = 2.6, fov = 45, at = [0, 1.0, 0], w = 480, h = 480, lamp = true } = {}) {
  r.resize(w, h);
  r.point(0, { pos: [0.8, 2.6, 1.6], color: lamp ? new THREE.Color(0.8, 0.82, 0.8) : new THREE.Color(0, 0, 0), range: 6 });
  const cam = r.camera; cam.fov = fov; cam.aspect = w / h; cam.updateProjectionMatrix();
  cam.position.set(at[0] + Math.sin(yaw) * Math.cos(pitch) * dist, at[1] + Math.sin(pitch) * dist, at[2] + Math.cos(yaw) * Math.cos(pitch) * dist);
  cam.lookAt(...at); r.draw();
  return document.getElementById('c').toDataURL('image/png');
}
window.__fant = { ready: true, nodes, preview, info: () => nodes().info };
