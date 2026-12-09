// Walking and swimming round the islands, as arithmetic (no three): the feet slide along what stops them and never
// stick to it. What stops a person: the trunks and the rocks on land, the lighthouse, the fire ring and its logs, the
// lamp posts, a pier's edges and end (for one on its deck), its piles (for one in the water), the hulls afloat, and the
// buildings: a column `solid(gx, gz)` says is built is solid from the ground up. The water does not stop anyone: the
// feet keep to the bottom up to SWIM, then the person floats. The islands' things come and go as the world builds and
// drops islands (`addCircles`, `removeCircles`); the shores and the piers are island.js's and are always there.
import { CELL, pierAt, terrainY, SEA_LEVEL } from '../world/island.js';

/** How deep a person wades with ease (m): knee to thigh deep (the ankle splashes stop here). */
export const WADE = 0.8;
/** How deep the feet stay on the bottom (m, chest deep): deeper, a person floats and swims. */
export const SWIM = 1.2;
/** How far under the surface a floating person's feet hang (m): head and shoulders out, the eye (1.6) 0.3 over it. */
export const FLOAT = 1.3;
/** The swimming pace against the walking one (1.3 m/s for the game's 2.8). */
export const SWIM_PACE = 1.3 / 2.8;

/** The walker's radius (m). */
export const BODY = 0.3;
/** How high a step one takes onto a place's floor or over its low wall (m). */
export const PLACE_STEP = 0.45;

/** On a pier's deck, clear of its edges: that pier, or null. */
function onDeck(x, z) {
  const p = pierAt(x, z);
  if (!p) return null;
  const dx = x - p.x, dz = z - p.z, along = dx * p.c + dz * p.s, across = -dx * p.s + dz * p.c;
  return along <= p.d1 - BODY && Math.abs(across) <= p.half - BODY ? p : null;
}

