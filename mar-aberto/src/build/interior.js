// The inside of a building: the inner face of each outside wall (cut at its windows and doors, with a skirting
// and the light coming through the panes), floors and ceilings (open where a stair passes), the stairs, ladders
// and spirals with their rails, and a lamp in each room. Simple on purpose: few triangles per cell.
import { DIRS, DIR_NAMES } from './rules.js';
import { WALL_T, ROOF_Y, ROUND_R, faceFrame, flight, spiral, footprint, holesOf, stairCells } from './plan.js';
import { drawPiece } from './pieces.js';
import { CELL, LEVEL, floorY } from '../world/island.js';
import { roundedRect } from './common.js';

const INNER = {
  past: { wall: 'plaster', floor: 'floorP', ceil: 'ceilP', skirt: 'woodD', light: 'glassIn', step: 'woodL', stringer: 'wood', rail: 'wood', post: 'woodD', lamp: 'lamp' },
  future: { wall: 'inner', floor: 'floorF', ceil: 'ceilF', skirt: 'slab', light: 'glassIn', step: 'slab', stringer: 'acc', rail: 'metal', post: 'metal', lamp: 'lamp' },
};

/** A rectangle minus others → rectangles (each cut keeps the parts left, right, before and after). */
export function rectMinus(r, cuts) {
  let parts = [r];
  for (const c of cuts) {
    const next = [];
    for (const p of parts) {
      if (!(c[0] < p[2] && p[0] < c[2] && c[1] < p[3] && p[1] < c[3])) { next.push(p); continue; }
      if (c[0] > p[0]) next.push([p[0], p[1], c[0], p[3]]);
      if (c[2] < p[2]) next.push([c[2], p[1], p[2], p[3]]);
      const x0 = Math.max(p[0], c[0]), x1 = Math.min(p[2], c[2]);
      if (c[1] > p[1]) next.push([x0, p[1], x1, c[1]]);
      if (c[3] < p[3]) next.push([x0, c[3], x1, p[3]]);
    }
    parts = next.filter((q) => q[2] - q[0] > 0.01 && q[3] - q[1] > 0.01);
  }
  return parts;
}

/** The inner face of a wall, cut at the holes: one quad per piece, facing in. */
function lining(g, mat, a0, a1, b0, b1, holes, T) {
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
    for (const [s0, s1] of spans) g.box(mat, xa, s0, -T - 0.012, xb, s1, -T, 1 | 2 | 4 | 8 | 32);
  }
}

