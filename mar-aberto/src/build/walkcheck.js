// A walker driven by nav.step over a fine grid: what it reaches from outside a building's door, and what goes
// wrong on the way (a jump, a wall it stands in, a room or a roof it never reaches). For the tests and the lab.
import { navOf, createNav, STEP } from './walk.js';
import { faceFrame, ROOF_Y, doorSteps, frontDropOf, stepsRoom } from './plan.js';
import { DIRS } from './rules.js';
import { floorY, CELL, groundY } from '../world/island.js';

const H = 0.2;   // the small step, metres

/** Everything a walker reaches from `start`, by a breadth-first walk over a grid of small steps. */
export function explore(nav, start, ground, box, problems, seenIn = null) {
  const seen = seenIn ?? new Map(), queue = Array.isArray(start[0]) ? [...start] : [start];
  const keyOf = (p) => `${Math.round(p[0] / (H / 2))},${Math.round(p[2] / (H / 2))},${Math.round(p[1] * 4)}`;
  for (const p of queue) seen.set(keyOf(p), p);
  const walls = nav.walls();
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (queue.length) {
    const p = queue.shift();
    for (const [dx, dz] of D) {
      const want = [p[0] + dx * H, p[1], p[2] + dz * H];
      if (want[0] < box[0] || want[0] > box[2] || want[2] < box[1] || want[2] > box[3]) continue;
      const q = nav.step(p, want, { ground });
      if (Math.abs(q[1] - p[1]) > STEP + 1e-6) problems.push(`jump ${p} → ${q}`);
      if (problems.length) break;
      for (const w of walls) {
        const meets = (y) => w.y1 > y + 0.25 && w.y0 < y + 1.7;
        if (meets(q[1])) {
          const dxw = w.x1 - w.x0, dzw = w.z1 - w.z0, l2 = dxw * dxw + dzw * dzw;
          const t = l2 ? Math.max(0, Math.min(1, ((q[0] - w.x0) * dxw + (q[2] - w.z0) * dzw) / l2)) : 0;
          if (Math.hypot(q[0] - w.x0 - dxw * t, q[2] - w.z0 - dzw * t) < w.r - 1e-3) problems.push(`in a wall at ${q}`);
        }
      }
      const k = keyOf(q);
      if (!seen.has(k)) { seen.set(k, q); queue.push(q); }
    }
    if (problems.length > 5) break;
  }
  return [...seen.values()];
}

/** Checks one building: every floor and walkable roof reached from outside its door. */
export function checkBuilding(b, style, world, ground) {
  const problems = [];
  const nav = createNav([navOf(b, style, world)]);
  // Where one starts: the shore end of a gangway, or the deck before a door on stilts, or the ground before the door.
  let start;
  const [x, l, z, d] = b.door.split(','), F = faceFrame(+x, +l, +z, d);
  if (b.gangway) {
    const G = faceFrame(...b.gangway.cell, b.gangway.dir), e = G.at(1, (b.gangway.run ?? CELL * b.gangway.len - 1) + 0.1);
    start = [e[0], ground(e[0], e[1]), e[1]];
  } else if (b.support[`${x},${l},${z}`] === 'stilts') { const p = F.at(1, 0.6); start = [p[0], floorY(+l), p[1]]; }
  else {
    // (from the ground at the foot of the door's steps, however far down falling ground takes them)
    const fg = world.ground(+x + DIRS[d].d[0], +z + DIRS[d].d[1]), m = b.gates?.[b.door] ? (b.gates[b.door][0] + b.gates[b.door][1]) / 2 : 1;
    const room = stepsRoom(world, +x, +z, DIRS[d].d[0], DIRS[d].d[1]);
    const drop = b.support[`${x},${l},${z}`] === 'ground' ? frontDropOf(style, floorY(+l), fg, (c) => { const p = F.at(m, c); return groundY(p[0], p[1]); }, room) : 0;
    const p = F.at(m, Math.max(0.6, doorSteps(style, drop, room).reach) + 0.4);
    start = [p[0], ground(p[0], p[1]), p[1]];
  }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const k of b.cells) { const [cx, , cz] = k.split(',').map(Number); x0 = Math.min(x0, cx); z0 = Math.min(z0, cz); x1 = Math.max(x1, cx); z1 = Math.max(z1, cz); }
  const box = [x0 * CELL - 2.5, z0 * CELL - 2.5, (x1 + 1) * CELL + 2.5, (z1 + 1) * CELL + 2.5];
  box[0] = Math.min(box[0], start[0] - 1.5); box[1] = Math.min(box[1], start[2] - 1.5); box[2] = Math.max(box[2], start[0] + 1.5); box[3] = Math.max(box[3], start[2] + 1.5);
  if (b.gangway) { const G = faceFrame(...b.gangway.cell, b.gangway.dir), e = G.at(1, (b.gangway.run ?? CELL * b.gangway.len - 1) + 1); box[0] = Math.min(box[0], e[0] - 2); box[1] = Math.min(box[1], e[1] - 2); box[2] = Math.max(box[2], e[0] + 2); box[3] = Math.max(box[3], e[1] + 2); }
  let seenMap = new Map();
  explore(nav, start, ground, box, problems, seenMap);
  // A lift's platform comes to each of its stops in turn: whoever reaches one stop's waiting place reaches all.
  // The waiting place: the nearest point before the opening where one can stand (clear of walls, pieces, holes).
  const waitAt = (L, stop) => {
    const [dx, dz] = DIRS[stop.dir].d, [ux, uz] = [-dz, dx];
    for (const depth of [1.45, 1.7, 1.25, 1.9]) for (const side of [0, 0.2, -0.2, 0.4, -0.4]) {
      const p = [L.cx + dx * depth + ux * side, stop.y, L.cz + dz * depth + uz * side];
      const q = nav.step(p, p, { ground });
      if (Math.hypot(q[0] - p[0], q[2] - p[2]) < 1e-6 && Math.abs(q[1] - stop.y) < 0.05) return q;
    }
    return [L.cx + dx * 1.45, stop.y, L.cz + dz * 1.45];
  };
  for (let round = 0; round < 8; round++) {
    const fresh = [];
    for (const { L } of nav.lifts()) {
      const reached = L.stops.some((stop) => { const w = waitAt(L, stop); return [...seenMap.values()].some((p) => Math.hypot(p[0] - w[0], p[2] - w[2]) < 0.6 && Math.abs(p[1] - stop.y) < 0.05); });
      if (!reached) continue;
      for (const stop of L.stops) { const w = waitAt(L, stop); if (![...seenMap.values()].some((p) => Math.hypot(p[0] - w[0], p[2] - w[2]) < 0.3 && Math.abs(p[1] - stop.y) < 0.05)) fresh.push(w); }
    }
    if (!fresh.length) break;
    explore(nav, fresh, ground, box, problems, seenMap);
  }
  const seen = [...seenMap.values()];
  const reachedAt = (gx, gz, y) => seen.some((p) => Math.floor(p[0] / CELL) === gx && Math.floor(p[2] / CELL) === gz && Math.abs(p[1] - y) < 0.05);
  const open = new Set(b.open);
  const rooms = new Set();
  for (const r of b.rooms) if (!r.cells.some((k) => { const [cx, cl, cz] = k.split(',').map(Number); return reachedAt(cx, cz, floorY(cl)); })) problems.push(`room ${r.id} (storey ${r.level}, ${r.cells[0]}…) not reached`); else rooms.add(r.id);
  const roofCells = new Set(b.roofWalk);
  const roofsDone = new Set();
  for (const k of b.roofWalk) {
    const [cx, cl, cz] = k.split(',').map(Number);
    if (reachedAt(cx, cz, floorY(cl + 1) + ROOF_Y[style])) roofsDone.add(k);
  }
  // A roof is reached when any of its connected cells is.
  const roofLeft = [...roofCells].filter((k) => !roofsDone.has(k));
  const comp = (k) => { const st = [k], s = new Set([k]); while (st.length) { const c = st.pop(); const [cx, cl, cz] = c.split(',').map(Number); for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = `${cx + dx},${cl},${cz + dz}`; if (roofCells.has(n) && !s.has(n)) { s.add(n); st.push(n); } } } return s; };
  for (const k of roofLeft) if (![...comp(k)].some((c) => roofsDone.has(c))) problems.push(`roof at ${k} not reached`);
  void open;
  return problems;
}


