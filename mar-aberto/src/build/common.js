// Shapes both times share: the vault under a passage or a bridge, rounded slabs, rings round a corner.
import { CELL, LEVEL, floorY } from '../world/island.js';

/** A wall from a0 to a1, b0 to b1, thickness t (inward), with rectangular holes [[a0, a1, b0, b1], …]. */
export function wall(g, mat, a0, a1, b0, b1, holes = [], t = 0.26) {
  // Where the wall runs on into the next cell (or the storey above or below), its end faces are left out: they
  // would be hidden anyway, and an ink outline would trace them as a seam.
  const cont = g.cont ?? {};
  const xs = [a0, a1];
  for (const h of holes) { if (h[0] > a0 && h[0] < a1) xs.push(h[0]); if (h[1] > a0 && h[1] < a1) xs.push(h[1]); }
  xs.sort((p, q) => p - q);
  for (let i = 0; i + 1 < xs.length; i++) {
    const xa = xs[i], xb = xs[i + 1];
    if (xb - xa < 1e-4) continue;
    let spans = [[b0, b1]];
    for (const h of holes) {
      if (h[0] >= xb - 1e-6 || h[1] <= xa + 1e-6) continue;
      spans = spans.flatMap(([s0, s1]) => [[s0, Math.min(s1, h[2])], [Math.max(s0, h[3]), s1]]).filter(([s0, s1]) => s1 - s0 > 1e-4);
    }
    for (const [s0, s1] of spans) {
      let skip = 16;
      if (i === 0 && cont.l && xa <= 1e-3) skip |= 1;
      if (i + 2 === xs.length && cont.r && xb >= 2 - 1e-3) skip |= 2;
      if (cont.b && s0 <= 1e-3) skip |= 4;
      if (cont.t && s1 >= 2.4 - 1e-3) skip |= 8;
      // …and reach 2 cm into the next one, so no hairline crack opens between them.
      const e = 0.02;
      const endL = i === 0 && xa === a0, endR = i + 2 === xs.length && xb === a1;
      g.box(mat, xa - (endL ? e : 0), s0 - (skip & 4 ? e : 0), -t, xb + (endR ? e : 0), s1 + (skip & 8 ? e : 0), 0, skip);
    }
  }
}

/** A rectangle [x0, x1] × [z0, z1] with the corners listed in `round` ('--', '+-', '-+', '++') rounded by r. */
export function roundedRect(x0, z0, x1, z1, r, round = ['--', '+-', '++', '-+'], seg = 4) {
  const out = [];
  const corners = [['--', x0, z0, Math.PI], ['+-', x1, z0, Math.PI * 1.5], ['++', x1, z1, 0], ['-+', x0, z1, Math.PI / 2]];
  for (const [k, x, z, start] of corners) {
    if (!round.includes(k)) { out.push([x, z]); continue; }
    const cx = x + (k[0] === '-' ? r : -r), cz = z + (k[1] === '-' ? r : -r);
    for (let i = 0; i <= seg; i++) { const t = start + (i / seg) * (Math.PI / 2); out.push([cx + Math.cos(t) * r, cz + Math.sin(t) * r]); }
  }
  return out;
}

/** The quarter ring of a rounded corner: convex pieces between radius r0 and r1 round centre (cx, cz), from direction n1 to n2. */
export function ringPieces(cx, cz, n1, n2, r0, r1, seg = 4) {
  const a1 = Math.atan2(n1[2], n1[0]);
  let a2 = Math.atan2(n2[2], n2[0]);
  let d = a2 - a1;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const out = [];
  for (let i = 0; i < seg; i++) {
    const t0 = a1 + (d * i) / seg, t1 = a1 + (d * (i + 1)) / seg;
    const p = (t, r) => [cx + Math.cos(t) * r, cz + Math.sin(t) * r];
    out.push(r0 > 0 ? [p(t0, r0), p(t0, r1), p(t1, r1), p(t1, r0)] : [[cx, cz], p(t0, r1), p(t1, r1)]);
  }
  return out;
}

/**
 * The vault under a hanging cell that is part of a passage or a bridge: `u` = { axis, at, span } from the solver.
 * Returns the curve y(s) over the cell's own stretch and its frame helpers, or null if there is no room.
 */
export function vault(x, l, z, u, groundTop) {
  const floor = floorY(l), Lr = u.span * CELL;
  const apex = floor - 0.3;
  const room = apex - (groundTop ?? floor - LEVEL) - 0.3;
  const D = Math.max(0.3, Math.min(Lr / 2, room, 2.2));
  const s0 = u.at * CELL;   // where this cell starts along the run
  const y = (s) => { const t = Math.min(1, Math.abs((s - Lr / 2) / (Lr / 2))); return apex - D + D * Math.sqrt(Math.max(0, 1 - t * t)); };
  // World: along the run from its start, and across.
  const start = u.axis === 'x' ? (x - u.at) * CELL : (z - u.at) * CELL;
  return { y, s0, s1: s0 + CELL, start, floor, apex, D, Lr };
}

/** Draws a vault: the soffit and, on its open sides, the spandrel walls; `stone` adds a ring of voussoirs. */
export function drawVault(g, ctx, x, l, z, u, mats) {
  const gr = ctx.world.ground(x, z);
  const v = vault(x, l, z, u, gr ? gr.max : null);
  const ax = u.axis === 'x';
  // A frame with a along the run, b up, c across (from the cell's low side).
  const c0 = ax ? z * CELL : x * CELL;
  if (ax) g.frame([v.start, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  else g.frame([0, 0, v.start], [0, 0, 1], [0, 1, 0], [1, 0, 0]);
  const n = 6;
  const across = ax ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
  const sideOpen = across.map(([dx, dz]) => !ctx.has(x + dx, l, z + dz));
  for (let i = 0; i < n; i++) {
    const s0 = v.s0 + (CELL * i) / n, s1 = v.s0 + (CELL * (i + 1)) / n, y0 = v.y(s0), y1 = v.y(s1);
    // The soffit: a thin curved slab.
    g.loft(mats.soffit, [g.P(s0, y0, c0), g.P(s1, y1, c0), g.P(s1, y1, c0 + CELL), g.P(s0, y0, c0 + CELL)].map((p) => p),
      [g.P(s0, y0 + 0.12, c0), g.P(s1, y1 + 0.12, c0), g.P(s1, y1 + 0.12, c0 + CELL), g.P(s0, y0 + 0.12, c0 + CELL)]);
    for (let side = 0; side < 2; side++) {
      if (!sideOpen[side]) continue;
      const ca = side ? c0 + CELL - mats.t : c0, cb = side ? c0 + CELL : c0 + mats.t;
      g.extrudeAB(mats.wall, [[s0, y0], [s1, y1], [s1, v.floor + 0.001], [s0, v.floor + 0.001]], ca, cb);
      if (mats.ring) {
        const out = side ? cb + 0.05 : ca - 0.05;
        const ka = side ? cb - 0.02 : out, kb = side ? out : ca + 0.02;
        g.extrudeAB(i % 2 ? mats.ring : (mats.ring2 ?? mats.ring), [[s0, y0 - 0.03], [s1, y1 - 0.03], [s1, y1 + 0.26], [s0, y0 + 0.26]], ka, kb);
      }
    }
  }
  return v;
}
