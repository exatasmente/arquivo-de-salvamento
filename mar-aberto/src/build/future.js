// The future: solar. Smooth white volumes with rounded corners, ribbon windows and tall glass bays with thin
// frames, rounded balconies with glass rails, ground storeys opened onto slender columns, pods on legs over the
// water, cantilevers, round towers under a dome, and roofs of gardens, trees, tilted panels and wind spinners.
// Drawn for flat cel light with an ink outline: clean silhouettes and big shapes, few small parts.
import { DIRS } from './rules.js';
import { wall, roundedRect, ringPieces, drawVault } from './common.js';
import { DOOR_GAP_ROUND, doorSteps } from './plan.js';
import { rectMinus } from './interior.js';
import { unit } from './hash.js';
import { CELL, LEVEL, floorY } from '../world/island.js';

const T = 0.22;      // wall thickness
const RC = 0.6;      // the radius of a rounded corner
const PARAPET = 0.5;

const glassPane = (g, a0, a1, b0, b1, c = -0.08) => {
  g.box('glass', a0, b0, c - 0.05, a1, b1, c);
  // Two bright streaks across the pane: glass, in flat colour.
  const w = a1 - a0, h = b1 - b0;
  if (w > 0.4 && h > 0.5 && !g.low) {
    const k = Math.min(w, h) * 0.5;
    g.extrudeAB('glassHi', [[a0 + w * 0.18, b0 + h * 0.25], [a0 + w * 0.18 + 0.12, b0 + h * 0.25], [a0 + w * 0.18 + 0.12 + k, b0 + h * 0.25 + k], [a0 + w * 0.18 + k, b0 + h * 0.25 + k]], c, c + 0.005);
    g.extrudeAB('glassHi', [[a0 + w * 0.18 + 0.2, b0 + h * 0.25], [a0 + w * 0.18 + 0.24, b0 + h * 0.25], [a0 + w * 0.18 + 0.24 + k * 0.7, b0 + h * 0.25 + k * 0.7], [a0 + w * 0.18 + 0.2 + k * 0.7, b0 + h * 0.25 + k * 0.7]], c, c + 0.005);
  }
};
const mullion = (g, a, b0, b1, w = 0.04) => g.box('frame', a - w / 2, b0, -0.09, a + w / 2, b1, -0.03);

function band(g, f) {
  const b0 = 0.82, b1 = 1.95;
  wall(g, f.wall, f.a0, f.a1, 0, b0, [], T);
  wall(g, f.wall, f.a0, f.a1, b1, LEVEL, [], T);
  glassPane(g, f.a0, f.a1, b0, b1);
  g.box('frame', f.a0, b0 - 0.05, -0.14, f.a1, b0, 0.06);
  g.box('frame', f.a0, b1, -0.14, f.a1, b1 + 0.03, -0.02);
  mullion(g, 1.0, b0, b1);
}

function glass(g, f, fins) {
  glassPane(g, f.a0, f.a1, 0.08, LEVEL - 0.08);
  for (const a of [f.a0 + 0.03, 1.0, f.a1 - 0.03]) mullion(g, a, 0.08, LEVEL - 0.08);
  g.box('frame', f.a0, 0, -0.14, f.a1, 0.1, 0.04);
  g.box('frame', f.a0, LEVEL - 0.1, -0.14, f.a1, LEVEL, 0.04);
  g.box('frame', f.a0, 1.95, -0.09, f.a1, 1.99, -0.03);
  if (fins) for (const a of [0.42, 1.0, 1.58]) g.bevel(f.acc, a - 0.04, 0, 0, a + 0.04, LEVEL, 0.34, 0.015);
}

