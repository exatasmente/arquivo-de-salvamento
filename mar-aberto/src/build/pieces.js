// The furniture, modelled: chunky, bevelled, few polygons, in each time's palette. A wall piece is drawn in its
// wall's frame (a along the wall, b up from the floor, c out, so a piece stands at c from -T - depth to -T); a
// piece in the middle of a cell is drawn round its middle. `g.low` leaves out the small things.
import { faceFrame, PIECES, WALL_T, DOOR_GAP, floorY, CELL } from './plan.js';

export function drawPiece(g, ctx, p) {
  const style = ctx.style, P = PIECES[style][p.kind];
  const [x, l, z] = p.cell, y = floorY(l);
  const acc = ctx.tone.acc, low = g.low;
  if (P.at === 'middle') {
    const cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL;
    g.frame([cx, y, cz], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    const mid = (style === 'past' ? PAST_MID : FUT_MID)[p.kind];
    if (mid) return mid(g, acc, low, ctx, p);
    return TOWN_MID[p.kind]?.({ g, acc, low, m: TM[style], style });
  }
  const F = faceFrame(x, l, z, p.side), T = WALL_T[style] + (p.inset ?? 0);
  g.frame(F.o, F.u, [0, 1, 0], F.n);
  let [a0, a1] = P.a;
  if (P.at === 'door') { a0 = DOOR_GAP[style][1] + 0.08; a1 = a0 + (P.a[1] - P.a[0]); }
  // In the piece's own terms: u from a0 to a1, v up, w in from the wall (w = 0 at its inner face).
  const W = (w) => -T - w;
  const box = (mat, u0, v0, w0, u1, v1, w1, r) => (r ? g.bevel(mat, a0 + u0, v0, W(w1), a0 + u1, v1, W(w0), r) : g.box(mat, a0 + u0, v0, W(w1), a0 + u1, v1, W(w0)));
  const len = a1 - a0, d = P.depth;
  const kit = { g, box, len, d, acc, low, W, a0, ctx, p, m: TM[style], style };
  ((style === 'past' ? PAST_WALL : FUT_WALL)[p.kind] ?? TOWN_WALL[p.kind])?.(kit);
}

// ---- the past -----------------------------------------------------------------------------------------------

const PAST_WALL = {
  hearth({ g, box, len, d, low, a0, W, ctx }) {
    box('stone', 0, 0, 0, len, 0.48, d, 0.05);
    box('iron', 0.3, 0.12, d - 0.05, len - 0.3, 0.42, d - 0.02);
    for (let i = 0; i < 3; i++) box('wood', 0.42 + i * 0.12, 0.5, 0.2, 0.5 + i * 0.12, 0.58, d - 0.15);
    g.blob('lamp', ...g.P(a0 + len / 2, 0.72, W(d * 0.45)), 0.16, 3, 0.35);
    if (!low) g.blob('lamp', ...g.P(a0 + len / 2 + 0.15, 0.66, W(d * 0.5)), 0.1, 5, 0.35);
    // The hood, narrowing up to the ceiling, and its shelf.
    const top = 2.28;
    g.extrudeAB(ctx.tone.wall, [[a0 - 0.02, 1.25], [a0 + len + 0.02, 1.25], [a0 + len - 0.32, top], [a0 + 0.32, top]], W(d), W(0));
    box('woodD', -0.08, 1.18, 0, len + 0.08, 1.27, d + 0.06, 0.02);
    if (!low) for (let i = 0; i < 3; i++) g.cyl(i === 1 ? 'pot' : 'stone', a0 + 0.25 + i * 0.4, W(d - 0.05), 0.07, 1.27, 1.45 + 0.04 * i, 7, 0.06);
  },
  bench({ box, len, d, acc, low }) {
    box('woodL', 0, 0.38, 0, len, 0.46, d, 0.02);
    box('wood', 0.08, 0, 0.05, 0.18, 0.38, d - 0.05);
    box('wood', len - 0.18, 0, 0.05, len - 0.08, 0.38, d - 0.05);
    if (!low) box(acc, 0.15, 0.46, 0.05, len * 0.5, 0.52, d - 0.06, 0.02);
  },
  bed({ g, box, len, d, acc, low, a0, W }) {
    box('wood', 0, 0, 0, len, 0.34, d, 0.03);
    box('wood', -0.02, 0, 0, 0.09, 0.95, d, 0.02);
    box('wall', 0.08, 0.34, 0.04, len - 0.04, 0.5, d - 0.04, 0.05);
    box(acc, 0.6, 0.48, 0.0, len - 0.02, 0.56, d + 0.02, 0.03);
    if (!low) g.bevel('wall', a0 + 0.14, 0.5, W(d - 0.15), a0 + 0.48, 0.66, W(0.15), 0.06);
  },
  shelves({ g, box, len, d, low, a0, W }) {
    box('woodD', 0, 0, 0, 0.06, 1.9, d);
    box('woodD', len - 0.06, 0, 0, len, 1.9, d);
    for (const v of [0.05, 0.62, 1.2, 1.78]) box('wood', 0, v, 0, len, v + 0.05, d);
    if (!low) for (let s = 0; s < 3; s++) for (let i = 0; i < 4; i++) {
      const u = 0.18 + i * ((len - 0.36) / 3), v = [0.1, 0.67, 1.25][s], h = 0.14 + ((i * 7 + s * 3) % 4) * 0.05;
      g.cyl((i + s) % 3 === 0 ? 'glass' : (i + s) % 3 === 1 ? 'pot' : 'stone', a0 + u, W(d * 0.5), 0.07, v, v + h, 7, 0.055);
    }
  },
  chest({ box, len, d }) {
    box('wood', 0, 0, 0, len, 0.42, d, 0.03);
    box('woodD', -0.02, 0.42, -0.02, len + 0.02, 0.52, d + 0.02, 0.03);
    box('iron', 0.12, 0, d, 0.18, 0.5, d + 0.02);
    box('iron', len - 0.18, 0, d, len - 0.12, 0.5, d + 0.02);
  },
  rack({ g, box, acc, low, a0, W }) {
    g.rod('woodD', g.P(a0 + 0.17, 0, W(0.15)), g.P(a0 + 0.17, 1.75, W(0.15)), 0.035, 5);
    box('woodD', 0.02, 0, 0.02, 0.32, 0.05, 0.28);
    if (!low) { box(acc, 0.06, 0.95, 0.1, 0.28, 1.6, 0.24, 0.04); g.blob('woodL', ...g.P(a0 + 0.17, 1.8, W(0.15)), 0.12, 2, 0.1, 0.6); }
  },
  nets({ g, box, len, low, a0, W }) {
    // Oars crossed on the wall, and a net drying beside them.
    for (const [u0, v0, u1, v1] of [[0.1, 0.2, len * 0.55, 2.0], [len * 0.55, 0.2, 0.1, 2.0]]) {
      g.rod('woodL', g.P(a0 + u0, v0, W(0.06)), g.P(a0 + u1, v1, W(0.06)), 0.03, 4);
      box('woodL', u1 - 0.07, v1 - 0.4, 0.03, u1 + 0.07, v1, 0.09);
    }
    if (!low) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const u = len * 0.6 + i * 0.16, v = 1.9 - j * 0.35 - 0.1 * Math.sin(i);
      g.rod('rope', g.P(a0 + u, v, W(0.05)), g.P(a0 + u + 0.16, v - 0.05, W(0.05)), 0.012, 3);
      g.rod('rope', g.P(a0 + u, v, W(0.05)), g.P(a0 + u + 0.02, v - 0.35, W(0.05)), 0.012, 3);
    }
  },
};

