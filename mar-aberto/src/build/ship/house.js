// Deckhouses: a low trunk with portholes (one stands in the hull under its raised roof), a deckhouse with square
// windows, a wheelhouse with a raked front. Each is set in from the rail so a side deck runs past it, its ends
// rounded, its roof cambered with a little overhang; a door or a companionway where the solution put it.
import { HEADROOM } from '../../world/ship.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const SIDE_DECK = 0.66;
/** A door's clear height in a house's wall or a bulkhead. */
export const DOOR_H = 2.0;

/**
 * A house's glass, over its floor: { sill, h (each light's height), w (a side light's width), step (between side
 * lights), front (lights across the front) }. A wheelhouse or a bridge has tall glass at the eye's height (the eye is
 * 1.6 m over the feet) ahead and to both sides; a deckhouse square lights a little lower.
 */
export function glazingOf(H) {
  if (H.style === 'wheel') return { sill: 1.02, h: 1.0, w: 0.74, step: 0.92, front: Math.max(2, Math.min(5, Math.round((2 * H.half(H.zA + 0.3)) / 0.7))) };
  return { sill: 1.12, h: 0.6, w: 0.5, step: 0.9, front: 2 };
}
/** The lights across a house's front: [{ x (its middle), w }], the same for the outside and the lining inside. */
export function frontLights(H) {
  const G = glazingOf(H), n = G.front, hw = H.half(H.zA + 0.02) * 0.95, w = (2 * hw) / n - (H.style === 'wheel' ? 0.08 : 0.12);
  const out = [];
  for (let k = 0; k < n; k++) {
    const x = -hw + (2 * hw * (k + 0.5)) / n;
    if (Math.abs(x) + w / 2 > H.half(H.zA + 0.15) - 0.04) continue;
    out.push({ x, w });
  }
  return out;
}

/** The plan and heights of each house: { id, zA (front), zB (back), half(z), base(z), top, floor, style, door }. */
export function houseShapes(L, sol) {
  const out = [];
  for (const h of sol.houses) {
    const byI = {};
    for (const c of h.cells) { const [i, , j] = c.split(',').map(Number); (byI[i] ??= []).push(j); }
    const under = h.under !== null ? out[h.under] : null;
    let zA = L.zOf(h.i1) - 0.9 + 0.18, zB = L.zOf(h.i0) + 0.9 - 0.18;
    if (under) { zA = Math.max(zA, under.zA + 0.3); zB = Math.min(zB, under.zB - 0.15); }
    const trunk = h.style === 'trunk', doghouse = under && under.style === 'trunk';
    const cellsHalf = (z) => { const js = byI[L.iOf(z)] ?? byI[h.i0] ?? [0]; return (Math.max(...js) - Math.min(...js) + 1) * 0.75 - 0.18; };
    const rawHalf = (z) => {
      let w = Math.min(cellsHalf(z), L.deckHalf(z) - SIDE_DECK);
      if (under) w = Math.min(w, under.halfRaw(z) - 0.22);
      return Math.max(0.42, w);
    };
    // the ends: the front rounded (a trunk's well rounded), the back nearly square
    const rF = Math.min(trunk ? 0.7 : h.style === 'wheel' ? 0.05 : 0.35, (zB - zA) / 3), rB = 0.14;
    const half = (z) => {
      const w = rawHalf(z);
      let k = 1;
      if (z < zA + rF) k = Math.sqrt(Math.max(0, 1 - ((zA + rF - z) / rF) ** 2));
      else if (z > zB - rB) k = Math.sqrt(Math.max(0, 1 - ((z - (zB - rB)) / rB) ** 2));
      return w * (0.25 + 0.75 * k);
    };
    let deckMax = -Infinity;
    for (let z = zA; z <= zB; z += 0.1) deckMax = Math.max(deckMax, L.deckY(z));
    const floor = under ? under.top : trunk ? L.soleY(sol.stations[h.i0].top) : deckMax;
    const base = under ? () => under.top : (z) => L.deckY(z) - 0.03;
    // (every house one stands in has a person and a half under its roof's beams; a trunk is the room's own raised roof)
    const height = trunk ? 0.62 : HEADROOM + 0.1;
    const top = (under ? under.top : deckMax) + height;
    const door = sol.doors.find((d) => d.house === h.id) ?? null;
    out.push({ id: h.id, style: h.style, trunk, doghouse, zA, zB, half, halfRaw: rawHalf, base, top, floor, height, door, under: h.under, level: h.level, i0: h.i0, i1: h.i1 });
  }
  return out;
}