function door(g, f, ctx) {
  const a0 = f.round ? DOOR_GAP_ROUND[0] : 0.55, a1 = f.round ? DOOR_GAP_ROUND[1] : 1.45, b1 = 2.15;
  wall(g, f.wall, f.a0, f.a1, 0, LEVEL, [[a0, a1, 0, b1]], T);
  g.box(f.acc, a0, b1 - 0.06, -T, a1, b1, -0.02);
  // The glass leaf, swung in on its hinge at the left jamb.
  const fr = [g.o, g.ua, g.ub, g.uc, g.bend];
  const h = g.P(a0 + 0.03, 0, -T + 0.02), ang = 1.3;
  const ua = [g.ua[0] * Math.cos(ang) - g.uc[0] * Math.sin(ang), 0, g.ua[2] * Math.cos(ang) - g.uc[2] * Math.sin(ang)];
  const uc = [g.uc[0] * Math.cos(ang) + g.ua[0] * Math.sin(ang), 0, g.uc[2] * Math.cos(ang) + g.ua[2] * Math.sin(ang)];
  g.frame(h, ua, [0, 1, 0], uc);
  const w = Math.min(0.88, a1 - a0 - 0.06);
  g.box('glass', 0.06, 0.06, -0.035, w - 0.06, b1 - 0.1, -0.015);
  g.box(f.acc, 0, 0, -0.05, 0.06, b1 - 0.04, 0); g.box(f.acc, w - 0.06, 0, -0.05, w, b1 - 0.04, 0);
  g.box(f.acc, 0, 0, -0.05, w, 0.06, 0); g.box(f.acc, 0, b1 - 0.1, -0.05, w, b1 - 0.04, 0);
  g.box('metal', w - 0.14, 0.7, 0, w - 0.1, 1.5, 0.05);
  g.frame(fr[0], fr[1], fr[2], fr[3]);
  g.bend = fr[4];
  // The canopy: a rounded slab over the door, and a light under it.
  g.extrudeAC(f.acc, roundedRect(0.15, 0, 1.85, 0.85, 0.35, ['+-', '++'].map((k) => k), 3).map(([a, c]) => [a, c]), 2.3, 2.42);
  g.cyl('lamp', 1.0, 0.45, 0.09, 2.25, 2.3, 8);
  if (f.support !== 'stilts') {
    g.box('plinth', 0.3, -0.12, -0.02, 1.7, 0.02, 0.75);
    const { n: steps, go } = doorSteps('future', f.frontDrop, f.frontRoom ?? Infinity);
    for (let k = 0; k < steps; k++) { const top = 0.02 - 0.2 * (k + 1); g.box('plinth', 0.3, top - 0.2 - (k === steps - 1 ? f.frontDrop : 0), -0.02, 1.7, top, 0.75 + go * (k + 1)); }
  }
  ctx.movers.push({ kind: 'lamp', at: g.P(1.0, 2.25, 0.45), h: f.h });
}

/** A town house's wide opening (town.js): a frame in the accent, a slim lintel, a flush threshold, steps down. */
function gate(g, f) {
  const [a0, a1] = f.gate ?? [0.12, 1.88], b1 = 2.25;
  wall(g, f.wall, f.a0, f.a1, 0, LEVEL, [[a0, a1, 0, b1]], T);
  g.box(f.acc, a0, b1 - 0.08, -T, a1, b1, 0.04);
  for (const a of [a0, a1 - 0.06]) g.box(f.acc, a, 0, -T, a + 0.06, b1, 0.04);
  g.box('plinth', a0, -0.12, -T, a1, 0.02, 0.3);
  const steps = doorSteps('future', f.frontDrop ?? 0).n;
  for (let k = 0; k < steps; k++) { const top = 0.02 - 0.2 * (k + 1); g.box('plinth', a0 + 0.05, top - 0.2 - (k === steps - 1 ? f.frontDrop : 0), 0.0, a1 - 0.05, top, 0.3 + 0.28 * (k + 1)); }
}

function balcony(g, f) {
  const a0 = 0.3, a1 = 1.7, b1 = 2.2;
  wall(g, f.wall, f.a0, f.a1, 0, LEVEL, [[a0, a1, 0, b1]], T);
  glassPane(g, a0, a1, 0, b1, -0.11);
  mullion(g, 1.0, 0, b1); mullion(g, a0 + 0.02, 0, b1); mullion(g, a1 - 0.02, 0, b1);
  g.box('frame', a0, b1 - 0.04, -0.12, a1, b1, -0.03);
  g.extrudeAC(f.acc, roundedRect(0.05, -0.02, 1.95, 1.05, 0.42, ['+-', '++'], 4), -0.16, 0.04);
  // The glass rail, panel by panel, and its top rail.
  const rail = [[0.1, 0.0], [0.1, 0.96], [1.9, 0.96], [1.9, 0.0]];
  for (let i = 0; i + 1 < rail.length; i++) {
    const [p, q] = [rail[i], rail[i + 1]];
    g.loft('glass', [g.P(p[0], 0.04, p[1]), g.P(q[0], 0.04, q[1]), g.P(q[0], 0.98, q[1]), g.P(p[0], 0.98, p[1])],
      [g.P(p[0] - 0.01, 0.04, p[1] + 0.02), g.P(q[0] - 0.01, 0.04, q[1] + 0.02), g.P(q[0] - 0.01, 0.98, q[1] + 0.02), g.P(p[0] - 0.01, 0.98, p[1] + 0.02)]);
    g.rod('metal', g.P(p[0], 1.0, p[1]), g.P(q[0], 1.0, q[1]), 0.035, 5);
  }
}