const PAST_MID = {
  rug(g, acc) { g.bevel(acc, -0.75, 0.005, -0.5, 0.75, 0.025, 0.5, 0.01); g.box('woodL', -0.65, 0.025, -0.4, 0.65, 0.03, 0.4); },
  table(g, acc, low) {
    g.bevel('woodL', -0.6, 0.72, -0.38, 0.6, 0.8, 0.38, 0.03);
    for (const [u, w] of [[-0.5, -0.28], [0.5, -0.28], [-0.5, 0.28], [0.5, 0.28]]) g.box('wood', u - 0.04, 0, w - 0.04, u + 0.04, 0.72, w + 0.04);
    for (const [u, w] of [[-0.88, 0], [0.88, 0.05], [0, 0.66]]) { g.cyl('woodL', u, w, 0.17, 0.42, 0.47, 8); if (!low) for (const t of [0, 2.1, 4.2]) g.rod('wood', [u + Math.cos(t) * 0.1, 0, w + Math.sin(t) * 0.1].map((v, i) => v + (i === 1 ? 0 : 0)), [u + Math.cos(t) * 0.06, 0.42, w + Math.sin(t) * 0.06], 0.02, 3); else g.cyl('wood', u, w, 0.05, 0, 0.42, 5); }
    if (!low) {
      // A lantern and a bowl on the table.
      g.box('iron', 0.15, 0.8, -0.08, 0.31, 0.84, 0.08); g.box('lamp', 0.17, 0.84, -0.06, 0.29, 1.02, 0.06); g.box('iron', 0.14, 1.02, -0.09, 0.32, 1.06, 0.09);
      g.cyl('pot', -0.25, 0.05, 0.16, 0.8, 0.88, 8, 0.2);
    }
  },
};

