// Walking in and through the buildings, pure (no three), from the solved buildings alone.
//
// A building becomes two lists:
//   surfaces  where feet may stand: each room's floor, the steps of a stair, a flat roof, the deck round a hut on
//             stilts, a gangway, the steps before a door, an arcade's paving; each with its height at (x, z).
//   walls     upright segments with a height band: the walls (cut at their doors), their parapets, the piers.
// step(prev, next) takes the surface at `next` nearest the feet's height within a step (STEP), keeps the walker
// RADIUS off every wall whose band its body meets, and refuses a move that would cross a wall. With no surface
// in reach it slides along x or z alone, or stays: an edge with a drop is closed.
import { DIRS, DIR_NAMES } from './rules.js';
import { groundY } from '../world/island.js';
import { WALL_T, DOOR_GAP, DOOR_GAP_ROUND, ROUND_R, ROOF_Y, faceFrame, flight, spiral, deckWidth, doorSteps, frontDropOf, stepsRoom, stairCells, pieceShape, PIECES, liftOf, liftCells, CELL, LEVEL, floorY } from './plan.js';

export const RADIUS = 0.3;
export const STEP = 0.5;             // the most the feet rise or fall in one small step (a walker moves a few cm a frame)
const BODY = [0.25, 1.7];            // the body's band above the feet
const key3 = (x, l, z) => `${x},${l},${z}`;