function porthole(g, f) {
  const cx = 1.0, cy = 1.35, r = 0.45, a0 = cx - r, a1 = cx + r, b0 = cy - r, b1 = cy + r;
  wall(g, f.wall, f.a0, f.a1, 0, LEVEL, [[a0, a1, b0, b1]], T);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const u0 = a0 + (2 * r * i) / n, u1 = a0 + (2 * r * (i + 1)) / n;
    const h = (u) => Math.sqrt(Math.max(0, r * r - (u - cx) * (u - cx)));
    g.extrudeAB(f.wall, [[u0, cy + h(u0)], [u1, cy + h(u1)], [u1, b1], [u0, b1]], -T, 0);
    g.extrudeAB(f.wall, [[u0, b0], [u1, b0], [u1, cy - h(u1)], [u0, cy - h(u0)]], -T, 0);
  }
  const ring = (rr) => Array.from({ length: 14 }, (_, i) => { const t = (i / 14) * Math.PI * 2; return [cx + Math.cos(t) * rr, cy + Math.sin(t) * rr]; });
  g.extrudeAB('glass', ring(r), -0.16, -0.1);
  const o = ring(r + 0.1), q = ring(r - 0.01);
  for (let i = 0; i < 14; i++) { const j = (i + 1) % 14; g.extrudeAB(f.acc, [q[i], o[i], o[j], q[j]], -0.04, 0.05); }
}

function plain(g, f) {
  wall(g, f.wall, f.a0, f.a1, 0, LEVEL, [], T);
  if (f.storey >= 1 && f.h < 0.3) {
    // Vertical battens in the building's colour.
    for (let i = 0; i < 7; i++) { const a = f.a0 + 0.12 + ((f.a1 - f.a0 - 0.24) * i) / 6; g.box(f.acc, a - 0.05, 0.12, 0, a + 0.05, LEVEL - 0.12, 0.05); }
  }
}

/** One outside face. */
export function face(ctx, f) {
  const { g } = ctx;
  f.a0 = f.round || !f.lConvex ? 0 : RC;
  f.a1 = CELL - (f.round || !f.rConvex ? 0 : RC);
  g.cont = { l: !f.lConvex && !f.round, r: !f.rConvex && !f.round, b: f.support === 'cell' && !f.open, t: !f.top };
  switch (f.module) {
    case 'band': band(g, f); break;
    case 'glass': glass(g, f, false); break;
    case 'fins': glass(g, f, true); break;
    case 'door': door(g, f, ctx); break;
    case 'balcony': balcony(g, f); break;
    case 'gate': gate(g, f); break;
    case 'porthole': porthole(g, f); break;
    default: plain(g, f);
  }
  // A recessed plinth down to the ground: the house seems to float a hand above it.
  if (f.support === 'ground') g.box('plinth', f.a0, -f.drop - 0.3, -T, f.a1, 0.06, -0.07, 16 | (f.lConvex ? 0 : 1) | (f.rConvex ? 0 : 2));
  // A slab edge under a cantilever or a pod.
  if ((f.support === 'hang' && !f.arch) || f.support === 'stilts') g.box('slab', f.a0, -0.22, -T, f.a1, 0.04, 0.05, 0);
  if (f.top) {
    g.box('slab', f.a0, LEVEL - 0.02, -T, f.a1, LEVEL + PARAPET, 0.06, (f.lConvex ? 0 : 1) | (f.rConvex ? 0 : 2) | 4);
    const item = ctx.b.roofs[`${f.x},${f.l},${f.z}`];
    if (item === 'deck' || item === 'garden' || item === 'tree') {
      for (let i = 0; i <= (g.low ? -1 : 3); i++) { const a = f.a0 + 0.1 + ((f.a1 - f.a0 - 0.2) * i) / 3; g.box('metal', a - 0.025, LEVEL + PARAPET, -0.08, a + 0.025, LEVEL + 1.05, -0.03); }
      g.rod('metal', g.P(f.a0, LEVEL + 1.05, -0.055), g.P(f.a1, LEVEL + 1.05, -0.055), 0.035, 5);
    }
  }
}