/** The outline of a house: points [x, z] round it (starboard aft to front, then port front to aft). */
export function outlineOf(H, step = 0.2) {
  const n = Math.max(6, Math.round((H.zB - H.zA) / step));
  // (and close to the front, so its rounding is drawn and the front stands flat where it is flat)
  const zs = [];
  for (let k = 0; k <= n; k++) zs.push(H.zB - ((H.zB - H.zA) * k) / n);
  for (const d of [0.01, 0.025, 0.06]) if (H.zB - H.zA > 4 * d) zs.push(H.zA + d);
  zs.sort((a, b) => b - a);
  const sb = [];
  for (const z of zs) if (!sb.length || sb[sb.length - 1][1] - z > 1e-4) sb.push([H.half(z), z]);
  const pts = [...sb, ...sb.slice().reverse().map(([x, z]) => [-x, z])];
  return pts;
}

/**
 * Where a house's walls are open for its lights (not a trunk's: its portholes are glass in the wall): { y0, y1 (the
 * lights' sill and head), side: [[z0, z1]] (the starboard's without a side door's place: sideDoor), front: [[x0, x1]] }.
 */
export function lightsOf(H) {
  if (H.trunk) return null;
  const G = glazingOf(H), y0 = H.floor + G.sill, side = [], sideDoor = [];
  for (let z = H.zA + 0.55; z < H.zB - 0.3; z += G.step) {
    (H.door?.face === 'side' && Math.abs(z - (H.zA + H.zB) / 2) < 0.4 + G.w / 2 ? sideDoor : side).push([z - G.w / 2, z + G.w / 2]);
  }
  return { y0, y1: y0 + G.h, side, sideDoor, front: frontLights(H).map((l) => [l.x - l.w / 2, l.x + l.w / 2]) };
}
/**
 * An edge A→B ([x, z]) of a house's outline (or of its lining) cut where its lights' edges fall: [{ a, b, open }].
 * The front's lights are across (x), the sides' along (z); sd is the side (+1 starboard); side: a side's edge however
 * near the front.
 */
export function edgePieces(H, A, B, sd, { side = false } = {}) {
  const Lt = lightsOf(H);
  if (!Lt) return [{ a: A, b: B, open: false }];
  const front = !side && Math.max(A[1], B[1]) <= H.zA + 0.061, key = front ? 0 : 1;
  const ranges = front ? Lt.front : sd > 0 ? Lt.side : [...Lt.side, ...Lt.sideDoor];
  const va = A[key], vb = B[key], ts = [0, 1];
  if (Math.abs(vb - va) > 1e-6) for (const r of ranges) for (const c of r) { const t = (c - va) / (vb - va); if (t > 1e-4 && t < 1 - 1e-4) ts.push(t); }
  ts.sort((p, q) => p - q);
  const at = (t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
  const out = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    const a = at(ts[k]), b = at(ts[k + 1]);
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-5) continue;
    const m = (a[key] + b[key]) / 2;
    out.push({ a, b, open: ranges.some(([p, q]) => m > p + 1e-4 && m < q - 1e-4) });
  }
  return out;
}

/** A window's varnished frame round a light w wide and h high, in the current frame (a ring, so one sees out through it). */
function frameOf(g, w, h, t) {
  g.box('trimH', -w / 2 - t, -t, 0, w / 2 + t, 0, 0.04);
  g.box('trimH', -w / 2 - t, h, 0, w / 2 + t, h + t, 0.04);
  g.box('trimH', -w / 2 - t, 0, 0, -w / 2, h, 0.04);
  g.box('trimH', w / 2, 0, 0, w / 2 + t, h, 0.04);
}

