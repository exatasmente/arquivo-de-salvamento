// The past: a fishing village. Thick whitewashed walls on a course of rough stones, painted surrounds and open
// shutters, arched plank doors with a lantern, small wooden balconies, outside stairs, clay tile roofs laid in
// courses with eaves that overhang, chimneys and dormers. Every piece has depth (reveals, sills, overhangs), so
// the low golden sun draws a shadow under each of them.
import { DIRS } from './rules.js';
import { clip, norm, cross } from './geo.js';
import { wall, drawVault } from './common.js';
import { DOOR_GAP_ROUND, doorSteps } from './plan.js';
import { rectMinus } from './interior.js';
import { unit } from './hash.js';
import { CELL, LEVEL, floorY } from '../world/island.js';

const T = 0.26;          // wall thickness
const POST = 0.24;       // the rounded corner post, square
const ARCH = 0.2;        // a door's arch rises this much over its sides

/** The arch over a door: from its sides at `spring` up to `spring + ARCH` in the middle. */
const archY = (a, a0, a1, spring) => { const m = (a0 + a1) / 2, h = (a1 - a0) / 2, t = Math.min(1, Math.abs(a - m) / h); return spring + ARCH * (1 - t * t); };

function arched(g, mat, a0, a1, spring, top, c0, c1, n = 6) {
  for (let i = 0; i < n; i++) {
    const u0 = a0 + ((a1 - a0) * i) / n, u1 = a0 + ((a1 - a0) * (i + 1)) / n;
    g.extrudeAB(mat, [[u0, archY(u0, a0, a1, spring)], [u1, archY(u1, a0, a1, spring)], [u1, top], [u0, top]], c0, c1);
  }
}

/** Painted surround: two sides and a top band, on the wall's face. */
function surround(g, mat, a0, a1, b0, b1, w = 0.1, arch = false) {
  g.box(mat, a0 - w, b0, 0, a0, arch ? b1 : b1 + w, 0.022);
  g.box(mat, a1, b0, 0, a1 + w, arch ? b1 : b1 + w, 0.022);
  if (arch) {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const u0 = a0 + ((a1 - a0) * i) / n, u1 = a0 + ((a1 - a0) * (i + 1)) / n;
      const y0 = archY(u0, a0, a1, b1), y1 = archY(u1, a0, a1, b1);
      g.extrudeAB(mat, [[u0, y0], [u1, y1], [u1, y1 + w], [u0, y0 + w]], 0, 0.022);
    }
    g.box(mat, a0 - w, b1, 0, a0, b1 + w, 0.022);
    g.box(mat, a1, b1, 0, a1 + w, b1 + w, 0.022);
  } else g.box(mat, a0 - w, b1, 0, a1 + w, b1 + w, 0.022);
}

/** A sash window seen through the hole: dark glass deep in the wall, a light frame with a cross. */
function sash(g, a0, a1, b0, b1, depth = 0.17) {
  g.box('glass', a0, b0, -T, a1, b1, -depth - 0.02, 0);
  const fw = 0.055, c0 = -depth - 0.02, c1 = -depth + 0.04;
  g.box('woodL', a0, b0, c0, a0 + fw, b1, c1);
  g.box('woodL', a1 - fw, b0, c0, a1, b1, c1);
  g.box('woodL', a0, b1 - fw, c0, a1, b1, c1);
  g.box('woodL', a0, b0, c0, a1, b0 + fw, c1);
  const m = (a0 + a1) / 2;
  g.box('woodL', m - 0.022, b0, c0, m + 0.022, b1, c1 - 0.01);
  const t = b0 + (b1 - b0) * 0.62;
  g.box('woodL', a0, t - 0.022, c0, a1, t + 0.022, c1 - 0.01);
}

/** A sill: a chunky stone slab under a hole. */
const sill = (g, a0, a1, b) => g.bevel('stone', a0 - 0.1, b - 0.1, -0.12, a1 + 0.1, b, 0.13, 0.03, false);

/** One open shutter lying against the wall, louvred. */
function shutter(g, mat, a0, a1, b0, b1) {
  g.bevel(mat, a0, b0, 0.02, a1, b1, 0.07, 0.015, false);
  const n = g.low ? 0 : Math.max(3, Math.round((b1 - b0) / 0.26));
  for (let i = 0; i < n; i++) {
    const y = b0 + 0.08 + ((b1 - b0 - 0.16) * (i + 0.5)) / n;
    g.box(mat, a0 + 0.05, y - 0.03, 0.07, a1 - 0.05, y + 0.03, 0.095, 16);
  }
}

function window_(g, f, flowers) {
  const a0 = 0.68, a1 = 1.32, b0 = 1.0, b1 = 2.0;
  wall(g, f.wall, f.a0, f.a1, f.b0, LEVEL, [[a0, a1, b0, b1]]);
  sash(g, a0, a1, b0, b1);
  sill(g, a0, a1, b0);
  surround(g, f.acc, a0, a1, b0, b1, 0.09);
  shutter(g, f.acc, Math.max(f.a0 + 0.04, a0 - 0.47), a0 - 0.11, b0 + 0.02, b1 - 0.02);
  shutter(g, f.acc, a1 + 0.11, Math.min(f.a1 - 0.04, a1 + 0.47), b0 + 0.02, b1 - 0.02);
  if (flowers) {
    g.bevel('pot', a0 - 0.04, b0 - 0.32, 0.06, a1 + 0.04, b0 - 0.1, 0.34, 0.03);
    for (let i = 0; i < 4; i++) {
      const a = a0 + 0.06 + i * ((a1 - a0 - 0.12) / 3), h = f.h * 10 + i;
      g.blob(i % 2 ? 'flower' : 'leaf', ...g.P(a, b0 - 0.04 + (i % 2) * 0.05, 0.2), 0.13 + 0.03 * (i % 2), h, 0.25);
    }
  }
}

function small(g, f) {
  const a0 = 0.78, a1 = 1.22, b0 = 1.38, b1 = 1.82;
  wall(g, f.wall, f.a0, f.a1, f.b0, LEVEL, [[a0, a1, b0, b1]]);
  g.box('glass', a0, b0, -T, a1, b1, -0.2);
  g.box('woodL', a0, b0, -0.2, a1, b0 + 0.05, -0.15); g.box('woodL', a0, b1 - 0.05, -0.2, a1, b1, -0.15);
  g.box('woodL', a0, b0, -0.2, a0 + 0.05, b1, -0.15); g.box('woodL', a1 - 0.05, b0, -0.2, a1, b1, -0.15);
  g.box('woodL', 0.98, b0, -0.2, 1.02, b1, -0.16);
  sill(g, a0, a1, b0);
  surround(g, f.acc, a0, a1, b0, b1, 0.08);
}

