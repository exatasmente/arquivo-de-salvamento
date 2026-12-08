// The measures the drawing and the walking share, so that what one sees is what one walks on: wall thickness,
// the door's opening, the stairs' strips and spirals, the decks and gangways, the steps before a door.
import { CELL, LEVEL, floorY } from '../world/island.js';
import { DIRS } from './rules.js';

export const WALL_T = { past: 0.26, future: 0.22 };
export const DOOR_GAP = { past: [0.5, 1.5], future: [0.55, 1.45] };
/** On a round tower the door takes more of its quarter, or nobody would fit through the curve. */
export const DOOR_GAP_ROUND = [0.25, 1.75];
/** How far above the next floor a flat roof's surface stands. */
export const ROOF_Y = { past: 0.1, future: 0.16 };
export const STAIR_W = 0.88;
/** A round tower's outer radius: a little more than half a cell, so there is room to climb inside it. */
export const ROUND_R = 1.15;
/** A flight starts after a landing this long, so one can step onto it from beside its foot. */
export const LANDING = 0.5;

/** A face's frame: origin at its left end at floor height, u along it (to the right seen from outside), n out. */
export function faceFrame(x, l, z, d) {
  const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
  const ox = (x + 0.5) * CELL + dx * CELL / 2 - ux * CELL / 2, oz = (z + 0.5) * CELL + dz * CELL / 2 - uz * CELL / 2;
  return { o: [ox, floorY(l), oz], u: [ux, 0, uz], n: [dx, 0, dz], at: (a, c) => [ox + ux * a + dx * c, oz + uz * a + dz * c] };
}

/**
 * A straight flight in cell st.cell: t (0 to 2) along st.dir from the cell's low edge, w (from w0 to w1) in from
 * the side it runs against. → { at(t, w) → [x, z], local(x, z) → [t, w], y(t), w0, w1 }
 */
export function flight(st, style) {
  const [x, l, z] = st.cell, [dx, dz] = DIRS[st.dir].d, [sx, sz] = DIRS[st.side].d;
  // A ladder (a ship's ladder, steep and short) stands in the middle of the cell's side; a flight fills its length.
  // A long flight runs over two cells (about 34 degrees); a flight over one is steep (about 58); a ladder steeper.
  const ladder = st.kind === 'ladder', span = st.long ? 2 : 1;
  const t0 = ladder ? 0.42 : 0, t1 = ladder ? 1.58 : CELL * span, rise0 = ladder ? 0.42 : LANDING;
  const cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL;
  const y0 = floorY(l), y1 = floorY(l + 1) + (st.roof ? ROOF_Y[style] : 0);
  // A ladder up into a round tower stands in the middle, where the tower's floor is.
  const w0 = st.center ? 0.76 : WALL_T[style] + 0.02, w1 = st.center ? 1.24 : WALL_T[style] + (ladder ? 0.52 : STAIR_W);
  return {
    y0, y1, w0, w1, t0, t1, ladder,
    at: (t, w) => [cx + dx * (t - 1) + sx * (1 - w), cz + dz * (t - 1) + sz * (1 - w)],
    local: (px, pz) => [(px - cx) * dx + (pz - cz) * dz + 1, 1 - ((px - cx) * sx + (pz - cz) * sz)],
    y: (t) => y0 + (y1 - y0) * Math.min(1, Math.max(0, (t - rise0) / (t1 - rise0))),
  };
}

/**
 * A spiral round a post in st.cell. One steps on in the quarter st.q (0 e, 1 s, 2 w, 3 n) and the steps climb
 * from the end of that quarter, turning positively in x, z, through st.turn (270° to 540°, a whole number of
 * quarters), to arrive over the quarter st.qOut. → { heights(x, z) → [y…], entry(x, z), arrival(x, z), … }
 */
