// A small geometry builder: flat-shaded triangles sorted by material, written straight into growing float arrays
// (no three objects per piece), so a building of a few hundred pieces is built in a millisecond or two. Pieces are
// given in a local frame (a along the wall to the right, b up, c out of the wall) set per face, or in the world.

class Buf {
  constructor() { this.a = new Float32Array(1536); this.n = 0; }
  grow() { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
  push3(x, y, z) {
    if (this.n + 3 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z;
  }
  view() { return this.a.subarray(0, this.n); }
}

export class Geo {
  constructor() {
    this.parts = new Map();   // material key → { pos: Buf, nor: Buf }
    this.identity();
  }

  /** The local frame: origin o, axes ua (along), ub (up), uc (out); all in world metres. */
  frame(o, ua, ub, uc) { this.o = o; this.ua = ua; this.ub = ub; this.uc = uc; this.bend = null; return this; }
  /**
   * Bends the frame round a cylinder: a ∈ [0, 2] goes round a quarter turn (-45° to 45°), c is the distance out
   * from radius R. Everything drawn on a face of a lone cell lands on its round tower this way.
   */
  bendRound(R, width = 2) { this.bend = { R, width }; return this; }
  identity() { return this.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]); }
  /** Local (a, b, c) → world [x, y, z]. */
  P(a, b, c) {
    const { o, ua, ub, uc } = this;
    if (this.bend) {
      const { R, width } = this.bend, t = ((a - width / 2) / width) * (Math.PI / 2), r = R + c;
      // The face's middle point is o + ua·w/2; the tower's axis is the cell's middle, half a cell in from it.
      const sa = Math.sin(t) * r, sc = Math.cos(t) * r - width / 2, m = width / 2;
      return [o[0] + (m + sa) * ua[0] + b * ub[0] + sc * uc[0], o[1] + (m + sa) * ua[1] + b * ub[1] + sc * uc[1], o[2] + (m + sa) * ua[2] + b * ub[2] + sc * uc[2]];
    }
    return [o[0] + a * ua[0] + b * ub[0] + c * uc[0], o[1] + a * ua[1] + b * ub[1] + c * uc[1], o[2] + a * ua[2] + b * ub[2] + c * uc[2]];
  }

  part(mat) {
    let p = this.parts.get(mat);
    if (!p) { p = { pos: new Buf(), nor: new Buf() }; this.parts.set(mat, p); }
    return p;
  }