/** A plank door under an arch, with its step (and steps down to the ground) and a lantern. */
function door(g, f, ctx, lantern = true, step = true, open = true) {
  const a0 = f.round ? DOOR_GAP_ROUND[0] : 0.5, a1 = f.round ? DOOR_GAP_ROUND[1] : 1.5, spring = 1.86;
  wall(g, f.wall, f.a0, f.a1, f.b0, LEVEL, [[a0, a1, 0, spring + ARCH]]);
  arched(g, f.wall, a0, a1, spring, spring + ARCH + 0.001, -T, 0);
  if (open) {
    // The leaf, swung in against the room: planks on two battens, hinged at the left jamb.
    const fr = [g.o, g.ua, g.ub, g.uc, g.bend];
    const h = g.P(a0 + 0.04, 0, -T + 0.02), ang = 1.25;
    const ua = [g.ua[0] * Math.cos(ang) - g.uc[0] * Math.sin(ang), 0, g.ua[2] * Math.cos(ang) - g.uc[2] * Math.sin(ang)];
    const uc = [g.uc[0] * Math.cos(ang) + g.ua[0] * Math.sin(ang), 0, g.uc[2] * Math.cos(ang) + g.ua[2] * Math.sin(ang)];
    g.frame(h, ua, [0, 1, 0], uc);
    const w = Math.min(0.95, a1 - a0 - 0.08);
    for (let i = 0; i < 4; i++) g.box('wood', (w * i) / 4 + 0.006, 0.02, -0.05, (w * (i + 1)) / 4 - 0.006, spring + 0.02, 0);
    g.box('woodD', 0.03, 0.35, -0.08, w - 0.03, 0.46, -0.05);
    g.box('woodD', 0.03, 1.42, -0.08, w - 0.03, 1.53, -0.05);
    g.box('iron', w - 0.16, 0.95, 0, w - 0.1, 1.06, 0.05);
    g.frame(fr[0], fr[1], fr[2], fr[3]);
    g.bend = fr[4];
  } else {
    g.box('woodD', a0, 0, -T, a1, spring + ARCH, -0.2);
    const n = 4;
    for (let i = 0; i < n; i++) {
      const u0 = a0 + ((a1 - a0) * i) / n + 0.008, u1 = a0 + ((a1 - a0) * (i + 1)) / n - 0.008;
      g.extrudeAB('wood', [[u0, 0.02], [u1, 0.02], [u1, archY(u1, a0, a1, spring)], [u0, archY(u0, a0, a1, spring)]], -0.2, -0.15 + (i % 2) * 0.01);
    }
    g.box('woodD', a0 + 0.04, 0.35, -0.15, a1 - 0.04, 0.46, -0.11);
    g.box('woodD', a0 + 0.04, 1.42, -0.15, a1 - 0.04, 1.53, -0.11);
    g.box('iron', 1.3, 0.95, -0.12, 1.36, 1.06, -0.06);
  }
  surround(g, f.acc, a0, a1, 0, spring, 0.1, true);
  if (step) {
    g.bevel('stone', 0.32, -0.12, -0.06, 1.68, 0.05, 0.45, 0.04);
    const { n: steps, go } = doorSteps('past', f.frontDrop, f.frontRoom ?? Infinity);
    for (let k = 0; k < steps; k++) {
      const top = 0.05 - 0.22 * (k + 1);
      g.bevel('stone', 0.3 - 0.02 * k, top - 0.24 - (k === steps - 1 ? f.frontDrop : 0), -0.06, 1.7 + 0.02 * k, top, 0.45 + go * (k + 1), 0.04);
    }
  }
  if (lantern) {
    const la = f.a1 >= 1.86 ? 1.76 : f.a0 <= 0.14 ? 0.24 : null;
    if (la !== null) {
      g.rod('iron', g.P(la, 2.3, 0), g.P(la, 2.3, 0.3), 0.022, 4);
      g.bevel('iron', la - 0.1, 2.18, 0.2, la + 0.1, 2.27, 0.4, 0.02);
      g.box('lamp', la - 0.075, 1.96, 0.225, la + 0.075, 2.18, 0.375);
      g.box('iron', la - 0.09, 1.92, 0.21, la + 0.09, 1.96, 0.39);
      ctx.movers.push({ kind: 'lamp', at: g.P(la, 2.07, 0.3), h: f.h });
    }
  }
}

/**
 * A town house's wide opening (town.js): a cargo door, a market's open front, a shed's face. Timber jambs and a
 * heavy lintel, the leaves folded back inside, a stone threshold and a step down to the ground.
 */
function gate(g, f) {
  const [a0, a1] = f.gate ?? [0.12, 1.88], top = 2.2;
  wall(g, f.wall, f.a0, f.a1, f.b0, LEVEL, [[a0, a1, 0, top]]);
  g.bevel('woodD', Math.max(f.a0, a0 - 0.12), top - 0.02, -T - 0.02, Math.min(f.a1, a1 + 0.12), top + 0.18, 0.08, 0.02);
  for (const a of [a0 - 0.1, a1]) if (a >= f.a0 - 1e-6 && a + 0.1 <= f.a1 + 1e-6) g.box('woodD', a, 0, -T - 0.02, a + 0.1, top, 0.05);
  g.bevel('stone', a0, -0.12, -T, a1, 0.03, 0.12, 0.03);
  const steps = doorSteps('past', f.frontDrop ?? 0).n;
  for (let k = 0; k < steps; k++) {
    const y = 0.03 - 0.22 * (k + 1);
    g.bevel('stone', a0 + 0.05, y - 0.24 - (k === steps - 1 ? f.frontDrop : 0), 0.08, a1 - 0.05, y, 0.12 + 0.3 * (k + 1), 0.04);
  }
}