/** Draws the interior of building ctx.b. */
export function drawInterior(ctx) {
  const { g, b, has, closed, style, round } = ctx;
  const M = { ...INNER[style] };
  if (M.stringer === 'acc') M.stringer = ctx.tone.acc;
  const T = WALL_T[style];
  const key3 = (x, l, z) => `${x},${l},${z}`;

  // Walls from inside.
  for (const [fk, module] of Object.entries(b.faces)) {
    const p = fk.split(','), x = +p[0], l = +p[1], z = +p[2], d = p[3];
    const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
    const F = faceFrame(x, l, z, d);
    g.frame(F.o, F.u, [0, 1, 0], F.n);
    const isRound = round.has(key3(x, l, z));
    if (isRound) g.bendRound(ROUND_R);
    // Where the room's inner faces meet: in by a wall's thickness at an outside corner, out by one at an inside one.
    const lC = !closed(x - ux, l, z - uz), rC = !closed(x + ux, l, z + uz);
    const lIn = !lC && closed(x - ux + dx, l, z - uz + dz), rIn = !rC && closed(x + ux + dx, l, z + uz + dz);
    const a0 = isRound ? 0 : lC ? T : lIn ? -T : 0, a1 = isRound ? CELL : rC ? CELL - T : rIn ? CELL + T : CELL;
    const f = { round: isRound, a0: style === 'future' && !isRound && lC ? 0.6 : 0, a1: style === 'future' && !isRound && rC ? CELL - 0.6 : CELL, gate: b.gates?.[fk] };
    const holes = holesOf(style, module, f);
    const top = !has(x, l + 1, z);
    const b1 = LEVEL - 0.1;
    lining(g, M.wall, a0, a1, 0, b1, holes, T);
    // Fill the notch an inside corner leaves between two walls.
    if (lIn && !isRound) g.box(ctx.tone.wall, -T, 0, -T, 0, LEVEL, 0);
    if (rIn && !isRound) g.box(ctx.tone.wall, CELL, 0, -T, CELL + T, LEVEL, 0);
    // The skirting, broken at a door.
    const door = holes.find((h) => h[2] <= 0.01);
    for (const [s0, s1] of door ? [[a0, door[0]], [door[1], a1]] : [[a0, a1]]) if (s1 - s0 > 0.02) g.box(M.skirt, s0, 0, -T - 0.04, s1, 0.12, -T, 1 | 2 | 4 | 32);
    // Light through the panes.
    void top;
  }

  // Floors and ceilings, open where a stair passes.
  const stairs = b.stairs ?? [];
  const rectsIn = new Map(), holesIn = new Map(), hatches = new Map(), spirals = new Map(), spiralsBelow = new Map();
  const shaft = new Set();
  for (const st of stairs) {
    if (st.kind === 'lift') { for (const c of stairCells(st)) shaft.add(key3(...c)); continue; }
    const [x, l, z] = st.cell, k = key3(x, l, z), up = key3(x, l + 1, z);
    if (st.kind === 'spiral') { spirals.set(k, st); if (has(x, l + 1, z)) spiralsBelow.set(up, st); else hatches.set(k, null); continue; }
    const { rect } = footprint(st, style);
    for (const [cx, cl, cz] of stairCells(st)) {
      const ck = key3(cx, cl, cz), cu = key3(cx, cl + 1, cz);
      if (has(cx, cl + 1, cz)) holesIn.set(cu, [...(holesIn.get(cu) ?? []), rect]); else hatches.set(ck, rect);
      rectsIn.set(ck, rect);
    }
  }
  g.identity();
  const flat = (mat, r, y, up) => g.box(mat, r[0], y - 0.02, r[1], r[2], y, r[3], up ? 1 | 2 | 4 | 16 | 32 : 1 | 2 | 8 | 16 | 32);
  for (const k of b.cells) {
    if (ctx.open.has(k)) continue;
    const [x, l, z] = k.split(',').map(Number);
    const x0 = x * CELL, z0 = z * CELL, rect = [x0, z0, x0 + CELL, z0 + CELL];
    // A lift's shaft has no floors: its platform is the floor (a pit at the bottom).
    if (shaft.has(k)) { if (!shaft.has(key3(x, l - 1, z))) flat(M.floor, rect, floorY(l) - 0.3, true); continue; }
    const floor = floorY(l) + 0.012;
    if (round.has(k)) {
      const sb = spiralsBelow.get(k);
      const r = ROUND_R - T + 0.01;
      if (sb) {
        // Only the quarter one steps off onto.
        const sp = spiral(sb, style, true), a = (sb.qOut ?? sb.q) * Math.PI / 2;
        const pts = [[x0 + 1, z0 + 1]];
        for (let i = 0; i <= 4; i++) { const t = a - Math.PI / 4 + (i / 4) * (Math.PI / 2); pts.push([x0 + 1 + Math.cos(t) * r, z0 + 1 + Math.sin(t) * r]); }
        g.extrudeAC(M.floor, pts, floor - 0.06, floor);
        void sp;
      } else g.cyl(M.floor, x0 + 1, z0 + 1, r, floor - 0.06, floor, 16);
      if (has(x, l + 1, z) || hatches.get(k) === undefined) g.cyl(M.ceil, x0 + 1, z0 + 1, r, floorY(l + 1) - 0.12, floorY(l + 1) - 0.1, 16);
    } else {
      const cuts = [...(holesIn.get(k) ?? [])];
      const sb = spiralsBelow.get(k);
      for (const r of rectMinus(rect, cuts)) flat(M.floor, r, floor, true);
      if (sb) void sb;
      // The ceiling: under the floor above (with its holes), or under the roof (with a hatch).
      const above = has(x, l + 1, z) ? holesIn.get(key3(x, l + 1, z)) ?? [] : hatches.get(k) ? [hatches.get(k)] : [];
      for (const r of rectMinus(rect, above)) flat(M.ceil, r, floorY(l + 1) - 0.1, false);
    }
  }

  // The stairs.
  for (const st of stairs) {
    if (st.kind === 'lift') continue;
    if (st.kind === 'spiral') { drawSpiral(g, st, style, M, round.has(key3(...st.cell))); continue; }
    drawFlight(g, st, style, M, has);
  }

  // The furniture.
  for (const p of b.furniture ?? []) drawPiece(g, ctx, p);

  // A lamp hanging in each room.
  for (const r of b.rooms ?? []) {
    const k = r.cells.find((c) => !rectsIn.has(c) && !holesIn.has(c) && !spirals.has(c) && !spiralsBelow.has(c) && !shaft.has(c)) ?? r.cells[0];
    const [x, l, z] = k.split(',').map(Number), cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL, y = floorY(l + 1) - 0.1;
    g.identity();
    g.rod(M.post, [cx, y, cz], [cx, y - 0.16, cz], 0.012, 3);
    if (style === 'past') { g.cyl(M.post, cx, cz, 0.13, y - 0.24, y - 0.16, 6, 0.05); g.blob(M.lamp, cx, y - 0.28, cz, 0.07, 0, 0.05); }
    else { g.cyl(M.lamp, cx, cz, 0.2, y - 0.04, y, 10); }
    ctx.movers.push({ kind: 'lamp', at: [cx, y - 0.25, cz], h: 0 });
  }
}