export function createWalker({ segs = [], boxes = [], circles = [] } = {}) {
  const S = segs.map((s) => [...s.slice(0, 4), s[4] ?? 0.13]);
  for (const [x0, z0, x1, z1] of boxes) S.push([x0, z0, x1, z0, 0.02], [x1, z0, x1, z1, 0.02], [x1, z1, x0, z1, 0.02], [x0, z1, x0, z0, 0.02]);
  const G = 8, grid = new Map();
  const key = (i, j) => `${i},${j}`;
  const owners = new Map();   // owner -> [circle]
  const addCircle = (c) => {
    const [x, z, r0] = c, r = Math.max(0.5, r0) + BODY + 0.1;
    for (let i = Math.floor((x - r) / G); i <= Math.floor((x + r) / G); i++)
      for (let j = Math.floor((z - r) / G); j <= Math.floor((z + r) / G); j++) {
        const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c);
      }
  };
  const removeCircle = (c) => {
    const [x, z, r0] = c, r = Math.max(0.5, r0) + BODY + 0.1;
    for (let i = Math.floor((x - r) / G); i <= Math.floor((x + r) / G); i++)
      for (let j = Math.floor((z - r) / G); j <= Math.floor((z + r) / G); j++) {
        const l = grid.get(key(i, j)); if (!l) continue;
        const n = l.indexOf(c); if (n >= 0) l.splice(n, 1);
        if (!l.length) grid.delete(key(i, j));
      }
  };
  circles.forEach(addCircle);
  let solid = null;

  // ---- the places' own floors and walls (sites.js): a terrace, a room, a stair, a tower's platform; walls with a height
  // A floor is { cx, cz, ax, az (its length's way, unit), hw (half across), hd (half along), y0, y1 (the height at its
  // two ends along: a ramp when they differ), dy?: () => metres (a pan that sinks) }. A wall is { x0, z0, x1, z1, r (half
  // its thickness), yb, yt (bottom, top), on?: () => bool (a door: stops only while shut) }: it stops a body that meets
  // it between those heights, and one steps over it when its top is within a step of the feet.
  const placeOwners = new Map(), floorGrid = new Map(), wallGrid = new Map(), slowGrid = new Map();
  const cellsOf = (x0, z0, x1, z1, fn) => { for (let i = Math.floor(x0 / G); i <= Math.floor(x1 / G); i++) for (let j = Math.floor(z0 / G); j <= Math.floor(z1 / G); j++) fn(key(i, j)); };
  const floorBox = (f) => { const ex = Math.abs(f.ax) * f.hd + Math.abs(f.az) * f.hw, ez = Math.abs(f.az) * f.hd + Math.abs(f.ax) * f.hw; return [f.cx - ex, f.cz - ez, f.cx + ex, f.cz + ez]; };
  const wallBox = (w) => [Math.min(w.x0, w.x1) - w.r - 0.5, Math.min(w.z0, w.z1) - w.r - 0.5, Math.max(w.x0, w.x1) + w.r + 0.5, Math.max(w.z0, w.z1) + w.r + 0.5];
  const gridAdd = (grid, box, it) => cellsOf(...box, (k) => { let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(it); });
  const gridRemove = (grid, box, it) => cellsOf(...box, (k) => { const l = grid.get(k); if (!l) return; const n = l.indexOf(it); if (n >= 0) l.splice(n, 1); if (!l.length) grid.delete(k); });
  /** Where a floor is under (x, z): its height there, or null off it. */
  function floorY(f, x, z) {
    const dx = x - f.cx, dz = z - f.cz, a = dx * f.ax + dz * f.az, b = -dx * f.az + dz * f.ax;
    if (Math.abs(a) > f.hd || Math.abs(b) > f.hw) return null;
    return f.y0 + (f.y1 - f.y0) * (a + f.hd) / (2 * f.hd) + (f.dy ? f.dy() : 0);
  }
  /** A place's floor at (x, z) for feet at y: the highest within a step over them (null when none); without y, the highest. */
  function floorAt(x, z, y) {
    const l = floorGrid.get(key(Math.floor(x / G), Math.floor(z / G)));
    if (!l) return null;
    let best = null;
    for (const f of l) { const h = floorY(f, x, z); if (h === null || (y !== undefined && h > y + PLACE_STEP)) continue; if (best === null || h > best) best = h; }
    return best;
  }
  /** The pace on the slowest patch of slow ground under (x, z) — a dungeon's flood, knee-deep water on a floor — for
   * feet standing on a place's floor there (1 when none): the same wading as open water, on dry-laid ground. */
  function slowAt(x, z, y) {
    const l = slowGrid.get(key(Math.floor(x / G), Math.floor(z / G)));
    if (!l || floorAt(x, z, y) === null) return 1;
    let k = 1;
    for (const s of l) {
      const dx = x - s.cx, dz = z - s.cz, a = dx * s.ax + dz * s.az, b = -dx * s.az + dz * s.ax;
      if (Math.abs(a) <= s.hd && Math.abs(b) <= s.hw && s.k < k) k = s.k;
    }
    return k;
  }
  /** Keeps (x, z) off the places' walls a body at feet height y meets. */
  function pushWalls(x, z, y) {
    const l = wallGrid.get(key(Math.floor(x / G), Math.floor(z / G)));
    if (!l) return [x, z];
    for (const w of l) {
      if (w.on && !w.on()) continue;
      if (y !== undefined && (y > w.yt - PLACE_STEP || y + 1.7 < w.yb)) continue;
      const vx = w.x1 - w.x0, vz = w.z1 - w.z0, l2 = vx * vx + vz * vz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - w.x0) * vx + (z - w.z0) * vz) / l2)) : 0;
      const qx = w.x0 + vx * t, qz = w.z0 + vz * t, dx = x - qx, dz = z - qz, d = Math.hypot(dx, dz), min = BODY + w.r;
      if (d >= min) continue;
      if (d < 1e-6) { const n = Math.hypot(vx, vz) || 1; x += (-vz / n) * min; z += (vx / n) * min; }
      else { x = qx + (dx / d) * min; z = qz + (dz / d) * min; }
    }
    return [x, z];
  }

  function pushOut(x, z) {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const [x0, z0, x1, z1, half] of S) {
        const vx = x1 - x0, vz = z1 - z0, l2 = vx * vx + vz * vz;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - x0) * vx + (z - z0) * vz) / l2)) : 0;
        const qx = x0 + vx * t, qz = z0 + vz * t, dx = x - qx, dz = z - qz, d = Math.hypot(dx, dz), min = BODY + half;
        if (d >= min) continue;
        if (d < 1e-6) { const n = Math.hypot(vx, vz) || 1; x += (-vz / n) * min; z += (vx / n) * min; }
        else { x = qx + (dx / d) * min; z = qz + (dz / d) * min; }
        moved = true;
      }
      const list = grid.get(key(Math.floor(x / G), Math.floor(z / G))) ?? [];
      for (const [cx, cz, r] of list) {
        if (r <= 0) continue;
        const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), min = BODY + r;
        if (d >= min) continue;
        if (d < 1e-6) { x = cx + min; moved = true; continue; }
        x = cx + (dx / d) * min; z = cz + (dz / d) * min; moved = true;
      }
      if (solid) {
        const gx0 = Math.floor((x - BODY) / CELL), gx1 = Math.floor((x + BODY) / CELL);
        const gz0 = Math.floor((z - BODY) / CELL), gz1 = Math.floor((z + BODY) / CELL);
        for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
          if (!solid(gx, gz)) continue;
          const bx0 = gx * CELL, bx1 = bx0 + CELL, bz0 = gz * CELL, bz1 = bz0 + CELL;
          const qx = Math.max(bx0, Math.min(bx1, x)), qz = Math.max(bz0, Math.min(bz1, z));
          const dx = x - qx, dz = z - qz, d = Math.hypot(dx, dz);
          if (d >= BODY) continue;
          if (d < 1e-6) {
            const opts = [[x - bx0, -1, 0], [bx1 - x, 1, 0], [z - bz0, 0, -1], [bz1 - z, 0, 1]].sort((a, b) => a[0] - b[0]);
            const [dd, sx, sz] = opts[0];
            x += sx * (dd + BODY); z += sz * (dd + BODY);
          } else { x = qx + (dx / d) * BODY; z = qz + (dz / d) * BODY; }
          moved = true;
        }
      }
      if (!moved) break;
    }
    return [x, z];
  }

  // ---- the water ------------------------------------------------------------------------------------------------
  // The world hands in the sea: its level (the tide), its surface at a point and a clock, and the hulls afloat.
  let water = { level: () => SEA_LEVEL, surface: () => SEA_LEVEL, hulls: () => [] };

  /** On the deck of a pier: that pier, when (x, z) is on its deck and the feet at `y` stand on it (not swimming under). */
  const deckOf = (x, z, y) => { const p = onDeck(x, z); return p && (y === undefined || y >= p.y - 0.45) ? p : null; };
  /** The pier's piles, as circles in the world: they stop whoever is not on its deck. */
  function pilesNear(p, x, z) {
    const out = [], len = p.d1 - p.d0;
    for (let a = 1.5; a <= len - 0.1; a += 3.2) for (const s of [-1, 1]) {
      const al = p.d0 + a, ac = s * (p.half + 0.05);
      const px = p.x + al * p.c - ac * p.s, pz = p.z + al * p.s + ac * p.c;
      if (Math.abs(px - x) < 2 && Math.abs(pz - z) < 2) out.push([px, pz, 0.17]);
    }
    return out;
  }
  function pushCircles(x, z, list) {
    for (const [cx, cz, r] of list) {
      const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), min = BODY + r;
      if (d >= min) continue;
      if (d < 1e-6) { x = cx + min; continue; }
      x = cx + (dx / d) * min; z = cz + (dz / d) * min;
    }
    return [x, z];
  }
  function pushHulls(x, z) {
    for (const [x0, z0, x1, z1, half] of water.hulls()) {
      const vx = x1 - x0, vz = z1 - z0, l2 = vx * vx + vz * vz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - x0) * vx + (z - z0) * vz) / l2)) : 0;
      const qx = x0 + vx * t, qz = z0 + vz * t, dx = x - qx, dz = z - qz, d = Math.hypot(dx, dz), min = BODY + half;
      if (d >= min) continue;
      if (d < 1e-6) { const n = Math.hypot(vx, vz) || 1; x = qx - (vz / n) * min; z = qz + (vx / n) * min; }
      else { x = qx + (dx / d) * min; z = qz + (dz / d) * min; }
    }
    return [x, z];
  }

  /** The water's depth over the bottom at (x, z), with the tide. */
  const depthUnder = (x, z) => water.level() - terrainY(x, z);
  /** True where a person floats: deeper than SWIM (and, given the feet's height, not standing on a pier's deck). */
  const swims = (x, z, y) => !(y !== undefined && deckOf(x, z, y)) && depthUnder(x, z) > SWIM;
  /**
   * The feet's height of a person floating at (x, z) at clock `t`: the surface there (the waves of the body's
   * size, averaged over 70 cm so a ripple does not shake it) less FLOAT, never under the bottom.
   */
  function floatY(x, z, t) {
    const r = 0.35, s = (water.surface(x, z, t) * 2 + water.surface(x + r, z, t) + water.surface(x - r, z, t) + water.surface(x, z + r, t) + water.surface(x, z - r, t)) / 6;
    return Math.max(terrainY(x, z), s - FLOAT);
  }

  // A pier's deck stops whoever walks on it at its edges and its end (one steps off it into the water only on
  // purpose: the game moves the feet there itself). The landing end runs on to the ground.
  function keepOnDeck(p, fx, fz, x, z) {
    if (onDeck(x, z) === p) return [x, z];
    if (!pierAt(x, z) && terrainY(x, z) >= p.y - 1.0) return [x, z];
    const dx = x - p.x, dz = z - p.z;
    const along = Math.min(p.d1 - BODY, dx * p.c + dz * p.s), across = Math.max(-(p.half - BODY), Math.min(p.half - BODY, -dx * p.s + dz * p.c));
    return [p.x + along * p.c - across * p.s, p.z + along * p.s + across * p.c];
  }
  // Off the deck, a pier's footprint is either a step up onto its deck (from the ground at its landing) or room under
  // it (for a swimmer, or one wading deep enough to stand under the planks); otherwise it stops one, never inside it.
  const HEAD = 1.75, UNDER = 0.36;
  function underOrUp(x, z, y) {
    const p = pierAt(x, z);
    if (!p) return 'free';
    if (p.y - y <= 0.7 && onDeck(x, z)) return 'up';
    return y + HEAD <= p.y - UNDER ? 'free' : 'stop';
  }

  /**
   * Where the feet end trying to go by (dx, dz) from `feet` at clock `t`: [x, y, z]. On the ground y is the ground
   * (the bottom when wading); on a pier's deck, the deck; deeper than SWIM the person floats and y is floatY, eased
   * from the feet's last height (the game passes its feet back each step). Slower the deeper: about 40% of the
   * walking pace at chest depth, and the swimming pace (SWIM_PACE) afloat.
   */
  function move(feet, dx, dz, t = 0) {
    let [x, y, z] = feet;
    const deck = deckOf(x, z, y);
    if (!deck) {
      const deep = depthUnder(x, z);
      if (deep > SWIM) { dx *= SWIM_PACE; dz *= SWIM_PACE; }
      else if (deep > 0) { const k = 1 - 0.6 * Math.min(1, deep / SWIM); dx *= k; dz *= k; }
      else if (placeOwners.size) { const sk = slowAt(x, z, y); if (sk < 1) { dx *= sk; dz *= sk; } }
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15));
    let onP = deck;
    let onF = floorAt(x, z, y) !== null;
    for (let i = 0; i < steps; i++) {
      const fx = x, fz = z;
      [x, z] = pushOut(x + dx / steps, z + dz / steps);
      if (placeOwners.size) {
        [x, z] = pushWalls(x, z, y);
        const fy = floorAt(x, z, y);
        if (fy !== null && fy >= terrainY(x, z) - 0.05) { y = fy; onF = true; continue; }
        if (onF) { onF = false; y = Math.max(terrainY(x, z), y - 0.6); }
      }
      if (onP) { [x, z] = keepOnDeck(onP, fx, fz, x, z); continue; }
      const p = pierAt(x, z);
      if (p) [x, z] = pushCircles(x, z, pilesNear(p, x, z));
      [x, z] = pushHulls(x, z);
      const here = underOrUp(x, z, y);
      if (here === 'up') { onP = pierAt(x, z); continue; }
      if (here === 'stop') {
        if (underOrUp(x, fz, y) === 'free') z = fz;
        else if (underOrUp(fx, z, y) === 'free') x = fx;
        else { x = fx; z = fz; }
      }
    }
    if (onP) return [x, Math.max(terrainY(x, z), onP.y), z];
    const g = terrainY(x, z);
    if (onF) return [x, Math.max(g, y), z];
    if (depthUnder(x, z) <= SWIM) return [x, g, z];
    const target = floatY(x, z, t);
    // eased: about a fifth of the way each step (under a tenth of a second at the game's sixty steps), at once from afar
    const ny = Math.abs(target - y) > 2.5 ? target : y + (target - y) * 0.22;
    return [x, Math.max(g, ny), z];
  }
  /** The height the feet stand at over (x, z): a pier's deck, or the ground (terrainY: under the water when wading). */
  function heightAt(x, z, y) { const p = pierAt(x, z), t = terrainY(x, z), f = placeOwners.size ? floorAt(x, z, y) : null; return Math.max(p ? Math.max(t, p.y) : t, f ?? -Infinity); }
  return {
    move, heightAt, swims, floatY, depthUnder,
    /** The sea, from the world: { level() (the tide's height), surface(x, z, t), hulls() → [[x0, z0, x1, z1, half]] }. */
    setWater(w) { water = { ...water, ...w }; },
    setSolid(fn) { solid = typeof fn === 'function' ? fn : null; },
    get solid() { return solid; },
    /** The walker circles [x, z, r] of something that comes with an island (`owner` names it for removal). */
    addCircles(owner, list) { this.removeCircles(owner); owners.set(owner, list); list.forEach(addCircle); },
    removeCircles(owner) { const l = owners.get(owner); if (l) { l.forEach(removeCircle); owners.delete(owner); } },
    /** A place's floors, walls and slow ground (see floorY, pushWalls and slowAt): `owner` names them for removal. */
    addPlace(owner, { floors = [], walls = [], slows = [] } = {}) {
      this.removePlace(owner);
      for (const f of floors) gridAdd(floorGrid, floorBox(f), f);
      for (const w of walls) gridAdd(wallGrid, wallBox(w), w);
      for (const s of slows) gridAdd(slowGrid, floorBox(s), s);
      placeOwners.set(owner, { floors, walls, slows });
    },
    removePlace(owner) {
      const o = placeOwners.get(owner); if (!o) return;
      for (const f of o.floors) gridRemove(floorGrid, floorBox(f), f);
      for (const w of o.walls) gridRemove(wallGrid, wallBox(w), w);
      for (const s of o.slows ?? []) gridRemove(slowGrid, floorBox(s), s);
      placeOwners.delete(owner);
    },
    /** A place's floor at (x, z) for feet at y (the highest within a step over them; without y the highest), or null. */
    floorAt: (x, z, y) => (placeOwners.size ? floorAt(x, z, y) : null),
  };
}