/** A French door onto a small wooden balcony on brackets. */
function balcony(g, f) {
  const a0 = 0.56, a1 = 1.44, b1 = 2.05;
  wall(g, f.wall, f.a0, f.a1, f.b0, LEVEL, [[a0, a1, 0, b1]]);
  g.box('glass', a0, 0, -T, a1, b1, -0.2);
  const m = (a0 + a1) / 2, fw = 0.05, c0 = -0.2, c1 = -0.14;
  for (const [u0, u1] of [[a0, m], [m, a1]]) {
    g.box('woodL', u0, 0, c0, u0 + fw, b1, c1); g.box('woodL', u1 - fw, 0, c0, u1, b1, c1);
    g.box('woodL', u0, b1 - fw, c0, u1, b1, c1); g.box('woodL', u0, 0, c0, u1, 0.68, c1 - 0.01);
    g.box('woodL', u0, 1.36, c0, u1, 1.4, c1 - 0.01);
  }
  surround(g, f.acc, a0, a1, 0.05, b1, 0.09);
  g.bevel('wood', 0.18, -0.13, -0.02, 1.82, 0.0, 0.86, 0.025);
  for (const a of [0.34, 1.66]) { g.rod('wood', g.P(a, -0.8, 0.0), g.P(a, -0.1, 0.7), 0.04, 4); g.box('wood', a - 0.05, -0.85, 0, a + 0.05, -0.1, 0.12); }
  const posts = 8;
  for (let i = 0; i <= posts; i++) { const a = 0.24 + (1.52 * i) / posts; g.box('wood', a - 0.025, 0, 0.76, a + 0.025, 0.9, 0.81); }
  for (const a of [0.24, 1.76]) for (const c of [0.27, 0.52]) g.box('wood', a - 0.025, 0, c - 0.025, a + 0.025, 0.9, c + 0.025);
  g.bevel('woodL', 0.18, 0.88, 0.73, 1.82, 0.96, 0.84, 0.015);
  g.bevel('woodL', 0.18, 0.88, -0.02, 0.27, 0.96, 0.84, 0.015);
  g.bevel('woodL', 1.73, 0.88, -0.02, 1.82, 0.96, 0.84, 0.015);
  g.box('wood', 0.2, 0.12, 0.75, 1.8, 0.17, 0.82);
  if (f.h < 0.6) {
    const a = f.h < 0.3 ? 0.42 : 1.58;
    g.cyl('pot', ...[a, 0.52], 0.12, 0, 0.24, 7, 0.15);
    g.blob(f.h < 0.15 ? 'flower' : 'leaf', ...g.P(a, 0.36, 0.52), 0.17, f.h * 31, 0.3);
  }
}

/** An upper door reached by a whitewashed outside stair that runs down the wall to its left. */
function stair(g, f, ctx) {
  door(g, f, ctx, false, false, false);
  const drop = LEVEL, depth = 1.02, w = f.wall;
  // The landing, on a solid whitewashed block.
  g.bevel('stone', 0.22, -0.14, -0.02, 1.78, 0.04, depth + 0.04, 0.03);
  g.box(w, 0.25, -drop - 0.4 - f.drop2, 0, 1.75, -0.14, depth);
  // The parapet round the landing.
  g.bevel(w, 0.25, 0.04, depth - 0.14, 1.75, 0.62, depth, 0.04);
  g.bevel(w, 1.61, 0.04, 0, 1.75, 0.62, depth, 0.04);
  // The flight, down to the left.
  const n = 10, run = 2.15, rise = drop / n;
  for (let k = 1; k < n; k++) {
    const aR = 0.25 - (run * (k - 1)) / (n - 1), aL = 0.25 - (run * k) / (n - 1), top = -rise * k;
    g.box(w, aL, -drop - 0.4 - f.drop2, 0, aR, top - 0.05, depth - 0.14);
    g.bevel('stone', aL - 0.02, top - 0.06, -0.01, aR + 0.01, top, depth - 0.12, 0.015);
  }
  const aEnd = 0.25 - run;
  g.extrudeAB(w, [[aEnd, -drop], [0.25, -0.02], [0.25, 0.56], [aEnd, -drop + 0.58]], depth - 0.14, depth);
}

/** Fishing nets hung on pegs, a row of floats, and a ring buoy. */
function nets(g, f) {
  const cols = 5, rows = 4, a0 = 0.28, a1 = 1.3;
  const pt = (i, j) => {
    const t = i / (cols - 1), a = a0 + (a1 - a0) * t;
    const sag = 0.22 * Math.sin(Math.PI * t) * (j / (rows - 1) + 0.3);
    return g.P(a + (j / rows) * 0.06 * (t - 0.5), 2.05 - j * 0.3 - sag, 0.05 + 0.025 * j);
  };
  for (let i = 0; i + 1 < cols; i++) for (let j = 0; j + 1 < rows; j++) {
    const p = pt(i, j), q = pt(i + 1, j), r = pt(i + 1, j + 1), s = pt(i, j + 1);
    g.rod('rope', p, q, 0.014, 3); g.rod('rope', p, s, 0.014, 3);
    if (j + 2 === rows) g.rod('rope', s, r, 0.014, 3);
    if (i + 2 === cols) g.rod('rope', q, r, 0.014, 3);
  }
  for (const a of [a0, a1]) g.box('woodD', a - 0.03, 2.02, 0, a + 0.03, 2.1, 0.12);
  for (let i = 0; i < 4; i++) g.blob('buoy', ...g.P(a0 + 0.15 + i * 0.25, 1.98 - 0.06 * Math.sin(i), 0.1), 0.06, i, 0.1);
  // The ring buoy.
  const cx = 1.62, cy = 1.3, R = 0.22, seg = 10;
  for (let i = 0; i < seg; i++) {
    const t0 = (i / seg) * Math.PI * 2, t1 = ((i + 1) / seg) * Math.PI * 2;
    g.rod(i % 2 ? 'buoy' : 'wall', g.P(cx + Math.cos(t0) * R, cy + Math.sin(t0) * R, 0.07), g.P(cx + Math.cos(t1) * R, cy + Math.sin(t1) * R, 0.07), 0.055, 5);
  }
  g.box('woodD', cx - 0.03, cy + R - 0.02, 0, cx + 0.03, cy + R + 0.1, 0.1);
}