export function spiral(st, style, round) {
  const [x, l, z] = st.cell, cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL;
  const y0 = floorY(l), y1 = floorY(l + 1) + (st.roof ? ROOF_Y[style] : 0);
  const start = (st.q * Math.PI) / 2 + Math.PI / 4, sweep = ((st.turn ?? 270) * Math.PI) / 180;
  const rel = (px, pz) => { const a = Math.atan2(pz - cz, px - cx) - start; return ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); };
  const quarter = (px, pz, q) => { let a = Math.atan2(pz - cz, px - cx) - (q * Math.PI) / 2; a = ((a % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI; return Math.abs(a) <= Math.PI / 4 + 1e-9; };
  return {
    cx, cz, y0, y1, start, sweep, r0: 0.13, r1: round ? ROUND_R - WALL_T[style] - 0.02 : 0.95,
    /** The stair's heights over (x, z): one for each turn that passes there. */
    heights: (px, pz) => { const out = []; for (let a = rel(px, pz); a <= sweep + 1e-9; a += Math.PI * 2) out.push(y0 + ((y1 - y0) * a) / sweep); return out; },
    entry: (px, pz) => quarter(px, pz, st.q),
    arrival: (px, pz) => quarter(px, pz, st.qOut ?? st.q),
  };
}
/** The turn a spiral needs to go from quarter q to quarter qOut: 270, 360, 450 or 540 degrees. */
export const spiralTurn = (q, qOut) => 270 + 90 * ((((qOut - q - 1) % 4) + 4) % 4 === 3 ? 0 : ((((qOut - q - 1) % 4) + 4) % 4) + 1);

/** The deck round a hut on stilts, on one side: wider before its door. */
export const deckWidth = (door) => (door ? 1.3 : 0.75);
/** The steps before a door down to lower ground: how many, and how far they reach out. */
export const MAX_STEPS = 13;
export function doorSteps(style, frontDrop, room = Infinity) {
  const n = Math.min(MAX_STEPS, Math.round(frontDrop / (style === 'past' ? 0.22 : 0.2)));
  const base = style === 'past' ? 0.45 : 0.75;
  // (where the next column in front leaves less room than the steps want, they grow steeper and stop short of it:
  // never across the street)
  let go = style === 'past' ? 0.3 : 0.28;
  if (n > 0 && base + go * n > room) go = Math.max(0.16, (room - base) / n);
  return { n, reach: base + go * n, go };
}
/** The room before a door for its steps: metres to the next column in front, less a walker's passing (Infinity when far). */
export function stepsRoom(world, x, z, dx, dz) {
  let free = 0;
  while (free < 4 && !world.column(x + dx * (free + 1), z + dz * (free + 1))) free++;
  return free >= 4 ? Infinity : free * CELL - 0.35;
}
/**
 * How far the ground falls below a door's floor where its steps come down: the ground of the column in front, and
 * then the ground at the foot of the steps that drop asks for (on falling ground the foot lands lower, and asks
 * for more steps). `groundAt(c)`: the ground's height at c metres out from the door's middle (or null).
 */
export function frontDropOf(style, floor, fg, groundAt, room = Infinity) {
  if (!fg || fg.wet) return 0;
  // (the column's highest ground can stand level with the floor while the ground right before the door is lower)
  const g0 = groundAt?.(0.5);
  let d = Math.max(0, floor - fg.max, g0 === null || g0 === undefined ? 0 : floor - g0);
  for (let k = 0; k < 4 && d > 0; k++) {
    const g = groundAt?.(doorSteps(style, d, room).reach);
    if (g === null || g === undefined || floor - g <= d + 0.05) break;
    d = floor - g;
  }
  return d;
}
export { CELL, LEVEL, floorY };

/**
 * The floor a stair takes, as a rectangle [x0, z0, x1, z1] in metres (a spiral takes its whole cell), and the
 * landing it needs kept clear where one arrives (a flight's top, in the cell beyond, the storey above).
 */
export function footprint(st, style) {
  const [x, , z] = st.cell;
  if (st.kind === 'lift') return { rect: [x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL], landing: null };
  if (st.kind === 'spiral') return { rect: [x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL], landing: null };
  const f = flight(st, style), box = (pts) => { const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]; };
  const rect = box([f.at(f.t0, f.w0), f.at(f.t1, f.w1)]);
  const landing = st.kind === 'flight' && !st.roof ? box([f.at(f.t1, f.w0), f.at(f.t1 + 0.7, f.w1)]) : null;
  return { rect, landing };
}
export const overlaps = (a, b) => a[0] < b[2] - 1e-6 && b[0] < a[2] - 1e-6 && a[1] < b[3] - 1e-6 && b[1] < a[3] - 1e-6;