// ---- the future ---------------------------------------------------------------------------------------------

const FUT_WALL = {
  sofa({ box, len, d, acc, low }) {
    box(acc, 0, 0, 0, len, 0.4, d, 0.08);
    box(acc, 0, 0.4, 0, len, 0.78, 0.24, 0.08);
    box(acc, 0, 0.4, 0, 0.18, 0.58, d, 0.06); box(acc, len - 0.18, 0.4, 0, len, 0.58, d, 0.06);
    if (!low) { box('wall', 0.22, 0.4, 0.26, len / 2 - 0.02, 0.5, d - 0.04, 0.05); box('wall', len / 2 + 0.02, 0.4, 0.26, len - 0.22, 0.5, d - 0.04, 0.05); }
  },
  plants({ g, box, len, d, low, a0, W }) {
    box('slab', 0, 0, 0, len, 0.3, d, 0.04);
    box('slab', 0, 0.3, 0, len, 2.1, 0.06);
    const n = low ? 3 : 9;
    for (let i = 0; i < n; i++) {
      const u = (low ? 0.3 + i * (len - 0.6) / 2 : 0.2 + (i % 3) * (len - 0.4) / 2), v = low ? 0.9 : 0.6 + Math.floor(i / 3) * 0.55;
      g.blob(['leafB', 'leafA', 'leafC'][i % 3 === 1 ? 0 : i % 3], ...g.P(a0 + u, v, W(0.2)), low ? 0.35 : 0.26, i, 0.25);
    }
  },
  desk({ g, box, len, d, acc, low, a0, W }) {
    box('frame', 0, 0.74, 0, len, 0.79, d, 0.02);
    box('metal', 0.04, 0, 0.05, 0.08, 0.74, d - 0.05); box('metal', len - 0.08, 0, 0.05, len - 0.04, 0.74, d - 0.05);
    g.cyl(acc, a0 + len / 2, W(d + 0.38), 0.24, 0.44, 0.52, 10); g.cyl('metal', a0 + len / 2, W(d + 0.38), 0.03, 0, 0.44, 5);
    if (!low) { box('glass', len * 0.3, 0.79, 0.08, len * 0.7, 1.12, 0.11); g.cyl('lamp', a0 + len - 0.2, W(0.15), 0.07, 0.79, 0.9, 8, 0.12); }
  },
  bed({ g, box, len, d, acc, low, a0, W }) {
    box('deck', 0, 0, 0, len, 0.22, d + 0.06, 0.04);
    box('wall', 0.04, 0.22, 0.04, len - 0.04, 0.4, d - 0.02, 0.07);
    box(acc, 0.55, 0.38, 0.0, len - 0.02, 0.45, d + 0.02, 0.04);
    if (!low) { g.bevel('wall', a0 + 0.1, 0.4, W(d / 2), a0 + 0.42, 0.55, W(0.08), 0.06); g.bevel('wall', a0 + 0.1, 0.4, W(d - 0.08), a0 + 0.42, 0.55, W(d / 2 + 0.02), 0.06); }
  },
  shelves({ g, box, len, d, acc, low, a0, W }) {
    for (const v of [0.4, 0.95, 1.5]) box('frame', 0, v, 0, len, v + 0.04, d);
    box('frame', 0, 0.4, 0, 0.04, 1.54, d); box('frame', len - 0.04, 0.4, 0, len, 1.54, d);
    if (!low) for (let s = 0; s < 3; s++) for (let i = 0; i < 3; i++) {
      const u = 0.25 + i * ((len - 0.5) / 2), v = [0.44, 0.99, 1.54][s];
      if ((i + s) % 2) g.cyl(acc, a0 + u, W(d / 2), 0.07, v, v + 0.2, 8); else box((s % 2) ? 'glassHi' : 'deck', u - 0.12, v, 0.06, u + 0.12, v + 0.1, d - 0.06);
    }
  },
  lamp({ g, a0, W, low }) {
    g.cyl('metal', a0 + 0.17, W(0.17), 0.12, 0, 0.04, 8);
    g.rod('metal', g.P(a0 + 0.17, 0.04, W(0.17)), g.P(a0 + 0.17, 1.55, W(0.17)), 0.02, 4);
    g.cyl('lamp', a0 + 0.17, W(0.17), 0.22, 1.5, 1.72, 10, 0.12);
    void low;
  },
  planter({ g, box, len, d, acc, low, a0, W }) {
    box(acc, 0, 0, 0, len, 0.45, d, 0.05);
    g.blob(low ? 'leafB' : 'leafA', ...g.P(a0 + len / 2, 0.8, W(d / 2)), 0.32, 7, 0.25);
    if (!low) g.blob('leafB', ...g.P(a0 + len / 2 + 0.06, 1.15, W(d / 2)), 0.22, 9, 0.25);
  },
};