/** Little things by a bare wall, now and then: pots, a bench, a tile panel. */
function plainDeco(g, f) {
  if (f.support === 'ground' && f.frontOpen && !f.underStair) {
    if (f.h < 0.3) {
      for (let i = 0; i < 3; i++) {
        const a = 0.45 + i * 0.5 + (f.h * 7 % 0.1), r = 0.12 + ((i * 7 + f.h * 13) % 1) * 0.06;
        g.cyl('pot', a, 0.28, r * 0.75, 0, r * 1.6, 7, r);
        g.blob((i + Math.floor(f.h * 10)) % 3 === 0 ? 'flower' : 'leaf', ...g.P(a, r * 1.6 + r * 0.6, 0.28), r * 1.25, f.h * 17 + i, 0.3);
      }
    } else if (f.h < 0.45) {
      g.bevel('woodL', 0.35, 0.4, 0.05, 1.65, 0.48, 0.45, 0.02);
      g.bevel('stone', 0.42, 0, 0.08, 0.58, 0.4, 0.42, 0.03);
      g.bevel('stone', 1.42, 0, 0.08, 1.58, 0.4, 0.42, 0.03);
    }
  } else if (f.storey >= 1 && f.h > 0.82) {
    // A panel of painted tiles.
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) g.box((i + j) % 2 ? f.acc : 'wall', 0.78 + i * 0.22, 1.25 + j * 0.22, 0, 1.0 + i * 0.22, 1.47 + j * 0.22, 0.025);
  }
}

/** One outside face. */
export function face(ctx, f) {
  const { g } = ctx;
  f.a0 = !f.round && f.lConvex ? POST - 0.04 : 0;
  f.a1 = CELL - (!f.round && f.rConvex ? POST - 0.04 : 0);
  f.b0 = 0;
  f.drop2 = 0;
  // The ground under the stair's foot.
  if (f.module === 'stair') { const gm = ctx.groundMin(f.x - DIRS[f.d].u[0], f.z - DIRS[f.d].u[1]); f.drop2 = gm === null ? 0 : Math.max(0, floorY(f.l - 1) - gm); }
  g.cont = { l: !f.lConvex && !f.round, r: !f.rConvex && !f.round, b: f.support === 'cell' && !f.open, t: !f.top };
  switch (f.module) {
    case 'window': window_(g, f, false); break;
    case 'flowers': window_(g, f, true); break;
    case 'small': small(g, f); break;
    case 'door': door(g, f, ctx); break;
    case 'balcony': balcony(g, f); break;
    case 'gate': gate(g, f); break;
    case 'stair': stair(g, f, ctx); break;
    case 'nets': wall(g, f.wall, f.a0, f.a1, 0, LEVEL); if (!g.low) nets(g, f); break;
    default: wall(g, f.wall, f.a0, f.a1, 0, LEVEL); if (!g.low) plainDeco(g, f);
  }
  // The ground storey: a course of rough stones, and the foundation down to the ground.
  if ((f.support === 'hang' && !f.arch) || f.support === 'stilts') g.bevel('woodD', f.a0 - 0.02, -0.24, -T, f.a1 + 0.02, 0.04, 0.09, 0.03);
  if (f.support === 'ground') {
    const skip = f.module === 'door' ? [0.4, 1.6] : f.module === 'gate' ? f.gate ?? [0.12, 1.88] : null;
    // Stones laid along the whole wall line, not cell by cell: their joints come from where they are on the
    // line (a hash of the line and the stone's number), so a course runs on unbroken from one cell to the next.
    const line = `${f.d},${f.d === 'n' || f.d === 's' ? f.z * 2 + (f.d === 's' ? 2 : 0) : f.x * 2 + (f.d === 'e' ? 2 : 0)},${f.l}`;
    const s0 = f.sAt(0), sgn = f.sDir;
    const joint = (k) => k * 0.5 + unit(line, 3, k) * 0.22;
    const lo = Math.min(s0 + sgn * f.a0, s0 + sgn * f.a1), hi = Math.max(s0 + sgn * f.a0, s0 + sgn * f.a1);
    if (g.low) g.box('stone', f.a0, -0.02, -0.05, f.a1, 0.4, 0.06, 16);
    else for (let k = Math.floor(lo / 0.5) - 1; joint(k) < hi; k++) {
      const p0 = Math.max(lo, joint(k)), p1 = Math.min(hi, joint(k + 1));
      if (p1 - p0 < 0.03) continue;
      let a = (p0 - s0) * sgn, b = (p1 - s0) * sgn;
      if (a > b) [a, b] = [b, a];
      if (skip && !(b <= skip[0] || a >= skip[1])) continue;
      const o = unit(line, 4, k), full = joint(k) >= lo - 1e-6 && joint(k + 1) <= hi + 1e-6;
      const top = 0.36 + o * 0.08, out = 0.05 + o * 0.035;
      if (full) g.bevel(k % 3 === 1 ? 'stoneB' : 'stone', a + 0.012, -0.02, -0.05, b - 0.012, top, out, 0.045, false);
      else g.box(k % 3 === 1 ? 'stoneB' : 'stone', a + (joint(k) >= lo - 1e-6 ? 0.012 : 0), -0.02, -0.05, b - (joint(k + 1) <= hi + 1e-6 ? 0.012 : 0), top, out, 16);
    }
    // The foundation: courses of dressed stone down to the lowest ground.
    g.box('stoneB', f.a0, -f.drop - 0.3, -T, f.a1, -0.02, 0.03, 16);
    for (let r = 0, y = -0.02; !g.low && y > -f.drop - 0.25 && r < 8; r++, y -= 0.42) {
      let a = f.a0 - 0.02, i = 0;
      while (a < f.a1 - 0.05) {
        const w = 0.5 + unit(f.key, 6 + r, i) * 0.4, b = Math.min(f.a1 + 0.02, a + w);
        g.bevel(i % 2 ? 'stone' : 'stoneB', a + 0.015, y - 0.4, -0.04, b - 0.015, y - 0.01, 0.07, 0.04, false);
        a = b; i++;
      }
    }
  }
  // A cornice under the eaves.
  if (f.top) g.box(f.wall, f.a0 - (f.lConvex ? 0.03 : 0), LEVEL - 0.14, -0.06, f.a1 + (f.rConvex ? 0.03 : 0), LEVEL + 0.02, 0.07, 16 | (f.lConvex ? 0 : 1) | (f.rConvex ? 0 : 2));
}