/** One outside corner at one level: a quarter cylinder, glazed where both walls are glass. */
export function corner(ctx, k, kind) {
  const { g } = ctx;
  const [px, py, pz] = k.P, n1 = k.n1, n2 = k.n2;
  const cx = px - (n1[0] + n2[0]) * RC, cz = pz - (n1[2] + n2[2]) * RC;
  g.identity();
  const glassy = ['band', 'glass', 'fins'];
  let gl = null;
  if (kind === 'glass' && glassy.includes(k.fx) && glassy.includes(k.fz)) gl = k.fx === 'band' || k.fz === 'band' ? [0.82, 1.95] : [0.08, LEVEL - 0.08];
  const spans = gl ? [[0, gl[0]], [gl[1], LEVEL]] : [[0, LEVEL]];
  for (const [b0, b1] of spans) if (b1 - b0 > 1e-3) for (const piece of ringPieces(cx, cz, n1, n2, RC - T, RC, 4)) g.extrudeAC(ctx.tone.wall, piece, py + b0, py + b1);
  if (gl) {
    for (const piece of ringPieces(cx, cz, n1, n2, RC - 0.14, RC - 0.08, 4)) g.extrudeAC('glass', piece, py + gl[0], py + gl[1]);
    for (const piece of ringPieces(cx, cz, n1, n2, RC - 0.14, RC + 0.06, 4)) g.extrudeAC('frame', piece, py + gl[0] - 0.05, py + gl[0]);
  }
  if (k.support === 'ground') for (const piece of ringPieces(cx, cz, n1, n2, 0, RC - 0.07, 4)) g.extrudeAC('plinth', piece, py - k.drop - 0.3, py + 0.06);
  if ((k.support === 'hang' && !k.arch) || k.support === 'stilts') for (const piece of ringPieces(cx, cz, n1, n2, 0, RC + 0.05, 4)) g.extrudeAC('slab', piece, py - 0.22, py + 0.04);
  if (k.top) {
    for (const piece of ringPieces(cx, cz, n1, n2, RC - T, RC + 0.06, 4)) g.extrudeAC('slab', piece, py + LEVEL - 0.02, py + LEVEL + PARAPET);
    for (const piece of ringPieces(cx, cz, n1, n2, 0, RC - 0.05, 4)) g.extrudeAC('slab', piece, py + LEVEL - 0.05, py + LEVEL + 0.16);
  }
}

/** What stands under a cell that does not sit on the ground or on another: legs, a cantilever, a vault; or stilts. */
export function cell(ctx, c) {
  const { g } = ctx;
  const x0 = c.x * CELL, z0 = c.z * CELL, floor = floorY(c.l), cx = x0 + CELL / 2, cz = z0 + CELL / 2;
  g.identity();
  const gr = ctx.world.ground(c.x, c.z);
  if (c.open) {
    // Columns at the free corners, a soffit under the room above, paving under foot.
    for (const [px, pz] of c.freeCorners) g.cyl(ctx.tone.wall, px, pz, 0.15, floor - (gr ? Math.max(0, floor - gr.min) : 0) - 0.2, floor + LEVEL - 0.2, 10);
    g.box('slab', x0, floor + LEVEL - 0.24, z0, x0 + CELL, floor + LEVEL, z0 + CELL);
    g.box('plinth', x0, floor - 0.3, z0, x0 + CELL, floor + 0.03, z0 + CELL);
    return;
  }
  if (c.support === 'stilts') {
    const shape = roundedRect(x0 + 0.05, z0 + 0.05, x0 + CELL - 0.05, z0 + CELL - 0.05, 0.5, c.convexCorners, 3);
    g.extrudeAC(ctx.tone.acc, shape, floor - 0.42, floor - 0.2);
    const bottom = (gr ? gr.min : 0) - 1.4;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const top = [cx + sx * 0.55, floor - 0.42, cz + sz * 0.55], foot = [cx + sx * 0.85, bottom, cz + sz * 0.85];
      g.rod('metal', top, foot, 0.07, 6);
    }
    g.rod('metal', [cx - 0.75, floor - 1.6, cz - 0.75], [cx + 0.75, floor - 1.6, cz + 0.75], 0.035, 4);
    g.rod('metal', [cx + 0.75, floor - 1.6, cz - 0.75], [cx - 0.75, floor - 1.6, cz + 0.75], 0.035, 4);
    landing(ctx, c);
    return;
  }
  if (c.support === 'hang') {
    if (c.under?.kind === 'arch') { drawVault(g, ctx, c.x, c.l, c.z, c.under, { soffit: 'slab', wall: ctx.tone.wall, t: T }); return; }
    const shape = roundedRect(x0, z0, x0 + CELL, z0 + CELL, RC, c.convexCorners, 4);
    g.identity();
    g.extrudeAC('slab', shape, floor - 0.24, floor + 0.02);
    // Thin struts down to the ground, leaning back toward what carries the room.
    const t = c.under?.toward ? DIRS[c.under.toward].d : [0, 0];
    if (gr && !gr.wet && floor - gr.max > 1.5 && (unit(c.key, ctx.seed, 2) < 0.6)) {
      for (const s of [-1, 1]) {
        const side = t[0] ? [0, s] : [s, 0];
        const top = [cx - t[0] * 0.8 + side[0] * 0.7, floor - 0.24, cz - t[1] * 0.8 + side[1] * 0.7];
        const foot = [top[0] + t[0] * 1.6, gr.min - 0.1, top[2] + t[1] * 1.6];
        g.rod('metal', top, foot, 0.06, 6);
      }
    }
  }
}