/** A house's walls, roof, windows, door. */
export function drawHouse(g, L, H, sol, { low = false } = {}) {
  const pts = outlineOf(H);
  const wall = H.trunk ? 'house' : 'house';
  const n = pts.length;
  const doorFace = H.door?.face ?? (H.trunk ? 'aft' : null);
  const doorW = H.trunk ? 0.62 : 0.78, doorH = H.trunk ? H.height + 0.05 : DOOR_H;
  // walls: each edge of the outline a quad from the deck to the roof's underside (the aft face round a door)
  for (let k = 0; k < n; k++) {
    const [xa, za] = pts[k], [xb, zb] = pts[(k + 1) % n];
    if (Math.hypot(xb - xa, zb - za) < 1e-4) continue;
    const ya = H.base(za), yb = H.base(zb), t = H.top;
    const aftEdge = Math.abs(za - H.zB) < 0.02 && Math.abs(zb - H.zB) < 0.02;
    const foreEdge = Math.abs(za - H.zA) < 0.08 && Math.abs(zb - H.zA) < 0.08;
    if ((aftEdge && doorFace === 'aft') || (foreEdge && doorFace === 'fore')) {
      // split round the door
      const lo = Math.min(xa, xb), hi = Math.max(xa, xb), dz = aftEdge ? H.zB : H.zA;
      const segs = [[lo, -doorW / 2], [doorW / 2, hi]];
      for (const [p, q] of segs) if (q - p > 0.01) {
        const quad = [[p, ya, dz], [q, ya, dz], [q, t, dz], [p, t, dz]];
        g.poly(wall, aftEdge ? quad : [...quad].reverse());
      }
      const lintel = [[-doorW / 2, Math.min(t, ya + doorH), dz], [doorW / 2, Math.min(t, ya + doorH), dz], [doorW / 2, t, dz], [-doorW / 2, t, dz]];
      if (t - (ya + doorH) > 0.01) g.poly(wall, aftEdge ? lintel : [...lintel].reverse());
      continue;
    }
    // winding: outward is away from the middle line of the house
    const mx = (xa + xb) / 2, mz = (za + zb) / 2, ex = xb - xa, ez = zb - za;
    const nx = -ez, nz = ex;   // the normal of the quad as wound
    const cx = mx, cz = mz - (H.zA + H.zB) / 2, out = nx * cx + nz * cz >= 0;
    // (open where its lights are, so one sees out through them from inside)
    const Lt = lightsOf(H);
    for (const p of edgePieces(H, [xa, za], [xb, zb], Math.sign(xa + xb) || 1)) {
      const [x0, z0] = p.a, [x1, z1] = p.b, y0 = H.base(z0), y1 = H.base(z1);
      const bands = p.open ? [[y0, y1, Lt.y0, Lt.y0], [Lt.y1, Lt.y1, t, t]] : [[y0, y1, t, t]];
      for (const [b0, b1, u1, u0] of bands) {
        if (Math.max(u0 - b0, u1 - b1) < 0.005) continue;
        const q = [[x0, b0, z0], [x1, b1, z1], [x1, u1, z1], [x0, u0, z0]];
        g.poly(wall, out ? q : [...q].reverse());
      }
    }
  }
  // a varnished sill round the foot and a rubbing strip at the roof's edge
  for (let k = 0; k < n; k++) {
    const [xa, za] = pts[k], [xb, zb] = pts[(k + 1) % n];
    if (Math.hypot(xb - xa, zb - za) < 1e-4) continue;
    const ox = (v, z) => v + Math.sign(v || 1) * 0.025;
    g.rod('trimH', [ox(xa, za), H.top - 0.05, za], [ox(xb, zb), H.top - 0.05, zb], 0.045, 4);
    if (!low) g.rod('trimH', [ox(xa, za), H.base(za) + 0.04, za], [ox(xb, zb), H.base(zb) + 0.04, zb], 0.035, 4);
  }
  // the roof: cambered, overhanging, planked white or canvas
  {
    const over = 0.07, cam = H.trunk ? 0.07 : 0.1, nz = Math.max(6, Math.round((H.zB - H.zA) / 0.2));
    const hMax = Math.max(...pts.map((p) => Math.abs(p[0]))) + over;
    const ry = (x) => H.top + cam * (1 - (x / hMax) ** 2);
    const NX = 6;
    for (let s = 0; s < nz; s++) {
      const za = H.zA - over + ((H.zB - H.zA + 2 * over) * s) / nz, zb = H.zA - over + ((H.zB - H.zA + 2 * over) * (s + 1)) / nz;
      const ha = H.half(clamp(za, H.zA + 0.001, H.zB - 0.001)) + over, hb2 = H.half(clamp(zb, H.zA + 0.001, H.zB - 0.001)) + over;
      for (let c = 0; c < NX; c++) {
        const u0 = -1 + (2 * c) / NX, u1 = -1 + (2 * (c + 1)) / NX;
        const a = [u0 * ha, ry(u0 * ha), za], b = [u0 * hb2, ry(u0 * hb2), zb], cc = [u1 * hb2, ry(u1 * hb2), zb], d = [u1 * ha, ry(u1 * ha), za];
        g.poly('roof', [a, b, cc, d].reverse());
        g.poly('roofU', [[a[0], a[1] - 0.06, za], [b[0], b[1] - 0.06, zb], [cc[0], cc[1] - 0.06, zb], [d[0], d[1] - 0.06, za]]);
      }
      // the fascia: the roof's edge
      for (const sd of [1, -1]) {
        const q = [[sd * ha, ry(ha) - 0.06, za], [sd * hb2, ry(hb2) - 0.06, zb], [sd * hb2, ry(hb2), zb], [sd * ha, ry(ha), za]];
        g.poly('trimH', sd > 0 ? q : [...q].reverse());
      }
      if (s === 0 || s === nz - 1) {
        const z = s === 0 ? za : zb, h = s === 0 ? ha : hb2, k = s === 0 ? -1 : 1;
        const q = [[-h, ry(h) - 0.06, z], [h, ry(h) - 0.06, z], [h, ry(h), z], [-h, ry(-h), z]];
        g.poly('trimH', k > 0 ? q : [...q].reverse());
      }
    }
    // a trunk's grab rails and, at its aft end, the sliding hatch of the companionway
    if (H.trunk) {
      for (const sd of [-1, 1]) {
        const x = sd * Math.max(0.2, H.halfRaw((H.zA + H.zB) / 2) - 0.18);
        for (let z = H.zA + 0.5; z < H.zB - 0.4; z += 0.45) g.rod('woodD', [x, ry(x), z], [x, ry(x) + 0.07, z], 0.02, 4);
        g.rod('woodD', [x, ry(x) + 0.08, H.zA + 0.45], [x, ry(x) + 0.08, H.zB - 0.4], 0.025, 5);
      }
      if (doorFace === 'aft' || doorFace === 'fore') {
        const a = doorFace === 'aft' ? H.zB - 0.95 : H.zA - 0.02, b = doorFace === 'aft' ? H.zB + 0.02 : H.zA + 0.95;
        g.frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
        g.bevel('woodD', -0.42, ry(0) - 0.01, a, 0.42, ry(0) + 0.12, b, 0.03);
        g.box('woodD', -0.46, ry(0) - 0.02, a, -0.4, ry(0) + 0.06, b);
        g.box('woodD', 0.4, ry(0) - 0.02, a, 0.46, ry(0) + 0.06, b);
      }
    }
  }
  // windows: portholes in a trunk; square lights in a deckhouse; a wheelhouse all glass at the front
  const G = glazingOf(H), sideZ = [];
  for (let z = H.zA + (H.trunk ? 0.45 : 0.55); z < H.zB - 0.3; z += H.trunk ? 0.58 : G.step) sideZ.push(z);
  for (const sd of [1, -1]) for (const z of sideZ) {
    const x = H.half(z), dz = 0.05, slope = (H.half(z + dz) - H.half(z - dz)) / (2 * dz);
    const ua = [-sd * slope, 0, -1], l = Math.hypot(...ua); ua[0] /= l; ua[2] /= l;
    const uc = [sd * 1, 0, sd * -slope * 0]; const lc = Math.hypot(...uc); uc[0] /= lc;
    const yb = H.base(z);
    if (H.trunk) {
      const y = yb + (H.top - yb) * 0.55;
      // the porthole's axis out of the trunk's side (the cylinder's b axis)
      g.frame([sd * (x + 0.005), y, z], [0, 0, sd], [sd, 0, 0], [0, 1, 0]);
      g.cyl('brass', 0, 0, 0.13, -0.01, 0.035, low ? 8 : 12, 0.13);
      g.frame([sd * (x + 0.04), y, z], [0, 0, sd], [sd, 0, 0], [0, 1, 0]);
      g.cyl('glassD', 0, 0, 0.095, 0, 0.012, low ? 8 : 12);
    } else {
      // (a side door's place stays wall)
      if (H.door?.face === 'side' && sd > 0 && Math.abs(z - (H.zA + H.zB) / 2) < 0.4 + G.w / 2) continue;
      const w = G.w, hgt = G.h, y = H.floor + G.sill;
      g.frame([sd * (x + 0.005), y, z], [0, 0, sd], [0, 1, 0], [sd, 0, 0]);
      frameOf(g, w, hgt, 0.06);
      g.box('glassW', -w / 2, 0, 0.04, w / 2, hgt, 0.05);
      g.box('trimH', -0.015, 0, 0.04, 0.015, hgt, 0.06);
    }
  }
  // the front: a wheelhouse's row of windows, a deckhouse's two
  if (!H.trunk) {
    const y = H.floor + G.sill, hgt = G.h;
    for (const { x, w } of frontLights(H)) {
      g.frame([x, y, H.zA - 0.005], [-1, 0, 0], [0, 1, 0], [0, 0, -1]);
      frameOf(g, w, hgt, 0.05);
      g.box('glassW', -w / 2, 0, 0.04, w / 2, hgt, 0.05);
    }
  }
  // the door (or the washboards of the companionway)
  if (doorFace === 'aft' || doorFace === 'fore') {
    const z = doorFace === 'aft' ? H.zB : H.zA, s = doorFace === 'aft' ? 1 : -1, yb = H.base(z);
    g.frame([0, yb, z], [s, 0, 0], [0, 1, 0], [0, 0, s]);
    const h2 = Math.min(doorH, H.top - yb - 0.02);
    g.box('trimH', -doorW / 2 - 0.07, 0, -0.02, -doorW / 2, h2 + 0.06, 0.05);
    g.box('trimH', doorW / 2, 0, -0.02, doorW / 2 + 0.07, h2 + 0.06, 0.05);
    g.box('trimH', -doorW / 2 - 0.07, h2, -0.02, doorW / 2 + 0.07, h2 + 0.07, 0.05);
    if (H.trunk) { for (let k = 0; k < 3; k++) g.box('woodD', -doorW / 2, 0.1 + k * 0.2, -0.01, doorW / 2, 0.28 + k * 0.2, 0.02); }
    else if (!low) {
      // the door stands open, against the wall beside it
      g.frame([doorW / 2 + 0.07, yb, z], [0, 0, s], [0, 1, 0], [s, 0, 0]);
      g.box('door', 0.02, 0.02, 0, doorW + 0.02, h2 - 0.02, 0.05);
      g.box('brass', doorW - 0.1, 1.0, 0.05, doorW - 0.05, 1.05, 0.08);
    }
  } else if (doorFace === 'side') {
    const z = (H.zA + H.zB) / 2, x = H.half(z), yb = H.base(z);
    g.frame([x + 0.005, yb, z], [0, 0, 1], [0, 1, 0], [1, 0, 0]);
    g.box('door', -doorW / 2, 0, 0, doorW / 2, Math.min(doorH, H.top - yb - 0.05), 0.04);
  }
}