/** One outside corner at one level: a rounded whitewash post, with stone quoins up it now and then. */
export function corner(ctx, k, kind) {
  const { g } = ctx;
  const [px, py, pz] = k.P, [ix, , iz] = k.n1, [jx, , jz] = k.n2;
  const W = (i, j) => [px + ix * i + jx * j, pz + iz * i + jz * j];
  const p = 0.035, h = POST, ch = 0.11;
  const shape = [W(p, -h + p), W(p, p - ch), W(p - ch, p), W(-h + p, p), W(-h + p, -h + p)];
  const ground = k.support === 'ground';
  const y0 = ground ? py - k.drop - 0.3 : k.support === 'hang' || k.support === 'stilts' ? py - 0.24 : py;
  g.identity();
  g.extrudeAC(ctx.tone.wall, shape, y0, py + LEVEL + (k.top ? 0.02 : 0));
  if (ground) g.extrudeAC('stoneB', [W(p + 0.06, -h), W(p + 0.06, p + 0.06), W(-h, p + 0.06), W(-h, -h)], y0, py - 0.02);
  if (kind === 'quoin' && !ctx.low) {
    const n = 5;
    for (let i = 0; i < n; i++) {
      const b0 = (ground ? 0.42 : 0.06) + i * ((LEVEL - (ground ? 0.5 : 0.14)) / n), b1 = b0 + 0.3;
      const long = (i + k.l) % 2 === 0, la = long ? 0.62 : 0.36, lb = long ? 0.36 : 0.62;
      const o = 0.03 + unit(String(i), k.h * 1e6 >>> 0) * 0.02;
      g.frame([px, py, pz], [-jx, 0, -jz], [0, 1, 0], [ix, 0, iz]);
      g.bevel('stone', -p - o, b0, -0.12, la, b1, p + o, 0.035, false);
      g.frame([px, py, pz], [-ix, 0, -iz], [0, 1, 0], [jx, 0, jz]);
      g.bevel('stone', -p - o, b0, -0.12, lb, b1, p + o, 0.035, false);
    }
  }
}

// ---- roofs ------------------------------------------------------------------------------------------------------

const slopeOf = (W) => (W <= 2 ? 0.85 : W <= 4 ? 0.66 : W <= 6 ? 0.56 : 0.5);
const EAVE = 0.42, VERGE = 0.3;

/** The roof planes of a wing, in world points, each with its uphill direction; and its ridges and gables. */
export function wingShape(w, has) {
  const L = w.level, y0 = floorY(L + 1);
  const ax = w.axis === 'x';
  const A0 = (ax ? w.x0 : w.z0) * CELL, A1 = (ax ? w.x1 : w.z1) * CELL;
  const C0 = (ax ? w.z0 : w.x0) * CELL, C1 = (ax ? w.z1 : w.x1) * CELL, Cm = (C0 + C1) / 2, W = C1 - C0;
  const s = slopeOf(W), H = s * W / 2;
  const P = (a, c, y) => (ax ? [a, y0 + y, c] : [c, y0 + y, a]);
  // Is anything built beyond an end (the roof runs on into another wing, or butts on a taller wall)?
  const beyond = (e) => {
    for (let i = 0; i < w.width; i++) {
      const [x, z] = ax ? [e ? w.x1 : w.x0 - 1, w.z0 + i] : [w.x0 + i, e ? w.z1 : w.z0 - 1];
      if (has(x, L, z)) return true;
    }
    return false;
  };
  const g0 = w.flush[0] ? 0 : VERGE, g1 = w.flush[1] ? 0 : VERGE;
  const planes = [], ridges = [], gables = [];
  const downC = (sgn) => (ax ? [0, 0, sgn] : [sgn, 0, 0]);
  const downA = (sgn) => (ax ? [sgn, 0, 0] : [0, 0, sgn]);
  let top = H;
  if (w.kind === 'shed') {
    const hi = w.shedSide === 1 ? 0 : 1;              // high along C0 (side 0) or C1 (side 1)
    const sh = Math.min(s, 1.9 / W), Hs = sh * W;
    top = Hs;
    const Chi = hi ? C1 : C0, Clo = hi ? C0 : C1, sg = hi ? -1 : 1;   // downhill sign along c
    const lo = -sh * EAVE;
    planes.push({ pts: [P(A0 - g0, Clo + sg * EAVE, lo), P(A1 + g1, Clo + sg * EAVE, lo), P(A1 + g1, Chi, Hs), P(A0 - g0, Chi, Hs)], down: downC(sg) });
    ridges.push([P(A0 - g0, Chi, Hs + 0.06), P(A1 + g1, Chi, Hs + 0.06)]);
    for (const e of [0, 1]) if (!beyond(e)) gables.push({ pts: [P(e ? A1 : A0, C0, 0), P(e ? A1 : A0, C1, 0), P(e ? A1 : A0, Chi, Hs)], inward: downA(e ? -1 : 1) });
  } else if (w.kind === 'hip') {
    const lo = -s * EAVE, r0 = A0 + W / 2, r1 = A1 - W / 2;
    planes.push({ pts: dedupe([P(A0 - EAVE, C0 - EAVE, lo), P(A1 + EAVE, C0 - EAVE, lo), P(r1, Cm, H), P(r0, Cm, H)]), down: downC(-1) });
    planes.push({ pts: dedupe([P(A1 + EAVE, C1 + EAVE, lo), P(A0 - EAVE, C1 + EAVE, lo), P(r0, Cm, H), P(r1, Cm, H)]), down: downC(1) });
    planes.push({ pts: [P(A0 - EAVE, C1 + EAVE, lo), P(A0 - EAVE, C0 - EAVE, lo), P(r0, Cm, H)], down: downA(-1) });
    planes.push({ pts: [P(A1 + EAVE, C0 - EAVE, lo), P(A1 + EAVE, C1 + EAVE, lo), P(r1, Cm, H)], down: downA(1) });
    if (r1 - r0 > 0.01) ridges.push([P(r0, Cm, H + 0.12), P(r1, Cm, H + 0.12)]);
    for (const [ea, ec, ra] of [[A0 - EAVE, C0 - EAVE, r0], [A0 - EAVE, C1 + EAVE, r0], [A1 + EAVE, C0 - EAVE, r1], [A1 + EAVE, C1 + EAVE, r1]]) ridges.push([P(ea, ec, lo + 0.12), P(ra, Cm, H + 0.12)]);
  } else {
    const lo = -s * EAVE;
    planes.push({ pts: [P(A0 - g0, C0 - EAVE, lo), P(A1 + g1, C0 - EAVE, lo), P(A1 + g1, Cm, H), P(A0 - g0, Cm, H)], down: downC(-1) });
    planes.push({ pts: [P(A1 + g1, C1 + EAVE, lo), P(A0 - g0, C1 + EAVE, lo), P(A0 - g0, Cm, H), P(A1 + g1, Cm, H)], down: downC(1) });
    ridges.push([P(A0 - g0 - 0.05, Cm, H + 0.12), P(A1 + g1 + 0.05, Cm, H + 0.12)]);
    for (const e of [0, 1]) if (!beyond(e)) gables.push({ pts: [P(e ? A1 : A0, C0, 0), P(e ? A1 : A0, C1, 0), P(e ? A1 : A0, Cm, H)], inward: downA(e ? -1 : 1), vent: H > 1.0 ? P(e ? A1 : A0, Cm, H * 0.42) : null });
  }
  /** The roof's height over the wall top at a world point inside the wing (for chimneys). */
  const heightAt = (x, z) => {
    const a = ax ? x : z, c = ax ? z : x;
    if (w.kind === 'shed') { const sh = Math.min(s, 1.9 / W); return sh * (w.shedSide === 1 ? C1 - c : c - C0); }
    let h = s * (W / 2 - Math.abs(c - Cm));
    if (w.kind === 'hip') h = Math.min(h, s * (a - A0), s * (A1 - a));
    return h;
  };
  return { planes, ridges, gables, y0, top, heightAt, A0, A1, C0, C1, s };
}

