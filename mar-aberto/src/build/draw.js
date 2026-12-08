// Turns one solved building into geometry: sets the frame of each outside face and corner (bent round a cylinder
// on a round tower), works out what the modelling needs to know about it (how it stands, whether its ends turn a
// corner, how far the ground falls away under it and in front of it), hands it to the time's modeller (past.js,
// future.js), and at the end nudges the whole building by a smooth function so that its walls lean and bulge a
// little, like a drawn thing and not a stack of blocks.
import { Geo } from './geo.js';
import { ROUND_R, holesOf, WALL_T } from './plan.js';
import { DIRS, DIR_NAMES } from './rules.js';
import { hashKey, unit } from './hash.js';
import { CELL, LEVEL, floorY, groundY } from '../world/island.js';
import { deckWidth, frontDropOf, stepsRoom } from './plan.js';
import * as past from './past.js';
import * as future from './future.js';
import { drawInterior, hatchesOf } from './interior.js';
import { drawShaft } from './lift.js';
import { drawTown } from './town.js';

const MODELLERS = { past, future };
const WARP = { past: 0.05, future: 0.012 };
const key3 = (x, l, z) => `${x},${l},${z}`;

/**
 * Draws building `b` (from solveBuilding) of time `style` into a Geo. `world`: makeWorld of the time (ground and
 * neighbours). Returns { geo, movers: [{ kind, at: [x, y, z], h }] }.
 */