/** The walking data of one solved building. world: makeWorld of its time. */
export function navOf(b, style, world) {
  const T = WALL_T[style], surfaces = [], walls = [];
  const cells = new Set(b.cells), open = new Set(b.open), round = new Set(b.round);
  const has = (x, l, z) => cells.has(key3(x, l, z));
  const closed = (x, l, z) => has(x, l, z) && !open.has(key3(x, l, z));
  const doorFaces = new Set(Object.entries(b.faces).filter(([, m]) => m === 'door').map(([k]) => k));
  const sup = (k) => b.support[k];

  // Stairs, by the cell they stand in and by the cell whose floor they pierce.
  const stairIn = new Map(), holeIn = new Map(), roofStair = new Map();
  const lifts = [], shaft = new Set();
  for (const st of b.stairs ?? []) {
    if (st.kind === 'lift') { lifts.push(st); for (const c of liftCells(st)) shaft.add(key3(...c)); if (st.roof) shaft.add(`roof:${key3(st.cell[0], st.top, st.cell[2])}`); continue; }
    const [x, l, z] = st.cell, k = key3(x, l, z);
    const shape = st.kind === 'spiral' ? spiral(st, style, round.has(k)) : flight(st, style);
    const s = { ...st, shape };
    for (const [cx, cl, cz] of stairCells(st)) {
      const ck = key3(cx, cl, cz);
      stairIn.set(ck, s);
      if (has(cx, cl + 1, cz)) holeIn.set(key3(cx, cl + 1, cz), s); else roofStair.set(ck, s);
    }
    // The stair itself.
    if (st.kind !== 'spiral') {
      const f = shape;
      surfaces.push({ kind: 'stair', bbox: bboxOf([f.at(f.t0, f.w0), f.at(f.t1, f.w1 + 0.06)]), level: l,
        has: (px, pz) => { const [t, w] = f.local(px, pz); return t >= f.t0 && t <= f.t1 && w >= f.w0 - 0.02 && w <= f.w1 + 0.06; },
        y: (px, pz) => f.y(f.local(px, pz)[0]) });
    } else {
      const sp = shape;
      surfaces.push({ kind: 'stair', bbox: [x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL], level: l,
        has: (px, pz) => { const r = Math.hypot(px - sp.cx, pz - sp.cz); return r >= sp.r0 && r <= sp.r1 && sp.heights(px, pz).length > 0; },
        y: (px, pz) => sp.heights(px, pz) });
    }
  }
  /** Is (px, pz) in the part of a floor a stair takes away (its strip, or a spiral's three quarters)? */
  const pierced = (s, px, pz, upper) => {
    if (!s) return false;
    if (s.kind !== 'spiral') { const [t, w] = s.shape.local(px, pz); return t >= s.shape.t0 - 0.01 && t <= s.shape.t1 + 0.01 && w >= s.shape.w0 - 0.05 && w <= s.shape.w1 + 0.03; }
    return upper ? !s.shape.arrival(px, pz) : !s.shape.entry(px, pz);
  };

  for (const k of b.cells) {
    const [x, l, z] = k.split(',').map(Number);
    const x0 = x * CELL, z0 = z * CELL, x1 = x0 + CELL, z1 = z0 + CELL, floor = floorY(l);
    const isRound = round.has(k);
    if (open.has(k)) {
      surfaces.push({ kind: 'paving', bbox: [x0, z0, x1, z1], level: l, has: () => true, y: () => floor });
      continue;
    }
    // The floor, without what a stair here or from below takes away.
    const here = stairIn.get(k), below = holeIn.get(k);
    const inside = isRound ? (px, pz) => Math.hypot(px - x0 - 1, pz - z0 - 1) <= ROUND_R : () => true;
    const pad = isRound ? ROUND_R - 1 : 0;
    if (!shaft.has(k)) surfaces.push({ kind: 'floor', bbox: [x0 - pad, z0 - pad, x1 + pad, z1 + pad], level: l, building: b.key,
      has: (px, pz) => inside(px, pz) && !pierced(here, px, pz, false) && !pierced(below, px, pz, true), y: () => floor });
    // A flat roof one may stand on.
    if (!has(x, l + 1, z) && (b.roofWalk ?? []).includes(k) && !shaft.has(`roof:${k}`)) {
      const rs = roofStair.get(k), ry = floorY(l + 1) + ROOF_Y[style];
      surfaces.push({ kind: 'roof', bbox: [x0, z0, x1, z1], level: l + 1, has: (px, pz) => !pierced(rs, px, pz, true), y: () => ry });
    }
    // The walls of its outside faces.
    const s = sup(k);
    const y0 = s === 'ground' ? floor - 3 : s === 'cell' ? floor : floor - 0.3;
    const top = !has(x, l + 1, z);
    // Under another storey a wall's band stops a slab below the floor above: a stair arriving over it lets the
    // walker's head pass.
    const y1 = floor + LEVEL + (top ? 1.15 : -0.6);
    for (const d of DIR_NAMES) {
      const fk = `${k},${d}`;
      if (b.faces[fk] === undefined) continue;
      // A town house's wide opening (town.js) is a door as wide as its gate.
      const gap = b.gates?.[fk] ?? (doorFaces.has(fk) ? (isRound ? DOOR_GAP_ROUND : DOOR_GAP[style]) : null);
      const F = faceFrame(x, l, z, d);
      // A wall is its outer face, its inner face and, where it ends at a door, its jambs: the walker keeps
      // RADIUS off each.
      const spans = gap ? [[0, gap[0]], [gap[1], CELL]] : [[0, CELL]];
      if (isRound) {
        const cx = x0 + 1, cz = z0 + 1, phi = Math.atan2(F.n[2], F.n[0]);
        // a runs to the right seen from outside: clockwise in x, z, at angle phi - t.
        const P = (a, r) => { const t = ((a - 1) / 2) * (Math.PI / 2); return [cx + Math.cos(phi - t) * r, cz + Math.sin(phi - t) * r]; };
        for (const [a0, a1] of spans) {
          const n = Math.max(1, Math.ceil((a1 - a0) / 0.5));
          for (let i = 0; i < n; i++) {
            const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n;
            walls.push(seg(P(p, ROUND_R), P(q, ROUND_R), RADIUS, y0, y1), seg(P(p, ROUND_R - T), P(q, ROUND_R - T), RADIUS, y0, y1));
          }
          if (gap) for (const a of [a0, a1]) if (a > 0 && a < CELL) walls.push(seg(P(a, ROUND_R), P(a, ROUND_R - T), RADIUS, y0, y1));
        }
        continue;
      }
      for (const [a0, a1] of spans) {
        walls.push(seg(F.at(a0, 0), F.at(a1, 0), RADIUS, y0, y1), seg(F.at(a0, -T), F.at(a1, -T), RADIUS, y0, y1));
        if (gap) for (const a of [a0, a1]) if (a > 0 && a < CELL) walls.push(seg(F.at(a, 0), F.at(a, -T), RADIUS, y0, y1));
      }
      // The steps before a door, down to the ground in front.
      if (gap && s === 'ground') {
        const fg = world.ground(x + F.n[0], z + F.n[2]);
        const m = b.gates?.[fk] ? (b.gates[fk][0] + b.gates[fk][1]) / 2 : 1;
        const room = stepsRoom(world, x, z, F.n[0], F.n[2]);
        const drop = frontDropOf(style, floor, fg, (c) => { const p = F.at(m, c); return groundY(p[0], p[1]); }, room);
        const { reach } = doorSteps(style, drop, room);
        const L = Math.max(0.6, reach);
        const local = (px, pz) => [(px - F.o[0]) * F.u[0] + (pz - F.o[2]) * F.u[2], (px - F.o[0]) * F.n[0] + (pz - F.o[2]) * F.n[2]];
        const [sa, sb] = b.gates?.[fk] ? [b.gates[fk][0] + 0.05, b.gates[fk][1] - 0.05] : [0.25, 1.75];
        surfaces.push({ kind: 'steps', bbox: bboxOf([F.at(sa, -0.05), F.at(sb, L)]), level: l,
          has: (px, pz) => { const [a, c] = local(px, pz); return a >= sa && a <= sb && c >= -0.05 && c <= L; },
          y: (px, pz, ground) => { const [, c] = local(px, pz); const end = F.at(1, L), g = ground?.(end[0], end[1]); const t = Math.min(1, Math.max(0, c / L)); return floor + ((g ?? floor) - floor) * t; } });
      }
    }
    // The deck round a hut on stilts, and its gangway to the shore.
    if (s === 'stilts') {
      for (const d of DIR_NAMES) {
        const { d: [dx, dz], u: [ux, uz] } = DIRS[d];
        if (has(x + dx, l, z + dz)) continue;
        const F = faceFrame(x, l, z, d);
        const wide = deckWidth(doorFaces.has(`${k},${d}`));
        const aL = !has(x - ux, l, z - uz) ? -0.75 : 0, aR = CELL + (!has(x + ux, l, z + uz) ? 0.75 : 0);
        surfaces.push({ kind: 'deck', bbox: bboxOf([F.at(aL, 0), F.at(aR, wide)]), level: l, has: () => true, y: () => floor });
      }
    }
  }
  if (b.gangway) {
    const [x, l, z] = b.gangway.cell, F = faceFrame(x, l, z, b.gangway.dir);
    const wide = deckWidth(doorFaces.has(`${key3(x, l, z)},${b.gangway.dir}`)), end = b.gangway.run ?? CELL * b.gangway.len - 1, floor = floorY(l);
    const local = (px, pz) => [(px - F.o[0]) * F.u[0] + (pz - F.o[2]) * F.u[2], (px - F.o[0]) * F.n[0] + (pz - F.o[2]) * F.n[2]];
    surfaces.push({ kind: 'gangway', bbox: bboxOf([F.at(0.45, wide - 0.1), F.at(1.55, end + 0.6)]), level: l,
      has: (px, pz) => { const [a, c] = local(px, pz); return a >= 0.45 && a <= 1.55 && c >= wide - 0.1 && c <= end + 0.6; },
      y: (px, pz, ground) => { const [, c] = local(px, pz); const e = F.at(1, end), g = ground?.(e[0], e[1]) ?? floor; return floor + (g - floor) * Math.min(1, Math.max(0, (c - wide) / (end - wide))); } });
  }
  // Piers and columns under an arcade or stilts on land.
  for (const k of b.open) {
    const [x, l, z] = k.split(',').map(Number);
    for (const [sx, sz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const around = [[sx - 1, sz - 1], [sx, sz - 1], [sx - 1, sz], [sx, sz]];
      if (around.some(([ax, az]) => closed(x + ax, l, z + az))) continue;
      const p = [(x + sx) * CELL, (z + sz) * CELL];
      walls.push(seg(p, p, RADIUS + (style === 'past' ? 0.26 : 0.16), floorY(l) - 3, floorY(l) + LEVEL));
    }
  }
  // What stands on a roof one walks on (planters, panels, a tree, a skylight, a spinner), and the furniture:
  // low things the walker goes round, keeping RADIUS off them.
  const box = (r, y0, y1) => {
    const [a, b2, c, d] = r;
    walls.push(seg([a, b2], [c, b2], RADIUS, y0, y1), seg([c, b2], [c, d], RADIUS, y0, y1), seg([c, d], [a, d], RADIUS, y0, y1), seg([a, d], [a, b2], RADIUS, y0, y1));
  };
  const ROOF_BLOCK = { garden: 0.74, panels: 0.85, tree: 0.62, skylight: 0.64, spinner: 0.3 };
  for (const k of b.roofWalk ?? []) {
    const half = ROOF_BLOCK[b.roofs?.[k]];
    if (!half) continue;
    const [x, l, z] = k.split(',').map(Number), cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL, y = floorY(l + 1);
    box([cx - half, cz - half, cx + half, cz + half], y, y + 2.5);
  }
  // What a town house stands outside (benches, stalls, the posts of an awning, an anvil, a lantern room).
  for (const bl of b.town?.blocks ?? []) box(bl.rect, bl.y0, bl.y1);
  for (const p of b.furniture ?? []) {
    if (!PIECES[style][p.kind].obstacle) continue;
    const sh = pieceShape(p, style), y = floorY(p.cell[1]);
    if (sh.circle) walls.push(seg([sh.circle[0], sh.circle[1]], [sh.circle[0], sh.circle[1]], RADIUS + sh.circle[2], y, y + 1.2));
    else box(sh.rect, y, y + 1.2);
  }
  // The lifts: the platform is a floor whose height is the shared clock's (liftOf), the shaft's open sides are
  // closed by thin walls, and each storey's opening has a gate that is open only while the platform rests there.
  for (const st of lifts) {
    const L = liftOf(st, style), [x, , z] = st.cell, x0 = x * CELL, z0 = z * CELL;
    surfaces.push({ kind: 'lift', bbox: [x0, z0, x0 + CELL, z0 + CELL], level: st.cell[1], has: () => true,
      y: (px, pz, ground, t) => (Number.isFinite(t) ? [L.at(t).y] : []) });
    for (const stop of L.stops) {
      const y0 = stop.y, y1 = stop.y + (stop.roof ? 2.3 : LEVEL - 0.05), cellKey = key3(x, stop.roof ? st.top : stop.level, z);
      for (const d of ['n', 'e', 's', 'w']) {
        // A side already closed by the building's own wall needs nothing more (not on the roof: there the shaft stands free).
        if (!stop.roof && b.faces[`${cellKey},${d}`] !== undefined) continue;
        const F = faceFrame(x, stop.roof ? st.top : stop.level, z, d), c = -0.06;
        const gateOpen = (t) => { if (!Number.isFinite(t)) return false; const a = L.at(t); return !a.moving && a.stop?.level === stop.level; };
        if (d === stop.dir) {
          walls.push(seg(F.at(0, c), F.at(0.5, c), RADIUS, y0, y1), seg(F.at(1.5, c), F.at(CELL, c), RADIUS, y0, y1));
          walls.push({ ...seg(F.at(0.5, c), F.at(1.5, c), RADIUS, y0, y1), gate: gateOpen });
        } else walls.push(seg(F.at(0, c), F.at(CELL, c), RADIUS, y0, y1));
      }
    }
  }
  // Where the ground is no longer walked on: under a room that stands on it.
  const covered = new Set();
  for (const c of b.columns) {
    const base = c.base ?? c.low, k = key3(c.gx, base, c.gz);
    if (closed(c.gx, base, c.gz) && sup(k) === 'ground') covered.add(`${c.gx},${c.gz}`);
  }
  return { key: b.key, surfaces, walls, covered, cells: b.cells, open, lifts: lifts.map((st) => ({ st, L: liftOf(st, style) })) };
}

function seg(p, q, r, y0, y1) { return { x0: p[0], z0: p[1], x1: q[0], z1: q[1], r, y0, y1, bbox: [Math.min(p[0], q[0]) - r, Math.min(p[1], q[1]) - r, Math.max(p[0], q[0]) + r, Math.max(p[1], q[1]) + r] }; }
function bboxOf(pts) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, z] of pts) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } return [a, b, c, d]; }
const nearest = (w, px, pz) => {
  const dx = w.x1 - w.x0, dz = w.z1 - w.z0, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - w.x0) * dx + (pz - w.z0) * dz) / l2)) : 0;
  return [w.x0 + dx * t, w.z0 + dz * t];
};
/** Do segments p→q and a→b cross (strictly)? */
function crosses(p, q, a, b) {
  const o = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  const d1 = o(a, b, p), d2 = o(a, b, q), d3 = o(p, q, a), d4 = o(p, q, b);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

/**
 * The walking of a whole time: navs of its buildings, indexed by column.
 * → { step(prev, next, { ground }), inside(feet), navs }
 */
/** A building's walking data bucketed by column, once (createNav then only joins buckets). */
function bucketsOf(n) {
  if (n.buckets) return n.buckets;
  const index = new Map();
  const cell = (k) => { let c = index.get(k); if (!c) { c = { surfaces: [], walls: [], covered: false, rooms: [] }; index.set(k, c); } return c; };
  const put = (bbox, item, list) => {
    for (let gx = Math.floor(bbox[0] / CELL); gx <= Math.floor(bbox[2] / CELL); gx++) for (let gz = Math.floor(bbox[1] / CELL); gz <= Math.floor(bbox[3] / CELL); gz++) cell(`${gx},${gz}`)[list].push(item);
  };
  for (const s of n.surfaces) put(s.bbox, s, 'surfaces');
  for (const w of n.walls) put(w.bbox, w, 'walls');
  for (const c of n.covered) cell(c).covered = true;
  for (const k of n.cells) {
    if (n.open.has(k)) continue;
    const [x, l, z] = k.split(',').map(Number);
    cell(`${x},${z}`).rooms.push({ building: n.key, level: l });
  }
  n.buckets = index;
  return index;
}

/**
 * The walking of a whole time: navs of its buildings, indexed by column.
 * → { step(prev, next, { ground }), inside(feet), navs }
 */
export function createNav(navs = []) {
  const index = new Map();
  for (const n of navs) for (const [k, c] of bucketsOf(n)) {
    let g = index.get(k);
    if (!g) { index.set(k, c); continue; }
    if (!g.joined) { g = { surfaces: [...g.surfaces], walls: [...g.walls], covered: g.covered, rooms: [...g.rooms], joined: true }; index.set(k, g); }
    g.surfaces.push(...c.surfaces); g.walls.push(...c.walls); g.covered ||= c.covered; g.rooms.push(...c.rooms);
  }
  const at = (px, pz) => index.get(`${Math.floor(px / CELL)},${Math.floor(pz / CELL)}`);

  /** The height to stand at (px, pz) for feet at y, or null: the built surface nearest y within STEP, else the ground. */
  let NOW = NaN;   // the sea's clock for this step (NaN: lifts still, every gate closed)
  function stand(px, pz, y, ground) {
    const c = at(px, pz);
    let best = null, bd = Infinity;
    if (c) for (const s of c.surfaces) {
      if (px < s.bbox[0] - 1e-6 || px > s.bbox[2] + 1e-6 || pz < s.bbox[1] - 1e-6 || pz > s.bbox[3] + 1e-6 || !s.has(px, pz)) continue;
      const hs = s.y(px, pz, ground, NOW);
      for (const h of Array.isArray(hs) ? hs : [hs]) { const d = Math.abs(h - y); if (d <= STEP && d < bd) { best = h; bd = d; } }
    }
    // Nobody walks under a stair where it is lower than a head.
    if (best !== null && c) for (const s of c.surfaces) {
      if (s.kind !== 'stair' || px < s.bbox[0] || px > s.bbox[2] || pz < s.bbox[1] || pz > s.bbox[3] || !s.has(px, pz)) continue;
      const hs = s.y(px, pz, ground);
      if ((Array.isArray(hs) ? hs : [hs]).some((h) => h > best + STEP && h < best + 1.85)) return null;
    }
    // The ground only where no built surface is within a step: a gangway or the steps before a door win over
    // the ground they rise from.
    if (best === null && !c?.covered && ground) {
      const g = ground(px, pz);
      if (g !== null && g !== undefined) { const d = Math.abs(g - y); if (d <= STEP && d < bd) { best = g; bd = d; } }
    }
    return best;
  }
  const nearCache = new Map();
  function wallsNear(px, pz) {
    const gx = Math.floor(px / CELL), gz = Math.floor(pz / CELL), k = `${gx},${gz}`;
    let out = nearCache.get(k);
    if (!out) {
      const set = new Set();
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = index.get(`${gx + i},${gz + j}`); if (c) for (const w of c.walls) set.add(w); }
      out = [...set];
      nearCache.set(k, out);
    }
    return out;
  }
  const meets = (w, y) => w.y1 > y + BODY[0] && w.y0 < y + BODY[1];

  /** Keeps (px, pz) RADIUS off the walls its body meets at height y; null if it cannot. */
  function clear(px, pz, ys) {
    const ws = wallsNear(px, pz).filter((w) => !(w.gate && w.gate(NOW)) && ys.some((y) => meets(w, y)) && px > w.bbox[0] - 0.5 && px < w.bbox[2] + 0.5 && pz > w.bbox[1] - 0.5 && pz < w.bbox[3] + 0.5);
    for (let it = 0; it < 4; it++) {
      let moved = false;
      for (const w of ws) {
        const [nx, nz] = nearest(w, px, pz), dx = px - nx, dz = pz - nz, d = Math.hypot(dx, dz);
        if (d >= w.r - 1e-6) continue;
        if (d < 1e-6) return null;
        px = nx + (dx / d) * w.r; pz = nz + (dz / d) * w.r; moved = true;
      }
      if (!moved) return [px, pz, ws];
    }
    for (const w of ws) { const [nx, nz] = nearest(w, px, pz); if (Math.hypot(px - nx, pz - nz) < w.r - 1e-3) return null; }
    return [px, pz, ws];
  }

  function attempt(prev, px, pz, ground) {
    let h = stand(px, pz, prev[1], ground);
    if (h === null) return null;
    const c = clear(px, pz, [h]);
    if (!c) return null;
    const [qx, qz, ws] = c;
    if (qx !== px || qz !== pz) {
      const h2 = stand(qx, qz, prev[1], ground);
      if (h2 === null) return null;
      if (h2 !== h && !clear(qx, qz, [h2])?.every?.((v, i) => i > 1 || v === (i ? qz : qx))) return null;
      h = h2;
    }
    // Never through a wall: the move may not cross the middle line of one the body meets.
    for (const w of ws) if (w.x0 !== w.x1 || w.z0 !== w.z1) if (crosses([prev[0], prev[2]], [qx, qz], [w.x0, w.z0], [w.x1, w.z1])) return null;
    return [qx, h, qz];
  }

  /** The feet after the buildings had their say (see the top of this file). */
  function step(prev, next, { ground, t } = {}) {
    NOW = Number.isFinite(t) ? t : NaN;
    return attempt(prev, next[0], next[2], ground)
      ?? attempt(prev, next[0], prev[2], ground)
      ?? attempt(prev, prev[0], next[2], ground)
      ?? [prev[0], prev[1], prev[2]];
  }

  /** The building and storey the feet are in, or null outside (on a roof, a deck or the ground). */
  function inside(feet) {
    const c = at(feet[0], feet[2]);
    if (!c?.rooms?.length) return null;
    for (const r of c.rooms) { const f = floorY(r.level); if (feet[1] >= f - 0.3 && feet[1] <= f + 2.0) return { building: r.building, level: r.level }; }
    return null;
  }

  return { step, inside, stand: (px, pz, y, ground, t) => { NOW = Number.isFinite(t) ? t : NaN; return stand(px, pz, y, ground); }, navs, walls: () => navs.flatMap((n) => n.walls), lifts: () => navs.flatMap((n) => n.lifts ?? []) };
}