/** A pod's landing: a small deck before its door and a ladder down to the water. */
function landing(ctx, c) {
  const { g } = ctx;
  for (const d of c.doorDirs) {
    const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
    const ox = (c.x + 0.5) * CELL + dx * CELL / 2 - ux * CELL / 2, oz = (c.z + 0.5) * CELL + dz * CELL / 2 - uz * CELL / 2;
    g.frame([ox, floorY(c.l), oz], [ux, 0, uz], [0, 1, 0], [dx, 0, dz]);
    g.extrudeAC('deck', roundedRect(0.2, -0.05, 1.8, 1.2, 0.4, ['+-', '++'], 3), -0.16, 0.0);
    for (const a of [0.25, 1.75]) g.rod('metal', g.P(a, 0, 1.1), g.P(a, 0.95, 1.1), 0.03, 4);
    g.rod('metal', g.P(0.25, 0.95, 1.1), g.P(1.75, 0.95, 1.1), 0.03, 4);
    // The ladder.
    const la = 1.3;
    for (const a of [la - 0.2, la + 0.2]) g.rod('metal', g.P(a, 0, 1.22), g.P(a, -2.6, 1.22), 0.025, 4);
    for (let i = 1; i < 7; i++) g.rod('metal', g.P(la - 0.2, -i * 0.38, 1.22), g.P(la + 0.2, -i * 0.38, 1.22), 0.02, 3);
  }
}