  /** One triangle in world coordinates (counter-clockwise seen from its front). */
  tri(mat, p, q, r) {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const P = mat === this.lastMat ? this.lastPart : (this.lastMat = mat, this.lastPart = this.part(mat));
    const A = P.pos, N = P.nor;
    if (A.n + 9 > A.a.length) { A.grow(); N.grow(); }
    const a = A.a, n = N.a, o = A.n;
    a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = q[0]; a[o + 4] = q[1]; a[o + 5] = q[2]; a[o + 6] = r[0]; a[o + 7] = r[1]; a[o + 8] = r[2];
    n[o] = nx; n[o + 1] = ny; n[o + 2] = nz; n[o + 3] = nx; n[o + 4] = ny; n[o + 5] = nz; n[o + 6] = nx; n[o + 7] = ny; n[o + 8] = nz;
    A.n += 9; N.n += 9;
  }
  /** One triangle with a normal given at each corner (a smooth surface: a hull, a sail's spar). */
  triS(mat, p, q, r, np, nq, nr) {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-14) return;
    const P = mat === this.lastMat ? this.lastPart : (this.lastMat = mat, this.lastPart = this.part(mat));
    const A = P.pos, N = P.nor;
    if (A.n + 9 > A.a.length) { A.grow(); N.grow(); }
    const a = A.a, n = N.a, o = A.n;
    a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = q[0]; a[o + 4] = q[1]; a[o + 5] = q[2]; a[o + 6] = r[0]; a[o + 7] = r[1]; a[o + 8] = r[2];
    n[o] = np[0]; n[o + 1] = np[1]; n[o + 2] = np[2]; n[o + 3] = nq[0]; n[o + 4] = nq[1]; n[o + 5] = nq[2]; n[o + 6] = nr[0]; n[o + 7] = nr[1]; n[o + 8] = nr[2];
    A.n += 9; N.n += 9;
  }
  /** A convex polygon in world coordinates, counter-clockwise from its front. */
  poly(mat, pts) { for (let i = 1; i + 1 < pts.length; i++) this.tri(mat, pts[0], pts[i], pts[i + 1]); }
  /** A convex polygon seen from both sides (nets, thin leaves). */
  poly2(mat, pts) { this.poly(mat, pts); this.poly(mat, [...pts].reverse()); }

  /**
   * A convex solid from its faces (world points); each face is turned to look away from the solid's middle,
   * so the caller need not mind the winding.
   */
  solid(mat, faces) {
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (const f of faces) for (const p of f) { cx += p[0]; cy += p[1]; cz += p[2]; n++; }
    cx /= n; cy /= n; cz /= n;
    for (const f of faces) {
      if (f.length < 3) continue;
      // Newell's normal and the face's middle.
      let nx = 0, ny = 0, nz = 0, mx = 0, my = 0, mz = 0;
      for (let i = 0; i < f.length; i++) {
        const p = f[i], q = f[(i + 1) % f.length];
        nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
        mx += p[0]; my += p[1]; mz += p[2];
      }
      mx /= f.length; my /= f.length; mz /= f.length;
      const out = nx * (mx - cx) + ny * (my - cy) + nz * (mz - cz);
      this.poly(mat, out >= 0 ? f : [...f].reverse());
    }
  }
  /** A solid between two polygons of the same count (bottom and top, world points). */
  loft(mat, bottom, top) {
    const faces = [bottom, top];
    for (let i = 0; i < bottom.length; i++) { const j = (i + 1) % bottom.length; faces.push([bottom[i], bottom[j], top[j], top[i]]); }
    this.solid(mat, faces);
  }

  // ---- pieces in the local frame ----------------------------------------------------------------------------

  /** A box between (a0, b0, c0) and (a1, b1, c1). skip: bit mask of faces left out (1 -a, 2 +a, 4 -b, 8 +b, 16 -c, 32 +c). */
  box(mat, a0, b0, c0, a1, b1, c1, skip = 0) {
    if (a1 - a0 < 1e-4 || b1 - b0 < 1e-4 || c1 - c0 < 1e-4) return;
    if (this.bend && a1 - a0 > 0.26) {
      // Round: cut into slices so the wall follows the curve.
      const n = Math.ceil((a1 - a0) / 0.25);
      for (let i = 0; i < n; i++) this.box(mat, a0 + ((a1 - a0) * i) / n, b0, c0, a0 + ((a1 - a0) * (i + 1)) / n, b1, c1, skip | (i > 0 ? 1 : 0) | (i < n - 1 ? 2 : 0));
      return;
    }
    const P = (a, b, c) => this.P(a, b, c);
    const v = [P(a0, b0, c0), P(a1, b0, c0), P(a1, b1, c0), P(a0, b1, c0), P(a0, b0, c1), P(a1, b0, c1), P(a1, b1, c1), P(a0, b1, c1)];
    const flip = this.handed() < 0;
    const q = (i, j, k, l) => this.poly(mat, flip ? [v[l], v[k], v[j], v[i]] : [v[i], v[j], v[k], v[l]]);
    if (!(skip & 16)) q(0, 3, 2, 1);
    if (!(skip & 32)) q(4, 5, 6, 7);
    if (!(skip & 1)) q(0, 4, 7, 3);
    if (!(skip & 2)) q(1, 2, 6, 5);
    if (!(skip & 4)) q(0, 1, 5, 4);
    if (!(skip & 8)) q(3, 7, 6, 2);
  }
  /**
   * A box with its edges and corners chamfered by r (the chunky, hand-cut look). back: false leaves out what faces
   * into the wall (-c), which nobody sees.
   */
  bevel(mat, a0, b0, c0, a1, b1, c1, r, back = true) {
    r = Math.min(r, (a1 - a0) / 2.01, (b1 - b0) / 2.01, (c1 - c0) / 2.01);
    if (r <= 1e-4) return this.box(mat, a0, b0, c0, a1, b1, c1, back ? 0 : 16);
    const A = [a0, a1], B = [b0, b1], C = [c0, c1], pts = new Array(24);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
      const da = i ? -r : r, db = j ? -r : r, dc = k ? -r : r, o = ((i * 2 + j) * 2 + k) * 3;
      pts[o] = this.P(A[i], B[j] + db, C[k] + dc);
      pts[o + 1] = this.P(A[i] + da, B[j], C[k] + dc);
      pts[o + 2] = this.P(A[i] + da, B[j] + db, C[k]);
    }
    const flip = this.handed() < 0;
    for (const [nc, ids] of BEVEL) {
      if (!back && nc < 0) continue;
      const f = ids.map((id) => pts[id]);
      if (flip) f.reverse();
      this.poly(mat, f);
    }
  }
  /** +1 for a right-handed frame, -1 for a mirrored one. */
  handed() {
    const { ua, ub, uc } = this;
    const x = ua[1] * ub[2] - ua[2] * ub[1], y = ua[2] * ub[0] - ua[0] * ub[2], z = ua[0] * ub[1] - ua[1] * ub[0];
    return x * uc[0] + y * uc[1] + z * uc[2] >= 0 ? 1 : -1;
  }
  /** A convex polygon in the (a, b) plane, pushed out from c0 to c1 (arches, gables, slanted parapets). */
  extrudeAB(mat, pts, c0, c1) {
    this.loft(mat, pts.map(([a, b]) => this.P(a, b, c0)), pts.map(([a, b]) => this.P(a, b, c1)));
  }
  /** A convex polygon in the (a, c) plane, raised from b0 to b1 (slabs, posts, planters). */
  extrudeAC(mat, pts, b0, b1) {
    this.loft(mat, pts.map(([a, c]) => this.P(a, b0, c)), pts.map(([a, c]) => this.P(a, b1, c)));
  }
  /** An upright cylinder (n sides) round (a, c), from b0 to b1. */
  cyl(mat, a, c, r, b0, b1, n = 8, r1 = r, turn = 0) {
    const ring = (rr) => { const o = []; for (let i = 0; i < n; i++) { const t = turn + (i / n) * Math.PI * 2; o.push([a + Math.cos(t) * rr, c + Math.sin(t) * rr]); } return o; };
    this.loft(mat, ring(r).map(([x, z]) => this.P(x, b0, z)), ring(r1).map(([x, z]) => this.P(x, b1, z)));
  }

  // ---- pieces in the world ----------------------------------------------------------------------------------

  /** A rod of n sides from p to q (world points). */
  rod(mat, p, q, r, n = 5) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d);
    if (l < 1e-6) return;
    d[0] /= l; d[1] /= l; d[2] /= l;
    const up = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let e1 = cross(d, up); e1 = norm(e1);
    const e2 = cross(d, e1);
    const ring = (o) => { const out = []; for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2 + Math.PI / n; const cs = Math.cos(t) * r, sn = Math.sin(t) * r; out.push([o[0] + e1[0] * cs + e2[0] * sn, o[1] + e1[1] * cs + e2[1] * sn, o[2] + e1[2] * cs + e2[2] * sn]); } return out; };
    this.loft(mat, ring(p), ring(q));
  }
  /** A low-poly lump (an icosahedron, its points nudged by `jit` with the hash h): shrubs, crowns, floats. */
  blob(mat, x, y, z, r, h = 0, jit = 0.18, sy = 1) {
    const t = (1 + Math.sqrt(5)) / 2;
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const P = V.map((v, i) => {
      const l = Math.hypot(...v), k = 1 + jit * (frac((h + i * 0.618) * 7.13) * 2 - 1);
      return [x + (v[0] / l) * r * k, y + (v[1] / l) * r * k * sy, z + (v[2] / l) * r * k];
    });
    for (const [a, b, c] of F) this.tri(mat, P[a], P[b], P[c]);
  }

  /**
   * Nudges every point by a smooth function of where it is (walls that lean and bulge a little, by hand), and
   * gives each triangle its normal again. The same point moves the same way in every piece: no cracks open.
   */
  warp(amount) {
    if (!amount) return;
    for (const p of this.parts.values()) {
      const a = p.pos.a, nn = p.nor.a, n = p.pos.n;
      for (let i = 0; i < n; i += 3) {
        const x = a[i], y = a[i + 1], z = a[i + 2];
        a[i] = x + amount * fsin(0.55 * x + 0.9 * z + 0.3 * y);
        a[i + 2] = z + amount * fsin(0.6 * z - 0.8 * x + 0.4 * y + 2.0);
        a[i + 1] = y + amount * 0.5 * fsin(0.7 * x + 0.9 * z);
      }
      for (let i = 0; i < n; i += 9) {
        const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2], vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        for (let k = 0; k < 9; k += 3) { nn[i + k] = nx; nn[i + k + 1] = ny; nn[i + k + 2] = nz; }
      }
    }
  }

  /** The finished arrays: Map material → { position: Float32Array, normal: Float32Array }. */
  arrays() {
    const out = new Map();
    for (const [k, p] of this.parts) out.set(k, { position: p.pos.view(), normal: p.nor.view() });
    return out;
  }
  triangles() { let n = 0; for (const p of this.parts.values()) n += p.pos.n / 9; return n; }
}