const dedupe = (pts) => pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-6; });

/** A roof plane laid in courses of tiles: wedge-shaped strips, thick at their lower edge. */
function courses(g, plane, key) {
  const [dx, , dz] = plane.down;
  const t = (p) => -(p[0] * dx + p[2] * dz);   // grows uphill
  let tmin = Infinity, tmax = -Infinity;
  for (const p of plane.pts) { tmin = Math.min(tmin, t(p)); tmax = Math.max(tmax, t(p)); }
  const n = Math.max(3, Math.round((tmax - tmin) / 0.3));
  // The plane's upward normal.
  const [a, b, c] = plane.pts;
  let nrm = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
  if (nrm[1] < 0) nrm = nrm.map((v) => -v);
  for (let k = 0; k < n; k++) {
    const t0 = tmin + ((tmax - tmin) * k) / n, t1 = tmin + ((tmax - tmin) * (k + 1)) / n;
    const strip = clip(clip(plane.pts, (p) => t(p) - t0 + 1e-9), (p) => t1 - t(p) + 1e-9);
    if (strip.length < 3) continue;
    const th = (p) => 0.15 - 0.09 * Math.min(1, Math.max(0, (t(p) - t0) / (t1 - t0)));
    const top = strip.map((p) => { const h = th(p); return [p[0] + nrm[0] * h, p[1] + nrm[1] * h, p[2] + nrm[2] * h]; });
    const mat = unit(key, k, 9) < 0.14 ? 'tileB' : 'tile';
    g.loft(mat, strip, top);
  }
}

/** The tops: roof wings (tiles, ridges, gables), chimneys and dormers. */
export function tops(ctx) {
  const { g, b, has, tone } = ctx;
  const shapes = b.wings.map((w) => wingShape(w, has));
  g.identity();
  b.wings.forEach((w, wi) => {
    const sh = shapes[wi];
    if (w.kind === 'terrace') { terrace(ctx, w); return; }
    sh.planes.forEach((pl, i) => courses(g, pl, `${w.x0},${w.z0},${w.level},${i}`));
    for (const [p, q] of sh.ridges) g.rod('ridge', p, q, 0.13, 6);
    for (const gb of sh.gables) {
      const [ix, , iz] = gb.inward;
      const back = gb.pts.map((p) => [p[0] + ix * T, p[1], p[2] + iz * T]);
      g.loft(tone.wall, gb.pts, back);
      if (gb.vent) {
        const [vx, vy, vz] = gb.vent, out = [-ix, 0, -iz], side = [iz, 0, -ix];
        const ring = (o) => Array.from({ length: 8 }, (_, i) => { const t = (i / 8) * Math.PI * 2; return [vx + side[0] * Math.cos(t) * 0.16 + out[0] * o, vy + Math.sin(t) * 0.16, vz + side[2] * Math.cos(t) * 0.16 + out[2] * o]; });
        g.loft('woodD', ring(-0.01), ring(0.02));
        const ring2 = (o) => Array.from({ length: 8 }, (_, i) => { const t = (i / 8) * Math.PI * 2; return [vx + side[0] * Math.cos(t) * 0.22 + out[0] * o, vy + Math.sin(t) * 0.22, vz + side[2] * Math.cos(t) * 0.22 + out[2] * o]; });
        g.loft(ctx.tone.acc, ring2(0.0), ring2(0.015));
      }
    }
  });
  // Round towers: a cone of tiles.
  for (const k of ctx.round) if (b.roofs[k] !== undefined) {
    const [x, l, z] = k.split(',').map(Number);
    cone(g, (x + 0.5) * CELL, floorY(l + 1), (z + 0.5) * CELL, k);
  }
  // Chimneys and dormers.
  for (const [k, item] of Object.entries(b.roofs)) {
    if (item === 'none' || ctx.round.has(k)) continue;
    const [x, l, z] = k.split(',').map(Number);
    const cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL, y0 = floorY(l + 1);
    if (item === 'chimney') {
      let h = 0;
      shapes.forEach((sh, i) => { const w = b.wings[i]; if (w.level === l && x >= w.x0 && x < w.x1 && z >= w.z0 && z < w.z1) h = Math.max(h, sh.heightAt(cx, cz)); });
      const ridge = Math.max(...shapes.filter((_, i) => b.wings[i].level === l).map((sh) => sh.top), 0);
      const top = y0 + Math.max(h + 0.8, Math.min(ridge + 0.35, h + 1.6));
      g.identity();
      g.bevel(tone.wall, cx - 0.3, y0 - 0.2, cz - 0.3, cx + 0.3, top, cz + 0.3, 0.05);
      g.bevel('stone', cx - 0.38, top, cz - 0.38, cx + 0.38, top + 0.09, cz + 0.38, 0.03);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.box(tone.wall, cx + sx * 0.28 - 0.06, top + 0.09, cz + sz * 0.28 - 0.06, cx + sx * 0.28 + 0.06, top + 0.26, cz + sz * 0.28 + 0.06);
      g.frame([cx, top + 0.26, cz], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
      g.extrudeAB('tile', [[-0.42, 0], [0.42, 0], [0.42, 0.04], [0, 0.26], [-0.42, 0.04]], -0.42, 0.42);
    } else if (item === 'dormer') {
      const d = b.dormerDir[k];
      if (!d) continue;
      const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
      const ox = cx + dx * CELL / 2 - ux * CELL / 2, oz = cz + dz * CELL / 2 - uz * CELL / 2;
      g.frame([ox, y0, oz], [ux, 0, uz], [0, 1, 0], [dx, 0, dz]);
      const wm = tone.wall;
      g.box(wm, 0.45, -0.3, -1.7, 0.6, 1.0, -0.22);
      g.box(wm, 1.4, -0.3, -1.7, 1.55, 1.0, -0.22);
      g.box(wm, 0.6, -0.3, -0.36, 1.4, 0.22, -0.22);
      g.box(wm, 0.6, 0.86, -0.36, 1.4, 1.0, -0.22);
      g.box('glass', 0.6, 0.22, -1.0, 1.4, 0.86, -0.36);
      g.box('woodL', 0.97, 0.22, -0.4, 1.03, 0.86, -0.33);
      g.box('woodL', 0.6, 0.52, -0.4, 1.4, 0.56, -0.33);
      g.bevel('stone', 0.52, 0.14, -0.3, 1.48, 0.23, -0.12, 0.02);
      g.extrudeAB(wm, [[0.45, 1.0], [1.55, 1.0], [1.0, 1.36]], -1.7, -0.22);
      g.extrudeAB('tile', [[0.3, 0.86], [1.0, 1.4], [1.0, 1.52], [0.3, 0.98]], -1.75, -0.08);
      g.extrudeAB('tile', [[1.0, 1.4], [1.7, 0.86], [1.7, 0.98], [1.0, 1.52]], -1.75, -0.08);
      g.rod('ridge', g.P(1.0, 1.5, -1.75), g.P(1.0, 1.5, -0.06), 0.08, 5);
    }
  }
}

/** A cone of tiles in courses over a round tower, with a little finial. */
function cone(g, cx, y0, cz, key) {
  const R = 1.42, H = 2.3, n = 5, seg = 14;
  g.identity();
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const r0 = R * (1 - t0), r1 = R * (1 - t1) + 0.02, ya = y0 - 0.3 + H * t0, yb = y0 - 0.3 + H * t1;
    g.cyl(unit(key, i, 9) < 0.2 ? 'tileB' : 'tile', cx, cz, r0, ya, yb + 0.1, seg, r1);
  }
  g.cyl('ridge', cx, cz, 0.12, y0 - 0.3 + H, y0 + H - 0.05, 6, 0.08);
  g.blob('ridge', cx, y0 + H, cz, 0.13, 1, 0.05);
}