const FUT_MID = {
  rug(g, acc) { g.cyl(acc, 0, 0, 0.8, 0.005, 0.02, 16); g.cyl('wall', 0, 0, 0.55, 0.02, 0.025, 16); },
  table(g, acc, low) {
    g.cyl('wall', 0, 0, 0.5, 0.7, 0.75, 16);
    g.cyl('metal', 0, 0, 0.05, 0, 0.7, 6); g.cyl('metal', 0, 0, 0.25, 0, 0.03, 10);
    for (let i = 0; i < 3; i++) {
      const t = i * 2.09 + 0.4, u = Math.cos(t) * 0.72, w = Math.sin(t) * 0.72;
      g.cyl(acc, u, w, 0.2, 0.42, 0.5, 10);
      if (!low) { g.cyl('metal', u, w, 0.025, 0, 0.42, 4); g.bevel(acc, u - 0.18 * Math.cos(t) - 0.08, 0.5, w - 0.18 * Math.sin(t) - 0.08, u - 0.18 * Math.cos(t) + 0.08, 0.85, w - 0.18 * Math.sin(t) + 0.08, 0.03); }
    }
    if (!low) g.blob('leafA', 0.1, 0.85, 0, 0.12, 1, 0.2);
  },
};

// ---- a town house's furniture (both times, in each one's materials) -----------------------------------------