const frac = (v) => v - Math.floor(v);
/** A sine good to a thousandth, several times cheaper than Math.sin (for the warp, which runs on every point). */
const fsin = (v) => { v *= 0.15915494309; v -= Math.floor(v + 0.5); const y = 8 * v - 16 * v * Math.abs(v); return 0.225 * (y * Math.abs(y) - y) + y; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Clips a convex polygon (world points) to the half-space where f(p) >= 0, f linear. */
export function clip(pts, f) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); }
  }
  return out;
}

/**
 * The faces of a chamfered box, once: [c side of the normal (-1, 0, 1), point ids], wound counter-clockwise from
 * outside in a right-handed frame. Point id ((i·2 + j)·2 + k)·3 + axis: the corner (i, j, k) pulled in along the
 * two axes other than `axis`.
 */
const BEVEL = (() => {
  const r = 0.2, pts = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
    const da = i ? -r : r, db = j ? -r : r, dc = k ? -r : r;
    pts.push([i, j + db, k + dc], [i + da, j, k + dc], [i + da, j + db, k]);
  }
  const id = (i, j, k, axis) => ((i * 2 + j) * 2 + k) * 3 + axis;
  const faces = [];
  for (let i = 0; i < 2; i++) faces.push([id(i, 0, 0, 0), id(i, 1, 0, 0), id(i, 1, 1, 0), id(i, 0, 1, 0)]);
  for (let j = 0; j < 2; j++) faces.push([id(0, j, 0, 1), id(1, j, 0, 1), id(1, j, 1, 1), id(0, j, 1, 1)]);
  for (let k = 0; k < 2; k++) faces.push([id(0, 0, k, 2), id(1, 0, k, 2), id(1, 1, k, 2), id(0, 1, k, 2)]);
  for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) faces.push([id(0, j, k, 1), id(1, j, k, 1), id(1, j, k, 2), id(0, j, k, 2)]);
  for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) faces.push([id(i, 0, k, 0), id(i, 1, k, 0), id(i, 1, k, 2), id(i, 0, k, 2)]);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) faces.push([id(i, j, 0, 0), id(i, j, 1, 0), id(i, j, 1, 1), id(i, j, 0, 1)]);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) faces.push([id(i, j, k, 0), id(i, j, k, 1), id(i, j, k, 2)]);
  return faces.map((f) => {
    const P = f.map((n) => pts[n]);
    let nx = 0, ny = 0, nz = 0, mx = 0, my = 0, mz = 0;
    for (let q = 0; q < P.length; q++) {
      const p = P[q], o = P[(q + 1) % P.length];
      nx += (p[1] - o[1]) * (p[2] + o[2]); ny += (p[2] - o[2]) * (p[0] + o[0]); nz += (p[0] - o[0]) * (p[1] + o[1]);
      mx += p[0]; my += p[1]; mz += p[2];
    }
    mx = mx / P.length - 0.5; my = my / P.length - 0.5; mz = mz / P.length - 0.5;
    const out = nx * mx + ny * my + nz * mz >= 0;
    return [Math.sign(Math.round(mz * 100)), out ? f : [...f].reverse()];
  });
})();
