// What a ray from the eye aims at: the first cell it meets (to take away, and the empty cell against the face it
// hit, to add), or the ground (to add the column's first storey). Pure: no three.
import { CELL, LEVEL, baseLevel } from '../world/island.js';

/**
 * pick(origin, dir, { has(gx, l, gz), ground(x, z) → y | null, reach, base(gx, gz) → level | null })
 * → { add: [gx, l, gz] | null, remove: [gx, l, gz] | null, face: 'top' | 'bottom' | 'n' | 'e' | 's' | 'w' | 'ground' | null, at: [x, y, z] | null }.
 * Where `ground` gives null (the sea), the water's plane at y = 0 counts as ground.
 */
export function pick(origin, dir, { has, ground, reach = 12, base = baseLevel } = {}) {
  const none = { add: null, remove: null, face: null, at: null };
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  if (!len) return none;
  const d = [dir[0] / len, dir[1] / len, dir[2] / len];
  const size = [CELL, LEVEL, CELL];
  // The ground: marched in short steps, refined by halving.
  let tGround = Infinity;
  if (ground) {
    const below = (t) => { const x = origin[0] + d[0] * t, y = origin[1] + d[1] * t, z = origin[2] + d[2] * t; const g = ground(x, z); return y <= (g ?? 0); };
    let prev = 0;
    for (let t = 0.2; t <= reach; t += 0.2) {
      if (below(t)) { let a = prev, b = t; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; } tGround = b; break; }
      prev = t;
    }
  }
  // The cells: a walk through the grid (Amanatides and Woo).
  const cell = [0, 1, 2].map((i) => Math.floor(origin[i] / size[i]));
  const step = d.map((v) => (v > 0 ? 1 : v < 0 ? -1 : 0));
  const tMax = [0, 1, 2].map((i) => (d[i] === 0 ? Infinity : ((cell[i] + (step[i] > 0 ? 1 : 0)) * size[i] - origin[i]) / d[i]));
  const tDelta = [0, 1, 2].map((i) => (d[i] === 0 ? Infinity : size[i] / Math.abs(d[i])));
  let t = 0, axis = -1;
  const FACES = [['w', 'e'], ['bottom', 'top'], ['n', 's']];
  for (let i = 0; i < 256 && t <= reach && t < tGround; i++) {
    if (axis >= 0 && has(cell[0], cell[1], cell[2])) {
      const prevCell = cell.slice(); prevCell[axis] -= step[axis];
      const face = FACES[axis][step[axis] > 0 ? 0 : 1];
      return { add: prevCell, remove: cell.slice(), face, at: [origin[0] + d[0] * t, origin[1] + d[1] * t, origin[2] + d[2] * t] };
    }
    axis = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : tMax[1] < tMax[2] ? 1 : 2;
    t = tMax[axis];
    cell[axis] += step[axis];
    tMax[axis] += tDelta[axis];
  }
  if (tGround <= reach) {
    const at = [origin[0] + d[0] * tGround, origin[1] + d[1] * tGround, origin[2] + d[2] * tGround];
    const gx = Math.floor(at[0] / CELL), gz = Math.floor(at[2] / CELL);
    const b = base(gx, gz);
    if (b === null || b === undefined) return { ...none, at, face: 'ground' };
    if (has(gx, b, gz)) return { add: null, remove: [gx, b, gz], face: 'ground', at };
    return { add: [gx, b, gz], remove: null, face: 'ground', at };
  }
  return none;
}