const TM = {
  past: { wood: 'wood', light: 'woodL', dark: 'woodD', metal: 'iron', stone: 'stone', stoneB: 'stoneB', pale: 'wall', lamp: 'lamp', glass: 'glass', rope: 'rope', goods: ['flower', 'leaf', 'pot', 'buoy'], fire: 'lamp', sack: 'rope' },
  future: { wood: 'deck', light: 'frame', dark: 'metal', metal: 'metal', stone: 'plinth', stoneB: 'slab', pale: 'wall', lamp: 'lamp', glass: 'glass', rope: 'metal', goods: ['leafA', 'leafB', 'leafC', 'trunk'], fire: 'lamp', sack: 'pale0' },
};

const crate = (box, m, u0, v0, w0, s) => { box(m.light, u0, v0, w0, u0 + s, v0 + s, w0 + s, 0.02); box(m.dark, u0 - 0.01, v0 + s * 0.45, w0 - 0.01, u0 + s + 0.01, v0 + s * 0.55, w0 + s + 0.01); };
const barrel = (g, m, x, y, z, r, h, low) => { g.cyl(m.wood, x, z, r * 0.9, y, y + h * 0.5, 10, r); g.cyl(m.wood, x, z, r, y + h * 0.5, y + h, 10, r * 0.9); if (!low) for (const t of [0.15, 0.85]) g.cyl(m.metal, x, z, r * 0.96, y + h * t - 0.02, y + h * t + 0.02, 10); };