/** The holes each module cuts through its wall, [a0, a1, b0, b1], seen from inside too. */
export function holesOf(style, module, f) {
  const round = f.round;
  if (style === 'past') {
    switch (module) {
      case 'window': case 'flowers': return [[0.68, 1.32, 1.0, 2.0]];
      case 'small': return [[0.78, 1.22, 1.38, 1.82]];
      case 'door': case 'stair': return [[round ? DOOR_GAP_ROUND[0] : 0.5, round ? DOOR_GAP_ROUND[1] : 1.5, 0, 2.06]];
      case 'balcony': return [[0.56, 1.44, 0, 2.05]];
      case 'gate': return [[...(f.gate ?? [0.12, 1.88]), 0, 2.2]];
      default: return [];
    }
  }
  switch (module) {
    case 'band': return [[f.a0, f.a1, 0.82, 1.95]];
    case 'glass': case 'fins': return [[f.a0, f.a1, 0.08, LEVEL - 0.08]];
    case 'door': return [[round ? DOOR_GAP_ROUND[0] : 0.55, round ? DOOR_GAP_ROUND[1] : 1.45, 0, 2.15]];
    case 'balcony': return [[0.3, 1.7, 0, 2.2]];
    case 'porthole': return [[0.58, 1.42, 0.93, 1.77]];
    case 'gate': return [[...(f.gate ?? [0.12, 1.88]), 0, 2.25]];
    default: return [];
  }
}

/**
 * The furniture of each time: where a piece stands (against a wall, `wall`, or in the middle of the cell,
 * `middle`), its size (a along the wall from its left end seen from inside the wall's face frame, depth in from
 * the wall's inner face; or a radius), whether a walker must go round it, and whether it is a small thing that
 * `detail: 'low'` leaves out.
 */
// A town house's furniture (town.js), the same footprints in both times.
const TOWN_PIECES = {
  crates: { at: 'wall', a: [0.2, 1.8], depth: 0.75, obstacle: true },
  barrels: { at: 'wall', a: [0.25, 1.75], depth: 0.62, obstacle: true },
  sacks: { at: 'wall', a: [0.3, 1.7], depth: 0.5, obstacle: true },
  counter: { at: 'wall', a: [0.1, 1.9], depth: 0.62, obstacle: true },
  casks: { at: 'wall', a: [0.2, 1.8], depth: 0.7, obstacle: true },
  stall: { at: 'wall', a: [0.2, 1.8], depth: 0.72, obstacle: true },
  forge: { at: 'wall', a: [0.3, 1.7], depth: 0.85, obstacle: true },
  anvil: { at: 'middle', radius: 0.45, obstacle: true },
  tools: { at: 'wall', a: [0.3, 1.7], depth: 0.12, obstacle: false },
  board: { at: 'wall', a: [0.5, 1.5], depth: 0.06, obstacle: false },
  pews: { at: 'middle', radius: 0.72, obstacle: true },
  altar: { at: 'wall', a: [0.4, 1.6], depth: 0.6, obstacle: true },
  hull: { at: 'middle', radius: 0.92, obstacle: true },
  timber: { at: 'wall', a: [0.1, 1.9], depth: 0.55, obstacle: true },
  workbench: { at: 'wall', a: [0.3, 1.7], depth: 0.6, obstacle: true },
  banner: { at: 'wall', a: [0.6, 1.4], depth: 0.06, obstacle: false },
  longtable: { at: 'middle', radius: 0.85, obstacle: true },
  oil: { at: 'wall', a: [0.4, 1.6], depth: 0.45, obstacle: true },
  // the tavern's table for a game of two: square, bare, a stool each side (along x)
  gametable: { at: 'middle', radius: 0.8, obstacle: true },
};
export const PIECES = {
  past: {
    rug: { at: 'middle', radius: 0.75, obstacle: false, small: true },
    table: { at: 'middle', radius: 0.8, obstacle: true },
    hearth: { at: 'wall', a: [0.35, 1.65], depth: 0.7, obstacle: true },
    bench: { at: 'wall', a: [0.35, 1.65], depth: 0.42, obstacle: true },
    bed: { at: 'wall', a: [0.12, 1.88], depth: 0.95, obstacle: true },
    shelves: { at: 'wall', a: [0.45, 1.55], depth: 0.32, obstacle: true },
    chest: { at: 'wall', a: [0.6, 1.4], depth: 0.5, obstacle: true },
    rack: { at: 'door', a: [0.05, 0.4], depth: 0.3, obstacle: true },
    nets: { at: 'wall', a: [0.2, 1.8], depth: 0.12, obstacle: false },
  },
  future: {
    rug: { at: 'middle', radius: 0.8, obstacle: false, small: true },
    table: { at: 'middle', radius: 0.8, obstacle: true },
    sofa: { at: 'wall', a: [0.2, 1.8], depth: 0.8, obstacle: true },
    plants: { at: 'wall', a: [0.3, 1.7], depth: 0.36, obstacle: true },
    desk: { at: 'wall', a: [0.4, 1.6], depth: 0.6, obstacle: true },
    bed: { at: 'wall', a: [0.12, 1.88], depth: 1.0, obstacle: true },
    shelves: { at: 'wall', a: [0.35, 1.65], depth: 0.3, obstacle: true },
    lamp: { at: 'wall', a: [0.15, 0.5], depth: 0.35, obstacle: false, small: true },   // a thin pole: walked past, not round
    planter: { at: 'wall', a: [1.4, 1.85], depth: 0.45, obstacle: true },
  },
};
for (const st of ['past', 'future']) for (const [k, v] of Object.entries(TOWN_PIECES)) if (!PIECES[st][k]) PIECES[st][k] = v;