/** A straight flight or a ship's ladder, in its frame: a along the climb, b up, c in from the wall it runs along. */
function drawFlight(g, st, style, M, has) {
  const f = flight(st, style);
  const [x, l, z] = st.cell;
  const o = f.at(0, 0), d = DIRS[st.dir].d, s = DIRS[st.side].d;
  g.frame([o[0], f.y0, o[1]], [d[0], 0, d[1]], [0, 1, 0], [-s[0], 0, -s[1]]);
  const rise = f.y1 - f.y0, w0 = f.w0, w1 = f.w1;
  if (st.kind === 'ladder') {
    // Two stringers and rungs.
    const n = 9;
    for (const w of [w0 + 0.03, w1 - 0.03]) g.rod(M.stringer, g.P(f.t0, 0, w), g.P(f.t1, rise + 0.05, w), 0.035, 4);
    for (let i = 1; i <= n; i++) { const t = f.t0 + ((f.t1 - f.t0) * i) / (n + 1), y = f.y(t) - f.y0; g.box(M.step, t - 0.06, y - 0.04, w0 + 0.03, t + 0.06, y, w1 - 0.03); }
    g.rod(M.rail, g.P(f.t0 + 0.2, 0.95, w1 + 0.02), g.P(f.t1, rise + 0.95, w1 + 0.02), 0.025, 4);
  } else {
    // A landing at the foot, then the steps.
    const landing = 0.5, run = f.t1 - landing, n = Math.round(run / 0.125);
    if (style === 'past') {
      g.box(M.stringer, 0, 0, w0, landing, 0.04, w1);
      for (let i = 0; i < n; i++) { const t0 = landing + (run * i) / n, t1 = landing + (run * (i + 1)) / n, y = (rise * (i + 1)) / n; g.box(M.stringer, t0, Math.max(0, y - 0.5), w0, t1, y - 0.05, w1); g.box(M.step, t0 - 0.03, y - 0.05, w0, t1, y, w1 + 0.02); }
    } else {
      for (let i = 0; i < n; i++) { const t0 = landing + (run * i) / n, t1 = landing + (run * (i + 1)) / n, y = (rise * (i + 1)) / n; g.box(M.step, t0, y - 0.05, w0 + 0.05, t1 + 0.04, y, w1); }
      g.rod(M.stringer, g.P(landing, 0, w1 - 0.05), g.P(f.t1, rise, w1 - 0.05), 0.06, 4);
      g.rod(M.stringer, g.P(landing, 0, w0 + 0.08), g.P(f.t1, rise, w0 + 0.08), 0.06, 4);
    }
    // The handrail on the open side, and its posts.
    for (let i = 0; i <= 3 * (st.long ? 2 : 1); i++) { const t = landing + (run * i) / (3 * (st.long ? 2 : 1)), y = f.y(t) - f.y0; g.box(M.post, t - 0.025, y, w1 - 0.04, t + 0.025, y + 0.92, w1); }
    g.rod(M.rail, g.P(landing, 0.92, w1 - 0.02), g.P(f.t1, rise + 0.92, w1 - 0.02), 0.03, 5);
  }
  // A rail round the hole in the floor above (or the hatch on the roof), open where one steps off.
  const yUp = rise, tEnd = st.kind === 'ladder' ? (f.t0 + f.t1) / 2 : f.t1 - 0.05;
  const posts = [[f.t0, w1 + 0.05], [tEnd, w1 + 0.05]];
  for (const [t, w] of posts) g.box(M.post, t - 0.025, yUp, w - 0.025, t + 0.025, yUp + 0.95, w + 0.025);
  g.rod(M.rail, g.P(f.t0, yUp + 0.95, w1 + 0.05), g.P(tEnd, yUp + 0.95, w1 + 0.05), 0.025, 4);
  g.rod(M.rail, g.P(f.t0, yUp + 0.95, w0), g.P(f.t0, yUp + 0.95, w1 + 0.05), 0.025, 4);
  void has; void x; void l; void z;
}