/** A flat terrace with a whitewashed parapet, where a wing meets a taller part of the house. */
function terrace(ctx, w) {
  const { g, has, tone } = ctx, l = w.level, y = floorY(l + 1);
  g.identity();
  for (let x = w.x0; x < w.x1; x++) for (let z = w.z0; z < w.z1; z++) {
    const hatch = ctx.hatch(x, l, z);
    for (const r of hatch ? rectMinus([x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL], [hatch]) : [[x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL]]) g.box('stone', r[0], y - 0.05, r[1], r[2], y + 0.1, r[3]);
    g.identity();
    for (const d of ['n', 'e', 's', 'w']) {
      const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
      if (has(x + dx, l, z + dz)) continue;
      const ox = (x + 0.5) * CELL + dx * CELL / 2 - ux * CELL / 2, oz = (z + 0.5) * CELL + dz * CELL / 2 - uz * CELL / 2;
      g.frame([ox, y, oz], [ux, 0, uz], [0, 1, 0], [dx, 0, dz]);
      g.bevel(tone.wall, -0.02, -0.02, -0.24, CELL + 0.02, 0.62, 0.04, 0.06);
    }
    if (!ctx.hatch(x, l, z) && unit(`${x},${l},${z}`, ctx.seed, 31) < 0.35) {
      g.identity();
      const px = x * CELL + 0.5, pz = z * CELL + 0.5;
      g.cyl('pot', px, pz, 0.14, y + 0.1, y + 0.42, 7, 0.19);
      g.blob('flower', px, y + 0.58, pz, 0.24, x + z, 0.3);
    }
  }
}

/** What stands under a cell that does not sit on the ground or on another: stilts, a jetty, a vault, an arcade. */
export function cell(ctx, c) {
  const { g } = ctx;
  const x0 = c.x * CELL, z0 = c.z * CELL, floor = floorY(c.l), cx = x0 + CELL / 2, cz = z0 + CELL / 2;
  const gr = ctx.world.ground(c.x, c.z);
  g.identity();
  if (c.open) return arcade(ctx, c, gr);
  if (c.support === 'stilts') return stilts(ctx, c, gr);
  if (c.support !== 'hang') return;
  if (c.under?.kind === 'arch') {
    drawVault(g, ctx, c.x, c.l, c.z, c.under, { soffit: 'stone', wall: ctx.tone.wall, ring: 'stone', ring2: 'stoneB', t: T });
    return;
  }
  // A jetty: a plank floor on joists whose ends show, and braces down to the wall that carries it.
  g.box('wood', x0, floor - 0.26, z0, x0 + CELL, floor - 0.02, z0 + CELL);
  for (const d of ['n', 'e', 's', 'w']) {
    const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
    if (ctx.has(c.x + dx, c.l, c.z + dz)) continue;
    const ox = cx + dx * CELL / 2 - ux * CELL / 2, oz = cz + dz * CELL / 2 - uz * CELL / 2;
    g.frame([ox, floor, oz], [ux, 0, uz], [0, 1, 0], [dx, 0, dz]);
    for (let i = 0; i < 5; i++) { const a = 0.2 + i * 0.4; g.bevel('woodD', a - 0.07, -0.42, -0.3, a + 0.07, -0.24, 0.2, 0.02); }
  }
  const t = c.under?.toward;
  if (t) {
    const { d: [dx, dz], u: [ux, uz] } = DIRS[t];
    // The boundary toward the support, seen from the hanging side.
    const ox = cx + dx * CELL / 2 + ux * CELL / 2, oz = cz + dz * CELL / 2 + uz * CELL / 2;
    g.frame([ox, floor, oz], [-ux, 0, -uz], [0, 1, 0], [-dx, 0, -dz]);
    for (const a of [0.45, 1.55]) {
      g.rod('woodD', g.P(a, -1.35, 0.05), g.P(a, -0.3, 1.3), 0.06, 4);
      g.bevel('woodD', a - 0.08, -1.5, -0.05, a + 0.08, -1.25, 0.12, 0.02);
    }
  }
}