const TOWN_WALL = {
  crates({ box, len, m, low }) {
    crate(box, m, 0.05, 0, 0.05, 0.62); crate(box, m, 0.75, 0, 0.08, 0.56);
    if (!low) crate(box, m, 0.2, 0.62, 0.12, 0.46);
    if (len > 1.4) crate(box, m, 1.0, 0.56, 0.1, 0.4);
  },
  barrels({ g, a0, W, m, low }) {
    for (let i = 0; i < 3; i++) barrel(g, m, a0 + 0.27 + i * 0.48, 0, W(0.31), 0.24, 0.8, low);
    if (!low) barrel(g, m, a0 + 0.51, 0.8, W(0.31), 0.22, 0.7, low);
  },
  sacks({ g, a0, W, m, low }) {
    for (let i = 0; i < 4; i++) g.blob(i % 2 ? m.light : m.sack, ...g.P(a0 + 0.2 + i * 0.33, 0.22, W(0.25)), 0.24, i, 0.12, 0.9);
    if (!low) g.blob(m.light, ...g.P(a0 + 0.5, 0.55, W(0.24)), 0.22, 7, 0.12, 0.8);
  },
  counter({ g, box, len, d, m, low, a0, W, acc }) {
    // A bar along the wall, a step out from it: its front panelled, a top, and on it mugs and a lamp.
    box(m.wood, 0, 0, d - 0.18, len, 1.0, d, 0.02);
    box(m.light, -0.03, 1.0, d - 0.28, len + 0.03, 1.07, d + 0.04, 0.02);
    box(acc, 0.05, 0.12, d + 0.0, len - 0.05, 0.2, d + 0.02);
    // Shelves behind it on the wall, with bottles.
    box(m.dark, 0.1, 1.45, 0, len - 0.1, 1.5, 0.25);
    if (!low) {
      for (let i = 0; i < 6; i++) g.cyl(i % 3 ? m.glass : m.goods[2], a0 + 0.25 + i * ((len - 0.5) / 5), W(0.12), 0.05, 1.5, 1.72 + (i % 2) * 0.06, 6, 0.04);
      for (let i = 0; i < 3; i++) g.cyl(m.pale, a0 + 0.4 + i * 0.5, W(d - 0.12), 0.05, 1.07, 1.2, 7);
      g.box(m.lamp, a0 + len - 0.35, 1.07, W(d - 0.05), a0 + len - 0.2, 1.3, W(d - 0.2));
    }
  },
  casks({ g, a0, W, m, low, box, len }) {
    // Casks on their sides in a cradle, a tap on each.
    box(m.dark, 0.05, 0, 0.05, len - 0.05, 0.22, 0.65, 0.02);
    const fr = [g.o, g.ua, g.ub, g.uc];
    for (let i = 0; i < 2; i++) {
      const u = a0 + 0.45 + i * 0.75;
      g.frame(g.P(u, 0.55, W(0.36)), [0, 1, 0], g.uc, g.ua);
      g.cyl(m.wood, 0, 0, 0.3, -0.35, 0, 10, 0.34); g.cyl(m.wood, 0, 0, 0.34, 0, 0.35, 10, 0.3);
      if (!low) { g.cyl(m.metal, 0, 0, 0.35, -0.22, -0.18, 10); g.cyl(m.metal, 0, 0, 0.35, 0.18, 0.22, 10); }
      g.frame(...fr);
    }
  },
  stall({ box, len, d, m, acc, g, a0, W, low }) {
    box(m.light, 0, 0.78, 0, len, 0.86, d, 0.02);
    box(m.wood, 0.05, 0, d - 0.1, len - 0.05, 0.78, d, 0.02);
    box(acc, 0.05, 0.6, d, len - 0.05, 0.75, d + 0.02);
    if (!low) for (let i = 0; i < 3; i++) g.cyl(m.light, a0 + 0.3 + i * 0.55, W(d / 2), 0.17, 0.86, 1.0, 8, 0.2);
    if (!low) for (let i = 0; i < 6; i++) g.blob(m.goods[i % 3], ...g.P(a0 + 0.24 + i * 0.25, 1.04, W(d / 2 - 0.05 + (i % 2) * 0.1)), 0.07, i, 0.2);
  },
  forge({ g, box, len, d, m, a0, W, low, ctx }) {
    // The hearth of the forge: a stone bed with the coals, a hood up to the ceiling, bellows beside.
    box(m.stone, 0, 0, 0, len, 0.8, d, 0.04);
    box(m.metal, 0.25, 0.8, 0.15, len - 0.25, 0.86, d - 0.15);
    g.blob(m.fire, ...g.P(a0 + len / 2, 0.88, W(d * 0.5)), 0.2, 3, 0.4, 0.5);
    g.extrudeAB(ctx.style === 'past' ? 'stoneB' : 'metal', [[a0 - 0.05, 1.5], [a0 + len + 0.05, 1.5], [a0 + len - 0.3, 2.3], [a0 + 0.3, 2.3]], W(d), W(0));
    if (!low) { box(m.dark, len + 0.02, 0.5, 0.2, len + 0.3, 0.75, d - 0.1, 0.03); box(m.light, len + 0.04, 0.75, 0.25, len + 0.28, 0.82, d - 0.15); }
  },
  tools({ g, box, len, m, a0, W, low }) {
    box(m.dark, 0, 1.2, 0, len, 1.28, 0.06);
    if (!low) for (let i = 0; i < 5; i++) { const u = 0.2 + i * ((len - 0.4) / 4); g.rod(m.metal, g.P(a0 + u, 1.2, W(0.08)), g.P(a0 + u, 0.55 + (i % 2) * 0.15, W(0.1)), 0.02, 3); g.box(m.metal, a0 + u - 0.07, 0.5 + (i % 2) * 0.15, W(0.14), a0 + u + 0.07, 0.6 + (i % 2) * 0.15, W(0.06)); }
  },
  board({ box, len, m, acc, g, a0, W, low }) {
    // A board on the wall: a tally, a list of prices, the tides; chalk lines on it.
    box(m.dark, 0, 1.05, 0, len, 1.75, 0.04, 0.01);
    box(acc, 0.05, 1.1, 0.04, len - 0.05, 1.7, 0.05);
    if (!low) for (let i = 0; i < 4; i++) g.box(m.pale, a0 + 0.12, 1.58 - i * 0.12, W(0.06), a0 + 0.12 + (len - 0.24) * (0.5 + ((i * 3) % 5) / 10), 1.6 - i * 0.12, W(0.05));
  },
  altar({ box, len, d, m, acc, g, a0, W, low }) {
    box(m.stone, 0, 0, 0, len, 0.95, d, 0.03);
    box(m.pale, -0.03, 0.95, -0.03, len + 0.03, 1.02, d + 0.03, 0.01);
    box(acc, len * 0.3, 0.3, d, len * 0.7, 1.0, d + 0.02);
    if (!low) for (const u of [0.2, len - 0.2]) { g.cyl(m.metal, a0 + u, W(d / 2), 0.06, 1.02, 1.06, 6); g.cyl(m.pale, a0 + u, W(d / 2), 0.03, 1.06, 1.3, 5); g.blob(m.lamp, ...g.P(a0 + u, 1.34, W(d / 2)), 0.04, 1, 0.1); }
    // A plain device on the wall above it: a ring and a bar.
    const fr = [g.o, g.ua, g.ub, g.uc];
    g.frame(g.P(a0 + len / 2, 1.85, W(0.0)), g.ua, g.uc, [-g.ub[0], -g.ub[1], -g.ub[2]]);
    g.cyl(m.metal, 0, 0, 0.32, -0.04, 0.0, 12); g.cyl(m.pale, 0, 0, 0.24, -0.045, 0.0, 12);
    g.frame(...fr);
  },
  timber({ g, len, m, a0, W }) {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) g.rod(i % 2 ? m.light : m.wood, g.P(a0 + 0.05, 0.1 + i * 0.18, W(0.1 + j * 0.18 + i * 0.09)), g.P(a0 + len - 0.05, 0.1 + i * 0.18, W(0.1 + j * 0.18 + i * 0.09)), 0.09, 6);
  },
  workbench({ box, len, d, m, g, a0, W, low }) {
    box(m.light, 0, 0.82, 0, len, 0.9, d, 0.02);
    for (const u of [0.08, len - 0.14]) box(m.wood, u, 0, 0.05, u + 0.06, 0.82, d - 0.05);
    box(m.wood, 0.1, 0.2, 0.1, len - 0.1, 0.25, d - 0.1);
    if (!low) { g.box(m.metal, a0 + 0.3, 0.9, W(0.45), a0 + 0.6, 0.98, W(0.25)); g.rod(m.dark, g.P(a0 + 0.9, 0.93, W(0.3)), g.P(a0 + 1.25, 0.93, W(0.4)), 0.025, 4); }
  },
  banner({ box, len, acc, m }) {
    box(m.dark, -0.05, 2.0, 0, len + 0.05, 2.05, 0.06);
    box(acc, 0, 0.8, 0.01, len, 2.0, 0.04);
    box(m.pale, len * 0.3, 1.3, 0.04, len * 0.7, 1.6, 0.05);
  },
  oil({ g, m, a0, W, low, box, len }) {
    box(m.dark, 0, 0, 0, len, 0.12, 0.42, 0.02);
    for (let i = 0; i < 2; i++) barrel(g, m, a0 + 0.3 + i * 0.6, 0.12, W(0.21), 0.19, 0.6, low);
    if (!low) { g.cyl(m.metal, a0 + len - 0.12, W(0.2), 0.08, 0.12, 0.4, 6); g.box(m.lamp, a0 + len - 0.18, 0.4, W(0.26), a0 + len - 0.06, 0.55, W(0.14)); }
  },
};