/**
 * Rides a lift from one stop to the next as a player would, frame by frame on the sea's clock: walks from the
 * waiting place onto the platform when its gate opens, stays aboard, and walks off at the next stop. Returns
 * { ok, problems }: the feet never leave the platform's height while aboard, never stand in a wall.
 */
export function rideLift(nav, L, from, ground) {
  const problems = [], dt = 1 / 30;
  const stop = L.stops[from], next = L.stops[from + 1] ?? L.stops[from - 1];
  const [dx, dz] = DIRS[stop.dir].d;
  let feet = [L.cx + dx * 1.15, stop.y, L.cz + dz * 1.15];
  // Wait for the platform to rest at this stop.
  let t = 0;
  while (t < L.period * 2 && !(L.at(t).stop?.level === stop.level && !L.at(t).moving)) t += dt;
  // Walk on (toward the shaft's middle) while it rests.
  for (let i = 0; i < 60 && Math.hypot(feet[0] - L.cx, feet[2] - L.cz) > 0.1; i++, t += dt) {
    const v = [L.cx - feet[0], L.cz - feet[2]], d = Math.hypot(...v), s = Math.min(d, 1.4 * dt);
    feet = nav.step(feet, [feet[0] + (v[0] / d) * s, feet[1], feet[2] + (v[1] / d) * s], { ground, t });
  }
  if (Math.hypot(feet[0] - L.cx, feet[2] - L.cz) > 0.35) return { ok: false, problems: ['could not step on'] };
  // Ride until it rests at the next stop.
  let left = false;
  for (let i = 0; i < L.period * 2 / dt; i++, t += dt) {
    const prevY = feet[1];
    feet = nav.step(feet, feet, { ground, t });
    if (Math.abs(feet[1] - L.at(t).y) > 1e-6) problems.push(`left the platform at t ${t.toFixed(2)}`);
    if (Math.abs(feet[1] - prevY) > 0.2) problems.push(`jumped ${prevY} → ${feet[1]}`);
    const a = L.at(t);
    if (a.stop?.level === next.level && !a.moving && i > 10) { left = true; break; }
    if (problems.length) break;
  }
  if (!left) return { ok: false, problems: [...problems, 'never arrived'] };
  // Walk off through the opening there.
  const [ex, ez] = DIRS[next.dir].d, goal = [L.cx + ex * 1.15, L.cz + ez * 1.15];
  for (let i = 0; i < 60; i++, t += dt) {
    const v = [goal[0] - feet[0], goal[1] - feet[2]], d = Math.hypot(...v);
    if (d < 0.05) break;
    const s = Math.min(d, 1.4 * dt);
    feet = nav.step(feet, [feet[0] + (v[0] / d) * s, feet[1], feet[2] + (v[1] / d) * s], { ground, t });
  }
  const off = Math.hypot(feet[0] - goal[0], feet[2] - goal[1]) < 0.3 && Math.abs(feet[1] - next.y) < 0.05;
  if (!off) problems.push(`could not step off (feet ${feet.map((v) => v.toFixed(2))})`);
  return { ok: !problems.length, problems };
}