/** A spiral round a post: wedge treads climbing through its turn. */
function drawSpiral(g, st, style, M, isRound) {
  const sp = spiral(st, style, isRound);
  g.identity();
  g.cyl(M.post, sp.cx, sp.cz, 0.09, sp.y0, sp.y1 + 0.9, 8);
  const n = Math.round(sp.sweep / (Math.PI / 8)) + 1;
  for (let i = 0; i < n; i++) {
    const a0 = sp.start + (sp.sweep * i) / n, a1 = sp.start + (sp.sweep * (i + 1)) / n;
    const y = sp.y0 + ((sp.y1 - sp.y0) * (i + 1)) / n;
    const P = (a, r) => [sp.cx + Math.cos(a) * r, sp.cz + Math.sin(a) * r];
    const pts = [P(a0, sp.r0), P(a0, sp.r1), P(a1, sp.r1), P(a1, sp.r0)];
    g.extrudeAC(M.step, pts, y - 0.06, y);
    if (i % 2 === 0) g.rod(M.post, [P(a0, sp.r1 - 0.04)[0], y, P(a0, sp.r1 - 0.04)[1]], [P(a0, sp.r1 - 0.04)[0], y + 0.9, P(a0, sp.r1 - 0.04)[1]], 0.015, 3);
  }
  void roundedRect; void ROOF_Y; void DIR_NAMES;
}

/** The roof hatches a building's stairs come up through: Map "x,l,z" → rect (null for a spiral's whole cell). */
export function hatchesOf(b, style, has) {
  const out = new Map();
  for (const st of b.stairs ?? []) {
    if (st.kind === 'lift') { if (st.roof) { const [x, , z] = st.cell; out.set(`${x},${st.top},${z}`, [x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL]); } continue; }
    const [x, l, z] = st.cell;
    if (st.kind === 'spiral') { if (!has(x, l + 1, z)) out.set(`${x},${l},${z}`, null); continue; }
    const { rect } = footprint(st, style);
    for (const [cx, cl, cz] of stairCells(st)) if (!has(cx, cl + 1, cz)) out.set(`${cx},${cl},${cz}`, rect);
  }
  return out;
}