/** A piece's footprint: { rect: [x0, z0, x1, z1] } or { circle: [x, z, r] }, in metres. */
export function pieceShape(piece, style) {
  const P = PIECES[style][piece.kind];
  const [x, l, z] = piece.cell;
  if (P.at === 'middle') return { circle: [(x + 0.5) * CELL, (z + 0.5) * CELL, P.radius] };
  const F = faceFrame(x, l, z, piece.side), T = WALL_T[style];
  let [a0, a1] = P.a;
  if (P.at === 'door') { const g = DOOR_GAP[style]; a0 = g[1] + 0.08; a1 = a0 + (P.a[1] - P.a[0]); }
  const T2 = T + (piece.inset ?? 0);
  const p = F.at(a0, -T2 - P.depth), q = F.at(a1, -T2);
  return { rect: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])] };
}

/** The cells a stair stands in (two for a long flight), at its own storey. */
export function stairCells(st) {
  if (st.kind === 'lift') return liftCells(st);
  const [x, l, z] = st.cell;
  if (!st.long) return [[x, l, z]];
  const [dx, dz] = DIRS[st.dir].d;
  return [[x, l, z], [x + dx, l, z + dz]];
}

// ---- the lift -----------------------------------------------------------------------------------------------

/** How long the platform rests at each stop (s), and how fast it climbs (m/s). */
export const LIFT_PAUSE = 4, LIFT_SPEED = 0.8;

/**
 * A lift (st = { kind: 'lift', cell: [x, l0, z], top, roof, opens: { level: dir }, phase }): its stops (heights),
 * and where its platform is at time t of the sea's shared clock. The platform goes up stop by stop to the top and
 * down again, resting LIFT_PAUSE seconds at each; `phase` (whole seconds, from the solver's hash) keeps two lifts
 * from moving in step. Pure: the same t gives the same height on every device.
 */
export function liftOf(st, style) {
  const [x, l0, z] = st.cell;
  const stops = [];
  for (let l = l0; l <= st.top; l++) stops.push({ level: l, y: floorY(l), dir: st.opens[l] });
  if (st.roof) stops.push({ level: st.top + 1, y: floorY(st.top + 1) + ROOF_Y[style], dir: st.opens[st.top + 1], roof: true });
  // The legs of one cycle: rest, travel, rest, travel… up to the top and back down.
  const order = stops.map((_, i) => i).concat(stops.map((_, i) => i).slice(1, -1).reverse());
  const legs = [];
  let T0 = 0;
  for (let i = 0; i < order.length; i++) {
    const a = stops[order[i]], b = stops[order[(i + 1) % order.length]];
    legs.push({ t: T0, rest: a, from: a.y, to: b.y });
    T0 += LIFT_PAUSE + Math.abs(b.y - a.y) / LIFT_SPEED;
  }
  const period = T0;
  /** The platform's height at time t, and the stop it rests at (or null while it moves). */
  const at = (t) => {
    if (!Number.isFinite(t) || stops.length < 2) return { y: stops[0]?.y ?? 0, stop: Number.isFinite(t) ? stops[0] ?? null : null, moving: !Number.isFinite(t) };
    let u = (((t + (st.phase ?? 0)) % period) + period) % period;
    for (let i = legs.length - 1; i >= 0; i--) {
      if (u < legs[i].t) continue;
      const leg = legs[i], k = u - leg.t;
      if (k < LIFT_PAUSE) return { y: leg.from, stop: leg.rest, moving: false };
      const travel = Math.abs(leg.to - leg.from) / LIFT_SPEED;
      const f = Math.min(1, (k - LIFT_PAUSE) / travel);
      return { y: leg.from + (leg.to - leg.from) * f, stop: null, moving: true };
    }
    return { y: stops[0].y, stop: stops[0], moving: false };
  };
  return { x, z, cx: (x + 0.5) * CELL, cz: (z + 0.5) * CELL, stops, period, at, bottom: stops[0].y, topY: stops[stops.length - 1].y };
}

/** The cells a lift passes through (its shaft), at each storey it serves. */
export const liftCells = (st) => { const out = []; for (let l = st.cell[1]; l <= st.top; l++) out.push([st.cell[0], l, st.cell[2]]); return out; };