const TOWN_MID = {
  gametable({ g, m, low }) {
    // A square table with nothing on it (the game of two is laid there) and a stool either side, along x.
    g.bevel(m.light, -0.42, 0.72, -0.42, 0.42, 0.8, 0.42, 0.03);
    g.box(m.dark, -0.34, 0.8, -0.34, 0.34, 0.805, 0.34);
    for (const [a, c] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) g.box(m.wood, a - 0.04, 0, c - 0.04, a + 0.04, 0.72, c + 0.04);
    for (const a of [-0.72, 0.72]) {
      g.cyl(m.light, a, 0, 0.19, 0.42, 0.48, 8);
      if (low) g.cyl(m.wood, a, 0, 0.05, 0, 0.42, 5);
      else for (const t of [0.5, 2.6, 4.7]) g.rod(m.wood, [a + Math.cos(t) * 0.13, 0, Math.sin(t) * 0.13], [a + Math.cos(t) * 0.08, 0.42, Math.sin(t) * 0.08], 0.02, 3);
    }
  },
  anvil({ g, m }) {
    g.bevel(m.wood, -0.22, 0, -0.22, 0.22, 0.5, 0.22, 0.03);
    g.box(m.metal, -0.1, 0.5, -0.08, 0.1, 0.6, 0.08);
    g.box(m.metal, -0.3, 0.6, -0.12, 0.25, 0.74, 0.12);
    g.extrudeAB(m.metal, [[0.25, 0.62], [0.45, 0.7], [0.25, 0.74]], -0.06, 0.06);
    // A quench tub beside it.
    g.cyl(m.wood, 0.1, 0.42, 0.2, 0, 0.45, 9);
    g.cyl(m.glass, 0.1, 0.42, 0.16, 0.45, 0.46, 9);
  },
  pews({ g, m, low }) {
    // Two benches with backs, facing the same way.
    for (const c of [-0.35, 0.35]) {
      g.bevel(m.light, -0.7, 0.42, c - 0.18, 0.7, 0.48, c + 0.12, 0.02);
      g.box(m.wood, -0.7, 0.48, c + 0.1, 0.7, 0.92, c + 0.15);
      for (const a of [-0.6, 0.6]) g.box(m.wood, a - 0.04, 0, c - 0.16, a + 0.04, 0.42, c + 0.12);
      if (low) continue;
    }
  },
  hull({ g, m, low }) {
    // A small boat's hull on trestles, being built: the keel, ribs and a few planks.
    for (const a of [-0.55, 0.55]) { g.box(m.dark, a - 0.05, 0, -0.35, a + 0.05, 0.45, -0.28); g.box(m.dark, a - 0.05, 0, 0.28, a + 0.05, 0.45, 0.35); g.box(m.wood, a - 0.06, 0.45, -0.4, a + 0.06, 0.5, 0.4); }
    g.rod(m.dark, g.P(-0.9, 0.55, 0), g.P(0.9, 0.55, 0), 0.05, 4);
    g.rod(m.dark, g.P(0.9, 0.55, 0), g.P(1.0, 1.05, 0), 0.04, 4);
    for (let i = -3; i <= 3; i++) { const a = i * 0.24, w = 0.42 * Math.cos((i / 4) * 1.2); g.rod(m.light, g.P(a, 0.55, 0), g.P(a, 0.95, w), 0.025, 3); g.rod(m.light, g.P(a, 0.55, 0), g.P(a, 0.95, -w), 0.025, 3); }
    if (!low) for (const s of [-1, 1]) g.loft(m.wood, [g.P(-0.75, 0.62, s * 0.2), g.P(0.75, 0.62, s * 0.2), g.P(0.75, 0.66, s * 0.2)], [g.P(-0.75, 0.75, s * 0.32), g.P(0.75, 0.75, s * 0.32), g.P(0.75, 0.79, s * 0.32)]);
  },
  longtable({ g, m, acc, low }) {
    g.bevel(m.light, -0.85, 0.74, -0.35, 0.85, 0.82, 0.35, 0.03);
    for (const [a, c] of [[-0.75, -0.25], [0.75, -0.25], [-0.75, 0.25], [0.75, 0.25]]) g.box(m.wood, a - 0.05, 0, c - 0.05, a + 0.05, 0.74, c + 0.05);
    g.box(acc, -0.85, 0.82, -0.12, 0.85, 0.83, 0.12);
    for (const c of [-0.6, 0.6]) for (const a of [-0.5, 0.5]) { g.box(m.wood, a - 0.2, 0.44, c - 0.17, a + 0.2, 0.5, c + 0.17); if (!low) g.box(m.wood, a - 0.2, 0.5, c + (c < 0 ? -0.2 : 0.15), a + 0.2, 0.95, c + (c < 0 ? -0.15 : 0.2)); }
  },
};