export function drawBuilding(b, style, world, seed, opts = {}) {
  const it = drawSteps(b, style, world, seed, opts);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

/**
 * The same, step by step: a generator that yields between groups of pieces (so a frame can stop and go on next
 * frame) and returns { geo, movers }. part: 'all', 'exterior' (walls, roofs, what stands outside) or 'interior'
 * (the inside, the stairs, the furniture).
 */
export function* drawSteps(b, style, world, seed, { warp = true, low = false, part = 'all' } = {}) {
  const M = MODELLERS[style];
  const g = new Geo();
  const movers = [];
  const cells = new Set(b.cells), open = new Set(b.open), round = new Set(b.round);
  const has = (x, l, z) => cells.has(key3(x, l, z));
  const closed = (x, l, z) => has(x, l, z) && !open.has(key3(x, l, z));
  const cols = new Map(b.columns.map((c) => [`${c.gx},${c.gz}`, c]));
  const col = (x, z) => cols.get(`${x},${z}`);
  // The building's colours: from the hash of its door, which rarely moves when a block is added.
  const hb = hashKey(b.door ?? b.key, seed, 11);
  const acc = (hb >>> 3) % 4;
  const tone = { wall: style === 'past' ? (hb % 3 === 2 ? 'wallB' : 'wall') : hb % 5 < 2 ? `pale${acc}` : 'wall', acc: `acc${acc}` };
  const groundMin = (x, z) => { const gr = world.ground(x, z); return gr ? gr.min : null; };
  /** The corners of a cell that turn outward ('--', '+-', '++', '-+'). */
  const convexCorners = (x, l, z) => ['--', '+-', '++', '-+'].filter((k) => {
    const sx = k[0] === '-' ? -1 : 1, sz = k[1] === '-' ? -1 : 1;
    return !closed(x + sx, l, z) && !closed(x, l, z + sz);
  });
  const doorDirs = new Map();
  if (b.door) { const p = b.door.split(','); doorDirs.set(p.slice(0, 3).join(','), [p[3]]); }
  for (const [fk, m] of Object.entries(b.faces)) if (m === 'door' && fk !== b.door) { const i = fk.lastIndexOf(','); const k = fk.slice(0, i); doorDirs.set(k, [...(doorDirs.get(k) ?? []), fk.slice(i + 1)]); }

  // Which faces an outside stair covers (past): nothing else may be drawn in front of them.
  const underStair = new Set();
  for (const [fk, m] of Object.entries(b.faces)) {
    if (m !== 'stair') continue;
    const [x, l, z, d] = fk.split(','), X = +x, L = +l, Z = +z, { u } = DIRS[d];
    underStair.add(`${X},${L - 1},${Z},${d}`);
    underStair.add(`${X - u[0]},${L - 1},${Z - u[1]},${d}`);
  }

  g.low = low;
  const hatches = hatchesOf(b, style, has);
  const ctx = { low, g, b, has, closed, col, tone, world, seed, movers, underStair, faces: b.faces, groundMin, round, convexCorners, style, open, hatch: (x, l, z) => hatches.get(key3(x, l, z)) ?? null };
  const outside = part !== 'interior', inside = part !== 'exterior';
  let n = 0;

  if (outside) for (const [fk, module] of Object.entries(b.faces)) {
    if (++n % 6 === 0) yield;
    const p = fk.split(','), x = +p[0], l = +p[1], z = +p[2], d = p[3];
    const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
    const k = key3(x, l, z);
    // The face's frame: a to the right seen from outside, b up from the floor, c out.
    const cx = (x + 0.5) * CELL + dx * CELL / 2 - ux * CELL / 2, cz = (z + 0.5) * CELL + dz * CELL / 2 - uz * CELL / 2;
    g.frame([cx, floorY(l), cz], [ux, 0, uz], [0, 1, 0], [dx, 0, dz]);
    if (round.has(k)) g.bendRound(ROUND_R);
    const gr = world.ground(x, z), fg = world.ground(x + dx, z + dz);
    const floor = floorY(l);
    const base = world.base(x, z) ?? col(x, z).low;
    const f = {
      key: fk, module, x, l, z, d,
      storey: l - base,
      support: b.support[k],
      round: round.has(k),
      arch: b.under[k]?.kind === 'arch',
      top: !has(x, l + 1, z),
      lConvex: !closed(x - ux, l, z - uz),
      rConvex: !closed(x + ux, l, z + uz),
      // How far the ground under the column falls below this floor, and the ground in front below it.
      drop: gr ? Math.max(0, floor - gr.min) : 0.3,
      frontRoom: module === 'door' ? stepsRoom(world, x, z, dx, dz) : Infinity,
      frontDrop: module === 'door' || module === 'gate' ? frontDropOf(style, floor, fg, (c) => { const m = 1 + (b.gates?.[fk] ? (b.gates[fk][0] + b.gates[fk][1]) / 2 - 1 : 0); return groundY(cx + ux * m + dx * c, cz + uz * m + dz * c); }, module === 'door' ? stepsRoom(world, x, z, dx, dz) : Infinity) : fg && !fg.wet ? Math.max(0, floor - fg.max) : 0,
      frontOpen: !world.column(x + dx, z + dz) || open.has(key3(x + dx, l, z + dz)),
      underStair: underStair.has(fk),
      open: open.has(key3(x, l - 1, z)),
      h: unit(fk, seed, 5),
      gate: b.gates?.[fk],
      wall: tone.wall, acc: tone.acc,
      // The position along the wall's line (world metres) of a point a of this face, and which way a runs on it.
      sDir: ux + uz,
      sAt: (a) => (ux ? cx : cz) + (ux + uz) * a,
    };
    M.face(ctx, f);
    // A dark backing behind each opening, seen only from outside: a house whose inside is not built (far from
    // anyone) shows a dark room through its windows, not the sky through its back wall.
    const Tw = WALL_T[style];
    for (const h of holesOf(style, module, { round: f.round, a0: f.a0 ?? 0, a1: f.a1 ?? CELL, gate: f.gate })) g.box('shell', h[0], h[2], -Tw - 0.05, h[1], h[3], -Tw - 0.04, 1 | 2 | 4 | 8 | 16);
  }

  // Corners: the outside corners, level by level.
  if (outside) yield;
  if (outside) for (const k of b.corners) {
    const x = (k.px - 1 - k.qx) / 2, z = (k.pz - 1 - k.qz) / 2;
    for (const l of k.levels) {
      const fr = { P: [k.px * CELL / 2, floorY(l), k.pz * CELL / 2], n1: [k.qx, 0, 0], n2: [0, 0, k.qz], l, x, z };
      fr.support = b.support[key3(x, l, z)];
      fr.arch = b.under[key3(x, l, z)]?.kind === 'arch';
      fr.top = !has(x, l + 1, z);
      fr.fx = b.faces[`${x},${l},${z},${k.qx > 0 ? 'e' : 'w'}`];
      fr.fz = b.faces[`${x},${l},${z},${k.qz > 0 ? 's' : 'n'}`];
      const gm = groundMin(x, z);
      fr.drop = gm === null ? 0.3 : Math.max(0, floorY(l) - gm);
      fr.h = unit(k.key, seed, l);
      M.corner(ctx, fr, k.kind);
    }
  }

  // What stands under the cells that are not simply on the ground or on another.
  if (outside) for (const key of b.cells) {
    const [x, l, z] = key.split(',').map(Number);
    const support = b.support[key], isOpen = open.has(key);
    if (!isOpen && support !== 'hang' && support !== 'stilts') continue;
    const freeCorners = [];
    if (isOpen) for (const [sx, sz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const around = [[sx - 1, sz - 1], [sx, sz - 1], [sx - 1, sz], [sx, sz]];
      if (!around.some(([ax, az]) => closed(x + ax, l, z + az))) freeCorners.push([(x + sx) * CELL, (z + sz) * CELL]);
    }
    M.cell(ctx, { key, x, l, z, support, open: isOpen, under: b.under[key], freeCorners, convexCorners: convexCorners(x, l, z), doorDirs: doorDirs.get(key) ?? [] });
  }

  if (outside && b.gangway) drawGangway(ctx, b);

  if (inside) { yield; drawInterior(ctx); }
  if (outside) { yield; M.tops(ctx); }
  // A town house's dressing (town.js): signs, lamps, awnings, stalls, the lean-to, a bell, a flag, the lantern.
  if (outside && b.town) { yield; drawTown(ctx); }
  // The lifts: the shaft here; the platform is a mover placed each frame by the sea's clock.
  if (outside) for (const st of b.stairs ?? []) if (st.kind === 'lift') { drawShaft(g, ctx, st); movers.push({ kind: 'lift', st, acc: tone.acc }); }
  yield;
  if (warp) g.warp(WARP[style]);
  return { geo: g, movers };
}

/**
 * A hut's gangway: a sloped run of planks from the deck's edge down to the shore (as walk.js lays its surface),
 * on posts, with a rail each side. Its run comes from the solver (`gangway.run`), so it never comes down steeper
 * than a ramp one walks.
 */
function drawGangway(ctx, b) {
  const { g, style } = ctx, gw = b.gangway, [x, l, z] = gw.cell, { d: [dx, dz], u: [ux, uz] } = DIRS[gw.dir];
  const M = style === 'past' ? { plank: 'wood', plank2: 'woodL', post: 'woodD', rail: 'rope' } : { plank: 'deck', plank2: 'deck', post: 'metal', rail: 'metal' };
  const wide = deckWidth(b.faces[`${x},${l},${z},${gw.dir}`] === 'door'), end = gw.run ?? CELL * gw.len - 1, floor = floorY(l);
  const ox = x * CELL + CELL / 2 + dx * CELL / 2 - ux * CELL / 2, oz = z * CELL + CELL / 2 + dz * CELL / 2 - uz * CELL / 2;
  const at = (c) => [ox + ux * 1 + dx * c, oz + uz * 1 + dz * c];
  const e = at(end), gy = groundY(e[0], e[1]), slope = (floor - gy) / Math.max(0.1, end - wide);
  // The frame leans with the ramp: c is the distance out, b stays up, so every plank's top follows the slope.
  g.frame([ox + dx * wide, floor, oz + dz * wide], [ux, 0, uz], [0, 1, 0], [dx, -slope, dz]);
  const run = end - wide + 0.6, n = Math.max(2, Math.ceil(run / 0.3));
  for (let i = 0; i < n; i++) {
    const c0 = (i * run) / n, c1 = ((i + 1) * run) / n - 0.03;
    g.box(i % 3 === 1 ? M.plank2 : M.plank, 0.45, -0.1, c0, 1.55, 0, c1);
  }
  g.box(M.post, 0.5, -0.24, 0, 0.6, -0.1, run); g.box(M.post, 1.4, -0.24, 0, 1.5, -0.1, run);
  if (g.low) return;
  const posts = Math.max(2, Math.ceil(run / 1.4) + 1), sea = Math.min(gy, floor) - 1.2;
  for (const a of [0.48, 1.52]) {
    for (let i = 0; i < posts; i++) {
      const c = (i * run) / (posts - 1), top = 0.85, h = floor - slope * c;
      const [px, pz] = [ox + dx * (wide + c) + ux * a, oz + dz * (wide + c) + uz * a];
      const gr = groundY(px, pz);
      g.rod(M.post, [px, Math.min(h - 0.1, Math.max(sea, gr - 0.3)), pz], [px, h + top, pz], 0.045, 5);
    }
    g.rod(M.rail, g.P(a, 0.85, 0), g.P(a, 0.85, run), style === 'past' ? 0.025 : 0.03, 4);
  }
}

export { DIR_NAMES, LEVEL };