/** A hut over the water: piles, braces, a plank deck round it with a rope rail, and a ladder. */
function stilts(ctx, c, gr) {
  const { g } = ctx;
  const x0 = c.x * CELL, z0 = c.z * CELL, floor = floorY(c.l);
  const bottom = (gr ? gr.min : 0) - 1.5;
  g.identity();
  g.box('woodD', x0, floor - 0.32, z0, x0 + CELL, floor - 0.02, z0 + CELL);
  for (const [px, pz] of [[0.25, 0.25], [1.75, 0.25], [0.25, 1.75], [1.75, 1.75]]) g.cyl('woodD', x0 + px, z0 + pz, 0.13, bottom, floor - 0.2, 6, 0.11);
  for (const d of ['n', 'e', 's', 'w']) {
    const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
    if (ctx.has(c.x + dx, c.l, c.z + dz)) continue;
    const ox = x0 + CELL / 2 + dx * CELL / 2 - ux * CELL / 2, oz = z0 + CELL / 2 + dz * CELL / 2 - uz * CELL / 2;
    g.frame([ox, floor, oz], [ux, 0, uz], [0, 1, 0], [dx, 0, dz]);
    g.rod('wood', g.P(0.25, -0.4, -0.25), g.P(1.75, -1.9, -0.25), 0.045, 4);
    g.rod('wood', g.P(1.75, -0.4, -0.25), g.P(0.25, -1.9, -0.25), 0.045, 4);
    // The deck, plank by plank, and its outer posts with a rope.
    const wide = c.doorDirs.includes(d) ? 1.3 : 0.75;
    const sideL = !ctx.has(c.x - ux, c.l, c.z - uz), sideR = !ctx.has(c.x + ux, c.l, c.z + uz);
    const a0 = sideL ? -0.75 : 0, a1 = CELL + (sideR ? 0.75 : 0);
    for (let p = 0; p * 0.26 < wide; p++) g.box(p % 3 === 1 ? 'woodL' : 'wood', a0, -0.12, p * 0.26 + 0.01, a1, -0.02 + (p % 2) * 0.01, Math.min(wide, p * 0.26 + 0.24));
    for (const a of [a0 + 0.1, (a0 + a1) / 2, a1 - 0.1]) { g.cyl('woodD', a, wide - 0.08, 0.07, bottom - floor, 0.75, 6); }
    g.rod('rope', g.P(a0 + 0.1, 0.7, wide - 0.08), g.P((a0 + a1) / 2, 0.55, wide - 0.08), 0.025, 4);
    g.rod('rope', g.P((a0 + a1) / 2, 0.55, wide - 0.08), g.P(a1 - 0.1, 0.7, wide - 0.08), 0.025, 4);
    if (c.doorDirs.includes(d)) {
      const la = 1.0;
      for (const a of [la - 0.22, la + 0.22]) g.box('wood', a - 0.03, bottom - floor + 1.0, wide, a + 0.03, 0.0, wide + 0.06);
      for (let i = 1; i < 7; i++) g.box('woodL', la - 0.22, -i * 0.36, wide, la + 0.22, -i * 0.36 + 0.05, wide + 0.07);
      g.blob('buoy', ...g.P(a1 - 0.3, 0.2, wide - 0.25), 0.16, c.x + c.z, 0.1);
    }
  }
}

/** A ground storey opened into an arcade: stone piers at the free corners, round arches on its open sides. */
function arcade(ctx, c, gr) {
  const { g } = ctx;
  const x0 = c.x * CELL, z0 = c.z * CELL, floor = floorY(c.l);
  const drop = gr ? Math.max(0, floor - gr.min) : 0.2;
  g.identity();
  for (const [px, pz] of c.freeCorners) {
    g.bevel('stone', px - 0.24, floor - drop - 0.2, pz - 0.24, px + 0.24, floor + 0.3, pz + 0.24, 0.05);
    g.bevel(ctx.tone.wall, px - 0.2, floor + 0.3, pz - 0.2, px + 0.2, floor + 1.5, pz + 0.2, 0.06);
    g.bevel('stone', px - 0.27, floor + 1.5, pz - 0.27, px + 0.27, floor + 1.64, pz + 0.27, 0.04);
  }
  g.box('stone', x0, floor - 0.3, z0, x0 + CELL, floor + 0.02, z0 + CELL);
  for (let i = 0; i < 4; i++) g.box('woodD', x0 + 0.15 + i * 0.5, floor + LEVEL - 0.34, z0, x0 + 0.33 + i * 0.5, floor + LEVEL - 0.1, z0 + CELL);
  g.box('wood', x0, floor + LEVEL - 0.1, z0, x0 + CELL, floor + LEVEL, z0 + CELL);
  for (const d of ['n', 'e', 's', 'w']) {
    const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
    if (ctx.has(c.x + dx, c.l, c.z + dz)) continue;
    const ox = x0 + CELL / 2 + dx * CELL / 2 - ux * CELL / 2, oz = z0 + CELL / 2 + dz * CELL / 2 - uz * CELL / 2;
    g.frame([ox, floor, oz], [ux, 0, uz], [0, 1, 0], [dx, 0, dz]);
    const a0 = 0.2, a1 = 1.8, spring = 1.64, rise = 0.55, n = 8;
    const ay = (a) => { const t = (a - (a0 + a1) / 2) / ((a1 - a0) / 2); return spring + rise * Math.sqrt(Math.max(0, 1 - t * t)); };
    for (let i = 0; i < n; i++) {
      const u0 = a0 + ((a1 - a0) * i) / n, u1 = a0 + ((a1 - a0) * (i + 1)) / n;
      g.extrudeAB(ctx.tone.wall, [[u0, ay(u0)], [u1, ay(u1)], [u1, LEVEL], [u0, LEVEL]], -T, 0);
      g.extrudeAB(i % 2 ? 'stone' : 'stoneB', [[u0, ay(u0) - 0.02], [u1, ay(u1) - 0.02], [u1, ay(u1) + 0.2], [u0, ay(u0) + 0.2]], 0, 0.05);
    }
    g.box(ctx.tone.wall, -0.02, spring, -T, a0, LEVEL, 0);
    g.box(ctx.tone.wall, a1, spring, -T, CELL + 0.02, LEVEL, 0);
  }
}