/** The tops: roof slabs, and what grows or turns on them. */
export function tops(ctx) {
  const { g, b } = ctx;
  g.identity();
  for (const [k, item] of Object.entries(b.roofs)) {
    const [x, l, z] = k.split(',').map(Number);
    const cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL, y = floorY(l + 1) + 0.16;
    const round = ctx.round.has(k);
    g.identity();
    if (round) g.cyl('slab', cx, cz, 0.98, y - 0.2, y, 16);
    else if (ctx.hatch(x, l, z)) for (const r of rectMinus([x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL], [ctx.hatch(x, l, z)])) g.box('slab', r[0], y - 0.2, r[1], r[2], y, r[3]);
    else g.extrudeAC('slab', roundedRect(x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL, RC - 0.05, ctx.convexCorners(x, l, z), 4), y - 0.2, y);
    const h = unit(k, ctx.seed, 21);
    if (item === 'deck') {
      for (let i = 0; i < 5; i++) g.box('deck', cx - 0.75, y, cz - 0.75 + i * 0.31, cx + 0.75, y + 0.05, cz - 0.75 + i * 0.31 + 0.27);
      if (h < 0.5) { g.cyl('wall', cx + 0.3, cz, 0.28, y + 0.05, y + 0.12, 10); g.cyl('metal', cx + 0.3, cz, 0.03, y + 0.12, y + 0.62, 5); g.cyl(ctx.tone.acc, cx + 0.3, cz, 0.05, y + 0.62, y + 0.72, 10, 0.32); }
    } else if (item === 'garden') {
      if (round) { g.cyl(ctx.tone.acc, cx, cz, 0.75, y, y + 0.4, 14); g.cyl('grass', cx, cz, 0.68, y + 0.4, y + 0.44, 14); }
      else { g.bevel(ctx.tone.acc, cx - 0.72, y, cz - 0.72, cx + 0.72, y + 0.4, cz + 0.72, 0.08); g.box('grass', cx - 0.64, y + 0.4, cz - 0.64, cx + 0.64, y + 0.45, cz + 0.64); }
      for (let i = 0; i < 3; i++) { const t = h * 6 + i * 2.1; g.blob(i === 1 ? 'leafA' : 'leafB', cx + Math.cos(t) * 0.38, y + 0.62, cz + Math.sin(t) * 0.38, 0.28, t, 0.2); }
    } else if (item === 'tree') {
      g.cyl(ctx.tone.acc, cx, cz, 0.6, y, y + 0.45, 12); g.cyl('grass', cx, cz, 0.54, y + 0.45, y + 0.49, 12);
      // A trunk tall enough that the crown is over the head of someone on the roof.
      g.cyl('trunk', cx, cz, 0.09, y + 0.45, y + 2.3, 6, 0.06);
      const leaf = h < 0.4 ? 'leafA' : h < 0.7 ? 'leafB' : 'leafC';
      g.blob(leaf, cx, y + 2.65, cz, 0.8, h * 9, 0.14, 0.8);
      g.blob(leaf, cx + 0.25, y + 3.1, cz - 0.1, 0.5, h * 13, 0.14);
    } else if (item === 'panels') {
      for (const oz of [-0.72, 0.1]) {
        const z0 = cz + oz, z1 = z0 + 0.62, y0 = y + 0.55, y1 = y + 0.25;   // the low edge to the south (+z)
        const bot = [[cx - 0.8, y0, z0], [cx + 0.8, y0, z0], [cx + 0.8, y1, z1], [cx - 0.8, y1, z1]];
        g.loft('panel', bot, bot.map(([px, py, pz]) => [px, py + 0.05, pz + 0.02]));
        for (const t of [0.33, 0.66]) g.rod('glassHi', [cx - 0.78, y0 + (y1 - y0) * t + 0.06, z0 + 0.62 * t], [cx + 0.78, y0 + (y1 - y0) * t + 0.06, z0 + 0.62 * t], 0.012, 3);
        for (const px of [cx - 0.7, cx + 0.7]) { g.rod('metal', [px, y, z0 + 0.05], [px, y0, z0 + 0.05], 0.025, 4); g.rod('metal', [px, y, z1 - 0.05], [px, y1, z1 - 0.05], 0.025, 4); }
      }
    } else if (item === 'skylight') {
      g.cyl('frame', cx, cz, 0.62, y, y + 0.14, 12);
      for (let i = 0; i < 3; i++) { const a0 = (i / 3) * Math.PI / 2, a1 = ((i + 1) / 3) * Math.PI / 2; g.cyl('glass', cx, cz, 0.56 * Math.cos(a0), y + 0.14 + 0.5 * Math.sin(a0), y + 0.14 + 0.5 * Math.sin(a1), 12, Math.max(0.05, 0.56 * Math.cos(a1))); }
    } else if (item === 'spinner') {
      g.cyl('metal', cx, cz, 0.05, y, y + 1.0, 6);
      g.cyl('metal', cx, cz, 0.22, y, y + 0.08, 8);
      ctx.movers.push({ kind: 'spinner', at: [cx, y + 1.0, cz], h });
    } else if (item === 'dome') {
      const R = 1.0, n = 5;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI / 2, a1 = ((i + 1) / n) * Math.PI / 2;
        g.cyl(i % 2 ? ctx.tone.acc : ctx.tone.wall, cx, cz, R * Math.cos(a0), y + R * Math.sin(a0) * 0.9, y + R * Math.sin(a1) * 0.9, 16, Math.max(0.16, R * Math.cos(a1)));
      }
      g.cyl('glass', cx, cz, 0.16, y + 0.9, y + 1.15, 8);
      g.cyl(ctx.tone.acc, cx, cz, 0.22, y + 1.15, y + 1.38, 8, 0.02);
    }
  }
}
